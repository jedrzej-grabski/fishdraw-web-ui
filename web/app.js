(function () {
  'use strict';

  const { GROUPS, BY_KEY, normalize, fixSpans } = window.FishParams;

  const STALL_MS = 20000;     // give up on a render after this long
  const SLOW_MS = 1500;       // say so when a render takes this long
  const SPECIMEN_COUNT = 6;

  const $ = (id) => document.getElementById(id);
  const els = {
    seed: $('seed'), random: $('random'), sheet: $('sheet'), status: $('status'),
    showName: $('show-name'), label: $('label'), labelReset: $('label-reset'), labelNote: $('label-note'),
    watch: $('watch'), pace: $('pace'), copyLink: $('copy-link'),
    shuffle: $('shuffle'), specimens: $('specimens'), exploreNote: $('explore-note'),
    resetAll: $('reset-all'), controls: $('controls'),
  };

  const state = {
    seed: '',
    base: null,       // values the seed picked
    params: null,     // values last drawn: base + overrides, fin spans fixed
    overrides: {},    // values the person set
    kept: new Set(),  // overrides that carry over to other seeds
    showName: true,
    label: '',        // name to print instead of the seed, as typed; empty prints the seed
    svg: '',          // last drawn sheet, as draw_svg() made it
  };

  // ---------- helpers ----------

  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c != null) node.append(c);
    return node;
  }

  function icon(paths) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }
  const PIN = ['M9 3.5h6l-.8 5.5 3.3 3.2V14h-11v-1.8L9.8 9z', 'M12 14v6.5'];
  const UNDO = ['M4.5 12a7.5 7.5 0 1 0 2.4-5.5', 'M4.5 4.5v4h4'];

  const decimals = (step) => (String(step).split('.')[1] || '').length;
  const formatValue = (def, v) => Number(v).toFixed(decimals(def.step));
  const formatCount = (n) => n.toLocaleString('en-US');
  const slug = (s) => (s.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'fish').toLowerCase();
  const isTweaked = () => Object.keys(state.overrides).length > 0;

  // The drawing's font has only A-Z, a-z, full stops and spaces. Fold accents so
  // "Jędrzej" prints as "Jedrzej" rather than losing the letter.
  const FOLD = { 'ł': 'l', 'Ł': 'L', 'ø': 'o', 'Ø': 'O', 'đ': 'd', 'Đ': 'D', 'ß': 'ss', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE' };
  const printable = (s) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁøØđĐßæÆœŒ]/g, (c) => FOLD[c]);

  // draw_svg() writes a fixed 520x320 size; swap it for a viewBox so the sheet scales.
  const scalable = (svg) => svg.replace('width="520" height="320"', 'viewBox="0 0 520 320" aria-hidden="true"');

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- the drawing worker ----------

  let renderer;
  let reqId = 0;
  let inflight = null; // the render being drawn now
  let queued = null;   // the next render to draw, built from state when sent
  const pending = new Map(); // other requests to the drawing worker, by id

  function startRenderer() {
    try {
      renderer = new Worker('web/worker.js');
    } catch (err) {
      // browsers refuse workers on file:// pages
      showError('The drawing code could not start. Serve this folder over http (see README) and reload.');
      throw err;
    }
    renderer.onmessage = (e) => onRendererMessage(e.data);
    renderer.onerror = (e) => {
      e.preventDefault();
      showError('The drawing code failed to load. Serve this folder over http (see README) and reload.');
    };
  }

  function call(msg) {
    const id = ++reqId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      renderer.postMessage(Object.assign({ id }, msg));
    });
  }

  function currentRequest() {
    return { seed: state.seed, overrides: Object.assign({}, state.overrides), showName: state.showName, label: printable(state.label) };
  }

  // Ask for a redraw. While one is in flight, later requests collapse into one,
  // so dragging a slider always draws the latest position and never builds a backlog.
  function requestRender(opts = {}) {
    const prev = queued || {};
    queued = {
      randomName: !!(prev.randomName || opts.randomName),
      kind: prev.kind === 'jump' || opts.kind === 'jump' ? 'jump' : opts.kind || prev.kind,
    };
    els.sheet.classList.add('is-busy');
    if (!inflight) flush();
  }

  function flush() {
    const opts = queued;
    queued = null;
    const id = ++reqId;
    inflight = {
      id,
      opts,
      slow: setTimeout(() => setStatus('Still drawing. Large bodies with small scales take a few seconds.'), SLOW_MS),
      stall: setTimeout(onStall, STALL_MS),
    };
    renderer.postMessage(Object.assign({ type: 'render', id, randomName: opts.randomName }, currentRequest()));
  }

  function finishInflight() {
    clearTimeout(inflight.slow);
    clearTimeout(inflight.stall);
    const done = inflight;
    inflight = null;
    return done;
  }

  function afterRender() {
    if (queued) flush();
    else els.sheet.classList.remove('is-busy');
  }

  function onRendererMessage(msg) {
    if (msg.type !== 'render') {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.ok) p.resolve(msg);
      else p.reject(new Error(msg.error));
      return;
    }
    if (!inflight || msg.id !== inflight.id) return;
    const { opts, superseded } = finishInflight();
    if (!msg.ok) {
      showError(`This combination can't be drawn (${msg.error}). Undo your last change or reset that feature.`);
    } else if (!superseded) {
      applyRender(msg, opts);
    }
    afterRender();
  }

  function onStall() {
    renderer.terminate();
    for (const p of pending.values()) p.reject(new Error('The drawing was stopped.'));
    pending.clear();
    finishInflight();
    startRenderer();
    showError('Drawing took more than 20 seconds, so it was stopped. Try larger scales or a smaller body.');
    afterRender();
  }

  function applyRender(r, opts) {
    if (opts.randomName) {
      state.seed = r.seed;
      els.seed.value = r.seed;
      syncLabel();
    }
    state.base = r.base;
    state.params = r.params;
    state.svg = r.svg;
    stopWatching(false);
    els.watch.textContent = 'Watch it draw';
    els.sheet.innerHTML = scalable(r.svg);
    els.sheet.classList.remove('is-error');
    els.sheet.setAttribute('aria-label', `Drawing of ${state.seed || 'an unnamed fish'}`);
    setStatus(`${formatCount(r.strokes)} strokes, ${formatCount(r.points)} points. Drew in ${formatCount(r.ms)} ms.`);
    document.title = state.seed ? `${state.seed} – fishdraw` : 'fishdraw';
    syncControls();
    writeHash(opts.kind);
    if (!explorer) shuffle(); // first fish is on screen; now fill the explore strip
  }

  function setStatus(text, isError) {
    els.status.textContent = text;
    els.status.classList.toggle('is-error', !!isError);
  }

  function showError(text) {
    setStatus(text, true);
    els.sheet.classList.add('is-error');
  }

  // ---------- state changes ----------

  function dropUnkept() {
    for (const k of Object.keys(state.overrides)) if (!state.kept.has(k)) delete state.overrides[k];
  }

  function setSeed(seed, kind) {
    state.seed = seed;
    if (inflight && inflight.opts.randomName) inflight.superseded = true;
    dropUnkept();
    syncControls();
    syncLabel();
    requestRender({ kind });
  }

  function setLabel(text) {
    const before = printable(state.label);
    state.label = text;
    if (els.label.value !== text) els.label.value = text;
    syncLabel();
    if (printable(text) !== before) requestRender({ kind: 'label' });
  }

  function syncLabel() {
    els.label.placeholder = state.seed + '.';
    els.label.disabled = !state.showName;
    els.labelReset.hidden = !state.label;
    els.labelNote.hidden = !state.showName || !/[^A-Za-z. ]/.test(printable(state.label));
  }

  function randomSeed() {
    dropUnkept();
    requestRender({ randomName: true, kind: 'jump' });
  }

  function setParam(key, value) {
    if (!state.base) return;
    const current = Object.assign({}, state.params, state.overrides);
    const next = fixSpans(Object.assign({}, current, { [key]: value }), key);
    for (const k of Object.keys(next)) {
      if (k !== key && next[k] === current[k]) continue;
      if (next[k] === state.base[k]) {
        delete state.overrides[k];
        state.kept.delete(k);
      } else {
        state.overrides[k] = next[k];
      }
    }
    syncControls();
    requestRender({ kind: 'param' });
  }

  function resetParam(key) {
    state.kept.delete(key);
    setParam(key, state.base[key]);
  }

  function resetAll() {
    state.overrides = {};
    state.kept.clear();
    syncControls();
    requestRender({ kind: 'param' });
  }

  function toggleKeep(key) {
    if (state.kept.has(key)) state.kept.delete(key);
    else if (key in state.overrides) state.kept.add(key);
    syncControls();
  }

  // ---------- controls ----------

  const controls = {};

  function buildControls() {
    const compact = window.matchMedia('(max-width: 960px)').matches;
    GROUPS.forEach((group, i) => {
      const count = h('span', { class: 'group-count' });
      const body = h('div', { class: 'group-body' });
      for (const def of group.params) body.append(buildParam(Object.assign({ group: group.title }, def)));
      const details = h('details', { class: 'group', open: !compact || i < 2 },
        h('summary', {}, h('span', { class: 'group-title' }, group.title), count),
        body);
      controls['group:' + group.title] = { count };
      els.controls.append(details);
    });
  }

  function buildParam(def) {
    const id = 'p-' + def.key;
    const keep = h('button', {
      class: 'icon-button keep', type: 'button', 'aria-pressed': 'false',
      'aria-label': `Keep ${def.label.toLowerCase()} for other seeds`, title: 'Keep this value for other seeds',
      onclick: () => toggleKeep(def.key),
    }, icon(PIN));
    const reset = h('button', {
      class: 'icon-button reset', type: 'button',
      'aria-label': `Reset ${def.label.toLowerCase()} to this seed's value`, title: "Back to this seed's value",
      onclick: () => resetParam(def.key),
    }, icon(UNDO));
    const note = h('p', { class: 'param-note', hidden: true });
    const c = { def, keep, reset, note };

    let head, control = null;
    if (def.kind === 'range') {
      c.value = h('output', { class: 'param-value', for: id });
      c.input = h('input', {
        id, type: 'range', min: def.min, max: def.max, step: def.step,
        oninput: (e) => setParam(def.key, normalize(def, e.target.value)),
      });
      head = h('div', { class: 'param-head' }, h('label', { class: 'param-label', for: id }, def.label), keep, reset, c.value);
      control = c.input;
    } else if (def.kind === 'toggle') {
      c.input = h('button', {
        id, class: 'switch', type: 'button', role: 'switch', 'aria-checked': 'false',
        onclick: () => setParam(def.key, c.input.getAttribute('aria-checked') === 'true' ? 0 : 1),
      });
      head = h('div', { class: 'param-head' }, h('label', { class: 'param-label', for: id }, def.label), keep, reset, c.input);
    } else {
      const labelId = id + '-label';
      c.options = def.options.map(([value, text]) => h('button', {
        class: 'choice', type: 'button', role: 'radio', 'aria-checked': 'false', 'data-value': value,
        onclick: () => setParam(def.key, value),
      }, text));
      control = h('div', { class: 'choices', role: 'radiogroup', 'aria-labelledby': labelId,
        onkeydown: (e) => moveChoice(e, def, c) }, ...c.options);
      head = h('div', { class: 'param-head' }, h('span', { class: 'param-label', id: labelId }, def.label), keep, reset);
    }
    c.root = h('div', { class: 'param', 'data-key': def.key }, head, control, note);
    controls[def.key] = c;
    return c.root;
  }

  // Arrow keys move between options in a radio group, as in a native one.
  function moveChoice(e, def, c) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || !state.params) return;
    e.preventDefault();
    const values = def.options.map((o) => o[0]);
    const current = values.indexOf(displayed()[def.key]);
    const next = (current + step + values.length) % values.length;
    setParam(def.key, values[next]);
    c.options[next].focus();
  }

  function displayed() {
    return Object.assign({}, state.params, state.overrides);
  }

  function syncControls() {
    if (!state.params) return;
    const values = displayed();
    const changedPerGroup = {};
    for (const group of GROUPS) changedPerGroup[group.title] = 0;

    for (const group of GROUPS) {
      for (const { key } of group.params) {
        const c = controls[key];
        const { def } = c;
        const v = values[key];
        const modified = key in state.overrides;
        const kept = state.kept.has(key);
        if (modified) changedPerGroup[group.title]++;

        c.root.classList.toggle('is-modified', modified);
        c.keep.setAttribute('aria-pressed', String(kept));
        c.keep.title = kept ? 'Kept for other seeds. Click to stop keeping it.' : 'Keep this value for other seeds';

        if (def.kind === 'range') {
          if (document.activeElement !== c.input || Number(c.input.value) !== normalize(def, v)) c.input.value = v;
          c.input.style.setProperty('--fill', ((v - def.min) / (def.max - def.min)) * 100 + '%');
          c.value.textContent = formatValue(def, v);
          c.input.setAttribute('aria-valuetext', formatValue(def, v));
        } else if (def.kind === 'toggle') {
          c.input.setAttribute('aria-checked', String(!!v));
        } else {
          c.options.forEach((o) => {
            const on = Number(o.dataset.value) === v;
            o.setAttribute('aria-checked', String(on));
            o.tabIndex = on ? 0 : -1;
          });
        }

        const active = !def.activeWhen || def.activeWhen(values);
        c.root.classList.toggle('is-inactive', !active);
        c.note.hidden = active;
        c.note.textContent = active ? '' : def.inactiveNote;
      }
    }

    for (const group of GROUPS) {
      const n = changedPerGroup[group.title];
      controls['group:' + group.title].count.textContent = n ? `${n} changed` : '';
    }
    els.resetAll.disabled = !isTweaked();
    els.exploreNote.hidden = state.kept.size === 0;
  }

  // ---------- link and history ----------

  let lastKind = null;

  function writeHash(kind) {
    const prev = lastKind;
    lastKind = kind;
    if (kind === 'restore') return;
    const q = new URLSearchParams();
    q.set('seed', state.seed);
    if (!state.showName) q.set('name', '0');
    if (state.label.trim()) q.set('label', state.label);
    for (const [k, v] of Object.entries(state.overrides)) q.set(k, v);
    const url = '#' + q.toString();
    if (url === location.hash) return;
    // A new entry per burst of typing or dragging, so Back steps through fish, not keystrokes.
    const push = prev !== null && (kind === 'jump' || kind !== prev);
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  }

  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.has('seed')) return false;
    state.seed = q.get('seed');
    state.showName = q.get('name') !== '0';
    state.label = q.get('label') || '';
    state.overrides = {};
    for (const [k, v] of q) {
      const def = BY_KEY[k];
      if (!def) continue;
      const value = normalize(def, v);
      if (value !== undefined) state.overrides[k] = value;
    }
    for (const k of [...state.kept]) if (!(k in state.overrides)) state.kept.delete(k);
    els.seed.value = state.seed;
    els.showName.checked = state.showName;
    els.label.value = state.label;
    syncLabel();
    return true;
  }

  // ---------- watch it draw ----------

  let watching = null;

  async function watch() {
    if (watching) { stopWatching(true); return; }
    const token = (watching = { animations: [] });
    els.watch.setAttribute('aria-pressed', 'true');
    els.watch.textContent = 'Stop';
    let paths;
    try {
      ({ paths } = await call(Object.assign({ type: 'strokes' }, currentRequest())));
    } catch (err) {
      if (watching === token) stopWatching(true);
      return;
    }
    if (watching !== token) return;

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 520 320');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<rect x="0" y="0" width="520" height="320" fill="floralwhite"/>' +
      '<rect x="10" y="10" width="500" height="300" stroke="black" stroke-width="1" fill="none"/>';
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('fill', 'none');
    g.setAttribute('stroke', 'black');
    g.setAttribute('stroke-linecap', 'round');
    g.setAttribute('stroke-linejoin', 'round');
    const nodes = paths.map((d) => {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      p.style.visibility = 'hidden';
      g.append(p);
      return p;
    });
    svg.append(g);
    els.sheet.replaceChildren(svg);

    const lengths = nodes.map((p) => p.getTotalLength() || 0.01);
    const total = lengths.reduce((a, b) => a + b, 0);
    const duration = Number(els.pace.value) * 1000;
    let at = 0;
    nodes.forEach((p, i) => {
      const len = lengths[i];
      p.style.strokeDasharray = `${len} ${len}`;
      p.style.strokeDashoffset = len;
      // stays hidden until its turn: round caps would otherwise dot every undrawn stroke
      const anim = p.animate([
        { strokeDashoffset: len, visibility: 'visible' },
        { strokeDashoffset: 0, visibility: 'visible' },
      ], {
        duration: (len / total) * duration,
        delay: (at / total) * duration,
        easing: 'linear',
        fill: 'forwards',
      });
      at += len;
      token.animations.push(anim);
    });
    const last = token.animations[token.animations.length - 1];
    if (last) last.finished.then(() => { if (watching === token) stopWatching(false, true); }, () => {});
  }

  // restore: put the static drawing back. finished: leave the animated drawing in place.
  function stopWatching(restore, finished) {
    if (!watching) return;
    if (!finished) for (const a of watching.animations) a.cancel();
    watching = null;
    els.watch.setAttribute('aria-pressed', 'false');
    els.watch.textContent = finished ? 'Draw again' : 'Watch it draw';
    if (restore && state.svg) els.sheet.innerHTML = scalable(state.svg);
  }

  // ---------- downloads ----------

  async function exportAs(format, button) {
    const name = slug(state.seed) + (isTweaked() ? '-tweaked' : '');
    button.disabled = true;
    try {
      if (format === 'png') {
        download(await toPng(state.svg, 4), name + '.png');
      } else {
        const msg = Object.assign({ type: 'export', format, duration: Number(els.pace.value) }, currentRequest());
        const r = await call(msg);
        const ext = { svg: '.svg', smil: '-animated.svg', json: '.json', csv: '.csv', ps: '.ps' }[format];
        download(new Blob([r.data], { type: r.mime }), name + ext);
      }
    } catch (err) {
      showError(`Couldn't make the file: ${err.message}`);
    } finally {
      button.disabled = false;
    }
  }

  function toPng(svg, scale) {
    return new Promise((resolve, reject) => {
      const w = 520 * scale, hgt = 320 * scale;
      const sized = svg.replace('width="520" height="320"', `width="${w}" height="${hgt}" viewBox="0 0 520 320"`);
      const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
      const img = new Image();
      img.onload = () => {
        const canvas = h('canvas', { width: w, height: hgt });
        canvas.getContext('2d').drawImage(img, 0, 0, w, hgt);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the browser could not encode a PNG'))), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('the drawing could not be rasterized')); };
      img.src = url;
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      els.copyLink.textContent = 'Link copied';
    } catch {
      els.copyLink.textContent = "Couldn't copy";
    }
    setTimeout(() => { els.copyLink.textContent = 'Copy link'; }, 1800);
  }

  // ---------- more specimens ----------

  let explorer = null;
  let specimenUrls = [];

  function shuffle() {
    if (explorer) explorer.terminate();
    specimenUrls.forEach(URL.revokeObjectURL);
    specimenUrls = [];
    const cards = [];
    els.specimens.replaceChildren();
    for (let i = 0; i < SPECIMEN_COUNT; i++) {
      const paper = h('span', { class: 'specimen-paper' });
      const name = h('span', { class: 'specimen-name' }, '\u00a0');
      const card = h('button', { class: 'specimen is-loading', type: 'button', disabled: true, 'aria-label': 'Loading a specimen' }, paper, name);
      cards.push({ card, paper, name });
      els.specimens.append(card);
    }

    const kept = {};
    for (const k of state.kept) kept[k] = state.overrides[k];
    let filled = 0;
    try {
      explorer = new Worker('web/worker.js');
    } catch {
      return;
    }
    explorer.onmessage = (e) => {
      const m = e.data;
      if (m.type !== 'specimen' || filled >= cards.length) return;
      const { card, paper, name } = cards[filled++];
      const url = URL.createObjectURL(new Blob([m.svg], { type: 'image/svg+xml' }));
      specimenUrls.push(url);
      paper.replaceChildren(h('img', { src: url, alt: '' }));
      name.textContent = m.seed;
      card.classList.remove('is-loading');
      card.disabled = false;
      card.removeAttribute('aria-label');
      card.title = `Draw ${m.seed}`;
      card.onclick = () => {
        els.seed.value = m.seed;
        setSeed(m.seed, 'jump');
        window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      };
    };
    explorer.postMessage({ type: 'explore', id: 1, count: SPECIMEN_COUNT, overrides: kept });
  }

  // ---------- wiring ----------

  function init() {
    buildControls();
    startRenderer();
    syncLabel();

    els.seed.addEventListener('input', () => setSeed(els.seed.value, 'seed'));
    els.seed.addEventListener('keydown', (e) => { if (e.key === 'Enter') els.seed.blur(); });
    els.random.addEventListener('click', randomSeed);
    els.showName.addEventListener('change', () => {
      state.showName = els.showName.checked;
      syncLabel();
      requestRender({ kind: 'param' });
    });
    els.label.addEventListener('input', () => setLabel(els.label.value));
    els.label.addEventListener('keydown', (e) => { if (e.key === 'Enter') els.label.blur(); });
    els.labelReset.addEventListener('click', () => {
      setLabel('');
      els.label.focus();
    });
    els.resetAll.addEventListener('click', resetAll);
    els.watch.addEventListener('click', watch);
    els.copyLink.addEventListener('click', copyLink);
    els.shuffle.addEventListener('click', shuffle);
    document.querySelectorAll('[data-export]').forEach((b) =>
      b.addEventListener('click', () => exportAs(b.dataset.export, b)));

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'r' && e.key !== 'R') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest('input, select, textarea, [contenteditable]')) return;
      randomSeed();
    });

    window.addEventListener('popstate', () => {
      if (readHash()) requestRender({ kind: 'restore' });
    });

    if (readHash()) requestRender({ kind: 'load' });
    else requestRender({ randomName: true, kind: 'load' });
  }

  init();
})();
