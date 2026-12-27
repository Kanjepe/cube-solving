"""Stage 1 structural checks: generated output, PWA files, deduplicated Pro pages,
accessibility hooks. Browser behaviour is covered by test_stage1_browser.cjs."""
import json
import os
import re
import struct
import subprocess
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


class TestBuildIsCurrent(unittest.TestCase):
    def test_generated_file_matches_sources(self):
        before = read('cube-solving.html')
        subprocess.run([sys.executable, os.path.join(ROOT, '_build', 'pro_blocks.py'), '--check'],
                       cwd=ROOT, check=True, capture_output=True)
        subprocess.run([sys.executable, os.path.join(ROOT, '_build', 'assemble.py')],
                       cwd=ROOT, check=True, capture_output=True)
        self.assertEqual(before, read('cube-solving.html'), 'cube-solving.html is stale; rebuild it')

    def test_vercel_root_rewrite_kept(self):
        cfg = json.loads(read('vercel.json'))
        self.assertIn({'source': '/', 'destination': '/cube-solving.html'}, cfg['rewrites'])


class TestLegacySummariesRemoved(unittest.TestCase):
    def test_old_2x2_summary_and_tips_removed(self):
        for rel in ('cube-solving.html', '2x2/rubiks-2x2-guide.html'):
            s = read(rel)
            self.assertNotIn('Kopsavilkums — visi algoritmi', s, rel)
            self.assertNotRegex(s, r'<section id="(a2-)?cheat">', rel)
            self.assertNotRegex(s, r'<section id="(a2-)?padomi">', rel)
        s = read('cube-solving.html')
        # The conflicting beginner "blakus stūri" row of the old summary is gone.
        self.assertNotIn('3A. Blakus stūri', s)
        self.assertNotIn('3B. Pretēji stūri', s)

    def test_old_pyraminx_tips_removed(self):
        for rel in ('cube-solving.html', 'pyraminx/rubiks-pyraminx-guide.html'):
            s = read(rel)
            self.assertNotIn('Padomi un biežākās kļūdas <span class="rule">', s, rel)
            self.assertNotRegex(s, r'<section id="(py-)?padomi">', rel)

    def test_tips_consolidated_once_on_reference_pages(self):
        s = read('cube-solving.html')
        self.assertEqual(s.count('<details class="g2p-tips">'), 1)
        self.assertEqual(s.count('<details class="gpp-tips">'), 1)
        a2 = s[s.index('id="a2-cheat-pro"'):]
        a2 = a2[:a2.index('</section>')]
        self.assertIn('g2p-tips', a2)
        py = s[s.index('id="py-cheat-pro"'):]
        py = py[:py.index('</section>')]
        self.assertIn('gpp-tips', py)

    def test_beginner_final_step_algorithm_consistent(self):
        s = read('cube-solving.html')
        step3 = s[s.index('data-g2-page="3"'):]
        step3 = step3[:step3.index('</section>')]
        self.assertIn("L' U R' D2 R U' R' D2 R2", step3)
        tips = s[s.index('<details class="g2p-tips">'):]
        tips = tips[:tips.index('</details>')]
        self.assertIn("L' U R' D2 R U' R' D2 R2", tips)
        self.assertNotIn("R U R' U' R' F R2", tips)


class TestPwaFiles(unittest.TestCase):
    def test_manifest_valid(self):
        m = json.loads(read('manifest.webmanifest'))
        self.assertEqual(m['display'], 'standalone')
        self.assertEqual(m['lang'], 'lv')
        self.assertEqual(m['start_url'], './')
        self.assertTrue(m['name'])
        self.assertTrue(m['short_name'])
        self.assertRegex(m['theme_color'], r'^#[0-9A-Fa-f]{6}$')
        self.assertIn(m['theme_color'].upper(), read('_build/shell-top.html').upper())
        sizes = {i['sizes'] for i in m['icons']}
        self.assertIn('192x192', sizes)
        self.assertIn('512x512', sizes)
        for icon in m['icons']:
            self.assertTrue(os.path.isfile(os.path.join(ROOT, icon['src'])), icon['src'])
        s = read('cube-solving.html')
        self.assertIn('<link rel="manifest" href="manifest.webmanifest">', s)
        self.assertIn('name="theme-color"', s)

    def test_icons_are_png_of_declared_size(self):
        for name, size in (('icon-192.png', 192), ('icon-512.png', 512), ('icon-maskable-512.png', 512)):
            with open(os.path.join(ROOT, name), 'rb') as f:
                data = f.read(24)
            self.assertEqual(data[:8], b'\x89PNG\r\n\x1a\n', name)
            w, h = struct.unpack('>II', data[16:24])
            self.assertEqual((w, h), (size, size), name)

    def test_favicon_present_and_linked(self):
        with open(os.path.join(ROOT, 'favicon.ico'), 'rb') as f:
            head = f.read(4)
        self.assertEqual(head, b'\x00\x00\x01\x00')
        s = read('cube-solving.html')
        self.assertIn('href="favicon.ico"', s)
        self.assertIn('href="icon.svg" type="image/svg+xml"', s)

    def test_service_worker_precaches_shell(self):
        sw = read('sw.js')
        self.assertIn("var CACHE = 'cube-solving-v1';", sw)
        for asset in ('./', './cube-solving.html', './manifest.webmanifest', './favicon.ico',
                      './icon.svg', './icon-192.png', './icon-512.png'):
            self.assertIn("'%s'" % asset, sw)
        self.assertIn("req.mode === 'navigate'", sw)
        self.assertIn("serviceWorker.register('sw.js')", read('cube-solving.html'))

    def test_wake_lock_toggle_present(self):
        s = read('cube-solving.html')
        self.assertIn('id="tb-wake"', s)
        self.assertIn('Ekrāns nomodā', s)
        self.assertIn("navigator.wakeLock.request('screen')", s)
        self.assertIn("'wakeLock' in navigator", s)
        self.assertIn('visibilitychange', s)


class TestAccessibilityMarkup(unittest.TestCase):
    def test_visible_h1_in_each_guide(self):
        s = read('cube-solving.html')
        for ns in ('g2', 'g3', 'gpy', 'g2p', 'g3p', 'gpp'):
            self.assertEqual(s.count('<h1 class="%s-eyebrow">' % ns), 1, ns)
            self.assertNotIn('<p class="%s-eyebrow">' % ns, s)

    def test_toggle_buttons_have_aria_pressed(self):
        s = read('cube-solving.html')
        top = s[s.index('<div class="topbar"'):s.index('</div>\n</div>\n\n<nav')]
        buttons = re.findall(r'<button[^>]*class="tabbtn (?:cubebtn|lvlbtn)[^"]*"[^>]*>', s)
        self.assertEqual(len(buttons), 5)
        for b in buttons:
            self.assertIn('aria-pressed=', b)
        self.assertIn("setAttribute('aria-pressed'", s)

    def test_static_svgs_named_or_hidden(self):
        s = read('cube-solving.html')
        for tag in re.findall(r'<svg\b[^>]*>', s):
            named = 'aria-label=' in tag or 'aria-labelledby=' in tag or 'aria-hidden="true"' in tag
            self.assertTrue(named, tag[:120])

    def test_back_arrow_present(self):
        s = read('cube-solving.html')
        self.assertRegex(s, r'<button type="button" class="tb-back" id="tb-back" aria-label="Atpakaļ"')
        self.assertIn("backBtn.addEventListener('click', function () { history.back(); });", s)

    def test_no_cyrillic_text(self):
        for rel in ('cube-solving.html', 'manifest.webmanifest', 'sw.js'):
            self.assertIsNone(re.search('[\u0400-\u04FF]', read(rel)), rel)


if __name__ == '__main__':
    unittest.main()
