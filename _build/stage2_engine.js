/* Stage 2 engine: cube + Pyraminx models, random scrambles, timer stats, 3D geometry.
   Pure logic (no DOM) so Node tests can compare it with the Python simulators in _build/.
   Cube conventions follow _build/verify_algs.py (x -> R, y -> U, z -> F; clockwise from outside).
   Pyraminx conventions follow _build/pyraminx_sim.py (vertex cycles, clockwise looking at the vertex). */
(function (root) {
  'use strict';

  /* ---------------- Cube (2x2 uses the same model; only corners matter) ---------------- */
  var AXES = { x: 0, y: 1, z: 2 };
  function rotVec(v, axis, quarter) {
    var x = v[0], y = v[1], z = v[2], t;
    var q = ((quarter % 4) + 4) % 4;
    for (var i = 0; i < q; i++) {
      if (axis === 'x') { t = y; y = -z; z = t; }
      else if (axis === 'y') { t = z; z = -x; x = t; }
      else { t = x; x = -y; y = t; }
    }
    return [x, y, z];
  }
  var CUBE_MOVES = {
    R: ['x', [1], -1], L: ['x', [-1], 1], M: ['x', [0], 1],
    U: ['y', [1], -1], D: ['y', [-1], 1], E: ['y', [0], 1],
    F: ['z', [1], -1], B: ['z', [-1], 1], S: ['z', [0], -1],
    r: ['x', [1, 0], -1], l: ['x', [-1, 0], 1], u: ['y', [1, 0], -1],
    d: ['y', [-1, 0], 1], f: ['z', [1, 0], -1], b: ['z', [-1, 0], 1],
    x: ['x', [-1, 0, 1], -1], y: ['y', [-1, 0, 1], -1], z: ['z', [-1, 0, 1], -1]
  };
  var FACE_DIRS = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };

  function Cube(n) {
    this.n = n || 3;
    this.cubies = [];
    var coords = n === 2 ? [-1, 1] : [-1, 0, 1];
    for (var a = 0; a < coords.length; a++) for (var b = 0; b < coords.length; b++) for (var c = 0; c < coords.length; c++) {
      var pos = [coords[a], coords[b], coords[c]];
      if (n === 3 && pos[0] === 0 && pos[1] === 0 && pos[2] === 0) continue;
      var st = {};
      for (var f in FACE_DIRS) {
        var d = FACE_DIRS[f];
        if ((d[0] && d[0] === pos[0]) || (d[1] && d[1] === pos[1]) || (d[2] && d[2] === pos[2])) st[d.join(',')] = f;
      }
      this.cubies.push({ pos: pos, st: st });
    }
  }
  Cube.prototype.clone = function () {
    var c = new Cube(this.n);
    c.cubies = this.cubies.map(function (q) { var st = {}; for (var k in q.st) st[k] = q.st[k]; return { pos: q.pos.slice(), st: st }; });
    return c;
  };
  Cube.parse = function (move) {
    var m = /^([RLUDFBrludfbMES]2?'?|[xyz]2?'?)('?)$/.exec(move);
    if (!m) return null;
    var base = move[0];
    if (!CUBE_MOVES[base]) return null;
    var rest = move.slice(1);
    if (rest !== '' && rest !== "'" && rest !== '2' && rest !== "2'") return null;
    return { base: base, rest: rest };
  };
  /* Returns {axis, layers, quarters} where quarters counts right-hand-rule quarter turns. */
  Cube.turnOf = function (move) {
    var p = Cube.parse(move);
    if (!p) throw new Error('Nezināms gājiens: ' + move);
    var mv = CUBE_MOVES[p.base];
    var q = mv[2];
    if (p.rest.indexOf('2') >= 0) q *= 2;
    if (p.rest.indexOf("'") >= 0) q = -q;
    return { axis: mv[0], layers: mv[1], quarters: q };
  };
  Cube.prototype.turn = function (axis, layers, quarter) {
    var ax = AXES[axis];
    this.cubies.forEach(function (c) {
      if (layers.indexOf(c.pos[ax]) >= 0) {
        c.pos = rotVec(c.pos, axis, quarter);
        var st = {};
        for (var k in c.st) st[rotVec(k.split(',').map(Number), axis, quarter).join(',')] = c.st[k];
        c.st = st;
      }
    });
  };
  Cube.prototype.apply = function (alg) {
    var self = this;
    String(alg || '').trim().split(/\s+/).filter(Boolean).forEach(function (mv) {
      var t = Cube.turnOf(mv);
      self.turn(t.axis, t.layers, t.quarters);
    });
    return this;
  };
  Cube.prototype.key = function () {
    return this.cubies.map(function (c) {
      return c.pos.join(',') + ':' + Object.keys(c.st).sort().map(function (k) { return k + '=' + c.st[k]; }).join(';');
    }).sort().join('|');
  };
  Cube.prototype.solved = function () { return this.key() === new Cube(this.n).key(); };

  /* ---------------- Pyraminx ---------------- */
  function combos2(s) { var out = []; for (var i = 0; i < s.length; i++) for (var j = i + 1; j < s.length; j++) out.push(s[i] + s[j]); return out; }
  function sortedPair(a, b) { return a < b ? a + b : b + a; }
  function Pyraminx() {
    this.cycles = { U: 'LBR', L: 'URB', R: 'UBL', B: 'ULR' };
    this.edges = {}; this.axials = {}; this.tips = {};
    var self = this;
    combos2('BLRU').forEach(function (pair) {
      self.edges[pair] = {};
      'BLRU'.split('').forEach(function (f) { if (pair.indexOf(f) < 0) self.edges[pair][f] = f; });
    });
    'BLRU'.split('').forEach(function (v) {
      self.axials[v] = {}; self.tips[v] = {};
      'BLRU'.split('').forEach(function (f) { if (f !== v) { self.axials[v][f] = f; self.tips[v][f] = f; } });
    });
  }
  Pyraminx.prototype.clone = function () {
    var p = new Pyraminx();
    ['edges', 'axials', 'tips'].forEach(function (g) {
      p[g] = {};
      for (var k in this[g]) { p[g][k] = {}; for (var f in this[g][k]) p[g][k][f] = this[g][k][f]; }
    }, this);
    return p;
  };
  Pyraminx.valid = function (move) { return /^[ULRBulrb]'?$/.test(move); };
  Pyraminx.prototype.apply = function (sequence) {
    var self = this;
    String(sequence || '').trim().split(/\s+/).filter(Boolean).forEach(function (move) {
      if (!Pyraminx.valid(move)) throw new Error('Nezināms Pyraminx gājiens: ' + move);
      var vertex = move[0].toUpperCase();
      var cycle = self.cycles[vertex];
      var mapping = {};
      for (var i = 0; i < 3; i++) mapping[cycle[i]] = cycle[(i + 1) % 3];
      var times = move.length > 1 ? 2 : 1;
      for (var t = 0; t < times; t++) {
        var remap = function (stickers) { var o = {}; for (var f in stickers) o[mapping[f]] = stickers[f]; return o; };
        self.tips[vertex] = remap(self.tips[vertex]);
        if (move[0] === vertex) {
          self.axials[vertex] = remap(self.axials[vertex]);
          var changed = {};
          for (var pos in self.edges) {
            if (pos.indexOf(vertex) >= 0) {
              var dest = sortedPair(mapping[pos[0]] || pos[0], mapping[pos[1]] || pos[1]);
              changed[dest] = remap(self.edges[pos]);
            }
          }
          for (var d in changed) self.edges[d] = changed[d];
        }
      }
    });
    return this;
  };
  Pyraminx.prototype.key = function () {
    var self = this;
    return ['edges', 'axials', 'tips'].map(function (g) {
      return Object.keys(self[g]).sort().map(function (p) {
        return p + ':' + Object.keys(self[g][p]).sort().map(function (f) { return f + '=' + self[g][p][f]; }).join(';');
      }).join('|');
    }).join('#');
  };
  Pyraminx.prototype.solved = function () { return this.key() === new Pyraminx().key(); };

  /* ---------------- Shared helpers ---------------- */
  function invert(alg) {
    return String(alg || '').trim().split(/\s+/).filter(Boolean).reverse().map(function (mv) {
      if (/2'?$/.test(mv)) return mv.replace("'", '');
      if (mv.charAt(mv.length - 1) === "'") return mv.slice(0, -1);
      return mv + "'";
    }).join(' ');
  }
  function tokenize(alg) { return String(alg || '').trim().split(/\s+/).filter(Boolean); }

  /* ---------------- Random scrambles ---------------- */
  var AXIS_OF = { R: 'x', L: 'x', U: 'y', D: 'y', F: 'z', B: 'z' };
  function cubeScramble(faces, length, rnd) {
    rnd = rnd || Math.random;
    var out = [], suffix = ['', "'", '2'];
    while (out.length < length) {
      var f = faces[Math.floor(rnd() * faces.length)];
      var n = out.length;
      if (n >= 1 && out[n - 1][0] === f) continue;
      if (n >= 2 && AXIS_OF[out[n - 1][0]] === AXIS_OF[f] && out[n - 2][0] === f) continue;
      out.push(f + suffix[Math.floor(rnd() * 3)]);
    }
    return out.join(' ');
  }
  function scramble2(rnd) { return cubeScramble(['R', 'U', 'F'], 9 + Math.floor((rnd || Math.random)() * 3), rnd); }
  function scramble3(rnd) { return cubeScramble(['R', 'L', 'U', 'D', 'F', 'B'], 20, rnd); }
  function scramblePy(rnd) {
    rnd = rnd || Math.random;
    var verts = ['U', 'L', 'R', 'B'], out = [], prev = '';
    var len = 8 + Math.floor(rnd() * 3);
    while (out.length < len) {
      var v = verts[Math.floor(rnd() * 4)];
      if (v === prev) continue;
      prev = v;
      out.push(v + (rnd() < 0.5 ? "'" : ''));
    }
    var tips = verts.filter(function () { return rnd() < 0.5; });
    tips.forEach(function (v) { out.push(v.toLowerCase() + (rnd() < 0.5 ? "'" : '')); });
    return out.join(' ');
  }

  /* ---------------- Timer stats ---------------- */
  function ao5(times) {
    if (!times || times.length < 5) return null;
    var last = times.slice(-5).slice().sort(function (a, b) { return a - b; });
    return (last[1] + last[2] + last[3]) / 3;
  }
  function best(times) {
    if (!times || !times.length) return null;
    return Math.min.apply(null, times);
  }
  function formatTime(ms) {
    if (ms == null || !isFinite(ms)) return '—';
    var cs = Math.floor(ms / 10);
    var m = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, c = cs % 100;
    var pad = function (v) { return (v < 10 ? '0' : '') + v; };
    return (m ? m + ':' + pad(s) : pad(s)) + '.' + pad(c);
  }

  /* ---------------- 3D geometry ---------------- */
  function norm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

  // Cube polygons: black cubie body faces + coloured stickers. Coordinates in cubie units.
  function cubePolygons(cube) {
    var polys = [];
    var size = 0.5, inset = 0.08;
    var span = cube.n === 2 ? 0.5 : 1;
    cube.cubies.forEach(function (c, idx) {
      var cpos = cube.n === 2 ? mul(c.pos, 0.5) : c.pos;
      for (var f in FACE_DIRS) {
        var d = FACE_DIRS[f];
        var ax = d[0] ? 0 : d[1] ? 1 : 2;
        var u = [0, 0, 0], v = [0, 0, 0];
        u[(ax + 1) % 3] = 1; v[(ax + 2) % 3] = 1;
        var center = add(cpos, mul(d, size));
        var quad = function (h1, h2) {
          return [add(add(center, mul(u, -h1)), mul(v, -h2)), add(add(center, mul(u, h1)), mul(v, -h2)),
            add(add(center, mul(u, h1)), mul(v, h2)), add(add(center, mul(u, -h1)), mul(v, h2))];
        };
        polys.push({ pts: quad(size, size), color: '#211E19', normal: d, cubie: idx, sticker: false });
        var col = c.st[d.join(',')];
        if (col) {
          var sc = add(center, mul(d, 0.012));
          var q = quad(size - inset, size - inset).map(function (p) { return add(p, mul(d, 0.012)); });
          polys.push({ pts: q, color: col, normal: d, cubie: idx, sticker: true, center: sc });
        }
      }
    });
    return polys;
  }

  // Pyraminx geometry: vertices U (top), and L, R, B around the base.
  var PV = { U: norm([0, 1, 0.0]), L: null, R: null, B: null };
  (function () {
    // Regular tetrahedron: top vertex U, base vertices L (front-left), R (front-right), B (back).
    var h = Math.sqrt(6) / 3; // height
    var rb = Math.sqrt(3) / 3; // base circumradius for edge 1
    PV.U = [0, h * 0.75, 0];
    PV.B = [0, -h * 0.25, -rb];
    PV.L = [-0.5, -h * 0.25, rb / 2];
    PV.R = [0.5, -h * 0.25, rb / 2];
  })();
  var PFACES = { U: ['L', 'R', 'B'], L: ['U', 'R', 'B'], R: ['U', 'L', 'B'], B: ['U', 'L', 'R'] };

  function bary(weights) {
    var p = [0, 0, 0];
    for (var v in weights) p = add(p, mul(PV[v], weights[v]));
    return p;
  }

  /* Pieces of the Pyraminx. Each face is split into 9 small triangles (3 rows).
     Tips: corner triangles. Axials: the upward triangle just inside each tip.
     Edges: the downward triangle in the middle of each edge.
     Sticker colour is stored as the face letter the sticker starts on. */
  function w3(a, wa, b, wb, c, wc) {
    var o = {};
    o[a] = (o[a] || 0) + wa;
    if (b) o[b] = (o[b] || 0) + wb;
    if (c) o[c] = (o[c] || 0) + wc;
    return o;
  }
  function pyraminxPieces() {
    var pieces = [];
    var t = 1 / 3;
    'ULRB'.split('').forEach(function (v) {
      var tip = { kind: 'tip', id: 'tip' + v, home: v, stickers: [] };
      var axial = { kind: 'axial', id: 'axial' + v, home: v, stickers: [] };
      'ULRB'.split('').forEach(function (f) {
        if (f === v) return;
        var fv = PFACES[f];
        var o = fv.filter(function (x) { return x !== v; });
        var a = o[0], b = o[1];
        tip.stickers.push({ face: f, color: f, w: [w3(v, 1), w3(v, 2 * t, a, t), w3(v, 2 * t, b, t)] });
        axial.stickers.push({ face: f, color: f, w: [w3(v, 2 * t, a, t), w3(v, 2 * t, b, t), w3(v, t, a, t, b, t)] });
      });
      pieces.push(tip, axial);
    });
    combos2('BLRU').forEach(function (pair) {
      var e = { kind: 'edge', id: 'edge' + pair, home: pair, stickers: [] };
      var p = pair[0], q = pair[1];
      'ULRB'.split('').forEach(function (f) {
        if (f === p || f === q) return;
        var c = PFACES[f].filter(function (x) { return x !== p && x !== q; })[0];
        e.stickers.push({ face: f, color: f, w: [w3(p, 2 * t, q, t), w3(p, t, q, 2 * t), w3(p, t, q, t, c, t)] });
      });
      pieces.push(e);
    });
    pieces.forEach(function (pc) {
      pc.stickers.forEach(function (st) {
        st.pts = st.w.map(bary);
        var c = [0, 0, 0];
        PFACES[st.face].forEach(function (x) { c = add(c, PV[x]); });
        st.normal = norm(c);
      });
    });
    return pieces;
  }

  var api = {
    Cube: Cube, Pyraminx: Pyraminx, invert: invert, tokenize: tokenize,
    scramble2: scramble2, scramble3: scramble3, scramblePy: scramblePy,
    ao5: ao5, best: best, formatTime: formatTime,
    cubePolygons: cubePolygons, FACE_DIRS: FACE_DIRS, rotVec: rotVec,
    PV: PV, PFACES: PFACES, bary: bary, pyraminxPieces: pyraminxPieces,
    vec: { norm: norm, cross: cross, dot: dot, sub: sub, add: add, mul: mul }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CubeStage2Engine = api;
})(typeof window !== 'undefined' ? window : globalThis);
