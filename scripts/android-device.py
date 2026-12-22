"""Проверка только одноразового AVD koto-ci на GitHub-hosted runner."""
import os
import re
import struct
import uuid
import subprocess
import time
from pathlib import Path
from xml.etree import ElementTree

BASE = 'ru.yuliagrozovenko.kotogarden'
OUT = Path('dist/android')
SERIAL = 'emulator-5586'
SCREENS = OUT / 'screens'


def adb(*args, timeout=60):
    return subprocess.check_output(['adb', '-s', SERIAL, *args], timeout=timeout, text=True).strip()


def shell(*args):
    return adb('shell', *args)


def wait(condition, message, seconds=60):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        value = condition()
        if value:
            return value
        time.sleep(1)
    raise RuntimeError('Эмулятор не подтвердил: ' + message)


def guard():
    # До проверки идентичности и завершения загрузки не меняем ничего на устройстве.
    if (os.getenv('GITHUB_ACTIONS') != 'true' or os.getenv('RUNNER_ENVIRONMENT') != 'github-hosted'
            or os.getenv('ANDROID_SERIAL') != SERIAL or os.getenv('GITHUB_REPOSITORY') != 'yuliagrozovenko/kotogarden'):
        raise SystemExit('Запуск только на временном эмуляторе в Actions')
    adb('wait-for-device', timeout=150)
    if (adb('get-serialno') != SERIAL or adb('emu', 'avd', 'name').splitlines()[0] != 'koto-ci'
            or shell('getprop', 'ro.kernel.qemu') != '1'):
        raise SystemExit('Ожидался выделенный AVD koto-ci')
    wait(lambda: shell('getprop', 'sys.boot_completed') == '1', 'завершение загрузки', 200)
    shell('wm', 'dismiss-keyguard')
    shell('cmd', 'connectivity', 'airplane-mode', 'enable')
    wait(lambda: shell('settings', 'get', 'global', 'airplane_mode_on') == '1', 'авиарежим')


def capture(name, diagnostic=False):
    png = subprocess.check_output(['adb', '-s', SERIAL, 'exec-out', 'screencap', '-p'], timeout=30)
    if not png.startswith(b'\x89PNG\r\n\x1a\n') or len(png) < (24 if diagnostic else 20_000):
        raise RuntimeError('Пустой или повреждённый снимок')
    width, height = struct.unpack('>II', png[16:24])
    if width >= height or width < 360:
        raise RuntimeError('Неожиданный размер кадра')
    (SCREENS / (name + '.png')).write_bytes(png)


def diagnose(label):
    try:
        active, raw = current()
        print(label, 'focus:', active, [line[:180] for line in raw], flush=True)
        capture(label, diagnostic=True)
    except (RuntimeError, subprocess.SubprocessError) as error:
        print('Не удалось снять диагностику:', str(error)[:160], flush=True)


def hierarchy():
    # Каждый опрос читает только собственный файл. При обрыве dump не брать предыдущий XML.
    path = '/sdcard/koto-' + uuid.uuid4().hex + '.xml'
    try:
        result = adb('shell', 'uiautomator', 'dump', path, timeout=15)
        if 'dumped to' not in result or path not in result:
            return None
        xml = adb('shell', 'cat', path, timeout=5)
        tree = ElementTree.fromstring(xml)
        return tree if tree.tag == 'hierarchy' else None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, ElementTree.ParseError,
            UnicodeDecodeError) as error:
        print('Повтор чтения UI:', str(error)[:160], flush=True)
        return None


def locate(package, label, screenshot=None, tap=False):
    visible = []

    def lookup():
        tree = hierarchy()
        if tree is None:
            return None
        visible.clear()
        for node in tree.iter('node'):
            if node.get('package') != package:
                continue
            text = (node.get('text', '') + ' ' + node.get('content-desc', '')).strip()
            if text:
                visible.append(text)
            if label not in text or node.get('enabled') != 'true':
                continue
            bounds = re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds', ''))
            if bounds:
                x1, y1, x2, y2 = map(int, bounds.groups())
                if x2 > x1 and y2 > y1:
                    return (x1+x2)//2, (y1+y2)//2

    try:
        x, y = wait(lookup, package + ': ' + label)
    except RuntimeError:
        print('Видимый текст игры:', visible[:25], flush=True)
        diagnose('missing-control')
        raise
    if screenshot:
        capture(screenshot)
    if tap:
        if current()[0] != package:
            diagnose('wrong-focus')
            raise RuntimeError('Потерян фокус игры: действие отменено')
        shell('input', 'tap', str(x), str(y))
    print('PASS', package, label, flush=True)


def start(package, screenshot, label='Играть'):
    shell('am', 'start', '-W', '-n', package + '/' + BASE + '.GardenActivity')
    foreground({package}, 'start-' + screenshot)
    diagnose('startup-' + screenshot)
    locate(package, label, 'menu-' + screenshot, tap=True)
    locate(package, 'Перемешать', screenshot)


def current():
    # Только foreground, а не упоминание игры в истории задач домашнего экрана.
    windows = shell('dumpsys', 'window', 'displays')
    acts = shell('dumpsys', 'activity', 'activities')
    focus = re.findall(r'(?m)^\s*(mCurrentFocus=.*)$', windows)
    resumed = re.findall(r'(?m)^\s*((?:topResumedActivity|mResumedActivity)[:=].*)$', acts)
    raw = focus[:1] + resumed[:1]
    packages = set()
    for line in raw:
        found = re.search(r'\bu\d+\s+([\w.]+)/', line)
        if found:
            packages.add(found.group(1))
    # В переходном кадре window и activity могут ещё не согласоваться.
    return (packages.pop() if len(packages) == 1 else None), raw


def launchers():
    result = shell('cmd', 'package', 'query-activities', '--components',
                   '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME')
    homes = set()
    for line in result.splitlines():
        match = re.fullmatch(r'([\w.]+)/[\w.$]+', line.strip())
        if match and match.group(1) in {'com.google.android.apps.nexuslauncher', 'com.android.launcher3'}:
            homes.add(match.group(1))
    return homes


def foreground(expected, label):
    last = []
    stable = 0

    def check():
        nonlocal stable
        active, raw = current()
        if active == 'com.google.android.googlesdksetup':
            print('AVD всё ещё запускает Google SDK Setup', flush=True)
        stable = stable + 1 if active in expected and last and last[0] == active else 1
        last[:] = [active, *raw]
        return active in expected and stable >= 2
    try:
        wait(check, label, 90)
    except RuntimeError:
        diagnose('unexpected-' + label)
        raise
    finally:
        print(label, 'expected', sorted(expected), 'actual',
              [str(line)[:180] for line in last], flush=True)


def main():
    guard()
    SCREENS.mkdir(exist_ok=True, parents=True)
    preview, demo = BASE + '.preview', BASE + '.demo'
    apk = str(OUT / 'kotogarden-preview-TEST.apk')
    # Нормализация рабочего стола только до установки. После Back не посылаем HOME.
    homes = wait(launchers, 'launcher с обработчиком Android HOME')
    # В начале загрузки Google SDK Setup тоже объявляет себя HOME. Он не лаунчер.
    launcher = sorted(homes)[0]
    shell('am', 'start', '-W', '-a', 'android.intent.action.MAIN',
          '-c', 'android.intent.category.HOME', '-p', launcher)
    foreground({launcher}, 'initial-home')
    adb('install', apk)
    start(preview, '01-field')
    locate(preview, 'Морковь', tap=True)
    locate(preview, 'Отмена · 3', '02-move', tap=True)
    locate(preview, 'Отмена · 2')
    shell('input', 'keyevent', 'KEYCODE_BACK')
    locate(preview, 'Продолжить', '03-settings')
    foreground({preview}, 'settings')
    shell('input', 'keyevent', 'KEYCODE_BACK')
    foreground({launcher}, 'home-after-second-back')
    print('PASS: после второго Назад активен launcher', flush=True)
    adb('reboot')
    adb('wait-for-disconnect')
    guard()
    adb('install', '-r', apk)
    start(preview, '04-restored', 'Продолжить')
    locate(preview, 'Отмена · 2')
    adb('install', str(OUT / 'kotogarden-demo-TEST.apk'))
    start(demo, '05-demo')
    locate(demo, 'Отмена · 3')
    locate(demo, 'Магазин', tap=True)
    locate(demo, 'Демо · без списаний', '06-shop')
    print('AVD OK: старт, ход, отмена, системный Back, перезагрузка, та же версия поверх, изоляция demo')


if __name__ == '__main__':
    main()
