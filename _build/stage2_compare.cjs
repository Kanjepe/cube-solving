'use strict';
const E = require('./stage2_engine.js');
const { spawnSync } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
function jsKey(cube) {
  return cube.cubies.map(c => c.pos.join(',') + ':' + Object.keys(c.st).sort().map(k => k + '=' + c.st[k]).join(';')).sort().join('|');
}
const cubeAlgs = [];
const faces = ['R','L','U','D','F','B','r','u','f','M','E','S','x','y','z'];
const suf = ['', "'", '2'];
for (let i = 0; i < 20; i++) {
  const a = [];
  for (let j = 0; j < 18; j++) a.push(faces[Math.floor(rnd()*faces.length)] + suf[Math.floor(rnd()*3)]);
  cubeAlgs.push(a.join(' '));
}
const pyCube = spawnSync('python3', ['-c', `
import json, sys
sys.path.insert(0, "_build")
from verify_algs import Cube
algs = json.loads(sys.stdin.read())
out = []
for alg in algs:
    c = Cube()
    c.apply(alg)
    parts = []
    for pos, st in c.cubies:
        stick = ";".join("%d,%d,%d=%s" % (d[0], d[1], d[2], st[d]) for d in sorted(st))
        parts.append("%d,%d,%d:%s" % (pos[0], pos[1], pos[2], stick))
    out.append("|".join(sorted(parts)))
print(json.dumps(out))
`], {input: JSON.stringify(cubeAlgs), encoding: 'utf8', cwd: root});
if (pyCube.status !== 0) { console.error(pyCube.stderr); process.exit(1); }
const cubeRef = JSON.parse(pyCube.stdout);
let cubeMism = 0;
cubeAlgs.forEach((alg, i) => { const c = new E.Cube(3); c.apply(alg); if (jsKey(c) !== cubeRef[i]) cubeMism++; });
const pyAlgs = [];
const pf = ['U','L','R','B','u','l','r','b'];
for (let i = 0; i < 20; i++) {
  const a = [];
  for (let j = 0; j < 16; j++) a.push(pf[Math.floor(rnd()*pf.length)] + (rnd() < 0.5 ? "'" : ''));
  pyAlgs.push(a.join(' '));
}
const pyPy = spawnSync('python3', ['-c', `
import json, sys
sys.path.insert(0, "_build")
from pyraminx_sim import Pyraminx
algs = json.loads(sys.stdin.read())
out = []
for alg in algs:
    p = Pyraminx()
    p.apply(alg)
    def ser(g):
        return "|".join(k + ":" + ";".join(f + "=" + g[k][f] for f in sorted(g[k])) for k in sorted(g))
    out.append("#".join(ser(getattr(p, name)) for name in ("edges", "axials", "tips")))
print(json.dumps(out))
`], {input: JSON.stringify(pyAlgs), encoding: 'utf8', cwd: root});
if (pyPy.status !== 0) { console.error(pyPy.stderr); process.exit(1); }
const pyRef = JSON.parse(pyPy.stdout);
let pyMism = 0;
pyAlgs.forEach((alg, i) => { const p = new E.Pyraminx(); p.apply(alg); if (p.key() !== pyRef[i]) pyMism++; });
console.log(JSON.stringify({cubeMism, pyMism, cubeN: cubeAlgs.length, pyN: pyAlgs.length}));
