"""Сборка без Gradle. Никогда не загружает APK и не обращается к ключу владельца."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'dist/android'
BASE = 'ru.yuliagrozovenko.kotogarden'
VERSION = json.loads((ROOT / 'package.json').read_text('utf-8'))['version']
CODE = 10801
SDK = Path(os.environ.get('ANDROID_HOME') or os.environ['ANDROID_SDK_ROOT'])
JAR = SDK / 'platforms/android-36/android.jar'
TOOLS = SDK / 'build-tools/36.0.0'
os.environ['PATH'] = str(TOOLS) + os.pathsep + os.environ['PATH']


def check(value, error):
    if not value:
        raise RuntimeError(error)


def run(*args, **kwargs):
    # Windows ships D8 and apksigner as batch launchers. Run the same JARs
    # directly so paths with spaces never go through command-line parsing.
    if os.name == 'nt':
        if args[0] == 'd8':
            args = ('java', '-cp', TOOLS / 'lib/d8.jar', 'com.android.tools.r8.D8', *args[1:])
        elif args[0] == 'apksigner':
            args = ('java', '-jar', TOOLS / 'lib/apksigner.jar', *args[1:])
    return subprocess.run(args, check=True, encoding='utf-8', stdout=subprocess.PIPE, **kwargs).stdout


def compile_java(tmp):
    (tmp / 'classes').mkdir()
    (tmp / 'dex').mkdir()
    run('javac', '-source', '8', '-target', '8', '-classpath', JAR,
        '-encoding', 'UTF-8', '-d', tmp / 'classes', ROOT / 'android/java/GardenActivity.java')
    run('jar', '--create', '--file', tmp / 'classes.jar', '-C', tmp / 'classes', '.')
    run('d8', '--min-api', '26', '--lib', JAR, '--output', tmp / 'dex', tmp / 'classes.jar')
    res = tmp / 'res'
    shutil.copytree(ROOT / 'android/res', res)
    (res / 'drawable-nodpi').mkdir()
    shutil.copyfile(ROOT / 'promo/icon.png', res / 'drawable-nodpi/icon.png')
    run('aapt2', 'compile', '--dir', res, '-o', tmp / 'compiled.zip')


def verify(path, app, web, signed):
    run('zipalign', '-c', '4', path)
    info = run('aapt', 'dump', 'badging', path)
    for marker in ["name='" + app + "'", "versionCode='" + str(CODE) + "'",
                   "versionName='" + VERSION + "'", "sdkVersion:'26'", "targetSdkVersion:'36'",
                   "launchable-activity: name='" + BASE + ".GardenActivity'"]:
        check(marker in info, 'Не совпадает манифест: ' + marker)
    check('uses-permission' not in run('aapt', 'dump', 'permissions', path), 'Лишние разрешения')
    with ZipFile(path) as apk:
        check(apk.testzip() is None, 'APK: ошибка CRC')
        check(apk.read('classes.dex')[:4] == b'dex\n', 'Нет DEX')
        assets = [s for s in apk.namelist() if s.startswith('assets/')]
        check(assets == ['assets/index.html'] and apk.read(assets[0]) == web.read_bytes(),
              'Данные отличаются от протестированного клиента')
    if signed:
        run('apksigner', 'verify', '--verbose', path)
    print(path.name, app, 'min 26 target 36 · 0 permissions · assets/DEX/CRC/align OK ·',
          'signature OK' if signed else 'UNSIGNED')


def assemble(tmp, suffix, flavor, label, env):
    app = BASE + suffix
    out = tmp / flavor
    out.mkdir()
    manifest = (ROOT / 'android/AndroidManifest.xml').read_text('utf-8')
    manifest = manifest.replace('@PACKAGE@', app).replace('@LABEL@', label)
    manifest = manifest.replace('@CODE@', str(CODE)).replace('@VERSION@', VERSION)
    xml = out / 'AndroidManifest.xml'
    xml.write_text(manifest, encoding='utf-8')
    web = ROOT / ('dist/rustore-demo' if suffix == '.demo' else 'dist/rustore') / 'index.html'
    (out / 'assets').mkdir()
    shutil.copyfile(web, out / 'assets/index.html')
    raw, aligned = out / 'raw.apk', out / 'aligned.apk'
    run('aapt2', 'link', '-I', JAR, '--manifest', xml, '-A', out / 'assets',
        '-o', raw, tmp / 'compiled.zip')
    with ZipFile(raw, 'a', ZIP_DEFLATED) as apk:
        apk.write(tmp / 'dex/classes.dex', 'classes.dex')
    run('zipalign', '-f', '4', raw, aligned)
    artifact = out / ('kotogarden-' + flavor + '.apk')
    if suffix:
        check(app in (BASE + '.demo', BASE + '.preview'), 'Здесь разрешена лишь временная подпись теста')
        run('apksigner', 'sign', '--ks', tmp / 'qa.p12', '--ks-pass', 'env:KOTO_TMP',
            '--key-pass', 'env:KOTO_TMP', '--v4-signing-enabled', 'false',
            '--out', artifact, aligned, env=env)
    else:
        shutil.copyfile(aligned, artifact)
    verify(artifact, app, web, bool(suffix))
    return artifact


def build():
    check(JAR.is_file(), 'Требуется Android SDK Platform 36')
    with tempfile.TemporaryDirectory() as work:
        tmp = Path(work)
        compile_java(tmp)
        env = dict(os.environ, KOTO_TMP=secrets.token_hex(24))
        run('keytool', '-genkeypair', '-keystore', tmp / 'qa.p12', '-storetype', 'PKCS12',
            '-storepass:env', 'KOTO_TMP', '-keypass:env', 'KOTO_TMP', '-alias', 'test',
            '-dname', 'CN=KotoLocalTestingOnly', '-validity', '365', '-keyalg', 'RSA', '-keysize', '2048', env=env)
        builds = [
            assemble(tmp, '', 'offline-UNSIGNED', 'Котосад', env),
            assemble(tmp, '.preview', 'preview-TEST', 'Котосад · тест', env),
            assemble(tmp, '.demo', 'demo-TEST', 'Котосад · демо', env),
        ]
        OUT.mkdir(exist_ok=True, parents=True)
        for apk in builds:
            shutil.copyfile(apk, OUT / apk.name)
        sums = ''.join(hashlib.sha256(apk.read_bytes()).hexdigest() + '  ' + apk.name + '\n' for apk in builds)
        (OUT / 'SHA256SUMS.txt').write_text(sums, encoding='ascii')
        print(sums)


if __name__ == '__main__':
    build()
