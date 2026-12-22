const test = require('node:test');
const assert = require('node:assert/strict');
const { suggest, supports } = require('../js/progression');
const { runMigrations, SCHEMA_VERSION } = require('../js/migrations');
const { validate } = require('../js/backup');

function log(day, reps, rpe, training = 'main', weight = 150) {
  return {
    id: 'day' + day, exerciseId: 'bench', date: '2025-05-' + String(day).padStart(2, '0'),
    training, light: training === 'light',
    sets: reps.map((n, i) => ({ weight, reps: n, rpe: i === reps.length - 1 ? rpe : null })),
  };
}

function next(entries, session = 'main', date = '2025-05-08') {
  const { weight, reps } = suggest(entries, date, session, 5, { method: 'double' });
  return [weight, reps];
}

const first = log(1, [5, 5], 6);
const fives = log(2, [5, 5, 5], 8);

test('only main barbell movements get the new tips', () => {
  const ex = { kind: 'weight', equipment: 'barbell' };
  for (const key of ['bench', 'squat', 'deadlift']) assert.ok(supports(ex, key));
  assert.ok(!supports({ ...ex, equipment: 'machine' }, 'bench'));
  assert.ok(!supports({ ...ex, section: 'daily' }, 'squat'));
  assert.ok(!supports({ ...ex, catalogId: 'cat_mv_romanian_deadlift' }, 'deadlift'));
  assert.ok(!supports(ex, 'overhead_press'));
});

test('start with two easy sets and ignore old maxes', () => {
  const old = log(1, [1], 10, null, 300);
  assert.deepEqual(next([old]), [null, [5, 5]]);
  old.sets.push({ weight: 200, reps: 5 });
  assert.deepEqual(next([old]), [170, [5, 5]]);
  assert.deepEqual(next([old, first]), [150, [5, 5, 5]]);
  assert.deepEqual(next([log(1, [5, 5], 8)]), [145, [5, 5]]);
});

test('only work sets count and the highest RPE wins', () => {
  const day = log(2, [5, 5, 5], 7);
  day.sets.unshift({ warmup: true, weight: 100, reps: 3, rpe: 10, primary: true });
  assert.deepEqual(next([first, day]), [150, [6, 6, 5]]);
  day.sets[1].rpe = 8;
  assert.deepEqual(next([first, day]), [150, [6, 5, 5]]);
  day.sets.at(-1).rpe = null;
  assert.deepEqual(next([first, day]), [150, [5, 5, 5]]);
});

test('add a step for easy fives or completed sixes, hold at RPE 8.5', () => {
  assert.deepEqual(next([first, log(2, [5, 5, 5], 6)]), [155, [5, 5, 5]]);
  assert.deepEqual(next([first, log(2, [6, 6, 6], 8)]), [155, [4, 4, 4]]);
  assert.deepEqual(next([first, log(2, [5, 5, 5], 8.5)]), [150, [5, 5, 5]]);
  const kg = 1 / 0.45359237;
  const plan = suggest([log(1, [6, 6, 6], 8, 'main', 70 * kg)], first.date, 'main', 2.5 * kg);
  assert.ok(Math.abs(plan.weight / kg - 72.5) < 0.001);
});

test('a partial, mixed, or maximal session cannot set a heavier target', () => {
  const mixed = log(3, [5, 5, 5], 6);
  mixed.sets[0].weight = 185;
  for (const day of [mixed, log(3, [1], 10), log(3, [1, 1, 1], 10, 'main', 225), log(3, [6, 6], 7)]) {
    assert.deepEqual(next([first, fives, day]), [150, [6, 5, 5]]);
  }
});

test('one hard day holds, a second miss cuts the weight', () => {
  const hard = log(3, [6, 5, 5], 9);
  const short = log(4, [4], 9, 'short');
  const miss = log(5, [5], null, 'missed');
  assert.deepEqual(next([first, fives, hard, short]), [150, [6, 5, 5]]);
  assert.deepEqual(next([first, fives, hard, short, miss]), [145, [4, 4, 4]]);
  assert.deepEqual(next([first, fives, log(3, [5, 5, 5], 7), miss]), [145, [4, 4, 4]]);
});

test('lighter days are independent and never raise the main target', () => {
  const days = [first, fives];
  assert.deepEqual(next(days, 'tired'), [145, [4, 4]]);
  assert.deepEqual(next(days, 'light'), [135, [5, 5]]);
  assert.deepEqual(next(days, 'sick'), [null, []]);
  days.push(log(3, [5, 5], 8, 'light', 135), log(4, [4, 4], 5, 'tired', 145));
  assert.deepEqual(next(days, 'light'), [130, [5, 5]]);
  assert.deepEqual(next(days), [150, [6, 5, 5]]);
});

test('pain or two weeks off pauses suggestions until a return session', () => {
  const days = [first, fives];
  assert.deepEqual(next(days, 'main', '2025-05-16'), [null, []]);
  days.push(log(3, [2], 8, 'pain'));
  assert.deepEqual(next(days), [null, []]);
  assert.deepEqual(next(days, 'return'), [135, [4, 4]]);
  days.push(log(5, [4, 4], 6, 'return', 135));
  assert.deepEqual(next(days), [150, [6, 5, 5]]);
});

test('replaying history respects the log date, edits and deletions', () => {
  const days = [fives, first];
  assert.deepEqual(next(days, 'main', first.date), [150, [5, 5, 5]]);
  assert.deepEqual(next(days), next(days));
  assert.deepEqual(days, [fives, first]);
  days[0] = log(2, [5, 5, 5], 7);
  assert.deepEqual(next(days), [150, [6, 6, 5]]);
  days.shift();
  assert.deepEqual(next(days), [150, [5, 5, 5]]);
});

test('old backups keep their entries and new session flags are validated', () => {
  const ctx = { schemaVersion: SCHEMA_VERSION, macroKeys: [], todayIso: '2025-05-10' };
  const entry = log(1, [5, 5], 6);
  delete entry.training;
  const backup = { version: 16, exercises: [{ id: 'bench', name: 'Bench Press', kind: 'weight' }], entries: [entry] };
  const before = JSON.stringify(backup.entries);
  runMigrations(backup, {});
  assert.equal(backup.version, SCHEMA_VERSION);
  assert.equal(JSON.stringify(backup.entries), before);
  assert.equal(validate(backup, ctx), null);
  entry.training = 'main';
  entry.sets[0].warmup = true;
  assert.equal(validate(backup, ctx), null);
  entry.training = 'unknown';
  assert.match(validate(backup, ctx), /session type/);
  entry.training = 'main';
  entry.sets[0].warmup = 'no';
  assert.match(validate(backup, ctx), /warm-up flag/);
});
