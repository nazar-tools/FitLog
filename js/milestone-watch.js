/* Milestones in the app, loaded after app.js and sharing its top level.
   js/milestones.js works every path out from the plain log built here, after each save;
   js/milestone-views.js draws the page, the exercise fold and the after-workout sheet.
   Stored: the steps already seen, pins, and each goal reached (so nudging a goal up a little
   makes no new medal). Bodyweight exercises that share a name (Push-ups in Routine and in a
   workout) count as one. Assisted moves and light practice never count. Ranks come from the
   same tables as Strength level on the exercise pages and follow its switch. */
'use strict';

const MILESTONE_RULES = 4;
const MILESTONE_LIFTS = { bench: 'bench', squat: 'squat', deadlift: 'deadlift', 'sumo-deadlift': 'deadlift', 'shoulder-press': 'ohp' };
const WORKOUT_SECTIONS = ['strength', 'bodyweight', 'cardio'];
const RANKED_MOVES = { pull: 'pull-ups', chin: 'chin-ups', push: 'push-ups', dip: 'dips' };
const LEVEL_SHARE = [0, 5, 20, 50, 80, 95];
const MORE_TO_TRY = {
  bodyweight: [['chin', 'Chin-ups'], ['muscleup', 'Muscle-ups'], ['hspu', 'Handstand push-ups'], ['ringdip', 'Ring dips'], ['plank', 'Plank'], ['handstand', 'Handstand'], ['lever', 'Front lever'], ['wpull', 'Weighted pull-ups'], ['wdip', 'Weighted dips']],
  cardio: [['ride', 'Rides'], ['swim', 'Swims'], ['row', 'Rows'], ['hike', 'Hikes']],
};
let milestoneMore = { bodyweight: [], cardio: [] };

function bodyweightMove(ex) {
  const n = normName(ex.name);
  if (/assist|negative|band|partial|knee|incline|wall|bench dip|chair/.test(n)) return null;
  if (/muscle ?ups?/.test(n)) return 'muscleup';
  if (/handstand push ?ups?/.test(n)) return 'hspu';
  if (/ring dips?/.test(n)) return 'ringdip';
  if (/\bchin ?ups?\b/.test(n)) return 'chin';
  if (/\bpull ?ups?\b/.test(n)) return 'pull';
  if (/\bpush ?ups?\b/.test(n)) return 'push';
  if (/\bdips?\b/.test(n)) return 'dip';
  return null;
}
function holdMove(ex) {
  const n = normName(ex.name);
  if (/front lever/.test(n)) return 'lever';
  if (/handstand/.test(n) && !/push/.test(n)) return 'handstand';
  if (/^plank$|^plank hold$|forearm plank/.test(n)) return 'plank';
  return null;
}
function cardioSport(ex) {
  const n = normName(ex.name);
  if (isRunning(ex) || /treadmill run|^run/.test(n)) return 'run';
  if (/virtual|stationary|spin|indoor|assault|air bike/.test(n)) return null;
  if (/bike|cycl|ride/.test(n)) return 'ride';
  if (/swim/.test(n)) return 'swim';
  if (/\brow/.test(n)) return 'row';
  if (/hik/.test(n)) return 'hike';
  return null;
}

// A rank path for one lift or move: each set placed on the table for your sex and body weight
// that day (the latest weigh-in in the 14 days before, else today's), and where you stand now.
function liftRank(key, sets, bwOn, reps) {
  const sex = state.profile.sex;
  const now = currentBodyWeightLb();
  if (!shown('showStrengthLevel') || !(sex === 'male' || sex === 'female') || !S.STRENGTH[key] || !(now > 0) || !sets.length) return null;
  const valueOf = (st) => (reps ? st.r : S.estimateOneRM(st.w, st.r)?.value || 0);
  const events = sets.map((st) => ({ st, v: valueOf(st) })).filter((x) => x.v > 0).map(({ st, v }) => ({
    date: st.date, entry: st.entry, value: S.tierIndex(v, S.strengthThresholds(key, sex, bwOn(st.date) || now)),
    detail: reps ? plural(st.r, 'rep') : `Est. 1RM ${fmtWeight(Math.round(v))} from ${fmtWeight(st.w)} × ${st.r}`,
  }));
  const best = Math.max(0, ...sets.map(valueOf));
  const cuts = S.strengthThresholds(key, sex, now);
  const level = S.tierIndex(best, cuts);
  const next = cuts[level];
  const from = level ? cuts[level - 1] : 0;
  const gap = next == null ? '' : reps ? plural(Math.max(1, Math.ceil(next - best)), 'rep') : fmtWeight(Math.max(1, Math.ceil(next - best)));
  return {
    events,
    now: { level, pct: next == null ? 100 : ((best - from) / (next - from)) * 100, gap },
    rule: `${reps ? 'Your best set' : 'Your estimated one-rep max, from a set of 10 or fewer,'} against Strength Level's table for your sex and body weight that day. A rank medal stays yours even if the rank later drops.`,
  };
}
function runRank(sessions) {
  const sex = state.profile.sex;
  if (!shown('showPaceLevel') || !(sex === 'male' || sex === 'female')) return null;
  const age = state.profile.age;
  const levels = sessions.map((x) => ({ x, lvl: S.runLevel(sex, age, x.mi, x.sec) })).filter((y) => y.lvl);
  if (!levels.length) return null;
  const best = levels.reduce((a, y) => (y.lvl.equivalentSec < a.lvl.equivalentSec ? y : a)).lvl;
  const next = best.thresholds[best.tier];
  const from = best.tier ? best.thresholds[best.tier - 1] : best.thresholds[0] * 1.25;
  return {
    events: levels.map(({ x, lvl }) => ({ date: x.date, entry: x.entry, value: lvl.tier, detail: `${fmtDistance(x.mi)} in ${fmtDuration(x.sec)}` })),
    now: { level: best.tier, pct: next == null ? 100 : ((from - best.equivalentSec) / (from - next)) * 100, gap: next == null ? '' : `${fmtDuration(Math.ceil(best.equivalentSec - next))} off your 5K` },
    rule: 'Runs from a mile to a marathon, each as a 5K time, against Running Level\'s table for your age and sex. A rank medal stays yours even if the rank later drops.',
  };
}

// How rare a medal is, from the same tables: shown from Intermediate up.
function milestoneRarity(r, s) {
  const sex = state.profile.sex;
  const bw = currentBodyWeightLb();
  if (!(sex === 'male' || sex === 'female')) return null;
  const who = sex === 'male' ? 'men' : 'women';
  const line = (level, noun) => (level >= 3 ? `${S.TIER_LABELS[level]} at your weight: stronger than about ${LEVEL_SHARE[level]}% of ${who} who log ${noun} on Strength Level.` : null);
  const runLine = (level) => (level >= 3 ? `${S.TIER_LABELS[level]}: faster than about ${LEVEL_SHARE[level]}% of ${who} your age on Running Level.` : null);
  const [kind, id, what] = r.path.key.split(':');
  if (r.path.rankPath) return id === 'run' ? runLine(s.step.v) : line(s.step.v, (S.STRENGTH[exStandardKey(exerciseById(id) || {})] || { label: r.path.group }).label.toLowerCase());
  if (kind === 'run' && id === '5k') {
    const cuts = S.runThresholds(sex, state.profile.age);
    return cuts ? runLine(cuts.filter((t) => s.step.v <= t).length) : null;
  }
  if (!(bw > 0)) return null;
  let key = null;
  if (kind === 'plates') key = id === 'new' ? { bench: 'bench', squat: 'squat', deadlift: 'deadlift', ohp: 'shoulder-press' }[what] : exStandardKey(exerciseById(id) || {});
  if (kind === 'set') key = RANKED_MOVES[id === 'new' ? what : bodyweightMove(exerciseById(id) || { name: '' })];
  const std = key && S.STRENGTH[key];
  if (!std) return null;
  return line(S.tierIndex(s.step.v, S.strengthThresholds(key, sex, bw)), std.label.toLowerCase());
}

function milestoneLog() {
  const s = state.settings;
  const today = todayISO();
  const byDate = (a, b) => a.date.localeCompare(b.date);
  const workSets = (en) => (en.sets || []).filter((st) => !st.warmup && st.reps > 0);
  const label = (ex) => ({ name: ex.name, sub: labelEquipment(ex) || '' });
  const log = {
    today, kg: s.weightUnit === 'kg', km: s.distanceUnit === 'km',
    lifts: [], moves: [], weighted: [], holds: [], cardio: [], goals: [],
    workoutDays: [], weekTarget: workoutWeeks().goal,
    cardioTime: F.cardioTracked(s) ? [] : null, missing: [], run: null,
  };
  const weight = domainTracked('measurements') && state.trackers.find((t) => t.id === BODY_WEIGHT_TRACKER_ID && !t.archived);
  const readings = weight ? measurementsFor(weight.id).filter((m) => m.date <= today).sort(byDate) : [];
  log.weighins = weight ? readings.filter((m) => !m.fromSetup).map((m) => ({ date: m.date, lb: m.value })) : null;
  const bwOn = (date) => {
    const before = (log.weighins || []).filter((m) => m.date <= date && FitMilestones.daysBetween(m.date, date) <= 14);
    return before.length ? before[before.length - 1].lb : null;
  };
  const history = s.milestoneGoals || {};
  const moves = new Map();
  const entriesOf = new Map();
  state.entries.filter((en) => en.date <= today && !en.light).sort(byDate)
    .forEach((en) => entriesOf.set(en.exerciseId, [...(entriesOf.get(en.exerciseId) || []), en]));
  const goal = (ex, key, more) => {
    const events = more.events;
    if (!events.length && !(history[key] || []).length) return;
    log.goals.push({ key, id: ex.id, ...label(ex), earned: history[key] || [], ...more });
  };

  state.exercises.forEach((ex) => {
    const list = entriesOf.get(ex.id) || [];
    if (!F.exerciseTracked(s, ex) || !list.length || /assist/.test(normName(ex.name))) return;
    const daily = isDailyEx(ex);
    if (ex.kind === 'weight') {
      const sets = list.flatMap((en) => workSets(en).filter((st) => st.weight > 0).map((st) => ({ date: en.date, entry: en.id, w: st.weight, r: st.reps })));
      const lift = ex.equipment === 'barbell' && MILESTONE_LIFTS[exStandardKey(ex)];
      if (lift && sets.length) log.lifts.push({ id: ex.id, ...label(ex), lift, sets, rank: liftRank(exStandardKey(ex), sets, bwOn, false) });
      if (ex.goal > 0) {
        const oneRM = ex.goalMode === 'standard';
        goal(ex, ex.id, {
          unit: 'lb', goal: ex.goal,
          events: sets.map((st) => ({ ...st, value: oneRM ? S.estimateOneRM(st.w, st.r)?.value || 0 : st.w, detail: `${fmtWeight(st.w)} × ${st.r}` })).filter((e) => e.value > 0),
          rule: oneRM ? 'Your estimated one-rep max from a set of 10 or fewer, as the goal on this lift is judged.' : null,
        });
      }
    } else if (ex.kind === 'reps' && isTimed(ex)) {
      const sets = list.flatMap((en) => workSets(en).filter((st) => !st.addedWeight).map((st) => ({ date: en.date, entry: en.id, sec: st.reps })));
      const move = holdMove(ex);
      if (move && sets.length) log.holds.push({ id: ex.id, ...label(ex), move, sets });
      if (!daily && ex.goal > 0) goal(ex, ex.id, { unit: 'sec', goal: ex.goal, events: sets.map((st) => ({ ...st, value: st.sec, detail: fmtHold(st.sec) })) });
    } else if (ex.kind === 'reps') {
      const work = list.flatMap((en) => workSets(en).map((st) => ({ date: en.date, entry: en.id, r: st.reps, w: st.addedWeight || 0 })));
      const plain = work.filter((st) => !st.w);
      const move = bodyweightMove(ex);
      if (move) {
        const name = normName(ex.name);
        const group = moves.get(name) || { id: ex.id, ids: [], ...label(ex), daily, move, sets: [] };
        if (group.daily && !daily) Object.assign(group, { id: ex.id, ...label(ex), daily: false });
        group.ids.push(ex.id);
        group.sets.push(...plain);
        moves.set(name, group);
        const heavy = work.filter((st) => st.w > 0);
        if (heavy.length && (move === 'pull' || move === 'chin' || move === 'dip')) log.weighted.push({ id: ex.id, ...label(ex), move: move === 'dip' ? 'dip' : 'pull', sets: heavy });
      }
      if (!daily && ex.goal > 0) goal(ex, ex.id, { unit: 'reps', goal: ex.goal, events: plain.map((st) => ({ ...st, value: st.r, detail: plural(st.r, 'rep') })) });
    } else if (ex.kind === 'cardio') {
      const sessions = list.map((en) => ({ date: en.date, entry: en.id, mi: en.distance || 0, sec: en.duration || 0 }));
      if (log.cardioTime) log.cardioTime.push(...sessions.filter((x) => x.sec > 0));
      const sport = cardioSport(ex);
      if (sport) log.cardio.push({ id: ex.id, ...label(ex), sport, sessions });
      if (ex.distanceGoal > 0) {
        goal(ex, ex.id, { unit: 'mi', goal: ex.distanceGoal, events: sessions.filter((x) => x.mi > 0).map((x) => ({ ...x, value: x.mi, detail: fmtDistance(x.mi) })) });
      }
      if (ex.paceGoal > 0) {
        goal(ex, `${ex.id}:pace`, { unit: 'pace', lower: true, goal: ex.paceGoal, events: sessions.filter((x) => x.mi > 0 && x.sec > 0).map((x) => ({ ...x, value: x.sec / x.mi, detail: `${fmtDistance(x.mi)} in ${fmtDuration(x.sec)}` })) });
      }
    }
    if (!daily) list.forEach((en) => log.workoutDays.push(en.date));
  });
  moves.forEach((group) => {
    group.sets.sort(byDate);
    if (!group.sets.length) return;
    if (RANKED_MOVES[group.move]) group.rank = liftRank(RANKED_MOVES[group.move], group.sets, bwOn, true);
    log.moves.push(group);
  });
  const runs = log.cardio.filter((x) => x.sport === 'run');
  if (runs.length) log.run = { rank: runRank(runs.flatMap((x) => x.sessions).filter((x) => x.mi > 0 && x.sec > 0)) };

  // Main paths not started yet, and the rarer ones listed under More to try.
  const visible = state.exercises.filter((ex) => !ex.archived && F.exerciseTracked(s, ex));
  if (F.liftingTracked(s)) {
    ['bench', 'squat', 'deadlift', 'ohp'].filter((l) => !log.lifts.some((x) => x.lift === l)).forEach((what) => log.missing.push({
      kind: 'lift', what, ids: visible.filter((ex) => ex.kind === 'weight' && ex.equipment === 'barbell' && MILESTONE_LIFTS[exStandardKey(ex)] === what).map((ex) => ex.id),
    }));
    ['pull', 'push', 'dip'].filter((m) => !log.moves.some((x) => x.move === m)).forEach((what) => log.missing.push({
      kind: 'move', what, ids: visible.filter((ex) => ex.kind === 'reps' && bodyweightMove(ex) === what).map((ex) => ex.id),
    }));
  }
  if (F.cardioTracked(s) && !runs.length) log.missing.push({ kind: 'run', what: 'run', ids: visible.filter((ex) => ex.kind === 'cardio' && cardioSport(ex) === 'run').map((ex) => ex.id) });
  const done = new Set([...log.moves.map((x) => x.move), ...log.holds.map((x) => x.move), ...log.cardio.map((x) => x.sport), ...log.weighted.map((x) => `w${x.move}`)]);
  milestoneMore = {
    bodyweight: F.liftingTracked(s) ? MORE_TO_TRY.bodyweight.filter(([k]) => !done.has(k)).map(([, n]) => n) : [],
    cardio: F.cardioTracked(s) ? MORE_TO_TRY.cardio.filter(([k]) => !done.has(k)).map(([, n]) => n) : [],
  };

  const start = weight && (weight.baseline > 0 ? weight.baseline : readings.length ? readings[0].value : null);
  log.weightGoal = start && weight.goal > 0 ? { start, goal: weight.goal } : null;
  log.activity = [...activityDays()].filter((d) => d <= today);
  return log;
}

function milestoneResults() {
  if (!state || !state.settings.milestones) return [];
  if (!milestoneCache) milestoneCache = window.FitMilestones.evaluate(milestoneLog());
  return milestoneCache;
}
function earnedSteps() {
  const map = new Map();
  milestoneResults().forEach((r) => r.earned.forEach((s) => map.set(s.key, { r, s })));
  return map;
}
function seenMilestones() { return new Set(state.settings.milestonesSeen || []); }
function paintMilestoneButton(earned) {
  const btn = byId('openMilestonesBtn');
  btn.hidden = !state || needsSetup || !state.settings.milestones;
  if (btn.hidden) return;
  const seen = seenMilestones();
  const fresh = [...(earned || earnedSteps()).keys()].some((k) => !seen.has(k));
  btn.querySelector('.ms-new').hidden = !fresh;
  btn.setAttribute('aria-label', fresh ? 'Milestones, new ones earned' : 'Milestones');
}

// Goals reached are kept, so a later goal only earns a medal when it is a real step up.
function keepReachedGoals(earned) {
  const kept = state.settings.milestoneGoals || {};
  let changed = false;
  earned.forEach(({ r, s }) => {
    if (r.path.section !== 'goals' || r.path.key.startsWith('weightgoal') || s.step.kept) return;
    const key = r.path.key.slice('goal:'.length);
    if ((kept[key] || []).some((g) => g.v === s.step.v)) return;
    kept[key] = [...(kept[key] || []), { v: s.step.v, date: s.date }];
    changed = true;
  });
  if (!changed) return;
  state.settings.milestoneGoals = kept;
  save();
}

// After a save: anything newly earned is announced once. While other lifts are still open
// it waits for the last one. A medal counts as seen once its sheet has been closed or moved
// past, so on opening the app anything earned but never shown (after an update, a restore, or
// a sheet the app was closed on) gets its sheet then.
function watchMilestones() {
  if (!state || needsSetup || needsRecovery) return;
  if (!state.settings.milestones) { knownEarned = null; heldMilestones = []; paintMilestoneButton(); return; }
  const earned = earnedSteps();
  keepReachedGoals(earned);
  paintMilestoneButton(earned);
  if (!knownEarned) {
    knownEarned = earned;
    const first = state.settings.milestonesSeen == null;
    const updated = !first && state.settings.milestoneRules !== MILESTONE_RULES;
    // Before v140 a first look counted every medal as seen without showing it, so those
    // get their sheets once now.
    const replay = updated && (state.settings.milestoneRules || 0) < 4;
    if (first || updated) {
      if (first || replay) state.settings.milestonesSeen = [];
      state.settings.milestoneRules = MILESTONE_RULES;
      save();
    }
    const seen = seenMilestones();
    const waiting = [...earned].filter(([k]) => !seen.has(k)).map(([, x]) => x);
    if (!waiting.length || state.settings.milestoneAfterSave === 'off') return;
    const line = first || replay ? 'From your history.' : updated ? 'New with this update.' : 'Not shown yet.';
    if (state.settings.milestoneAfterSave === 'sheet' && modalRoot().hidden) msUI.moment(waiting, line);
    else msUI.note(waiting, line);
    return;
  }
  // A restored backup brings its own list of medals already seen; those never come back.
  const seen = seenMilestones();
  const fresh = [...earned].filter(([k]) => !knownEarned.has(k) && !seen.has(k)).map(([, x]) => x);
  knownEarned = earned;
  const after = state.settings.milestoneAfterSave;
  if (after === 'off') { heldMilestones = []; return; }
  if ((state.pendingLifts || []).length) { heldMilestones.push(...fresh); return; }
  const all = [...heldMilestones.filter((x) => earned.has(x.s.key)), ...fresh];
  heldMilestones = [];
  if (!all.length) return;
  const note = byId('toast');
  const saved = !note.hidden && note.classList.contains('is-done') ? note.querySelector('.toast-text').textContent : '';
  const workout = all.some((x) => WORKOUT_SECTIONS.includes(x.r.path.section) || x.r.path.key.startsWith('goal:'));
  if (after === 'sheet' && workout && modalRoot().hidden) msUI.moment(all, saved);
  else msUI.note(all, saved);
}

window.FitMedalArt.install(document);
const msUI = window.FitMilestoneViews({
  results: milestoneResults,
  esc: escapeHtml,
  open: openModal,
  sheet: modalSheet,
  icon: (key) => STATIC_ICONS[key] || itemIconSvg(key),
  exIcon: (id) => { const ex = exerciseById(id); return ex ? exerciseIconHtml(ex) : ''; },
  openExercise: (id) => renderExerciseDetail(id),
  openEntry: (id) => (state.entries.some((en) => en.id === id) ? openEntryModal(id) : null),
  seen: seenMilestones,
  markSeen: (keys) => {
    const seen = seenMilestones();
    if (keys.every((k) => seen.has(k)) && seen.size === keys.length) return;
    state.settings.milestonesSeen = keys;
    if (save()) paintMilestoneButton();
  },
  markShown: (keys) => {
    const seen = seenMilestones();
    if (keys.every((k) => seen.has(k))) return;
    state.settings.milestonesSeen = [...new Set([...seen, ...keys])];
    if (save()) paintMilestoneButton();
  },
  onClose: (fn) => { afterModalClose = fn; },
  pins: () => state.settings.milestonePins || [],
  togglePin: (key) => {
    const pins = state.settings.milestonePins || [];
    state.settings.milestonePins = pins.includes(key) ? pins.filter((k) => k !== key) : [...pins, key].slice(-6);
    save();
  },
  notify: toast,
  rarity: milestoneRarity,
  more: (section) => milestoneMore[section] || [],
  art: window.FitMedalArt,
  icons: { close: CLOSE_ICON_SVG, back: BACK_CHEVRON_ICON_SVG, chev: CHEVRON_RIGHT_SVG, check: STATIC_ICONS.tick, target: itemIconSvg('target'), pin: itemIconSvg('flag') },
});
