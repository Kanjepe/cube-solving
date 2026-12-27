/* Stage 2 UI: Pro filters, progress data, random scrambles, timer,
   visual drill mode and the rotatable 3D move demo. Depends on CubeStage2Engine. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  var E = window.CubeStage2Engine;
  if (!E) return;

  var GUIDES = [
    { cube: 'a2', level: 'beginner', sel: '.guide2', ns: 'g2', kind: 'cube2', key: 'cube2-beginner-v2' },
    { cube: 'a2', level: 'pro', sel: '.guide2pro', ns: 'g2p', kind: 'cube2', key: 'cube2-pro-v1' },
    { cube: 'a3', level: 'beginner', sel: '.guide3', ns: 'g3', kind: 'cube3', key: 'cube3-beginner-v2' },
    { cube: 'a3', level: 'pro', sel: '.guide3pro', ns: 'g3p', kind: 'cube3', key: 'cube3-pro-v1' },
    { cube: 'py', level: 'beginner', sel: '.guidepy', ns: 'gpy', kind: 'py', key: 'pyraminx-beginner-v2' },
    { cube: 'py', level: 'pro', sel: '.guidepypro', ns: 'gpp', kind: 'py', key: 'pyraminx-pro-v1' }
  ];
  var PUZZLE = { a2: '2×2', a3: '3×3', py: 'Pyraminx' };
  var DATA_KEYS = ['cube2-beginner-v2', 'cube3-beginner-v2', 'pyraminx-beginner-v2', 'cube2-pro-v1', 'cube3-pro-v1', 'pyraminx-pro-v1', 'cubes-progress-v1', 'cubes-state-v1', 'cube-solving-timer-a2', 'cube-solving-timer-a3', 'cube-solving-timer-py', 'cube-solving-visual-drill'];

  function h(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  function readJSON(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function writeJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function notifyHistory() { document.dispatchEvent(new CustomEvent('s2-overlay')); }

  /* ======================= 3D math ======================= */
  var COLORS = { U: '#FFFFFF', D: '#FFD500', F: '#0AA24C', B: '#1558C9', R: '#D6382E', L: '#FF7A00' };
  var PYCOLORS = { U: '#0AA24C', L: '#D6382E', R: '#1558C9', B: '#FFD500' };
  var INK = '#211E19';
  var I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  function matMul(a, b) {
    var o = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) for (var k = 0; k < 3; k++) o[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
    return o;
  }
  function matVec(m, v) {
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }
  function rotMat(axis, angle) {
    var c = Math.cos(angle), s = Math.sin(angle);
    if (axis === 'x') return [1, 0, 0, 0, c, -s, 0, s, c];
    if (axis === 'y') return [c, 0, s, 0, 1, 0, -s, 0, c];
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  }
  function axisAngle(a, angle) {
    var x = a[0], y = a[1], z = a[2], c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    return [t * x * x + c, t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, t * y * y + c, t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  }
  var DEFAULT_VIEW = { yaw: -0.55, pitch: -0.42 };

  function Viewer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = this.kind === 'py' ? { yaw: -0.35, pitch: 0.85 } : { yaw: DEFAULT_VIEW.yaw, pitch: DEFAULT_VIEW.pitch };
    this.anim = null;
  }
  Viewer.prototype.load = function (kind, model) {
    this.kind = kind;
    this.model = model;
    this.anim = null;
    this.draw();
  };
  Viewer.prototype.resetView = function () {
    this.view = this.kind === 'py' ? { yaw: -0.35, pitch: 0.85 } : { yaw: DEFAULT_VIEW.yaw, pitch: DEFAULT_VIEW.pitch };
    this.draw();
  };
  Viewer.prototype.orbit = function (dx, dy) {
    this.view.yaw += dx * 0.012;
    this.view.pitch = Math.max(-1.45, Math.min(1.45, this.view.pitch + dy * 0.012));
    this.draw();
  };
  Viewer.prototype.draw = function () {
    var cv = this.canvas, ctx = this.ctx;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = cv.clientWidth || 300, hgt = cv.clientHeight || 280;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hgt * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(hgt * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hgt);
    if (!this.model) return;
    var vm = matMul(rotMat('x', this.view.pitch), rotMat('y', this.view.yaw));
    var scale = Math.min(w, hgt) / (this.kind === 'py' ? 1.35 : (this.kind === 'cube2' ? 3.4 : 4.6));
    var cx = w / 2, cy = hgt / 2 + (this.kind === 'py' ? 8 : 0);
    var anim = this.anim;
    var polys = [];
    var self = this;

    function pushPoly(pts, normal, color, sticker) {
      var vp = pts.map(function (p) { return matVec(vm, p); });
      var vn = matVec(vm, normal);
      polys.push({ pts: vp, n: vn, color: color, sticker: sticker });
    }

    if (this.kind !== 'py') {
      E.cubePolygons(this.model).forEach(function (g) {
        var m = anim && anim.selectedCube(self.model.cubies[g.cubie]) ? anim.matrix : null;
        var pts = g.pts.map(function (p) { return m ? matVec(m, p) : p; });
        var n = m ? matVec(m, g.normal) : g.normal;
        pushPoly(pts, n, g.sticker ? (COLORS[g.color] || '#E6E1D2') : '#1A1714', g.sticker);
      });
    } else {
      var pieces = this.model._pieces || [];
      // dark faces of the tetrahedron, slightly inside, so gaps read as black plastic
      'ULRB'.split('').forEach(function (f) {
        var pts = E.PFACES[f].map(function (v) { return E.vec.mul(E.PV[v], 0.985); });
        var c = [0, 0, 0];
        E.PFACES[f].forEach(function (v) { c = E.vec.add(c, E.PV[v]); });
        pushPoly(pts, E.vec.norm(c), '#1A1714', false);
      });
      pieces.forEach(function (pc) {
        var am = anim && anim.selectedPy(pc) ? anim.matrix : null;
        pc.def.stickers.forEach(function (st) {
          var pts = st.pts.map(function (p) {
            var q = matVec(pc.m, p);
            q = E.vec.add(q, E.vec.mul(matVec(pc.m, st.normal), 0.012));
            return am ? matVec(am, q) : q;
          });
          var n = matVec(pc.m, st.normal);
          if (am) n = matVec(am, n);
          pushPoly(pts, n, PYCOLORS[st.color] || '#E6E1D2', true);
        });
      });
    }
    polys = polys.filter(function (p) { return p.n[2] > 0.01; });
    polys.forEach(function (p) {
      var z = 0;
      p.pts.forEach(function (q) { z += q[2]; });
      p.z = z / p.pts.length + (p.sticker ? 0.002 : 0);
    });
    polys.sort(function (a, b) {
      if (self.kind === 'py' && a.sticker !== b.sticker) return a.sticker ? 1 : -1;
      return a.z - b.z;
    });
    var painted = 0;
    polys.forEach(function (p) {
      ctx.beginPath();
      p.pts.forEach(function (q, i) {
        var X = cx + q[0] * scale, Y = cy - q[1] * scale;
        if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      });
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineJoin = 'round';
      ctx.lineWidth = p.sticker ? 1.6 : 1.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      painted++;
    });
    this.lastPolyCount = painted;
  };

  /* ======================= Pyraminx piece tracking ======================= */
  function setupPy(model) {
    model._pieces = E.pyraminxPieces().map(function (pc) { return { def: pc, m: I3.slice() }; });
    return model;
  }
  function vertexOf(p) {
    var best = null, bd = -9;
    'ULRB'.split('').forEach(function (f) {
      var d = E.vec.dot(E.vec.norm(p), E.vec.norm(E.PV[f]));
      if (d > bd) { bd = d; best = f; }
    });
    return best;
  }
  function pieceVertex(pc) { return vertexOf(matVec(pc.m, E.PV[pc.def.home])); }
  function pieceEdge(pc) {
    var a = vertexOf(matVec(pc.m, E.PV[pc.def.home[0]]));
    var b = vertexOf(matVec(pc.m, E.PV[pc.def.home[1]]));
    return a < b ? a + b : b + a;
  }
  function pyAffected(pc, vertex, axial) {
    if (pc.def.kind === 'edge') return axial && pieceEdge(pc).indexOf(vertex) >= 0;
    if (pc.def.kind === 'axial' && !axial) return false;
    return pieceVertex(pc) === vertex;
  }
  function pyTurnMatrix(vertex, prime) {
    // Sign -1 matches _build/pyraminx_sim.py (checked against random sequences).
    var ang = -1 * (prime ? -1 : 1) * 2 * Math.PI / 3;
    return axisAngle(E.vec.norm(E.PV[vertex]), ang);
  }
  function newModel(kind) {
    if (kind === 'py') return setupPy(new E.Pyraminx());
    return new E.Cube(kind === 'cube2' ? 2 : 3);
  }
  function applyMove(kind, model, move) {
    if (kind !== 'py') { model.apply(move); return; }
    var vertex = move[0].toUpperCase();
    var axial = move[0] === vertex;
    var R = pyTurnMatrix(vertex, move.length > 1);
    model._pieces.forEach(function (pc) { if (pyAffected(pc, vertex, axial)) pc.m = matMul(R, pc.m); });
    model.apply(move);
  }
  function animInfo(kind, model, move) {
    if (kind !== 'py') {
      var t = E.Cube.turnOf(move);
      var ax = t.axis === 'x' ? 0 : t.axis === 'y' ? 1 : 2;
      var full = rotMat(t.axis, t.quarters * Math.PI / 2);
      return {
        at: function (p) { return rotMat(t.axis, t.quarters * Math.PI / 2 * p); },
        selectedCube: function (c) { return t.layers.indexOf(c.pos[ax]) >= 0; },
        selectedPy: function () { return false; },
        full: full
      };
    }
    var vertex = move[0].toUpperCase();
    var axial = move[0] === vertex;
    var prime = move.length > 1;
    var sign = -1 * (prime ? -1 : 1);
    var chosen = model._pieces.filter(function (pc) { return pyAffected(pc, vertex, axial); });
    var axis = E.vec.norm(E.PV[vertex]);
    return {
      at: function (p) { return axisAngle(axis, sign * 2 * Math.PI / 3 * p); },
      selectedCube: function () { return false; },
      selectedPy: function (pc) { return chosen.indexOf(pc) >= 0; }
    };
  }

  /* ======================= 3D demo dialog ======================= */
  var dlg, viewer, demo = null;
  var DURATION = 300;

  function buildDialog() {
    dlg = h('dialog', { class: 's2-3d', 'aria-labelledby': 's2-3d-title' });
    dlg.innerHTML =
      '<div class="s2-3d-top"><strong id="s2-3d-title">3D paraugs</strong><button type="button" class="s2-3d-close" aria-label="Aizvērt 3D paraugu">Aizvērt</button></div>' +
      '<p class="s2-3d-alg-label"></p>' +
      '<div class="s2-3d-chips" aria-label="Algoritma gājieni"></div>' +
      '<canvas class="s2-3d-canvas" aria-label="Puzles 3D skats"></canvas>' +
      '<p class="s2-3d-hint">Velc ar pirkstu, lai pagrieztu 3D skatu. Sākumā redzams stāvoklis pirms algoritma. Izpildot algoritmu, puzle tiek salikta.</p>' +
      '<p class="s2-3d-step" aria-live="polite">Solis 0 / 0</p>' +
      '<div class="s2-3d-controls">' +
      '<button type="button" data-s2-prev>Iepriekšējais</button>' +
      '<button type="button" data-s2-play>Atskaņot</button>' +
      '<button type="button" data-s2-next>Nākamais</button>' +
      '<button type="button" data-s2-start>Sākums</button>' +
      '<button type="button" data-s2-view>Atiestatīt skatu</button>' +
      '</div>';
    document.body.appendChild(dlg);
    viewer = new Viewer(dlg.querySelector('canvas'));
    dlg.querySelector('.s2-3d-close').addEventListener('click', function () { closeDemo(true); });
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); closeDemo(true); });
    dlg.querySelector('[data-s2-next]').addEventListener('click', function () { stopPlay(); stepForward(); });
    dlg.querySelector('[data-s2-prev]').addEventListener('click', function () { stopPlay(); stepBack(); });
    dlg.querySelector('[data-s2-start]').addEventListener('click', function () { stopPlay(); goToStep(0); });
    dlg.querySelector('[data-s2-view]').addEventListener('click', function () { viewer.resetView(); });
    dlg.querySelector('[data-s2-play]').addEventListener('click', function () { if (demo && demo.playing) stopPlay(); else startPlay(); });
    var cv = dlg.querySelector('canvas');
    var drag = null;
    cv.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    });
    cv.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      viewer.orbit(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX; drag.y = e.clientY;
      if (demo) demo.dragged = (demo.dragged || 0) + 1;
    });
    function endDrag() { drag = null; }
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', function () { if (dlg.open) viewer.draw(); });
  }

  function renderChips() {
    var box = dlg.querySelector('.s2-3d-chips');
    box.replaceChildren();
    demo.moves.forEach(function (mv, i) {
      var cls = 's2-chip';
      if (i === demo.step && demo.step < demo.moves.length) cls += ' is-active';
      else if (i < demo.step) cls += ' is-done';
      box.appendChild(h('span', { class: cls }, mv));
    });
    dlg.querySelector('.s2-3d-step').textContent = 'Solis ' + demo.step + ' / ' + demo.moves.length;
    dlg.querySelector('[data-s2-prev]').disabled = demo.step === 0 || !!demo.animating;
    dlg.querySelector('[data-s2-next]').disabled = demo.step >= demo.moves.length || !!demo.animating;
  }

  function rebuildTo(step) {
    demo.model = newModel(demo.kind);
    E.tokenize(E.invert(demo.alg)).forEach(function (mv) { applyMove(demo.kind, demo.model, mv); });
    for (var i = 0; i < step; i++) applyMove(demo.kind, demo.model, demo.moves[i]);
    demo.step = step;
    viewer.load(demo.kind, demo.model);
    renderChips();
  }
  function goToStep(step) {
    if (!demo || demo.animating) return;
    rebuildTo(Math.max(0, Math.min(demo.moves.length, step)));
  }

  function animate(move, done) {
    var info = animInfo(demo.kind, demo.model, move);
    var start = null;
    demo.animating = true;
    renderChips();
    function frame(ts) {
      if (!demo) return;
      if (start == null) start = ts;
      var p = Math.min(1, (ts - start) / DURATION);
      var eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      viewer.anim = { matrix: info.at(eased), selectedCube: info.selectedCube, selectedPy: info.selectedPy };
      viewer.draw();
      if (p < 1) requestAnimationFrame(frame);
      else { viewer.anim = null; demo.animating = false; done(); }
    }
    requestAnimationFrame(frame);
  }
  function stepForward() {
    if (!demo || demo.animating || demo.step >= demo.moves.length) return;
    var mv = demo.moves[demo.step];
    animate(mv, function () {
      applyMove(demo.kind, demo.model, mv);
      demo.step++;
      viewer.draw();
      renderChips();
      if (demo.playing) {
        setTimeout(function () {
          if (demo && demo.playing) {
            if (demo.step < demo.moves.length) stepForward();
            else stopPlay();
          }
        }, 160);
      }
    });
  }
  function stepBack() {
    if (!demo || demo.animating || demo.step === 0) return;
    var inv = E.invert(demo.moves[demo.step - 1]);
    animate(inv, function () {
      applyMove(demo.kind, demo.model, inv);
      demo.step--;
      viewer.draw();
      renderChips();
    });
  }
  function startPlay() {
    if (!demo) return;
    if (demo.step >= demo.moves.length) rebuildTo(0);
    demo.playing = true;
    dlg.querySelector('[data-s2-play]').textContent = '⏸ Pauze';
    stepForward();
  }
  function stopPlay() {
    if (!demo) return;
    demo.playing = false;
    if (dlg) dlg.querySelector('[data-s2-play]').textContent = '▶ Atskaņot';
  }

  function openDemo(kind, alg) {
    if (!dlg) buildDialog();
    if (progressDlg && progressDlg.open) progressDlg.close();
    demo = { kind: kind, alg: alg, moves: E.tokenize(alg), step: 0, playing: false, animating: false, dragged: 0 };
    dlg.querySelector('.s2-3d-alg-label').textContent = 'Algoritms: ' + alg;
    if (!dlg.open) dlg.showModal();
    viewer.kind = kind;
    viewer.resetView();
    rebuildTo(0);
    notifyHistory();
  }
  function closeDemo(viaUi) {
    if (dlg && dlg.open) dlg.close();
    if (demo) demo.playing = false;
    if (viaUi) notifyHistory();
  }

  function addDemoButtons() {
    GUIDES.filter(function (g) { return g.level === 'beginner'; }).forEach(function (g) {
      var root = document.querySelector(g.sel);
      if (!root) return;
      root.querySelectorAll('.alg[data-alg]').forEach(function (algEl) {
        if (algEl.hasAttribute('data-' + g.ns + '-scramble') || algEl.closest('[data-' + g.ns + '-scramble]')) return;
        if (algEl.nextElementSibling && algEl.nextElementSibling.classList.contains('s2-3d-open')) return;
        var alg = (algEl.getAttribute('data-alg') || '').trim();
        if (!alg) return;
        var b = h('button', { type: 'button', class: 's2-3d-open', 'aria-label': '3D paraugs: ' + alg }, '3D paraugs');
        b.addEventListener('click', function () { openDemo(g.kind, alg); });
        algEl.insertAdjacentElement('afterend', b);
      });
    });
  }

  /* ======================= Pro filters ======================= */
  function normText(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  function caseIndex(root, ns) {
    var cases = [];
    root.querySelectorAll('[data-' + ns + '-case]').forEach(function (card) {
      var nameEl = card.querySelector('.' + ns + '-case-name');
      var algEl = card.querySelector('[data-alg]');
      cases.push({
        id: card.getAttribute('data-' + ns + '-case'),
        name: normText(nameEl ? nameEl.textContent : ''),
        alg: normText(algEl ? algEl.getAttribute('data-alg') : '')
      });
    });
    return cases;
  }
  function learnedMap(key) {
    var stored = readJSON(key, {});
    return stored && stored.learned && typeof stored.learned === 'object' ? stored.learned : {};
  }
  function rowLearned(row, cases, learned) {
    var nameEl = row.querySelector('[class$="-cheat-name"]');
    var algEl = row.querySelector('[data-alg]');
    var name = normText(nameEl ? nameEl.textContent : '');
    var alg = normText(algEl ? algEl.getAttribute('data-alg') : '');
    var byName = cases.filter(function (c) { return c.name && c.name === name; });
    var matched = byName.length ? byName : cases.filter(function (c) { return c.alg && c.alg === alg; });
    if (!matched.length) return false;
    return matched.every(function (c) { return learned[c.id] === true; });
  }

  function addFilters() {
    GUIDES.filter(function (g) { return g.level === 'pro'; }).forEach(function (g) {
      var root = document.querySelector(g.sel);
      if (!root) return;
      var ns = g.ns;
      root.querySelectorAll('[data-' + ns + '-page]').forEach(function (page) {
        var rows = Array.prototype.slice.call(page.querySelectorAll('.' + ns + '-cheat-row'));
        var cards = Array.prototype.slice.call(page.querySelectorAll('.' + ns + '-case'));
        if (!rows.length && !cards.length) return;
        if (page.querySelector('.s2-filter')) return;
        var bar = h('div', { class: 's2-filter', role: 'search' });
        var input = h('input', { type: 'search', class: 's2-filter-q', placeholder: 'Meklēt gadījumu vai algoritmu…', 'aria-label': 'Meklēt gadījumu vai algoritmu' });
        var chip = h('button', { type: 'button', class: 's2-filter-chip', 'aria-pressed': 'false' }, 'Tikai neapgūtie');
        var count = h('span', { class: 's2-filter-count', 'aria-live': 'polite' });
        var clear = h('button', { type: 'button', class: 's2-filter-clear', hidden: '' }, 'Notīrīt');
        bar.appendChild(input); bar.appendChild(chip); bar.appendChild(count); bar.appendChild(clear);
        var h2 = page.querySelector('h2');
        if (h2) h2.insertAdjacentElement('afterend', bar); else page.insertBefore(bar, page.firstChild);

        function groupOf(row) {
          var box = row.parentElement;
          var prev = box ? box.previousElementSibling : null;
          while (prev && prev.tagName !== 'H3') prev = prev.previousElementSibling;
          return prev ? prev.textContent : '';
        }
        function apply() {
          var q = normText(input.value);
          var only = chip.getAttribute('aria-pressed') === 'true';
          var learned = learnedMap(g.key);
          var cases = caseIndex(root, ns);
          var items = rows.length ? rows : cards;
          var shown = 0;
          items.forEach(function (item) {
            var text = normText(item.textContent);
            if (rows.length) text += ' ' + normText(groupOf(item));
            else {
              var prev = item.previousElementSibling;
              while (prev && prev.tagName !== 'H3') prev = prev.previousElementSibling;
              if (prev) text += ' ' + normText(prev.textContent);
            }
            var ok = !q || text.indexOf(q) >= 0;
            if (ok && only) {
              if (rows.length) ok = !rowLearned(item, cases, learned);
              else {
                var id = item.getAttribute('data-' + ns + '-case');
                ok = learned[id] !== true;
              }
            }
            item.hidden = !ok;
            if (ok) shown++;
          });
          page.querySelectorAll('h3').forEach(function (hd) {
            var box = hd.nextElementSibling;
            if (!box) return;
            var kids = box.querySelectorAll('.' + ns + '-cheat-row, .' + ns + '-case');
            if (!kids.length) return;
            var any = Array.prototype.some.call(kids, function (k) { return !k.hidden; });
            hd.hidden = !any;
            if (box.classList.contains(ns + '-cheat')) box.hidden = !any;
          });
          count.textContent = 'Redzami: ' + shown + ' / ' + items.length;
          clear.hidden = !(q || only);
        }
        input.addEventListener('input', apply);
        chip.addEventListener('click', function () {
          chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
          apply();
        });
        clear.addEventListener('click', function () {
          input.value = '';
          chip.setAttribute('aria-pressed', 'false');
          apply();
          input.focus();
        });
        page.addEventListener('s2-refresh-filter', apply);
        apply();
      });
    });
  }
  function refreshFilters() {
    document.querySelectorAll('[data-g2p-page], [data-g3p-page], [data-gpp-page]').forEach(function (p) {
      p.dispatchEvent(new CustomEvent('s2-refresh-filter'));
    });
  }
  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('[data-g2p-learned], [data-g3p-learned], [data-gpp-learned], [data-g2p-drill-learned], [data-g3p-drill-learned], [data-gpp-drill-learned]')) refreshFilters();
  });

  /* ======================= Progress data ======================= */
  var progressDlg = null;
  function buildProgress() {
    progressDlg = h('dialog', { class: 's2-progress', 'aria-labelledby': 's2-progress-title' });
    progressDlg.innerHTML =
      '<div class="s2-3d-top"><strong id="s2-progress-title">Progresa dati</strong><button type="button" class="s2-progress-close">Aizvērt</button></div>' +
      '<p>Progress tiek glabāts tikai šajā pārlūkā (<code>localStorage</code>). Tas netiek sūtīts uz serveri.</p>' +
      '<div class="s2-progress-actions">' +
      '<button type="button" data-s2-export>Eksportēt JSON</button>' +
      '<button type="button" data-s2-import>Importēt JSON</button>' +
      '<input type="file" accept="application/json,.json" data-s2-file hidden>' +
      '<button type="button" data-s2-reset>Atiestatīt progresu</button>' +
      '</div>' +
      '<div class="s2-confirm" data-s2-confirm hidden>' +
      '<p>Vai tiešām atiestatīt progresu? Tiks dzēsti apgūtie gadījumi, soļu atzīmes un taimera rezultāti šajā pārlūkā.</p>' +
      '<div class="s2-progress-actions"><button type="button" data-s2-reset-yes>Jā, atiestatīt</button><button type="button" data-s2-reset-no>Atcelt</button></div>' +
      '</div>' +
      '<p class="s2-progress-msg" data-s2-msg role="status" aria-live="polite"></p>';
    document.body.appendChild(progressDlg);
    progressDlg.querySelector('.s2-progress-close').addEventListener('click', function () { closeProgress(true); });
    progressDlg.addEventListener('cancel', function (e) { e.preventDefault(); closeProgress(true); });
    progressDlg.querySelector('[data-s2-export]').addEventListener('click', exportData);
    var file = progressDlg.querySelector('[data-s2-file]');
    progressDlg.querySelector('[data-s2-import]').addEventListener('click', function () { file.click(); });
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () { importData(String(reader.result || '')); };
      reader.onerror = function () { setMsg('Failu neizdevās nolasīt.', true); };
      reader.readAsText(f);
    });
    var confirmBox = progressDlg.querySelector('[data-s2-confirm]');
    progressDlg.querySelector('[data-s2-reset]').addEventListener('click', function () { confirmBox.hidden = false; });
    progressDlg.querySelector('[data-s2-reset-no]').addEventListener('click', function () { confirmBox.hidden = true; });
    progressDlg.querySelector('[data-s2-reset-yes]').addEventListener('click', function () {
      DATA_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      try { sessionStorage.setItem('s2-flash', 'Progress ir atiestatīts.'); } catch (e) {}
      location.reload();
    });
  }
  function setMsg(text, bad) {
    var el = progressDlg.querySelector('[data-s2-msg]');
    el.textContent = text;
    el.classList.toggle('is-error', !!bad);
  }
  function exportData() {
    var data = {};
    DATA_KEYS.forEach(function (k) {
      try { var v = localStorage.getItem(k); if (v != null) data[k] = v; } catch (e) {}
    });
    var blob = new Blob([JSON.stringify({ app: 'cube-solving', version: 1, exportedAt: new Date().toISOString(), data: data }, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'cube-solving-progress.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    setMsg('Progress ir eksportēts.', false);
  }
  function importData(text) {
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { setMsg('Fails nav derīgs JSON. Progress netika mainīts.', true); return; }
    if (!parsed || typeof parsed !== 'object' || parsed.app !== 'cube-solving' || !parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
      setMsg('Fails nav šīs lapas progresa kopija. Progress netika mainīts.', true);
      return;
    }
    var keys = Object.keys(parsed.data);
    var bad = keys.some(function (k) { return DATA_KEYS.indexOf(k) < 0 || typeof parsed.data[k] !== 'string'; });
    if (bad) { setMsg('Failā ir nezināmi vai nederīgi dati. Progress netika mainīts.', true); return; }
    keys.forEach(function (k) {
      try { JSON.parse(parsed.data[k]); } catch (e) { bad = true; }
    });
    if (bad) { setMsg('Failā ir bojāti dati. Progress netika mainīts.', true); return; }
    DATA_KEYS.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    keys.forEach(function (k) { try { localStorage.setItem(k, parsed.data[k]); } catch (e) {} });
    try { sessionStorage.setItem('s2-flash', 'Progress ir importēts.'); } catch (e) {}
    location.reload();
  }
  function openProgress() {
    if (!progressDlg) buildProgress();
    if (dlg && dlg.open) closeDemo(false);
    progressDlg.querySelector('[data-s2-confirm]').hidden = true;
    var flash = null;
    try { flash = sessionStorage.getItem('s2-flash'); sessionStorage.removeItem('s2-flash'); } catch (e) {}
    setMsg(flash || '', false);
    if (!progressDlg.open) progressDlg.showModal();
    notifyHistory();
  }
  function closeProgress(viaUi) {
    if (progressDlg && progressDlg.open) progressDlg.close();
    if (viaUi) notifyHistory();
  }
  function addProgressButtons() {
    GUIDES.forEach(function (g) {
      var root = document.querySelector(g.sel);
      if (!root || root.querySelector('.s2-progress-open')) return;
      var b = h('button', { type: 'button', class: 's2-progress-open' }, 'Progresa dati');
      b.addEventListener('click', openProgress);
      root.appendChild(b);
    });
    try {
      var flash = sessionStorage.getItem('s2-flash');
      if (flash) openProgress();
    } catch (e) {}
  }

  /* ======================= Random scramble + timer ======================= */
  function scrambleFor(cube) {
    if (cube === 'a2') return E.scramble2();
    if (cube === 'py') return E.scramblePy();
    return E.scramble3();
  }
  function renderAlg(el, alg) {
    el.setAttribute('data-alg', alg);
    el.replaceChildren();
    alg.split(/\s+/).filter(Boolean).forEach(function (mv) { el.appendChild(h('span', { class: 'mv' }, mv)); });
  }
  function addScrambles() {
    GUIDES.filter(function (g) { return g.level === 'beginner'; }).forEach(function (g) {
      var page = document.querySelector(g.sel + ' [data-' + g.ns + '-page="scramble"]');
      if (!page || page.querySelector('.s2-random')) return;
      var box = h('div', { class: 's2-random' });
      var btn = h('button', { type: 'button', class: 's2-random-btn' }, 'Nejaušs sajaukums');
      var out = h('p', { class: 'alg s2-random-out', 'aria-live': 'polite' });
      out.hidden = true;
      btn.addEventListener('click', function () {
        renderAlg(out, scrambleFor(g.cube));
        out.hidden = false;
      });
      box.appendChild(btn);
      box.appendChild(out);
      var anchor = page.querySelector('[data-' + g.ns + '-scramble]');
      if (anchor) anchor.parentNode.insertBefore(box, anchor);
      else page.appendChild(box);
    });
  }

  var timers = [];
  function timerKey(cube) { return 'cube-solving-timer-' + cube; }
  function loadTimes(cube) {
    var v = readJSON(timerKey(cube), []);
    return Array.isArray(v) ? v.filter(function (n) { return typeof n === 'number' && isFinite(n) && n >= 0; }) : [];
  }
  function addTimers() {
    var spots = [];
    GUIDES.forEach(function (g) {
      if (g.level === 'beginner') {
        var p = document.querySelector(g.sel + ' [data-' + g.ns + '-page="scramble"]');
        if (p) spots.push({ page: p, cube: g.cube });
      } else {
        var d = document.querySelector(g.sel + ' [data-' + g.ns + '-page="drill"]');
        if (d) spots.push({ page: d, cube: g.cube });
      }
    });
    spots.forEach(function (spot) {
      if (spot.page.querySelector('.s2-timer')) return;
      var box = h('section', { class: 's2-timer', 'aria-label': 'Salikšanas taimeris' });
      box.innerHTML =
        '<h3>Salikšanas taimeris</h3>' +
        '<button type="button" class="s2-timer-display" data-s2-toggle aria-label="Sākt vai apturēt taimeri">00.00</button>' +
        '<div class="s2-timer-actions"><button type="button" data-s2-toggle2>Sākt</button><button type="button" data-s2-reset-timer>Atiestatīt</button></div>' +
        '<p class="s2-timer-stats"><span>Pēdējais: <b data-s2-last>—</b></span> <span>Labākais: <b data-s2-best>—</b></span> <span>Ao5: <b data-s2-ao5>—</b></span></p>' +
        '<p class="s2-small">Nospiediet lielo laiku vai atstarpes taustiņu, lai sāktu vai apturētu.</p>';
      spot.page.appendChild(box);
      var state = { cube: spot.cube, running: false, start: 0, raf: 0, elapsed: 0, box: box };
      timers.push(state);
      function paint() {
        var ms = state.running ? performance.now() - state.start : state.elapsed;
        box.querySelector('.s2-timer-display').textContent = E.formatTime(ms);
      }
      function stats() {
        var times = loadTimes(state.cube);
        box.querySelector('[data-s2-last]').textContent = times.length ? E.formatTime(times[times.length - 1]) : '—';
        box.querySelector('[data-s2-best]').textContent = times.length ? E.formatTime(E.best(times)) : '—';
        var a = E.ao5(times);
        box.querySelector('[data-s2-ao5]').textContent = a == null ? '—' : E.formatTime(a);
      }
      function tick() {
        if (!state.running) return;
        paint();
        state.raf = requestAnimationFrame(tick);
      }
      function toggle() {
        if (!state.running) {
          state.running = true;
          state.start = performance.now() - state.elapsed;
          box.querySelector('[data-s2-toggle2]').textContent = 'Apturēt';
          tick();
        } else {
          state.running = false;
          state.elapsed = performance.now() - state.start;
          cancelAnimationFrame(state.raf);
          var times = loadTimes(state.cube);
          times.push(Math.round(state.elapsed));
          writeJSON(timerKey(state.cube), times.slice(-200));
          box.querySelector('[data-s2-toggle2]').textContent = 'Sākt';
          paint();
          stats();
        }
      }
      state.toggle = toggle;
      state.stats = stats;
      box.querySelector('[data-s2-toggle]').addEventListener('click', toggle);
      box.querySelector('[data-s2-toggle2]').addEventListener('click', toggle);
      box.querySelector('[data-s2-reset-timer]').addEventListener('click', function () {
        state.running = false;
        cancelAnimationFrame(state.raf);
        state.elapsed = 0;
        box.querySelector('[data-s2-toggle2]').textContent = 'Sākt';
        paint();
      });
      stats();
    });
    document.addEventListener('keydown', function (e) {
      if (e.code !== 'Space' && e.key !== ' ') return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || t.tagName === 'BUTTON')) return;
      var visible = timers.filter(function (st) { return st.box.offsetParent !== null; });
      if (!visible.length) return;
      e.preventDefault();
      visible[0].toggle();
    });
  }

  /* ======================= Visual drill ======================= */
  var VIS_KEY = 'cube-solving-visual-drill';
  function visualOn() { return readJSON(VIS_KEY, false) === true; }
  function addVisualDrill() {
    GUIDES.filter(function (g) { return g.level === 'pro'; }).forEach(function (g) {
      var ns = g.ns;
      var drill = document.querySelector(g.sel + ' [data-' + ns + '-drill]');
      if (!drill || drill.parentNode.querySelector('.s2-visual-toggle')) return;
      var btn = h('button', { type: 'button', class: 's2-visual-toggle', 'aria-pressed': visualOn() ? 'true' : 'false' }, 'Tikai diagramma (bez sagatavošanas)');
      var prompt = h('p', { class: 's2-visual-prompt' }, 'Atpazīstiet gadījumu pēc diagrammas un nosauciet algoritmu.');
      drill.parentNode.insertBefore(btn, drill);
      drill.insertBefore(prompt, drill.firstChild);
      var setup = drill.querySelector('[data-' + ns + '-drill-setup]');
      var setupIntro = setup ? setup.previousElementSibling : null;
      var answer = drill.querySelector('[data-' + ns + '-drill-answer]');
      var reveal = drill.querySelector('[data-' + ns + '-drill-reveal]');
      var figure = drill.querySelector('[data-' + ns + '-drill-figure]');
      var name = drill.querySelector('[data-' + ns + '-drill-name]');
      var alg = drill.querySelector('[data-' + ns + '-drill-alg]');

      function sync() {
        var on = visualOn();
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        drill.classList.toggle('s2-visual', on);
        var revealed = reveal ? reveal.disabled : false;
        prompt.hidden = !on;
        if (setup) setup.hidden = on && !revealed;
        if (setupIntro && setupIntro.tagName === 'P') setupIntro.hidden = on && !revealed;
        if (on && figure && answer) {
          answer.hidden = false;
          if (name) name.hidden = !revealed;
          if (alg) alg.hidden = !revealed;
          var learned = answer.querySelector('label');
          if (learned) learned.hidden = !revealed;
        } else if (answer && reveal) {
          answer.hidden = !revealed;
          if (name) name.hidden = false;
          if (alg) alg.hidden = false;
          var lab = answer.querySelector('label');
          if (lab) lab.hidden = false;
        }
        if (reveal) {
          var label = on ? 'Parādīt algoritmu' : 'Parādīt atbildi';
          if (reveal.textContent !== label) reveal.textContent = label;
        }
      }
      btn.addEventListener('click', function () {
        writeJSON(VIS_KEY, !visualOn());
        document.querySelectorAll('.s2-visual-toggle').forEach(function () {});
        syncAllVisual();
      });
      drill.addEventListener('click', function () { setTimeout(sync, 0); });
      drill._s2sync = sync;
      sync();
    });
  }
  function syncAllVisual() {
    document.querySelectorAll('[data-g2p-drill], [data-g3p-drill], [data-gpp-drill]').forEach(function (d) { if (d._s2sync) d._s2sync(); });
  }

  /* ======================= overlay API for history ======================= */
  window.CubeStage2Overlay = {
    isOpen: function () { return !!((dlg && dlg.open) || (progressDlg && progressDlg.open)); },
    close: function () {
      if (dlg && dlg.open) dlg.close();
      if (demo) demo.playing = false;
      if (progressDlg && progressDlg.open) progressDlg.close();
    }
  };
  window.CubeStage2Demo = {
    isOpen: function () { return !!(dlg && dlg.open); },
    state: function () {
      if (!demo) return null;
      return { kind: demo.kind, step: demo.step, total: demo.moves.length, yaw: viewer.view.yaw, pitch: viewer.view.pitch, solved: demo.model.solved(), dragged: demo.dragged || 0, polys: viewer.lastPolyCount || 0 };
    }
  };

  function boot() {
    addDemoButtons();
    addFilters();
    addProgressButtons();
    addScrambles();
    addTimers();
    addVisualDrill();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
