// Sanity checks for the web UI, run with `node web/check.js`.
// 1. Untouched seeds render byte-identical to `node fishdraw.js --seed <seed>`.
// 2. Every value generate_params() produces has a control in params.js.
// 3. A custom name changes the printed name and nothing else.
// 4. Every slider extreme and every choice renders without throwing, for a few seeds.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const WEB = __dirname;
const P = require('./params.js');

// Load worker.js the way a browser would: one shared global scope, importScripts relative to web/.
function makeWorker() {
  const out = [];
  const ctx = { performance, console, Math, JSON, postMessage: (m) => out.push(m) };
  ctx.self = ctx;
  vm.createContext(ctx);
  ctx.importScripts = (...files) => files.forEach((f) =>
    vm.runInContext(fs.readFileSync(path.resolve(WEB, f), 'utf8'), ctx, { filename: f }));
  vm.runInContext(fs.readFileSync(path.join(WEB, 'worker.js'), 'utf8'), ctx, { filename: 'worker.js' });
  return (msg) => {
    out.length = 0;
    ctx.__msg = msg;
    vm.runInContext('self.onmessage({ data: __msg })', ctx, { timeout: 20000 });
    return out[0];
  };
}

const send = makeWorker();
let failures = 0;
const fail = (what) => { failures++; console.log('  FAIL', what); };

console.log('CLI parity');
for (const seed of ['Biggus fishus', 'Salmo trutta', 'Nemo', 'x']) {
  send({ type: 'render', seed: 'warm-up' }); // a previous fish must not leak into the next one
  const web = send({ type: 'render', seed }).svg;
  const cli = execFileSync('node', [path.join(WEB, '..', 'fishdraw.js'), '--seed', seed]).toString().trimEnd();
  if (web !== cli) fail(`"${seed}" differs from the CLI`);
}

console.log('Coverage');
const base = send({ type: 'render', seed: 'coverage' }).base;
for (const key of Object.keys(base)) if (!P.BY_KEY[key]) fail(`no control for ${key}`);

console.log('Name override');
{
  // the fish sits above y=270 (reframe's padding); the name is drawn below it
  const strokes = (label) => JSON.parse(send({ type: 'export', format: 'json', seed: 'Salmo trutta', label }).data);
  const fishOnly = (pls) => JSON.stringify(pls.filter((pl) => pl.every(([, y]) => y < 275)));
  const seedName = strokes(''), custom = strokes('Gerald');
  if (fishOnly(seedName) !== fishOnly(custom)) fail('a custom name changed the fish');
  if (JSON.stringify(seedName) === JSON.stringify(custom)) fail('a custom name did not change the printed name');
}

console.log('Slider extremes');
const seeds = process.argv.slice(2).length ? process.argv.slice(2) : ['Biggus fishus', 'Ichthys', 'Hello world'];
for (const seed of seeds) {
  const { base } = send({ type: 'render', seed });
  for (const d of P.PARAMS) {
    const v = base[d.key];
    const inRange = d.kind === 'range' ? v >= d.min && v <= d.max : P.normalize(d, v) === v;
    if (!inRange) fail(`${seed}: generated ${d.key}=${v} is outside its control`);
    const values = d.kind === 'range' ? [d.min, d.max] : d.kind === 'toggle' ? [0, 1] : d.options.map((o) => o[0]);
    for (const value of values) {
      const overrides = P.fixSpans(Object.assign({}, base, { [d.key]: value }), d.key);
      let r;
      try { r = send({ type: 'render', seed, overrides }); } catch (e) { r = { ok: false, error: e.message }; }
      if (!r.ok) fail(`${seed}: ${d.key}=${value}: ${r.error}`);
      else if (/NaN|Infinity/.test(r.svg)) fail(`${seed}: ${d.key}=${value}: NaN in output`);
    }
  }
  console.log(`  ${seed}: done`);
}

console.log(failures ? `\n${failures} problem(s)` : '\nAll good');
process.exit(failures ? 1 : 0);
