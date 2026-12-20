/* Barbell targets are rebuilt from the log so edits, deletions and imports take effect
   immediately. Weights stay in pounds. The caller supplies the gym's load increment. */
(function (root) {
  'use strict';

  const sessions = {
    main: 'Main lift', light: 'Light practice', tired: 'Low energy', return: 'Back after a break',
    short: 'Short on time', missed: 'Missed a rep', form: 'Form broke down', pain: 'Stopped for pain',
    sick: 'Sick day', free: 'Log only',
  };

  const lifts = { bench: 'Bench', squat: 'Squat', deadlift: 'Deadlift' };
  const increments = [0.5, 1, 2];
  const ceilings = [7, 7.5, 8];
  const gaps = [7, 14, 21, 28];
  const defaults = { ceiling: 8, gap: 14, showLast: false };
  for (const key of Object.keys(lifts)) defaults[key] = { increment: 1, start: null };

  function validSettings(prefs, maxWeight) {
    const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
    return object(prefs) && ceilings.includes(prefs.ceiling) && gaps.includes(prefs.gap)
      && typeof prefs.showLast === 'boolean' && Object.keys(lifts).every((key) => {
        const p = prefs[key];
        return object(p) && increments.includes(p.increment)
          && (p.start === null || (Number.isFinite(p.start) && p.start > 0 && p.start <= maxWeight));
      });
  }

  function supports(ex, key) {
    return ex.kind === 'weight' && ex.section !== 'daily' && (!ex.equipment || ex.equipment === 'barbell')
      && Object.hasOwn(lifts, key)
      && (!ex.catalogId || ex.catalogId === (key === 'bench' ? 'cat_mv_bench_press' : 'cat_mv_' + key));
  }

  const target = (weight, reps, reason, misses = 0) => ({ weight, reps, reason, misses });
  const pause = (reason) => target(null, [], reason);
  function reduce(weight, fraction, step) {
    // Match the 45 lb and 20 kg bars in the plate calculator.
    const bar = step === 5 ? 45 : 8 * step;
    if (weight <= bar) return null;
    const rounded = Math.round(weight * fraction / step) * step;
    return Math.max(bar, Math.min(weight - step, rounded));
  }

  function starter(entries, step, start) {
    if (start) return target(start, [5, 5], 'Use your starting weight for two sets of five. Leave four reps in reserve.');
    // A single old day may contain only warm-ups. Never base a first target on a max.
    const recent = entries.filter((e) => !e.light && !e.training).slice(0, 3);
    const fives = recent.flatMap((e) => e.sets).filter((s) => !s.warmup && s.reps >= 5 && s.reps <= 8);
    if (fives.length) {
      const weight = Math.max(...fives.map((s) => s.weight));
      return target(reduce(weight, 0.85, step) || weight, [5, 5], 'Start easy. Leave four reps in reserve and adjust the weight if needed.');
    }
    return target(null, [5, 5], 'Choose a weight you could lift for nine clean reps. Stop at five.');
  }

  function advance(plan, entry, step, { increment = 1, ceiling = 8 }) {
    const jump = step * increment;
    const sets = entry.sets.filter((s) => !s.warmup);
    if (!sets.length) return plan;
    if (entry.training === 'short') return { ...plan, reason: 'You ran out of time. Keep the same target.' };
    if (entry.training === 'form') return { ...plan, reason: 'Check your form with an easier weight before adding reps.' };
    if (entry.training !== 'main' && entry.training !== 'missed') return plan;

    const weight = sets[0].weight;
    if (sets.some((s) => Math.abs(s.weight - weight) > 0.02) || sets.length > 3) {
      return { ...plan, reason: 'Use the same weight for two or three work sets to update your target.' };
    }

    const sameLoad = plan.weight != null && Math.abs(plan.weight - weight) < 0.02;
    const intro = plan.reps.length === 2 && sets.length <= 2;
    const reps = sets.map((s) => s.reps);
    const missed = entry.training === 'missed';
    if ((!missed && sets.length < (intro ? 2 : 3)) || reps.some((n) => n > 6)
        || (!sameLoad && (missed || reps.some((n) => n < 4)))) {
      return { ...plan, reason: 'Keep the target. Log all work sets in the 4–6 rep range to progress.' };
    }
    if (!missed && sets[sets.length - 1].rpe == null) {
      return { ...plan, reason: 'Rate the last work set to update your target.' };
    }

    const goal = intro ? [5, 5] : (sameLoad && plan.reps.length === 3 ? plan.reps : reps.map((n) => Math.max(4, n)));
    const rpe = Math.max(...sets.map((s) => s.rpe || 0));
    const met = !missed && goal.every((n, i) => reps[i] >= n);
    if (intro) {
      return met && rpe <= 6
        ? target(weight, [5, 5, 5], 'Both sets felt easy. Add a third set at the same weight.')
        : target(reduce(weight, 0.95, step), [5, 5], 'Keep both sets at RPE 6 or below while you find your starting weight.');
    }
    if (!met || rpe >= 9) {
      if (sameLoad && plan.misses) return target(reduce(weight, 0.95, step), [4, 4, 4], 'Two tough sessions at this weight. Start again about 5% lighter.');
      return target(weight, goal, 'Try this target again when rested. Stop with two good reps left.', 1);
    }
    if (rpe > ceiling) return target(weight, goal, `Repeat the target until you finish at RPE ${ceiling} or below.`);
    if (rpe <= 6 && reps.every((n) => n >= 5)) return target(weight + jump, [5, 5, 5], 'You had at least four reps left. Add one weight step.');
    if (reps.every((n) => n === 6)) return target(weight + jump, [4, 4, 4], 'You hit all three sixes. Add weight and start at four reps.');
    if (rpe <= 6 && reps.every((n) => n <= 5)) return target(weight, [5, 5, 5], 'The fours felt easy. Try five reps per set.');

    const total = Math.min(rpe <= 7 ? 2 : 1, 18 - reps.reduce((a, b) => a + b, 0));
    for (let i = 0; i < total; i++) reps[reps.indexOf(Math.min(...reps))]++;
    return target(weight, reps, total === 1 ? 'Add one rep at the same weight.' : 'Add two reps in total at the same weight.');
  }

  function suggest(entries, date, session, step, options = {}) {
    const gap = options.gap || defaults.gap;
    if (session === 'sick') return pause('Take the day off. Your last target stays on file.');
    if (session === 'pain') return pause('Stop this lift. Save only the sets you completed.');
    if (session === 'form') return pause('Stop the set and check your technique.');
    if (session === 'free') return pause('These sets won’t affect your next target.');

    const history = entries.filter((e) => e.date <= date && e.sets && e.sets.length)
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const work = history.filter((e) => e.training && e.training !== 'free' && e.sets.some((s) => !s.warmup));
    const last = history.find((e) => e.training === 'pain' || (e.training === 'return' && e.sets.some((s) => !s.warmup)));
    if (last && last.training === 'pain' && session !== 'return') {
      return pause('You stopped for pain. Once ready to lift again, choose “Back after a break” for an easy session.');
    }
    const main = work.filter((e) => !e.light && ['main', 'short', 'form', 'missed'].includes(e.training));
    let plan = starter(history, step, options.start);
    for (let i = main.length - 1; i >= 0; i--) plan = advance(plan, main[i], step, options);

    const recent = work.find((e) => ['main', 'missed', 'return'].includes(e.training));
    if (session !== 'return' && recent && (Date.parse(date) - Date.parse(recent.date)) / 86400000 >= gap) {
      return pause(`It’s been at least ${gap} days. Choose “Back after a break” to ease in.`);
    }
    if (session === 'light') {
      const prev = work.find((e) => e.light && e.training === 'light' && e.sets.some((s) => !s.warmup && s.reps >= 4));
      const lastSets = prev && prev.sets.filter((s) => !s.warmup);
      const heavy = lastSets && lastSets.some((s) => s.rpe > 7 || s.reps < 5);
      const weight = lastSets ? lastSets.find((s) => s.reps >= 4).weight : plan.weight && reduce(plan.weight, 0.9, step);
      return target(heavy ? reduce(weight, 0.95, step) : weight, [5, 5], 'Keep three reps in reserve. Light practice leaves your main target alone.');
    }
    if (session === 'tired' || session === 'return') {
      const weight = plan.weight && reduce(plan.weight, session === 'tired' ? 0.95 : 0.9, step);
      return target(weight, [4, 4], 'Warm up first. Keep both sets at RPE 6 or below. Your usual target stays on file.');
    }
    const latest = main[0];
    if (latest && latest.training === 'main') {
      const sets = latest.sets.filter((s) => !s.warmup);
      if (sets[sets.length - 1].rpe != null) {
        const rpe = Math.max(...sets.map((s) => s.rpe || 0));
        plan.reason = `You logged ${sets.map((s) => s.reps).join('/')} at a peak RPE of ${rpe}. ${plan.reason}`;
      }
    }
    return plan;
  }

  // Run the same decisions as the log, without adding hypothetical sets to history.
  function preview(plan, step, options, effort) {
    const rows = [];
    if (!plan.weight || !plan.reps.length) return rows;
    for (let i = 0; i < 6; i++) {
      const rpe = plan.reps.length === 2 ? 6 : effort;
      const weight = plan.weight;
      rows.push({ weight, reps: plan.reps, rpe });
      const sets = plan.reps.map((reps) => ({ weight, reps, rpe }));
      plan = advance(plan, { training: 'main', sets }, step, options);
    }
    return rows;
  }

  const api = { sessions, lifts, increments, ceilings, gaps, defaults, validSettings, supports, suggest, preview };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitProgression = api;
})(typeof window !== 'undefined' ? window : globalThis);
