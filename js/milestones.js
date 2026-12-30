/* Fit Log milestones: a short list of medals worth being proud of.

   Only the moves below earn medals: the barbell bench, squat, deadlift and overhead press, the
   main bodyweight moves and holds, measured runs, rides, swims, rows and hikes, long runs of
   training, and the goals you set yourself. Everything else keeps its records and charts.
   Nothing is stored here: milestone-watch.js turns the saved data into the plain `log` below
   and evaluate() works each path out from it. A step is earned on the first date something
   reached it; later corrections move or remove it.

   log = {
     today, kg, km,
     lifts:   [{ id, name, sub, lift, sets: [{ date, entry, w, r }] }]          lift: bench | squat | deadlift | ohp, w in lb
     moves:   [{ id, name, sub, move, sets: [{ date, entry, r }] }]            unassisted, no added weight
     weighted:[{ id, name, sub, move, sets: [{ date, entry, w, r }] }]         added weight in lb
     holds:   [{ id, name, sub, move, sets: [{ date, entry, sec }] }]
     cardio:  [{ id, name, sub, sport, sessions: [{ date, entry, mi, sec }] }]  sport: run | ride | swim | row | hike
     run:     { rank } | null                                                  the 5K rank for every running exercise together
     cardioTime: [{ date, entry, sec }] | null                                every cardio session, indoor ones too; null when cardio is off
     missing: [{ kind, what, ids }]                                           main paths not started yet (kind: lift | move | run)
     goals:   [{ key, id, name, sub, unit, lower, goal, earned: [{ v, date }], events: [{ date, entry, value, detail }] }]
     weighins: [{ date, lb }] | null, weightGoal: { start, goal } | null,
     workoutDays, weekTarget, activity,
   }
   A lift, move or the run can carry `rank`: { events: [{ date, entry, value: level 0-5, detail }],
   now: { level, pct, gap }, rule }, worked out from the strength and running tables. */
(function (root) {
  'use strict';

  const KG = 0.45359237;
  const KM = 1.609344;
  const DAY = 864e5;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // A measured 5 km is 3.10686 mi; a step is met a hair short of the line so an exact
  // distance never misses on rounding.
  const SLACK = 0.995;

  const utc = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const addDays = (iso, n) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
  const weekStart = (iso) => addDays(iso, -((new Date(utc(iso)).getUTCDay() + 6) % 7));
  const fmtDay = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;
  const nice = (x) => Math.round(x).toLocaleString('en-US');
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

  const SECTIONS = [
    { id: 'strength', name: 'Strength', icon: 'barbell' },
    { id: 'bodyweight', name: 'Bodyweight', icon: 'biceps' },
    { id: 'cardio', name: 'Cardio', icon: 'footprints' },
    { id: 'goals', name: 'Your goals', icon: 'target' },
    { id: 'consistency', name: 'Consistency', icon: 'calendar' },
  ];

  const PLATES = {
    bench: { lb: [135, 225, 315], kg: [60, 100, 140], first: 1 },
    squat: { lb: [225, 315, 405], kg: [100, 140, 180], first: 2 },
    deadlift: { lb: [315, 405, 495], kg: [140, 180, 220], first: 3 },
    ohp: { lb: [135, 225], kg: [60, 100], first: 1 },
  };
  const PLATE_WORDS = ['One plate', 'Two plates', 'Three plates', 'Four plates', 'Five plates'];
  const BODY = { bench: [1, 1.5], squat: [1.5, 2], deadlift: [2, 2.5], ohp: [1] };
  const VERB = { bench: 'Bench', squat: 'Squat', deadlift: 'Deadlift', ohp: 'Press' };
  const MOVES = {
    pull: { noun: 'pull-up', set: [1, 10, 20, 30], day: [50, 100, 250, 500] },
    chin: { noun: 'chin-up', set: [1, 10, 20, 30], day: [50, 100, 250, 500] },
    push: { noun: 'push-up', set: [25, 50, 75, 100], day: [100, 250, 500] },
    dip: { noun: 'dip', set: [10, 20, 30, 40], day: [100, 250] },
    ringdip: { noun: 'ring dip', set: [1, 10, 20] },
    muscleup: { noun: 'muscle-up', set: [1, 5, 10] },
    hspu: { noun: 'handstand push-up', set: [1, 5, 10] },
  };
  const WEIGHTED = { pull: { lb: [25, 45, 90], kg: [10, 20, 40] }, dip: { lb: [45, 90], kg: [20, 40] } };
  const HOLDS = { plank: [60, 180, 300], handstand: [10, 30, 60], lever: [5, 10, 20] };
  const RUN = [[3.10686, '5K', 'First 5K'], [6.21371, '10K', 'First 10K'], [13.1094, 'Half', 'First half marathon'], [26.2188, 'Full', 'First marathon']];
  const DISTANCE = {
    ride: { mi: [25, 50, 100], name: 'ride' },
    swim: { mi: [1 / KM, 1, 5 / KM], name: 'swim', labels: ['1 km', '1 mi', '5 km'] },
    row: { mi: [2 / KM, 5 / KM, 10 / KM, 21.0975 / KM], name: 'row', labels: ['2k', '5k', '10k', 'Half'] },
    hike: { mi: [10, 15, 20], name: 'hike' },
  };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const LEVELS = ['Untrained', 'Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
  const LIFT_NAMES = { bench: 'Bench Press', squat: 'Squat', deadlift: 'Deadlift', ohp: 'Overhead Press' };
  const MOVE_NAMES = { pull: 'Pull-ups', push: 'Push-ups', dip: 'Dips' };
  // The WHO's weekly minimum of moderate activity, in seconds.
  const ACTIVE_WEEK = 150 * 60;

  function perDay(list, valueOf) {
    const days = new Map();
    list.forEach((x) => {
      const d = days.get(x.date) || { date: x.date, value: 0, entry: x.entry };
      d.value += valueOf(x);
      days.set(x.date, d);
    });
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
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

  // Weeks that reached the weekly minimum, counted in order; dated the day the week got there.
  function activeWeeks(sessions) {
    const weeks = new Map();
    sessions.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach((x) => {
      const w = weeks.get(weekStart(x.date)) || { sec: 0, date: null, entry: null };
      w.sec += x.sec;
      if (!w.date && w.sec >= ACTIVE_WEEK) Object.assign(w, { date: x.date, entry: x.entry });
      weeks.set(weekStart(x.date), w);
    });
    return [...weeks.values()].filter((w) => w.date).sort((a, b) => a.date.localeCompare(b.date))
      .map((w, i) => ({ date: w.date, entry: w.entry, value: i + 1, detail: `${Math.round(w.sec / 60)} min that week` }));
  }

  /* The catalogue. Step ids never depend on the unit shown, so switching lb and kg changes
     no medal. `rank` orders a celebration from the smaller medal to the bigger one. */
  function build(log) {
    const paths = [];
    const add = (p) => paths.push({ lower: false, rank: 2, ...p });
    const unit = log.kg ? 'kg' : 'lb';
    const disp = (lb) => (log.kg ? lb * KG : lb);
    const fmtW = (lb) => `${Math.round(disp(lb) * 10) / 10} ${unit}`;
    const dUnit = log.km ? 'km' : 'mi';
    const fmtD = (mi) => `${Math.round((log.km ? mi * KM : mi) * 100) / 100} ${dUnit}`;
    const at = (x, section) => ({ section, ex: x.id, exs: x.ids || [x.id], group: x.name, sub: x.sub || '' });
    const plateSteps = (lift) => {
      const ladder = PLATES[lift];
      const shown = log.kg ? ladder.kg : ladder.lb;
      return ladder.lb.map((lb, i) => ({ id: `p${lb}`, v: log.kg ? shown[i] / KG : lb, label: `${shown[i]}`, title: PLATE_WORDS[ladder.first - 1 + i] }));
    };
    const setSteps = (m) => m.set.map((v) => ({ id: `r${v}`, v, label: `${v}`, title: v === 1 ? `First ${m.noun}` : `${v} ${m.noun}s in one set` }));
    const runSteps = () => RUN.map(([v, label, title]) => ({ id: label.toLowerCase(), v, label, title }));
    const RULE = {
      plates: 'A completed work set at or over the weight, counting the bar. Warm-ups and light practice never count.',
      set: 'Reps in one set, without added weight or assistance.',
      run: 'One run at least that long, outdoors or on a treadmill.',
    };
    // A new rank is the bigger news of a workout, so it comes last in the sheet.
    const rankPath = (where, key, rank) => add({
      ...where, key: `rank:${key}`, name: 'Rank', rank: 9, rankPath: true, rule: rank.rule, now: rank.now, pctNow: rank.now.pct,
      steps: [2, 3, 4, 5].map((v) => ({ id: `l${v}`, v, label: LEVELS[v], title: LEVELS[v] })),
      events: rank.events,
      fmt: (v) => LEVELS[Math.round(v)],
    });

    log.lifts.forEach((x) => {
      add({
        ...at(x, 'strength'), key: `plates:${x.id}`, name: 'Plates', rank: 3, rule: RULE.plates, steps: plateSteps(x.lift),
        events: x.sets.map((s) => ({ date: s.date, entry: s.entry, value: s.w, detail: `${fmtW(s.w)} × ${s.r}` })),
        fmt: fmtW,
      });
      if (x.rank) rankPath(at(x, 'strength'), x.id, x.rank);
      if (log.weighins && log.weighins.length) {
        const bwOn = (date) => {
          const before = log.weighins.filter((m) => m.date <= date && daysBetween(m.date, date) <= 14);
          return before.length ? before[before.length - 1].lb : null;
        };
        add({
          ...at(x, 'strength'), key: `bodyweight:${x.id}`, name: 'Body weight', rank: 3,
          rule: 'A completed work set at that many times your body weight, from a weigh-in in the 14 days before. Without a recent weigh-in nothing is awarded.',
          steps: BODY[x.lift].map((m) => ({ id: `x${m}`, v: m, label: `${m}×`, title: m === 1 ? `${VERB[x.lift]} your body weight` : `${VERB[x.lift]} ${m} × body weight` })),
          events: x.sets.map((s) => ({ s, bw: bwOn(s.date) })).filter((e) => e.bw)
            .map(({ s, bw }) => ({ date: s.date, entry: s.entry, value: s.w / bw, detail: `${fmtW(s.w)} × ${s.r} at ${fmtW(bw)} body weight` })),
          fmt: (v) => `${(Math.round(v * 100) / 100).toFixed(2)} × body weight`,
        });
      }
    });

    const of = (lift) => log.lifts.filter((x) => x.lift === lift);
    if (['bench', 'squat', 'deadlift'].every((l) => of(l).length)) {
      const sets = ['bench', 'squat', 'deadlift'].flatMap((l) => of(l).flatMap((x) => x.sets.map((s) => ({ ...s, lift: l, name: x.name }))))
        .sort((a, b) => a.date.localeCompare(b.date));
      const exs = ['bench', 'squat', 'deadlift'].flatMap((l) => of(l).map((x) => x.id));
      const need = log.kg ? { bench: 100, squat: 140, deadlift: 180 } : { bench: 225, squat: 315, deadlift: 405 };
      const top = {};
      add({
        section: 'strength', exs, group: 'Bench, squat and deadlift', sub: '', key: 'twothreefour', name: 'Two, three, four', rank: 4,
        rule: `A ${need.bench} ${unit} bench, a ${need.squat} ${unit} squat and a ${need.deadlift} ${unit} deadlift, each on any day.`,
        steps: [{ id: 'all', v: 3, label: '2·3·4', title: 'Two, three, four' }],
        events: sets.map((s) => {
          top[s.lift] = Math.max(top[s.lift] || 0, s.w);
          const met = ['bench', 'squat', 'deadlift'].filter((l) => disp(top[l] || 0) >= need[l] * 0.9999).length;
          return { date: s.date, entry: s.entry, value: met, detail: `${s.name} ${fmtW(s.w)} × ${s.r}` };
        }),
        parts: ['bench', 'squat', 'deadlift'].map((l) => {
          const best = sets.filter((s) => s.lift === l).reduce((a, s) => (!a || s.w > a.w ? s : a), null);
          return { name: best ? best.name : l, need: `${need[l]} ${unit}`, best: best ? `${fmtW(best.w)} × ${best.r}, ${fmtDay(best.date)}` : 'Not logged yet', done: !!best && disp(best.w) >= need[l] * 0.9999 };
        }),
        fmt: (v) => `${v} of 3 lifts`,
        noPct: true,
      });
      const days = new Map();
      sets.forEach((s) => {
        const d = days.get(s.date) || { date: s.date, entry: s.entry, top: {} };
        d.top[s.lift] = Math.max(d.top[s.lift] || 0, s.w);
        days.set(s.date, d);
      });
      const clubs = log.kg ? [450, 550, 680] : [1000, 1200, 1500];
      add({
        section: 'strength', exs, group: 'Bench, squat and deadlift', sub: '', key: 'clubs', name: 'Clubs', rank: 5,
        rule: 'Your heaviest bench, squat and deadlift work sets added together, all three on the same day.',
        steps: [1000, 1200, 1500].map((lb, i) => ({ id: `c${lb}`, v: log.kg ? clubs[i] / KG : lb, label: nice(clubs[i]), title: `${nice(clubs[i])} ${unit} club` })),
        events: [...days.values()].filter((d) => d.top.bench && d.top.squat && d.top.deadlift).map((d) => {
          const sum = d.top.bench + d.top.squat + d.top.deadlift;
          return { date: d.date, entry: d.entry, value: sum, detail: `${nice(disp(d.top.bench))} + ${nice(disp(d.top.squat))} + ${nice(disp(d.top.deadlift))} = ${fmtW(sum)}` };
        }),
        fmt: fmtW,
      });
    }

    log.moves.forEach((x) => {
      const m = MOVES[x.move];
      add({
        ...at(x, 'bodyweight'), key: `set:${x.id}`, name: 'One set', rule: RULE.set, steps: setSteps(m),
        events: x.sets.map((s) => ({ date: s.date, entry: s.entry, value: s.r, detail: plural(s.r, 'rep') })),
        fmt: (v) => plural(v, 'rep'),
      });
      if (m.day) {
        add({
          ...at(x, 'bodyweight'), key: `day:${x.id}`, name: 'One day',
          rule: 'Every set on one date added up, Routine and Workout together.',
          steps: m.day.map((v) => ({ id: `d${v}`, v, label: `${v}`, title: `${v} ${m.noun}s in a day` })),
          events: perDay(x.sets, (s) => s.r).map((d) => ({ ...d, detail: plural(d.value, 'rep') })),
          fmt: (v) => plural(v, 'rep'),
        });
      }
      if (x.rank) rankPath(at(x, 'bodyweight'), x.id, x.rank);
    });
    log.weighted.forEach((x) => {
      const shown = WEIGHTED[x.move][unit];
      add({
        ...at(x, 'bodyweight'), key: `weighted:${x.id}`, name: 'Weighted', rank: 3,
        rule: 'One rep or more with that much added weight.',
        steps: WEIGHTED[x.move].lb.map((lb, i) => ({ id: `w${lb}`, v: log.kg ? shown[i] / KG : lb, label: `+${shown[i]}`, title: `${MOVES[x.move].noun[0].toUpperCase()}${MOVES[x.move].noun.slice(1)} with +${shown[i]} ${unit}` })),
        events: x.sets.map((s) => ({ date: s.date, entry: s.entry, value: s.w, detail: `+${fmtW(s.w)} × ${s.r}` })),
        fmt: (v) => `+${fmtW(v)}`,
      });
    });
    log.holds.forEach((x) => {
      const what = { plank: 'plank', handstand: 'handstand', lever: 'front lever' }[x.move];
      add({
        ...at(x, 'bodyweight'), key: `hold:${x.id}`, name: 'One hold',
        rule: 'One hold, timed.',
        steps: HOLDS[x.move].map((v) => ({ id: `h${v}`, v, label: clock(v), title: `${clock(v)} ${what}` })),
        events: x.sets.map((s) => ({ date: s.date, entry: s.entry, value: s.sec, detail: clock(s.sec) })),
        fmt: clock,
      });
    });

    const runs = log.cardio.filter((x) => x.sport === 'run');
    if (runs.length) {
      const sessions = runs.flatMap((x) => x.sessions).filter((s) => s.mi > 0).sort((a, b) => a.date.localeCompare(b.date));
      const run = { section: 'cardio', ex: runs[0].id, exs: runs.map((x) => x.id), group: 'Running', sub: runs.length > 1 ? 'Outdoors and treadmill' : '' };
      add({
        ...run, key: 'run:distance', name: 'Distance', rank: 3, rule: RULE.run, steps: runSteps(),
        events: sessions.map((s) => ({ date: s.date, entry: s.entry, value: s.mi / SLACK, detail: s.sec ? `${fmtD(s.mi)} in ${clock(s.sec)}` : fmtD(s.mi) })),
        fmt: (v) => fmtD(v * SLACK),
      });
      const timed = sessions.filter((s) => s.sec > 0);
      if (timed.some((s) => s.mi >= 3.10686 * SLACK)) {
        add({
          ...run, key: 'run:5k', name: '5K time', lower: true,
          rule: 'A run of 5K or longer, at its average pace.',
          steps: [30, 25, 20].map((m) => ({ id: `t${m}`, v: m * 60, label: `${m}:00`, title: `5K under ${m} minutes` })),
          events: timed.filter((s) => s.mi >= 3.10686 * SLACK).map((s) => ({ date: s.date, entry: s.entry, value: (s.sec / s.mi) * 3.10686, detail: `${clock((s.sec / s.mi) * 3.10686)} pace over ${fmtD(s.mi)}` })),
          reach: (events, step) => events.find((e) => e.value < step.v),
          fmt: clock,
        });
      }
      if (timed.some((s) => s.mi >= SLACK)) {
        add({
          ...run, key: 'run:mile', name: 'Mile pace', lower: true,
          rule: 'A run of a mile or longer, at its average pace.',
          steps: [8, 7, 6].map((m) => ({ id: `m${m}`, v: m * 60, label: `${m}:00`, title: `Under ${m} minutes a mile` })),
          events: timed.filter((s) => s.mi >= SLACK).map((s) => ({ date: s.date, entry: s.entry, value: s.sec / s.mi, detail: `${clock(s.sec / s.mi)} /mi over ${fmtD(s.mi)}` })),
          reach: (events, step) => events.find((e) => e.value < step.v),
          fmt: (v) => `${clock(v)} /mi`,
        });
      }
      if (log.run && log.run.rank) rankPath(run, 'run', log.run.rank);
    }
    log.cardio.filter((x) => x.sport !== 'run' && DISTANCE[x.sport]).forEach((x) => {
      const d = DISTANCE[x.sport];
      add({
        ...at(x, 'cardio'), key: `distance:${x.id}`, name: 'Distance', rank: 3,
        rule: `One ${d.name} at least that long.`,
        steps: d.mi.map((mi, i) => {
          const label = d.labels ? d.labels[i] : `${log.km ? Math.round(mi * KM) : mi}`;
          return { id: d.labels ? label.toLowerCase() : `${mi}`, v: mi, label, title: d.labels ? `${label} ${d.name}` : `${label} ${dUnit} ${d.name}` };
        }),
        events: x.sessions.filter((s) => s.mi > 0).map((s) => ({ date: s.date, entry: s.entry, value: s.mi / SLACK, detail: s.sec ? `${fmtD(s.mi)} in ${clock(s.sec)}` : fmtD(s.mi) })),
        fmt: (v) => fmtD(v * SLACK),
      });
    });
    if (log.cardioTime) {
      add({
        section: 'cardio', exs: [], sub: '', group: 'Active weeks', key: 'activeweeks', name: 'Active weeks', rank: 3,
        rule: 'Weeks, Monday to Sunday, with 150 minutes or more of cardio of any kind, indoor machines included: the WHO\'s weekly minimum. They don\'t need to be in a row.',
        steps: [4, 12, 26, 52].map((v) => ({ id: `a${v}`, v, label: `${v}`, title: v === 52 ? 'A year of active weeks' : `${v} active weeks` })),
        events: activeWeeks(log.cardioTime),
        start: 'Any cardio counts, 150 minutes in a week',
        fmt: (v) => plural(v, 'week'),
      });
    }

    // The main paths of each area you track, before anything has been logged for them.
    (log.missing || []).forEach((m) => {
      const where = { ex: m.ids[0] || null, exs: m.ids, sub: '' };
      if (m.kind === 'lift') {
        add({ ...where, section: 'strength', group: LIFT_NAMES[m.what], key: `plates:new:${m.what}`, name: 'Plates', rank: 3, rule: RULE.plates, steps: plateSteps(m.what), events: [], start: 'Log it with a barbell to start', fmt: fmtW });
      } else if (m.kind === 'move') {
        add({ ...where, section: 'bodyweight', group: MOVE_NAMES[m.what], key: `set:new:${m.what}`, name: 'One set', rule: RULE.set, steps: setSteps(MOVES[m.what]), events: [], start: 'Log a set to start', fmt: (v) => plural(v, 'rep') });
      } else {
        add({ ...where, section: 'cardio', group: 'Running', key: 'run:distance', name: 'Distance', rank: 3, rule: RULE.run, steps: runSteps(), events: [], start: 'Log a run to start', fmt: fmtD });
      }
    });

    log.goals.forEach((g) => {
      const last = g.earned[g.earned.length - 1];
      const fmt = (v) => (g.unit === 'lb' ? fmtW(v) : g.unit === 'reps' ? plural(v, 'rep') : g.unit === 'sec' ? clock(v) : g.unit === 'mi' ? fmtD(v) : `${clock(v)} /mi`);
      // A goal raised by less than 5% over the last one earned doesn't make a new medal.
      const fresh = !last || (g.lower ? g.goal <= last.v * 0.95 : g.goal >= last.v * 1.05);
      const label = (v) => (g.unit === 'lb' ? `${Math.round(disp(v))}` : g.unit === 'reps' ? `${v}` : g.unit === 'mi' ? `${Math.round((log.km ? v * KM : v) * 10) / 10}` : clock(v));
      const steps = g.earned.map((e) => ({ id: `g${e.v}`, v: e.v, label: label(e.v), title: `${fmt(e.v)} goal`, kept: e.date }));
      if (fresh && !g.earned.some((e) => e.v === g.goal)) steps.push({ id: `g${g.goal}`, v: g.goal, label: label(g.goal), title: `${fmt(g.goal)} goal` });
      if (!steps.length) return;
      // A goal on a move that has medals of its own joins that move's card.
      const home = paths.find((p) => p.exs && p.exs.includes(g.id) && p.section !== 'goals');
      add({
        section: 'goals', ex: g.id, exs: [g.id], group: g.name, sub: g.sub || '', ...(home ? { section: home.section, group: home.group, sub: home.sub, exs: home.exs } : {}), key: `goal:${g.key}`, name: 'Your goal', rank: 1, lower: g.lower,
        rule: g.rule || 'The goal on this exercise, judged the way its page judges it. Raising it by less than 5% after reaching it makes no new medal.',
        steps,
        events: g.events,
        reach: (events, step) => (step.kept ? { date: step.kept, detail: '' } : events.find((e) => (g.lower ? e.value <= step.v : e.value >= step.v))),
        fmt,
        noPct: !!g.lower,
      });
    });
    if (log.weighins && log.weightGoal && Math.abs(log.weightGoal.start - log.weightGoal.goal) >= 2) {
      const { start, goal } = log.weightGoal;
      const down = goal < start;
      add({
        section: 'goals', exs: [], group: 'Body weight', sub: '', key: `weightgoal:${goal}`, name: 'Weight goal', rank: 2, lower: down,
        rule: 'A weigh-in at or past the target you set. Only weigh-ins count, never the weight typed during setup.',
        steps: [{ id: `g${goal}`, v: goal, label: `${Math.round(disp(goal))}`, title: `${fmtW(goal)} reached` }],
        events: log.weighins.map((m) => ({ date: m.date, value: m.lb, detail: fmtW(m.lb) })),
        fmt: fmtW,
        noPct: true,
      });
    }

    if (log.workoutDays.length) {
      const c = { section: 'consistency', exs: [], sub: '' };
      add({
        ...c, group: 'Workout days', key: 'days', name: 'Workout days', rank: 3,
        rule: 'Dates with a lift, a bodyweight exercise or cardio, counted once.',
        steps: [100, 250, 500, 1000].map((v) => ({ id: `w${v}`, v, label: `${v}`, title: `${v} workout days` })),
        events: countDates(log.workoutDays),
        fmt: (v) => plural(v, 'day'),
      });
      add({
        ...c, group: 'Weeks at your target', key: 'weeks', name: 'Weeks in a row', rank: 3,
        rule: `Weeks in a row, Monday to Sunday, with your workout days a week (${log.weekTarget} now).`,
        steps: [12, 26, 52].map((v) => ({ id: `k${v}`, v, label: `${v}`, title: v === 52 ? 'A year at your target' : `${v} weeks at your target` })),
        events: weeksInARow(log.workoutDays, log.weekTarget),
        fmt: (v) => plural(v, 'week'),
      });
    }
    if (log.activity.length) {
      add({
        section: 'consistency', exs: [], sub: '', group: 'Day streak', key: 'streak', name: 'Day streak', rank: 3,
        rule: 'Days in a row with anything logged, the streak on Home.',
        steps: [100, 365].map((v) => ({ id: `s${v}`, v, label: `${v}`, title: v === 365 ? 'A year without a gap' : `${v}-day streak` })),
        events: inARow(log.activity),
        fmt: (v) => plural(v, 'day'),
      });
    }
    return paths;
  }

  function evaluate(log) {
    return build(log).map((p) => {
      const events = p.events.filter((e) => e.date <= log.today);
      const status = p.steps.map((step) => {
        const hit = (p.reach ? p.reach(events, step) : events.find((e) => (p.lower ? e.value <= step.v : e.value >= step.v))) || null;
        return { step, key: `${p.key}@${step.id}`, hit, date: hit ? hit.date : null, detail: (hit && hit.detail) || '', entry: (hit && hit.entry) || null };
      });
      const best = events.length ? events.reduce((a, e) => ((p.lower ? e.value < a.value : e.value > a.value) ? e : a)) : null;
      const at = status.findIndex((s) => !s.hit);
      const next = at < 0 ? null : status[at];
      let pct = 0;
      if (next && p.pctNow != null) pct = Math.max(0, Math.min(99, Math.round(p.pctNow)));
      else if (next && best && !p.noPct) {
        const from = at > 0 ? status[at - 1].step.v : p.lower ? next.step.v * 1.25 : 0;
        const span = next.step.v - from;
        pct = span ? Math.max(0, Math.min(99, Math.floor(((best.value - from) / span) * 100))) : 0;
      }
      const path = { ...p };
      delete path.events;
      return { path, status, best, next, pct, earned: status.filter((s) => s.hit) };
    });
  }

  const api = { SECTIONS, evaluate, addDays, daysBetween, weekStart, fmtDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitMilestones = api;
})(typeof window !== 'undefined' ? window : globalThis);
