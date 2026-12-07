/* Lanes UI 1.7. Built from src/ by build.py; edit the sources, not this file. */
/* =====================================================================
   LANES UI · runtime
   One script every page loads. It holds the shared behaviour (keys,
   undo, motion, keeping state, handing back to the thread), the element
   builders, and the page kinds (sort, review, map, system).
   ===================================================================== */
(function (G) {
  'use strict';
  var VERSION = '1.7';
  var SVGNS = 'http://www.w3.org/2000/svg';

  /* ---------- DOM ---------- */
  function setA(el, a, svg) {
    if (!a) return;
    Object.keys(a).forEach(function (k) {
      var v = a[k];
      if (v == null || v === false) return;
      if (k === 'class') el.setAttribute('class', v);
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (p) { if (p.indexOf('--') === 0) el.style.setProperty(p, v[p]); else el.style[p] = v[p]; });
      else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' && !svg) el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
  }
  function kids(el, c) {
    if (c == null || c === false || c === '') return;
    if (Array.isArray(c)) { c.forEach(function (x) { kids(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function h(tag, a, c) { var el = document.createElement(tag); setA(el, a); kids(el, c); return el; }
  function sv(tag, a, c) { var el = document.createElementNS(SVGNS, tag); setA(el, a, true); kids(el, c); return el; }
  function fill(el, c) { while (el.firstChild) el.removeChild(el.firstChild); kids(el, c); return el; }
  function cx() { return Array.prototype.slice.call(arguments).filter(Boolean).join(' '); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---------- words and numbers ---------- */
  var WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  function word(n) { return WORDS[n] || String(n); }
  function Word(n) { var w = word(n); return w.charAt(0).toUpperCase() + w.slice(1); }
  function mins(m) { m = Math.round(m); if (m < 60) return m + ' min'; var hh = Math.floor(m / 60), mm = m % 60; return hh + ' h' + (mm ? ' ' + mm : ''); }
  function hrs(x) { var w = Math.floor(x), f = Math.round((x - w) * 100) / 100; return (w || (f ? '' : '0')) + (f === 0.5 ? '½' : f === 0.25 ? '¼' : f === 0.75 ? '¾' : f ? String(f).slice(1) : ''); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function short(s, n) { n = n || 34; return s.length > n ? s.slice(0, n - 2).replace(/\s+\S*$/, '') + '…' : s; }
  function plural(n, one, many) { return n === 1 ? one : many; }

  /* ---------- the page that is mounted ---------- */
  var A = null;          // { root, wrap, toast, data, kind, S, undo, key }
  var KINDS = {};
  var REDUCED = !!(G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var ARRIVE = 1400;     // ms after mount in which a redraw carries the arrival on instead of restarting it

  function inLanes() { return !!(G.lanes && typeof G.lanes.draft === 'function'); }
  function hasState() { return !!(G.lanes && G.lanes.state && typeof G.lanes.state.get === 'function'); }
  var LSKEY = 'lanes-ui:' + (G.location ? G.location.pathname : '');

  function readAll() {
    if (hasState()) return G.lanes.state.get().then(function (v) { return v && typeof v === 'object' ? v : {}; }, function () { return {}; });
    var v = {};
    try { v = JSON.parse(G.localStorage.getItem(LSKEY) || '{}') || {}; } catch (e) { v = {}; }
    return Promise.resolve(v);
  }
  var ALL = {};
  /* ---------- colour: auto follows the Mac, light and dark force one; kept per page, and in localStorage where a page has it ---------- */
  var TKEY = 'lanes-ui:theme';
  function lsTheme() { try { return G.localStorage.getItem(TKEY) || ''; } catch (e) { return ''; } }
  function curTheme() { return ALL.__theme || lsTheme() || 'auto'; }
  function applyTheme(t) { var r = document.documentElement; if (!t || t === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', t); }
  function setTheme(t) { ALL.__theme = t; applyTheme(t); try { G.localStorage.setItem(TKEY, t); } catch (e) { } save(); if (A) render(false, true); }
  var saveTimer = null;
  function save() {
    if (!A) return;
    ALL[A.key] = A.S;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (hasState()) { try { G.lanes.state.set(ALL); } catch (e) { } }
      else { try { G.localStorage.setItem(LSKEY, JSON.stringify(ALL)); } catch (e) { } }
    }, 150);
  }

  function mount(root, data, opts) {
    opts = opts || {};
    var kind = KINDS[data && data.kind];
    if (!kind) { fill(root, h('p', { class: 'ln-lead', text: 'This page asks for a kind Lanes UI does not know: ' + (data && data.kind) + '.' })); return; }
    root.classList.add('ln-page');
    if (opts.showGrid) root.classList.add('ln-show-grid'); else root.classList.remove('ln-show-grid');
    var wrap = h('div', { class: 'ln-wrap' });
    var toastEl = h('div', { class: 'ln-toast', role: 'status', 'aria-live': 'polite' });
    fill(root, [wrap, toastEl]);
    var key = opts.key || data.kind;
    A = { root: root, wrap: wrap, toast: toastEl, data: data, kind: kind, key: key, undo: [], touched: false, born: opts.still ? 0 : Date.now() };
    if (kind.prep) kind.prep(data);
    A.S = Object.assign(kind.fresh(data), ALL[key] || {});
    applyTheme(curTheme());
    render(false);
    if (!opts.noStore) readAll().then(function (all) {
      ALL = Object.assign({}, all, ALL);
      if (all.__theme) { applyTheme(all.__theme); if (A && A.key === key) render(false, true); }
      if (A && A.key === key && !A.touched && all[key]) { A.S = Object.assign(kind.fresh(data), all[key]); render(false, true); }
    });
    return A;
  }

  /* render(animate, quiet): animate glides keyed nodes; quiet skips the change motion (a state load, not a change) */
  function render(animate, quiet) {
    if (!A) return;
    var age = Date.now() - A.born, arriving = age < ARRIVE;
    var before = quiet ? (arriving ? blank() : null) : capture(A.wrap);
    if (before && arriving) { before.tw = {}; before.roll = {}; }   // while the page arrives, tracks keep filling and nothing rolls
    var go = function () {
      var y = G.scrollY;
      var node = A.kind.render(A);
      fill(A.wrap, node);
      if (G.scrollY !== y) G.scrollTo(0, y);
    };
    if (animate) flip(A.wrap, go); else go();
    arrive(A.wrap, arriving, age);
    if (before) settle(A.wrap, before);
    land(A.wrap, A.just); A.just = null;
    if (A.kind.after) A.kind.after(A);
  }
  function snap() { if (!A) return; A.touched = true; A.undo.push(JSON.stringify(A.S)); if (A.undo.length > 80) A.undo.shift(); }
  function undo() {
    if (!A || !A.undo.length) { toast('Nothing to undo'); return; }
    A.S = JSON.parse(A.undo.pop()); save(); render(true); toast('Undone');
  }
  /* commit(msg, just): just names the keyed nodes (data-k) where ink lands, in order, so a batch cascades */
  function commit(msg, just) { A.just = just ? [].concat(just) : null; save(); render(true); if (msg) toast(msg, true); }
  function select(field, id) { if (!A) return; A.S[field] = id; save(); render(true); }
  /* replay(): draw the page as if it had just opened */
  function replay() { if (!A) return; A.born = Date.now(); render(false, true); }

  /* ---------- toast ---------- */
  var tt = null;
  function toast(msg, withUndo) {
    if (!A) return;
    var was = A.toast.classList.contains('on');
    fill(A.toast, [h('span', { text: msg }), withUndo ? h('button', { type: 'button', text: 'Undo', onclick: undo }) : null]);
    A.toast.classList.remove('ln-again');
    if (was && !REDUCED) { void A.toast.offsetWidth; A.toast.classList.add('ln-again'); }
    A.toast.classList.add('on');
    clearTimeout(tt); tt = setTimeout(function () { A && A.toast.classList.remove('on'); }, 2800);
  }

  /* ---------- motion: keyed nodes glide to their new place ---------- */
  function flip(root, fn) {
    var before = {};
    $$('[data-k]', root).forEach(function (e) { before[e.getAttribute('data-k')] = e.getBoundingClientRect(); });
    fn();
    if (REDUCED || !Element.prototype.animate) return;
    $$('[data-k]', root).forEach(function (e) {
      var b = before[e.getAttribute('data-k')]; if (!b) return;
      var a = e.getBoundingClientRect(), dx = b.left - a.left, dy = b.top - a.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      e.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }

  /* ---------- motion: what changed since the last draw ----------
     data-rk  a readout; when its text changes it rolls (up when it grew)
     data-tw  a track segment; it slides from its old left and width
     .is-sel  on a data-k node: the selection animates in only when it moved
     .ln-just set by commit(msg, keys) on the nodes where ink landed; --j orders a cascade
     arrive   the first draw rises in, a beat apart, and the readouts fill; a redraw
              while that runs carries on from where it was (--ln-at) */
  function blank() { return { roll: {}, tw: {}, sel: {} }; }
  function capture(root) {
    var c = { roll: {}, tw: {}, sel: {} };
    $$('[data-rk]', root).forEach(function (e) { c.roll[e.getAttribute('data-rk')] = e.textContent; });
    $$('[data-tw]', root).forEach(function (e) { c.tw[e.getAttribute('data-tw')] = [e.style.left, e.style.width]; });
    $$('.is-sel[data-k]', root).forEach(function (e) { c.sel[e.getAttribute('data-k')] = 1; });
    return c;
  }
  function num(t) { var m = String(t).replace('½', '.5').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; }
  function settle(root, c) {
    $$('.is-sel[data-k]', root).forEach(function (e) { if (c.sel[e.getAttribute('data-k')]) e.classList.add('ln-still'); });
    if (REDUCED) return;
    $$('[data-rk]', root).forEach(function (e) {
      var was = c.roll[e.getAttribute('data-rk')];
      if (was == null || was === e.textContent) return;
      var a = num(was), b = num(e.textContent);
      e.classList.add('ln-rolled', a != null && b != null && b < a ? 'down' : 'up');
    });
    $$('[data-tw]', root).forEach(function (e) {
      var was = c.tw[e.getAttribute('data-tw')], to = [e.style.left, e.style.width];
      if (was && was[0] === to[0] && was[1] === to[1]) return;
      e.style.transition = 'none';
      e.style.left = was ? was[0] : to[0]; e.style.width = was ? was[1] : '0%';
      void e.offsetWidth;
      e.style.transition = '';
      e.style.left = to[0]; e.style.width = to[1];
    });
  }
  function land(root, keys) {
    if (!keys || REDUCED) return;
    keys.forEach(function (k, i) {
      $$('[data-k="' + k + '"]', root).forEach(function (e) { e.classList.add('ln-just'); e.style.setProperty('--j', Math.min(i, 14)); });
    });
  }
  function arrive(wrap, on, age) {
    var go = !!on && !REDUCED;
    wrap.classList.toggle('ln-arrive', go);
    if (!go) return;
    wrap.style.setProperty('--ln-at', Math.round(age || 0) + 'ms');
    var i = 0;
    Array.prototype.forEach.call(wrap.children, function (ch) {
      if (ch.classList.contains('ln-head')) Array.prototype.forEach.call(ch.children, function (x) { x.style.setProperty('--i', Math.min(i++, 9)); });
      else ch.style.setProperty('--i', Math.min(i++, 9));
    });
  }

  /* ---------- drag on a field (plots) ---------- */
  function dragOn(el, box, onMove, onEnd) {
    el.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      ev.preventDefault();
      try { el.setPointerCapture(ev.pointerId); } catch (e) { }
      var r = box.getBoundingClientRect(), moved = false, sx = ev.clientX, sy = ev.clientY, snapped = false;
      function mv(e) {
        if (!moved && Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) < 4) return;
        if (!snapped) { snap(); snapped = true; }
        moved = true; el.classList.add('dragging');
        onMove(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
      }
      function up() { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.classList.remove('dragging'); onEnd(moved); }
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }

  /* ---------- hand-back ---------- */
  var DRAFT_MAX = 2000;
  function sendLabel() { return inLanes() ? 'Send to thread' : 'Copy for thread'; }
  function handBack() {
    if (!A || !A.kind.back) return;
    var b = A.data.back || {}, text = A.kind.back(A), label = b.label || A.data.name || A.data.kind;
    if (inLanes()) {
      /* Lanes cuts a draft at 2,000 characters (QUOTE_MAX); say so, and point to the saved state, which holds everything */
      if (text.length > DRAFT_MAX) {
        var path = ((G.location && G.location.pathname) || '').replace(/^\//, '');
        var tail = '\n\n[Cut at 2,000 characters. The full answers are in .lanes/artifact-state/' + path + '.json]';
        text = text.slice(0, DRAFT_MAX - tail.length) + tail;
      }
      var ok = false;
      try { ok = G.lanes.draft(label, text) !== false; } catch (e) { ok = false; }
      if (ok) { sent('Sent'); toast('In the thread’s composer. Send it when ready.'); return; }
    }
    copyText(text);
  }
  /* the main button says it worked, for a moment */
  var sentT = null;
  function sent(word) {
    var bs = A && $$('.ln-back .ln-btn', A.wrap), btn = bs && bs[bs.length - 1];
    if (!btn) return;
    var sp = btn.querySelector('span'), was = sp ? sp.textContent : '';
    btn.style.minWidth = btn.getBoundingClientRect().width + 'px';
    btn.classList.remove('ln-sent'); void btn.offsetWidth; btn.classList.add('ln-sent');
    if (sp) sp.textContent = '✓ ' + word;
    clearTimeout(sentT);
    sentT = setTimeout(function () { btn.classList.remove('ln-sent'); if (sp) sp.textContent = was; btn.style.minWidth = ''; }, 1800);
  }
  function copyText(text) {
    function fallback() {
      var ta = h('textarea', { style: { position: 'fixed', opacity: '0', top: '0', left: '0' } });
      ta.value = text; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) { }
      ta.remove();
      if (ok) sent('Copied');
      toast(ok ? 'Copied. Paste it into the thread.' : 'Could not copy here. Open this page in Lanes to hand it back.');
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { sent('Copied'); toast('Copied. Paste it into the thread.'); }, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  /* ---------- one keyboard ---------- */
  document.addEventListener('keydown', function (e) {
    if (!A || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
      if (e.key === 'Escape') t.blur();
      return;
    }
    if (!A.root.isConnected) return;
    var k = e.key, done = false;
    if (A.kind.keys) done = A.kind.keys(A, e);
    if (!done && A.kind.step) {
      if (k === 'j' || (k === 'ArrowDown' && !A.kind.arrows)) { A.kind.step(A, 1); done = true; }
      else if (k === 'k' || (k === 'ArrowUp' && !A.kind.arrows)) { A.kind.step(A, -1); done = true; }
    }
    if (!done && (k === 'z' || k === 'Z' || k === 'u')) { undo(); done = true; }
    if (done) e.preventDefault();
  });
  function scrollSel() {
    var el = A && A.wrap.querySelector('.is-sel');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: REDUCED ? 'auto' : 'smooth' });
  }
  function stepIn(field, ids, dir) {
    var i = ids.indexOf(A.S[field]);
    A.S[field] = ids[clamp(i + dir, 0, ids.length - 1)] || ids[0];
    save(); render(true); scrollSel();
  }

  /* ---------- element builders (LN.ui) ---------- */
  var ui = {};
  ui.dot = function (v) { return h('i', { class: 'ln-dot ' + v }); };
  ui.pair = function () { return h('b', { class: 'ln-pair' }, [ui.dot('cl'), ui.dot('you')]); };
  ui.led = function (v) { return h('i', { class: cx('ln-led', v) }); };
  ui.tag = function (text, v) { return h('span', { class: cx('ln-tag', v), text: text }); };
  ui.kbd = function (text) { return h('kbd', { class: 'ln-kbd', text: text }); };
  /* mast([{ l, v, mark, led, end, opt }]): mark is the two-ink Lanes mark, opt hides below 760 px */
  ui.mast = function (cells) {
    return h('div', { class: 'ln-mast' }, cells.filter(Boolean).map(function (c) {
      return h('span', { class: cx(c.end && 'end', c.opt && 'ln-wide') }, [c.mark ? ui.pair() : null, c.led ? ui.led(c.led) : null, c.l ? h('span', { text: c.l }) : null, c.v != null ? h('b', { text: String(c.v) }) : null]);
    }).concat([ui.theme()]));
  };
  /* theme(): the colour switch, Auto · Light · Dark; every masthead carries one at its right end */
  ui.theme = function () {
    var t = curTheme();
    return h('span', { class: 'end ln-theme', role: 'group', 'aria-label': 'Colour' }, [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(function (x) {
      return h('button', { type: 'button', class: x[0] === t ? 'on' : null, 'aria-pressed': x[0] === t ? 'true' : 'false', onclick: function (e) { e.stopPropagation(); setTheme(x[0]); } }, x[1]);
    }));
  };
  /* head({ mast, title, lead, legend }): the top of every page, in reading order */
  ui.head = function (o) { return h('header', { class: 'ln-head' }, [o.mast, o.title != null ? ui.title(o.title) : null, o.lead, o.legend]); };
  ui.title = function (text) { return h('h1', { class: 'ln-title', 'data-t': text }, h('span', { text: text })); };
  /* lead(segments): strings stay text, { n, v: 'cl'|'you'|'bad', go } become values */
  ui.lead = function (segs, onGo) {
    var out = [], vi = 0;
    (function walk(a) {
      a.forEach(function (s) {
        if (s == null || s === false || s === '') return;
        if (Array.isArray(s)) return walk(s);
        if (typeof s === 'string') return out.push(s);
        out.push(h('span', { class: cx('ln-v', s.v, s.go && onGo && 'go'), 'data-rk': 'v' + (vi++), text: s.n, onclick: s.go && onGo ? function () { onGo(s.go); } : null }));
      });
    })(segs);
    return h('p', { class: 'ln-lead' }, out);
  };
  /* legend([['cl', 'Claude'], ['you', 'You'], ['both', 'Agreed']]) */
  ui.legend = function (items) {
    return h('div', { class: 'ln-legend' }, (items || [['cl', 'Claude proposes'], ['you', 'You decide'], ['both', 'Agreed']]).map(function (it) {
      return h('span', {}, [it[0] === 'both' ? ui.pair() : ui.dot(it[0]), it[1]]);
    }));
  };
  /* sec({ no, title, aside, cls }, body) */
  ui.sec = function (o, body) {
    return h('section', { class: cx('ln-sec', o.cls) }, [h('div', { class: 'ln-sh' }, [o.no != null ? h('span', { class: 'no', text: typeof o.no === 'number' ? pad(o.no) : o.no }) : null, h('h2', { text: o.title }), o.aside ? h('span', { class: 'aside', 'data-rk': 'aside:' + o.title }, o.aside) : null]), body]);
  };
  /* panel({ head: [left, right], cls, k }, body) */
  ui.panel = function (o, body) {
    return h('div', { class: cx('ln-panel', o.cls), 'data-k': o.k || null }, [o.head ? h('div', { class: 'ln-ph' }, [h('span', {}, o.head[0]), o.head[1] ? h('span', {}, o.head[1]) : null]) : null, h('div', { class: 'ln-pb' }, body)]);
  };
  /* stat({ n, l, s, cls }) */
  ui.stat = function (o) { var rk = o.rk || o.k || (typeof o.l === 'string' ? 'stat:' + o.l : null); return h('div', { class: cx('ln-stat', o.cls), 'data-k': o.k || null }, [h('div', { class: 'n', 'data-rk': rk }, o.n), h('div', { class: 'l' }, o.l), o.s ? h('div', { class: 's', 'data-rk': rk ? rk + ':s' : null }, o.s) : null]); };
  ui.ratio = function (you, cl) { return h('span', { class: 'ln-ratio' }, [h('span', { class: 'you', text: String(you) }), h('span', { class: 'sep', text: '/' }), h('span', { class: 'cl', text: String(cl) })]); };
  /* meter(n, fn(i) -> class string) */
  ui.meter = function (n, fn) { var cells = []; for (var i = 0; i < n; i++) cells.push(h('i', { class: fn ? fn(i) || null : null, style: { '--c': i } })); return h('div', { class: 'ln-meter', style: { '--n': n } }, cells); };
  /* level(value 0–100, cls, n): a meter filled to a level */
  ui.level = function (v, cls, n) { n = n || 20; var on = Math.round(clamp(v, 0, 100) / 100 * n); return ui.meter(n, function (i) { return i < on ? cls : ''; }); };
  /* load({ on, cl, limit }): one track; on = yours, cl = with Claude's proposals, past limit turns red */
  ui.load = function (o) {
    var on = o.on || 0, all = Math.max(o.cl || 0, on), lim = o.limit || all || 1, mx = Math.max(lim, all) || 1;
    var pc = function (x) { return (x / mx * 100) + '%'; };
    return h('div', { class: 'ln-load', role: 'img', 'aria-label': (o.label || '') }, [
      h('i', { class: 'on', 'data-tw': 'load:on', style: { left: '0%', width: pc(Math.min(on, lim)) } }),
      all > on ? h('i', { class: 'cl', 'data-tw': 'load:cl', style: { left: pc(Math.min(on, lim)), width: pc(Math.max(0, Math.min(all, lim) - Math.min(on, lim))) } }) : null,
      all > lim ? h('i', { class: 'over', 'data-tw': 'load:over', style: { left: pc(lim), width: pc(all - lim) } }) : null]);
  };
  /* gauge(label, meter, value, rk): rk keys the value so it rolls when it changes */
  ui.gauge = function (label, meter, value, rk) { return h('div', { class: 'ln-gauge' }, [h('span', { class: 'l', text: label }), meter, h('span', { class: 'v', 'data-rk': rk || null, text: String(value) })]); };
  /* bar({ plan, act, max }) */
  ui.bar = function (o) {
    var mx = o.max || Math.max(o.plan, o.act) || 1, pl = o.plan / mx * 100, ac = o.act / mx * 100;
    return h('div', { class: 'ln-bar' }, [h('i', { class: 'plan', style: { width: pl + '%' } }), h('i', { class: 'act', style: { width: Math.min(ac, pl) + '%' } }), ac > pl ? h('i', { class: 'over', style: { left: pl + '%', width: (ac - pl) + '%' } }) : null]);
  };
  /* slots({ opts: [{ k, label }], cl, you, onPick, keys }) */
  ui.slots = function (o) {
    return h('div', { class: 'ln-slots', style: { '--n': o.opts.length } }, o.opts.map(function (b, i) {
      var isCl = o.cl === b.k, isYou = o.you === b.k;
      return h('button', { type: 'button', class: cx('ln-slot', isCl && 'c', isYou && 'y'), 'aria-label': b.label + (isCl ? ', Claude’s call' : '') + (isYou ? ', your choice' : ''), 'aria-pressed': isYou ? 'true' : 'false', onclick: function (e) { e.stopPropagation(); o.onPick(b.k); } },
        [isCl ? ui.dot('cl') : null, isYou ? ui.dot('you') : null, h('i', { class: 'ghost' }), o.keys !== false ? h('span', { class: 'k', text: String(i + 1) }) : null]);
    }));
  };
  /* opts({ opts: [{ k, t }], cl, you, onPick }) */
  ui.opts = function (o) {
    return h('div', { class: 'ln-opts' }, o.opts.map(function (x, i) {
      var isCl = o.cl === x.k, isYou = o.you === x.k;
      return h('button', { type: 'button', class: cx('ln-opt', isCl && 'c', isYou && 'on'), 'aria-pressed': isYou ? 'true' : 'false', onclick: function (e) { e.stopPropagation(); o.onPick(x.k); } }, [
        h('span', { class: 'mk' }, [isCl ? ui.dot('cl') : null, isYou ? ui.dot('you') : null]),
        h('span', { text: x.t }),
        isCl ? h('span', { class: 'by', text: 'Claude' }) : (o.keys !== false ? h('span', { class: 'kk', text: String(i + 1) }) : h('span'))]);
    }));
  };
  ui.btn = function (text, onclick, v) { return h('button', { type: 'button', class: cx('ln-btn', v), onclick: onclick }, h('span', { text: text })); };
  /* line({ value, ph, label, oninput }) */
  ui.line = function (o) { return h('label', { class: 'ln-line' }, [h('b', { text: '›' }), h('input', { type: 'text', value: o.value || '', placeholder: o.ph || '', 'aria-label': o.label || 'Your line', oninput: o.oninput })]); };
  /* text({ value, ph, label, rows, oninput }): several lines in your own words; grows as you write */
  function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  ui.text = function (o) {
    var ta = h('textarea', { rows: o.rows || 2, placeholder: o.ph || '', 'aria-label': o.label || 'Your words', oninput: function (e) { grow(e.target); if (o.oninput) o.oninput(e); } });
    ta.value = o.value || '';
    setTimeout(function () { grow(ta); }, 0);
    return h('label', { class: 'ln-text' }, [h('b', { text: '›' }), ta]);
  };
  ui.kv = function (pairs) { var out = []; pairs.forEach(function (p) { out.push(h('dt', { text: p[0] })); out.push(h('dd', {}, p[1])); }); return h('dl', { class: 'ln-kv' }, out); };
  /* facts({ label, items: [text | { t, s, href }], cls }): full sentences on a quiet card, each with an
     optional source tag; one column at every width (1.5, card since 1.7). cls 'you' marks the person's
     own words, so the points print indigo instead of rose. */
  ui.facts = function (o) {
    return h('div', { class: cx('ln-facts', o.cls) }, [o.label ? h('div', { class: 'ln-label', text: o.label }) : null,
      h('ul', {}, (o.items || []).map(function (x) {
        if (typeof x === 'string') x = { t: x };
        return h('li', {}, [h('span', { class: 't', text: x.t }), x.s ? h('span', { class: 's' }, x.href ? h('a', { href: x.href, text: x.s }) : x.s) : null]);
      }))]);
  };
  /* picks({ opts: [{ k, t }], cl, you, onPick, label }): a row of labelled choices that look pressable (1.6).
     Claude's suggestion has a dashed rose edge and a rose dot, your choice an indigo edge and fill,
     and where they agree the edge prints violet. Each button is at least 40 px tall. */
  ui.picks = function (o) {
    return h('div', { class: 'ln-picks', role: 'group', 'aria-label': o.label || 'Choose one' }, o.opts.map(function (x) {
      var isCl = o.cl === x.k, isYou = o.you === x.k;
      return h('button', { type: 'button', class: cx('ln-pick', isCl && 'c', isYou && 'on'), 'data-pick': x.k, 'aria-pressed': isYou ? 'true' : 'false',
        'aria-label': x.t + (isCl ? ', Claude suggests this' : '') + (isYou ? ', your choice' : ''), onclick: function (e) { e.stopPropagation(); o.onPick(x.k); } },
        [isCl || isYou ? h('span', { class: 'mk' }, [isCl ? ui.dot('cl') : null, isYou ? ui.dot('you') : null]) : null, h('span', { text: x.t })]);
    }));
  };
  /* back({ status, keys: [[key, label]], actions }) */
  ui.back = function (o) {
    return h('div', { class: 'ln-back', 'data-sticky': '' }, [
      h('div', { class: 'st', 'data-rk': 'status' }, o.status),
      o.keys ? h('div', { class: 'keys' }, o.keys.slice(0, 3).map(function (k) { return h('span', {}, [ui.kbd(k[0]), k[1]]); })) : null,
      o.actions]);
  };
  ui.sendBtn = function () { return ui.btn(sendLabel(), handBack); };

  /* ---------- the public face ---------- */
  G.LN = {
    version: VERSION,
    h: h, sv: sv, fill: fill, cx: cx, clamp: clamp,
    word: word, Word: Word, mins: mins, hrs: hrs, pad: pad, short: short, plural: plural,
    ui: ui,
    kinds: KINDS,
    mount: mount,
    render: render,
    snap: snap, undo: undo, commit: commit, save: save, select: select, stepIn: stepIn,
    toast: toast, flip: flip, dragOn: dragOn, replay: replay, setTheme: setTheme, theme: curTheme,
    handBack: handBack, copyText: copyText, sendLabel: sendLabel, inLanes: inLanes,
    get page() { return A; }
  };
})(window);

/* =====================================================================
   LANES UI · kind "sort": file a list into buckets
   data: { kind: "sort", title, name, date, source, free (minutes),
           buckets?: [{ k, label }], items: [{ id, t, p, est, due?, sug, why }],
           back: { label, ask } }
   ===================================================================== */
(function (LN) {
  'use strict';
  var h = LN.h, ui = LN.ui, cx = LN.cx;
  var DEFAULT_BUCKETS = [
    { k: 'today', label: 'Today' }, { k: 'week', label: 'This week' }, { k: 'later', label: 'Later' }, { k: 'drop', label: 'Let go' }];

  function B(d) { return d.buckets || DEFAULT_BUCKETS; }
  function BK(d, k) { return B(d).filter(function (b) { return b.k === k; })[0] || { k: k, label: k }; }
  function where(A, t) { return A.S.sort[t.id] || t.sug; }
  function decided(A, t) { return !!A.S.sort[t.id]; }
  function derive(A) {
    var d = A.data, by = {}, sug = {}, mine = {}, min = {}, dec = 0, changed = [];
    B(d).forEach(function (b) { by[b.k] = []; sug[b.k] = 0; mine[b.k] = 0; min[b.k] = 0; });
    d.items.forEach(function (t) {
      var w = where(A, t);
      if (!by[w]) { by[w] = []; min[w] = 0; mine[w] = 0; }
      by[w].push(t); min[w] += t.est || 0; sug[t.sug] = (sug[t.sug] || 0) + 1;
      if (decided(A, t)) { dec++; mine[w]++; if (A.S.sort[t.id] !== t.sug) changed.push(t); }
    });
    var first = B(d)[0].k, free = d.free || 0;
    var todayMine = by[first].filter(function (t) { return decided(A, t); }).reduce(function (a, t) { return a + (t.est || 0); }, 0);
    return { by: by, sug: sug, mine: mine, min: min, dec: dec, n: d.items.length, changed: changed, first: first, free: free, todayMin: min[first], todayMine: todayMine, over: free ? Math.max(0, min[first] - free) : 0, done: dec === d.items.length };
  }

  function file(A, id, k) {
    var t = A.data.items.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    LN.snap(); A.S.sort[id] = k; A.S.sel = id;
    LN.commit((k === t.sug ? 'Agreed: ' : 'Moved: ') + '“' + LN.short(t.t) + '” to ' + BK(A.data, k).label, 'r' + id);
  }
  function takeRest(A) {
    var n = 0, keys = []; LN.snap();
    A.data.items.forEach(function (t) { if (!A.S.sort[t.id]) { A.S.sort[t.id] = t.sug; n++; keys.push('r' + t.id); } });
    if (!n) { A.undo.pop(); LN.toast('Everything is already decided'); return; }
    LN.commit('Took Claude’s call on the other ' + LN.word(n), keys);
  }

  function lead(A, D) {
    var d = A.data, W = LN.word, Wd = LN.Word, m = LN.mins, b = B(d), f = D.first;
    if (D.dec === 0) {
      return [Wd(D.n) + ' things are waiting. Claude suggests ', { n: W(D.sug[f] || 0) + ' for ' + b[0].label.toLowerCase(), v: 'cl', go: f },
        D.free ? [', about ', { n: m(D.todayMin), v: 'cl' }, ' of the ', { n: m(D.free), v: 'cl' }, ' you have free'] : '',
        b.slice(1).map(function (x, i) { return [i === b.length - 2 ? ', and ' : ', ', { n: W(D.sug[x.k] || 0) + ' ' + x.label.toLowerCase(), v: 'cl', go: x.k }]; }), '.'];
    }
    var tail = D.changed.length ? [{ n: Wd(D.changed.length), v: 'you' }, D.changed.length === 1 ? ' differs' : ' differ', ' from Claude’s call.'] : 'So far you agree with every call.';
    var load = D.free ? [', ', { n: m(D.todayMin) }, ' of ', { n: m(D.free) }, ' free', D.over ? [', ', { n: m(D.over) + ' over', v: 'bad' }] : ''] : '';
    if (!D.done) return ['You’ve decided ', { n: W(D.dec) + ' of ' + W(D.n), v: 'you' }, '. ' + b[0].label + ' holds ', { n: W(D.by[f].length), go: f }, load, '. ', tail];
    return ['All ' + W(D.n) + ' decided. ' + b[0].label + ' holds ', { n: W(D.by[f].length), go: f }, load, '. ', tail, ' Ready to hand back.'];
  }

  function render(A) {
    var d = A.data, D = derive(A), bs = B(d), S = A.S;
    var go = function (k) { var t = D.by[k] && D.by[k][0]; if (t) LN.select('sel', t.id); };
    return [
      ui.head({
        mast: ui.mast([{ mark: true, l: 'Lanes' }, d.source ? { v: d.source } : null, d.date ? { v: d.date } : null, D.free ? { end: true, l: 'Free', v: LN.mins(D.free) } : null]),
        title: d.name || d.title || 'Sort',
        lead: ui.lead(lead(A, D), go),
        legend: ui.legend()
      }),
      h('div', { class: 'ln-grid ln-reads' }, bs.map(function (b, i) {
        var n = (D.by[b.k] || []).length, first = i === 0 && D.free;
        return h('div', { class: 'ln-c-3 ln-bucket', 'data-k': 'b' + b.k }, [
          ui.stat({ n: String(n), l: b.label, s: first ? LN.mins(D.todayMin) + ' of ' + LN.mins(D.free) + ' free' + (D.over ? ', ' + LN.mins(D.over) + ' over' : '') : (n ? LN.mins(D.min[b.k] || 0) : 'nothing yet') }),
          first ? ui.load({ on: D.todayMine, cl: D.todayMin, limit: D.free, label: LN.mins(D.todayMin) + ' of ' + LN.mins(D.free) + ' free' }) : null]);
      })),
      h('div', { class: 'ln-sort' }, [
        h('div', { class: 'ln-rowh' }, [h('span', { text: 'Item' }), h('span', { class: 'sl', style: { '--n': bs.length } }, bs.map(function (b) { return h('span', { text: b.short || b.label.replace(/^This (\w)/, function (m, c) { return c.toUpperCase(); }) }); })), h('span', { class: 'end', text: 'Time' })]),
        h('div', { class: 'ln-rows' }, d.items.map(function (t) {
          var dec = decided(A, t), cur = S.sort[t.id], sel = S.sel === t.id;
          var due = t.due === 'late' ? h('span', { class: 'due late', text: 'Late' }) : t.due === 'today' ? h('span', { class: 'due warn', text: 'Due today' }) : t.due ? h('span', { class: 'due', text: 'By ' + t.due }) : null;
          return h('div', { class: cx('ln-row', dec ? 'dec' : 'pro', dec && cur !== t.sug && 'off', sel && 'is-sel'), 'data-k': 'r' + t.id, onclick: function () { LN.select('sel', t.id); } }, [
            h('span', { class: 'tt' }, [h('span', { class: 't', text: t.t }), h('span', { class: 'm' }, [t.p ? h('span', { text: t.p }) : null, due])]),
            ui.slots({ opts: bs, cl: t.sug, you: cur, onPick: function (k) { file(A, t.id, k); } }),
            h('span', { class: 'end', text: LN.mins(t.est || 0) }),
            sel && t.why ? h('span', { class: 'why' }, [h('b', { text: 'Claude: ' }), t.why]) : null]);
        }))]),
      ui.back({
        status: [ui.pair(), h('span', { text: D.done ? 'All ' + D.n + ' decided' + (D.changed.length ? ', ' + D.changed.length + ' your own way' : ', all agreed') : D.dec + ' of ' + D.n + ' decided' + (D.changed.length ? ', ' + D.changed.length + ' differ from Claude' : '') })],
        keys: [['J K', 'pick'], ['1–' + bs.length, 'file'], ['↵', 'agree with Claude']],
        actions: [!D.done ? ui.btn('Take the rest', function () { takeRest(A); }, 'ghost') : null, ui.sendBtn()]
      })];
  }

  function back(A) {
    var d = A.data, D = derive(A), L = [(d.name || 'Sort') + (d.date ? ' (' + d.date + ')' : '') + ':', ''];
    B(d).forEach(function (b, i) {
      var xs = (D.by[b.k] || []).filter(function (t) { return decided(A, t); }); if (!xs.length) return;
      L.push(b.label + (i === 0 && D.free ? ' (' + LN.mins(xs.reduce(function (a, t) { return a + (t.est || 0); }, 0)) + ' of ' + LN.mins(D.free) + ' free)' : '') + ':');
      xs.forEach(function (t) { L.push('- ' + t.t + (A.S.sort[t.id] !== t.sug ? ' (Claude suggested ' + BK(d, t.sug).label.toLowerCase() + ')' : '')); });
      L.push('');
    });
    var open = d.items.filter(function (t) { return !decided(A, t); });
    if (open.length) { L.push('Not decided yet: ' + open.map(function (t) { return t.t; }).join('; ') + '.'); L.push(''); }
    L.push((d.back && d.back.ask) || 'Please update the list to match.');
    return L.join('\n');
  }

  LN.kinds.sort = {
    fresh: function (d) { return { sort: {}, sel: d.items[0] && d.items[0].id }; },
    render: render,
    back: back,
    step: function (A, dir) { LN.stepIn('sel', A.data.items.map(function (t) { return t.id; }), dir); },
    keys: function (A, e) {
      var k = e.key, bs = B(A.data);
      if (/^[1-9]$/.test(k) && +k <= bs.length) { file(A, A.S.sel, bs[+k - 1].k); return true; }
      if (k === 'A' && e.shiftKey) { takeRest(A); return true; }
      if (k === 'Enter' || k === 'a') { var t = A.data.items.filter(function (x) { return x.id === A.S.sel; })[0]; if (t) file(A, t.id, t.sug); return true; }
      return false;
    }
  };
})(window.LN);

/* =====================================================================
   LANES UI · kind "review": look back, then decide what changes
   data: { kind: "review", title, name, range, label,
           promises: [{ t, p, st: done|part|slip, note }],
           hours: [{ p, plan, act }], days: [{ d, focus, meet, ship? }],
           noticed: [{ t, src }],
           decisions: [{ id, q, opts: [{ k, t }], rec, why }],
           linePh, back: { label, ask } }
   ===================================================================== */
(function (LN) {
  'use strict';
  var h = LN.h, ui = LN.ui, cx = LN.cx;
  var ST = { done: { led: 'ok', l: 'Kept' }, part: { led: 'warn', l: 'Partly' }, slip: { led: 'late', l: 'Slipped' } };

  function derive(A) {
    var d = A.data, pr = d.promises || [], hrs = d.hours || [], days = d.days || [], decs = d.decisions || [];
    var kept = pr.filter(function (x) { return x.st === 'done'; }).length;
    var act = hrs.reduce(function (a, x) { return a + x.act; }, 0), plan = hrs.reduce(function (a, x) { return a + x.plan; }, 0);
    var focus = days.reduce(function (a, x) { return a + (x.focus || 0); }, 0);
    var shipped = days.filter(function (x) { return x.ship; });
    var answered = decs.filter(function (x) { return A.S.dec[x.id]; }).length;
    var agree = decs.filter(function (x) { return A.S.dec[x.id] === x.rec; }).length;
    var most = hrs.slice().sort(function (a, b) { return (b.act - b.plan) - (a.act - a.plan); })[0];
    var maxMeetShip = shipped.reduce(function (a, x) { return Math.max(a, x.meet || 0); }, 0);
    return { kept: kept, n: pr.length, act: act, plan: plan, focus: focus, shipped: shipped, answered: answered, agree: agree, nd: decs.length, most: most, maxMeetShip: maxMeetShip, done: answered === decs.length };
  }
  function choose(A, did, k) {
    var dd = A.data.decisions.filter(function (x) { return x.id === did; })[0]; if (!dd) return;
    LN.snap(); A.S.dec[did] = k; A.S.dsel = did;
    var o = dd.opts.filter(function (x) { return x.k === k; })[0];
    LN.commit((k === dd.rec ? 'Agreed: ' : 'Your call: ') + o.t, 'd' + did);
  }
  function lead(D) {
    var H = LN.hrs, W = LN.word;
    return ['You kept ', { n: W(D.kept) + ' of ' + W(D.n) }, ' promises and worked ', { n: H(D.act) + ' hours' }, ' against ', { n: H(D.plan) + ' planned' }, '.',
      D.most && D.most.act > D.most.plan ? [' ' + D.most.p + ' took ', { n: H(D.most.act - D.most.plan) + ' more', v: 'bad' }, ' than you gave it.'] : ''];
  }

  /* one cell per half hour, deep work from the bottom, meetings above it */
  function cellsFor(x, maxDay) {
    var n = Math.ceil(maxDay * 2), f = Math.round((x.focus || 0) * 2), m = Math.round((x.meet || 0) * 2), out = [];
    for (var i = 0; i < n; i++) out.push(h('i', { class: i < f ? 'focus' : i < f + m ? 'meet' : null, style: { '--c': i } }));
    return out;
  }
  function render(A) {
    var d = A.data, D = derive(A), S = A.S, maxH = Math.max.apply(null, (d.hours || []).map(function (x) { return Math.max(x.plan, x.act); }).concat([1]));
    var maxDay = Math.max.apply(null, (d.days || []).map(function (x) { return (x.focus || 0) + (x.meet || 0); }).concat([1]));
    return [
      ui.head({
        mast: ui.mast([{ mark: true, l: 'Lanes' }, d.range ? { v: d.range } : null, d.label ? { l: d.label, opt: true } : null]),
        title: d.name || d.title || 'Review',
        lead: ui.lead(lead(D)),
        legend: ui.legend([['cl', 'Claude’s reading'], ['you', 'You decide'], ['both', 'Agreed']])
      }),
      h('div', { class: 'ln-grid ln-reads' }, [
        h('div', { class: 'ln-c-3' }, ui.stat({ n: [String(D.kept), h('span', { class: 'dim', text: '/' + D.n })], l: 'Promises kept', s: (D.n - D.kept) + ' open' })),
        h('div', { class: 'ln-c-3' }, ui.stat({ n: LN.hrs(D.act), l: 'Hours worked', s: 'of ' + LN.hrs(D.plan) + ' planned' })),
        h('div', { class: 'ln-c-3' }, ui.stat({ n: LN.hrs(D.focus), l: 'Hours of deep work', s: Math.round(D.focus / (D.act || 1) * 100) + '% of the week' })),
        h('div', { class: 'ln-c-3' }, ui.stat({ n: String(D.shipped.length), l: 'Days that shipped', s: D.shipped.map(function (x) { return x.d; }).join(', ') || 'none' }))]),
      ui.sec({ title: 'Claude noticed', aside: 'from your notes and threads' }, h('div', { class: 'ln-notes' }, (d.noticed || []).map(function (p) {
        return h('div', { class: 'ln-note' }, [ui.dot('cl'), h('p', { text: p.t }), h('span', { class: 's', text: p.src })]);
      }))),
      ui.sec({ title: 'Next week', aside: D.answered + ' of ' + D.nd + ' decided' }, h('div', { class: 'ln-grid ln-decs' }, (d.decisions || []).map(function (dd) {
        return h('div', { class: cx('ln-c-4', 'ln-dec', S.dsel === dd.id && 'is-sel'), 'data-k': 'd' + dd.id, onclick: function () { if (S.dsel !== dd.id) LN.select('dsel', dd.id); } }, [
          h('p', { class: 'q', text: dd.q }),
          ui.opts({ opts: dd.opts, cl: dd.rec, you: S.dec[dd.id], onPick: function (k) { choose(A, dd.id, k); } }),
          h('p', { class: 'why' }, [h('b', { text: 'Claude: ' }), dd.why])]);
      }))),
      ui.sec({ title: 'The line for the week', aside: 'in your words' }, ui.line({ value: S.line, ph: d.linePh || 'One line for next week', label: 'One line for next week', oninput: function (e) { A.touched = true; S.line = e.target.value; LN.save(); } })),
      h('div', { class: 'ln-grid' }, [
        h('div', { class: 'ln-c-6' }, ui.sec({ title: 'Promises', aside: 'what you said you would do' }, h('div', { class: 'ln-list' }, (d.promises || []).map(function (p) {
          var st = ST[p.st] || ST.part;
          return h('div', { class: cx('ln-li', p.st) }, [ui.led(st.led), h('div', { class: 'tt' }, [h('div', { class: 't', text: p.t }), h('div', { class: 's', text: p.note })]), ui.tag(st.l, st.led === 'ok' ? 'ok' : st.led)]);
        })))),
        h('div', { class: 'ln-c-6' }, ui.sec({ title: 'Hours', aside: 'outline planned, filled worked, amber over' }, h('div', { class: 'ln-list' }, (d.hours || []).map(function (x) {
          return h('div', { class: 'ln-hr' }, [h('div', { class: 'hl' }, [h('span', { text: x.p }), h('span', { class: 'v' }, [h('b', { text: LN.hrs(x.act) }), ' of ' + LN.hrs(x.plan) + ' h'])]), ui.bar({ plan: x.plan, act: x.act, max: maxH })]);
        }))))]),
      ui.sec({ title: 'The days', aside: 'one cell per half hour: dark is deep work, light is meetings' }, h('div', { class: 'ln-days' }, (d.days || []).map(function (x, di) {
        return h('div', { class: 'ln-day', style: { '--dd': di } }, [
          h('div', { class: 'col', title: LN.hrs(x.focus) + ' h deep work, ' + LN.hrs(x.meet) + ' h meetings' }, cellsFor(x, maxDay)),
          h('div', { class: 'dn' }, [x.ship ? ui.led('ok') : null, h('span', { text: x.d })]),
          h('div', { class: 's', text: LN.hrs(x.focus) + ' h deep, ' + LN.hrs(x.meet) + ' h meetings' }),
          x.ship ? h('div', { class: 'ship', text: 'Shipped: ' + x.ship }) : null]);
      }))),
      ui.back({
        status: [ui.pair(), h('span', { text: D.done ? 'All decided, ' + D.agree + ' of ' + D.nd + ' as Claude suggested' : D.answered + ' of ' + D.nd + ' decided' })],
        keys: [['J K', 'pick'], ['1–3', 'choose'], ['↵', 'agree with Claude']],
        actions: [ui.sendBtn()]
      })];
  }

  function back(A) {
    var d = A.data, D = derive(A), L = [(d.name || 'Week review') + (d.range ? ', ' + d.range : '') + (d.label ? ' (' + d.label + ')' : '') + '.', '', 'Kept ' + D.kept + ' of ' + D.n + ' promises; ' + LN.hrs(D.act) + ' h worked of ' + LN.hrs(D.plan) + ' planned.', '', 'For next week:'];
    (d.decisions || []).forEach(function (dd) { var k = A.S.dec[dd.id], o = dd.opts.filter(function (x) { return x.k === k; })[0]; L.push('- ' + dd.q + ' ' + (o ? o.t + '.' : 'Not decided.')); });
    if (A.S.line) { L.push(''); L.push('The line for the week: ' + A.S.line); }
    L.push(''); L.push((d.back && d.back.ask) || 'Please plan next week around this.');
    return L.join('\n');
  }

  LN.kinds.review = {
    fresh: function (d) { return { dec: {}, line: '', dsel: d.decisions && d.decisions[0] && d.decisions[0].id }; },
    render: render,
    back: back,
    step: function (A, dir) { LN.stepIn('dsel', (A.data.decisions || []).map(function (x) { return x.id; }), dir); },
    keys: function (A, e) {
      var k = e.key, dd = (A.data.decisions || []).filter(function (x) { return x.id === A.S.dsel; })[0];
      if (!dd) return false;
      if (/^[1-9]$/.test(k) && +k <= dd.opts.length) { choose(A, dd.id, dd.opts[+k - 1].k); return true; }
      if (k === 'Enter' || k === 'a') { choose(A, dd.id, dd.rec); return true; }
      return false;
    }
  };
})(window.LN);

/* =====================================================================
   LANES UI · kind "map": place beliefs by how sure you are and how much
   they matter; Claude marks what the evidence says
   data: { kind: "map", title, name, project, goal, goalShort,
           items: [{ id, k, t, area, conf, ev, impact, status, sug: bet|test|park,
                     pro: [], con: [], test: { t, cost, by } }],
           back: { label, ask } }
   ===================================================================== */
(function (LN) {
  'use strict';
  var h = LN.h, sv = LN.sv, ui = LN.ui, cx = LN.cx;
  var STANCES = [{ k: 'bet', t: 'Bet on it' }, { k: 'test', t: 'Test it' }, { k: 'park', t: 'Park it' }];
  function SL(k) { return STANCES.filter(function (s) { return s.k === k; })[0] || { k: k, t: k }; }

  function item(A, id) { return A.data.items.filter(function (x) { return x.id === id; })[0]; }
  function pos(A, x) { var o = A.S.hyp[x.id]; return { conf: o ? o.conf : x.conf, impact: o ? o.impact : x.impact }; }
  function stance(A, x) { return A.S.stance[x.id] || null; }
  function risk(A, x) { return Math.round(pos(A, x).impact * (100 - x.ev) / 100); }
  function gap(A, x) { return pos(A, x).conf - x.ev; }
  function derive(A) {
    var st = { bet: 0, test: 0, park: 0 }, placed = 0;
    A.data.items.forEach(function (x) { var s = stance(A, x); if (s) { st[s]++; placed++; } });
    var byRisk = A.data.items.slice().sort(function (a, b) { return risk(A, b) - risk(A, a); });
    return { st: st, placed: placed, n: A.data.items.length, byRisk: byRisk, riskiest: byRisk[0], done: placed === A.data.items.length };
  }
  function setStance(A, id, k) { var x = item(A, id); if (!x) return; LN.snap(); A.S.stance[id] = k; A.S.hsel = id; LN.commit((k === x.sug ? 'Agreed: ' : 'Your call: ') + x.k + ', ' + SL(k).t.toLowerCase(), ['x' + id, 'p' + id, 'k' + id]); }
  function setPos(A, id, conf, impact) { A.S.hyp[id] = { conf: Math.round(LN.clamp(conf, 0, 100)), impact: Math.round(LN.clamp(impact, 0, 100)) }; }

  function lead(A, D) {
    var W = LN.word, Wd = LN.Word, r = D.riskiest, d = A.data;
    if (!D.placed) return [Wd(D.n) + ' beliefs stand between ' + (d.project || 'this') + ' and ', { n: d.goalShort || d.goal }, '. The riskiest is ', { n: r.k.toLowerCase(), v: 'bad', go: r.id }, ', where you are ', { n: gap(A, r) + ' points' }, ' surer than the evidence.'];
    return ['You’ve placed ', { n: W(D.placed) + ' of ' + W(D.n) }, '. The riskiest is still ', { n: r.k.toLowerCase(), v: 'bad', go: r.id }, ', where you are ', { n: gap(A, r) + ' points' }, ' surer than the evidence.'];
  }

  function plot(A) {
    var d = A.data;
    var box = h('div', { class: 'ln-plot' }, [h('i', { class: 'ax x' }), h('i', { class: 'ax y' }),
      h('span', { class: 'q tl', text: 'Test first' }), h('span', { class: 'q tr', text: 'Bet on it' }), h('span', { class: 'q bl', text: 'Let be' }), h('span', { class: 'q br', text: 'Fine as is' }),
      h('span', { class: 'al x', text: 'how sure →' }), h('span', { class: 'al y', text: 'how much it matters →' })]);
    // points live in an inner field, inset evenly so the midlines still sit at 50 and the corner labels stay clear
    var field = h('div', { class: 'field' }), links = sv('svg', { class: 'links', viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
    field.appendChild(links); box.appendChild(field);
    d.items.forEach(function (x, i) {
      var q = pos(A, x), s = stance(A, x);
      links.appendChild(sv('line', { x1: x.ev, y1: 100 - q.impact, x2: q.conf, y2: 100 - q.impact, 'vector-effect': 'non-scaling-stroke' }));
      field.appendChild(h('span', { class: 'ln-ev', 'data-k': 'e' + x.id, style: { left: x.ev + '%', top: (100 - q.impact) + '%' }, title: 'Evidence for ' + x.k + ': ' + x.ev }));
      var pt = h('button', { type: 'button', class: cx('ln-pt', s || 'none', A.S.hsel === x.id && 'is-sel', q.conf > 70 && 'flip'), 'data-id': x.id, 'data-k': 'p' + x.id, style: { left: q.conf + '%', top: (100 - q.impact) + '%' }, 'aria-label': x.id + ' ' + x.k + ', confidence ' + q.conf + ', impact ' + q.impact, onclick: function () { if (A.S.hsel !== x.id) LN.select('hsel', x.id); } },
        [h('i', { text: String(i + 1) }), h('span', { text: x.k })]);
      LN.dragOn(pt, field, function (fx, fy) {
        setPos(A, x.id, fx * 100, (1 - fy) * 100); A.S.hsel = x.id;
        var p = pos(A, x);
        pt.style.left = p.conf + '%'; pt.style.top = (100 - p.impact) + '%';
      }, function (moved) { if (moved) LN.commit(x.k + ': ' + pos(A, x).conf + ' sure, ' + pos(A, x).impact + ' impact'); });
      field.appendChild(pt);
    });
    return box;
  }

  function detail(A, x) {
    var p = pos(A, x), st = stance(A, x), fresh = A.shown !== x.id;
    A.shown = x.id;   // a new item in the panel: its meters fill again
    return ui.panel({ head: [[h('b', { text: x.k }), x.area ? ' · ' + x.area : ''], ui.tag(x.status || 'Open', x.status === 'Supported' ? 'ok' : null)], cls: cx('ln-detail', fresh && 'ln-fresh'), k: 'x' + x.id }, [
      h('p', { class: 'ln-stmt', text: x.t }),
      h('div', { class: 'ln-gauges' }, [
        ui.gauge('You', ui.level(p.conf, 'on'), p.conf, 'g:you:' + x.id),
        ui.gauge('Evidence', ui.level(x.ev, 'cl'), x.ev),
        ui.gauge('Impact', ui.level(p.impact, 'ink'), p.impact, 'g:impact:' + x.id),
        ui.gauge('Risk', ui.level(risk(A, x), 'over'), risk(A, x), 'g:risk:' + x.id)]),
      h('p', { class: 'ln-gap' }, gap(A, x) > 0 ? ['You are ', h('b', { text: gap(A, x) + ' points' }), ' surer than the evidence.'] : ['The evidence is ', h('b', { text: -gap(A, x) + ' points' }), ' ahead of you.']),
      ui.kv([['For', (x.pro || []).length ? h('ul', {}, x.pro.map(function (s) { return h('li', { text: s }); })) : '—'], ['Against', (x.con || []).length ? h('ul', {}, x.con.map(function (s) { return h('li', { text: s }); })) : '—'],
        x.test ? ['Next test', [x.test.t, h('span', { class: 'ln-tags' }, [x.test.cost && x.test.cost !== '—' ? ui.tag(x.test.cost) : null, x.test.by && x.test.by !== '—' ? ui.tag('by ' + x.test.by) : null])]] : null].filter(Boolean)),
      ui.opts({ opts: STANCES, cl: x.sug, you: st, onPick: function (k) { setStance(A, x.id, k); } })]);
  }

  function render(A) {
    var d = A.data, D = derive(A), sel = item(A, A.S.hsel) || d.items[0];
    var go = function (id) { LN.select('hsel', id); };
    return [
      ui.head({
        mast: ui.mast([{ mark: true, l: 'Lanes' }, d.project ? { v: d.project } : null, d.goal || d.goalShort ? { end: true, l: 'Goal', v: d.goalShort || d.goal } : null]),
        title: d.name || d.title || 'Hypotheses',
        lead: ui.lead(lead(A, D), go),
        legend: ui.legend([['cl', 'Evidence'], ['you', 'Your belief'], ['both', 'They meet']])
      }),
      h('div', { class: 'ln-grid' }, [
        h('div', { class: 'ln-c-7 ln-plotwrap' }, plot(A)),
        h('div', { class: 'ln-c-5' }, detail(A, sel))]),
      ui.sec({ title: 'By risk', aside: 'how much it matters times what the evidence has not shown yet' }, h('div', { class: 'ln-rows ln-risk' }, D.byRisk.map(function (x) {
        var s = stance(A, x), r = risk(A, x);
        return h('div', { class: cx('ln-row', s ? 'dec' : 'pro', A.S.hsel === x.id && 'is-sel'), 'data-k': 'k' + x.id, onclick: function () { LN.select('hsel', x.id); } }, [
          h('span', { class: 'no', text: String(d.items.indexOf(x) + 1) }),
          h('span', { class: 'tt' }, [h('span', { class: 't', text: x.t }), h('span', { class: 'm' }, [h('span', { text: x.area }), ui.tag(s ? SL(s).t : 'Claude: ' + SL(x.sug).t.toLowerCase(), s ? null : 'cl')])]),
          h('span', { class: 'ln-riskm' }, ui.level(r, 'over', 12)),
          h('span', { class: 'end', text: String(r) })]);
      }))),
      ui.back({
        status: [ui.pair(), h('span', { text: D.done ? 'All placed: ' + D.st.bet + ' to bet on, ' + D.st.test + ' to test, ' + D.st.park + ' parked' : D.placed + ' of ' + D.n + ' placed' })],
        keys: [['J K', 'pick'], ['1–3', 'bet, test, park'], ['←↑→↓', 'move']],
        actions: [ui.sendBtn()]
      })];
  }

  function back(A) {
    var d = A.data, L = [(d.name || 'Hypotheses') + (d.project ? ' for ' + d.project : '') + (d.goal ? ' (goal: ' + d.goal + ')' : '') + '.', ''];
    STANCES.forEach(function (s) {
      var xs = d.items.filter(function (x) { return stance(A, x) === s.k; }); if (!xs.length) return;
      L.push(s.t + ':');
      xs.forEach(function (x) { var p = pos(A, x); L.push('- ' + x.id + ' ' + x.t + ' (confidence ' + p.conf + ', impact ' + p.impact + ', evidence ' + x.ev + ')' + (s.k === 'test' && x.test ? ' Test: ' + x.test.t + ', ' + x.test.cost + ', by ' + x.test.by + '.' : '')); });
      L.push('');
    });
    var open = d.items.filter(function (x) { return !stance(A, x); });
    if (open.length) { L.push('Not placed yet: ' + open.map(function (x) { return x.id; }).join(', ') + '.'); L.push(''); }
    L.push((d.back && d.back.ask) || 'Please update the hypotheses note.');
    return L.join('\n');
  }

  LN.kinds.map = {
    arrows: true,
    fresh: function (d) { return { hyp: {}, stance: {}, hsel: d.items[0] && d.items[0].id }; },
    render: render,
    back: back,
    step: function (A, dir) { LN.stepIn('hsel', A.data.items.map(function (x) { return x.id; }), dir); },
    keys: function (A, e) {
      var k = e.key, x = item(A, A.S.hsel); if (!x) return false;
      if (/^[1-3]$/.test(k)) { setStance(A, x.id, STANCES[+k - 1].k); return true; }
      if (k === 'Enter' || k === 'a') { setStance(A, x.id, x.sug); return true; }
      if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'ArrowDown') {
        var p = pos(A, x), st = e.shiftKey ? 10 : 4;
        LN.snap();
        setPos(A, x.id, p.conf + (k === 'ArrowRight' ? st : k === 'ArrowLeft' ? -st : 0), p.impact + (k === 'ArrowUp' ? st : k === 'ArrowDown' ? -st : 0));
        LN.save(); LN.render(true); return true;
      }
      return false;
    }
  };
})(window.LN);

/* =====================================================================
   LANES UI · kind "system": the reference sheet, drawn with the same
   tokens and builders as every page, so it is always current
   data: { kind: "system" }
   ===================================================================== */
(function (LN) {
  'use strict';
  var h = LN.h, sv = LN.sv, ui = LN.ui, cx = LN.cx, G = window;

  var COLOURS = [
    ['Paper & ink', [['--ln-paper', 'Paper'], ['--ln-surface', 'Surface'], ['--ln-sunk', 'Sunk'], ['--ln-line', 'Line'], ['--ln-line-2', 'Line 2'], ['--ln-mute', 'Mute'], ['--ln-ink-2', 'Ink 2'], ['--ln-ink', 'Ink']]],
    ['Two voices', [['--ln-claude', 'Claude'], ['--ln-you', 'You'], ['--ln-both', 'Agreed']]],
    ['Signals', [['--ln-ok', 'OK'], ['--ln-warn', 'Warn'], ['--ln-late', 'Late']]]];
  var SCALE = [
    ['Title', 'display · 700', '--ln-fs-title', 'Sort the inbox'],
    ['Stat', 'display · 600', '--ln-fs-stat', '38½'],
    ['Lead', 'text · 400 · 32 line', '--ln-fs-lead', 'You’ve decided nine of fourteen.'],
    ['Head', 'display · 600 · 28 line', '--ln-fs-head', 'Next week'],
    ['Body', 'text · 400–500 · 24 line', '--ln-fs-body', 'Pay the allotment fee'],
    ['Small', 'text · 400 · 20 line', '--ln-fs-small', 'Due today. The draft is ready.'],
    ['Label', 'text · 500 · 20 line', '--ln-fs-label', 'inbox/ · Mon 16 Nov']];
  var SPACE = [['--ln-1', 4], ['--ln-2', 8], ['--ln-3', 12], ['--ln-4', 16], ['--ln-5', 24], ['--ln-6', 32], ['--ln-7', 48], ['--ln-8', 64], ['--ln-9', 96]];
  var GRIDS = [
    ['Window', 'wider than 760 px', 12, '72 px columns · 24 px gutters · 48 px margins · 1128 px at most'],
    ['Lanes pane', '481 to 760 px', 6, 'fluid columns · 16 px gutters · 32 px margins'],
    ['Phone', '480 px and under', 4, 'fluid columns · 12 px gutters · 20 px margins']];
  var MOTION = [
    ['--ln-fast', '120 ms', 'hover and press'],
    ['--ln-move', '280 ms', 'things changing place'],
    ['--ln-slow', '520 ms', 'meters and bars filling'],
    ['--ln-land', 'small overshoot', 'ink landing on a choice'],
    ['--ln-arrive', '560 ms', 'a block rising in as the page opens'],
    ['--ln-beat', '70 ms', 'one block after the next as the page opens'],
    ['--ln-cascade', '45 ms', 'one row after the next when many land']];
  var MOMENTS = [
    ['Arrive', 'The page rises in a beat apart, top to bottom, and its readouts fill: meters light up, bars grow, the two dots of the mark meet.'],
    ['Land', 'Your ink stamps onto a slot or an option with a soft ring. Where you agree, it slides onto Claude’s rose and the ring prints violet.'],
    ['Cascade', 'When many land at once, like Take the rest, they land one row after the next.'],
    ['Roll', 'A number that changed rises in when it grew and drops in when it shrank. Values in the sentence get a quick ink sweep.'],
    ['Glide', 'Rows and points glide to their new place. A new selection draws its indigo edge in; the old one simply lets go.'],
    ['Sent', 'The hand-back button turns violet for a moment and says it worked.']];

  function spec(name, cls, rule, demo, wide) {
    return h('div', { class: cx('ln-spec', wide ? 'ln-c-12' : 'ln-c-6') }, [
      h('div', { class: 'ln-spec-h' }, [h('b', { text: name }), h('code', { text: cls })]),
      h('p', { class: 'ln-spec-r', text: rule }),
      h('div', { class: 'ln-spec-d' }, demo)]);
  }
  function group(no, title, aside, specs) { return ui.sec({ no: no, title: title, aside: aside }, h('div', { class: 'ln-grid ln-specs' }, specs)); }

  function swatches(theme) {
    return h('div', { class: 'ln-sw-panel', 'data-theme': theme }, [
      h('div', { class: 'ln-sw-h' }, [h('b', { text: theme === 'light' ? 'Light' : 'Dark' }), h('span', { text: theme === 'light' ? 'paper; inks multiply' : 'night; inks screen' })]),
      COLOURS.map(function (g) {
        return h('div', { class: 'ln-sw-g' }, [h('div', { class: 'ln-label', text: g[0] }), h('div', { class: 'ln-sw-row' }, g[1].map(function (c) {
          return h('div', { class: 'ln-sw' }, [h('i', { style: { background: 'var(' + c[0] + ')' } }), h('b', { text: c[1] }), h('code', { text: c[0].replace('--ln-', '') }), h('span', { class: 'hex', 'data-var': c[0] })]);
        }))]);
      }),
      h('div', { class: 'ln-sw-over' }, [h('i', { class: 'a' }), h('i', { class: 'b' }), h('span', { text: 'Rose and indigo overprint as violet: agreement.' })])]);
  }

  function anatomy() {
    var part = function (n, label, cls) { return h('div', { class: cx('ln-an-p', cls) }, [h('span', { class: 'n', text: String(n) }), h('span', { text: label })]); };
    return h('div', { class: 'ln-anat' }, [
      part(1, 'Masthead: where this page is', 'mast'),
      part(2, 'Title: the page’s name', 'title'),
      part(3, 'The living sentence', 'lead'),
      part(4, 'Legend: what the inks mean', 'leg'),
      h('div', { class: 'ln-an-r q' }, [part(5, 'Readout'), part(5, 'Readout'), part(5, 'Readout'), part(5, 'Readout')]),
      part(6, 'Work surface: rows, options, a field', 'work'),
      part(7, 'Hand-back bar: status, three keys, send', 'back')]);
  }

  function render(A) {
    var S = A.S;
    var demoRow = h('div', { class: 'ln-rows' }, [
      h('div', { class: cx('ln-row', S.demoRow ? 'dec' : 'pro', S.demoRow && S.demoRow !== 'today' && 'off', 'is-sel'), 'data-k': 'demo-row' }, [
        h('span', { class: 'tt' }, [h('span', { class: 't', text: 'Pay the allotment fee' }), h('span', { class: 'm' }, [h('span', { text: 'Garden' }), h('span', { class: 'due warn', text: 'Due today' })])]),
        ui.slots({ opts: [{ k: 'today', label: 'Today' }, { k: 'week', label: 'This week' }, { k: 'later', label: 'Later' }, { k: 'drop', label: 'Let go' }], cl: 'today', you: S.demoRow, onPick: function (k) { LN.snap(); S.demoRow = S.demoRow === k ? null : k; LN.commit(k === 'today' ? 'Agreed: the inks overprint' : 'Your own way: indigo alone', 'demo-row'); } }),
        h('span', { class: 'end', text: '10 min' }),
        h('span', { class: 'why' }, [h('b', { text: 'Claude: ' }), 'Due today. The draft is ready.'])])]);
    return [
      ui.head({
        mast: ui.mast([{ mark: true, l: 'Lanes' }, { v: 'Reference' }, { l: 'Version', v: LN.version }, { end: true, l: 'Change it once, every page follows', opt: true }]),
        title: 'Lanes UI',
        lead: ui.lead(['Quiet paper and two inks. Claude proposes in rose, you decide in indigo, and where you agree they print violet. Everything else is ', { n: 'ink on paper' }, ', with ', { n: 'three signal colours' }, ' for state.']),
        legend: ui.legend()
      }),

      ui.sec({ title: 'Principles', aside: 'what every page keeps' }, h('div', { class: 'ln-grid ln-prin' }, [
        ['One path for the eye', 'Where you are, one sentence, the few numbers that matter, then the work. Nothing competes with the next thing to do.'],
        ['Two voices', 'Rose is only ever Claude and indigo only ever you. Where they overlap it prints violet: you agree. Nothing else uses these colours.'],
        ['Grey until decided', 'Claude’s proposals sit in grey type with a rose mark. Your decision turns the row to ink and prints indigo.'],
        ['Space before lines', 'Space separates blocks. Lines only where a list needs them, colour only where it means something.'],
        ['One keyboard', 'J and K pick, numbers choose, Return agrees with Claude, ⇧A takes the rest, Z undoes. The same on every page.'],
        ['Hand it back', 'One primary button, always in the bar at the bottom, sends the result to the thread.']].map(function (p) {
          return h('div', { class: 'ln-c-4 ln-pr' }, [h('h3', { text: p[0] }), h('p', { text: p[1] })]);
        }))),

      ui.sec({ title: 'Colour', aside: 'light and dark follow Lanes' }, h('div', { class: 'ln-grid' }, [h('div', { class: 'ln-c-6' }, swatches('light')), h('div', { class: 'ln-c-6' }, swatches('dark'))])),

      ui.sec({ title: 'Type', aside: 'three roles; the display face ships with the system' }, h('div', { class: 'ln-grid' }, [
        h('div', { class: 'ln-c-4 ln-role' }, [h('div', { class: 'ln-label', text: 'Display · Unbounded' }), h('div', { class: 'ln-role-s d', text: 'Week 38½' }), h('p', { text: 'Titles, section heads and numerals. Wide, round and bold. It ships in ui/fonts/, so every Mac shows the same.' })]),
        h('div', { class: 'ln-c-4 ln-role' }, [h('div', { class: 'ln-label', text: 'Text · SF Pro' }), h('div', { class: 'ln-role-s t', text: 'Read Ada’s chapter draft' }), h('p', { text: 'Everything you read: items, sentences, labels, notes and reasons.' })]),
        h('div', { class: 'ln-c-4 ln-role' }, [h('div', { class: 'ln-label', text: 'Mono · SF Mono' }), h('div', { class: 'ln-role-s m' }, [ui.kbd('J'), ui.kbd('K'), ui.kbd('↵'), ui.kbd('⇧A')]), h('p', { text: 'Keycaps and code only.' })]),
        h('div', { class: 'ln-c-12 ln-scale' }, SCALE.map(function (s) {
          return h('div', { class: 'ln-sc' }, [h('b', { text: s[0] }), h('code', { text: s[2].replace('--ln-fs-', 'fs-') }), h('span', { class: 'meta', text: s[1] }), h('span', { class: cx('spec', 'k-' + s[0].toLowerCase()), text: s[3] })]);
        }))])),

      ui.sec({ title: 'Grid and space', aside: 'spans are written for 12 columns and fold by themselves' }, h('div', { class: 'ln-grid' }, [
        h('div', { class: 'ln-c-8 ln-grids' }, GRIDS.map(function (g) {
          var cols = []; for (var i = 0; i < g[2]; i++) cols.push(h('i'));
          return h('div', { class: 'ln-gr' }, [h('div', { class: 'ln-gr-h' }, [h('b', { text: g[0] }), h('span', { text: g[1] })]), h('div', { class: 'ln-gr-cols', style: { '--n': g[2] } }, cols), h('div', { class: 'ln-gr-s', text: g[2] + ' columns · ' + g[3] })]);
        }).concat([h('div', { class: 'ln-gr-note' }, [h('p', {}, [h('code', { text: 'ln-c-3' }), ' is a quarter in a window and half in the pane. ', h('code', { text: 'ln-c-8' }), ' is two thirds in a window and full width in the pane.']), ui.btn(S.grid ? 'Hide columns' : 'Show columns on this page', function () { S.grid = !S.grid; A.root.classList.toggle('ln-show-grid', S.grid); LN.save(); LN.render(false); }, 'ghost')])])),
        h('div', { class: 'ln-c-4 ln-space' }, [h('div', { class: 'ln-label', text: 'Space in 4 px steps. Blocks sit 64 px apart in a window, 48 in the pane, 32 on a phone.' }), SPACE.map(function (s) {
          return h('div', { class: 'ln-sp' }, [h('code', { text: s[0].replace('--ln-', 'ln-') }), h('i', { style: { width: s[1] + 'px' } }), h('span', { text: s[1] + ' px' })]);
        })])])),

      ui.sec({ title: 'Shape, line and motion', aside: 'soft corners, few lines, quick' }, h('div', { class: 'ln-grid' }, [
        h('div', { class: 'ln-c-4 ln-shapes' }, [
          h('div', { class: 'ln-shp' }, [h('i', { class: 'r' }), h('span', {}, [h('b', { text: '6 px corners' }), ' buttons, options, tags'])]),
          h('div', { class: 'ln-shp' }, [h('i', { class: 'r2' }), h('span', {}, [h('b', { text: '12 px corners' }), ' panels and the plot'])]),
          h('div', { class: 'ln-shp' }, [h('i', { class: 'hair' }), h('span', {}, [h('b', { text: '1 px hairline' }), ' between rows, above the hand-back bar'])]),
          h('div', { class: 'ln-shp' }, [h('i', { class: 'space' }), h('span', {}, [h('b', { text: 'Space' }), ' everywhere else'])])]),
        h('div', { class: 'ln-c-8 ln-motion' + (S.play ? ' play' : '') }, [MOTION.map(function (m, i) {
          var dots = []; for (var j = 0; j < 5; j++) dots.push(h('i', { style: { '--c': j, left: (j * 22) + '%' } }));
          return h('div', { class: 'ln-mo' }, [h('code', { text: m[0].replace('--ln-', '') }), h('span', { class: 'v', text: m[1] }), h('span', { class: cx('track', i > 4 && 'steps', i > 4 && 's' + i) }, i > 4 ? dots : h('i', { class: 'm' + i })), h('span', { class: 'u', text: m[2] })]);
        }), ui.btn('Play', function () { S.play = false; LN.render(false); setTimeout(function () { S.play = true; LN.render(false); }, 30); }, 'ghost')])])),

      ui.sec({ title: 'Motion', aside: 'six small moments, each keyed to what just changed' }, h('div', { class: 'ln-grid ln-moments' }, MOMENTS.map(function (m) {
        return h('div', { class: 'ln-c-4 ln-pr' }, [h('h3', { text: m[0] }), h('p', { text: m[1] })]);
      }).concat([h('div', { class: 'ln-c-12 ln-mo-note' }, [h('p', { text: 'Nothing loops and nothing waits for you. With Reduce motion turned on in macOS, all of it is off.' }), ui.btn('Replay the arrival', function () { LN.replay(); G.scrollTo(0, 0); }, 'ghost')])]))),

      ui.sec({ title: 'Anatomy of a page', aside: 'the same seven parts, in reading order' }, anatomy()),

      group(null, 'Frame', 'the parts every page has', [
        spec('Masthead', 'ln-mast', 'Where this page is: the two-ink Lanes mark, the source or project, the date, and one fact on the right. Small, quiet, no rules.', ui.mast([{ mark: true, l: 'Lanes' }, { v: 'inbox/' }, { v: 'Mon 16 Nov' }, { end: true, l: 'Free', v: '2 h' }]), true),
        spec('Colour switch', 'ln-theme', 'Auto follows your Mac. Light and Dark force one colour scheme. Every masthead carries the switch at its right end.', ui.theme()),
        spec('Title', 'ln-title', 'The page’s name in the display face, sentence case, in ink. The only big type on the page.', ui.title('Week review')),
        spec('Legend', 'ln-legend', 'Says what the inks mean on this page. Small, under the sentence.', ui.legend()),
        spec('Living sentence', 'ln-lead', 'Sums up the page in one sentence. Values in ink; only trouble turns red. Underlined values take you to the item.', ui.lead(['You’ve decided ', { n: 'nine of fourteen' }, '. Today holds ', { n: 'six', go: 'x' }, ', ', { n: '25 min over', v: 'bad' }, '.'], function () { }), true),
        spec('Section', 'ln-sec', 'A head in the display face and a short aside that says how to read it. Space above, no rule.', ui.sec({ title: 'The days', aside: 'dark is deep work, light is meetings' }, h('div'))),
        spec('Panel', 'ln-panel', 'A raised surface for the one thing in focus, like the selected belief. One per page at most.', ui.panel({ head: [[h('b', { text: 'Local-first' }), ' · Distribution'], ui.tag('Untested')] }, h('p', { class: 'ln-stmt', text: 'Local-first is a reason to switch.' }))),
        spec('Hand-back bar', 'ln-back', 'Always last and sticky: status on the left, up to three key hints in a wide window, one primary button.', h('div', { class: 'ln-spec-back' }, ui.back({ status: [ui.pair(), h('span', { text: '9 of 14 decided, 2 differ from Claude' })], keys: [['J K', 'pick'], ['↵', 'agree'], ['Z', 'undo']], actions: [ui.btn('Take the rest', null, 'ghost'), ui.btn('Send to thread')] })), true),
        spec('Toast', 'ln-toast', 'What just happened, with Undo. Every change gets one.', h('div', { class: 'ln-toast on ln-static' }, [h('span', { text: 'Moved “Book the train to the seed fair” to Today' }), h('button', { type: 'button', text: 'Undo' })]))]),

      group(null, 'Marks', 'small, and always meaningful', [
        spec('Voice dots', 'ln-dot cl · you · ln-pair', 'Rose is Claude, indigo is you, the pair is agreement. Inks multiply on paper and screen at night.', h('div', { class: 'ln-row-flex' }, [ui.dot('cl'), h('span', { text: 'Claude' }), ui.dot('you'), h('span', { text: 'You' }), ui.pair(), h('span', { text: 'Agreed' })])),
        spec('LEDs', 'ln-led ok · warn · late', 'State, never a voice.', h('div', { class: 'ln-row-flex' }, [ui.led('ok'), h('span', { text: 'Kept' }), ui.led('warn'), h('span', { text: 'Partly' }), ui.led('late'), h('span', { text: 'Slipped' })])),
        spec('Tags', 'ln-tag', 'A short fact about an item: status, cost, a suggestion. Sentence case on a soft fill.', h('div', { class: 'ln-row-flex' }, [ui.tag('2 h'), ui.tag('Late', 'late'), ui.tag('Partly', 'warn'), ui.tag('Supported', 'ok'), ui.tag('Claude: test it', 'cl')])),
        spec('Keycaps', 'ln-kbd', 'Show the key next to what it does.', h('div', { class: 'ln-row-flex' }, [ui.kbd('J'), ui.kbd('K'), ui.kbd('1'), ui.kbd('↵'), ui.kbd('⇧A'), ui.kbd('Z')]))]),

      group(null, 'Controls', 'where you decide', [
        spec('Slots in a row', 'ln-row + ln-slots', 'Each place an item can go. Claude’s place shows a rose dot; your choice prints indigo over it, violet where you agree. Try it.', demoRow, true),
        spec('Options', 'ln-opts', 'Choices in words. Claude’s pick is marked, yours is outlined in indigo. Numbers choose.', h('div', { 'data-k': 'demo-opt' }, ui.opts({ opts: [{ k: 'a', t: 'Cap at 10 h, evenings off' }, { k: 'b', t: 'Keep the pace, 14 h' }, { k: 'c', t: 'Pause for a week' }], cl: 'a', you: S.demoOpt, onPick: function (k) { LN.snap(); S.demoOpt = k; LN.commit(k === 'a' ? 'Agreed with Claude' : 'Your own call', 'demo-opt'); } }))),
        spec('Picks', 'ln-picks', 'Short choices side by side, each a visible button. Claude’s suggestion has a dashed rose edge, your choice an indigo edge and fill, violet where you agree. Use it when every row of a list needs the same few choices.', h('div', { 'data-k': 'demo-pick' }, ui.picks({ opts: [{ k: 'ask', t: 'Ask now' }, { k: 'later', t: 'Later' }, { k: 'drop', t: 'Drop' }], cl: 'later', you: S.demoPick, label: 'Example choice', onPick: function (k) { LN.snap(); S.demoPick = k; LN.commit(k === 'later' ? 'Agreed with Claude' : 'Your own call', 'demo-pick'); } }))),
        spec('Buttons', 'ln-btn · ghost · quiet', 'One primary per page, for handing back. Ghost for the second action, quiet for the rest.', h('div', { class: 'ln-row-flex' }, [ui.btn('Send to thread'), ui.btn('Take the rest', null, 'ghost'), ui.btn('Skip', null, 'quiet')])),
        spec('Line', 'ln-line', 'One line in your own words.', ui.line({ value: S.demoLine || '', ph: 'Finish what’s half-done.', oninput: function (e) { S.demoLine = e.target.value; } })),
        spec('Text', 'ln-text', 'Several lines in your own words. The field grows as you write.', ui.text({ value: S.demoText || '', ph: 'What made the week work, in two or three sentences.', oninput: function (e) { S.demoText = e.target.value; } })),
        spec('Link', 'a', 'A link to a source note. Ink with a quiet underline, never a voice colour.', h('p', {}, [h('span', { text: 'Source: ' }), h('a', { href: '#', text: 'income plan, 14 Nov' })])),
        spec('Range', 'ln-range', 'For a number you set by feel.', h('input', { type: 'range', class: 'ln-range', min: 0, max: 100, value: 64, 'aria-label': 'Example range' }))]),

      group(null, 'Readouts', 'numbers you can read at a glance', [
        spec('Stat and load', 'ln-stat + ln-load', 'A numeral, its label, one line of context. The load track sits under the one number that has a limit.', h('div', { class: 'ln-grid' }, [h('div', { class: 'ln-c-6 ln-bucket' }, [ui.stat({ n: '6', l: 'Today', s: '2 h 10 of 2 h free, 10 min over' }), ui.load({ on: 70, cl: 130, limit: 120 })]), h('div', { class: 'ln-c-6' }, ui.stat({ n: ['3', h('span', { class: 'dim', text: '/5' })], l: 'Promises kept', s: '2 open' }))])),
        spec('Meter and gauge', 'ln-meter + ln-gauge', 'Fine cells that fill: indigo is yours, rose is Claude’s, red is risk.', h('div', { class: 'ln-gauges' }, [
          ui.gauge('You', ui.level(58, 'on'), 58), ui.gauge('Evidence', ui.level(24, 'cl'), 24), ui.gauge('Risk', ui.level(61, 'over'), 61)])),
        spec('Bar', 'ln-bar', 'Planned as an outline, what happened filled, any overrun in amber.', h('div', { class: 'ln-gauges' }, [ui.gauge('Book', ui.bar({ plan: 10, act: 14.5, max: 15 }), '14½'), ui.gauge('Reading', ui.bar({ plan: 6, act: 2.5, max: 15 }), '2½')])),
        spec('Facts', 'ln-facts · you', 'Full sentences on a quiet card, each with an optional source tag. Use it for evidence, for costs and for what speaks against a point. Rose points are Claude’s facts. Add the class you when the sentences are your own words, and the points turn indigo. Inside a panel the card drops its frame. The list stays in one column at every width.', h('div', { class: 'ln-facts-pair' }, [ui.facts({ label: 'What the material shows', items: [{ t: 'Three of the five plot holders asked for a firm answer on the watering rota.', s: 'Allotment meeting, October 2026' }, 'Two plot holders had already solved it before the meeting.'] }), ui.facts({ label: 'Your answers', cls: 'you', items: ['Keep the rota, but say it in one sentence.'] })])),
        spec('Plot', 'ln-plot', 'A 2 × 2 field. Indigo is where you put a belief, rose is what the evidence says, the dotted line is the gap. Points sit in an inner .field, so corner labels stay clear.', (function () {
          var box = h('div', { class: 'ln-plot ln-plot-mini' }, [h('i', { class: 'ax x' }), h('i', { class: 'ax y' }), h('span', { class: 'q tr', text: 'Bet on it' }), h('span', { class: 'q tl', text: 'Test first' })]);
          var links = sv('svg', { class: 'links', viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, [sv('line', { x1: 24, y1: 20, x2: 58, y2: 20, 'vector-effect': 'non-scaling-stroke' }), sv('line', { x1: 72, y1: 60, x2: 84, y2: 60, 'vector-effect': 'non-scaling-stroke' })]);
          var field = h('div', { class: 'field' }); box.appendChild(field);
          field.appendChild(links);
          field.appendChild(h('span', { class: 'ln-ev', style: { left: '24%', top: '20%' } }));
          field.appendChild(h('span', { class: 'ln-ev', style: { left: '72%', top: '60%' } }));
          field.appendChild(h('span', { class: 'ln-pt test is-sel', style: { left: '58%', top: '20%' } }, [h('i', { text: '2' }), h('span', { text: 'Local-first' })]));
          field.appendChild(h('span', { class: 'ln-pt bet flip', style: { left: '84%', top: '60%' } }, [h('i', { text: '4' }), h('span', { text: 'Signed download' })]));
          return box;
        })())]),

      ui.sec({ title: 'Page kinds', aside: 'ready-made pages: give them data, they do the rest' }, h('div', { class: 'ln-grid' }, [
        ['Sort', 'sort', 'File a list into buckets: an inbox, a backlog, a reading list.', 'items: id, t, p, est, due, sug, why · free · buckets'],
        ['Review', 'review', 'Look back at a week or a project, then decide what changes.', 'promises · hours · days · noticed · decisions · linePh'],
        ['Map', 'map', 'Place beliefs by how sure you are and how much they matter.', 'items: id, k, t, area, conf, ev, impact, sug, pro, con, test']].map(function (k) {
          return h('div', { class: 'ln-c-4 ln-kind' }, [h('div', { class: 'ln-label', text: '"kind": "' + k[1] + '"' }), h('h3', { text: k[0] }), h('p', { text: k[2] }), h('code', { text: k[3] })]);
        }))),

      ui.sec({ title: 'How a change reaches every page', aside: 'one place to edit' }, h('div', { class: 'ln-flow' }, [
        ['Tokens', 'lanes-ui.css, top', 'colour, type, space, grid, motion'],
        ['Elements', 'lanes-ui.css', 'masthead, rows, slots, meters …'],
        ['Kinds', 'lanes-ui.js', 'sort, review, map'],
        ['Pages', 'your vault', 'link the two files, hold only data']].map(function (f, i) {
          return [i ? h('span', { class: 'arr', text: '→' }) : null, h('div', { class: 'ln-fl' }, [h('b', { text: f[0] }), h('code', { text: f[1] }), h('span', { text: f[2] })])];
        }))),

      ui.back({
        status: [ui.pair(), h('span', { text: 'Lanes UI ' + LN.version + ' reference' })],
        actions: [ui.btn('Copy a page skeleton', function () { LN.copyText(SKELETON); })]
      })];
  }

  var SKELETON = ['<!doctype html>', '<html lang="en">', '<head>', '<meta charset="utf-8">', '<title>Sort the inbox · Mon 16 Nov</title>', '<link rel="stylesheet" href="/ui/lanes-ui.css">', '</head>', '<body>', '<main id="ln"></main>',
    '<script type="application/json" id="ln-data">', '{ "kind": "sort", "title": "Sort", "name": "Sort the inbox", "date": "Mon 16 Nov", "free": 120,', '  "items": [ { "id": "t1", "t": "Pay the allotment fee", "p": "Garden", "est": 10, "due": "today", "sug": "today", "why": "Due today." } ],', '  "back": { "label": "Inbox sort", "ask": "Please move the notes to match." } }', '</script>', '<script src="/ui/lanes-ui.js"></script>', '</body>', '</html>'].join('\n');

  LN.kinds.system = {
    fresh: function () { return { demoRow: null, demoOpt: null, demoPick: null, demoLine: '', grid: false, play: true }; },
    render: render,
    after: function (A) {
      A.root.classList.toggle('ln-show-grid', !!A.S.grid);
      LN.h && Array.prototype.forEach.call(A.wrap.querySelectorAll('.hex[data-var]'), function (el) {
        var v = getComputedStyle(el).getPropertyValue(el.getAttribute('data-var')).trim();
        el.textContent = v.replace(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/, function (m, r, g, b, a) { return 'rgba ' + r + ' ' + g + ' ' + b + ' / ' + a; });
      });
    }
  };
})(window.LN);

/* =====================================================================
   LANES UI · boot: a page with <script type="application/json" id="ln-data">
   is drawn into <main id="ln"> as soon as it loads
   ===================================================================== */
(function (LN) {
  'use strict';
  function boot() {
    var el = document.getElementById('ln-data');
    if (!el) return;
    document.body.classList.add('ln-body');
    var root = document.getElementById('ln');
    if (!root) { root = document.createElement('main'); root.id = 'ln'; document.body.appendChild(root); }
    var data;
    try { data = JSON.parse(el.textContent); } catch (e) {
      root.classList.add('ln-page');
      LN.fill(root, LN.h('div', { class: 'ln-wrap' }, LN.ui.lead(['This page’s data could not be read: ', { n: String(e.message), v: 'bad' }, '. Check the JSON in #ln-data.'])));
      return;
    }
    if (!document.title && data.name) document.title = data.name;
    LN.mount(root, data);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.LN);
