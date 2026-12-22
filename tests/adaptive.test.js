const test = require('node:test');
const assert = require('node:assert/strict');
const { suggest, preview, liveAdjustment, defaults, validSettings } = require('../js/progression');
const { runMigrations, mergeSettings, SCHEMA_VERSION } = require('../js/migrations');
const { validate } = require('../js/backup');

const config = { start: 130, step: 5, increment: 1, ceiling: 8 };
const set = (rpe, weight = 130, reps = 5) => ({ weight, reps, rpe });
const log = (day, sets, training = 'main') => ({
  id: 'd' + day, exerciseId: 'bench', date: '2026-01-0' + day, training, sets,
});
const baseline = log(1, [set(6), set(6)]);
const result = (entries, options = {}, session = 'main') =>
  suggest(entries, '2026-01-07', session, 5, { ...config, ...options });
const plan = result([baseline]);
function check(entries, weight, reps, options) {
  const p = result(entries, options);
  assert.deepEqual([p.weight, p.reps], [weight, reps]);
}
const full = (rpe) => [baseline, log(2, [set(6), set(6), set(rpe)])];

test('130 x 5 at RPE 6 offers 135 once and keeps the completed set', () => {
  const done = [set(6)];
  for (const p of [plan, result([])]) {
    assert.equal(liveAdjustment(p, done, config).weight, 135);
    assert.equal(liveAdjustment(p, done, { ...config, raised: true }), null);
    assert.equal(liveAdjustment(p, done, { ...config, increment: 2 }).weight, 135);
    assert.equal(liveAdjustment(p, done, { ...config, increment: 0.5 }).weight, 132.5);
  }
  assert.deepEqual(done, [set(6)]);
  assert.equal(liveAdjustment(plan, [set(6), set(6, 135)], config), null);
});

test('no upward live cue for a repeat after a miss, recovery or other methods', () => {
  for (const options of [{ method: 'linear' }, { method: 'double' }, { live: false }])
    assert.equal(liveAdjustment(plan, [set(6)], options), null);
  for (const input of [set(6.5), set(8), set(null), set(6, 135)])
    assert.equal(liveAdjustment(plan, [input]), null);
  for (const p of [result(full(9)), result([baseline, log(2, [set(5)], 'return')])])
    assert.equal(liveAdjustment(p, [set(5)]), null);
});

test('a difficult set reduces the remaining target or cues an end', () => {
  assert.ok(liveAdjustment(plan, [set(9)]).weight < 130);
  assert.ok(liveAdjustment(plan, [set(7, 130, 4)]).weight < 130);
  assert.equal(liveAdjustment(plan, [set(10)]).stop, true);
  assert.equal(liveAdjustment(plan, [set(7), set(7), set(9)]), null);
});

test('adaptive accelerates comfortable fives and builds reps at RPE 7.5–8', () => {
  check(full(7), 135, [5, 5, 5]);
  check(full(7.5), 130, [6, 6, 6]);
  check(full(8), 130, [6, 6, 5]);
  check(full(8.5), 130, [5, 5, 5]);
  check(full(8), 130, [5, 5, 5], { ceiling: 7.5 });
  check(full(null), 130, [5, 5, 5]);
  check([baseline, log(2, [set(6), set(9), set(6)])], 130, [5, 5, 5]);
  check([baseline, log(2, Array(3).fill(set(8, 130, 6)))], 135, [4, 4, 4]);
});

test('two confirmed heavier sets establish the working weight without a second jump', () => {
  const entries = [baseline, log(2, [{ ...set(10, 45), warmup: true }, set(6), set(6, 135), set(7, 135)])];
  const before = JSON.stringify(entries);
  check(entries, 135, [5, 5, 5]);
  check(entries, 130, [5, 5, 5], { method: 'double' });
  check(entries, 130, [5, 5, 5], { method: 'linear' });
  assert.equal(JSON.stringify(entries), before);
  check([baseline, log(2, [set(6), set(7, 135)])], 130, [5, 5, 5]);
  check([baseline, log(2, [set(6), set(7, 135), set(9, 135)])], 130, [5, 5, 5]);
  check([baseline, log(2, [set(9), set(7, 120), set(8, 120)])], 120, [4, 4, 4]);
});

test('linear uses fixed fives, holds on a miss, reduces after two and respects limits', () => {
  const linear = { method: 'linear' };
  check(full(8), 135, [5, 5, 5], linear);
  check(full(8.5), 130, [5, 5, 5], linear);
  const miss = log(2, [set(8), set(8), set(9, 130, 4)]);
  check([baseline, miss], 130, [5, 5, 5], linear);
  check([baseline, miss, log(3, miss.sets)], 125, [5, 5, 5], linear);
  check([baseline, miss, log(3, miss.sets)], 125, [4, 4, 4]);
});

test('adaptive honors light and interrupted days, pain stops, and return gaps', () => {
  for (const type of ['short', 'light', 'free', 'tired', 'form', 'return'])
    check([baseline, log(2, [set(6), set(6), set(6)], type)], 130, [5, 5, 5]);
  const pain = log(2, [set(7)], 'pain');
  assert.equal(result([baseline, pain]).weight, null);
  assert.equal(suggest([baseline], '2026-01-20', 'main', 5).weight, null);
});

test('preview and history replay agree for all three methods', () => {
  for (const method of ['adaptive', 'linear', 'double']) {
    const opts = { ...config, method };
    const entries = [baseline];
    const rows = preview(plan, 5, opts, 7.5);
    assert.equal(rows.length, 6);
    for (const row of rows) {
      check(entries, row.weight, row.reps, opts);
      entries.push(log(entries.length + 1, row.reps.map((r) => set(row.rpe, row.weight, r))));
    }
  }
});

test('metric and fractional steps use canonical pounds', () => {
  const kg = 1 / 0.45359237;
  const p = { weight: 60 * kg, reps: [5, 5, 5] };
  const opts = { step: 2.5 * kg, increment: 0.4 };
  const done = [set(6, p.weight)];
  assert.ok(Math.abs(liveAdjustment(p, done, opts).weight / kg - 61) < 0.001);
  const q = suggest([log(1, [...done, ...done, ...done])], '2026-01-02', 'main', opts.step, opts);
  assert.ok(Math.abs(q.weight / kg - 61) < 0.001);
});

test('v18 preferences import, valid methods round-trip and warm-ups lose stale stars', () => {
  const old = JSON.parse(JSON.stringify(defaults));
  for (const k of ['bench', 'squat', 'deadlift']) { delete old[k].method; delete old[k].live; }
  old.bench.increment = 0.5;
  const data = { version: 18, settings: { liftTips: old },
    exercises: [{ id: 'bench', name: 'Bench Press', kind: 'weight' }],
    entries: [log(1, [{ ...set(6, 45), warmup: true, primary: true }, { ...set(7), primary: true }])] };
  const ctx = { schemaVersion: SCHEMA_VERSION, macroKeys: [], todayIso: '2026-01-10' };
  assert.equal(validate(data, ctx), null);
  runMigrations(data, {});
  assert.equal(data.entries[0].sets[0].primary, undefined);
  assert.equal(data.entries[0].sets[1].primary, true);
  const prefs = data.settings.liftTips = mergeSettings(defaults, old);
  assert.equal(prefs.bench.method, 'adaptive');
  assert.equal(prefs.bench.increment, 0.5);
  prefs.squat.method = 'linear';
  prefs.deadlift.live = false;
  assert.equal(validate(JSON.parse(JSON.stringify(data)), ctx), null);
  prefs.bench.method = 'invalid';
  assert.equal(validSettings(prefs, 1000), false);
  prefs.bench.method = 'double';
  prefs.bench.live = 1;
  assert.match(validate(data, ctx), /next session tips/);
});
