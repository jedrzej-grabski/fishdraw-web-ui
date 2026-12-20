// Every value generate_params() varies, grouped by body part.
// Ranges cover everything generate_params() can produce, widened only where
// `node web/check.js` shows the drawing still holds together.
(function (root) {
  const GROUPS = [
    {
      title: 'Body',
      params: [
        { key: 'body_curve_type', label: 'Silhouette', kind: 'choice', options: [[0, 'Oval'], [1, 'Tapered']] },
        { key: 'body_length', label: 'Length', kind: 'range', min: 150, max: 480, step: 1 },
        { key: 'body_height', label: 'Depth', kind: 'range', min: 35, max: 180, step: 1 },
        { key: 'body_curve_amount', label: 'Roundness', kind: 'range', min: 0.3, max: 1, step: 0.01 },
      ],
    },
    {
      title: 'Scales and markings',
      params: [
        { key: 'scale_type', label: 'Scales', kind: 'choice', options: [[0, 'Overlapping'], [1, 'Shaded'], [2, 'Fine'], [3, 'Lateral']] },
        { key: 'scale_scale', label: 'Scale size', kind: 'range', min: 0.75, max: 2, step: 0.01 },
        { key: 'pattern_type', label: 'Markings', kind: 'choice', options: [[0, 'None'], [1, 'Spots'], [2, 'Mottled'], [3, 'Bands'], [4, 'Speckles']] },
        { key: 'pattern_scale', label: 'Marking size', kind: 'range', min: 0.5, max: 2.5, step: 0.01,
          activeWhen: p => p.pattern_type === 1 || p.pattern_type === 3 || p.pattern_type === 4,
          inactiveNote: 'Used by spots, bands and speckles' },
      ],
    },
    {
      title: 'Dorsal fin',
      params: [
        { key: 'dorsal_type', label: 'Shape', kind: 'choice', options: [[0, 'Rounded'], [1, 'Swept back']] },
        { key: 'dorsal_texture_type', label: 'Membrane', kind: 'choice', options: [[0, 'Rays'], [1, 'Spines']] },
        { key: 'dorsal_length', label: 'Height', kind: 'range', min: 20, max: 220, step: 1 },
        { key: 'dorsal_start', label: 'Starts at', kind: 'range', min: 6, max: 16, step: 1 },
        { key: 'dorsal_end', label: 'Ends at', kind: 'range', min: 18, max: 28, step: 1 },
      ],
    },
    {
      title: 'Pectoral fin',
      params: [
        { key: 'wing_type', label: 'Shape', kind: 'choice', options: [[0, 'Rounded'], [1, 'Long']] },
        { key: 'wing_texture_type', label: 'Membrane', kind: 'choice', options: [[0, 'Rays'], [1, 'Spines']] },
        { key: 'wing_length', label: 'Length', kind: 'range', min: 30, max: 350, step: 1 },
        { key: 'wing_width', label: 'Base width', kind: 'range', min: 5, max: 50, step: 0.5 },
        { key: 'wing_y', label: 'Height on body', kind: 'range', min: 0.4, max: 0.85, step: 0.01 },
        { key: 'wing_start', label: 'Upper anchor', kind: 'range', min: 4, max: 10, step: 1 },
        { key: 'wing_end', label: 'Lower anchor', kind: 'range', min: 4, max: 10, step: 1 },
      ],
    },
    {
      title: 'Pelvic fin',
      params: [
        { key: 'pelvic_type', label: 'Shape', kind: 'choice', options: [[0, 'Rounded'], [1, 'Pointed']] },
        { key: 'pelvic_texture_type', label: 'Membrane', kind: 'choice', options: [[0, 'Rays'], [1, 'Spines']] },
        { key: 'pelvic_length', label: 'Length', kind: 'range', min: 20, max: 160, step: 1 },
        { key: 'pelvic_start', label: 'Starts at', kind: 'range', min: 6, max: 11, step: 1 },
        { key: 'pelvic_end', label: 'Ends at', kind: 'range', min: 8, max: 16, step: 1 },
      ],
    },
    {
      title: 'Anal fin',
      params: [
        { key: 'anal_type', label: 'Shape', kind: 'choice', options: [[0, 'Rounded'], [1, 'Swept back']] },
        { key: 'anal_texture_type', label: 'Membrane', kind: 'choice', options: [[0, 'Rays'], [1, 'Spines']] },
        { key: 'anal_length', label: 'Length', kind: 'range', min: 15, max: 110, step: 1 },
        { key: 'anal_start', label: 'Starts at', kind: 'range', min: 16, max: 22, step: 1 },
        { key: 'anal_end', label: 'Ends at', kind: 'range', min: 24, max: 30, step: 1 },
      ],
    },
    {
      title: 'Tail',
      params: [
        { key: 'tail_type', label: 'Shape', kind: 'choice', options: [[0, 'Rippled'], [1, 'Rounded'], [2, 'Lunate'], [3, 'Notched'], [4, 'Slanted'], [5, 'Forked']] },
        { key: 'tail_length', label: 'Length', kind: 'range', min: 40, max: 220, step: 1 },
        { key: 'finlet_type', label: 'Extra fin', kind: 'choice', options: [[0, 'None'], [1, 'Finlets'], [2, 'Adipose'], [3, 'Second dorsal']] },
      ],
    },
    {
      title: 'Head',
      params: [
        { key: 'head_length', label: 'Snout length', kind: 'range', min: 10, max: 45, step: 0.5 },
        { key: 'nose_height', label: 'Snout height', kind: 'range', min: -60, max: 40, step: 1 },
        { key: 'neck_type', label: 'Gill line', kind: 'choice', options: [[0, 'Leans back'], [1, 'Leans forward']] },
        { key: 'head_texture_amount', label: 'Cheek texture', kind: 'range', min: 0, max: 200, step: 1 },
        { key: 'eye_type', label: 'Eye', kind: 'choice', options: [[0, 'Glossy'], [1, 'Ringed']] },
        { key: 'eye_size', label: 'Eye size', kind: 'range', min: 5, max: 34, step: 0.5 },
      ],
    },
    {
      title: 'Mouth',
      params: [
        { key: 'mouth_size', label: 'Mouth size', kind: 'range', min: 4, max: 13, step: 1 },
        { key: 'jaw_size', label: 'Jaw length', kind: 'range', min: 0.6, max: 1.6, step: 0.01 },
        { key: 'jaw_open', label: 'Jaw opening', kind: 'range', min: 0, max: 1.8, step: 0.01 },
        { key: 'has_teeth', label: 'Teeth', kind: 'toggle' },
        { key: 'teeth_length', label: 'Tooth length', kind: 'range', min: 3, max: 18, step: 0.5,
          activeWhen: p => !!p.has_teeth, inactiveNote: 'Turn on teeth to use this' },
        { key: 'teeth_space', label: 'Tooth spacing', kind: 'range', min: 2.5, max: 8, step: 0.1,
          activeWhen: p => !!p.has_teeth, inactiveNote: 'Turn on teeth to use this' },
      ],
    },
    {
      title: 'Barbels',
      params: [
        { key: 'has_moustache', label: 'Upper barbel', kind: 'toggle' },
        { key: 'moustache_length', label: 'Upper length', kind: 'range', min: 5, max: 60, step: 1,
          activeWhen: p => !!p.has_moustache, inactiveNote: 'Turn on the upper barbel to use this' },
        { key: 'has_beard', label: 'Chin barbels', kind: 'toggle' },
        { key: 'beard_length', label: 'Chin length', kind: 'range', min: 10, max: 70, step: 1,
          activeWhen: p => !!p.has_beard, inactiveNote: 'Turn on chin barbels to use this' },
      ],
    },
  ];

  // A fin attached to fewer than two body segments makes the generator throw.
  const SPANS = [['dorsal_start', 'dorsal_end'], ['pelvic_start', 'pelvic_end'], ['anal_start', 'anal_end']];
  const MIN_SPAN = 2;

  const PARAMS = GROUPS.flatMap(g => g.params.map(p => Object.assign({ group: g.title }, p)));
  const BY_KEY = Object.fromEntries(PARAMS.map(p => [p.key, p]));

  // Snap a value onto a slider's grid and range, or onto a valid choice.
  function normalize(def, value) {
    const v = Number(value);
    if (!Number.isFinite(v)) return undefined;
    if (def.kind === 'toggle') return v ? 1 : 0;
    if (def.kind === 'choice') return def.options.some(([o]) => o === v) ? v : undefined;
    const snapped = Math.round((v - def.min) / def.step) * def.step + def.min;
    return Math.min(def.max, Math.max(def.min, Number(snapped.toFixed(4))));
  }

  // Push the partner of a start/end pair out of the way. `moved` is the key the person
  // just changed, so that one keeps its value. Mutates and returns params.
  function fixSpans(params, moved) {
    for (const [a, b] of SPANS) {
      if (params[b] - params[a] >= MIN_SPAN) continue;
      if (moved === b) params[a] = Math.max(BY_KEY[a].min, params[b] - MIN_SPAN);
      else params[b] = Math.min(BY_KEY[b].max, params[a] + MIN_SPAN);
      if (params[b] - params[a] < MIN_SPAN) {
        // the partner hit its limit, so the moved one gives way
        if (moved === b) params[b] = params[a] + MIN_SPAN;
        else params[a] = params[b] - MIN_SPAN;
      }
    }
    return params;
  }

  const api = { GROUPS, PARAMS, BY_KEY, SPANS, normalize, fixSpans };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FishParams = api;
})(this);
