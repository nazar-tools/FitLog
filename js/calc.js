/* Maths that depends only on what is passed in: streaks, logging rhythm, rolling averages
   and trends, the sleep summary, estimated one-rep maxes, strength levels, weekly sets per
   muscle and plate loading. Reference numbers come from FitStandards, passed as `S`, so this
   file never sees app state and can be tested on its own. */
(function (root) {
  'use strict';

  function localDateISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // Dates with something logged in a section the user tracks.
  // `tracked` is { workout, measurements, water, food } booleans.
  function activityDays(data, tracked) {
    const days = new Set();
    // `workout` may be a per-entry check, so habit check-ins only count while Routine is on.
    const countEntry = typeof tracked.workout === 'function' ? tracked.workout : () => !!tracked.workout;
    data.entries.forEach((e) => { if (countEntry(e)) days.add(e.date); });
    if (tracked.measurements) data.measurements.forEach((m) => { if (!m.fromSetup) days.add(m.date); });
    if (tracked.water) data.waterEntries.forEach((w) => days.add(w.date));
    if (tracked.food) data.food.entries.forEach((f) => days.add(f.date));
    return days;
  }

  // Consecutive logged days ending today. Today may still be empty without
  // breaking the streak; it then counts back from yesterday.
  function computeStreak(days, todayIso) {
    let streak = 0;
    const cursor = new Date(todayIso + 'T00:00:00');
    if (!days.has(todayIso)) cursor.setDate(cursor.getDate() - 1);
    while (days.has(localDateISO(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  // Monday of the week holding `iso`, as an ISO date.
  function weekStartISO(iso) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return localDateISO(d);
  }

  // Count distinct training dates. Multiple exercises and partial saves on a
  // single day can earn at most one day toward a Monday-Sunday target.
  function workoutWeeks(entries, kindFor, today, goal = 3, source = 'all') {
    const target = Number.isInteger(goal) && goal >= 1 && goal <= 7 ? goal : 3;
    const counts = new Map();
    const dates = new Set();
    for (const entry of entries) {
      if (entry.date > today || dates.has(entry.date)) continue;
      const type = kindFor(entry);
      if (!type || (source !== 'all' && source !== type)) continue;
      dates.add(entry.date);
      const monday = weekStartISO(entry.date);
      counts.set(monday, (counts.get(monday) || 0) + 1);
    }
    const qualified = [...counts].filter(([, n]) => n >= target).map(([date]) => date);
    return {
      unit: 'week',
      current: computeWeekStreak(qualified, today),
      best: longestStreak(qualified, 'week'),
      days: counts.get(weekStartISO(today)) || 0,
      goal: target,
      dates,
    };
  }

  // Consecutive weeks (Monday to Sunday) with at least one of `dates`, ending this
  // week. Like computeStreak, the current week may still be empty without breaking it.
  function computeWeekStreak(dates, todayIso) {
    const weeks = new Set([...dates].map(weekStartISO));
    const cursor = new Date(weekStartISO(todayIso) + 'T00:00:00');
    if (!weeks.has(localDateISO(cursor))) cursor.setDate(cursor.getDate() - 7);
    let streak = 0;
    while (weeks.has(localDateISO(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 7);
    }
    return streak;
  }

  // The longest run of consecutive days (or Monday-to-Sunday weeks) in `dates`.
  function longestStreak(dates, unit = 'day') {
    const keys = [...new Set([...dates].map((d) => (unit === 'week' ? weekStartISO(d) : d)))].sort();
    const step = unit === 'week' ? 7 : 1;
    let best = 0;
    let run = 0;
    keys.forEach((k, i) => {
      const gap = i ? Math.round((new Date(k + 'T00:00:00') - new Date(keys[i - 1] + 'T00:00:00')) / 86400000) : null;
      run = gap === step ? run + 1 : 1;
      best = Math.max(best, run);
    });
    return best;
  }

  // 'week' when entries are usually 4 or more days apart (a weekly tape measure),
  // otherwise 'day'. Looks at the last 6 gaps; fewer than 3 entries counts as daily.
  function loggingRhythm(dates) {
    const sorted = [...new Set(dates)].sort();
    if (sorted.length < 3) return 'day';
    const gaps = [];
    for (let i = Math.max(1, sorted.length - 6); i < sorted.length; i++) {
      gaps.push(Math.round((new Date(sorted[i] + 'T00:00:00') - new Date(sorted[i - 1] + 'T00:00:00')) / 86400000));
    }
    gaps.sort((a, b) => a - b);
    return gaps[Math.floor(gaps.length / 2)] >= 4 ? 'week' : 'day';
  }

  function addDaysISO(iso, n) {
    const d = new Date(iso + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return localDateISO(d);
  }

  // Mondays from the week holding `fromIso` through the week holding `toIso`.
  function weekStarts(fromIso, toIso) {
    const out = [];
    for (let w = weekStartISO(fromIso), end = weekStartISO(toIso); w <= end; w = addDaysISO(w, 7)) out.push(w);
    return out;
  }

  // For each of the date-sorted `points` ({ date, value }), the mean of every point
  // in the `days` days ending on its date.
  function trailingAverage(points, days) {
    return points.map((p) => {
      const from = addDaysISO(p.date, 1 - days);
      const win = points.filter((q) => q.date >= from && q.date <= p.date);
      return { date: p.date, value: win.reduce((t, q) => t + q.value, 0) / win.length };
    });
  }

  // Least-squares change per day over `points`, and the fitted value on the last
  // date. Null with fewer than 3 points or under a week between first and last.
  function linearTrend(points) {
    if (points.length < 3) return null;
    const t0 = new Date(points[0].date + 'T00:00:00').getTime();
    const xs = points.map((p) => (new Date(p.date + 'T00:00:00').getTime() - t0) / 86400000);
    if (xs[xs.length - 1] - xs[0] < 7) return null;
    const n = points.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = points.reduce((a, p) => a + p.value, 0) / n;
    let sxy = 0;
    let sxx = 0;
    xs.forEach((x, i) => { sxy += (x - mx) * (points[i].value - my); sxx += (x - mx) ** 2; });
    const slope = sxy / sxx;
    return { slope, last: my + slope * (xs[n - 1] - mx) };
  }

  /* Weekly sets per muscle. items: [{ date, sets, primary: [muscle], secondary: [muscle] }].
     A set counts 1 for each primary muscle and `share` of a set for each secondary one.
     `areaOf` maps a muscle to its body area; an area takes, per set, the largest count any of
     its muscles got, so one squat set is one set for the legs however many leg muscles it works.
     Returns { muscles, direct, areas }, each { id: [per week] }; `direct` counts only the sets
     where the muscle was a main one, so a muscle with sets but no direct sets was only helped. */
  function setsPerMuscleWeek(items, weeks, areaOf, share) {
    const index = Object.fromEntries(weeks.map((w, i) => [w, i]));
    const muscles = {};
    const direct = {};
    const areas = {};
    const add = (out, key, i, n) => { (out[key] = out[key] || weeks.map(() => 0))[i] += n; };
    items.forEach((it) => {
      const i = index[weekStartISO(it.date)];
      if (i === undefined) return;
      const best = {};
      const count = (m, n) => {
        add(muscles, m, i, n * it.sets);
        if (areaOf[m]) best[areaOf[m]] = Math.max(best[areaOf[m]] || 0, n);
      };
      it.primary.forEach((m) => { count(m, 1); add(direct, m, i, it.sets); });
      it.secondary.forEach((m) => count(m, share));
      Object.keys(best).forEach((area) => add(areas, area, i, best[area] * it.sets));
    });
    return { muscles, direct, areas };
  }

  // Plates for one side of a bar that load `total` as closely as possible without going
  // over, heaviest first. `plates` is the set to use, heaviest first. Works in hundredths
  // so 1.25 kg plates add up exactly. Returns { perSide, loaded, short }, where `short` is
  // what could not be loaded (0 when the total is exact).
  function platesPerSide(total, bar, plates) {
    const c = (v) => Math.round(v * 100);
    let left = Math.floor(Math.max(0, c(total) - c(bar)) / 2);
    const perSide = [];
    plates.forEach((p) => { while (left >= c(p)) { perSide.push(p); left -= c(p); } });
    const loaded = (c(bar) + 2 * perSide.reduce((t, p) => t + c(p), 0)) / 100;
    return { perSide, loaded, short: Math.max(0, Math.round((c(total) - c(loaded))) / 100) };
  }

  // `list` is one tracker's measurements. Two views of the same data:
  // `window` covers the last S.SLEEP.windowDays calendar nights and gets a
  // category only with at least S.SLEEP.minNightsForLabel nights logged;
  // `recent` averages the last windowDays logged nights whenever they were.
  function sleepInsights(measurements, todayIso, S) {
    const list = measurements.filter((m) => m.value != null).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
    if (!list.length) return null;
    const avg = (rows, key) => { const v = rows.filter((m) => m[key] != null); return v.length ? v.reduce((t, m) => t + m[key], 0) / v.length : null; };
    const start = new Date(todayIso + 'T00:00:00');
    start.setDate(start.getDate() - (S.SLEEP.windowDays - 1));
    const startIso = localDateISO(start);
    const nightsByDate = {};
    list.forEach((m) => { if (m.date >= startIso && m.date <= todayIso) (nightsByDate[m.date] = nightsByDate[m.date] || []).push(m); });
    const inWindow = Object.values(nightsByDate).map((rows) => rows[rows.length - 1]);
    const windowAvg = inWindow.length ? avg(inWindow, 'value') : null;
    const lastLogged = list.slice(-S.SLEEP.windowDays);
    const recentAvg = avg(lastLogged, 'value');
    return {
      window: {
        days: S.SLEEP.windowDays, nights: inWindow.length, avgHours: windowAvg, avgQuality: avg(inWindow, 'quality'),
        category: inWindow.length >= S.SLEEP.minNightsForLabel ? S.sleepCategory(windowAvg).label : null,
      },
      recent: {
        nights: lastLogged.length, avgHours: recentAvg, avgQuality: avg(lastLogged, 'quality'),
        category: S.sleepCategory(recentAvg).label, since: lastLogged[0].date,
      },
    };
  }

  // Best estimated 1RM over one exercise's entries, using sets of
  // S.ONE_RM_MAX_REPS reps or fewer, with the set behind it and whether it
  // is a real single or an Epley estimate.
  function bestEstimatedOneRM(entries, S) {
    let best = null;
    entries.forEach((entry) => {
      (entry.sets || []).forEach((st) => {
        if (st.warmup) return;
        const est = S.estimateOneRM(st.weight, st.reps);
        if (!est) return;
        if (!best || est.value > best.oneRM) best = { oneRM: est.value, weight: st.weight, reps: st.reps, method: est.method };
      });
    });
    return best;
  }

  // Most reps in one set done at body weight (sets with added weight are left to
  // bestAddedOneRM), with that set. Null when none.
  function bestReps(entries) {
    let best = null;
    entries.forEach((entry) => {
      (entry.sets || []).forEach((st) => {
        if (!(st.reps >= 1) || st.addedWeight > 0) return;
        if (!best || st.reps > best.reps) best = { reps: st.reps };
      });
    });
    return best;
  }

  // Best estimated 1RM of the weight added to the body, over sets of 1 to
  // S.ONE_RM_MAX_REPS reps with added weight. The whole load (body weight + added)
  // goes through Epley, then the body weight is taken off again. Null without a
  // body weight or a weighted set.
  function bestAddedOneRM(entries, bodyweightLb, S) {
    if (!(bodyweightLb > 0)) return null;
    let best = null;
    entries.forEach((entry) => {
      (entry.sets || []).forEach((st) => {
        if (!(st.addedWeight > 0)) return;
        const est = S.estimateOneRM(bodyweightLb + st.addedWeight, st.reps);
        if (!est) return;
        const added = est.value - bodyweightLb;
        if (!best || added > best.added) best = { added, addedWeight: st.addedWeight, reps: st.reps, method: est.method };
      });
    });
    return best;
  }

  // An exercise's strength level against Strength Level's tables (S.STRENGTH).
  // `key` names the standard, `entries` are the exercise's entries, `who` is
  // { sex, bodyweightLb }. Returns { missing: 'sex' | 'bodyweight' } when the
  // tables cannot be read yet, null when there is no such standard, otherwise
  // the standard's label and `results`: one per way of measuring it ('1rm'
  // estimated one-rep max, 'reps' best set at body weight, 'added' one-rep max of
  // the weight added to the body), each with its value, the five thresholds and
  // the tier reached (0 = Untrained .. 5 = Elite). `best` is the index of the
  // result with the highest tier, or -1 when nothing is logged yet.
  function strengthLevel(key, entries, who, S) {
    const std = S.STRENGTH[key];
    if (!std) return null;
    if (!(who.sex === 'male' || who.sex === 'female')) return { missing: 'sex' };
    if (!(who.bodyweightLb > 0)) return { missing: 'bodyweight' };
    const results = [];
    const add = (mode, found, value, detail) => {
      const thresholds = S.strengthThresholds(key, who.sex, who.bodyweightLb, mode === 'added' ? 'added' : undefined);
      if (!thresholds) return;
      results.push({ mode, value: found ? value : null, detail: found ? detail : null, thresholds, tier: found ? S.tierIndex(value, thresholds) : 0 });
    };
    if (std.metric === '1rm') {
      const b = bestEstimatedOneRM(entries, S);
      add('1rm', !!b, b && b.oneRM, b);
    } else {
      const r = bestReps(entries);
      add('reps', !!r, r && r.reps, r);
      if (std.added) {
        const a = bestAddedOneRM(entries, who.bodyweightLb, S);
        add('added', !!a, a && a.added, a);
      }
    }
    let best = -1;
    results.forEach((r, i) => { if (r.value != null && (best < 0 || r.tier > results[best].tier)) best = i; });
    return { key, label: std.label, group: std.group, load: std.load, metric: std.metric, results, best };
  }

  const api = { workoutWeeks, localDateISO, addDaysISO, platesPerSide, setsPerMuscleWeek, weekStarts, trailingAverage, linearTrend, activityDays, computeStreak, computeWeekStreak, longestStreak, weekStartISO, loggingRhythm, sleepInsights, bestEstimatedOneRM, bestReps, bestAddedOneRM, strengthLevel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
