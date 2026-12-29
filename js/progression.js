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
  const methods = { adaptive: 'Adaptive', double: 'Double progression', linear: 'Linear' };
  const increments = [0.5, 1, 2];
  const ceilings = [7, 7.5, 8];
  const gaps = [7, 14, 21, 28];
  const defaults = { ceiling: 8, gap: 14, showLast: false };
  for (const key of Object.keys(lifts)) defaults[key] = { increment: 1, start: null, method: 'adaptive', live: true };

  function validSettings(prefs, maxWeight) {
    const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
    return object(prefs) && ceilings.includes(prefs.ceiling) && gaps.includes(prefs.gap)
      && typeof prefs.showLast === 'boolean' && Object.keys(lifts).every((key) => {
        const p = prefs[key];
        return object(p) && increments.includes(p.increment)
          && (p.method === undefined || (typeof p.method === 'string' && Object.hasOwn(methods, p.method)))
          && (p.live === undefined || typeof p.live === 'boolean')
          && (p.start === null || (Number.isFinite(p.start) && p.start > 0 && p.start <= maxWeight));
      });
  }

  function supports(ex, key) {
    return ex.kind === 'weight' && ex.section !== 'daily' && (!ex.equipment || ex.equipment === 'barbell')
      && Object.hasOwn(lifts, key)
      && (!ex.catalogId || ex.catalogId === (key === 'bench' ? 'cat_mv_bench_press' : 'cat_mv_' + key));
  }

  const target = (weight, reps, reason, misses = 0) => ({ weight, reps, reason, misses });
  // A target the lifter picked when saving a session (entry.next), used for the next one
  // instead of the target worked out here.
  const validPick = (p) => !!p && Number.isFinite(p.weight) && p.weight > 0 && Array.isArray(p.reps) && p.reps.length >= 1 && p.reps.length <= 10
    && p.reps.every((n) => Number.isInteger(n) && n > 0 && n <= 100);
  const pause = (reason) => target(null, [], reason);
  function reduce(weight, fraction, step, grid = step) {
    // Match the 45 lb and 20 kg bars in the plate calculator.
    const bar = step === 5 ? 45 : 8 * step;
    if (weight <= bar) return null;
    const rounded = Math.round(weight * fraction / grid) * grid;
    return Math.max(bar, Math.min(weight - grid, rounded));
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
    return target(null, [5, 5], 'Find your weight: do five reps with the empty bar, then add a little each set until the bar slows down. Do two sets of five there.');
  }

  function advance(plan, entry, step, options) {
    const { increment = 1, ceiling = 8, method = 'adaptive' } = options;
    const jump = step * increment;
    const sets = entry.sets.filter((s) => !s.warmup);
    if (!sets.length) return plan;
    if (entry.training === 'short') return { ...plan, reason: 'You ran out of time. Keep the same target.' };
    if (entry.training === 'form') return { ...plan, reason: 'Check your form with an easier weight before adding reps.' };
    if (entry.training !== 'main' && entry.training !== 'missed') return plan;

    const weight = sets[0].weight;
    if (method !== 'double') return progress(plan, entry, sets, step, options);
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

  const same = (a, b) => a != null && b != null && Math.abs(a - b) < 0.02;
  const fives = () => [5, 5, 5];

  // A completed set and the next workout are independent decisions. The UI
  // must confirm any change and never rewrites the set that triggered it.
  function liveAdjustment(plan, done, options = {}) {
    const { method = 'adaptive', live = true, ceiling = 8, step = 5, increment = 1 } = options;
    if (!live || method !== 'adaptive' || !done.length || !plan.reps.length) return null;
    const last = done[done.length - 1];
    if (!Number.isFinite(last.rpe) || last.rpe < 1 || last.rpe > 10 ||
        !Number.isFinite(last.weight) || last.weight <= 0 || !(last.reps > 0)) return null;
    if (last.rpe >= 10) return { stop: true, reason: 'Maximum effort. End heavy work here.' };
    if (done.length >= plan.reps.length) return null;
    const small = step * Math.min(1, increment);
    if (last.rpe > ceiling || last.reps < plan.reps[done.length - 1]) {
      const weight = reduce(last.weight, last.rpe >= 9 ? 0.925 : 0.95, step, small);
      return weight ? { weight, reason: 'That set was hard. Ease off for the remaining work.' }
        : { stop: true, reason: 'End heavy work here and reassess.' };
    }
    if (done.length !== 1 || last.rpe > 6 || last.reps < 5 || last.reps > 6 ||
        (plan.weight != null && !same(last.weight, plan.weight)) || plan.misses || plan.recovery || options.raised) return null;
    return { weight: last.weight + small, reason: 'Easy first set. Increase only if your form felt solid.' };
  }

  function progress(plan, entry, sets, step, options) {
    const { method = 'adaptive', ceiling = 8, increment = 1 } = options;
    const linear = method === 'linear';
    // A first session that cannot move the plan on (no rating, or other reps than planned) still
    // sets the start: its heaviest work set of five or more reps, a little lighter unless it
    // went eight or more.
    const firstStart = () => {
      const usable = sets.filter((s) => s.reps >= 5 && s.weight > 0);
      if (!usable.length) return null;
      const top = usable.reduce((a, b) => (b.weight > a.weight ? b : a));
      const start = top.reps >= 8 ? top.weight : reduce(top.weight, 0.95, step) || top.weight;
      return target(start, [5, 5], 'Based on your first session. Two sets of five, a few reps left in reserve.');
    };
    const hold = (reason) => (plan.weight == null && entry.training !== 'missed' && firstStart()) || { ...plan, reason };
    const weight = sets[0].weight;
    const reps = sets.map((s) => s.reps);
    const peak = Math.max(...sets.map((s) => s.rpe || 0));
    const final = sets[sets.length - 1];
    const mixed = sets.some((s) => !same(s.weight, weight));
    const intro = plan.reps.length === 2 && sets.length <= 2;
    const scheduled = same(plan.weight, weight);
    const goal = intro ? [5, 5] : linear ? fives() :
      scheduled && plan.reps.length === 3 ? plan.reps : [4, 4, 4];
    const missed = entry.training === 'missed';
    const hard = () => plan.misses && scheduled
      ? target(reduce(weight, 0.95, step), linear ? fives() : [4, 4, 4], 'Two tough sessions. Rebuild about 5% lighter.')
      : target(weight, goal, 'Repeat when rested. Stop before form breaks down.', 1);
    if (sets.length > 3 || reps.some((n) => n > 6)) return hold('For the plan to adjust, do 2 or 3 work sets of 4 to 6 reps.');
    if (missed) return scheduled ? hard() : hold('Missed a rep away from the target. Keep the original plan.');
    if (sets.length < goal.length) return hold('Finish the planned sets to update your target.');
    if (final.rpe == null) return hold('Rate the last work set to update your target.');

    if (mixed) {
      if (linear) return hold('Use the same weight for all work sets in Linear.');
      const tail = sets.slice(1);
      if (!tail.every((s) => same(s.weight, final.weight)) || reps.some((n) => n < 4)) {
        if (scheduled && (peak >= 9 || reps.some((n) => n < 4))) return hard();
        return hold('Repeat a consistent working weight before progressing.');
      }
      if (final.weight < weight) {
        if (final.rpe > ceiling) return scheduled ? hard() : hold('Repeat your previous target when rested.');
        return target(final.weight, intro ? [5, 5] : [4, 4, 4], 'Use the lighter finishing weight to rebuild.');
      }
      // A single heavier set is not enough to ratchet the baseline up.
      if (peak >= 9) return scheduled ? hard() : hold('Stay at the previous target.');
      if (intro && peak <= 7 && reps.every((n) => n >= 5))
        return target(weight, fives(), 'Add a third set at the starting weight. Confirm heavier work with two sets.');
      if (tail.length < 2 || peak > ceiling || !reps.every((n, i) => n >= goal[i]))
        return hold('Confirm the increase with two clean sets within your RPE limit.');
      return target(final.weight, tail.every((s) => s.reps >= 5) ? fives() : [4, 4, 4],
        'Two sets confirmed the new weight. Use it across all three sets.');
    }
    if (!scheduled && reps.some((n) => n < 4)) return hold('Use at least four reps to establish a new weight.');
    const met = goal.every((n, i) => reps[i] >= n);
    if (intro) {
      if (met && peak <= 7) return target(weight, fives(), 'Add a third set at this weight.');
      if (met && peak <= ceiling) return target(weight, [5, 5], 'Repeat two sets until both feel like RPE 7 or easier.');
      return target(reduce(weight, 0.95, step), [5, 5], 'Try a lighter starting weight.');
    }
    if (!met || peak >= 9) {
      if (!scheduled && plan.weight && weight > plan.weight) return hold('Keep the previous target after a difficult increase.');
      return hard();
    }
    if (peak > ceiling) return target(Math.min(weight, plan.weight || weight), goal, 'Repeat within your RPE limit.');
    const jump = step * increment;
    if (linear) return target(weight + jump, fives(), 'Three clean fives. Add one weight step.');
    const min = Math.min(...reps);
    if (min >= 5 && (peak <= 6 || (peak <= 7 && scheduled && plan.reps.length === 3)))
      return target(weight + jump, fives(), 'Comfortable fives. Add one step and keep five reps.');
    if (min === 6) return target(weight + jump, [4, 4, 4], 'All sixes complete. Add one step and reset to fours.');
    if (peak <= 7.5) return target(weight, reps.map((n) => Math.min(6, n + 1)), 'Add a rep to each set below six.');
    // At higher effort, build the shortest sets first instead of forcing load.
    const count = Math.min(2, 18 - reps.reduce((a, b) => a + b, 0));
    for (let i = 0; i < count; i++) reps[reps.indexOf(Math.min(...reps))]++;
    return target(weight, reps, count === 1 ? 'Add one rep at the same weight.' : 'Add two reps at the same weight.');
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
    for (let i = main.length - 1; i >= 0; i--) {
      plan = advance(plan, main[i], step, options);
      const pick = main[i].next;
      if (validPick(pick)) plan = { ...target(pick.weight, pick.reps.slice(), 'Your pick from last time.'), picked: main[i].date, coach: { weight: plan.weight, reps: plan.reps } };
    }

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
    plan.recovery = recent?.training === 'return' || latest?.training === 'form';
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
      if (!plan.weight) break;
      const rpe = plan.reps.length === 2 ? 6 : effort;
      const weight = plan.weight;
      rows.push({ weight, reps: plan.reps, rpe });
      const sets = plan.reps.map((reps) => ({ weight, reps, rpe }));
      plan = advance(plan, { training: 'main', sets }, step, options);
    }
    return rows;
  }

  const api = { methods, liveAdjustment, sessions, lifts, increments, ceilings, gaps, defaults, validSettings, supports, suggest, preview, reduce, validPick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitProgression = api;
})(typeof window !== 'undefined' ? window : globalThis);
