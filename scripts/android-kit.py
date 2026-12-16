"""Проверка карточки и упаковка материалов, без публикации в Консоли."""
from android_apk import BASE, CODE, VERSION, ROOT, OUT, check, verify
from hashlib import sha256
import json
import struct
from zipfile import ZipFile, ZIP_DEFLATED

PROMO = ROOT / 'promo/rustore'
APK = ['kotogarden-offline-UNSIGNED.apk', 'kotogarden-preview-TEST.apk', 'kotogarden-demo-TEST.apk']


def jpg_size(data):
    check(data[:2] == b'\xff\xd8' and data[-2:] == b'\xff\xd9', 'Ожидался JPEG')
    pos = 2
    while pos < len(data):
        check(data[pos] == 255, 'Ошибка фрейма JPEG')
        if data[pos + 1] in (192, 194):
            return struct.unpack('>HH', data[pos+5:pos+9])[::-1]
        size = int.from_bytes(data[pos+2:pos+4], 'big')
        check(size >= 2, 'Ошибка длины JPEG')
        pos += 2 + size
    raise ValueError('Нет размера JPEG')


def package():
    listing = PROMO / 'listing.json'
    meta = json.loads(listing.read_text('utf-8'))
    check((meta['packageCandidate'], meta['versionCode'], meta['versionName']) == (BASE, CODE, VERSION),
          'Карточка не соответствует манифесту')
    for key, limit in [('name', 30), ('shortDescription', 80), ('description', 4000), ('keywordsCandidates', 5)]:
        check(0 < len(meta[key]) <= limit, 'Поле карточки: ' + key)
    icon = ROOT / 'promo/icon.png'
    data = icon.read_bytes()
    check(data.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack('>II', data[16:24]) == (512, 512)
          and data[25] == 2 and len(data) <= 3_000_000, 'Нужна непрозрачная RGB-иконка 512×512')
    files = {'listing.json': listing, 'icon.png': icon, 'START.md': PROMO / 'START.md',
             'BUILD-AND-SIGN.md': ROOT / 'docs/RUSTORE.md', 'review.md': PROMO / 'review.md'}
    screenshots = sorted((PROMO / 'screenshots').glob('*.jpg'))
    check(3 <= len(screenshots) <= 10, 'Количество кадров')
    unique = set()
    for photo in screenshots:
        data = photo.read_bytes()
        check(len(data) <= 3_000_000 and jpg_size(data) == (1080, 1920), 'Размер кадра ' + photo.name)
        unique.add(sha256(data).digest())
        files['screenshots/' + photo.name] = photo
    check(len(unique) == len(screenshots), 'Есть одинаковые кадры')
    tablets = sorted((PROMO / 'tablet').glob('*.jpg'))
    check(3 <= len(tablets) <= 10, 'Количество кадров планшета')
    for photo in tablets:
        data = photo.read_bytes()
        check(len(data) <= 5_000_000 and jpg_size(data) == (2048, 1536), 'Размер кадра ' + photo.name)
        check(sha256(data).digest() not in unique, 'Повтор кадра планшета')
        unique.add(sha256(data).digest())
        files['tablet/' + photo.name] = photo
    for name, suffix in zip(APK, ['', '.preview', '.demo']):
        file = OUT / name
        web = ROOT / ('dist/rustore-demo' if suffix == '.demo' else 'dist/rustore') / 'index.html'
        verify(file, BASE + suffix, web, bool(suffix))
        files[('tests/' if suffix else 'unsigned/') + name] = file
    kit = OUT / 'Kotogarden-RuStore-review.zip'
    with ZipFile(kit, 'w', ZIP_DEFLATED) as z:
        records = []
        for name, file in sorted(files.items()):
            data = file.read_bytes()
            z.writestr(name, data)
            records.append(sha256(data).hexdigest() + '  ' + name)
        z.writestr('SHA256SUMS.txt', '\n'.join(records) + '\n')
    with ZipFile(kit) as z:
        check(z.testzip() is None, 'ZIP: ошибка CRC')
        for line in z.read('SHA256SUMS.txt').decode().splitlines():
            digest, file = line.split('  ', 1)
            check(sha256(z.read(file)).hexdigest() == digest, file)
    print(sha256(kit.read_bytes()).hexdigest(), kit.name, '· 3 APK + карточка + графика + инструкции, SHA-256 OK')


if __name__ == '__main__':
    package()
