// Runs fishdraw.js off the main thread so sliders stay responsive.
// fishdraw.js is loaded unmodified; its globals (jsr, perlin, fish, ...) live in this worker's scope.
importScripts('../fishdraw.js', 'params.js');

(function () {
  let last = { key: null, polylines: null };

  // Same seeding as `node fishdraw.js --seed <seed>`, plus slider overrides applied
  // after generate_params(), so an untouched seed matches the CLI output exactly.
  // label: text to print in place of the seed's name; empty prints the seed.
  function build(seed, overrides, showName, label) {
    jsr = str_to_seed(seed);
    perlin = null; // the noise table is filled lazily from rand(); reset it for every fish
    const base = generate_params();
    // fixSpans covers kept values that clash with a new seed's fin positions
    const params = FishParams.fixSpans(Object.assign({}, base, overrides));
    const t0 = performance.now();
    const drawing = fish(Object.assign({}, params)); // fish() mutates eye_size, so pass a copy
    const text = showName ? label || seed + '.' : '';
    const polylines = cleanup(reframe(drawing, 20, text));
    return { base, params, polylines, ms: performance.now() - t0 };
  }

  function randomName() {
    jsr = (Math.random() * 4294967295) >>> 0 || 1;
    return binomen();
  }

  function keyOf(msg) {
    return JSON.stringify([msg.seed, msg.overrides || {}, msg.showName !== false, msg.label || '']);
  }

  function cached(msg) {
    const key = keyOf(msg);
    if (last.key !== key) {
      const built = build(msg.seed, msg.overrides || {}, msg.showName !== false, msg.label);
      last = { key, polylines: built.polylines };
    }
    return last.polylines;
  }

  function shifted(polylines) {
    // draw_svg() offsets by the 10px frame margin; draw_svg_anim() does not, so add it here.
    return polylines.map(pl => pl.map(([x, y]) => [x + 10, y + 10]));
  }

  function strokePaths(polylines) {
    return shifted(polylines).map(pl =>
      'M' + pl.map(([x, y]) => (Math.round(x * 100) / 100) + ' ' + (Math.round(y * 100) / 100)).join(' L')
    );
  }

  function penTravel(polylines) {
    let len = 0;
    for (const pl of polylines) for (let i = 1; i < pl.length; i++) len += Math.hypot(pl[i][0] - pl[i - 1][0], pl[i][1] - pl[i - 1][1]);
    return len;
  }

  function countPoints(polylines) {
    let n = 0;
    for (const pl of polylines) n += pl.length;
    return n;
  }

  const handlers = {
    render(msg) {
      const seed = msg.randomName ? randomName() : msg.seed;
      const showName = msg.showName !== false;
      const { base, params, polylines, ms } = build(seed, msg.overrides || {}, showName, msg.label);
      last = { key: keyOf({ seed, overrides: msg.overrides, showName, label: msg.label }), polylines };
      return {
        seed,
        base,
        params,
        svg: draw_svg(polylines),
        strokes: polylines.length,
        points: countPoints(polylines),
        ms: Math.round(ms),
      };
    },

    strokes(msg) {
      return { paths: strokePaths(cached(msg)) };
    },

    export(msg) {
      const polylines = cached(msg);
      switch (msg.format) {
        case 'svg': return { data: draw_svg(polylines), mime: 'image/svg+xml' };
        case 'smil': {
          // draw_svg_anim() takes seconds per unit of pen travel; fit the whole drawing into `duration`
          const moved = shifted(polylines);
          const speed = msg.duration ? msg.duration / Math.max(1, penTravel(moved)) : 0.005;
          return { data: draw_svg_anim(moved, speed), mime: 'image/svg+xml' };
        }
        case 'json': return { data: JSON.stringify(polylines), mime: 'application/json' };
        case 'csv': return { data: polylines.map(p => p.flat().join(',')).join('\n'), mime: 'text/csv' };
        case 'ps': return { data: draw_ps(polylines), mime: 'application/postscript' };
        default: throw new Error('Unknown export format: ' + msg.format);
      }
    },

    explore(msg) {
      for (let i = 0; i < msg.count; i++) {
        const seed = randomName();
        const { polylines } = build(seed, msg.overrides || {}, false); // the card shows the name instead
        postMessage({ id: msg.id, type: 'specimen', seed, svg: draw_svg(polylines) });
      }
      return { done: true };
    },
  };

  self.onmessage = (e) => {
    const msg = e.data;
    try {
      const handler = handlers[msg.type];
      if (!handler) throw new Error('Unknown request: ' + msg.type);
      postMessage(Object.assign({ id: msg.id, type: msg.type, ok: true }, handler(msg)));
    } catch (err) {
      postMessage({ id: msg.id, type: msg.type, ok: false, error: String((err && err.message) || err) });
    }
  };
})();
