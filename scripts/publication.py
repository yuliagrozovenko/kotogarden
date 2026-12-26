"""Котосад: новый каталог для проверки. Никаких запросов к платформам и операций подписи."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime, timezone
from zipfile import ZipFile, ZipInfo
from collections import Counter
import argparse
import csv
import json
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / 'docs/publishing'
PROMO = ROOT / 'promo'
REL = ROOT / 'release'
SLOTS = list(csv.DictReader((DOC / 'inventory.tsv').read_text('utf8').splitlines(), delimiter='\t'))
INPUT = {
    'gameplay.mp4': 'cc1e7b4342c6ebf124ccb9c14b921491bcae01041432b990725032cfdcf84e56',
    'gameplay-vertical.mp4': 'bb02e6bc5f456a277d320e818a1b831feab8748f27050303794633b9f6d3f8b9',
}
VIDEOS = {
    'gameplay.mp4': 'yandex/ru/gameplay-16x9.mp4',
    'gameplay-vertical.mp4': 'yandex/ru/gameplay-9x16.mp4',
    'ad-16x9.mp4': 'yandex/ru/ad-16x9.mp4',
    'ad-9x16.mp4': 'yandex/ru/ad-9x16.mp4',
    'promo.mp4': 'vk/video/promo.mp4',
    'highlight.mp4': 'vk/video/highlight.mp4',
}
OMIT = {
    'rustore/tv/': 'Нет версии для телевизора и управления с пульта',
    'rustore/legal/terms': 'Нет коммерции, автономный выпуск',
    'rustore/legal/return': 'Нет внешней кассы и перехода обратно в приложение',
    'rustore/ads/': 'Нет рекламы, сетевых SDK и INTERNET',
    'yandex/events/': 'Нет отдельного события с датами; задача дня постоянная',
    'yandex/products/': 'Выбран вариант без покупок; таблица тестовых SKU отдельно в commerce',
    'ok/media/': 'Материалы без названия сети общие с VK, проверить наследование',
}
BLOCK = 'rustore/build/'
APP = 'ru.yuliagrozovenko.kotogarden'
SKU = ['golden_tray', 'firefly_garden', 'kotogarden_100', 'kotogarden_500']
ORIGIN = re.compile(r'https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(p):
    return sha256(p.read_bytes()).hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def put(root, path, source):
    dest = root / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    require(not dest.exists(), 'Нельзя заменить ' + path)
    if isinstance(source, Path):
        require(not source.is_symlink() and source.is_file(), str(source))
        source = source.read_bytes()
    dest.write_bytes(source.encode('utf8') if isinstance(source, str) else source)


def rows():
    seen = set()
    for item in SLOTS:
        path = item['path'].replace('{lang}', 'ru')
        require(path not in seen and re.fullmatch(r'[a-z0-9./_*,{}-]+', path)
                and '..' not in path and not path.startswith('/'), path)
        seen.add(path)
        yield path, item
    require(len(seen) == 64, 'Ожидалось 64 позиции инвентаризации')


REF = 'da4f57acb43af3461f4304b339389a6ca3fbf1ee'
PRIVATE = re.compile(r'(?:^|/)(?:\.env(?:\.[^/]*)?|[^/]+\.(?:p12|pfx|jks|keystore|dpapi|key|pem))$', re.I)


def preflight(root):
    # Проверяем названия до чтения файлов и до записи любого отчёта.
    for p in root.rglob('*'):
        require(not p.is_symlink(), 'Ссылка в комплекте')
        if not p.is_file():
            continue
        require(not PRIVATE.search(p.relative_to(root).as_posix()), 'Закрытый файл в комплекте')
        if p.suffix.lower() in {'.zip', '.apk', '.aab'}:
            with ZipFile(p) as arc:
                for name in arc.namelist():
                    require(not PRIVATE.search(name.replace(chr(92), '/')), 'Закрытый файл внутри архива')


def matching(root, pattern):
    folder, mask = (root / pattern).parent, Path(pattern).name
    stem, brace, tail = mask.partition('{')
    masks = [stem + ext for ext in tail.rstrip('}').split(',')] if brace else [mask]
    def accepted(name, m):
        if m == '*':
            return True
        if m.startswith('*.'):
            return name.lower().endswith(m[1:].lower()) and len(name) > len(m) - 1
        if m.endswith('.*'):
            return name.startswith(m[:-1]) and len(name) > len(m) - 1
        return name == m
    if not folder.is_dir():
        return []
    return sorted(p for p in folder.iterdir() if p.is_file() and not p.is_symlink() and
                  not p.name.startswith('.') and p.stat().st_size and any(accepted(p.name, m) for m in masks))


def slots(root, signed=False):
    lines = ['channel\trule\tpath\tmin\tcheck\towner\tstatus\tevidence\tsaved_after_refresh\tprocessed_and_reviewed']
    counts = Counter()
    for pattern, item in rows():
        matches = matching(root, pattern)
        reason = next((v for k, v in OMIT.items() if pattern.startswith(k)), '')
        if reason or (not signed and pattern.startswith(BLOCK)):
            require(not matches, 'Лишний материал: ' + pattern)
            status = 'не применяется' if reason else 'заблокировано'
            evidence = reason or 'Нет проверенной подписи издателя. APK тестирования и неподписанный APK исключены'
        else:
            require(len({digest(p) for p in matches}) >= int(item['min']), 'Пусто или повтор: ' + pattern)
            status = 'локальный черновик'
            evidence = ', '.join(p.relative_to(root).as_posix() for p in matches)
        counts[status] += 1
        lines.append('\t'.join([item['channel'], item['rule'], pattern, item['min'], item['check'],
                                'издатель' if status == 'заблокировано' else 'команда Котосада', status, evidence, 'нет' if not reason else 'не применяется',
                                'не проверено' if not reason else 'не применяется']))
    return '\n'.join(lines) + '\n', counts


def client(path):
    with ZipFile(path) as z:
        require(all(entry.orig_filename == entry.filename for entry in z.infolist()),
                'Имя файла в ZIP зависит от платформы')
        names = z.namelist()
        require(len(names) == len({n.casefold() for n in names}) and names.count('index.html') == 1, f'{path}: index/дубли')
        require(sum(x.file_size for x in z.infolist()) <= 100_000_000, 'Размер до сжатия')
        for n in names:
            require(not PRIVATE.search(n.replace(chr(92), '/')), 'Закрытый файл внутри архива')
            require(re.fullmatch(r'[A-Za-z0-9_./-]+', n) and not n.startswith(('/', '.'))
                    and not {'', '.', '..'}.intersection(n.split('/'))
                    and Path(n).suffix.lower() in {'.txt', '.html', '.woff2', '.js', '.css', '.webp', '.svg', '.png', '.jpg'}
                    and (z.getinfo(n).external_attr >> 28) in {0, 8}, f'{path}: небезопасный путь {n}')
        return {name: z.read(name) for name in names}


def site(origin):
    require(not origin or ORIGIN.fullmatch(origin), 'Нужен только HTTPS-origin, без /, токенов, параметров и порта')
    data = client(REL / 'site.zip')
    html = data['index.html'].decode('utf8')
    require('<title>Котосад</title>' in html and 'lang="ru"' in html, 'Название сайта и язык')
    meta = ['<meta name="description" content="Собирайте тройки плодов и открывайте мелодии сада на 500 уровнях." />',
            '<link rel="icon" sizes="32x32" href="./favicon.png" />',
            '<link rel="apple-touch-icon" href="./icon.png" />',
            '<meta property="og:title" content="Котосад" />', '<meta property="og:type" content="website" />',
            '<meta property="og:description" content="Собирайте тройки плодов и открывайте мелодии сада!" />']
    if origin:
        meta.extend([f'<meta property="og:image" content="{origin}/social.jpg" />',
                     f'<meta property="og:url" content="{origin}/" />'])
    data['index.html'] = html.replace('</head>', '\n    '.join(meta) + '\n  </head>').encode()
    return data


def descriptions():
    text = (ROOT / 'docs/STORE.md').read_text('utf8')
    def part(label, lo, hi):
        s = text.split('## ' + label + '\n')[1].split('\n## ')[0].strip().split('\n\nЕсли для платформы')[0]
        require(lo <= len(s) <= hi, label + ': ' + str(len(s)))
        return s
    title = 'Котосад'
    short = part('Короткое описание', 1, 70)
    seo = part('Описание для SEO', 50, 160)
    about = part('Об игре', 100, 1000)
    rules = part('Как играть', 100, 1000)
    note = part('Комментарий для модератора', 1, 2048)
    tags = 'плитки, фрукты, коты, на внимание, тройки'
    slogan = 'Три плода, одна мелодия'
    require(len(title) <= 29 and short[0].isupper() and len(slogan) <= 32, 'Название, регистр, слоган')
    require(len(tags) <= 100 and len(tags.split(',')) <= 20 and tags.islower() and not tags.endswith('.'), 'Теги')
    def counts(rows, image):
        result = '\n## Поля и счётчики\n\nС пробелами и переводами строк LF; перепроверить счётчиком площадки.\n\n'
        for name, value, limit in rows:
            require(0 < len(value) <= limit, name)
            result += f'- {name}: {len(value)}/{limit}\n'
        return result + '\nГрафика: ' + image + '.\n'
    yandex = counts([('Название', title, 50), ('Короткое', short, 70), ('SEO', seo, 160), ('Об игре', about, 1000),
                     ('Как играть', rules, 1000), ('Ключевые слова', tags, 100), ('Комментарий', note, 2048)],
                    'yandex/common/icon.png, cover.png; без локальной замены')
    vk = counts([('Название', title, 29), ('Слоган', slogan, 32), ('Короткое', short, 108),
                 ('Описание', about + '\n\n' + rules, 2000)],
                'vk/icons и vk/images, общие с ОК')
    return {
        'copy/ru/facts.md': f'# {title} · ru · для одного игрока\n\n{seo}\n\n{about}\n\n{rules}\n\n'
            'Первые 30 секунд: нажмите «Играть» и выберите светлую плитку. С 11-го уровня следите за отсчётом. '
            'Откройте нижний ряд или соберите заказ кота раньше ради монет. Полный лоток без тройки — поражение. '
            'Шестерёнка ставит игру на паузу. Ход гостя остаётся на устройстве. Для облака, входа и рекламы нужна сеть. '
            'На Android всё автономно; удаление приложения может стереть прогресс. За успешное добровольное видео +40, '
            'за пропуск ничего. Есть постоянная задача по местной дате устройства, без общего срока окончания. '
            'Каждый день есть отдельное поле. Цветки открывают лозу; грядкам нужны соседи. '
            'Пропущенные букеты можно собрать повторно. Светлячки за деньги и восьмое место — только в тестовом каталоге.\n',
        'yandex/ru/card.md': f'# {title}\n\nРусский · ПК и телефон · головоломки, казуальные игры · 0+ на подтверждении.\n\n'
            f'## Короткое описание\n\n{short}\n\n## SEO\n\n{seo}\n\n## Об игре\n\n{about}\n\n## Как играть\n\n{rules}\n\n'
            f'Ключевые слова: {tags}\n\n## Для модератора\n\n{note}\n\n'
            'До отправки подтвердить имя разработчика, доступность рекламы, возраст, страны, CSP, теги и права. '
            'Только новый бесплатный выпуск. Не заменять клиент с ранее оплаченными правами.\n' + yandex,
        'vk/card.md': f'# {title}\n\nСлоган: {slogan}\n\nКороткое описание: {short}\n\n'
            f'## Описание\n\n{about}\n\n{rules}\n\nЯзык: русский. Игра для одного, головоломка. '
            'Проверить возраст, географию и канал поддержки до подачи.\n' + vk,
    }


def catalog():
    with (PROMO / 'catalog.csv').open(encoding='utf8') as stream:
        products = list(csv.DictReader(stream))
    require([p['id'] for p in products] == SKU, 'Изменился каталог')
    data = ['platform\tmode\tlang\tid\ttitle\tdescription\ttype\tcurrency\tprice\ticon\tunit\tamount\trepeatable\trestore\trefund\tstatus']
    for platform, currency in [('web', 'RUB'), ('vk', 'голоса'), ('ok', 'ОК'), ('yandex', 'ЯН')]:
        for p in products[:2 if platform == 'web' else 4]:
            k = p['id']
            kind = 'расходуемый' if k.startswith('kotogarden_') else 'постоянный'
            consumable = kind == 'расходуемый'
            unit = 'монета' if consumable else 'право'
            amount = k.split('_')[-1] if consumable else '1'
            restore = ('сверка платежа и остатка без повторной выдачи' if consumable
                       else 'проверка права при повторном входе в исходный профиль')
            refund = {'web': 'подтверждение оператором после кассы', 'vk': 'подписанный refunded',
                      'ok': 'учёт подтверждённого возврата оператором',
                      'yandex': 'ручная сверка у провайдера; до проверки не запускать'}[platform]
            data.append('\t'.join([platform, 'test', 'ru', k, p['title_ru'], p['description_ru'], kind,
                                   currency, '', 'icons/' + k + '.png', unit, amount, 'да' if consumable else 'нет',
                                   restore, refund, 'нет согласованной цены; продажи закрыты']))
    return '\n'.join(data) + '\n'


def gather(root, media, origin):
    for file in sorted((ROOT / 'src/art').iterdir()):
        if file.suffix in {'.webp', '.svg'}:
            put(root, 'sources/art/' + file.name, file)
    for n in ['cover.jpg', 'icon.png']:
        put(root, 'sources/art/' + n, PROMO / n)
    put(root, 'brand/developer.png', PROMO / 'publishing/developer.png')
    put(root, 'sources/art/layout.mjs', ROOT / 'scripts/publishing-art.mjs')
    put(root, 'sources/gameplay/edit.sh', ROOT / 'scripts/publishing-video.sh')
    for n in ['hero-desktop.jpg', 'hero-mobile.jpg', 'maskable.png']:
        put(root, 'yandex/common/' + n, PROMO / 'publishing' / n)
    for n, src in [('cover', 'cover-yandex'), ('icon', 'icon')]:
        put(root, f'yandex/common/{n}.png', PROMO / (src + '.png'))
    for i, n in enumerate(['gameplay', 'level-46', 'level-95', 'level-180', 'level-500'], 1):
        put(root, f'yandex/ru/desktop/0{i}-{n}.jpg', PROMO / (n + '.jpg'))
    for i, n in enumerate(['mobile', 'mobile-241', 'mobile-500'], 1):
        put(root, f'yandex/ru/mobile/0{i}-{n}.jpg', PROMO / (n + '.jpg'))
    for i, n in enumerate([1, 46, 95, 180, 500], 1):
        put(root, f'vk/screenshots/0{i}-level-{n}.jpg', PROMO / f'vk/level-{n}.jpg')
    for n, folder in [('catalog-278', 'icons'), ('universal-576', 'icons'), ('small-150', 'icons'),
                      ('favicon-32', 'icons'), ('launch-96', 'launch'), ('snippet-1120', 'images')]:
        put(root, f'vk/{folder}/{n}.png', PROMO / f'vk/{n}.png')
    put(root, 'vk/launch/animated.json', PROMO / 'publishing/animated.json')
    put(root, 'vk/attachments/records.jpg', PROMO / 'records.jpg')
    for src, dst in VIDEOS.items():
        put(root, dst, media / src)
        if src in INPUT:
            put(root, 'sources/gameplay/ru/' + src, media / src)
    put(root, 'yandex/build/game.zip', REL / 'yandex-ads.zip')
    put(root, 'vk/build/vk.zip', REL / 'vk.zip')
    put(root, 'ok/build/ok.zip', REL / 'ok.zip')
    put(root, 'web/offline/Kotogarden.html', REL / 'Kotogarden.html')
    for name, file in [('favicon.png', 'vk/favicon-32.png'), ('social.jpg', 'publishing/social.jpg'), ('icon.png', 'icon.png')]:
        put(root, 'web/preview/' + name, PROMO / file)
        put(root, 'web/build/' + name, PROMO / file)
    for path, data in site(origin).items():
        put(root, 'web/build/' + path, data)
    put(root, 'commerce/products.tsv', catalog())
    for k in SKU:
        put(root, 'commerce/icons/' + k + '.png', PROMO / (k + '.png'))
    put(root, 'rustore/icon.png', PROMO / 'icon.png')
    for dst, src in [('phone', 'screenshots'), ('tablet', 'tablet')]:
        for file in sorted((PROMO / 'rustore' / src).glob('*.jpg')):
            put(root, f'rustore/{dst}/{file.name}', file)
    card = json.loads((PROMO / 'rustore/listing.json').read_text('utf8'))
    put(root, 'rustore/listing.json', PROMO / 'rustore/listing.json')
    counters = []
    for k, limit in {'name': 30, 'shortDescription': 80, 'description': 4000, 'releaseNotes': 180}.items():
        counters.append(f"{k}: {len(card[k])}/{limit}")
        require(0 < len(card[k]) <= limit, k)
    put(root, 'rustore/card.md', '# ' + card['name'] + '\n\n' + '\n\n'.join(
        card[k] for k in ['type', 'categoryCandidate', 'distribution', 'ageCandidate', 'ageRationale',
                          'contentMarks', 'shortDescription', 'description', 'releaseNotes']) +
        '\n\nТеги: ' + ', '.join(card['keywordsCandidates']) +
        '.\n\nТелефон и планшет, русский. Контакты поддержки, права, страны, маркировку и категорию подтверждает издатель до подачи.\n\n'
        'Поля с пробелами (LF): ' + '; '.join(counters) + '. Значения в listing.json. Графика: icon.png, phone/, tablet/.\n')
    for name, text in descriptions().items():
        put(root, name, text)
    for src in (DOC / 'files').rglob('*.md'):
        put(root, src.relative_to(DOC / 'files').as_posix(), src)
    put(root, 'qa/evidence/SHA256SUMS-release.txt', REL / 'SHA256SUMS.txt')
    put(root, 'qa/evidence/level4-current.jpg', PROMO / 'publishing/level4-current.jpg')
    put(root, 'release.md', DOC / 'guide.md')

def validate_media(root):
    from PIL import Image
    dims = {
        'brand/developer.png': (512, 512), 'yandex/common/cover.png': (800, 470),
        'yandex/common/hero-desktop.jpg': (1560, 520), 'yandex/common/hero-mobile.jpg': (1400, 1400),
        'yandex/common/maskable.png': (512, 512), 'yandex/common/icon.png': (512, 512),
        'vk/icons/universal-576.png': (576, 576), 'vk/icons/catalog-278.png': (278, 278),
        'vk/icons/small-150.png': (150, 150), 'vk/icons/favicon-32.png': (32, 32),
        'vk/images/snippet-1120.png': (1120, 630), 'vk/launch/launch-96.png': (96, 96),
        'rustore/icon.png': (512, 512), 'web/preview/favicon.png': (32, 32),
        'web/preview/icon.png': (512, 512), 'web/preview/social.jpg': (1200, 630),
    }
    for folder, size, number in [('yandex/ru/desktop', (1280, 720), 5), ('yandex/ru/mobile', (720, 1280), 3),
                                  ('vk/screenshots', (1200, 600), 5), ('rustore/phone', (1080, 1920), 3),
                                  ('rustore/tablet', (2048, 1536), 3), ('commerce/icons', (256, 256), 4)]:
        files = sorted((root / folder).iterdir())
        require(len(files) == len(set(map(digest, files))) == number, f'{folder}: число уникальных изображений')
        dims.update({f.relative_to(root).as_posix(): size for f in files})
    for name, size in dims.items():
        p = root / name
        with Image.open(p) as im:
            require(im.size == size and im.format == ('PNG' if p.suffix == '.png' else 'JPEG'), f'{name}: формат/размер')
            im.load()
            if name.startswith('rustore/'):
                require(p.stat().st_size <= (5_000_000 if '/tablet/' in name else 3_000_000), name)
    anim = root / 'vk/launch/animated.json'
    obj = json.loads(anim.read_text('utf8'))
    require(anim.stat().st_size <= 24000 and (obj['w'], obj['h']) == (96, 96)
            and not obj['assets'] and obj['layers'] and obj['op'] > obj['ip'], 'Lottie')
    require(len({digest(root / p) for p in VIDEOS.values()}) == 6, 'Одинаковые видео')
    for src, path in VIDEOS.items():
        p = root / path
        if src in INPUT:
            require(digest(p) == INPUT[src] == digest(root / 'sources/gameplay/ru' / src), src)
        info = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams', '-show_format',
                                                  '-of', 'json', p]))
        video, *other = info['streams']
        portrait = '9x16' in path
        require(video['codec_name'] == 'h264' and video['pix_fmt'] in ('yuv420p', 'yuvj420p')
                and (video['width'], video['height']) == ((720, 1280) if portrait else (1280, 720)), path)
        require([s['codec_name'] for s in other] == ([] if src == 'highlight.mp4' else ['aac']), path + ': звук')
        require(0 < float(info['format']['duration']) <= 28 and p.stat().st_size <= 100_000_000, path)
        subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-threads', '2', '-i', p, '-f', 'null', '-'], check=True)
    print(f'{len(dims)} изображений, Lottie, {len(VIDEOS)} MP4: размеры, дорожки и декодирование OK')


def media_register(root):
    from PIL import Image
    out = ['path\tlang\tdevice\twidth\theight\tseconds\taudio\tSHA256\tupload\treopened_UTC']
    for p in sorted(root.rglob('*')):
        name = p.relative_to(root).as_posix()
        if not p.is_file() or name.split('/')[0] not in {'yandex', 'vk', 'ok', 'rustore', 'web', 'commerce'}:
            continue
        suffix = p.suffix.lower()
        if suffix == '.mp4':
            d = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_streams',
                       '-show_format', '-of', 'json', p]))
            v = next(x for x in d['streams'] if x['codec_type'] == 'video')
            w, h = v['width'], v['height']
            dur = d['format']['duration']
            audio = ','.join(x['codec_name'] for x in d['streams'] if x['codec_type'] == 'audio') or 'нет'
        elif suffix in {'.jpg', '.jpeg', '.png', '.webp'}:
            with Image.open(p) as im:
                w, h = im.size
            dur = audio = 'не применяется'
        elif name == 'vk/launch/animated.json':
            v = json.loads(p.read_text('utf8'))
            w, h, dur, audio = v['w'], v['h'], str((v['op']-v['ip'])/v['fr']), 'нет'
        else:
            continue
        device = ('планшет' if '/tablet/' in name else 'телефон' if any(x in name for x in
                  ['mobile', '9x16', '/phone/']) else 'ПК' if any(x in name for x in ['desktop','16x9'])
                  else 'общий')
        out.append('\t'.join(map(str, (name, 'ru', device, w, h, dur, audio, digest(p),
                                  'не загружено', 'не проверено'))))
    return '\n'.join(out) + '\n'


def verify_apk(p, cert):
    from android_apk import verify
    require(re.fullmatch('[a-f0-9]{64}', cert or ''), 'Не указан SHA-256 сертификата издателя')
    # Сначала проверяем состав без переноса APK в каталог выпуска.
    result = subprocess.check_output(['apksigner', 'verify', '--print-certs', p], text=True)
    require('KotoLocalTestingOnly' not in result and 'Android Debug' not in result and
            re.findall(r'(?im)^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]{64})$', result) == [cert],
            'Требуется подпись издателя с ожидаемым сертификатом')
    verify(p, APP, ROOT / 'dist/rustore/index.html', True)
    unsigned = ROOT / 'dist/android/kotogarden-offline-UNSIGNED.apk'
    with ZipFile(unsigned) as original, ZipFile(p) as signed:
        payload = [n for n in signed.namelist() if not n.startswith('META-INF/')]
        require(sorted(payload) == sorted(original.namelist())
                and all(signed.read(n) == original.read(n) for n in payload), 'Изменено содержимое после подписи')


def manifest(root):
    preflight(root)
    lines = []
    for p in sorted(root.rglob('*')):
        require(not p.is_symlink(), 'Символическая ссылка: ' + str(p))
        if p.is_file() and p != root / 'SHA256SUMS.txt':
            name = p.relative_to(root).as_posix()
            require(p.stat().st_size and re.fullmatch(r'[\w./-]+', name, re.ASCII)
                    and not name.startswith('.') and '/.' not in name
                    and p.suffix.lower() in {'.md', '.tsv', '.txt', '.zip', '.apk', '.mp4', '.jpg', '.png', '.svg',
                                     '.webp', '.html', '.mjs', '.js', '.css', '.woff2', '.json', '.sh'}, name)
            lines.append(digest(p) + '  ' + name)
    return '\n'.join(lines) + '\n'


def check(root, cert, draft):
    require(root.is_dir() and not root.is_symlink(), 'Нужна папка публикации')
    preflight(root)
    require((root / 'SHA256SUMS.txt').read_text('ascii') == manifest(root), 'Состав или SHA-256 не совпадает')
    meta = json.loads((root / 'build.json').read_text('utf8'))
    require(meta['tree'] == git('rev-parse', 'HEAD^{tree}') and meta['commit'] == git('rev-parse', 'HEAD'),
            'Другая ревизия Git')
    require(meta['reference'] == REF, 'Устаревшая инструкция')
    require(meta['certificate'] == cert, 'Сверьте отпечаток с независимым источником издателя')
    require((root / 'qa/media.tsv').read_text('utf8') == media_register(root), 'Изменилась ведомость медиа')
    inv, counts = slots(root, bool(cert))
    require((root / 'inventory.tsv').read_text('utf8') == inv, 'Изменён состав ведомости')
    require((root / 'commerce/products.tsv').read_text('utf8') == catalog(), 'SKU не совпадают')
    for name, text in descriptions().items():
        require((root / name).read_text('utf8') == text, name)
    for client_path, archive in [('yandex/build/game.zip', 'yandex-ads.zip'), ('vk/build/vk.zip', 'vk.zip'),
                                 ('ok/build/ok.zip', 'ok.zip'),
                                 ('web/offline/Kotogarden.html', 'Kotogarden.html')]:
        p = root / client_path
        require(digest(p) == digest(REL / archive), archive)
        if p.suffix == '.zip':
            client(p)
        if client_path.endswith('.zip'):
            require(list(p.parent.iterdir()) == [p], 'Уберите лишние файлы из ' + str(p.parent))
    web = site(meta['origin'])
    for name in ['favicon.png', 'social.jpg', 'icon.png']:
        web[name] = (root / 'web/preview' / name).read_bytes()
    folder = root / 'web/build'
    require({p.relative_to(folder).as_posix() for p in folder.rglob('*') if p.is_file()} == set(web),
            'Посторонние файлы в web/build')
    for name, content in web.items():
        require((root / 'web/build' / name).read_bytes() == content, 'Клиент сайта: ' + name)
    validate_media(root)
    builds = list((root / 'rustore/build').iterdir())
    require(len(builds) == int(bool(cert)), 'Посторонние файлы в rustore/build')
    if cert:
        verify_apk(root / 'rustore/build/kotogarden.apk', cert)
    print('64 позиции:', dict(counts), '· локальный комплект, не разрешение на публикацию')
    if not draft and not cert:
        raise ValueError('rustore/build: требуется подписанный APK и подтверждённый сертификат издателя')


# Передачу в магазин делает издатель по полям; это не автоматическая подача.
def export_channels(root, destination, cert):
    from zipfile import ZIP_DEFLATED
    require(not destination.exists(), 'Нужна новая папка каналов')
    preflight(root)
    destination.mkdir(parents=True)
    # Явные разрешённые имена: новый внутренний файл рядом с карточкой не станет публичным.
    ya = {'build/game.zip','ru/card.md','common/icon.png','common/cover.png','common/maskable.png',
          'common/hero-desktop.jpg','common/hero-mobile.jpg'}
    ya.update(n.removeprefix('yandex/') for n in VIDEOS.values() if n.startswith('yandex/'))
    ya.update('ru/desktop/%02d-%s.jpg' % (i,n) for i,n in enumerate(
              ['gameplay','level-46','level-95','level-180','level-500'],1))
    ya.update('ru/mobile/%02d-%s.jpg' % (i,n) for i,n in enumerate(['mobile','mobile-241','mobile-500'],1))
    vk = {'build/vk.zip','card.md','launch/animated.json','launch/launch-96.png','attachments/records.jpg',
          'images/snippet-1120.png','icons/universal-576.png','icons/catalog-278.png','icons/small-150.png',
          'icons/favicon-32.png','video/promo.mp4','video/highlight.mp4'}
    vk.update('screenshots/%02d-level-%d.jpg' % (i,n) for i,n in enumerate([1,46,95,180,500],1))
    ru = {'card.md','faq.md','legal/privacy.md','listing.json','icon.png'}
    if cert:
        ru.add('build/kotogarden.apk')
    for section, source in [('phone','screenshots'),('tablet','tablet')]:
        ru.update(section + '/' + p.name for p in (PROMO / 'rustore' / source).glob('*.jpg'))
    allowed = {'yandex': ya, 'vk':vk, 'ok':{'build/ok.zip','card.md'},
               'web': set(client(REL/'site.zip')) | {'favicon.png','icon.png','social.jpg'},'rustore':ru}
    records = []
    for channel, permitted in allowed.items():
        name = channel + ('-materials-only' if channel == 'rustore' and not cert else '-files') + '.zip'
        path = destination / name
        base = root / ('web/build' if channel == 'web' else channel)
        chosen = [base / n for n in sorted(permitted) if (base / n).is_file()]
        require(chosen and all(not PRIVATE.search(f.name) for f in chosen), channel)
        with ZipFile(path, 'x', compression=ZIP_DEFLATED, compresslevel=1) as archive:
            for f in chosen:
                n = f.relative_to(root / ('web/build' if channel == 'web' else channel)).as_posix()
                archive.writestr(ZipInfo(n), f.read_bytes())
        with ZipFile(path) as archive:
            require(not archive.testzip() and len(archive.namelist()) == len(chosen), channel)
        records.append(digest(path) + '  ' + name)
    put(destination,'SHA256SUMS.txt','\n'.join(records) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['init', 'pack', 'check', 'export'])
    parser.add_argument('directory', type=Path)
    parser.add_argument('--media', type=Path)
    parser.add_argument('--output', type=Path, help='новый каталог пяти архивов для export')
    parser.add_argument('--origin', default='')
    parser.add_argument('--draft', action='store_true', help='допустить только известный пропуск подписанного APK')
    parser.add_argument('--signed-apk', type=Path)
    parser.add_argument('--certificate', help='доверенный SHA-256 сертификата издателя, 64 строчных hex-символа')
    args = parser.parse_args()
    root = args.directory
    cert = args.certificate
    if args.action in {'export','check'}:
        check(root, cert, args.draft)
        if args.action == 'export':
            require(args.output, 'Укажите --output для пяти архивов')
            export_channels(root, args.output, cert)
        return
    require(not root.exists() and not root.is_symlink(), 'Укажите новую папку: результаты не перезаписываются')
    if args.action == 'pack':
        require(args.media and args.media.is_dir(), 'Укажите --media с шестью MP4')
        require(bool(cert) == bool(args.signed_apk), 'Нужны одновременно подписанный APK и SHA-256 сертификата издателя')
        require(not git('status', '--porcelain', '--untracked-files=normal'), 'Сначала зафиксируйте файлы в Git')
        require(not (root.parent / (root.name + '.zip')).exists(), 'Архив с таким именем уже есть')
        if cert:
            verify_apk(args.signed_apk, cert)
    root.mkdir(parents=True)
    for pattern, _ in rows():
        (root / pattern).parent.mkdir(exist_ok=True, parents=True)
    if args.action == 'init':
        put(root, 'inventory.tsv', (DOC / 'inventory.tsv').read_text('utf8').replace('{lang}', 'ru'))
        put(root, 'release.md', DOC / 'guide.md')
        return
    if cert:
        put(root, 'rustore/build/kotogarden.apk', args.signed_apk)
    meta = {'commit': git('rev-parse', 'HEAD'), 'tree': git('rev-parse', 'HEAD^{tree}'),
            'reference': REF, 'origin': args.origin, 'certificate': cert,
            'createdUTC': datetime.now(timezone.utc).isoformat(), 'languages': ['ru'], 'devices': ['desktop', 'mobile']}
    put(root, 'build.json', json.dumps(meta, indent=2) + '\n')
    gather(root, args.media, args.origin)
    preflight(root)
    put(root, 'qa/media.tsv', media_register(root))
    put(root, 'inventory.tsv', slots(root, bool(cert))[0])
    put(root, 'SHA256SUMS.txt', manifest(root))
    check(root, cert, args.draft)
    path = root.parent / (root.name + '.zip')
    with ZipFile(path, 'x') as out:
        for p in sorted(root.rglob('*')):
            name = p.relative_to(root).as_posix()
            if p.is_file():
                out.writestr(ZipInfo(name), p.read_bytes())
            elif not any(p.iterdir()):
                directory = ZipInfo(name + '/')
                directory.external_attr = (0o40755 << 16) | 0x10
                out.writestr(directory, b'')
    with ZipFile(path) as z:
        require(not z.testzip(), 'Ошибка CRC архива')
    print(digest(path), path.name)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit('Ошибка: ' + str(error))
