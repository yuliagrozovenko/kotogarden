"""Регрессии упаковки, включая отрицательные сценарии. Никаких внешних запросов."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from unittest import TestCase, main
import publication as pub


class Publication(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_inventory(self):
        self.assertEqual(len(list(pub.rows())), 64)
        self.assertEqual({r['channel'] for _, r in pub.rows()}, {'common', 'yandex', 'vk', 'ok', 'web', 'rustore'})
        self.assertIn('yandex/ru/mobile/*.{jpg,jpeg,png}', dict(pub.rows()))
        self.assertIn('yandex/ru/desktop/*.{jpg,jpeg,png}', dict(pub.rows()))
        self.assertEqual(len(pub.catalog().splitlines()) - 1, 14)
        self.assertNotIn('web\ttest\tru\tkotogarden_100', pub.catalog())
        self.assertIn('vk\ttest\tru\tkotogarden_500', pub.catalog())
        self.assertIn('монета\t500\tда', pub.catalog())
        self.assertEqual(pub.catalog().count('право\t1\tнет'), 8)
        self.assertIn('Короткое: 50/70', pub.descriptions()['yandex/ru/card.md'])
        self.assertEqual(len(pub.descriptions()), 3)

    def test_archive_shape(self):
        path = self.root / 'game.zip'
        for extra in ('../outside.js', '/abs.txt', 'nested/.env', 'тест.js', 'src/data.json', 'a//b.js',
                      r'assets\evil.js', 'assets/../index.html'):
            with self.subTest(extra=extra):
                with ZipFile(path, 'w') as z:
                    z.writestr('index.html', 'ok')
                    z.writestr(extra, 'bad')
                with self.assertRaises(ValueError):
                    pub.client(path)
        with ZipFile(path, 'w') as z:
            z.writestr('folder/index.html', 'nested')
        with self.assertRaises(ValueError):
            pub.client(path)

    def test_website(self):
        self.assertNotIn(b'og:image', pub.site('')['index.html'])
        self.assertIn(b'https://garden.test/social.jpg', pub.site('https://garden.test')['index.html'])
        for origin in ('https://a.test/', 'http://garden.test', 'https://x@garden.test',
                       'https://garden.test/?code=1', 'https://garden.test" onclick="x'):
            with self.assertRaises(ValueError):
                pub.site(origin)

    def test_missing_and_duplicate(self):
        for pattern, item in pub.rows():
            if pattern.startswith(pub.BLOCK) or any(pattern.startswith(p) for p in pub.OMIT):
                continue
            for i in range(int(item['min'])):
                name = pattern.replace('*', str(i)).split('{')[0]
                if '{' in pattern:
                    name += pattern.split('{')[1].split(',')[0]
                pub.put(self.root, name, str(i))
        _, counts = pub.slots(self.root)
        self.assertEqual(counts['заблокировано'], 1)
        self.assertEqual(counts['не применяется'], 9)
        self.assertEqual(counts['локальный черновик'], 54)
        p = self.root / 'rustore/build/demo.apk'
        pub.put(self.root, 'rustore/build/demo.apk', b'not signed')
        with self.assertRaisesRegex(ValueError, 'Лишний'):
            pub.slots(self.root)
        p.unlink()
        (self.root / 'rustore/tablet/2.jpg').write_text('0')
        with self.assertRaisesRegex(ValueError, 'rustore/tablet'):
            pub.slots(self.root)
        (self.root / 'yandex/ru/mobile/0.jpg').unlink()
        with self.assertRaisesRegex(ValueError, 'yandex/ru/mobile'):
            pub.slots(self.root)

    def test_integrity(self):
        pub.put(self.root, 'ok/card.md', 'текст')
        with self.assertRaises(ValueError):
            pub.put(self.root, 'ok/card.md', 'замена')
        before = pub.manifest(self.root)
        (self.root / 'ok/card.md').write_text('замена')
        self.assertNotEqual(before, pub.manifest(self.root))
        (self.root / 'ok/link.md').symlink_to('card.md')
        with self.assertRaises(ValueError):
            pub.manifest(self.root)


if __name__ == '__main__':
    main()
