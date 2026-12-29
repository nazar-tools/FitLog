/* Fit Log milestones: medals for plates, reps, distances, days and habits.

   Nothing here is stored. app.js turns the saved data into the plain `log` below and
   evaluate() works every path out from it, the way Records are worked out. A step is
   earned on the first date something reached it; later corrections move or remove it.

   log = {
     today, kg, km, litres,
     lifts:   [{ id, name, barbell, std, cuts, goal, sets: [{ date, w, r, e1rm }] }],   w in lb
     reps:    [{ id, name, family, cuts, goal, sets: [{ date, r }] }],                  family pull | push | dip | other
     holds:   [{ id, name, goal, sets: [{ date, sec }] }],
     cardio:  [{ id, name, sport, distanceGoal, paceGoal, sessions: [{ date, mi, sec, tier }] }],
     workoutDays, weekTarget, firsts: [{ id, date }], areaDays: [{ date, areas }],
     weighins: [{ date, lb }] | null, weightGoal: { start, goal } | null,
     measureDates | null, sleep: [{ date, hours }] | null,
     water: [{ date, ml }] | null, waterGoal,
     food: [{ date, protein }] | null, proteinGoal,
     habits: [{ id, name, dates }], targets: [{ id, name, target, days: [{ date, value }] }],
     routines: [{ id, name, dates }],
     activity, backups, firstDate,
   } */
(function (root) {
  'use strict';

  const KG = 0.45359237;
  const KM = 1.609344;
  const DAY = 864e5;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const utc = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const addDays = (iso, n) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
  const weekStart = (iso) => addDays(iso, -((new Date(utc(iso)).getUTCDay() + 6) % 7));
  const fmtDay = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
  const nice = (x) => Math.round(x).toLocaleString('en-US');
  const short = (v) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1000 ? `${v / 1000}k` : `${v}`);
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
  const TIERS = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
  const TIER_SHORT = ['Beg', 'Nov', 'Int', 'Adv', 'Elite'];

  const CATS = [
    { id: 'lifts', name: 'Lifts', icon: 'barbell' },
    { id: 'bodyweight', name: 'Bodyweight', icon: 'biceps' },
    { id: 'days', name: 'Workout days', icon: 'calendar' },
    { id: 'cardio', name: 'Cardio', icon: 'footprints' },
    { id: 'body', name: 'Body', icon: 'scale' },
    { id: 'water', name: 'Water', icon: 'droplet' },
    { id: 'food', name: 'Food', icon: 'utensils' },
    { id: 'routine', name: 'Routine', icon: 'repeat' },
    { id: 'app', name: 'Across the app', icon: 'flame' },
  ];

  /* Event lists. An event is { date, value, detail }; a step is reached by the first
     event at or past it (at or under when lower is better). */
  function perDay(list, valueOf) {
    const days = new Map();
    list.forEach((x) => days.set(x.date, (days.get(x.date) || 0) + valueOf(x)));
    return [...days].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
  }
  function runningTotal(list) {
    let total = 0;
    return list.map((x) => ({ ...x, value: (total += x.value) }));
  }
  function countDates(dates) {
    return [...new Set(dates)].sort().map((date, i) => ({ date, value: i + 1 }));
  }
  function inARow(dates) {
    let run = 0;
    let prev = null;
    return [...new Set(dates)].sort().map((date) => {
      run = prev && daysBetween(prev, date) === 1 ? run + 1 : 1;
      prev = date;
      return { date, value: run };
    });
  }
  function weeksInARow(dates, need) {
    const weeks = new Map();
    [...new Set(dates)].sort().forEach((d) => weeks.set(weekStart(d), [...(weeks.get(weekStart(d)) || []), d]));
    const out = [];
    let run = 0;
    let prev = null;
    [...weeks.keys()].sort().forEach((wk) => {
      const days = weeks.get(wk);
      if (days.length < need) { run = 0; prev = wk; return; }
      run = prev && run > 0 && daysBetween(prev, wk) === 7 ? run + 1 : 1;
      prev = wk;
      out.push({ date: days[need - 1], value: run });
    });
    return out;
  }
  function monthsWith(dates) {
    const firstOf = new Map();
    [...new Set(dates)].sort().forEach((d) => { if (!firstOf.has(d.slice(0, 7))) firstOf.set(d.slice(0, 7), d); });
    return [...firstOf.values()].map((date, i) => ({ date, value: i + 1 }));
  }

  /* The catalogue. Each maker adds the paths one item earns; `loud` says how a new step
     is announced: sheet (the after-workout sheet), list (listed, or a quick note) or
     quiet (only on the Milestones page). */
  function build(log) {
    const paths = [];
    const add = (p) => paths.push({ loud: 'sheet', lower: false, ...p });
    const lbs = (lb) => (log.kg ? lb * KG : lb);
    const wUnit = log.kg ? 'kg' : 'lb';
    const fmtW = (lb) => `${Math.round(lbs(lb) * 10) / 10} ${wUnit}`;
    const dist = (mi) => (log.km ? mi * KM : mi);
    const dUnit = log.km ? 'km' : 'mi';
    const fmtD = (mi) => `${Math.round(dist(mi) * 100) / 100} ${dUnit}`;
    const steps = (list, label, title) => list.map((v, i) => ({ v, label: label(v, i), title: title(v, i) }));

    const PLATES = log.kg ? [60, 100, 140, 180, 220] : [135, 225, 315, 405, 495];
    const PLATE_NAMES = ['One plate', 'Two plates', 'Three plates', 'Four plates', 'Five plates'];
    const BODY = { bench: [1, 1.25, 1.5, 2], squat: [1, 1.5, 2, 2.5], deadlift: [1.5, 2, 2.5, 3], ohp: [0.5, 0.75, 1] };
    const BIG = ['bench', 'squat', 'deadlift', 'ohp'];

    log.lifts.forEach((x) => {
      const sets = x.sets;
      const at = { cat: 'lifts', ex: x.id, group: x.name };
      if (x.barbell) {
        const plates = PLATES.slice(0, x.std === 'ohp' ? 3 : BIG.includes(x.std) ? 5 : 3);
        add({
          ...at, key: `plates:${x.id}`, name: 'Plates', short: 'Plates',
          rule: `One done work rep at or above the weight, counting the bar. Warm-ups never count.`,
          steps: plates.map((v, i) => ({ v, label: `${v}`, title: PLATE_NAMES[i], plates: i + 1 })),
          events: sets.map((s) => ({ date: s.date, value: lbs(s.w), detail: `${fmtW(s.w)} × ${s.r}` })),
          fmt: (v) => `${Math.round(v * 10) / 10} ${wUnit}`,
        });
        const repPlates = plates.slice(0, x.std === 'ohp' ? 1 : 3);
        add({
          ...at, key: `platereps:${x.id}`, name: 'Reps at a plate', loud: 'list',
          rule: 'Once a plate is earned, a set of 5 and a set of 10 at that weight or more.',
          steps: repPlates.flatMap((p, i) => [5, 10].map((r) => ({ v: p * 1000 + r, plate: p, reps: r, label: `×${r}`, title: `${PLATE_NAMES[i]} × ${r}` }))),
          events: sets.flatMap((s) => repPlates.filter((p) => lbs(s.w) >= p).map((p) => ({ date: s.date, value: p * 1000 + s.r, plate: p, detail: `${fmtW(s.w)} × ${s.r}` }))),
          reach: (events, step) => events.find((e) => e.plate === step.plate && e.value >= step.v),
          noPct: true,
          visible: (status, events) => status.filter((st) => events.some((e) => e.plate === st.step.plate)),
          fmt: (v) => `× ${v % 1000}`,
        });
      }
      if (BODY[x.std] && log.weighins && log.weighins.length) {
        const bwOn = (date) => {
          const before = log.weighins.filter((m) => m.date <= date && daysBetween(m.date, date) <= 14);
          return before.length ? before[before.length - 1].lb : null;
        };
        add({
          ...at, key: `bodyweight:${x.id}`, name: 'Body weight',
          rule: 'A work set at that many times your body weight, from a weigh-in in the 14 days before. Without a recent weigh-in nothing is awarded.',
          steps: BODY[x.std].map((m) => ({ v: m, label: `${m}×`, title: `${m} × body weight` })),
          events: sets.map((s) => ({ s, bw: bwOn(s.date) })).filter((e) => e.bw)
            .map(({ s, bw }) => ({ date: s.date, value: s.w / bw, detail: `${fmtW(s.w)} × ${s.r} at ${fmtW(bw)}` })),
          fmt: (v) => `${(Math.round(v * 100) / 100).toFixed(2)} ×`,
        });
      }
      if (x.cuts) {
        add({
          ...at, key: `level:${x.id}`, name: 'Strength level', short: 'Level',
          rule: 'Each level on the lift page, from the same estimate: your best set of 10 reps or fewer, against your current body weight.',
          steps: TIERS.map((n, i) => ({ v: lbs(x.cuts[i]), label: TIER_SHORT[i], title: n, tier: i })),
          events: sets.filter((s) => s.e1rm).map((s) => ({ date: s.date, value: lbs(s.e1rm), detail: `est. ${fmtW(s.e1rm)} from ${fmtW(s.w)} × ${s.r}` })),
          fmt: (v) => `est. ${Math.round(v)} ${wUnit}`,
        });
      }
      if (x.goal) {
        add({
          ...at, key: `goal:${x.id}@${x.goal}`, name: 'Your goal', short: 'Goal',
          rule: 'A work set at the goal on this exercise. A new goal starts again.',
          steps: [{ v: lbs(x.goal), label: `${Math.round(lbs(x.goal))}`, title: `${fmtW(x.goal)} goal` }],
          events: sets.map((s) => ({ date: s.date, value: lbs(s.w), detail: `${fmtW(s.w)} × ${s.r}` })),
          fmt: (v) => `${Math.round(v * 10) / 10} ${wUnit}`,
        });
      }
      if (sets.length) {
        const first = Math.max(...sets.filter((s) => s.date === sets[0].date).map((s) => s.w));
        const ups = log.kg ? [10, 25, 50, 75] : [25, 50, 100, 150];
        add({
          ...at, key: `since:${x.id}`, name: 'Up since you started', loud: 'list',
          rule: 'Your heaviest work set against the heaviest from your first session.',
          steps: steps(ups, (v) => `+${v}`, (v) => `+${v} ${wUnit} since you started`),
          events: sets.map((s) => ({ date: s.date, value: lbs(s.w - first), detail: `${fmtW(s.w)}, from ${fmtW(first)} on ${fmtDay(sets[0].date)}` })),
          fmt: (v) => `+${Math.round(v)} ${wUnit}`,
        });
        add({
          ...at, key: `roll:${x.id}`, name: 'On a roll', loud: 'list',
          rule: 'Weeks in a row with a new best on this lift, by estimated one-rep max. A week without one ends the run.',
          steps: steps([3, 5, 10, 20], (v) => `${v}wk`, (v) => `New best ${v} weeks in a row`),
          events: (() => {
            const weeks = new Map();
            sets.forEach((s) => weeks.set(weekStart(s.date), [...(weeks.get(weekStart(s.date)) || []), s]));
            let record = 0;
            let run = 0;
            let prev = null;
            return [...weeks.keys()].sort().map((wk) => {
              const inWeek = weeks.get(wk);
              const top = inWeek.reduce((a, s) => ((s.e1rm || s.w) > (a.e1rm || a.w) ? s : a));
              const value = top.e1rm || top.w;
              const best = value > record + 0.01;
              run = best ? (prev && run > 0 && daysBetween(prev, wk) === 7 ? run + 1 : 1) : 0;
              if (best) record = value;
              prev = wk;
              return { date: top.date, value: run, detail: `est. ${fmtW(value)}` };
            });
          })(),
          fmt: (v) => `${v} weeks`,
        });
      }
    });

    const byStd = (std) => log.lifts.filter((x) => x.barbell && x.std === std);
    if (['bench', 'squat', 'deadlift'].every((std) => byStd(std).length)) {
      const top = {};
      const all = ['bench', 'squat', 'deadlift'].flatMap((std) => byStd(std).flatMap((x) => x.sets.map((s) => ({ ...s, std }))))
        .sort((a, b) => a.date.localeCompare(b.date));
      add({
        cat: 'lifts', group: 'All lifts', key: 'bigthree', name: 'Big three clubs', short: 'Club',
        rule: 'Your heaviest bench, squat and deadlift work sets added together, from any dates, not necessarily one day.',
        steps: (log.kg ? [250, 350, 450, 550] : [500, 750, 1000, 1200]).map((v) => ({ v, label: nice(v), title: `${nice(v)} ${wUnit} club` })),
        events: all.map((s) => {
          top[s.std] = Math.max(top[s.std] || 0, s.w);
          const ok = top.bench && top.squat && top.deadlift;
          return { date: s.date, value: ok ? lbs(top.bench + top.squat + top.deadlift) : 0, detail: ok ? `${nice(lbs(top.bench))} + ${nice(lbs(top.squat))} + ${nice(lbs(top.deadlift))}` : '' };
        }),
        parts: ['bench', 'squat', 'deadlift'].map((std) => {
          const sets = byStd(std).flatMap((x) => x.sets.map((s) => ({ ...s, name: x.name })));
          const best = sets.reduce((a, s) => (!a || s.w > a.w ? s : a), null);
          return best && { name: best.name, value: lbs(best.w), detail: `${fmtW(best.w)} × ${best.r}, ${fmtDay(best.date)}` };
        }),
        fmt: (v) => `${nice(v)} ${wUnit}`,
      });
    }
    const weighted = log.lifts.flatMap((x) => x.sets);
    if (weighted.length) {
      add({
        cat: 'lifts', group: 'All lifts', key: 'moved', name: 'Weight moved', loud: 'quiet',
        rule: 'Every weighted work set, weight × reps, added up since your first lift.',
        steps: steps(log.kg ? [5000, 25000, 50000, 100000, 250000, 500000] : [10000, 50000, 100000, 250000, 500000, 1000000], short, (v) => `${nice(v)} ${wUnit} moved`),
        events: runningTotal(perDay(weighted, (s) => lbs(s.w) * s.r)),
        fmt: (v) => `${nice(v)} ${wUnit}`,
      });
      add({
        cat: 'lifts', group: 'All lifts', key: 'session', name: 'Big session', loud: 'quiet',
        rule: 'One day\'s weighted work sets, weight × reps.',
        steps: steps(log.kg ? [2500, 5000, 7500, 10000] : [5000, 10000, 15000, 20000], short, (v) => `${nice(v)} ${wUnit} in one day`),
        events: perDay(weighted, (s) => lbs(s.w) * s.r).map((d) => ({ ...d, detail: `${nice(d.value)} ${wUnit}` })),
        fmt: (v) => `${nice(v)} ${wUnit}`,
      });
    }

    const ONE_SET = { pull: [1, 5, 10, 15, 20, 25], push: [10, 20, 30, 50, 75, 100], dip: [5, 10, 15, 20, 30], other: [10, 25, 50, 75, 100] };
    const ONE_DAY = { pull: [25, 50, 100, 200], push: [50, 100, 200, 300, 500], dip: [50, 100, 200], other: [50, 100, 200, 300] };
    log.reps.forEach((x) => {
      const at = { cat: 'bodyweight', ex: x.id, group: x.name };
      const noun = x.name.toLowerCase();
      add({
        ...at, key: `set:${x.id}`, name: 'One set',
        rule: 'Reps in one set, without added weight or assistance.',
        steps: steps(ONE_SET[x.family], (v) => `${v}`, (v) => (x.family === 'pull' && v === 1 ? `First ${noun.replace(/s$/, '')}` : `${v} in one set`)),
        events: x.sets.map((s) => ({ date: s.date, value: s.r, detail: `${s.r} reps` })),
        fmt: (v) => `${v} reps`,
      });
      add({
        ...at, key: `day:${x.id}`, name: 'One day',
        rule: 'Every set on one date added up, from Routine and Workout together.',
        steps: steps(ONE_DAY[x.family], (v) => `${v}`, (v) => `${v} in a day`),
        events: perDay(x.sets, (s) => s.r).map((d) => ({ ...d, detail: `${d.value} reps` })),
        fmt: (v) => `${v} reps`,
      });
      add({
        ...at, key: `reps:${x.id}`, name: 'All time', loud: 'list',
        rule: 'Every rep logged for this exercise.',
        steps: steps([100, 500, 1000, 2500, 5000, 10000], short, (v) => `${nice(v)} ${noun}`),
        events: runningTotal(perDay(x.sets, (s) => s.r)),
        fmt: (v) => `${nice(v)} reps`,
      });
      if (x.cuts) {
        add({
          ...at, key: `level:${x.id}`, name: 'Strength level', short: 'Level',
          rule: 'Each level on the exercise page, from your best set.',
          steps: TIERS.map((n, i) => ({ v: x.cuts[i], label: TIER_SHORT[i], title: n, tier: i })),
          events: x.sets.map((s) => ({ date: s.date, value: s.r, detail: `${s.r} reps` })),
          fmt: (v) => `${v} reps`,
        });
      }
      if (x.goal) {
        add({
          ...at, key: `goal:${x.id}@${x.goal}`, name: 'Your goal', short: 'Goal',
          rule: 'One set at the goal on this exercise. A new goal starts again.',
          steps: [{ v: x.goal, label: `${x.goal}`, title: `${x.goal} reps goal` }],
          events: x.sets.map((s) => ({ date: s.date, value: s.r, detail: `${s.r} reps` })),
          fmt: (v) => `${v} reps`,
        });
      }
      if (x.family === 'pull') {
        add({
          ...at, key: `tens:${x.id}`, name: 'Three sets of ten', loud: 'list',
          rule: 'A day with three sets of 10 or more. Shows up once you have a set of ten.',
          steps: steps([1, 10, 25], (v) => (v === 1 ? '3×10' : `${v}`), (v) => (v === 1 ? 'Three sets of ten' : `Three sets of ten, ${v} days`)),
          events: countDates(perDay(x.sets, (s) => (s.r >= 10 ? 1 : 0)).filter((d) => d.value >= 3).map((d) => d.date)),
          visible: (status) => (x.sets.some((s) => s.r >= 10) ? status : []),
          fmt: (v) => `${v} days`,
        });
      }
    });
    log.holds.forEach((x) => {
      const at = { cat: 'bodyweight', ex: x.id, group: x.name };
      add({
        ...at, key: `hold:${x.id}`, name: 'One hold',
        rule: 'One hold, timed.',
        steps: steps([30, 60, 90, 120, 180, 300], clock, (v) => `${clock(v)} hold`),
        events: x.sets.map((s) => ({ date: s.date, value: s.sec, detail: clock(s.sec) })),
        fmt: clock,
      });
      if (x.goal) {
        add({
          ...at, key: `goal:${x.id}@${x.goal}`, name: 'Your goal', short: 'Goal',
          rule: 'One hold at the goal on this exercise.',
          steps: [{ v: x.goal, label: clock(x.goal), title: `${clock(x.goal)} goal` }],
          events: x.sets.map((s) => ({ date: s.date, value: s.sec, detail: clock(s.sec) })),
          fmt: clock,
        });
      }
    });

    const DISTANCE = {
      run: log.km ? [[1 / KM, '1 km', 'First kilometre'], [3.107, '5K', 'First 5K'], [6.214, '10K', 'First 10K'], [9.321, '15K', '15K'], [13.109, 'Half', 'Half marathon'], [26.219, 'Full', 'Marathon']]
        : [[1, '1 mi', 'First mile'], [3.107, '5K', 'First 5K'], [6.214, '10K', 'First 10K'], [10, '10 mi', '10 miles'], [13.109, 'Half', 'Half marathon'], [26.219, 'Full', 'Marathon']],
      ride: (log.km ? [20, 40, 80, 160] : [10, 25, 50, 100]).map((v) => [log.km ? v / KM : v, `${v}`, `${v} ${dUnit} ride`]),
      walk: (log.km ? [5, 10, 20, 40] : [3, 5, 10, 20]).map((v) => [log.km ? v / KM : v, `${v}`, `${v} ${dUnit} in one go`]),
      swim: [[0.5 / KM, '500m', '500 m swim'], [1 / KM, '1 km', '1 km swim'], [1, '1 mi', 'One-mile swim'], [5 / KM, '5 km', '5 km swim']],
      row: [[2 / KM, '2k', '2,000 m row'], [5 / KM, '5k', '5,000 m row'], [10 / KM, '10k', '10,000 m row'], [21.0975 / KM, 'Half', 'Half marathon row']],
      other: (log.km ? [5, 10, 20, 40] : [3, 5, 10, 20]).map((v) => [log.km ? v / KM : v, `${v}`, `${v} ${dUnit} in one session`]),
    };
    log.cardio.forEach((x) => {
      const at = { cat: 'cardio', ex: x.id, group: x.name };
      const run = x.sport === 'run';
      const withDistance = x.sessions.filter((s) => s.mi > 0);
      if (withDistance.length || run) {
        add({
          ...at, key: `distance:${x.id}`, name: run ? 'Distance in one run' : 'Distance in one session',
          rule: `One logged ${run ? 'run' : 'session'} at least that long.`,
          steps: DISTANCE[x.sport].map(([v, label, title]) => ({ v, label, title })),
          events: withDistance.map((s) => ({ date: s.date, value: s.mi, detail: `${fmtD(s.mi)} in ${clock(s.sec)}` })),
          fmt: fmtD,
        });
        add({
          ...at, key: `total:${x.id}`, name: 'All time', loud: 'list',
          rule: `Every ${run ? 'run' : 'session'} added up.`,
          steps: steps(log.km ? [50, 100, 250, 500, 1000, 2000] : [25, 50, 100, 250, 500, 1000], (v) => `${v}`, (v) => `${nice(v)} ${dUnit}${run ? ' run' : ''}`)
            .map((st) => ({ ...st, v: log.km ? st.v / KM : st.v })),
          events: runningTotal(withDistance.map((s) => ({ date: s.date, value: s.mi }))),
          fmt: fmtD,
        });
      }
      add({
        ...at, key: `longest:${x.id}`, name: run ? 'Longest run' : 'Longest session', loud: 'list',
        rule: `Minutes in one ${run ? 'run' : 'session'}.`,
        steps: steps([30, 45, 60, 90, 120], (v) => `${v}m`, (v) => `${v} minutes`).map((st) => ({ ...st, v: st.v * 60 })),
        events: x.sessions.filter((s) => s.sec > 0).map((s) => ({ date: s.date, value: s.sec, detail: s.mi ? `${fmtD(s.mi)} in ${clock(s.sec)}` : clock(s.sec) })),
        fmt: (v) => `${Math.round(v / 60)} min`,
      });
      if (run) {
        const timed = withDistance.filter((s) => s.sec > 0);
        add({
          ...at, key: `week:${x.id}`, name: 'One week', loud: 'list',
          rule: 'Distance in one Monday-to-Sunday week.',
          steps: steps(log.km ? [15, 25, 30, 50, 65] : [10, 15, 20, 30, 40], (v) => `${v}`, (v) => `${v} ${dUnit} in a week`).map((st) => ({ ...st, v: log.km ? st.v / KM : st.v })),
          events: (() => {
            const weeks = new Map();
            return withDistance.map((s) => {
              weeks.set(weekStart(s.date), (weeks.get(weekStart(s.date)) || 0) + s.mi);
              return { date: s.date, value: weeks.get(weekStart(s.date)) };
            });
          })(),
          fmt: fmtD,
        });
        add({
          ...at, key: `pace:${x.id}`, name: log.km ? 'Kilometre pace' : 'Mile pace', lower: true,
          rule: `Average pace of a run at least a ${log.km ? 'kilometre' : 'mile'} long.`,
          steps: (log.km ? [420, 360, 330, 300, 270] : [600, 540, 480, 420, 360]).map((v) => ({ v, label: clock(v), title: `Under ${clock(v)} a ${dUnit}` })),
          events: timed.filter((s) => dist(s.mi) >= 1).map((s) => ({ date: s.date, value: s.sec / dist(s.mi), detail: `${clock(s.sec / dist(s.mi))} /${dUnit} over ${fmtD(s.mi)}` })),
          reach: (events, step) => events.find((e) => e.value < step.v),
          fmt: (v) => `${clock(v)} /${dUnit}`,
        });
        add({
          ...at, key: `fivek:${x.id}`, name: '5K time', lower: true,
          rule: 'A run of at least 5K, at its average pace. Shorter runs never count.',
          steps: [35, 30, 27, 25, 22, 20].map((m) => ({ v: m * 60, label: `${m}:00`, title: `5K under ${m}:00` })),
          events: timed.filter((s) => s.mi >= 3.106).map((s) => ({ date: s.date, value: (s.sec / s.mi) * 3.107, detail: `${clock((s.sec / s.mi) * 3.107)} over ${fmtD(s.mi)}` })),
          reach: (events, step) => events.find((e) => e.value < step.v),
          fmt: clock,
        });
        if (timed.some((s) => s.tier != null)) {
          add({
            ...at, key: `runlevel:${x.id}`, name: 'Running level', short: 'Level',
            rule: 'Each level on the run page, from a run between 1 mile and a marathon.',
            steps: TIERS.map((n, i) => ({ v: i, label: TIER_SHORT[i], title: `${n} runner`, tier: i })),
            events: timed.filter((s) => s.tier != null).map((s) => ({ date: s.date, value: s.tier, detail: `${fmtD(s.mi)} in ${clock(s.sec)}` })),
            noPct: true,
            fmt: (v) => TIERS[v],
          });
        }
      }
      if (x.distanceGoal || x.paceGoal) {
        const goals = [];
        if (x.distanceGoal) goals.push({ v: x.distanceGoal, label: `${Math.round(dist(x.distanceGoal) * 10) / 10}`, title: `${fmtD(x.distanceGoal)} goal`, kind: 'distance' });
        if (x.paceGoal) goals.push({ v: x.paceGoal, label: clock(log.km ? x.paceGoal / KM : x.paceGoal), title: `${clock(log.km ? x.paceGoal / KM : x.paceGoal)} /${dUnit} goal`, kind: 'pace' });
        add({
          ...at, key: `goal:${x.id}@${x.distanceGoal || 0}/${x.paceGoal || 0}`, name: 'Your goal', short: 'Goal',
          rule: 'The distance or pace goal on this exercise, each its own step.',
          steps: goals,
          events: withDistance.map((s) => ({ date: s.date, value: s.mi, pace: s.sec > 0 ? s.sec / s.mi : null, detail: `${fmtD(s.mi)} in ${clock(s.sec)}` })),
          reach: (events, step) => events.find((e) => (step.kind === 'pace' ? e.pace && e.pace <= step.v : e.value >= step.v)),
          noPct: true,
          fmt: fmtD,
        });
      }
    });

    if (log.workoutDays.length) {
      const days = log.workoutDays;
      const at = { cat: 'days', group: 'Workout days' };
      add({
        ...at, key: 'days', name: 'Workout days',
        rule: 'Dates with a lift, a bodyweight exercise or cardio, counted once. Routine items alone do not count.',
        steps: steps([1, 10, 25, 50, 100, 150, 250, 365, 500, 1000], (v) => `${v}`, (v) => (v === 1 ? 'First workout' : `${v} workout days`)),
        events: countDates(days),
        fmt: (v) => `${v} days`,
      });
      add({
        ...at, key: 'weeks', name: 'Weeks at your target',
        rule: `Weeks in a row, Monday to Sunday, that meet your workout days a week (${log.weekTarget} now). Dated on the day the week was met.`,
        steps: steps([4, 8, 12, 26, 52], (v) => `${v}`, (v) => `${v} weeks in a row at your target`),
        events: weeksInARow(days, log.weekTarget),
        fmt: (v) => `${v} weeks`,
      });
      const year = log.today.slice(0, 4);
      add({
        ...at, key: `year:${year}`, name: `This year`, loud: 'list',
        rule: 'Workout days in this calendar year. Starts again each January.',
        steps: steps([25, 50, 100, 150, 200], (v) => `${v}`, (v) => `${v} workout days in ${year}`),
        events: countDates(days.filter((d) => d.startsWith(year))),
        fmt: (v) => `${v} days`,
      });
      add({
        ...at, key: 'months', name: 'Months in a row', loud: 'list',
        rule: 'Calendar months in a row with at least 8 workout days.',
        steps: steps([3, 6, 12, 24], (v) => `${v}`, (v) => `${v} months in a row`),
        events: (() => {
          const months = new Map();
          [...new Set(days)].sort().forEach((d) => months.set(d.slice(0, 7), [...(months.get(d.slice(0, 7)) || []), d]));
          const out = [];
          let run = 0;
          let prev = null;
          [...months.keys()].sort().forEach((m) => {
            const ds = months.get(m);
            if (ds.length < 8) { run = 0; prev = m; return; }
            const next = prev && new Date(Date.UTC(+prev.slice(0, 4), +prev.slice(5, 7), 1)).toISOString().slice(0, 7);
            run = next === m && run > 0 ? run + 1 : 1;
            prev = m;
            out.push({ date: ds[7], value: run });
          });
          return out;
        })(),
        fmt: (v) => `${v} months`,
      });
      add({
        ...at, key: 'tried', name: 'Exercises tried', loud: 'quiet',
        rule: 'Different exercises logged at least once. Each equipment counts apart.',
        steps: steps([5, 10, 25, 50, 100], (v) => `${v}`, (v) => `${v} exercises tried`),
        events: log.firsts.slice().sort((a, b) => a.date.localeCompare(b.date)).map((f, i) => ({ date: f.date, value: i + 1 })),
        fmt: (v) => `${v} exercises`,
      });
      add({
        ...at, key: 'everyarea', name: 'Every area in a week', loud: 'list',
        rule: 'Weeks where chest, back, legs, shoulders, arms and core each got a set.',
        steps: steps([1, 4, 12, 26], (v) => `${v}`, (v) => (v === 1 ? 'Every area in one week' : `Every area in a week, ${v} times`)),
        events: (() => {
          const weeks = new Map();
          log.areaDays.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach((d) => {
            const wk = weeks.get(weekStart(d.date)) || { areas: new Set(), done: null };
            d.areas.forEach((a) => wk.areas.add(a));
            if (!wk.done && wk.areas.size >= 6) wk.done = d.date;
            weeks.set(weekStart(d.date), wk);
          });
          return countDates([...weeks.values()].filter((w) => w.done).map((w) => w.done));
        })(),
        fmt: (v) => `${v} weeks`,
      });
    }

    if (log.weighins) {
      const at = { cat: 'body', group: 'Weight' };
      const g = log.weightGoal;
      if (g && g.start !== g.goal) {
        const share = (lb) => (g.start - lb) / (g.start - g.goal);
        const reached = log.weighins.find((m) => share(m.lb) >= 1);
        add({
          ...at, key: `weightgoal:${g.goal}`, name: 'Your weight goal', short: 'Goal',
          rule: 'A quarter, half and three quarters of the way from your first weigh-in to your goal, then the goal. Weigh-ins only.',
          steps: [0.25, 0.5, 0.75, 1].map((f) => ({ v: f, label: { 0.25: '¼', 0.5: '½', 0.75: '¾', 1: 'Goal' }[f], title: f === 1 ? 'Weight goal reached' : f === 0.5 ? 'Halfway to your weight goal' : `${f === 0.25 ? 'A quarter' : 'Three quarters'} of the way` })),
          events: log.weighins.map((m) => ({ date: m.date, value: share(m.lb), detail: fmtW(m.lb) })),
          fmt: (v) => `${Math.max(0, Math.round(v * 100))}%`,
        });
        if (reached) {
          add({
            ...at, key: `steady:${g.goal}`, name: 'Holding steady', loud: 'list',
            rule: `After reaching your goal, weeks in a row with every weigh-in within ${log.kg ? '1 kg' : '2 lb'} of it.`,
            steps: steps([4, 8, 12, 26], (v) => `${v}wk`, (v) => `${v} weeks at your goal`),
            events: (() => {
              const weeks = new Map();
              log.weighins.filter((m) => m.date > reached.date).forEach((m) => weeks.set(weekStart(m.date), [...(weeks.get(weekStart(m.date)) || []), m]));
              let run = 0;
              let prev = null;
              return [...weeks.keys()].sort().map((wk) => {
                const ok = weeks.get(wk).every((m) => Math.abs(m.lb - g.goal) <= 2.2);
                run = ok ? (prev && run > 0 && daysBetween(prev, wk) === 7 ? run + 1 : 1) : 0;
                prev = wk;
                return { date: weeks.get(wk).slice(-1)[0].date, value: run };
              });
            })(),
            fmt: (v) => `${v} weeks`,
          });
        }
      }
      if (log.weighins.length) {
        add({
          ...at, key: 'weighweeks', name: 'Weigh-in weeks', loud: 'list',
          rule: 'Weeks with at least one weigh-in.',
          steps: steps([4, 12, 26, 52], (v) => `${v}`, (v) => `${v} weeks of weigh-ins`),
          events: (() => {
            const seen = new Set();
            return log.weighins.filter((m) => !seen.has(weekStart(m.date)) && seen.add(weekStart(m.date))).map((m, i) => ({ date: m.date, value: i + 1 }));
          })(),
          fmt: (v) => `${v} weeks`,
        });
      }
    }
    if (log.measureDates && log.measureDates.length) {
      add({
        cat: 'body', group: 'Measurements', key: 'measure', name: 'Months measured', loud: 'list',
        rule: 'Months with at least one body measurement, like waist or arms. Only the habit, never the size.',
        steps: steps([3, 6, 12, 24], (v) => `${v}`, (v) => `${v} months of measurements`),
        events: monthsWith(log.measureDates),
        fmt: (v) => `${v} months`,
      });
    }
    if (log.sleep) {
      add({
        cat: 'body', group: 'Sleep', key: 'sleep', name: 'Seven hours', loud: 'list',
        rule: 'Nights of 7 hours or more.',
        steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `${v} nights of 7 hours`),
        events: countDates(log.sleep.filter((n) => n.hours >= 7).map((n) => n.date)),
        fmt: (v) => `${v} nights`,
      });
    }

    if (log.water && log.waterGoal) {
      const days = perDay(log.water, (w) => w.ml).filter((d) => d.value >= log.waterGoal).map((d) => d.date);
      const at = { cat: 'water', group: 'Water' };
      add({
        ...at, key: 'water', name: 'Goal met', loud: 'list',
        rule: 'Days your water goal was met.',
        steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `Water goal met on ${v} days`),
        events: countDates(days),
        fmt: (v) => `${v} days`,
      });
      add({
        ...at, key: 'waterrow', name: 'In a row', loud: 'list',
        rule: 'Days in a row at your water goal.',
        steps: steps([3, 7, 14, 30, 100], (v) => `${v}`, (v) => `${v} days in a row at your water goal`),
        events: inARow(days),
        fmt: (v) => `${v} days`,
      });
      const gal = 3785.411784;
      add({
        ...at, key: 'watertotal', name: 'All time', loud: 'quiet',
        rule: 'All the water you logged.',
        steps: log.litres ? steps([50, 100, 250, 500, 1000], (v) => `${v}L`, (v) => `${nice(v)} litres of water`).map((st) => ({ ...st, v: st.v * 1000 }))
          : steps([25, 50, 100, 250], (v) => `${v}`, (v) => `${v} gallons of water`).map((st) => ({ ...st, v: st.v * gal })),
        events: runningTotal(perDay(log.water, (w) => w.ml)),
        fmt: (v) => (log.litres ? `${nice(v / 1000)} L` : `${nice(v / gal)} gal`),
      });
    }

    if (log.food && log.food.length) {
      const dates = log.food.map((f) => f.date);
      const at = { cat: 'food', group: 'Food' };
      add({
        ...at, key: 'food', name: 'Days logged', loud: 'list',
        rule: 'Days with any food logged. Never for eating less.',
        steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `Food logged on ${v} days`),
        events: countDates(dates),
        fmt: (v) => `${v} days`,
      });
      add({
        ...at, key: 'foodrow', name: 'In a row', loud: 'list',
        rule: 'Days in a row with food logged.',
        steps: steps([7, 14, 30, 100], (v) => `${v}`, (v) => `Food logged ${v} days in a row`),
        events: inARow(dates),
        fmt: (v) => `${v} days`,
      });
      if (log.proteinGoal) {
        add({
          ...at, key: 'protein', name: 'Protein target', loud: 'list',
          rule: 'Days your protein target was met.',
          steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `Protein target met on ${v} days`),
          events: countDates(perDay(log.food, (f) => f.protein || 0).filter((d) => d.value >= log.proteinGoal).map((d) => d.date)),
          fmt: (v) => `${v} days`,
        });
      }
    }

    log.habits.forEach((h) => {
      const at = { cat: 'routine', ex: h.id, group: h.name };
      add({
        ...at, key: `habit:${h.id}`, name: 'Days done', loud: 'list',
        rule: 'Days the habit was done.',
        steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `${h.name}, ${v} days`),
        events: countDates(h.dates),
        fmt: (v) => `${v} days`,
      });
      add({
        ...at, key: `habitrow:${h.id}`, name: 'In a row', loud: 'list',
        rule: 'Days in a row.',
        steps: steps([7, 14, 30, 100], (v) => `${v}`, (v) => `${h.name}, ${v} days in a row`),
        events: inARow(h.dates),
        fmt: (v) => `${v} days`,
      });
    });
    log.targets.forEach((t) => add({
      cat: 'routine', ex: t.id, group: t.name, key: `target:${t.id}`, name: 'Target met', loud: 'list',
      rule: `Days the daily target of ${t.target} was met.`,
      steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `${t.name} target met on ${v} days`),
      events: countDates(t.days.filter((d) => d.value >= t.target).map((d) => d.date)),
      fmt: (v) => `${v} days`,
    }));
    log.routines.forEach((r) => add({
      cat: 'routine', ex: r.id, group: r.name, key: `routine:${r.id}`, name: 'Routines finished', loud: 'list',
      rule: 'Times every item in the routine was ticked.',
      steps: steps([10, 25, 50, 100], (v) => `${v}`, (v) => `${r.name}, ${v} times`),
      events: countDates(r.dates),
      fmt: (v) => `${v} times`,
    }));

    if (log.activity.length) {
      const at = { cat: 'app', group: 'Fit Log' };
      add({
        ...at, key: 'streak', name: 'Best day streak', loud: 'list',
        rule: 'The Home streak: days in a row with anything logged. A rest day with water or a habit keeps it.',
        steps: steps([7, 30, 100, 365], (v) => `${v}`, (v) => `${v}-day streak`),
        events: inARow(log.activity),
        fmt: (v) => `${v} days`,
      });
      add({
        ...at, key: 'backup', name: 'Backups', loud: 'list',
        rule: 'Your first backup, then months with one. Fit Log keeps everything on this phone, so this one protects the others.',
        steps: steps([1, 3, 6, 12], (v) => (v === 1 ? '1st' : `${v}mo`), (v) => (v === 1 ? 'First backup' : `Backed up in ${v} months`)),
        events: monthsWith(log.backups),
        fmt: (v) => `${v} months`,
      });
      if (log.firstDate) {
        const span = Math.max(0, daysBetween(log.firstDate, log.today));
        add({
          ...at, key: 'time', name: 'Time with Fit Log', loud: 'quiet',
          rule: 'Time since your first entry.',
          steps: [30, 100, 365, 730, 1095].map((v) => ({ v, label: v >= 365 ? `${v / 365}yr` : `${v}d`, title: v >= 365 ? `${v / 365} year${v > 365 ? 's' : ''} with Fit Log` : `${v} days with Fit Log` })),
          events: [30, 100, 365, 730, 1095].filter((v) => v <= span).map((v) => ({ date: addDays(log.firstDate, v), value: v })),
          fmt: (v) => `${v} days`,
        });
      }
    }
    return paths;
  }

  // Each path worked out: per step the date and entry that reached it, the best so far,
  // the next step and how far along it is.
  function evaluate(log) {
    return build(log).map((p) => {
      const events = p.events.filter((e) => e.date <= log.today);
      let status = p.steps.map((step) => {
        const hit = (p.reach ? p.reach(events, step) : events.find((e) => (p.lower ? e.value <= step.v : e.value >= step.v))) || null;
        return { step, key: `${p.key}@${step.v}`, hit, date: hit ? hit.date : null, detail: (hit && hit.detail) || '' };
      });
      if (p.visible) status = p.visible(status, events);
      const best = events.length ? events.reduce((a, e) => ((p.lower ? e.value < a.value : e.value > a.value) ? e : a)) : null;
      const at = status.findIndex((s) => !s.hit);
      const next = at < 0 ? null : status[at];
      let pct = 0;
      if (next && best && !p.noPct) {
        const from = at > 0 ? status[at - 1].step.v : p.lower ? next.step.v * 1.25 : 0;
        const span = next.step.v - from;
        pct = span ? Math.max(0, Math.min(99, Math.floor(((best.value - from) / span) * 100))) : 0;
      }
      const path = { ...p };
      delete path.events;
      return { path, status, best, next, pct, earned: status.filter((s) => s.hit) };
    }).filter((r) => r.status.length);
  }

  const api = { CATS, TIERS, evaluate, addDays, daysBetween, weekStart, fmtDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitMilestones = api;
})(typeof window !== 'undefined' ? window : globalThis);
