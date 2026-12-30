/* Milestones in the app, loaded after app.js and sharing its top level.
   js/milestones.js works every path out from the plain log built here, after each save;
   js/milestone-views.js draws the page, the exercise fold and the after-workout sheet.
   Stored: the steps already seen, pins, and each goal reached (so nudging a goal up a little
   makes no new medal). Bodyweight exercises that share a name (Push-ups in Routine and in a
   workout) count as one. Assisted moves and light practice never count. */
'use strict';

const MILESTONE_RULES = 2;
const MILESTONE_LIFTS = { bench: 'bench', squat: 'squat', deadlift: 'deadlift', 'sumo-deadlift': 'deadlift', 'shoulder-press': 'ohp' };
const WORKOUT_SECTIONS = ['strength', 'bodyweight', 'cardio'];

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
      if (lift && sets.length) log.lifts.push({ id: ex.id, ...label(ex), lift, sets });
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
    if (group.sets.length) log.moves.push(group);
  });

  const weight = domainTracked('measurements') && state.trackers.find((t) => t.id === BODY_WEIGHT_TRACKER_ID && !t.archived);
  const readings = weight ? measurementsFor(weight.id).filter((m) => m.date <= today).sort(byDate) : [];
  log.weighins = weight ? readings.filter((m) => !m.fromSetup).map((m) => ({ date: m.date, lb: m.value })) : null;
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
// it waits for the last one. The first look after an update counts everything so far as seen.
function watchMilestones() {
  if (!state || needsSetup || needsRecovery) return;
  if (!state.settings.milestones) { knownEarned = null; heldMilestones = []; paintMilestoneButton(); return; }
  const earned = earnedSteps();
  keepReachedGoals(earned);
  paintMilestoneButton(earned);
  if (!knownEarned) {
    knownEarned = earned;
    const first = state.settings.milestonesSeen == null;
    if (first || state.settings.milestoneRules !== MILESTONE_RULES) {
      state.settings.milestonesSeen = [...earned.keys()];
      state.settings.milestoneRules = MILESTONE_RULES;
      const text = first ? `Found ${plural(earned.size, 'milestone')} in your history.` : `Milestones now mark only the big moments: ${earned.size} earned so far.`;
      if (save() && (earned.size || !first)) toast(text, { kind: 'award', label: 'See', run: () => msUI.show('hub') });
      paintMilestoneButton(earned);
    }
    return;
  }
  const fresh = [...earned].filter(([k]) => !knownEarned.has(k)).map(([, x]) => x);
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
  pins: () => state.settings.milestonePins || [],
  togglePin: (key) => {
    const pins = state.settings.milestonePins || [];
    state.settings.milestonePins = pins.includes(key) ? pins.filter((k) => k !== key) : [...pins, key].slice(-6);
    save();
  },
  notify: toast,
  icons: { close: CLOSE_ICON_SVG, back: BACK_CHEVRON_ICON_SVG, chev: CHEVRON_RIGHT_SVG, check: STATIC_ICONS.tick, target: itemIconSvg('target'), pin: itemIconSvg('flag') },
});
