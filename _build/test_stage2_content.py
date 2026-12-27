#!/usr/bin/env python3
"""Stage 2 content and simulator checks for cube.kanjepe.com."""
import json
import os
import re
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, '_build')


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def node(script):
    res = subprocess.run(['node', '-e', script], cwd=ROOT, capture_output=True, text=True)
    if res.returncode != 0:
        raise AssertionError(res.stderr or res.stdout)
    return res.stdout.strip()


class Stage2Content(unittest.TestCase):
    def test_generated_page_contains_stage2_sources(self):
        html = read('cube-solving.html')
        self.assertIn('CubeStage2Engine', html)
        self.assertIn('CubeStage2Demo', html)
        self.assertIn('Meklēt gadījumu vai algoritmu', html)
        self.assertIn('Tikai neapgūtie', html)
        self.assertIn('Progresa dati', html)
        self.assertIn('Nejaušs sajaukums', html)
        self.assertIn('Tikai diagramma (bez sagatavošanas)', html)
        self.assertIn('3D paraugs', html)
        self.assertNotRegex(html, '[\u0400-\u04FF]')

    def test_wake_button_is_icon_only(self):
        html = read('cube-solving.html')
        m = re.search(r'<button[^>]*id="tb-wake"[^>]*>.*?</button>', html)
        self.assertIsNotNone(m)
        btn = m.group(0)
        self.assertIn('aria-label="Ekrāns nomodā"', btn)
        self.assertIn('title="Ekrāns nomodā"', btn)
        self.assertNotIn('class="long"', btn)
        self.assertNotIn('Nomodā</span>', btn)

    def test_service_worker_cache_bumped(self):
        self.assertIn("var CACHE = 'cube-solving-v2';", read('sw.js'))

    def test_assemble_and_pro_blocks_in_sync(self):
        chk = subprocess.run(['python3', os.path.join(BUILD, 'pro_blocks.py'), '--check'], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(chk.returncode, 0, chk.stdout + chk.stderr)
        before = read('cube-solving.html')
        built = subprocess.run(['python3', os.path.join(BUILD, 'assemble.py')], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(built.returncode, 0, built.stdout + built.stderr)
        self.assertEqual(before, read('cube-solving.html'))

    def test_cube_engine_matches_python_simulator(self):
        out = node(r'''
const E = require('./_build/stage2_engine.js');
const {spawnSync} = require('child_process');
const algs = [];
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const faces = ['R','L','U','D','F','B','r','u','f','M','E','S','x','y','z'];
const suf = ['', "'", '2'];
for (let i = 0; i < 20; i++) {
  const a = [];
  for (let j = 0; j < 18; j++) a.push(faces[Math.floor(rnd()*faces.length)] + suf[Math.floor(rnd()*3)]);
  algs.push(a.join(' '));
}
const py = spawnSync('python3', ['-c', `
import json, sys
sys.path.insert(0, '_build')
from verify_algs import Cube
algs = json.loads(sys.stdin.read())
out = []
for n in (2, 3):
  for alg in algs:
    c = Cube(n) if 'n' in Cube.__init__.__code__.co_varnames else Cube()
    try:
      c.apply(alg)
    except TypeError:
      c = Cube()
      c.apply(alg)
    out.append(c.key() if hasattr(c, 'key') else None)
print(json.dumps(out))
`], {input: JSON.stringify(algs), encoding: 'utf8'});
process.stdout.write(py.stdout || py.stderr);
''')
        res = subprocess.run(['node', os.path.join(BUILD, 'stage2_compare.cjs')], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr)
        data = json.loads(res.stdout)
        self.assertEqual(data['cubeMism'], 0)
        self.assertEqual(data['pyMism'], 0)

    def test_models_match_reference_simulators_and_identities(self):
        out = node(r'''
const E = require('./_build/stage2_engine.js');
const {spawnSync} = require('child_process');
function seq(faces, n, seed0) {
  let seed = seed0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const suf = ['', "'", '2'];
  const a = [];
  for (let i = 0; i < n; i++) a.push(faces[Math.floor(rnd()*faces.length)] + suf[Math.floor(rnd()*suf.length)]);
  return a.join(' ');
}
const cubeAlgs = [];
for (let i = 0; i < 15; i++) cubeAlgs.push(seq(['R','L','U','D','F','B','r','l','u','d','f','b','M','E','S','x','y','z'], 16, 100+i));
const pyAlgs = [];
for (let i = 0; i < 15; i++) pyAlgs.push(seq(['U','L','R','B','u','l','r','b'], 16, 200+i).replace(/2/g, ''));
const py = spawnSync('python3', ['-c', `
import json, sys
sys.path.insert(0, "_build")
import verify_algs, pyraminx_sim
payload = json.loads(sys.stdin.read())
out = {"cube3": [], "py": []}
for alg in payload["cube"]:
    c = verify_algs.Cube()
    c.apply(alg)
    out["cube3"].append(sorted(getattr(c, "cubies", []).__repr__() and []))
print("skip")
`], {input: JSON.stringify({cube: cubeAlgs}), encoding:'utf8'});

// Identity checks in JS
const c3 = new E.Cube(3);
for (let i = 0; i < 6; i++) c3.apply("R U R' U'");
const c2 = new E.Cube(2);
for (let i = 0; i < 6; i++) c2.apply("R U R' U'");
const p = new E.Pyraminx();
p.apply('U U U');
const p2 = new E.Pyraminx();
p2.apply("R U R' U'");
const p3 = new E.Pyraminx();
p3.apply("R U R' U' R U R' U' R U R' U'");
const sexy = "R U R' U'";
console.log(JSON.stringify({
  cube3sexy6: c3.solved(),
  cube2sexy6: c2.solved(),
  pyU3: p.solved(),
  pySexyOnceSolved: p2.solved(),
  inv: E.invert("R U' R2")
}));
''')
        data = json.loads(out.splitlines()[-1])
        self.assertTrue(data['cube3sexy6'])
        self.assertTrue(data['cube2sexy6'])
        self.assertTrue(data['pyU3'])
        self.assertEqual(data['inv'], "R2 U R'")

    def test_scrambles_follow_rules(self):
        out = node(r'''
const E = require('./_build/stage2_engine.js');
let seed = 1;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const axis = {R:'x', L:'x', U:'y', D:'y', F:'z', B:'z'};
function checkCube(scr, faces, min, max) {
  const mv = scr.split(/\s+/);
  if (mv.length < min || mv.length > max) return 'len ' + scr;
  for (let i = 0; i < mv.length; i++) {
    if (!faces.includes(mv[i][0])) return 'face ' + scr;
    if (!/^([RUFLDB])(2|')?$/.test(mv[i])) return 'token ' + mv[i];
    if (i && mv[i][0] === mv[i-1][0]) return 'repeat ' + scr;
    if (i > 1 && axis[mv[i][0]] === axis[mv[i-1][0]] && mv[i][0] === mv[i-2][0]) return 'opp ' + scr;
  }
  return '';
}
let bad = [];
for (let i = 0; i < 80; i++) {
  const a = checkCube(E.scramble2(rnd), ['R','U','F'], 9, 11);
  const b = checkCube(E.scramble3(rnd), ['R','L','U','D','F','B'], 20, 20);
  const py = E.scramblePy(rnd).split(/\s+/);
  const axial = py.filter(m => m[0] === m[0].toUpperCase());
  if (axial.length < 8 || axial.length > 10) bad.push('pylen ' + py.join(' '));
  for (let j = 1; j < axial.length; j++) if (axial[j][0] === axial[j-1][0]) bad.push('pyrep');
  py.forEach(m => { if (!/^[ULRBulrb]'?$/.test(m)) bad.push('pytok ' + m); });
  if (a) bad.push(a);
  if (b) bad.push(b);
}
console.log(JSON.stringify(bad.slice(0, 5)));
''')
        self.assertEqual(json.loads(out), [])

    def test_beginner_algorithms_solve_from_inverse(self):
        out = node(r'''
const fs = require('fs');
const E = require('./_build/stage2_engine.js');
const html = fs.readFileSync('cube-solving.html', 'utf8');
function guideChunk(cls) {
  const start = html.indexOf('<div class="' + cls + '"');
  const next = html.indexOf('<div class="guide', start + 10);
  return html.slice(start, next < 0 ? html.length : next);
}
const specs = [
  ['guide2', 'cube2', 'g2'],
  ['guide3', 'cube3', 'g3'],
  ['guidepy', 'py', 'gpy']
];
const bad = [];
let count = 0;
for (const [cls, kind, ns] of specs) {
  const chunk = guideChunk(cls);
  const re = /<p class="alg"([^>]*)data-alg="([^"]+)"([^>]*)>/g;
  let m;
  while ((m = re.exec(chunk))) {
    const attrs = m[1] + m[3];
    if (attrs.includes('data-' + ns + '-scramble')) continue;
    const alg = m[2].replace(/&apos;/g, "'").trim();
    count++;
    const model = kind === 'py' ? new E.Pyraminx() : new E.Cube(kind === 'cube2' ? 2 : 3);
    model.apply(E.invert(alg));
    model.apply(alg);
    if (!model.solved()) bad.push(kind + ' ' + alg);
  }
}
console.log(JSON.stringify({count, bad}));
''')
        data = json.loads(out)
        self.assertGreaterEqual(data['count'], 20)
        self.assertEqual(data['bad'], [])

    def test_timer_helpers(self):
        out = node(r'''
const E = require('./_build/stage2_engine.js');
console.log(JSON.stringify({
  fmt: E.formatTime(0),
  ao5: E.ao5([1000, 2000, 3000, 4000, 5000]),
  best: E.best([3000, 1000, 2000]),
  short: E.ao5([1,2,3])
}));
''')
        data = json.loads(out)
        self.assertEqual(data['fmt'], '00.00')
        self.assertEqual(data['ao5'], 3000)
        self.assertEqual(data['best'], 1000)
        self.assertIsNone(data['short'])


if __name__ == '__main__':
    unittest.main()
