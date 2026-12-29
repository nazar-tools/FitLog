/* Fit Log. Plain HTML/CSS/JS with no build step or framework. index.html holds every screen
   as a <section>; this file shows and hides them. Data lives in localStorage on the device and
   is never sent anywhere.

   One IIFE. Logic that doesn't touch the DOM is in the other files in js/ (migrations, units,
   calc, progression, features, standards, catalog, backup). A handler updates `state`, calls save(), then
   calls the render*() functions for whatever changed. */
(() => {
  'use strict';

  // Internal storage key, kept from the app's original codename. Never change
  // it: a different key opens an empty store and orphans all saved data.
  const STORAGE_KEY = 'liftlog.v1';

  const { SCHEMA_VERSION, HOME_SECTION_DEFAULTS, guessBodyRegion } = window.FitMigrations;
  // Fresh copies every time, so nothing is shared with DEFAULT_SETTINGS.
  const makeDefaultSettings = () => JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  const upgradeData = (raw) => window.FitMigrations.upgrade(raw, {
    defaultSettings: makeDefaultSettings, defaultProfile, defaultTrackers, defaultWater, defaultFood,
  });

  // Starter trackers: Weight and Sleep only. `kind: 'metric'` is a number with an
  // optional goal; `kind: 'sleep'` also stores a 1-5 `quality` per entry. Others
  // (e.g. Body Fat %) are added by the user in Manage. Sleep starts off: it is typed in by
  // hand, and most phones already track it.
  function defaultTrackers() {
    const now = new Date().toISOString();
    return [
      { id: 'trk_weight', name: 'Weight', kind: 'metric', unitKind: 'weight', goal: null, baseline: null, direction: null, archived: false, createdAt: now },
      { id: 'trk_sleep', name: 'Sleep', kind: 'sleep', unitKind: 'hours', goal: null, baseline: null, direction: null, archived: true, createdAt: now },
    ];
  }

  // Personal facts rather than a tracker. All optional; used by the insight and
  // nutrition calculators.
  function defaultProfile() {
    return { heightCm: null, sex: null, age: null };
  }

  // Starter cups and daily goal in ml. Used only when there is no water data.
  function defaultWater() {
    return {
      goalMl: 2000,
      cups: [
        { id: 'cup_glass', name: 'Glass', amountMl: 240 },
        { id: 'cup_bottle', name: 'Bottle', amountMl: 500 },
      ],
    };
  }

  const DEFAULT_SETTINGS = {
    theme: 'system', weightUnit: 'lb', distanceUnit: 'mi', lengthUnit: 'in', volumeUnit: 'flOz',
    // Chart range and the optional insights (see "Insights & standards"). Each
    // insight is on by default and shows a hint until its data exists. Saved values win.
    // chartScale and insightsWindowDays are no longer read (v74 uses chartRange everywhere);
    // they stay so data written by older versions keeps its shape.
    chartScale: 'last10', insightsWindowDays: 90, chartRange: '12w',
    showWeightInsights: true, showStrengthLevel: true, showPaceLevel: true,
    // Gates only the trailing-nights sleep average; the sleep card itself always shows today.
    showSleepInsights: true,
    // Daily-value guidance in the Food detail modal.
    showMacroGuidance: true,
    // The RPE (effort) field on set rows and runs. Off only hides the field; logged ratings stay.
    showRpe: true,
    // Next session tips on item pages, and the Sets per muscle card on Progress.
    showSuggestions: true, showMuscleSets: true,
    liftTips: window.FitProgression && window.FitProgression.defaults,
    // Routine tracks one Workout goal instead of each rep item: a lift or a run meets it, and so
    // does one Routine rep item at its full target.
    dailyWorkoutGoal: true,
    // The Workout goal counts toward the weekly target of the Workout streak (weekTarget)
    // instead of asking for a workout every day.
    workoutGoalWeekly: false,
    // New lifters (setup) see a plain lift form for their first three workouts: no session
    // type or method name, and the last work set is rated Easy, Good or Hard instead of by RPE.
    simpleLiftForm: false,
    // Sets per muscle shows as the body map or bars, and as a table when chart tables are on;
    // the card's one link steps through them.
    muscleView: 'map',
    recoveryView: 'map',
    // Home reminders: the day of the last exported backup, the day to ask again after
    // "Not now", and whether the Add to Home Screen hint has been answered.
    lastBackupAt: null,
    backupNudgeAfter: null,
    // One day for each month with an exported backup, for the Backups milestone.
    backupDays: [],
    // Milestones: the switch, what a workout that earns one shows ('sheet', 'note' or 'off'),
    // and the steps already looked at on the Milestones page. Null until the first look,
    // when everything earned so far counts as seen.
    milestones: true,
    milestoneAfterSave: 'sheet',
    milestonesSeen: null,
    installHintDone: false,
    // A "Show table" link under every chart.
    showChartTables: false,
    // The Recovery card on Progress (see S.REFERENCES 'recovery').
    showRecovery: true,
    // Master "Track this" switches. trackWorkout is the Lifting switch; the Workout
    // area stays on while Lifting or Running & cardio is on, and Routine follows trackHabits (js/features.js).
    // An off area is hidden from Log, History and Home. Manage always shows it so it
    // can be turned back on.
    trackWorkout: true,
    homeSections: Object.assign({}, HOME_SECTION_DEFAULTS),
    trackMeasurements: true,
    trackWater: true,
    trackFood: true,
    // The Routine area: habits and daily-rep targets (Log, History, Manage and the Home
    // checklist), independent of Lifting. Stored as trackHabits so saved data keeps working.
    trackHabits: true,
    // Running and cardio exercises, separate from lifting (trackWorkout).
    trackCardio: true,
    // Starter packs from js/catalog.js already offered/added/skipped.
    catalogPacksSeen: [],
    // `enabled` means the macro is tracked (log form, totals) and may also carry a
    // daily goal. Calories is always tracked, so its `enabled` only means "has a
    // goal". Protein, Carbs and Fat start tracked; Sugar, Sodium and Caffeine start off.
    macroGoals: {
      calories: { enabled: false, goal: null }, protein: { enabled: true, goal: null },
      carbs: { enabled: true, goal: null }, fat: { enabled: true, goal: null },
      sugar: { enabled: false, goal: null }, sodium: { enabled: false, goal: null }, caffeine: { enabled: false, goal: null },
    },
    // Nutrition calculator, off by default. Applying it writes calories and protein
    // into macroGoals above (see computeNutritionTargets()).
    nutritionCalc: { enabled: false, activityLevel: 'moderate', goal: 'maintain' },
    // Set once the "Review your tracking" prompt has been answered or dismissed (see
    // shouldOfferSetupReview()). It only stops repeats; it does not decide when to show it.
    setupReviewPromptSeen: false,
    // Coach: every suggestion, level and calculator, on or off together (each keeps its own switch).
    coach: true,
    // Areas whose card has been answered (setup or Add), so turning one back on asks nothing; the
    // area added last ({ key, from, done }) for its first-steps card; when Home's Coach note was put off.
    areasSetUp: {}, areaAdded: null, coachLater: null,
    // Body extras picked on its card: show tape measurements and lab results in Log before the first one.
    bodyParts: false, bodyLabs: false,
    // The water goal came from Coach's guide (cleared when the goal is typed in by hand).
    waterGuide: false,
  };

  // A new install's starting Food state is empty; there are no starter foods.
  function defaultFood() {
    return { entries: [], savedFoods: [] };
  }

  // Starting data for a new install, already in the current schema shape, so it
  // skips the migrations.
  function defaultData() {
    const now = new Date().toISOString();
    return {
      version: SCHEMA_VERSION,
      settings: makeDefaultSettings(),
      profile: defaultProfile(),
      exercises: [
        { id: 'ex_bench', name: 'Bench Press', kind: 'weight', bodyRegion: 'upper', section: 'goal', goal: PLATE_GOALS.bench, liftType: 'bench', goalMode: 'fixed', goalTier: null, archived: false, createdAt: now },
        { id: 'ex_squat', name: 'Squat', kind: 'weight', bodyRegion: 'lower', section: 'goal', goal: PLATE_GOALS.squat, liftType: 'squat', goalMode: 'fixed', goalTier: null, archived: false, createdAt: now },
        { id: 'ex_deadlift', name: 'Deadlift', kind: 'weight', bodyRegion: 'lower', section: 'goal', goal: PLATE_GOALS.deadlift, liftType: 'deadlift', goalMode: 'fixed', goalTier: null, archived: false, createdAt: now },
        { id: 'ex_pushups', name: 'Push-ups', kind: 'reps', section: 'daily', goal: 50, archived: false, createdAt: now },
        { id: 'ex_bwsquats', name: 'Bodyweight Squats', kind: 'reps', section: 'daily', goal: 50, archived: false, createdAt: now },
        { id: 'ex_pullups', name: 'Pull-ups', kind: 'reps', section: 'daily', goal: 15, archived: false, createdAt: now },
        { id: 'ex_running', name: 'Running', kind: 'cardio', section: 'goal', distanceGoal: 5, paceGoal: null, goal: null, archived: false, createdAt: now },
      ],
      entries: [],
      trackers: defaultTrackers(),
      measurements: [],
      water: defaultWater(),
      waterEntries: [],
      food: defaultFood(),
    };
  }

  /* Store
     load() and save() are the only code that touches localStorage. */

  let state = null;
  // True only on a first-ever run (see load()); init() then shows the setup wizard.
  let needsSetup = false;
  // True when saved data exists but could not be read; init() then shows the
  // recovery screen. `rawCorrupt` keeps the original text so it can be handed back.
  const BEFORE_UPGRADE_KEY = `${STORAGE_KEY}.before-upgrade`;
  let needsRecovery = false;
  // True when the saved data came from a newer version of the app than this one. It is shown
  // but never written, so an old cached build cannot damage it.
  let dataIsNewer = false;
  let rawCorrupt = null;

  function load() {
    let raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        // First run: `state` is an unsaved skeleton. finishSetup() saves the real
        // starting data, so quitting mid-wizard leaves nothing behind.
        state = defaultData();
        needsSetup = true;
        return;
      }
      const parsed = JSON.parse(raw);
      // Recognizable as Fit Log data (missing sections are filled in by upgradeData()); anything
      // else goes to the recovery screen instead of being silently replaced.
      const looksLikeData = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        && (Array.isArray(parsed.exercises) || Array.isArray(parsed.entries) || typeof parsed.version === 'number');
      if (!looksLikeData) throw new Error('bad shape');
      const fromVersion = parsed.version;
      dataIsNewer = typeof fromVersion === 'number' && fromVersion > SCHEMA_VERSION;
      state = upgradeData(parsed);
      if (fromVersion !== SCHEMA_VERSION && !dataIsNewer) {
        // One copy of the data as the older version left it, replaced at the next upgrade.
        try { localStorage.setItem(BEFORE_UPGRADE_KEY, raw); } catch (e) { console.warn('Could not keep a pre-upgrade copy', e); }
        save();
      }
    } catch (e) {
      // Saved data exists but could not be parsed or migrated. Do not overwrite it
      // (there is no other copy); leave localStorage alone and let the recovery
      // screen offer a choice.
      console.warn('Could not read saved data; leaving it untouched.', e);
      rawCorrupt = raw || null;
      needsRecovery = true;
    }
  }

  // Returns false on failure (it shows its own failure toast). Callers must
  // check it and skip any success toast or modal close: `if (!save()) return;`.
  // What each form field held when the cursor last went into it (see hasUnsavedTyping).
  let fieldsOnFocus = new WeakMap();

  // Milestones are worked out after every save; see watchMilestones().
  let milestoneCache = null;
  let milestoneTimer = 0;
  let knownEarned = null;
  let heldMilestones = [];

  function save() {
    if (dataIsNewer) { warnNewerData(); return false; }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      fieldsOnFocus = new WeakMap();
      milestoneCache = null;
      clearTimeout(milestoneTimer);
      milestoneTimer = setTimeout(watchMilestones, 0);
      return true;
    } catch (e) {
      // Most likely the storage quota is full. Say so rather than lose the entry silently.
      console.error('Could not save to localStorage', e);
      toast('Could not save. Storage on this device may be full: export a backup and free up some space.', { kind: 'warn', stay: true });
      return false;
    }
  }

  function warnNewerData() {
    toast('Your data comes from a newer version. Reload to update Fit Log.', { label: 'Reload', run: () => window.location.reload(), kind: 'update', stay: true });
  }

  function genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  const {
    LB_PER_KG, MIN_AGE, MAX_AGE, MIN_HEIGHT_CM, MAX_HEIGHT_CM,
    Units, round, cmToFtIn, fmtWeight, isTimed, fmtHold, fmtCount, fmtDistance,
    fmtPace, fmtSecShort, fmtLength, fmtVolume, fmtDuration, localDateISO, todayISO, fmtDateShort,
  } = window.FitUnits.create(() => state.settings);

  // Habits and daily-rep targets follow the Habits switch, cardio follows
  // Running & cardio, everything else follows Lifting (js/features.js). Turning
  // one off only hides its items.
  const F = window.FitFeatures;
  const habitsTracked = () => F.habitsTracked(state.settings);
  const cardioTracked = () => F.cardioTracked(state.settings);
  // A coaching feature is shown only while Coach is on and its own switch is on too.
  // Coach's own suggestions (next-session targets, the Coach card) follow the Coach switch.
  // Insights (levels, BMI, sets per muscle, recovery, sleep, daily values) are charts of what
  // was logged: each has its own switch and needs no Coach.
  const coached = (key) => state.settings.coach !== false && !!state.settings[key];
  const shown = (key) => !!state.settings[key];
  function activeExercises() { return state.exercises.filter((e) => F.exerciseTracked(state.settings, e)); }
  function exerciseById(id) { return state.exercises.find((e) => e.id === id); }
  function entriesFor(exId) { return state.entries.filter((e) => e.exerciseId === exId); }
  // A lift or rep session can be marked light (entry.light): not a working day.
  const canBeLight = (ex) => !!ex && (ex.kind === 'weight' || ex.kind === 'reps') && !F.isHabitLike(ex);
  function sectionOf(ex) { return ex.section || 'goal'; }
  // Habits and daily reps live in the Routine area (Log, History, Manage); everything else is Workout.
  const isDailyEx = (ex) => !!ex && F.isHabitLike(ex);
  const isDailyEntry = (en) => isDailyEx(exerciseById(en.exerciseId));
  const SECTION_LABELS = { goal: 'Goals', daily: 'Routine', accessory: 'Log only' };

  // A habit has no weight or reps: it is done `goal` times a day and logged with
  // one tap. `repeat` sets how often it falls due.
  const HABIT_REPEATS = [['daily', 'Every day', 1], ['every-other', 'Every other day', 2], ['weekly', 'Weekly', 7]];
  function habitRepeatDays(ex) { return (HABIT_REPEATS.find((r) => r[0] === ex.repeat) || HABIT_REPEATS[0])[2]; }
  function dayGap(fromISO, toISO) { return Math.round((new Date(toISO + 'T00:00:00') - new Date(fromISO + 'T00:00:00')) / 86400000); }
  // Due today: always if daily; otherwise once enough days have passed since it
  // was last done, or if it is already started today.
  function habitDueToday(ex) {
    const gap = habitRepeatDays(ex);
    if (gap === 1) return true;
    const dates = entriesFor(ex.id).map((e) => e.date).sort();
    return !dates.length || dates.includes(todayISO()) || dayGap(dates[dates.length - 1], todayISO()) >= gap;
  }
  function logHabit(exId) {
    const ex = exerciseById(exId);
    if (!ex) return;
    state.entries.push({ id: genId('en'), exerciseId: ex.id, date: todayISO(), time: new Date().toTimeString().slice(0, 5), note: null });
    if (!save()) return;
    justDoneId = ex.id;
    setTimeout(() => { justDoneId = null; }, 700);
    toast(`${ex.name} done`);
    if (document.getElementById('logExercise').value === ex.id) renderLogForm();
    if (!modalRoot().hidden && sheetRepaint) sheetRepaint();
    if (logCategory === 'daily') renderLogDailyPanel();
    renderRecentEntries(); renderDashboard(); renderHistory();
  }
  function habitPanelHtml(ex) {
    const goal = ex.goal || 1;
    const done = entriesFor(ex.id).filter((e) => e.date === todayISO()).length;
    return `
      <div class="habit-panel">
        <div class="habit-count">${done}<span class="muted-text"> / ${goal} ${goal === 1 ? 'time' : 'times'} today</span></div>
        <div class="habit-dots">${Array.from({ length: Math.min(goal, 6) }, (_, i) => `<span class="habit-dot${i < done ? ' on' : ''}"></span>`).join('')}</div>
      </div>`;
  }

  // The best (or starred) set of an entry. Unlike entryValue() it keeps reps and
  // RPE, which the suggestions need.
  function topSetOf(exercise, entry) {
    if (exercise.kind === 'weight') {
      const valid = (entry.sets || []).filter((s) => !s.warmup && s.reps > 0 && s.weight != null);
      if (!valid.length) return null;
      // A starred working set wins over a heavier warm-up or single; otherwise take
      // the heaviest set.
      const starred = valid.find((s) => s.primary);
      if (starred) return { weight: starred.weight, reps: starred.reps, rpe: starred.rpe };
      let top = valid[0];
      for (const s of valid) { if (s.weight > top.weight || (s.weight === top.weight && s.reps > top.reps)) top = s; }
      return { weight: top.weight, reps: top.reps, rpe: top.rpe };
    }
    if (exercise.kind === 'reps') {
      const valid = (entry.sets || []).filter((s) => s.reps != null);
      if (!valid.length) return null;
      let top = valid[0];
      for (const s of valid) { if (s.reps > top.reps) top = s; }
      return { reps: top.reps, addedWeight: top.addedWeight, rpe: top.rpe };
    }
    const pace = (entry.distance && entry.duration) ? entry.duration / entry.distance : null;
    return { distance: entry.distance, duration: entry.duration, pace, rpe: entry.rpe };
  }

  // A cardio exercise has optional distance and pace goals, both computed from
  // the same entries. Read them through these helpers, not distanceGoal/paceGoal.

  // Goal metrics this cardio exercise tracks, in display order (0, 1 or 2).
  function cardioMetricsOf(exercise) {
    if (exercise.kind !== 'cardio') return [];
    const metrics = [];
    if (exercise.distanceGoal != null) metrics.push('distance');
    if (exercise.paceGoal != null) metrics.push('pace');
    return metrics;
  }
  function cardioGoalFor(exercise, metric) {
    return metric === 'pace' ? exercise.paceGoal : exercise.distanceGoal;
  }
  // With no metric given, uses whichever goal is set.
  function defaultCardioMetric(exercise) {
    return exercise.distanceGoal != null ? 'distance' : (exercise.paceGoal != null ? 'pace' : 'distance');
  }

  // One number per entry for charts and PRs: heaviest weight for a lift, most
  // reps in a set for bodyweight, distance or pace (per `metric`) for cardio.
  function entryValue(exercise, entry, metric) {
    if (exercise.kind === 'weight') {
      const weights = (entry.sets || []).filter((s) => !s.warmup && s.reps > 0).map((s) => s.weight);
      return weights.length ? Math.max(...weights) : null;
    }
    if (exercise.kind === 'reps') {
      const reps = (entry.sets || []).map((s) => s.reps).filter((r) => r != null);
      return reps.length ? Math.max(...reps) : null;
    }
    // cardio
    const m = metric || defaultCardioMetric(exercise);
    if (m === 'pace') {
      if (entry.distance > 0 && entry.duration > 0) return entry.duration / entry.distance; // sec per mile
      return null;
    }
    return entry.distance != null ? entry.distance : null;
  }

  function isLowerBetter(exercise, metric) {
    if (exercise.kind !== 'cardio') return false;
    return (metric || defaultCardioMetric(exercise)) === 'pace';
  }

  // All-time best entryValue(): lowest for pace, highest otherwise. `metric` is
  // ignored for non-cardio.
  function best(exercise, metric) {
    const vals = entriesFor(exercise.id).map((e) => entryValue(exercise, e, metric)).filter((v) => v != null);
    if (!vals.length) return null;
    return isLowerBetter(exercise, metric) ? Math.min(...vals) : Math.max(...vals);
  }

  // Progress to goal as a percent (over 100 once beaten) and whether it is
  // reached. `metric` picks the cardio goal and is ignored otherwise.
  function progressPct(exercise, metric) {
    const goal = exercise.kind === 'cardio' ? cardioGoalFor(exercise, metric || defaultCardioMetric(exercise)) : exercise.goal;
    // A bodyweight-standard goal is a tier calibrated to estimated 1RM (as in
    // FitCalc.strengthLevel), so measure it against that. A fixed goal uses the
    // heaviest set.
    const useOneRM = exercise.kind === 'weight' && exercise.goalMode === 'standard';
    const b = useOneRM ? (bestEstimatedOneRM(exercise) || {}).oneRM ?? null : best(exercise, metric);
    if (b == null || !goal) return { pct: 0, achieved: false, best: b };
    let pct;
    if (isLowerBetter(exercise, metric)) {
      pct = b <= 0 ? 0 : (goal / b) * 100;
    } else {
      pct = (b / goal) * 100;
    }
    return { pct: Math.max(0, pct), achieved: pct >= 100, best: b };
  }

  /* Each sport's own measure of speed (stored values stay seconds per mile): pace for running,
     walking and hiking, speed for cycling, time per 100 for swimming and per 500 m for rowing. */
  function paceStyle(ex) {
    if (!ex || ex.kind !== 'cardio') return 'pace';
    const n = `${ex.catalogId || ''} ${ex.name || ''}`.toLowerCase();
    if (/cycl|bike|ride|spin/.test(n)) return 'speed';
    if (/swim/.test(n)) return 'swim';
    if (/rowing|_rowing|\brow\b|erg/.test(n)) return 'row';
    return 'pace';
  }
  function fmtPaceFor(ex, secPerMi) {
    if (secPerMi == null || !Number.isFinite(secPerMi) || secPerMi <= 0) return '—';
    const style = paceStyle(ex);
    const metric = Units.distanceUnitLabel() === 'km';
    if (style === 'speed') return `${round(3600 / Units.secPerMiToDisplaySecPerUnit(secPerMi), 1)} ${metric ? 'km/h' : 'mph'}`;
    if (style === 'swim') return `${fmtSecShort(Math.round(secPerMi / (metric ? 16.09344 : 17.6)))} /100 ${metric ? 'm' : 'yd'}`;
    if (style === 'row') return `${fmtSecShort(Math.round(secPerMi / 3.218688))} /500 m`;
    return fmtPace(secPerMi);
  }
  const paceGoalOffered = (ex) => paceStyle(ex) === 'pace';
  // "a walk", "a ride": what one session of a cardio activity is called.
  function cardioNoun(ex) {
    const n = `${ex.catalogId || ''} ${ex.name || ''}`.toLowerCase();
    const found = [['walk', 'a walk'], ['hik', 'a hike'], ['swim', 'a swim'], ['row', 'a row'], ['cycl', 'a ride'], ['bike', 'a ride'], ['run', 'a run']].find(([k]) => n.includes(k));
    return found ? found[1] : 'a session';
  }

  function formatValueForExercise(exercise, v, metric) {
    if (v == null) return '—';
    if (exercise.kind === 'weight') return fmtWeight(v);
    if (exercise.kind === 'reps') return fmtCount(exercise, v);
    if (exercise.kind === 'cardio') return (metric || defaultCardioMetric(exercise)) === 'pace' ? fmtPaceFor(exercise, v) : fmtDistance(v);
    return String(v);
  }

  function goalLabelForExercise(exercise, metric) {
    if (exercise.kind === 'weight') return `Goal ${fmtWeight(exercise.goal)}`;
    if (exercise.kind === 'reps') return `Goal ${fmtCount(exercise, exercise.goal)}`;
    if (exercise.kind === 'cardio') {
      const m = metric || defaultCardioMetric(exercise);
      const goal = cardioGoalFor(exercise, m);
      return m === 'pace' ? `Goal ${fmtPaceFor(exercise, goal)}` : `Goal ${fmtDistance(goal)}`;
    }
    return '';
  }

  // The Manage list's second line: the kind unless it's a plain lift (most of the list), then
  // the goal if one is set. Nothing at all for a lift without a goal, so the list doesn't
  // repeat "Lift · no goal set" on every row.
  function manageRowSub(ex) {
    const kind = kindBadge(ex);
    const goal = exerciseGoalSummary(ex).replace(' · no goal set', '');
    const text = (kind === 'Lift' ? goal.replace(/^ · /, '') : kind + goal).trim();
    return text ? `<div class="entry-row-sub">${escapeHtml(text)}</div>` : '';
  }

  // Suffix for an exercise's goals: one clause per goal, or "no goal set".
  function exerciseGoalSummary(exercise) {
    if (exercise.kind === 'habit') {
      const repeat = HABIT_REPEATS.find((r) => r[0] === exercise.repeat);
      return ` · ${exercise.goal || 1}× a day${repeat && repeat[2] > 1 ? ` · ${repeat[1].toLowerCase()}` : ''}`;
    }
    if (exercise.kind === 'cardio') {
      const metrics = cardioMetricsOf(exercise);
      if (!metrics.length) return ' · no goal set';
      return metrics.map((m) => ` · ${goalLabelForExercise(exercise, m)}`).join('');
    }
    return exercise.goal ? ` · ${goalLabelForExercise(exercise)}` : ' · no goal set';
  }

  // The main barbell lifts use all work sets. Other lifts still use the top set.
  const Progression = window.FitProgression;
  const plannedLift = (ex) => !!ex && !!Progression && Progression.supports(ex, exStandardKey(ex)) && looksLikeBarbell(ex);
  // A loaded plan keeps its checkboxes until it is saved, even if tips are turned off.
  // Manual workouts share the set editor. Legacy sessions remain eligible for
  // the same history calculations, with no new adaptive training labels.
  const sessionKey = e => e.training || (e.light ? 'practice' : 'regular');
  const manualKey = (k) => k === 'regular' || k === 'practice';
  const focusedSets = (ex) => !!ex && (ex.kind === 'weight' || (ex.kind === 'reps' && !isDailyEx(ex)));
  const manualSelector = (entry) => `<label class="range-menu"><select class="lift-session manual-session" aria-label="Session type">
    <option value="regular">Working sets</option><option value="practice" ${entry?.light ? 'selected' : ''}>Light practice</option></select>${uiIcon('chevron-down')}</label>`;
  function sessionSetText(ex, s) {
    return ex.kind === 'weight'
      ? fmtWeight(s.weight) + ' × ' + s.reps
      : fmtCount(ex, s.reps) + (s.addedWeight ? ' + ' + fmtWeight(s.addedWeight) : '');
  }
  const showPlan = (ex) => plannedLift(ex) && !manualKey(pendingSession(ex.id)?.session || setDrafts.get(ex.id)?.session) && (coached('showSuggestions') ||
    !!pendingSession(ex.id) || !!setDrafts.get(ex.id)?.session);

  // The small step uses a pair of 1.25 lb plates or 0.5 kg plates.
  function incrementFactor(value) {
    return Units.weightUnitLabel() === 'kg' && value === 0.5 ? 0.4 : value;
  }

  function liftOptions(ex) {
    const prefs = state.settings.liftTips;
    const step = Units.displayToLb(Units.weightUnitLabel() === 'kg' ? 2.5 : 5);
    const lift = prefs[exStandardKey(ex)];
    return { step, method: lift.method, live: lift.live, ceiling: prefs.ceiling, gap: prefs.gap, start: lift.start, increment: incrementFactor(lift.increment) };
  }

  function liftReps(reps) {
    return reps.every((n) => n === reps[0]) ? `${reps.length} × ${reps[0]}` : reps.join(' / ');
  }

  function liftTip(ex, date = todayISO(), session = 'main', entries = entriesFor(ex.id)) {
    const options = liftOptions(ex);
    const pending = pendingSession(ex.id);
    const plan = Progression.suggest(entries.filter(e => e.id !== pending?.entryId), date, session, options.step, options);
    const load = plan.weight ? `${round(Units.lbToDisplay(plan.weight), 2)} ${Units.weightUnitLabel()} · ` : '';
    const headline = plan.reps.length ? load + liftReps(plan.reps) : 'No target today';
    let detail = plan.reason;
    if (plan.picked) {
      const was = plan.coach?.weight ? ` Coach suggested ${round(Units.lbToDisplay(plan.coach.weight), 2)} ${Units.weightUnitLabel()} · ${liftReps(plan.coach.reps)}.` : '';
      const when = relDay(plan.picked);
      const since = entries.some((e) => e.date > plan.picked && e.training === 'main' && e.sets?.some((x) => !x.warmup));
      detail = since ? `Your pick from ${when}, kept as it is: Coach adjusts two or three sets of 4 to 6 reps.`
        : `You picked this ${/^(today|yesterday)$/.test(when) ? when : 'on ' + when}.${was} After this session Coach adjusts from what you log.`;
    }
    else if (plan.reps.length && !state.settings.showRpe) detail = 'Turn on RPE in Settings to progress from your work sets.';
    if (plan.reps.length && session === 'short') detail = 'Save only what you finished. A short session keeps your main target unchanged.';
    if (plan.reps.length && session === 'missed') detail = 'Log completed reps only. A missed target at the planned weight counts as a hard session.';
    return { headline, detail, plan, options, session };
  }

  function liftGuideHtml(options = state.settings.liftTips) {
    const jump = options.step ? `${round(Units.lbToDisplay(options.step * options.increment), 2)} ${Units.weightUnitLabel()}` : 'your chosen increase';
    const method = options.method || 'adaptive';
    const guide = {
      adaptive: `When three sets of five feel like RPE 7 or easier at your target, add ${jump}. At higher effort, build toward three sixes, then add weight and restart at four. Two successful sets at a higher weight confirm that load for next time.`,
      double: `Add up to two reps at RPE 7 or below, otherwise one. Three easy fives at RPE 6 or below add ${jump} straight away. Three sixes within your limit also add weight and restart at four.`,
      linear: `Keep three sets of five. Add ${jump} after all three are complete at the same weight within your RPE limit.`,
    };
    return `<div class="info-block">
      <h3>${Progression.methods[method]}</h3>
      <p>Start with two sets of five. Add a third set next time if both feel like RPE ${method === 'double' ? 6 : 7} or easier. Auto starts around 85% of your recent 5–8 rep weight.</p>
      <p>${guide[method]}</p>
      ${method === 'adaptive' && options.live ? '<p>Enter RPE after each set, before saving. A first set of five or six at RPE 6 or below can trigger one small increase. Accept it or keep the plan. Above your limit, you can reduce the load. Stop if you feel pain.</p>' : ''}
      <p>Rate the last work set. Your highest work RPE counts. Above RPE ${options.ceiling}, repeat the target. Two hard sessions at the same target can reduce the load by about 5%. Warm-ups and light days stay separate.</p>
    </div>`;
  }

  function previewRows(tip, effort) {
    const rows = Progression.preview(tip.plan, tip.options.step, tip.options, effort);
    return rows.map((row, i) => `<tr><th scope="row">${i ? i + 1 : 'Next'}</th>
      <td>${round(Units.lbToDisplay(row.weight), 2)}</td><td>${row.reps.join(' / ')}</td><td>${row.rpe}</td></tr>`).join('');
  }

  function wirePreview(tip) {
    const control = modalSheet().querySelector('.preview-effort');
    if (!control) return;
    control.onchange = () => {
      control.closest('table').querySelector('tbody').innerHTML = previewRows(tip, Number(control.value));
    };
  }

  function liftPreviewHtml(tip, interactive = false) {
    const { plan, options, session } = tip;
    const details = `<p class="suggestion-detail">${escapeHtml(tip.detail)}</p>`;
    if (session !== 'main' || !plan.reps.length || !plan.weight) return details;
    const unit = Units.weightUnitLabel();
    const effort = interactive ? `<label class="range-menu"><select class="preview-effort" aria-label="Assumed RPE for three work sets">
      ${[6, 7, 7.5, 8, 8.5].map((v) => `<option value="${v}"${v === options.ceiling ? ' selected' : ''}>RPE ${v}</option>`).join('')}
      </select>${uiIcon('chevron-down')}</label>` : '';
    return `${details}
      <table class="lift-table">
        <caption><span class="sets-label">Next six sessions${effort}</span></caption>
        <thead><tr><th scope="col">Session</th><th scope="col">${unit}</th><th scope="col">Reps</th><th scope="col">RPE</th></tr></thead>
        <tbody>${previewRows(tip, options.ceiling)}</tbody>
      </table>
      <p class="field-hint">${interactive ? 'Change the example RPE to compare outcomes. ' : ''}This assumes you finish each set at the effort shown. Your log decides the next target.</p>`;
  }

  function liftReportHtml(tip, interactive = false) {
    return `<div class="lift-report">
      <div class="suggestion-headline num">${escapeHtml(tip.headline)}</div>
      ${liftPreviewHtml(tip, interactive)}
      <details class="compact-fold"><summary>${Progression.methods[tip.options.method]} · How it works${CHEVRON_RIGHT_SVG}</summary>${liftGuideHtml(tip.options)}</details>
      <p class="field-hint">Change your plan in Settings → Lifting & progression → Next session tips.</p>
    </div>`;
  }

  function openLiftReport(ex, tip) {
    openModal(`<div class="modal-title-row"><h2>${escapeHtml(ex.name)}</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>
      ${liftReportHtml(tip, true)}`);
    wirePreview(tip);
  }

  function openLiftSettings() {
    const unit = Units.weightUnitLabel();
    const step = unit === 'kg' ? 2.5 : 5;
    const prefs = state.settings.liftTips;
    const choices = (values, current, label) =>
      values.map((v) => `<option value="${v}"${v === current ? ' selected' : ''}>${label(v)}</option>`).join('');
    const rows = Object.entries(Progression.lifts)
      .map(([key, name]) => {
        const { increment, start, method, live } = prefs[key];
        return `<section class="method-card" data-lift-card="${key}" ${key === 'bench' ? '' : 'hidden'}>
        <label class="lift-setting"><strong>${name}</strong><select data-method="${key}" aria-label="${name} progression">${choices(Object.keys(Progression.methods), method, (m) => Progression.methods[m])}</select></label>
        <p class="field-hint" data-method-note></p>
        <div class="load-controls">
          <label class="field"><span class="field-label">Start (${unit})</span>
          <input type="number" step="any" inputmode="decimal" min="0.01" aria-label="${name} starting weight (${unit})" placeholder="Auto"
            data-start="${key}" value="${start == null ? '' : round(Units.lbToDisplay(start), 2)}"${canonAttr(start)}></label>
          <label class="field"><span class="field-label">Increase (${unit})</span>
          <select data-jump="${key}" aria-label="${name} increase (${unit})">${choices(Progression.increments, increment, (n) => '+' + incrementFactor(n) * step)}</select></label>
        </div>
        <div class="lift-setting live-switch">Live suggestions${switchHtml(`data-live="${key}"`, name + ' live suggestions', live)}</div>
      </section>`;
      })
      .join('');
    openModal(`<div class="modal-title-row"><h2>Next session tips</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>
      <form class="form-card lift-settings" id="liftPrefs">
        <div class="segmented lift-tabs" role="radiogroup" aria-label="Lift">${Object.entries(Progression.lifts)
          .map(
            ([key, name]) => `<button type="button" role="radio" data-lift-tab="${key}" aria-checked="${key === 'bench'}">${name}</button>`,
          )
          .join('')}</div>
        ${rows}
        <strong>All three lifts</strong>
        <label class="lift-setting">RPE limit<select id="liftCeiling">${choices(Progression.ceilings, prefs.ceiling, String)}</select></label>

        <label class="lift-setting">Easy return after<select id="liftGap">${choices(Progression.gaps, prefs.gap, (n) => n + ' days')}</select></label>
        <div class="lift-setting">Expand last workout in Log${switchHtml('id="liftShowLast"', 'Expand last workout', prefs.showLast)}</div>
        <details class="compact-fold" id="previewLift"><summary>Preview six sessions ${CHEVRON_RIGHT_SVG}</summary><div class="preview-table"></div></details>
        <details class="compact-fold"><summary>How settings work ${CHEVRON_RIGHT_SVG}</summary>
        <p class="field-hint">Auto starts from your recent 5–8 reps. Start sets a first workout only. For an ongoing lift, change the weight in Log. Above the RPE limit, hold the target.</p>
        <p class="field-hint">${!state.settings.showSuggestions ? 'Turn on Next session tips to show targets. ' : ''}${!state.settings.showRpe ? 'Enable RPE to advance. ' : ''}Saving recalculates suggestions and keeps your logged sets.</p></details>
        <div class="btn-row"><button type="button" class="btn btn-secondary" id="resetLiftPrefs">Reset</button><button type="submit" class="btn btn-primary">Save settings</button></div>
      </form>`);
    const form = document.getElementById('liftPrefs');
    modalSheet().querySelector('.modal-close').focus({ preventScroll: true });
    const explain = () =>
      form.querySelectorAll('[data-method]').forEach((el) => {
        const card = el.closest('.method-card');
        card.querySelector('.live-switch').hidden = el.value !== 'adaptive';
        card.querySelector('[data-method-note]').textContent = {
          adaptive: 'Add weight after comfortable fives. Build reps when the effort goes up.',
          linear: 'Add weight after three sets of five within your RPE limit.',
          double: 'Build from four to six reps before adding weight. Easy fives can skip ahead.',
        }[el.value];
      });
    let liftKey = 'bench';
    const preview = () => {
      const fold = form.querySelector('#previewLift');
      if (!fold.open) return;
      const input = form.querySelector('[data-start="' + liftKey + '"]');
      const ex = activeExercises().find((e) => plannedLift(e) && exStandardKey(e) === liftKey);
      const step = Units.displayToLb(unit === 'kg' ? 2.5 : 5);
      const options = {
        step,
        method: form.querySelector('[data-method="' + liftKey + '"]').value,
        ceiling: Number(form.querySelector('#liftCeiling').value),
        gap: Number(form.querySelector('#liftGap').value),
        increment: incrementFactor(Number(form.querySelector('[data-jump="' + liftKey + '"]').value)),
        start: input.value ? fieldCanon(input, Units.displayToLb) : null,
      };
      const entries = ex ? entriesFor(ex.id).filter((e) => e.id !== pendingSession(ex.id)?.entryId) : [];
      const plan = Progression.suggest(entries, todayISO(), 'main', step, options);
      fold.querySelector('.preview-table').innerHTML = plan.weight
        ? liftPreviewHtml({ plan, options, session: 'main', detail: plan.reason })
        : '<p class="field-hint">Enter a starting weight or log a session first.</p>';
    };
    form.querySelectorAll('[data-lift-tab]').forEach(
      (btn) =>
        (btn.onclick = () => {
          liftKey = btn.dataset.liftTab;
          form.querySelectorAll('[data-lift-tab]').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
          form.querySelectorAll('[data-lift-card]').forEach((c) => (c.hidden = c.dataset.liftCard !== liftKey));
          preview();
        }),
    );
    form.querySelector('#previewLift').ontoggle = preview;
    form.oninput = () => {
      form.dataset.dirty = '1';
      preview();
    };
    form.addEventListener('click', (e) => {
      if (e.target.closest('[role="switch"]')) form.dataset.dirty = '1';
    });
    form.onchange = () => {
      explain();
      preview();
    };
    form
      .querySelectorAll('[data-start]')
      .forEach((f) => (f.oninvalid = () => form.querySelector('[data-lift-tab="' + f.dataset.start + '"]').click()));
    explain();
    form.querySelectorAll('[data-live]').forEach((el) => {
      el.onclick = () => el.setAttribute('aria-checked', String(!isOn(el)));
    });
    const last = form.querySelector('#liftShowLast');
    last.onclick = () => last.setAttribute('aria-checked', String(!isOn(last)));
    form.querySelector('#resetLiftPrefs').onclick = () => confirmDialog('Reset all three lifts?', 'Their settings go back to the defaults. Your logged sets stay as they are.', 'Reset', resetPrefs, { closeSheet: false });
    const resetPrefs = () => {
      form.dataset.dirty = '1';
      form.querySelectorAll('[data-start]').forEach((el) => {
        el.value = '';
      });
      form.querySelectorAll('[data-method]').forEach((el) => {
        el.value = 'adaptive';
      });
      form.querySelectorAll('[data-live]').forEach((el) => el.setAttribute('aria-checked', 'true'));
      explain();
      form.querySelectorAll('[data-jump]').forEach((el) => {
        el.value = '1';
      });
      form.querySelector('#liftCeiling').value = Progression.defaults.ceiling;
      form.querySelector('#liftGap').value = Progression.defaults.gap;
      last.setAttribute('aria-checked', 'false');
      preview();
    };
    form.onsubmit = (ev) => {
      ev.preventDefault();
      const next = {
        ceiling: Number(form.querySelector('#liftCeiling').value),
        gap: Number(form.querySelector('#liftGap').value),
        showLast: isOn(last),
      };
      for (const key of Object.keys(Progression.lifts)) {
        const input = form.querySelector(`[data-start="${key}"]`);
        next[key] = {
          method: form.querySelector(`[data-method="${key}"]`).value,
          live: isOn(form.querySelector(`[data-live="${key}"]`)),
          start: input.value ? fieldCanon(input, Units.displayToLb) : null,
          increment: Number(form.querySelector(`[data-jump="${key}"]`).value),
        };
      }
      if (!Progression.validSettings(next, LIMITS.weightLb)) {
        warn('Check your starting weights.');
        return;
      }
      state.settings.liftTips = next;
      if (!save()) {
        state.settings.liftTips = prefs;
        return;
      }
      delete form.dataset.dirty;
      closeModal();
      settingsCaptions();
      renderDashboard();
      refreshLiftTip(exerciseById(document.getElementById('logExercise').value));
      toast('Next session tips saved');
    };
  }


  function openLiftTargets(lifts) {
    openChartSheet('Next lifts', itemIconHtml('dumbbell'), (body) => {
      const rows = lifts.map((ex) => {
        const tip = liftTip(ex);
        return { id: ex.id, icon: exerciseIconHtml(ex), name: exerciseLabelHtml(ex), sub: escapeHtml(pickTarget(ex) || tip.headline) + ' · ' + Progression.methods[tip.options.method], value: '' };
      });
      body.innerHTML = areaListHtml('Choose a lift to log', rows) +
        '<p class="field-hint">Open a lift and tap Plan to see its next six sessions. Change each method in Settings → Lifting & progression → Next session tips.</p>';
      wireAreaList(body, logExerciseFromDetail);
    });
  }

  function sessionFieldHtml(entry) {
    const value = entry ? (entry.training || (entry.light ? 'light' : 'free')) : 'main';
    const options = Object.entries(Progression.sessions).filter(([key]) => !entry || key !== 'sick');
    return `<label class="range-menu"><select class="lift-session" aria-label="Session type">
      ${options.map(([key, label]) => `<option value="${key}"${value === key ? ' selected' : ''}>${label}</option>`).join('')}
    </select>${uiIcon('chevron-down')}</label>`;
  }

  function syncLogExtras(compact) {
    const extras = document.getElementById('logExtras');
    const date = document.getElementById('logDate');
    const note = document.getElementById('logNote');
    const fields = document.getElementById('logFields');
    const dynamic = document.getElementById('logDynamicFields');
    extras.hidden = !compact;
    if (compact) {
      extras.append(date.closest('label'), note.closest('label'));
      const caption = () => {
        const day = date.value === todayISO() ? 'Today' : date.value ? fmtDateShort(date.value) : 'Set date';
        document.getElementById('logExtrasLabel').textContent = day + (note.value ? ' · Edit note' : ' · Add note');
      };
      date.oninput = note.oninput = caption;
      caption();
    } else {
      fields.insertBefore(date.closest('label'), dynamic);
      fields.insertBefore(note.closest('label'), extras);
    }
  }

  // Only an explicit partial save persists a plan. History contains completed sets only.
  function pendingSession(id) {
    const list = state.pendingLifts;
    return Array.isArray(list) && list.find(p => p?.exerciseId === id && Array.isArray(p.rows)
      && state.entries.some(e => e.id === p.entryId && e.exerciseId === id && e.date === p.date && sessionKey(e) === p.session && e.sets?.length));
  }
  // Drafts can arrive via a backup or the saved drafts. Rebuild only the fields the form knows.
  function cleanDraftRows(list) {
    return list.filter((r) => r && typeof r === 'object').map((r) => ({
      weight: Number.isFinite(r.weight) ? r.weight : null,
      addedWeight: Number.isFinite(r.addedWeight) ? r.addedWeight : null,
      reps: /^\d{0,6}$/.test(String(r.reps)) ? r.reps : '',
      rpe: /^\d{0,2}(\.\d+)?$/.test(String(r.rpe)) ? r.rpe : '',
      edited: !!r.edited, warmup: !!r.warmup, primary: !!r.primary && !r.warmup, done: !!r.done,
      typed: !!r.typed, unticked: !!r.unticked,
    }));
  }
  function restoreSessions(onlyId) {
    if (!Array.isArray(state.pendingLifts)) return;
    for (const ex of state.exercises.filter(focusedSets)) {
      if (onlyId && onlyId !== ex.id) continue;
      const p = pendingSession(ex.id);
      if (!p || !p.rows.length) continue;
      const rows = cleanDraftRows(p.rows).map((r) => ({ ...r, done: false }));
      if (rows.length) setDrafts.set(ex.id, { kind: ex.kind, rows, date: p.date, note: '', session: p.session, raised: p.raised });
    }
  }
  function updateSessionUI() {
    const form = document.getElementById('logForm');
    const active = form.classList.contains('is-lift') && !form.hidden && !document.getElementById('view-log').hidden;
    document.body.classList.toggle('training', active);
    const saveButton = form.querySelector('.session-bar button');
    saveButton.textContent = active ? 'Review & save' : 'Save entry';
    const cancel = document.getElementById('logCancelLift');
    cancel.hidden = true;
    if (!active) return;
    const host = document.getElementById('logDynamicFields');
    const pending = pendingSession(host.dataset.exercise);
    const previous = pending && state.entries.find(e => e.id === pending.entryId);
    const saved = previous ? previous.sets.filter(s => !s.warmup).length : 0;
    const work = host.querySelector('.work-sets');
    const count = work.querySelectorAll('.finished').length;
    const warm = host.querySelectorAll('.warmup-sets .finished').length;
    document.getElementById('setCount').innerHTML = `<b>${count+saved} of ${work.children.length+saved} done</b><small>Work sets${warm ? ' · '+warm+' warm-up' : ''}</small>`;
    host.querySelectorAll('.sets-container').forEach(group => [...group.children].forEach((row, i) => {
      row.querySelector('.set-done').setAttribute('aria-label', (group === work ? 'Work set ' : 'Warm-up ') + (i+1) + ' done');
    }));
    const edit = host.querySelector('#editSets');
    const use = host.querySelector('[data-action=use-target]');
    const ready = [...work.querySelectorAll('input')].some(el => el.value) || !!pending;
    cancel.hidden = !ready && !activeLifts().includes(host.dataset.exercise);
    if (use) {
      use.hidden = use.dataset.available !== 'true' || ready;
    edit.hidden = !use.hidden && !host.querySelector('.warmup-sets .set-row') && work.children.length === 1 && !host.classList.contains('editing-sets');
    const target = host.querySelector('.lift-target .last-time-head');
    if (edit.parentElement !== target && use.hidden) target.append(edit);
    if (!use.hidden) host.querySelector('.session-actions').prepend(edit);
    } else {
      host.querySelector('.manual-head').append(edit);
      host.querySelector('.lift-session').disabled = !!pending;
      byId('logDate').disabled = !!pending;
    }
    edit.textContent = host.classList.contains('editing-sets') ? 'Close edits' : 'Edit sets';
    edit.setAttribute('aria-expanded', String(host.classList.contains('editing-sets')));
    host.querySelector('#finishDraft').hidden = !pending;
    host.querySelectorAll('.set-actions').forEach(el => el.hidden = !host.classList.contains('editing-sets'));
    const ex = exerciseById(host.dataset.exercise);
    if (ex?.kind === 'weight') updateBestNote(host, ex);
  }
  /* Entry pages
     The Workout and Body entry forms live on the Log page and open by moving into the one sheet
     (#modalSheet), as Settings pages do, so every popup has the same sizes, drag rules, motion,
     Back and Escape. A sheet opened over one (Plan, Review, How to do it) takes its place for a
     moment, and closing it brings the entry back. Closing the entry itself puts it home. */
  let logPage = null;
  function showLogPage(form) {
    if (logPage === form) return;
    openModal('');
    logPage = form;
    form.hidden = false;
    modalSheet().append(form);
    modalSheet().scrollTop = 0;
    updateSessionUI();
  }
  function parkLogPage() {
    if (!logPage || !modalSheet().contains(logPage)) return false;
    logPage.hidden = true;
    byId(logPage.id === 'logForm' ? 'logSwitchCard' : 'logWaterPanel').before(logPage);
    return true;
  }
  // What the page underneath needs once an entry is put away for good.
  function logPageClosed(form) {
    if (form.id === 'logForm') {
      rememberSets(byId('logDynamicFields'));
      writeDrafts();
      logEx.pickerOpen = true;
      syncLogWorkoutUI();
    }
    renderRecentEntries();
    renderActiveStack();
  }
  // Leaving Log while an entry waits under another sheet puts it away too.
  function dropLogPage() {
    if (!logPage) return;
    if (modalSheet().contains(logPage)) { closeModal(true); return; }
    const form = logPage;
    logPage = null;
    logPageClosed(form);
  }
  // Opens a tracker's entry from anywhere in the app.
  function openBodyLog(trackerId) {
    openLogCategory('measurements');
    const select = byId('logTracker');
    select.value = trackerId;
    select.dispatchEvent(new Event('change'));
    showLogPage(byId('logMeasurementForm'));
  }
  const closeBodySheet = () => { if (logPage?.id === 'logMeasurementForm') closeModal(true); };

  let closeLift = null;
  function wireSessions() {
    const form = document.getElementById('logForm');
    const host = document.getElementById('logDynamicFields');
    // Closing keeps the sets as a draft, so there is nothing to confirm.
    closeLift = () => {
      if (logPage === form) { closeModal(true); return; }
      logPageClosed(form);
    };
    document.addEventListener('click', e => { if (e.target.closest('[data-close-lift]')) closeLift(); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-calc]');
      if (b) { e.stopPropagation(); openCalculators(b.dataset.calc, b.dataset.calcLift); }
    });
    byId('activeStack').addEventListener('click', (e) => {
      const open = e.target.closest('[data-active]');
      if (open) openLogFor(open.dataset.active);
    });
    byId('logCancelLift').addEventListener('click', () => cancelActive(byId('logDynamicFields').dataset.exercise));
    window.addEventListener('resize', () => { if (!byId('activeStack').hidden) renderActiveStack(); });
    form.addEventListener('input', (e) => { if (e.isTrusted) e.target.closest('.set-row')?.setAttribute('data-typed', '1'); });
    let keepTimer = 0;
    form.addEventListener('input', () => { clearTimeout(keepTimer); keepTimer = setTimeout(keepDrafts, 500); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepDrafts(); });
    window.addEventListener('pagehide', keepDrafts);
    document.addEventListener('click', (e) => { if (e.target.closest('[data-open-profile]')) { closeModal(); openSettings(); showSettingsPage('profile'); } });
    form.addEventListener('click', e => {
      if (!host.querySelector('.lift-plan')) return;
      const b = e.target.closest('button');
      if (!b) return;
      if (b.matches('.set-done')) {
        const row = b.closest('.set-row');
        const on = row.classList.toggle('finished');
        b.setAttribute('aria-pressed', String(on));
        // A set the lifter unticked stays unticked: Review won't count it as typed in.
        if (e.isTrusted) row.dataset.unticked = on ? '' : '1';
        delete host.querySelector('.work-sets').dataset.filled;
        host.querySelector('.work-sets').refreshCue?.();
      }
      if (b.id === 'editSets') host.classList.toggle('editing-sets');
      if (b.id === 'finishDraft') {
        const id = host.dataset.exercise;
        confirmDialog('Finish this session?', 'The sets you saved stay. The sets not saved yet are discarded.', 'Finish', () => {
          const prior = state.pendingLifts;
          state.pendingLifts = prior.filter(p => p.exerciseId !== id);
          if (!save()) { state.pendingLifts = prior; return; }
          resetSession(exerciseById(id),host);
          updateSessionUI();
        }, { danger: true, closeSheet: false });
      }
      updateSessionUI();
    });
    form.addEventListener('input',updateSessionUI);
  }
  function resetSession(ex,host) {
    dropDraft(ex.id);
    host.dataset.exercise = '';
    host.classList.remove('editing-sets');
    document.getElementById('logNote').value = '';
    document.getElementById('logDate').value = todayISO();
    restoreSessions(ex.id);
    showLogFields(host,ex);
    syncLogWorkoutUI();
    renderRecentEntries(); renderDashboard(); renderHistory();
  }
  // A set whose weight and reps were typed in by hand counts as done when saving; the Done tick
  // is for marking sets during the workout. Sets filled from the plan still need their tick.
  function setRowFilled(row) {
    if (row.dataset.typed !== '1' || row.dataset.unticked === '1') return false;
    const reps = row.querySelector('.set-reps');
    const load = row.querySelector('.set-weight');
    return !!reps && reps.value.trim() !== '' && (!load || load.value.trim() !== '');
  }
  /* Next time
     A finished main session of a coached lift ends with a choice of what to do next time, while
     it is fresh: Coach's pick (chosen already, so an untouched save works as before), or one
     more rep, two more, one more on every set, one more set, heavier, lighter, or the same
     again. Anything but Coach's pick is kept on the entry as `next` (see Progression.suggest). */
  const HEAVIER = { lb: [2.5, 5, 10], kg: [1.25, 2.5, 5] };
  function nextTimeChoices(ex, date, sameEntry, newSets) {
    const sets = [...(sameEntry?.sets || []), ...newSets].filter((x) => !x.warmup && x.weight > 0 && x.reps > 0);
    if (!sets.length) return null;
    const unit = Units.weightUnitLabel();
    const weight = sets[sets.length - 1].weight;
    const reps = sets.map((x) => x.reps);
    const step = liftOptions(ex).step;
    const after = [...entriesFor(ex.id).filter((e) => e.id !== sameEntry?.id),
      { id: 'en_review', exerciseId: ex.id, date, training: 'main', sets: [...(sameEntry?.sets || []), ...newSets], note: null }];
    const coach = liftTip(ex, date, 'main', after).plan;
    const more = (n) => { const r = reps.slice(); for (let i = 0; i < n; i++) r[r.indexOf(Math.min(...r))]++; return r; };
    const amounts = HEAVIER[unit] || HEAVIER.lb;
    let amount = amounts[1];
    const lighter = Progression.reduce(weight, 0.95, step);
    const same = (a, b) => a && b && Math.abs(a.weight - b.weight) < 0.01 && a.reps.join() === b.reps.join();
    const moves = [
      ['rep', 'One more rep', () => ({ weight, reps: more(1) })],
      ['reps', 'Two more reps', () => ({ weight, reps: more(2) })],
      ['each', 'One more rep on every set', () => ({ weight, reps: reps.map((n) => n + 1) })],
      ['set', 'One more set', () => ({ weight, reps: [...reps, reps[reps.length - 1]] })],
      ['heavier', 'Heavier, same reps', () => ({ weight: weight + Units.displayToLb(amount), reps })],
      lighter ? ['lighter', 'About 5% lighter, same reps', () => ({ weight: lighter, reps })] : null,
      ['same', 'Same again', () => ({ weight, reps })],
    ].filter(Boolean);
    const coachPick = coach.weight && coach.reps.length ? { weight: coach.weight, reps: coach.reps } : null;
    const shown = coachPick ? moves.filter(([key, , get]) => key === 'heavier' || !same(get(), coachPick)) : moves;
    let choice = coachPick ? 'coach' : 'same';
    const text = (p) => `${round(Units.lbToDisplay(p.weight), 2)} ${unit} · ${p.reps.join(' / ')}`;
    const pickOf = (key) => (key === 'coach' ? coachPick : moves.find((m) => m[0] === key)[2]());
    // Coach adjusts two or three work sets of 4 to 6 reps; anything else stays as picked.
    const outside = (p) => p.reps.length > 3 || p.reps.some((n) => n < 4 || n > 6);
    const row = (key, label, p, coachRow) => `<div class="next-opt${coachRow ? ' is-coach' : ''}" role="radio" tabindex="0" aria-checked="false" data-move="${key}">
      <span class="next-radio" aria-hidden="true"></span><span class="next-text"><b class="num" data-next-text>${text(p)}</b><small>${escapeHtml(label)}</small></span>
      ${coachRow ? `<span class="next-tag">${coachMarkHtml('xs')}Coach</span>` : ''}
      ${key === 'heavier' ? `<span class="next-amounts" role="group" aria-label="How much heavier">${amounts.map((a) => `<button type="button" aria-pressed="${a === amount}" data-amount="${a}">+${a}</button>`).join('')}</span>` : ''}</div>`;
    const html = `<section class="next-time">
      <div class="next-head">${coachMarkHtml('sm')}<b>Next time</b><span class="muted-text">Coach suggests, you choose</span></div>
      <div class="next-list" role="radiogroup" aria-label="Next time">
        ${coachPick ? row('coach', coach.reason.replace(/^You logged .*? at a peak RPE of [\d.]+\. /, ''), coachPick, true) : ''}
        ${shown.map(([key, label, get]) => row(key, label, get(), false)).join('')}
      </div>
      <p class="next-note muted-text" hidden>Coach adjusts two or three sets of 4 to 6 reps, so it keeps this as it is until you are back in that range.</p>
    </section>`;
    let box = null;
    const paint = () => {
      box.querySelectorAll('[data-move]').forEach((el) => el.setAttribute('aria-checked', String(el.dataset.move === choice)));
      box.querySelectorAll('[data-amount]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.amount) === amount)));
      const heavy = box.querySelector('[data-move="heavier"] [data-next-text]');
      if (heavy) heavy.textContent = text(pickOf('heavier'));
      box.querySelector('.next-note').hidden = !outside(pickOf(choice));
    };
    const wire = (sheet) => {
      box = sheet.querySelector('.next-time');
      box.addEventListener('click', (e) => {
        const a = e.target.closest('[data-amount]');
        if (a) { amount = Number(a.dataset.amount); choice = 'heavier'; return paint(); }
        const opt = e.target.closest('[data-move]');
        if (opt) { choice = opt.dataset.move; paint(); }
      });
      box.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-move]')) { e.preventDefault(); e.target.click(); }
      });
      paint();
    };
    // What to keep on the entry: nothing when Coach's own pick stands.
    const picked = () => (choice === 'coach' ? null : (({ weight, reps }) => ({ weight, reps: reps.slice() }))(pickOf(choice)));
    return { html, wire, picked };
  }


  /* Calculators
     Every number the app works out from a formula has a calculator button beside it. It opens
     this sheet on that calculator, filled with your own numbers; change any of them (another
     body weight, someone else) and the answer follows. Nothing here is saved. The answers are
     drawn the way the app draws them elsewhere: the BMI bar, the strength ladder, the plate
     bar and the same level tables. */
  const CALC_TABS = [['bmi', 'BMI'], ['strength', 'Strength level'], ['onerm', 'One-rep max'], ['running', 'Running level'], ['water', 'Water'], ['calories', 'Calories and protein'], ['plates', 'Plates']];
  const calcBtnHtml = (tab, extra = '') => `<button type="button" class="icon-btn-sm calc-btn" data-calc="${tab}"${extra} aria-label="Open the ${(CALC_TABS.find((t) => t[0] === tab) || ['', tab])[1]} calculator">${STATIC_ICONS.calculator}</button>`;
  let calc = null;
  function myCalcNumbers(lift) {
    const w = latestMeasurement(BODY_WEIGHT_TRACKER_ID);
    const weightLb = w ? w.value : null;
    return {
      weight: weightLb ? round(Units.lbToDisplay(weightLb), 1) : '', heightCm: state.profile.heightCm || null, age: state.profile.age || '', sex: state.profile.sex || 'male',
      lift: lift && S.STRENGTH[lift] ? lift : 'bench', liftWeight: '', liftReps: '5', oneWeight: '', oneReps: '5',
      dist: Units.distanceUnitLabel() === 'km' ? '5' : '3.1', time: '30:00', water: state.settings.nutritionCalc?.activityLevel === 'sedentary' ? 'low' : 'moderate',
      activity: state.settings.nutritionCalc?.activityLevel || 'moderate', goal: state.settings.nutritionCalc?.goal || 'maintain', plates: '', bar: String(S.BAR_WEIGHT[Units.weightUnitLabel()] || 45),
    };
  }
  function openCalculators(tab = 'bmi', lift) {
    calc = { tab, mine: myCalcNumbers(lift) };
    calc.v = { ...calc.mine };
    openModal(`<div class="modal-title-row"><div class="calc-title"><h2>Calculators</h2>
        <label class="range-menu"><select data-calc-pick aria-label="Calculator">${CALC_TABS.map(([k, l]) => `<option value="${k}"${k === tab ? ' selected' : ''}>${l}</option>`).join('')}</select>${uiIcon('chevron-down')}</label></div>
        <button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text calc-note">Try any numbers. Nothing here changes your data.</p>
      <div class="calc-in" id="calcIn"></div>
      <div class="card calc-res" id="calcRes" aria-live="polite"></div>
      <button type="button" class="btn btn-secondary btn-block" data-calc-mine>Back to my numbers</button>`);
    const sheet = modalSheet();
    sheet.querySelector('[data-calc-pick]').addEventListener('change', (e) => { calc.tab = e.target.value; drawCalcInputs(); });
    sheet.querySelector('[data-calc-mine]').addEventListener('click', () => { calc.v = { ...calc.mine }; calc.heightFt = null; drawCalcInputs(); });
    const take = (e) => { if (e.target.dataset.k) { calc.v[e.target.dataset.k] = e.target.value; drawCalcResult(); } };
    sheet.querySelector('#calcIn').addEventListener('input', take);
    sheet.querySelector('#calcIn').addEventListener('change', take);
    drawCalcInputs();
    // Focus starts on Close, not on the calculator menu, so nothing is outlined on opening.
    sheet.querySelector('.modal-close').focus({ preventScroll: true });
  }
  function drawCalcInputs() {
    const v = calc.v;
    const wu = Units.weightUnitLabel();
    const num = (k, label, step = 'any') => `<label class="field"><span class="field-label">${label}</span><input type="number" inputmode="decimal" step="${step}" min="0" data-k="${k}" value="${escapeHtml(String(v[k] ?? ''))}" /></label>`;
    const sel = (k, label, opts, wide) => `<label class="field${wide ? ' is-wide' : ''}"><span class="field-label">${label}</span><select data-k="${k}">${opts.map(([val, l]) => `<option value="${val}"${String(v[k]) === String(val) ? ' selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></label>`;
    const sex = sel('sex', 'Sex', [['male', 'Male'], ['female', 'Female']]);
    // Height is entered as in Profile, in its length unit.
    const metric = state.settings.lengthUnit === 'cm';
    if (calc.heightFt == null) { const fi = v.heightCm ? cmToFtIn(v.heightCm) : { ft: '', inch: '' }; calc.heightFt = fi.ft; calc.heightIn = fi.inch; }
    const height = metric ? `<label class="field"><span class="field-label">Height (cm)</span><input type="number" inputmode="decimal" step="any" min="0" data-h="cm" value="${v.heightCm ? round(v.heightCm, 1) : ''}" /></label>`
      : `<label class="field"><span class="field-label">Height (ft, in)</span><span class="calc-pair"><input type="number" inputmode="numeric" min="0" data-h="ft" value="${calc.heightFt}" aria-label="Feet" /><input type="number" inputmode="decimal" min="0" step="any" data-h="in" value="${calc.heightIn}" aria-label="Inches" /></span></label>`;
    const lifts = S.STRENGTH_KEYS.map((k) => [k, S.STRENGTH[k].label]).sort((a, b) => a[1].localeCompare(b[1]));
    // The field is already called Activity, so the options drop the word.
    const activity = Object.entries(S.ACTIVITY_LEVELS).map(([k, a]) => [k, a.label.replace(/ activity$/, '')]);
    const html = {
      bmi: num('weight', `Body weight (${wu})`) + height,
      strength: sel('lift', 'Exercise', lifts, true) + sex + num('weight', `Body weight (${wu})`) + num('liftWeight', `Your lift (${wu}), optional`) + num('liftReps', 'Reps', '1'),
      onerm: num('oneWeight', `Weight (${wu})`) + num('oneReps', 'Reps', '1'),
      running: num('dist', `Distance (${Units.distanceUnitLabel()})`) + `<label class="field"><span class="field-label">Time (m:ss or h:mm:ss)</span><input type="text" inputmode="numeric" data-k="time" value="${escapeHtml(v.time)}" /></label>` + sex + num('age', 'Age', '1'),
      water: num('weight', `Body weight (${wu})`) + height + sel('water', 'Activity', Object.entries(S.WATER_ACTIVITY).map(([k, a]) => [k, a.label]), true),
      calories: num('weight', `Body weight (${wu})`) + height + num('age', 'Age', '1') + sex + sel('activity', 'Activity', activity) + sel('goal', 'Goal', [['lose', 'Lose'], ['maintain', 'Maintain'], ['gain', 'Gain']]),
      plates: num('plates', `Total on the bar (${wu})`) + num('bar', `Bar (${wu})`),
    }[calc.tab];
    const host = byId('calcIn');
    host.innerHTML = html;
    host.querySelectorAll('[data-h]').forEach((el) => el.addEventListener('input', () => {
      if (el.dataset.h === 'cm') v.heightCm = parseFloat(el.value) || null;
      else {
        calc[el.dataset.h === 'ft' ? 'heightFt' : 'heightIn'] = el.value;
        const ft = parseFloat(calc.heightFt) || 0, inch = parseFloat(calc.heightIn) || 0;
        v.heightCm = ft || inch ? (ft * 12 + inch) * 2.54 : null;
      }
      drawCalcResult();
    }));
    drawCalcResult();
  }
  const tableHtml = (rows, head) => `<div class="standards-preview">${head ? `<div class="standards-preview-row bmi-table-head">${head.map((h) => `<span>${h}</span>`).join('')}</div>` : ''}
      ${rows.map((r) => `<div class="standards-preview-row${r.on ? ' is-selected' : ''}">${r.cells.map((c) => `<span>${c}</span>`).join('')}</div>`).join('')}</div>`;
  function drawCalcResult() {
    const v = calc.v;
    const wu = Units.weightUnitLabel();
    const lb = (x) => { const n = parseFloat(x); return n > 0 ? Units.displayToLb(n) : null; };
    const w = fmtWeight;
    // The answer first: what it is, then the number, then what it means.
    const head = (label, big, note = '', cls = '') => `<div class="calc-head"><span class="calc-label">${label}</span><div class="calc-now"><b class="num">${big}</b>${note ? `<span class="${cls}">${note}</span>` : ''}</div></div>`;
    const line = (t, muted) => `<p class="insight-line${muted ? ' muted-text' : ''}">${t}</p>`;
    const need = (what) => line(`Enter ${what} to see the result.`, true);
    const weightLb = lb(v.weight);
    const out = (() => {
      if (calc.tab === 'bmi') {
        if (!weightLb || !v.heightCm) return need('a body weight and height');
        // S.LB_PER_KG is kilograms in a pound.
        const bmi = round(S.bmiFromKgCm(weightLb * S.LB_PER_KG, v.heightCm), 1);
        const cat = S.bmiCategory(bmi);
        return head('BMI', bmi, cat, BMI_CATEGORY_CLASS[cat]) +
          bmiBarHtml(bmi, true, null, { weightLb, heightCm: v.heightCm }) +
          bmiRangesHtml(cat, v.heightCm, 'At this height') +
          line('Ranges are the CDC adult ones. Press and slide on the bar to read any BMI.', true);
      }
      if (calc.tab === 'strength') {
        const std = S.STRENGTH[v.lift];
        const reps = std.metric === 'reps';
        const t = weightLb && S.strengthThresholds(v.lift, v.sex, weightLb);
        if (!t) return need('a body weight');
        const fmt = (x) => (reps ? `${x} rep${x === 1 ? '' : 's'}` : w(x));
        const lw = reps ? parseFloat(v.liftReps) : lb(v.liftWeight);
        const est = lw ? (reps ? lw : S.estimateOneRM(lw, parseInt(v.liftReps, 10) || 1)?.value) : null;
        const tier = est ? S.tierIndex(est, t) : null;
        const rows = S.TIER_LABELS.map((l, j) => ({ cells: [l, j ? `${fmt(t[j - 1])}+` : `Under ${fmt(t[0])}`], on: j === tier }));
        const big = est ? S.TIER_LABELS[tier] : std.label;
        const note = est ? (reps ? `${fmt(est)} at body weight` : `Est. 1RM ${w(est)}`) : `${reps ? 'Reps' : 'One-rep max'} for each level`;
        return head(est ? std.label : `${v.sex === 'female' ? 'Women' : 'Men'} at ${w(weightLb)}`, big, note) +
          ladderHtml({ cuts: t, now: est, nowLabel: reps ? 'These reps' : 'This est. 1RM', name: std.label, bw: weightLb, readable: !reps }) +
          tableHtml(rows) +
          line(reps ? 'Best reps in one set at body weight.' : `One-rep max at this body weight. Your lift is turned into a one-rep max with the Epley formula, on ${S.ONE_RM_MAX_REPS} reps or fewer.`, true);
      }
      if (calc.tab === 'onerm') {
        const wt = lb(v.oneWeight), r = parseInt(v.oneReps, 10);
        const e = wt && S.estimateOneRM(wt, r);
        if (!e) return need(`a weight and 1 to ${S.ONE_RM_MAX_REPS} reps`);
        const rows = [1, 2, 3, 5, 8, 10].map((n) => ({ cells: [`${n} rep${n === 1 ? '' : 's'}`, w(n === 1 ? e.value : e.value / (1 + n / 30)), `${Math.round(100 / (n === 1 ? 1 : 1 + n / 30))}%`], on: n === r }));
        return head('Estimated one-rep max', w(e.value), `from ${w(wt)} × ${r}`) +
          tableHtml(rows, ['Reps', 'Weight', 'Of 1RM']) +
          line('Epley: weight × (1 + reps ÷ 30).', true);
      }
      if (calc.tab === 'running') {
        const d = parseFloat(v.dist), parts = String(v.time).split(':').map(Number);
        const sec = parts.some(Number.isNaN) ? 0 : parts.reduce((t, n) => t * 60 + n, 0);
        const mi = Units.distanceUnitLabel() === 'km' ? d / 1.609344 : d;
        if (!(mi > 0) || !(sec > 0)) return need('a distance and time');
        const lvl = S.runLevel(v.sex, parseFloat(v.age) || null, mi, sec);
        const per = sec / (Units.distanceUnitLabel() === 'km' ? d : mi);
        const facts = `Pace ${fmtDuration(Math.round(per))} per ${Units.distanceUnitLabel()} · 5K equivalent ${fmtDuration(Math.round(S.fiveKEquivalentSec(mi, sec)))}`;
        if (!lvl) return head('Running level', 'Out of range') + line(facts) + line('Levels cover one mile to a marathon.', true);
        const rows = S.RUN_TIER_LABELS.map((l, j) => ({ cells: [l, j ? `${fmtDuration(lvl.thresholds[j - 1])} or faster` : `Slower than ${fmtDuration(lvl.thresholds[0])}`], on: j === lvl.tier }));
        return head('Running level', S.RUN_TIER_LABELS[lvl.tier]) + line(facts) + tableHtml(rows, ['Level', '5K time']) +
          line(`5K times for ${v.sex === 'female' ? 'women' : 'men'}${parseFloat(v.age) > 0 ? ` aged ${parseInt(v.age, 10)}` : ''}. Other distances are turned into a 5K with Riegel's formula.`, true);
      }
      if (calc.tab === 'water') {
        if (!weightLb || !v.heightCm) return need('a body weight and height');
        const t = S.waterTarget(weightLb, v.heightCm, v.water);
        const rows = Object.entries(S.WATER_ACTIVITY).map(([k, a]) => ({ cells: [a.label, fmtVolume(S.waterTarget(weightLb, v.heightCm, k).ml)], on: k === v.water }));
        return head('Water a day', fmtVolume(t.ml)) + tableHtml(rows, ['Activity', 'A day']) +
          line(`Body surface area ${t.bsa} m² × 1,500 ml, plus a little for activity.`, true);
      }
      if (calc.tab === 'calories') {
        if (!weightLb || !v.heightCm || !(parseFloat(v.age) > 0)) return need('a body weight, height and age');
        const t = S.nutritionTargets(weightLb, v.heightCm, parseFloat(v.age), v.sex, v.activity, v.goal);
        const rest = Math.round(S.restingEnergy(weightLb, v.heightCm, parseFloat(v.age), v.sex));
        const a = S.ACTIVITY_LEVELS[v.activity];
        const goal = { lose: 'Lose weight', maintain: 'Keep weight', gain: 'Gain weight' }[v.goal];
        const cal = (n) => `${n.toLocaleString()} cal`;
        const rows = [
          { cells: ['Resting', cal(rest)] },
          { cells: [`With activity × ${a.multiplier}`, cal(t.tdee)] },
          { cells: [goal, cal(t.calories)], on: true },
          { cells: ['Protein', fmtMacroValue('protein', t.protein)] },
        ];
        return head('Calories a day', cal(t.calories), `${fmtMacroValue('protein', t.protein)} protein`) + tableHtml(rows) +
          line(`Resting energy by Mifflin-St Jeor. ${a.label.replace(/ activity$/, '')}: ${a.hint.toLowerCase()}.`, true);
      }
      const total = parseFloat(v.plates), bar = parseFloat(v.bar);
      if (!(total > 0) || !(bar > 0)) return need('a total and a bar');
      const p = window.FitCalc.platesPerSide(total, bar, S.PLATES[wu] || S.PLATES.lb);
      return head('Plates per side', p.perSide.length ? p.perSide.join(' + ') : 'Just the bar', `loads ${p.loaded} ${wu}`) +
        `<div class="plate-bar">${plateBarSvg(p.perSide, wu, bar)}</div>` +
        (p.short ? line(`${p.short} ${wu} short of ${total} ${wu} with these plates.`, true) : '');
    })();
    byId('calcRes').innerHTML = out;
  }

  function reviewSession(ex,host) {
    // Review counts typed-in sets as done, and leaves them as they were if it is closed.
    const ticked = [...host.querySelectorAll('.set-row')].filter((r) => !r.classList.contains('finished') && setRowFilled(r));
    ticked.forEach((r) => r.querySelector('.set-done')?.click());
    const untick = () => ticked.forEach((r) => { if (r.isConnected && r.classList.contains('finished')) r.querySelector('.set-done')?.click(); });
    const rows = [...host.querySelectorAll('.set-row')];
    const count = rows.filter(r => r.classList.contains('finished')).length;
    const planned = rows.length-count;
    const date = readDate('logDate',todayISO());
    if (!date) { untick(); return; }
    const pending = pendingSession(ex.id);
    if (pending && (pending.date !== date || pending.session !== host.querySelector('.lift-session').value)) {
      untick(); warn('Resume the original date and session type or use Finish session first.'); return;
    }
    const fields = readDynamicFields(host,ex);
    if (fields?.error) { untick(); warn(fields.error); return; }
    if (count && (!fields || fields.sets.length !== count)) { untick(); warn('Enter the completed sets before saving.'); return; }
    const setRows = (fields?.sets || [])
      .map((x, i) => `<li><span>${i + 1} · ${sessionSetText(ex, x)}</span><span>${x.warmup ? 'Warm-up' : x.rpe ? 'RPE ' + x.rpe : ''}</span></li>`)
      .join('');
    const sameEntry = pending ? state.entries.find((e) => e.id === pending.entryId)
      : state.entries.filter((e) => e.exerciseId === ex.id && e.date === date && sessionKey(e) === fields?.training && e.sets?.length).pop();
    const nextTime = !planned && count && fields?.training === 'main' && showPlan(ex) ? nextTimeChoices(ex, date, sameEntry, fields.sets) : null;
    openModal(`<div class="modal-title-row"><h2>Review sets</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>
      <p class="review-sub">${escapeHtml(exerciseLabel(ex))} · ${escapeHtml(fmtDateShort(date))} · ${count} of ${plural(rows.length, 'set')} done</p>
      ${setRows ? `<ol class="review-sets">${setRows}</ol>` : ''}
      ${planned ? '<p class="muted-text">Only checked sets count. The rest stay in your draft.</p>' : ''}
      ${nextTime ? nextTime.html : ''}
      ${planned && count ? '<button id="markAll" class="btn btn-secondary btn-block">Mark all done</button>' : ''}
      <div class="review-actions"><button class="btn btn-secondary" data-action="close-modal">Keep lifting</button>
      ${count ? '<button class="btn btn-primary" id="commitSets">Save ' + plural(count, 'set') + '</button>' : planned ? '<button id="markAll" class="btn btn-primary">Mark all done</button>' : ''}</div>`);
    if (nextTime) nextTime.wire(modalSheet());
    afterModalClose = untick;
    const mark = document.getElementById('markAll');
    if (mark) mark.onclick = () => {
      rows.filter((r) => !r.classList.contains('finished')).forEach((r) => r.querySelector('.set-done').click());
      if (readDynamicFields(host,ex)?.error) closeModal();
      reviewSession(ex,host);
    };
    const commit = document.getElementById('commitSets');
    if (!commit) return;
    commit.onclick = () => {
      rememberSets(host);
      const draft = setDrafts.get(ex.id);
      if (!draft || !fields || fields.sets.length !== count) { warn('Check your completed sets.'); return; }
      const old = state.entries;
      const prior = state.pendingLifts;
      const same = pending ? old.find(e => e.id === pending.entryId) :
        old.filter(e => e.exerciseId === ex.id && e.date === date && sessionKey(e) === fields.training && e.sets?.length).pop();
      const note = draft.note.trim();
      if (pending && (!same || same.id !== pendingSession(ex.id)?.entryId)) {
        warn('The saved session changed. Review your sets again.'); return;
      }
      const entry = same ? {...same,sets:[...same.sets]} : {id:genId('en'),exerciseId:ex.id,date,training:fields.training,sets:[],note:null};
      if (manualKey(fields.training)) delete entry.training;
      if (fields.training === 'light' || fields.training === 'practice') entry.light = true;
      if (note && note !== entry.note) entry.note = [entry.note,note].filter(Boolean).join(' · ');
      if (entry.note?.length > 2000) { warn('Shorten the combined session notes to 2,000 characters.'); return; }
      if (fields.sets.some(s => s.primary)) entry.sets = entry.sets.map(s => ({...s,primary:undefined}));
      entry.sets.push(...fields.sets);
      if (nextTime) {
        const pick = nextTime.picked();
        if (pick) entry.next = pick;
        else delete entry.next;
      }
      const remaining = draft.rows.filter(r => !r.done);
      if (remaining.length && remaining.every(r => r.warmup)) remaining.push({reps:'',rpe:''});
      state.pendingLifts = (Array.isArray(prior) ? prior : []).filter((p) => p?.exerciseId !== ex.id);
      if (remaining.length) state.pendingLifts.push({exerciseId:ex.id,entryId:entry.id,date,session:fields.training,rows:remaining,raised:draft.raised});
      state.entries = same ? old.map((e) => (e === same ? entry : e)) : [...old, entry];
      if (!save()) {
        state.entries = old;
        state.pendingLifts = prior;
        return;
      }
      commit.disabled = true;
      afterModalClose = null;
      closeModal();
      resetSession(ex,host);
      if (remaining.length) { toast('Sets saved. Resume here or finish the session.'); return; }
      // A finished session goes back to the list, with what was saved and what comes next.
      const next = showPlan(ex) ? liftTip(ex, todayISO(), 'main') : null;
      closeLift();
      toast(`Saved ${exerciseLabel(ex)}: ${plural(fields.sets.filter((x) => !x.warmup).length || fields.sets.length, 'set')}.${next && next.headline ? ` Next time: ${next.headline}.` : ''}`);
    };
  }

  function renderLiftTip(container, exercise) {
    const box = container.querySelector('.lift-target');
    if (!box) return;
    const date = document.getElementById('logDate').value || todayISO();
    const session = container.querySelector('.lift-session').value;
    const tip = liftTip(exercise, date, session);
    const { headline, detail, plan } = tip;
    const pending = pendingSession(exercise.id);
    const simple = container.dataset.simple === '1';
    const live = !simple && coached('showSuggestions') && date === todayISO() && state.settings.showRpe && tip.options.live && tip.options.method === 'adaptive' && session === 'main' && plan.reps.length;
    const logged = entriesFor(exercise.id).some((e) => e.id !== pending?.entryId && e.date === date && e.training === session && e.sets?.some((s) => !s.warmup));
    box.querySelector('.suggestion-label').textContent = plan.picked ? (logged ? 'Next session · Your pick' : 'Your pick')
      : (logged ? 'Next session' : 'Target') + (simple ? '' : ' · ' + Progression.methods[tip.options.method]);
    const hint = container.querySelector('.work-rpe-hint');
    if (hint) hint.textContent = live && !logged ? 'Rate each set for live suggestions. RPE 8 = two reps left.' : 'Rate the last work set. RPE 8 = two reps left.';
    box.querySelector('.suggestion-headline').textContent = headline;
    box.classList.add('is-coach');
    if (!box.querySelector('.coach-mark')) box.querySelector('.last-time-head').insertAdjacentHTML('afterbegin', coachMarkHtml('md'));
    const reason = box.querySelector('.suggestion-detail');
    reason.textContent = detail;
    // With no history and no starting weight the plan works up from the empty bar. Someone who
    // already lifts can give a weight instead.
    const tips = state.settings.liftTips && state.settings.liftTips[exStandardKey(exercise)];
    const askStart = !!tips && state.settings.coach !== false && plan.weight == null && !logged && session === 'main' && !entriesFor(exercise.id).length;
    let start = box.querySelector('.start-weight');
    if (askStart && !start) {
      box.insertAdjacentHTML('beforeend', `<div class="start-weight"><label class="field-label" for="startWeightInput">Already lift? A weight you can do 8 to 10 times</label>
        <div class="inline-time-fields"><input type="number" step="any" min="0" inputmode="decimal" id="startWeightInput" placeholder="${Units.weightUnitLabel()}" />
        <button type="button" class="btn btn-secondary btn-sm" data-action="use-start">Start there</button></div></div>`);
      start = box.querySelector('.start-weight');
      start.querySelector('[data-action="use-start"]').onclick = () => {
        const v = parseFloat(start.querySelector('input').value);
        if (!(v > 0)) { warn('Enter a weight first.'); return; }
        tips.start = Units.displayToLb(v);
        if (!save()) return;
        renderLiftTip(container, exercise);
      };
    }
    if (start) start.hidden = !askStart;
    reason.hidden = !!plan.weight && state.settings.showRpe && !logged && session === 'main';
    container.querySelector('[data-action="lift-info"]').onclick = () => openLiftReport(exercise, tip);
    const use = box.querySelector('[data-action="use-target"]');
    use.hidden = !coached('showSuggestions') || !plan.reps.length || logged || ['short', 'missed'].includes(session);
    use.dataset.available = String(!use.hidden);
    if (!coached('showSuggestions')) {
      box.querySelector('.suggestion-label').textContent = 'In progress';
      box.querySelector('.suggestion-headline').textContent = 'Review your sets';
      reason.hidden = true;
    }
    container.querySelector('.lift-session').disabled = !!pending;
    document.getElementById('logDate').disabled = !!pending;
    const wrap = container.querySelector('.work-sets');
    const values = () => Array.from(wrap.querySelectorAll('input'), (input) => input.value);
    function fill() {
      wrap.innerHTML = plan.reps.map((reps, i) => setRowHtml('weight', i, { weight: plan.weight, reps }, usesPlates(exercise), true, container.dataset.simple === '1', weightLabel(exercise))).join('');
      wrap.dataset.filled = JSON.stringify(values());
      wireSetRemoveButtons(container);
      wireSetPrimaryButtons(container);
      updateBestNote(container, exercise);
    }
    // A change of session can replace an untouched suggestion, never a typed set.
    const unchanged = !wrap.querySelector('.finished') && wrap.dataset.filled === JSON.stringify(values());
    if (unchanged && !use.hidden) fill();
    if (unchanged && !plan.reps.length && session === 'sick') {
      wrap.innerHTML = setRowHtml('weight', 0, {}, usesPlates(exercise), true, container.dataset.simple === '1', weightLabel(exercise));
      delete wrap.dataset.filled;
      wireSetRemoveButtons(container);
      wireSetPrimaryButtons(container);
      updateBestNote(container, exercise);
    }
    use.onclick = () => {
      const current = values();
      if (current.some(Boolean) && wrap.dataset.filled !== JSON.stringify(current)) {
        warn('Clear your work sets before filling in a target.');
        return;
      }
      fill();
      const focus = live && plan.weight ? '.set-rpe' : plan.weight && state.settings.showRpe && !simple ? '.set-row:last-child .set-rpe' : '.set-weight';
      wrap.querySelector(focus).focus();
      refreshCue();
    };

    // Only untouched target rows or empty rows can be filled by a cue.
    const cue = container.querySelector('.live-cue');
    function refreshCue() {
      updateSessionUI();
      cue.hidden = true;
      cue.replaceChildren();
      if (!live || logged) return;
      const rows = Array.from(wrap.children);
      const done = pending && pending.date === date && pending.session === session
        ? state.entries.find(e => e.id === pending.entryId).sets.filter(s => !s.warmup) : [];
      let index = 0;
      for (const row of rows) {
        const rating = row.querySelector('.set-rpe');
        if (!row.classList.contains('finished')) break;
        if (!rating.value) return;
        if (!rating.validity.valid) return;
        const weight = fieldCanon(row.querySelector('.set-weight'), Units.displayToLb);
        const reps = Number(row.querySelector('.set-reps').value);
        if (!Number.isInteger(reps) || reps < 1 || reps > 6 || !(weight > 0 && weight <= LIMITS.weightLb)) return;
        done.push({ weight, reps, rpe: Number(rating.value) });
        index++;
      }
      if (rows.slice(index).some(r => r.classList.contains('finished')) || done.some(s => !s.rpe)) return;
      const action = Progression.liveAdjustment(plan, done, { ...tip.options, raised: !!wrap.dataset.raised });
      if (!action || action.weight > LIMITS.weightLb) return;
      const key = JSON.stringify([date, done, action.weight]);
      if (wrap.dataset.dismissed === key) return;
      if (action.stop) {
        cue.textContent = action.reason;
        const pending = rows.slice(index);
        if (pending.length && pending.every((row) => !row.dataset.edited && row.dataset.primary !== '1' &&
          Array.from(row.querySelectorAll('input')).every((el) => el.value === el.defaultValue && (!el.classList.contains('set-rpe') || !el.value)))) {
          const finish = document.createElement('button');
          finish.type = 'button';
          finish.className = 'btn btn-secondary btn-sm';
          finish.textContent = 'Remove remaining sets';
          finish.onclick = () => {
            pending.forEach((row) => row.remove());
            delete wrap.dataset.filled;
            updateBestNote(container, exercise);
            refreshCue();
          };
          cue.append(finish);
        }
        cue.hidden = false;
        return;
      }
      const rest = rows.slice(index);
      if (rows.length > plan.reps.length || rest.some((row) => row.dataset.edited || row.dataset.primary === '1' ||
        Array.from(row.querySelectorAll('input')).some((el) => el.value && (el.value !== el.defaultValue || el.classList.contains('set-rpe'))))) return;
      const label = round(Units.lbToDisplay(action.weight), 2) + ' ' + Units.weightUnitLabel();
      cue.innerHTML = `<strong>Next ${rest.length > 1 ? 'sets' : 'set'} · ${label}</strong><span>${action.reason}</span>
        <div><button type="button" class="btn btn-primary btn-sm" data-action="accept-live">Use ${label}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="keep-live">Keep plan</button></div>`;
      cue.hidden = false;
      cue.querySelector('[data-action="keep-live"]').onclick = () => {
        wrap.dataset.dismissed = key;
        cue.hidden = true;
        rows[index]?.querySelector('.set-rpe').focus();
      };
      cue.querySelector('[data-action="accept-live"]').onclick = () => {
        if (action.weight > done[done.length - 1].weight) wrap.dataset.raised = 'yes';
        if (!rest.length) {
          container.querySelector('[data-action="add-set"]').click();
          rest.push(wrap.lastElementChild);
        }
        for (const row of rest) {
          const input = row.querySelector('.set-weight');
          input.value = input.defaultValue = round(Units.lbToDisplay(action.weight), 2);
          input.dataset.canon = action.weight;
        }
        delete wrap.dataset.filled;
        wrap.dataset.dismissed = key;
        const next = rest[0].querySelector('.set-reps');
        (next.value ? rest[0].querySelector('.set-rpe') : next).focus();
        next.dispatchEvent(new Event('input', { bubbles: true }));
      };
    }
    wrap.refreshCue = refreshCue;
    wrap.oninput = (ev) => {
      const input = ev.target;
      if (input.matches('.set-reps, .set-weight') && input.value !== input.defaultValue)
        input.closest('.set-row').dataset.edited = '1';
      refreshCue();
    };
    wrap.closest('.sets-wrap').onclick = (ev) => {
      if (ev.target.closest('[data-action]')) queueMicrotask(refreshCue);
    };
    refreshCue();
  }

  function wireEditPreview(container, ex, entry) {
    const date = document.getElementById('editEntryDate');
    const preview = container.querySelector('.edit-preview');
    function update() {
      const fields = readDynamicFields(container, ex);
      if (!fields || fields.error || !date.value || date.value > todayISO()) {
        preview.textContent = fields?.error || 'Complete the date and sets to preview your target.';
        return;
      }
      const edited = { ...entry, ...fields, date: date.value, light: fields.training === 'light' };
      if (!entry.training && fields.training === 'free') delete edited.training;
      const entries = entriesFor(ex.id).map((e) => e.id === entry.id ? edited : e);
      const tip = liftTip(ex, todayISO(), 'main', entries);
      preview.innerHTML = `<div class="suggestion-headline num">${escapeHtml(tip.headline)}</div>${liftPreviewHtml(tip)}`;
    }
    const fold = preview.closest('details');
    fold.ontoggle = () => { if (fold.open) update(); };
    const refresh = () => { if (fold.open) update(); };
    container.addEventListener('input', refresh);
    container.addEventListener('change', refresh);
    container.addEventListener('click', (e) => { if (e.target.closest('[data-action]')) refresh(); });
    date.addEventListener('input', refresh);
  }

  function wireSetOptions(wrap) {
    wrap.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action="set-options"], [data-action="move-set"]');
      if (!button) return;
      const row = button.closest('.set-row');
      const toggle = row.querySelector('[data-action="set-options"]');
      const menu = row.querySelector('.set-actions');
      if (button === toggle) {
        menu.hidden = !menu.hidden;
        toggle.setAttribute('aria-expanded', String(!menu.hidden));
        return;
      }
      const work = wrap.querySelector('.work-sets');
      const warm = wrap.querySelector('.warmup-sets');
      const dest = row.parentElement === work ? warm : work;
      const empty = work.children.length === 1 && !Array.from(work.querySelectorAll('input')).some((el) => el.value);
      if (dest === work && empty) work.replaceChildren();
      if (dest === warm) {
        row.dataset.primary = '0';
        const star = row.querySelector('.set-row-star');
        star.classList.remove('is-active');
        star.setAttribute('aria-pressed', 'false');
      }
      dest.append(row);
      if (!work.children.length) wrap.querySelector('[data-action="add-set"]').click();
      menu.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      delete work.dataset.filled;
      (row.closest('#logForm') ? row.querySelector('.set-done') : toggle).focus();
      row.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }


  const WEIGHT_INCREMENTS = { upper: { lb: 5, kg: 2.5 }, lower: { lb: 10, kg: 5 } };

  function weightIncrementLb(bodyRegion, fraction) {
    const unit = Units.weightUnitLabel();
    const table = WEIGHT_INCREMENTS[bodyRegion === 'lower' ? 'lower' : 'upper'];
    return Units.displayToLb(table[unit] * fraction);
  }

  function rpeBand(rpe) {
    if (rpe == null || Number.isNaN(rpe)) return null;
    if (rpe <= 6.5) return 'easy';
    if (rpe <= 7.5) return 'moderate';
    if (rpe < 9) return 'ontarget';
    return 'max';
  }

  const SUGGESTION_METHOD_NOTE = {
    rpe: 'Based on RPE/RIR-based autoregulation.',
    sametrend: 'Based on your last two sessions at this weight.',
    trend: 'Based on your last two sessions.',
  };

  // Returns an array: one suggestion for weight/reps, one per goal metric for
  // cardio (each tagged with `metric`).
  function suggestNextTarget(exercise) {
    // Daily targets are open-ended, so they get no suggestion.
    if (sectionOf(exercise) === 'daily') return [];
    if (plannedLift(exercise)) return [liftTip(exercise)];
    const usable = (s) => state.settings.showRpe || !s.needsRpe;
    const entries = entriesFor(exercise.id).filter((e) => !e.light).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    if (!entries.length) return [{ headline: 'Log a session to get a suggestion.', method: null }];
    const last = entries[0];
    const prev = entries[1] || null;

    if (exercise.kind === 'cardio') {
      const metrics = cardioMetricsOf(exercise);
      if (!metrics.length) return [{ headline: 'Set a distance or pace goal to get a suggestion.', method: null }];
      return metrics.map((metric) => ({ metric, ...suggestCardioMetric(exercise, metric, last, prev) })).filter(usable);
    }
    return [suggestWeightOrReps(exercise, last, prev)].filter(usable);
  }

  function suggestWeightOrReps(exercise, last, prev) {
    const lastTop = topSetOf(exercise, last);
    const prevTop = prev ? topSetOf(exercise, prev) : null;

    if (exercise.kind === 'weight') {
      if (!lastTop || !lastTop.weight) return { headline: 'Log a full set (weight × reps) to get a suggestion.', method: null };
      const band = rpeBand(lastTop.rpe);
      const region = exercise.bodyRegion || 'upper';
      if (band === 'easy') {
        const w = lastTop.weight + weightIncrementLb(region, 1);
        return { headline: `Try ${fmtWeight(w)} next session`, detail: `Last top set (${fmtWeight(lastTop.weight)} × ${lastTop.reps} @ RPE ${lastTop.rpe}) had plenty in reserve.`, method: 'rpe' };
      }
      if (band === 'moderate') {
        const w = lastTop.weight + weightIncrementLb(region, 0.5);
        return { headline: `Try ${fmtWeight(w)} next session`, detail: `RPE ${lastTop.rpe}: a small bump is reasonable.`, method: 'rpe' };
      }
      if (band === 'ontarget') {
        return { headline: `Repeat ${fmtWeight(lastTop.weight)}, aim for +1 rep`, detail: `RPE ${lastTop.rpe} is a solid working effort. Build reps here before adding load.`, method: 'rpe' };
      }
      if (band === 'max') {
        return { headline: `Hold at ${fmtWeight(lastTop.weight)} next session`, detail: `RPE ${lastTop.rpe} was near your limit. Repeat it, or ease off a little, before moving up.`, method: 'rpe' };
      }
      if (prevTop && prevTop.weight === lastTop.weight) {
        if (lastTop.reps >= prevTop.reps && lastTop.reps >= 5) {
          const w = lastTop.weight + weightIncrementLb(region, 1);
          return { headline: `Try ${fmtWeight(w)} next session`, detail: `You matched or beat your reps (${prevTop.reps} → ${lastTop.reps}) at this weight for two sessions in a row.`, method: 'sametrend' };
        }
        const detail = lastTop.reps < prevTop.reps
          ? `Reps dipped (${prevTop.reps} → ${lastTop.reps}). Hold this weight before adding load.`
          : `Fewer than 5 reps (${lastTop.reps}) at this weight. Build to 5 before adding load.`;
        return { headline: `Repeat ${fmtWeight(lastTop.weight)} next session`, detail, method: 'sametrend' };
      }
      return { headline: `Repeat ${fmtWeight(lastTop.weight)}, or log RPE for a sharper suggestion`, detail: 'Logging an RPE (how hard that top set felt, 1–10) makes the suggestion more specific.', method: null, needsRpe: true };
    }

    if (exercise.kind === 'reps') {
      if (!lastTop || lastTop.reps == null) return { headline: 'Log a set to get a suggestion.', method: null };
      const band = rpeBand(lastTop.rpe);
      const r = Math.round(lastTop.reps);
      if (isTimed(exercise)) {
        if (band === 'max') return { headline: `Hold ${fmtHold(r)} next time`, detail: `RPE ${lastTop.rpe} was close to failure. Repeat before adding time.`, method: 'rpe' };
        return { headline: `Try ${fmtHold(r + 5)} next time`, detail: 'Add a few seconds each session while your form holds.', method: band ? 'rpe' : null };
      }
      if (band === 'easy') return { headline: `Try ${r + 3} reps next time`, detail: `RPE ${lastTop.rpe} had reps to spare. If your reps are already high, add a little weight instead.`, method: 'rpe' };
      if (band === 'moderate') return { headline: `Try ${r + 1}–${r + 2} reps next time`, detail: `RPE ${lastTop.rpe}: a small push is reasonable.`, method: 'rpe' };
      if (band === 'ontarget') return { headline: `Repeat ${r} reps, focus on form`, detail: `RPE ${lastTop.rpe} is a solid working effort.`, method: 'rpe' };
      if (band === 'max') return { headline: `Hold at ${r} reps next time`, detail: `RPE ${lastTop.rpe} was close to failure. Repeat and recover before pushing further.`, method: 'rpe' };
      if (prevTop && prevTop.reps != null) {
        if (lastTop.reps >= prevTop.reps) return { headline: `Try ${r + 2} reps next time`, detail: `Reps trending up (${Math.round(prevTop.reps)} → ${r}).`, method: 'trend' };
        return { headline: `Repeat ${r} reps`, detail: `Reps dipped (${Math.round(prevTop.reps)} → ${r}). Hold here first.`, method: 'trend' };
      }
      return { headline: `Repeat ${r} reps, or log RPE for a sharper suggestion`, detail: 'Logging an RPE makes the suggestion more specific.', method: null, needsRpe: true };
    }
    return { headline: 'Log a session to get a suggestion.', method: null };
  }

  // Cardio suggestion for one goal metric; called once per configured goal.
  function suggestCardioMetric(exercise, metric, last, prev) {
    const lastTop = topSetOf(exercise, last);
    const prevTop = prev ? topSetOf(exercise, prev) : null;
    const band = rpeBand(lastTop ? lastTop.rpe : null);
    if (metric === 'distance') {
      if (!lastTop || lastTop.distance == null) return { headline: 'Log a run with distance to get a suggestion.', method: null };
      if (band === 'easy') return { headline: `Try ~${fmtDistance(lastTop.distance * 1.1)} next run`, detail: `RPE ${lastTop.rpe} felt comfortable. A common rule of thumb is to add no more than about 10% at a time.`, method: 'rpe' };
      if (band === 'moderate') return { headline: `Try ~${fmtDistance(lastTop.distance * 1.05)} next run`, detail: `RPE ${lastTop.rpe}: a small increase is reasonable.`, method: 'rpe' };
      if (band === 'ontarget' || band === 'max') return { headline: `Repeat ~${fmtDistance(lastTop.distance)} next run`, detail: `RPE ${lastTop.rpe} was a real effort. Repeat it before going further.`, method: 'rpe' };
      if (prevTop && prevTop.distance != null) {
        if (lastTop.distance >= prevTop.distance) return { headline: `Try ~${fmtDistance(lastTop.distance * 1.05)} next run`, detail: `Distance trending up (${fmtDistance(prevTop.distance)} → ${fmtDistance(lastTop.distance)}).`, method: 'trend' };
        return { headline: `Repeat ~${fmtDistance(lastTop.distance)} next run`, detail: 'Distance dipped from last time. Build back up before going further.', method: 'trend' };
      }
      return { headline: `Repeat ~${fmtDistance(lastTop.distance)}, or log an effort rating for a sharper suggestion`, detail: 'Logging RPE (how hard that run felt) makes the suggestion more specific.', method: null, needsRpe: true };
    }
    // pace
    if (!lastTop || lastTop.pace == null) return { headline: 'Log a run with both distance and time to get a pace suggestion.', method: null };
    if (band === 'easy') return { headline: `Try ~${fmtPace(lastTop.pace * 0.98)} next run`, detail: `RPE ${lastTop.rpe} felt comfortable, so a slightly faster pace is reasonable.`, method: 'rpe' };
    if (band === 'moderate') return { headline: `Try ~${fmtPace(lastTop.pace * 0.99)} next run`, detail: `RPE ${lastTop.rpe}: a small improvement is reasonable.`, method: 'rpe' };
    if (band === 'ontarget' || band === 'max') return { headline: `Repeat ~${fmtPace(lastTop.pace)} next run`, detail: `RPE ${lastTop.rpe} was a real effort. Hold this pace before pushing faster.`, method: 'rpe' };
    if (prevTop && prevTop.pace != null) {
      if (lastTop.pace <= prevTop.pace) return { headline: `Try ~${fmtPace(lastTop.pace * 0.99)} next run`, detail: `Pace trending faster (${fmtPace(prevTop.pace)} → ${fmtPace(lastTop.pace)}).`, method: 'trend' };
      return { headline: `Repeat ~${fmtPace(lastTop.pace)} next run`, detail: 'Pace slipped from last time. Build back up before pushing faster.', method: 'trend' };
    }
    return { headline: `Repeat ~${fmtPace(lastTop.pace)}, or log an effort rating for a sharper suggestion`, detail: 'Logging RPE makes the suggestion more specific.', method: null, needsRpe: true };
  }

  function kindBadge(exercise) {
    if (exercise.kind === 'weight') return 'Lift';
    if (exercise.kind === 'reps') return 'Bodyweight';
    if (exercise.kind === 'habit') return 'Habit';
    if (exercise.kind === 'cardio') {
      const metrics = cardioMetricsOf(exercise);
      if (metrics.length === 2) return 'Cardio · distance & pace';
      return metrics[0] === 'pace' ? 'Cardio · pace' : 'Cardio · distance';
    }
    return '';
  }

  /* Body & wellness trackers
     A tracker logs a number against an optional goal (weight, sleep, custom).
     Values are stored in one canonical unit per unitKind (see Unit helpers). */

  function activeTrackers() { return state.trackers.filter((t) => !t.archived); }
  function trackerById(id) { return state.trackers.find((t) => t.id === id); }
  function measurementsFor(trackerId) { return state.measurements.filter((m) => m.trackerId === trackerId); }

  // The latest value: a tracker's "current" is its newest reading, not a lifetime best.
  function latestMeasurement(trackerId) {
    const list = measurementsFor(trackerId).slice().sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
    return list.length ? list[list.length - 1] : null;
  }

  // unitLabel is free text and the result goes into innerHTML, so escape it here.
  function fmtTrackerValue(tracker, v) {
    if (v == null || Number.isNaN(v)) return '—';
    switch (tracker.unitKind) {
      case 'weight': return fmtWeight(v);
      case 'length': return round(Units.cmToDisplay(v),2)+' '+Units.lengthUnitLabel();
      case 'percent': return `${round(v, 1)}%`;
      case 'hours': return `${round(v, 1)} hr`;
      case 'rating': return `${Math.round(v)}/${Number(tracker.ratingMax) || 5}`;
      default: return `${round(v, 1)}${tracker.unitLabel ? ' ' + escapeHtml(tracker.unitLabel) : ''}`;
    }
  }

  function trackerGoalLabel(tracker) {
    return tracker.goal != null ? `Goal ${fmtTrackerValue(tracker, tracker.goal)}` : '';
  }

  // Sleep quality: an optional 1-5 rating, rounded and clamped.
  function clampQuality(raw) {
    const n = parseFloat(raw);
    return Number.isNaN(n) ? null : Math.max(1, Math.min(5, Math.round(n)));
  }
  function fmtQuality(q) { return q == null ? null : `${q}/5`; }

  // Progress is measured from `tracker.baseline` (the value when the goal was
  // set), not from zero: weight 200 -> goal 180 at 195 is 25%, not 92%. A
  // baseline is usable only if it is on the far side of the goal from the
  // direction of travel; otherwise trackerProgressPct() uses current/goal.
  function trackerBaselineUsable(tracker) {
    const b = tracker.baseline, g = tracker.goal;
    if (b == null || g == null || b === g) return false;
    return tracker.direction === 'down' ? b > g : b < g;
  }

  // Where progress is measured from: the reading farthest from the goal on the side it is
  // approached from, the saved start included. A bar measured from the day the goal was set
  // sat empty on that day and stayed empty while the readings moved away. Null when nothing
  // has been logged on that side.
  function trackerStart(tracker) {
    if (tracker.goal == null) return null;
    const down = tracker.direction === 'down';
    const side = measurementsFor(tracker.id).map((m) => m.value).filter((v) => v != null && (down ? v > tracker.goal : v < tracker.goal));
    if (trackerBaselineUsable(tracker)) side.push(tracker.baseline);
    if (!side.length) return null;
    return down ? Math.max(...side) : Math.min(...side);
  }

  function trackerProgressPct(tracker, value) {
    if (value == null || tracker.goal == null) return { pct: 0, achieved: false };
    const goal = tracker.goal;
    const achieved = tracker.direction === 'down' ? value <= goal : value >= goal;
    const baseline = trackerStart(tracker);
    if (baseline == null || baseline === goal) {
      const pct = tracker.direction === 'down'
        ? (value <= 0 ? 0 : (goal / value) * 100)
        : (value / goal) * 100;
      return { pct: Math.max(0, pct), achieved };
    }
    const pct = ((baseline - value) / (baseline - goal)) * 100;
    return { pct: Math.max(0, pct), achieved };
  }


  // Convert a stored value (lb, cm, ...) to and from the number shown in an
  // input. Other unit kinds are stored as shown.
  function trackerDisplayFromCanonical(tracker, v) {
    if (v == null) return '';
    if (tracker.unitKind === 'weight') return round(Units.lbToDisplay(v), 1);
    if (tracker.unitKind === 'length') return round(Units.cmToDisplay(v), 2);
    return v;
  }
  function trackerCanonicalFromDisplay(tracker, v) {
    if (tracker.unitKind === 'weight') return Units.displayToLb(v);
    if (tracker.unitKind === 'length') return Units.displayToCm(v);
    return v;
  }
  // Escaped like fmtTrackerValue(): the label lands in innerHTML.
  function trackerUnitLabel(tracker) {
    switch (tracker.unitKind) {
      case 'weight': return Units.weightUnitLabel();
      case 'length': return Units.lengthUnitLabel();
      case 'percent': return '%';
      case 'hours': return 'hr';
      case 'rating': return `/ ${Number(tracker.ratingMax) || 5}`;
      default: return tracker.unitLabel ? escapeHtml(tracker.unitLabel) : '';
    }
  }

  /* Insights & standards
     Optional calculators (BMI, weight trend, strength and running level), on by
     default and switched in Settings -> Insights. Each says what is missing
     instead of guessing. Tables and sources: js/standards.js. General guidance only. */

  // Thresholds, formulas and sources live in js/standards.js (FitStandards).
  const S = window.FitStandards;
  // Fixed "plates" goals: 2/3/4 plates a side plus a 45 lb bar. Used by the
  // setup wizard and defaultData().
  const PLATE_GOALS = { bench: 225, squat: 315, deadlift: 405 };
  // Wizard tier name -> index in S.strengthThresholds() (Beginner, Novice,
  // Intermediate, Advanced, Elite). Beginner and Novice are left out as too low
  // to be goals.
  const TIER_TO_INDEX = { novice: 1, intermediate: 2, advanced: 3, elite: 4 };
  // Tiers a goal can aim for, and the one each lifting experience starts on.
  const GOAL_TIERS = ['novice', 'intermediate', 'advanced', 'elite'];
  const EXPERIENCE_TIER = { new: 'novice', some: 'intermediate', experienced: 'advanced' };
  const ALL_TIER_KEYS = ['beginner', 'novice', 'intermediate', 'advanced', 'elite'];

  // The Strength Level table an exercise is rated against: the one chosen in its
  // form (stored as `liftType`, which holds a key of S.STRENGTH; the older values
  // bench, squat and deadlift are keys too), else an automatic match: the library's
  // table for its movement and equipment, or a table whose name is the exercise's
  // own name (Pull-ups, Push-ups). Habits, timed holds and cardio have no table, and
  // a table only applies to the right kind (1RM tables to weight, rep tables to reps).
  let standardsByName = null;
  function autoStandardKey(ex) {
    let key = ex.catalogId ? S.standardKeyFor(ex.catalogId, ex.equipment) : null;
    if (!key && !ex.catalogId) {
      if (!standardsByName) {
        standardsByName = {};
        S.STRENGTH_KEYS.forEach((k) => { const n = normName(S.STRENGTH[k].label); if (!standardsByName[n]) standardsByName[n] = k; });
      }
      key = standardsByName[normName(ex.name)] || null;
    }
    return key;
  }
  function standardKeyFits(ex, key) {
    const std = key && S.STRENGTH[key];
    return !!std && !isTimed(ex) && (ex.kind === 'weight') === (std.metric === '1rm') && (ex.kind === 'weight' || ex.kind === 'reps');
  }
  function exStandardKey(ex) {
    if (!ex) return null;
    if (standardKeyFits(ex, ex.liftType)) return ex.liftType;
    const auto = autoStandardKey(ex);
    return standardKeyFits(ex, auto) ? auto : null;
  }

  // Goal in lb for a bodyweight-standard tier, rounded to 5 lb. Shared by the
  // setup wizard and the exercise form. Weight standards only.
  function computeStandardGoal(key, tier, bodyweightLb, sex) {
    const std = S.STRENGTH[key];
    if (!std || std.metric !== '1rm' || TIER_TO_INDEX[tier] === undefined) return null;
    const t = S.strengthThresholds(key, sex, bodyweightLb);
    return t ? Math.round(t[TIER_TO_INDEX[tier]] / 5) * 5 : null;
  }

  // Every tier's goal for this standard, bodyweight and sex. Null until bodyweight
  // and sex are known.
  function standardGoalPreviewRows(key, bodyweightLb, sex) {
    const std = S.STRENGTH[key];
    const t = std && std.metric === '1rm' && S.strengthThresholds(key, sex, bodyweightLb);
    if (!t) return null;
    return ALL_TIER_KEYS.map((tierKey, i) => ({
      tierKey,
      label: tierKey[0].toUpperCase() + tierKey.slice(1),
      goalLb: Math.round(t[i] / 5) * 5,
    }));
  }

  // Recompute each bodyweight-standard goal (goalMode 'standard') from the
  // current bodyweight and sex; 'fixed' goals are untouched. Call wherever
  // bodyweight or sex can change.
  function recomputeStandardGoals() {
    const bw = currentBodyWeightLb();
    const sex = state.profile.sex;
    state.exercises.forEach((ex) => {
      if (ex.kind !== 'weight' || ex.goalMode !== 'standard' || !ex.goalTier) return;
      const key = exStandardKey(ex);
      if (!key) return;
      // A null result (bodyweight or sex missing) is assigned on purpose so the goal
      // does not keep a stale value.
      ex.goal = computeStandardGoal(key, ex.goalTier, bw, sex);
    });
  }

  const BMI_CATEGORIES = S.BMI_CATEGORIES;
  const bmiCategory = S.bmiCategory;
  // CSS class (see .category-dot in styles.css) per BMI category. A map, so
  // label wording can differ from the class name.
  const BMI_CATEGORY_CLASS = { 'Underweight': 'is-underweight', 'Healthy weight': 'is-normal', 'Overweight': 'is-overweight', 'Obese': 'is-obese' };


  // The seeded Weight tracker is the body-weight source for BMI and strength
  // ratio. If it is deleted, those calculators report missing data.
  const BODY_WEIGHT_TRACKER_ID = 'trk_weight';
  function currentBodyWeightLb() {
    const latest = latestMeasurement(BODY_WEIGHT_TRACKER_ID);
    return latest ? latest.value : null;
  }

  // Current weight, change over the insights window, and BMI once height is set.
  function weightInsights() {
    const list = measurementsFor(BODY_WEIGHT_TRACKER_ID).slice().sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
    if (!list.length) return null;
    const latest = list[list.length - 1];
    let trend = null;
    if (list.length >= 2) {
      const cutoff = new Date(latest.date + 'T00:00:00');
      if (chartRange() === 'all') cutoff.setTime(new Date(list[0].date + 'T00:00:00').getTime());
      else cutoff.setDate(cutoff.getDate() - rangeInfo()[2] * 7);
      const cutoffIso = localDateISO(cutoff);
      const baseline = list.filter((m) => m.date <= cutoffIso).slice(-1)[0] || list[0];
      if (baseline.id !== latest.id) {
        const days = Math.round((new Date(latest.date + 'T00:00:00') - new Date(baseline.date + 'T00:00:00')) / 86400000);
        if (days > 0) trend = { delta: latest.value - baseline.value, days };
      }
    }
    let bmi = null;
    if (state.profile.heightCm) {
      const kg = latest.value * LB_PER_KG;
      const m = state.profile.heightCm / 100;
      const value = kg / (m * m);
      bmi = { value: round(value, 1), category: bmiCategory(value) };
    }
    return { current: latest.value, trend, bmi };
  }

  // Sleep is a per-night reading, so it is summarized over recent nights
  // (sleepInsights()) rather than trended like weight.
  const SLEEP_TRACKER_ID = 'trk_sleep';

  // `window`: last 7 calendar nights, labeled once 3+ are logged. `recent`:
  // last 7 logged nights. The maths is in js/calc.js.
  function sleepInsights() {
    return window.FitCalc.sleepInsights(measurementsFor(SLEEP_TRACKER_ID), todayISO(), S);
  }

  // Best estimated 1RM for one exercise (Epley, sets of 10 reps or fewer; see
  // js/calc.js). A bodyweight-standard goal is measured against it.
  function bestEstimatedOneRM(ex) {
    return window.FitCalc.bestEstimatedOneRM(entriesFor(ex.id), S);
  }

  // Strength level for one exercise against its Strength Level table (see
  // exStandardKey and FitCalc.strengthLevel). Needs a body weight entry and a sex in
  // Profile; says which is missing instead of guessing.
  function strengthLevelInfo(ex) {
    const key = exStandardKey(ex);
    if (!key) return null;
    return window.FitCalc.strengthLevel(key, entriesFor(ex.id), { sex: state.profile.sex, bodyweightLb: currentBodyWeightLb() }, S);
  }

  // Running, matched by the library movement or, for an exercise made by hand, by
  // its name.
  function isRunning(ex) {
    return ex.kind === 'cardio' && (ex.catalogId === 'cat_mv_running' || (!ex.catalogId && /^(running|run)$/.test(normName(ex.name))));
  }

  // Running level: each logged run from one mile to a marathon becomes a 5K-equivalent
  // time (Riegel) and is placed on Running Level's age and sex table; the best run
  // sets the level. Age is optional (an adult default is used and flagged).
  function runLevelInfo(ex) {
    if (!isRunning(ex)) return null;
    if (!state.profile.sex) return { needsSex: true };
    const age = state.profile.age;
    let best = null;
    entriesFor(ex.id).forEach((e) => {
      const lvl = S.runLevel(state.profile.sex, age, e.distance, e.duration);
      if (lvl && (!best || lvl.tier > best.level.tier || (lvl.tier === best.level.tier && lvl.equivalentSec < best.level.equivalentSec))) best = { entry: e, level: lvl };
    });
    return { best, ageAssumed: !(age > 0), age: age > 0 ? age : S.DEFAULT_RUN_AGE, hasRuns: entriesFor(ex.id).length > 0 };
  }

  /* Water
     Water has its own data shape (see defaultWater()), not a tracker kind, since
     tap-a-cup logging differs from typing a number. */

  function cupById(id) { return state.water.cups.find((c) => c.id === id); }
  function waterEntriesForDate(date) { return state.waterEntries.filter((e) => e.date === date); }
  function waterTotalForDate(date) { return waterEntriesForDate(date).reduce((sum, e) => sum + e.amountMl, 0); }
  function waterProgressPct(date) {
    const total = waterTotalForDate(date);
    const goal = state.water.goalMl;
    if (!goal) return { pct: 0, achieved: false, total };
    const pct = (total / goal) * 100;
    return { pct: Math.max(0, pct), achieved: pct >= 100, total };
  }

  /* Food / nutrition
     `state.food` is separate from exercises, trackers and water. An entry is one thing eaten or
     drunk with an optional number per MACRO_KEYS field (at least one required, see anyMacro()).
     Calories is always tracked; other fields only while `settings.macroGoals[key].enabled` is on,
     and saved values are kept. */

  const MACRO_KEYS = ['calories', 'protein', 'carbs', 'fat', 'sugar', 'sodium', 'caffeine'];
  const MACRO_LABELS = { calories: 'Calories', protein: 'Protein', carbs: 'Carbs', fat: 'Fat', sugar: 'Sugar', sodium: 'Sodium', caffeine: 'Caffeine' };
  // Display unit per field: none for calories, g for macros and sugar, mg for
  // sodium and caffeine.
  const MACRO_UNITS = { calories: '', protein: 'g', carbs: 'g', fat: 'g', sugar: 'g', sodium: 'mg', caffeine: 'mg' };
  // Realistic example values shown as input placeholders, roughly what a
  // single typical serving/meal looks like for that field.
  const MACRO_PLACEHOLDERS = { calories: '520', protein: '30', carbs: '30', fat: '15', sugar: '10', sodium: '400', caffeine: '95' };

  // FDA Daily Values live in js/standards.js. Total sugar has no Daily Value
  // (the 50 g figure is for ADDED sugar), so it gets no %DV here.
  const MACRO_DV = S.DAILY_VALUES;
  // Sodium and caffeine over 100% get the red "watch this" treatment.
  const MACRO_DV_OVER_FLAGS = new Set(S.DV_OVER_FLAGS);
  // Rounded %DV, or null with no DV for the key or no value.
  function macroDvPct(key, value) {
    const dv = MACRO_DV[key];
    if (dv == null || value == null) return null;
    return Math.round((value / dv) * 100);
  }
  function macroDvOver(key, value) {
    const pct = macroDvPct(key, value);
    return MACRO_DV_OVER_FLAGS.has(key) && pct != null && pct >= 100;
  }

  function macroGoalInfo(key) { return state.settings.macroGoals[key]; }

  // Whether a macro is tracked now (log form, totals, Manage). Calories always is.
  function macroTracked(key) { return key === 'calories' || macroGoalInfo(key).enabled; }

  // Every tracked macro in MACRO_KEYS order: what the log form and totals render.
  function trackedMacroKeys() { return MACRO_KEYS.filter(macroTracked); }

  // Nutrition calculator (Manage > Food): daily calories and protein from Profile, body
  // weight, activity level and goal. Applying it writes into macroGoals, so it sits with Food
  // rather than Settings > Insights.
  const ACTIVITY_LEVELS = S.ACTIVITY_LEVELS;
  // Labels for #nutritionGoalSegmented (index.html), so the Food detail modal can
  // name the goal in a sentence.
  const NUTRITION_GOAL_LABELS = { lose: 'losing weight', maintain: 'maintaining', gain: 'gaining weight' };
  // Mifflin-St Jeor BMR x activity level, then the goal adjustment (maths in
  // js/standards.js). Returns `{ missing }` naming absent facts instead of guessing.
  function computeNutritionTargets(activityLevel, goal) {
    const bw = currentBodyWeightLb();
    const { heightCm, age, sex } = state.profile;
    const missing = [];
    if (!heightCm) missing.push('height');
    if (!age) missing.push('age');
    if (!sex) missing.push('sex');
    if (!bw) missing.push('a logged body weight');
    if (missing.length) return { missing };
    return nutritionTargetsFor(bw, heightCm, age, sex, activityLevel, goal);
  }
  // The same maths from plain numbers, so the setup wizard can preview a
  // target before anything has been saved.
  function nutritionTargetsFor(bw, heightCm, age, sex, activityLevel, goal) {
    return S.nutritionTargets(bw, heightCm, age, sex, activityLevel, goal);
  }

  // One choice for how calories are set: Calculator = nutritionCalc.enabled,
  // Manual = a calories goal with the calculator off, No target = neither.
  function calorieMode() {
    if (state.settings.nutritionCalc.enabled) return 'calc';
    return macroGoalInfo('calories').enabled ? 'manual' : 'none';
  }
  function setCalorieMode(mode) {
    state.settings.nutritionCalc.enabled = mode === 'calc';
    if (mode === 'manual') macroGoalInfo('calories').enabled = true;
    // Calculator keeps whatever target it last applied switched on.
    if (mode === 'calc' && macroGoalInfo('calories').goal != null) macroGoalInfo('calories').enabled = true;
    if (mode === 'none') macroGoalInfo('calories').enabled = false;
  }

  // The "Apply to daily goals" action: writes the computed calories and protein
  // into macroGoals and turns them on. Call it only from that button; an
  // automatic recompute would overwrite goals set another way.
  function applyNutritionCalcTargets(activityLevel, goal) {
    const result = computeNutritionTargets(activityLevel, goal);
    if (result.missing) return false;
    macroGoalInfo('calories').enabled = true;
    macroGoalInfo('calories').goal = result.calories;
    macroGoalInfo('protein').enabled = true;
    macroGoalInfo('protein').goal = result.protein;
    return true;
  }

  function foodEntriesForDate(date) { return state.food.entries.filter((e) => e.date === date); }

  // Per-field totals for a day; null (not 0) where nothing was logged, so the UI
  // shows a dash.
  function foodTotalsForDate(date) {
    const dayEntries = foodEntriesForDate(date);
    const totals = {};
    MACRO_KEYS.forEach((k) => {
      const vals = dayEntries.map((e) => e[k]).filter((v) => v != null);
      totals[k] = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    });
    return totals;
  }

  // Something was eaten today but none of it carried calories: shown as not logged, not 0.
  function caloriesMissing(date) { return foodTotalsForDate(date).calories == null && foodEntriesForDate(date).length > 0; }

  function fmtMacroValue(key, v) {
    if (v == null) return '—';
    return `${Math.round(v).toLocaleString()}${MACRO_UNITS[key] || ''}`;
  }

  // Short summary such as "520 cal, 40g protein" for an entry or day total.
  // Tracked macros only.
  function macroSummaryText(values) {
    const parts = trackedMacroKeys()
      .filter((k) => values[k] != null)
      .map((k) => k === 'calories' ? `${Math.round(values[k])} cal` : `${fmtMacroValue(k, values[k])} ${MACRO_LABELS[k].toLowerCase()}`);
    return parts.length ? parts.join(', ') : 'No macros logged';
  }

  function resolvedTheme() {
    const t = state.settings.theme;
    if (t === 'light' || t === 'dark') return t;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyTheme() {
    const root = document.documentElement;
    if (state.settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', state.settings.theme);
    root.setAttribute('data-resolved-theme', resolvedTheme());
    syncThemeColorMeta();
  }

  // Keep in sync with --page in css/styles.css and the two theme-color meta
  // tags in index.html.
  const PAGE_COLOR_LIGHT = '#f9f9f7';
  const PAGE_COLOR_DARK = '#0d0d0d';

  // theme-color is read by the OS, not CSS. index.html ships two tags gated by
  // prefers-color-scheme so the OS picks one itself (editing one tag in place is not
  // reliably repainted on Android). Under "System" each tag keeps its own color; for an
  // explicit Light or Dark both are forced to the resolved color.
  function syncThemeColorMeta() {
    const lightMeta = document.querySelector('meta[name="theme-color"][media*="light"]');
    const darkMeta = document.querySelector('meta[name="theme-color"][media*="dark"]');
    if (!lightMeta || !darkMeta) return;
    if (state.settings.theme === 'system') {
      lightMeta.setAttribute('content', PAGE_COLOR_LIGHT);
      darkMeta.setAttribute('content', PAGE_COLOR_DARK);
      return;
    }
    const page = getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
    if (page) { lightMeta.setAttribute('content', page); darkMeta.setAttribute('content', page); }
  }

  /* Quick notes
     A card above the bottom bar saying what just happened, with an icon for its kind: done,
     a problem to fix, an undo, or something to know. Most go after a few seconds. One that
     must be acted on (a new version, data from a newer version) stays until its button or
     its close is pressed, and comes back after any note shown over it. */
  let toastTimer = null;
  let stayingNote = null;
  let noteSeq = 0;
  const NOTE_ICONS = { done: 'tick', warn: 'triangle-alert', undo: 'undo', info: 'info', update: 'refresh', award: 'medal' };
  // opts: label and run add a button; kind picks the icon; stay keeps the note up.
  function toast(msg, opts = {}) {
    const { label, run, stay = false } = opts;
    const kind = opts.kind || (label === 'Undo' ? 'undo' : label ? 'info' : 'done');
    const el = document.getElementById('toast');
    const seq = ++noteSeq;
    el.getAnimations().forEach((a) => a.cancel());
    el.className = `toast is-${kind}${stay ? ' is-stay' : ''}`;
    el.innerHTML = `<span class="toast-icon" aria-hidden="true">${STATIC_ICONS[NOTE_ICONS[kind]]}</span><span class="toast-text"></span>`;
    el.querySelector('.toast-text').textContent = msg;
    const done = () => {
      if (stay) stayingNote = null;
      clearTimeout(toastTimer);
      hideNote(seq);
    };
    if (label) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'toast-action'; btn.textContent = label;
      btn.addEventListener('click', () => { done(); run(); });
      el.appendChild(btn);
    }
    if (stay) {
      stayingNote = { msg, opts };
      const close = document.createElement('button');
      close.type = 'button'; close.className = 'toast-close'; close.setAttribute('aria-label', 'Dismiss');
      close.innerHTML = CLOSE_ICON_SVG;
      close.addEventListener('click', done);
      el.appendChild(close);
    }
    el.hidden = false;
    markEntering(el);
    clearTimeout(toastTimer);
    if (!stay) toastTimer = setTimeout(() => hideNote(seq), label ? 7000 : Math.max(2200, msg.length * 55));
  }
  function hideNote(seq) {
    const el = document.getElementById('toast');
    if (seq !== noteSeq || el.hidden) return;
    if (stayingNote) { warn(stayingNote.msg, stayingNote.opts); return; }
    if (!calm()) { el.hidden = true; return; }
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)' }], { duration: MOTION.leave, easing: MOTION.leaving })
      .finished.then(() => { if (seq === noteSeq) el.hidden = true; }, () => {});
  }
  const warn = (msg) => toast(msg, { kind: 'warn' });

  // The timings in the Motion section of styles.css, for what app.js animates itself.
  const MOTION = { move: 180, leave: 180, moving: 'cubic-bezier(.2, 0, 0, 1)', leaving: 'cubic-bezier(.4, 0, 1, 1)' };
  const calm = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Marks an element as just shown, so CSS can ease it and what it holds into place once.
  function markEntering(el) {
    if (!el) return;
    el.classList.remove('is-entering');
    void el.offsetWidth;
    el.classList.add('is-entering');
    clearTimeout(el.enterTimer);
    el.enterTimer = setTimeout(() => el.classList.remove('is-entering'), 600);
  }
  // The Routine item just completed, so its tick can pop once.
  let justDoneId = null;

  const modalRoot = () => document.getElementById('modalRoot');
  const modalSheet = () => document.getElementById('modalSheet');
  let modalLastFocusedEl = null;

  function focusableEls(container) {
    return Array.from(container.querySelectorAll('a[href], summary, button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.getClientRects().length);
  }

  /* Switching areas (Workout, Routine, Body...) inside a page: the outline of the chosen area
     glides to the new one and only the content under the tabs fades in, shifted a little
     from the side it came from. The title, the tabs and the bottom bar stay put, for a tap
     and a swipe alike. */
  let areaFrom = null;
  function noteAreaSwitch(ev) {
    const btn = ev.target.closest && ev.target.closest('.domain-tabs [data-domain-cat]');
    if (!btn || btn.getAttribute('aria-checked') === 'true' || !calm()) return;
    const tabs = [...btn.closest('.domain-tabs').querySelectorAll('[data-domain-cat]')];
    const cur = tabs.find((t) => t.getAttribute('aria-checked') === 'true');
    if (!cur) return;
    areaFrom = { rect: cur.getBoundingClientRect(), dir: tabs.indexOf(btn) > tabs.indexOf(cur) ? 1 : -1, id: btn.dataset.domainCat };
    requestAnimationFrame(glideArea);
  }
  function glideArea() {
    const from = areaFrom;
    areaFrom = null;
    const view = document.querySelector('.view:not([hidden])');
    const tab = from && view && view.querySelector(`.domain-tabs:not([hidden]) [data-domain-cat="${from.id}"]`);
    if (!tab) return;
    const tabs = tab.closest('.domain-tabs');
    tabs.querySelector('.domain-glide')?.remove();
    const box = tabs.getBoundingClientRect();
    const glide = document.createElement('span');
    glide.className = 'domain-glide';
    glide.style.cssText = `left:${tab.offsetLeft}px;top:${tab.offsetTop}px;width:${tab.offsetWidth}px;height:${tab.offsetHeight}px`;
    tabs.prepend(glide);
    tabs.classList.add('is-gliding');
    const done = () => { glide.remove(); if (!tabs.querySelector('.domain-glide')) tabs.classList.remove('is-gliding'); };
    const startX = from.rect.left - box.left - tab.offsetLeft;
    glide.animate([{ transform: `translateX(${startX}px)`, width: `${from.rect.width}px` }, { transform: 'none', width: `${tab.offsetWidth}px` }], { duration: MOTION.move, easing: MOTION.moving })
      .finished.then(done, done);
    // The new content starts most of the way in, so there is never a blank frame, and the
    // folds inside it skip their own opening fade while this runs.
    view.classList.add('area-switching');
    setTimeout(() => view.classList.remove('area-switching'), 200);
    for (let n = tabs; n && n !== view; n = n.parentElement) {
      for (let el = n.nextElementSibling; el; el = el.nextElementSibling) {
        if (!el.hidden) el.animate([{ opacity: 0.4, transform: `translateX(${8 * from.dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'cubic-bezier(0, 0, .2, 1)' });
      }
    }
  }

  /* Back-button / swipe-back step navigation
   * One history entry per level below Dashboard makes Back close the modal, then return to
   * Dashboard, then ask for a second press to exit. Only navPushModal()/navPopModal() and
   * switchTab() touch history. suppressNextPopHandling skips the popstate from our own
   * history.back(); handlingPopState stops its handlers from pushing or popping again. */
  const NAV_MODAL = 'modal';
  const NAV_TAB = 'tab';
  const NAV_SETTINGS = 'settings';
  let suppressNextPopHandling = false;
  let handlingPopState = false;
  let exitWarningArmed = false;
  let exitWarningTimer = null;
  // A tab switch requested while our own back() is still in flight waits for it to land;
  // pushing first would put the new entry above the one being popped.
  let pendingNav = null;
  // The entry under Settings: a tab's, or Dashboard's guard.
  let navBelowSettings = null;

  let suppressTimer = null;
  function popLanded() {
    suppressNextPopHandling = false;
    clearTimeout(suppressTimer);
    const next = pendingNav;
    pendingNav = null;
    if (next) next();
  }
  function navPop(steps = 1) {
    // A back() is already in flight (history.state does not change until it lands), so a
    // second request in the same tick, e.g. confirmDialog closing and then its callback
    // closing again, would step back twice and land on Dashboard. Ignore it.
    if (suppressNextPopHandling) return;
    suppressNextPopHandling = true;
    // Safety net: if the browser never fires popstate (nothing to go back to), don't leave
    // the flag set and swallow the user's next real Back press.
    clearTimeout(suppressTimer);
    suppressTimer = setTimeout(popLanded, 600);
    history.go(-steps);
  }
  function navPushModal() {
    if (handlingPopState) return;
    history.pushState({ nav: NAV_MODAL }, '');
  }
  function navPopModal() {
    if (handlingPopState) return;
    if ((history.state || {}).nav === NAV_MODAL) navPop();
  }
  // Only the bottom tabs and Settings take part. The setup wizard and recovery
  // screen have no Dashboard to fall back to.
  const NAV_TRACKED_TABS = new Set(['dashboard', 'progress', 'log', 'history', 'manage', 'settings']);
  function navOnSwitchTab(tab) {
    if (handlingPopState || !NAV_TRACKED_TABS.has(tab)) return;
    if (suppressNextPopHandling) { pendingNav = () => navOnSwitchTab(tab); return; }
    const cur = (history.state || {}).nav;
    if (tab === 'settings') {
      if (cur !== NAV_SETTINGS) { navBelowSettings = cur; history.pushState({ nav: NAV_SETTINGS }, ''); }
      return;
    }
    // Leaving Settings drops its entry; going Home also drops the tab entry under it.
    const fromSettings = cur === NAV_SETTINGS;
    const below = fromSettings ? navBelowSettings : cur;
    if (tab === 'dashboard') {
      const steps = (fromSettings ? 1 : 0) + (below === NAV_TAB ? 1 : 0);
      if (steps) navPop(steps);
    } else if (below === NAV_TAB) {
      if (fromSettings) navPop();
    } else if (fromSettings) {
      history.replaceState({ nav: NAV_TAB }, '');
    } else {
      history.pushState({ nav: NAV_TAB }, '');
    }
  }

  window.addEventListener('popstate', () => {
    if (suppressNextPopHandling) { popLanded(); return; }
    if (asking) { history.pushState(asking.nav, ''); asking.answer(false); return; }
    handlingPopState = true;
    try {
      if (!modalRoot().hidden) { closeModal(); return; }
      if (!document.getElementById('view-settings').hidden) {
        closeSettings();
        return;
      }
      const activeTab = document.querySelector('.tab[aria-current="page"]');
      if (activeTab && activeTab.dataset.tab !== 'dashboard') { switchTab('dashboard'); return; }
      // At Dashboard with nothing open: warn once and re-arm the guard. A second press
      // within 2 seconds exits.
      if (exitWarningArmed) return;
      exitWarningArmed = true;
      toast('Press back again to exit', { kind: 'info' });
      history.pushState({ nav: 'exit-guard' }, '');
      clearTimeout(exitWarningTimer);
      exitWarningTimer = setTimeout(() => { exitWarningArmed = false; }, 2000);
    } finally {
      handlingPopState = false;
    }
  });

  // Arrow keys move between the options of a role="radiogroup" and select the one reached, as
  // native radio buttons do. Every segmented control and chip row in the app is built this way.
  document.addEventListener('keydown', (ev) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
    const radio = ev.target.closest && ev.target.closest('[role="radio"]');
    const group = radio && radio.closest('[role="radiogroup"]');
    if (!group) return;
    const items = Array.from(group.querySelectorAll('[role="radio"]:not([disabled])')).filter((el) => el.offsetParent !== null);
    const at = items.indexOf(radio);
    if (at < 0 || items.length < 2) return;
    const step = ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 1;
    const next = items[(at + step + items.length) % items.length];
    ev.preventDefault();
    next.focus();
    next.click();
  });

  // Escape closes; Tab and Shift+Tab stay inside the sheet.
  function handleModalKeydown(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); closeModal(); return; }
    if (ev.key !== 'Tab') return;
    const focusables = focusableEls(modalSheet());
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  // `tall` marks full detail screens (exercise, tracker, food). They size to their content
  // like any sheet; keepSheetHeight() stops one shrinking when its content changes.
  // Run once when the open sheet closes, unless another sheet replaces it first.
  let afterModalClose = null;
  function openModal(html, { tall = false, split = false } = {}) {
    sheetRepaint = null;
    afterModalClose = null;
    const notice = document.getElementById('toast');
    if (!notice.querySelector('.toast-action')) notice.hidden = true;
    document.querySelectorAll('.sheet-leaving').forEach((el) => el.remove());
    // Opening a modal over an open one replaces its content, so Back still sees one level.
    const wasOpen = !modalRoot().hidden;
    if (wasOpen) { parkPreferences(); parkLogPage(); }
    const sheet = modalSheet();
    sheet.style.transform = '';
    sheet.style.minHeight = '';
    sheet.classList.remove('is-dragging');
    sheet.classList.toggle('is-detail-sheet', tall);
    // Detail pages (an exercise, a tracker, a chart) are tall by nature: they open full
    // screen, like the lift screen, and a swipe down closes them.
    sheet.dataset.fullOnly = String(tall);
    sheet.classList.toggle('is-split-sheet', split);
    sheet.innerHTML = `<div class="modal-handle"></div>${html}`;
    sheet.querySelectorAll('.f-scroll > .f-chips').forEach(refreshFScroll);
    if (!wasOpen) markEntering(sheet);
    // Icon-only close buttons need a name for screen readers, and a bare <button> would
    // default to type=submit. Done here once instead of on every template.
    sheet.querySelectorAll('.modal-close:not([aria-label])').forEach((b) => b.setAttribute('aria-label', 'Close'));
    sheet.querySelectorAll('button:not([type])').forEach((b) => { b.type = 'button'; });
    // Name the dialog by its <h2> title.
    const heading = sheet.querySelector('h2');
    if (heading) { heading.id = 'modalTitle'; sheet.setAttribute('aria-labelledby', 'modalTitle'); }
    else sheet.removeAttribute('aria-labelledby');
    if (!wasOpen) modalLastFocusedEl = document.activeElement;
    modalRoot().hidden = false;
    fitSheet();
    wireModalSwipeToClose(sheet);
    document.addEventListener('keydown', handleModalKeydown);
    // Focus the first control after the close button, else the button, else the
    // sheet. Focusing an off-screen control scrolls the sheet, hence the reset below.
    const focusables = focusableEls(sheet);
    const target = focusables.find((el) => el.dataset.action !== 'close-modal') || focusables[0];
    if (target) target.focus();
    else { sheet.tabIndex = -1; sheet.focus(); }
    sheet.scrollTop = 0;
    if (!wasOpen) navPushModal();
  }
  // Every sheet opens at its content's height. Content taller than 80% of the screen takes the
  // whole screen instead of scrolling inside a sheet that nearly fills it, and so does a sheet
  // that grows past that while open (sets added, a fold opened). Detail pages open full screen
  // straight away; dragging up makes any sheet full screen (sheetDragMove).
  const sheetGrowth = new ResizeObserver(() => fullWhenTall());
  function fullWhenTall() {
    const sheet = modalSheet();
    if (modalRoot().hidden || sheet.dataset.sized || sheet.classList.contains('is-full') || sheet.classList.contains('is-dragging')) return;
    if (sheet.scrollHeight > sheet.clientHeight + 1) sheet.classList.add('is-full');
  }
  function fitSheet() {
    const sheet = modalSheet();
    delete sheet.dataset.sized;
    sheet.classList.toggle('is-full', sheet.dataset.fullOnly === 'true');
    sheetGrowth.disconnect();
    [...sheet.children].forEach((el) => sheetGrowth.observe(el));
  }
  function watchSheetGrowth() {
    new MutationObserver((changes) => {
      changes.forEach((c) => c.addedNodes.forEach((n) => n.nodeType === 1 && sheetGrowth.observe(n)));
      fullWhenTall();
    }).observe(modalSheet(), { childList: true });
  }
  // `force` closes without asking about unsaved changes.
  function closeModal(force) {
    if (!force && modalSheet().querySelector('#liftPrefs[data-dirty], .body-batch[data-dirty], #labForm[data-dirty]')) {
      modalSheet().style.transform = '';
      if (handlingPopState) history.pushState({ nav: NAV_MODAL }, '');
      confirmDialog("Discard what you changed?", "It hasn't been saved yet.", 'Discard', () => closeModal(true), { danger: true, cancel: 'Keep editing', closeSheet: false });
      return;
    }
    const leave = modalLeaving();
    if (settingsPage) {
      if (!parkPreferences() && !byId('view-settings').hidden) {
        if (handlingPopState) history.pushState({ nav: NAV_MODAL }, '');
        showSettingsPage(settingsPage);
        return;
      }
      settingsPage = '';
    }
    const closedPage = logPage;
    if (logPage) {
      if (!parkLogPage()) {
        if (handlingPopState) history.pushState({ nav: NAV_MODAL }, '');
        const after = afterModalClose;
        afterModalClose = null;
        after?.();
        const page = logPage;
        logPage = null;
        showLogPage(page);
        return;
      }
      logPage = null;
    }
    leave?.();
    modalRoot().hidden = true;
    modalSheet().innerHTML = '';
    const after = afterModalClose;
    afterModalClose = null;
    after?.();
    document.removeEventListener('keydown', handleModalKeydown);
    if (modalLastFocusedEl && document.body.contains(modalLastFocusedEl)) modalLastFocusedEl.focus();
    modalLastFocusedEl = null;
    navPopModal();
    if (closedPage) logPageClosed(closedPage);
  }

  /* Leaving: a sheet slides back down from where it is and its backdrop fades. `gone` is what
     to remove afterwards, when that is not the sheet's own root. */
  function slideAway(root, gone = root) {
    const sheet = root.querySelector('.modal-sheet, .pick-sheet');
    if (!calm() || !sheet) { gone.remove(); return; }
    gone.inert = true;
    root.classList.add('is-leaving');
    const timing = { duration: MOTION.leave, easing: MOTION.leaving, fill: 'forwards' };
    const at = getComputedStyle(sheet).transform;
    root.querySelector('.modal-backdrop, .pick-backdrop')?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    sheet.animate([{ transform: at === 'none' ? 'translateY(0)' : at }, { transform: 'translateY(100%)' }], timing)
      .finished.then(() => gone.remove(), () => gone.remove());
  }
  // The sheet is reused at once, so a copy of it leaves in its place. The copy lives in a
  // shadow tree with the page's styles and classes, so it looks exactly the same while its ids
  // and names stay out of the page's way. It is taken before a page in the sheet goes home.
  let copiedStyles = null;
  function pageStyles() {
    if (!copiedStyles) {
      copiedStyles = new CSSStyleSheet();
      const rules = [...document.styleSheets].flatMap((sh) => { try { return [...sh.cssRules]; } catch (e) { return []; } });
      copiedStyles.replaceSync(rules.map((r) => r.cssText).join('\n'));
    }
    return copiedStyles;
  }
  function modalLeaving() {
    const root = modalRoot();
    if (root.hidden || !calm() || !('adoptedStyleSheets' in Document.prototype)) return null;
    const copy = root.cloneNode(true);
    copy.querySelector('.modal-sheet').classList.remove('is-entering');
    const fields = root.querySelectorAll('select');
    copy.querySelectorAll('select').forEach((el, i) => { el.value = fields[i].value; });
    const top = modalSheet().scrollTop;
    const looks = document.body.className;
    return () => {
      const host = document.createElement('div');
      host.className = 'sheet-leaving';
      host.setAttribute('aria-hidden', 'true');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.adoptedStyleSheets = [pageStyles()];
      const scope = document.createElement('div');
      scope.className = looks;
      scope.append(copy);
      shadow.append(scope);
      document.body.append(host);
      copy.querySelector('.modal-sheet').scrollTop = top;
      slideAway(copy, host);
    };
  }

  // Make `.modal-handle` a swipe-down-to-close gesture (pointer events, so touch
  // and mouse both work).
  // Sheets rest at two heights: their content's height up to 80% of the screen, or the
  // whole screen. Dragging up opens a sheet to full screen; dragging a full sheet down part
  // way returns it to 80%; dragging further, or a short sheet down, closes it.
  function sheetDragMove(sheet, dy, base) {
    if (dy >= 0 || sheet.classList.contains('is-full')) {
      sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
      return;
    }
    sheet.style.maxHeight = 'none';
    sheet.style.height = Math.min(innerHeight, base - dy) + 'px';
  }
  function sheetDragEnd(sheet, dy, flick) {
    const full = sheet.classList.contains('is-full');
    sheet.style.height = sheet.style.maxHeight = '';
    if (dy < -50 && !full) {
      sheet.classList.remove('is-dragging');
      sheet.style.transform = '';
      sheet.classList.add('is-full');
      return;
    }
    const tall = sheet.getBoundingClientRect().height;
    if (full && sheet.dataset.fullOnly !== 'true' && dy > 80 && dy < innerHeight * 0.35 && !flick) {
      sheet.dataset.sized = '1';
      sheet.classList.remove('is-dragging', 'is-full');
      sheet.style.transform = '';
      return;
    }
    settleSheet(sheet, dy > Math.min(140, tall * 0.2) || flick);
  }
  function wireModalSwipeToClose(sheet) {
    const handle = sheet.querySelector('.modal-handle');
    if (!handle) return;
    let startY = 0,
      dragY = 0,
      base = 0,
      dragging = false;
    handle.addEventListener('pointerdown', (e) => {
      dragging = true;
      startY = e.clientY;
      dragY = 0;
      base = sheet.getBoundingClientRect().height;
      sheet.classList.add('is-dragging');
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dragY = e.clientY - startY;
      sheetDragMove(sheet, dragY, base);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      sheetDragEnd(sheet, dragY, false);
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
  }

  /* Gestures (touch)
     Sideways on a page moves to the next or previous area of that page (Workout, Routine,
     Body...) and stops at its ends; the bottom bar changes pages. Down on a sheet, from anywhere while its content is at the
     top, drags it away to close. Right on a sheet with a Back link goes back, and right on
     Settings closes it. A swipe that starts on something that scrolls sideways, on a chart or
     in a field belongs to that element. The outer edges of the screen are left to the
     system's own back gesture. */
  const PAGE_ORDER = ['dashboard', 'progress', 'log', 'history', 'manage'];
  const SWIPE_MIN = 56;
  const SWIPE_EDGE = 24;

  function scrollsSideways(el, root) {
    for (let n = el; n && n !== root; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
    }
    return false;
  }
  // The part of a sheet that scrolls under the finger: an inner list, else the sheet itself.
  function sheetScroller(el, sheet) {
    for (let n = el; n && n !== sheet; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
    }
    return sheet;
  }
  // Something typed into a form and not saved yet: a field that no longer holds what it held
  // when the cursor last went into it. A swipe must never throw that away. Saving wipes the
  // record, and search boxes do not count.
  function hasUnsavedTyping(root) {
    return [...root.querySelectorAll('input:not([type="search"]), textarea')]
      .some((f) => f.offsetParent && fieldsOnFocus.has(f) && f.value !== fieldsOnFocus.get(f));
  }
  const categoryTabs = (view) => [...view.querySelectorAll('.domain-tabs:not([hidden]) [data-domain-cat]')];

  // step is 1 for a swipe to the left (onward) and -1 for a swipe to the right (back).
  function swipePage(step) {
    const view = document.querySelector('.view:not([hidden])');
    const typing = document.activeElement && document.activeElement.matches('input, textarea');
    if (!view || typing) return;
    if (hasUnsavedTyping(view)) { warn('Save or clear what you typed before swiping away'); return; }
    if (view.dataset.view === 'settings') {
      if (step < 0) closeSettings();
      return;
    }
    const at = PAGE_ORDER.indexOf(view.dataset.view);
    if (at < 0) return;
    const tabs = categoryTabs(view);
    const cat = tabs.findIndex((t) => t.getAttribute('aria-checked') === 'true');
    if (cat >= 0 && tabs[cat + step]) {
      tabs[cat + step].click();
      window.scrollTo(0, 0);
    }
  }

  // The touch in progress, from finger down to finger up.
  let gesture = null;
  // Listens without `passive`, on the sheets only: a sheet being dragged away must not also
  // scroll or bounce.
  function onSheetTouchMove(ev) {
    const g = gesture;
    if (!g || !g.sheet) return;
    const dx = ev.touches[0].clientX - g.x;
    const dy = ev.touches[0].clientY - g.y;
    if (!g.decided) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      g.decided = true;
      const up = !g.sheet.classList.contains('is-full') && -dy > Math.abs(dx);
      g.drag = g.atTop && (dy > Math.abs(dx) || up);
      g.base = g.sheet.getBoundingClientRect().height;
      if (g.drag) g.sheet.classList.add('is-dragging');
    }
    if (!g.drag) return;
    if (ev.cancelable) ev.preventDefault();
    g.dy = dy;
    sheetDragMove(g.sheet, dy, g.base);
  }
  // Lets go of a dragged sheet: slide it away and close it, or spring it back open.
  function settleSheet(sheet, close) {
    sheet.classList.remove('is-dragging');
    sheet.style.transform = close ? 'translateY(100%)' : '';
    if (!close) return;
    setTimeout(() => {
      if (sheet.matches('dialog')) { sheet.close(); sheet.style.transform = ''; }
      else if (!modalRoot().hidden) closeModal();
    }, 200);
  }

  // Pulling a small sheet's handle or title down moves it with the finger; far or fast enough, it closes.
  function dragToClose(head, sheet, done) {
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.modal-close')) return;
      const y0 = e.clientY, t0 = e.timeStamp;
      let dy = 0;
      head.setPointerCapture(e.pointerId);
      sheet.style.transition = 'none';
      head.onpointermove = (m) => { dy = Math.max(0, m.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; };
      head.onpointerup = head.onpointercancel = (u) => {
        head.onpointermove = head.onpointerup = head.onpointercancel = null;
        sheet.style.transition = 'transform .18s cubic-bezier(.2, 0, 0, 1)';
        if (dy > 64 || (dy > 24 && dy / Math.max(1, u.timeStamp - t0) > 0.5)) { sheet.style.transform = 'translateY(100%)'; setTimeout(done, 160); }
        else sheet.style.transform = '';
      };
    });
  }

  // Dropdowns open the app's own picker instead of the phone's: a small sheet above
  // everything (other sheets included) listing the options, the current one checked.
  // The <select> stays the source of truth, so forms, labels and keyboards work as before.
  function wireSelectPicker() {
    let root = null,
      lastFocus = null;
    const close = () => {
      if (!root) return;
      slideAway(root);
      root = null;
      lastFocus?.focus?.({ preventScroll: true });
    };
    // The label's own words, without the option names of a <select> inside it.
    const labelText = (el) => {
      if (!el) return '';
      const copy = el.cloneNode(true);
      copy.querySelectorAll('select').forEach((x) => x.remove());
      return copy.textContent.replace(/\s+/g, ' ').trim();
    };
    const label = (sel) =>
      sel.getAttribute('aria-label') ||
      sel.closest('label')?.querySelector('.field-label')?.textContent.trim() ||
      labelText(sel.labels && sel.labels[0]) ||
      'Choose';
    function openPicker(sel) {
      close();
      lastFocus = sel;
      const rows = [];
      for (const node of sel.children) {
        if (node.tagName === 'OPTGROUP') {
          rows.push(`<div class="pick-group">${escapeHtml(node.label)}</div>`);
          for (const o of node.children) rows.push(optionRow(o, sel));
        } else rows.push(optionRow(node, sel));
      }
      root = document.createElement('div');
      root.className = 'pick-root';
      root.innerHTML = `<div class="pick-backdrop"></div><div class="pick-sheet">
        <div class="pick-head"><div class="modal-handle" aria-hidden="true"></div>
          <div class="pick-title-row"><h2 class="pick-title">${escapeHtml(label(sel))}</h2><button type="button" class="modal-close" aria-label="Close">${CLOSE_ICON_SVG}</button></div></div>
        <div class="pick-list" role="listbox" aria-label="${escapeHtml(label(sel))}">${rows.join('')}</div></div>`;
      document.body.append(root);
      root.querySelector('.pick-backdrop').onclick = close;
      root.querySelector('.pick-head .modal-close').onclick = close;
      dragToClose(root.querySelector('.pick-head'), root.querySelector('.pick-sheet'), close);
      root.querySelectorAll('[data-pick-value]').forEach(
        (b) =>
          (b.onclick = () => {
            const changed = sel.value !== b.dataset.pickValue;
            sel.value = b.dataset.pickValue;
            close();
            if (changed) {
              sel.dispatchEvent(new Event('input', { bubbles: true }));
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }),
      );
      (root.querySelector('[aria-selected="true"]') || root.querySelector('[data-pick-value]'))?.focus({ preventScroll: true });
      root.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' });
    }
    function optionRow(o, sel) {
      if (o.hidden) return '';
      const on = o.value === sel.value;
      return `<button type="button" class="pick-option" role="option" aria-selected="${on}" data-pick-value="${escapeHtml(o.value)}"${o.disabled ? ' disabled' : ''}><span>${escapeHtml(o.textContent.trim())}</span>${on ? CHECK_ICON_SVG : ''}</button>`;
    }
    const target = (e) => {
      const sel = e.target.closest && e.target.closest('select');
      return sel && !sel.multiple && !sel.disabled && !sel.hidden && sel.offsetParent ? sel : null;
    };
    // Stop the phone's own list from opening: pointerdown for Chrome and desktop, touchstart for iOS.
    document.addEventListener(
      'pointerdown',
      (e) => {
        const sel = target(e);
        if (!sel) return;
        e.preventDefault();
        openPicker(sel);
      },
      true,
    );
    document.addEventListener('touchstart', (e) => target(e) && e.preventDefault(), { capture: true, passive: false });
    document.addEventListener('mousedown', (e) => target(e) && e.preventDefault(), true);
    document.addEventListener(
      'keydown',
      (e) => {
        if (root && e.key === 'Escape') {
          e.stopPropagation();
          close();
          return;
        }
        const sel = !root && document.activeElement?.matches?.('select') && document.activeElement;
        if (sel && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openPicker(sel);
        }
      },
      true,
    );
  }

  // A menu like "Main lift ⌄" is as wide as the option shown, so its chevron sits right after
  // the words instead of after the longest option.
  function wireRangeMenus() {
    const ruler = document.createElement('canvas').getContext('2d');
    const fit = (sel) => {
      const o = sel.options[sel.selectedIndex];
      if (!o) return;
      const cs = getComputedStyle(sel);
      ruler.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const w = ruler.measureText(o.textContent.trim()).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      sel.style.width = `${Math.ceil(w) + 2}px`;
    };
    let queued = false;
    const fitAll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; document.querySelectorAll('.range-menu select').forEach(fit); });
    };
    new MutationObserver(fitAll).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('change', (e) => { if (e.target.closest?.('.range-menu')) fit(e.target); }, true);
    document.fonts?.ready.then(fitAll);
    fitAll();
  }

  function wireGestures() {
    document.addEventListener('click', noteAreaSwitch, true);
    document.addEventListener('focusin', (ev) => {
      if (ev.target.matches('input, textarea')) fieldsOnFocus.set(ev.target, ev.target.value);
    });
    document.addEventListener('touchstart', (ev) => {
      gesture = null;
      const el = ev.target;
      if (ev.touches.length !== 1 || !el.closest || el.closest('input, textarea, select, .modal-handle, .drag-home, .pick-root')) return;
      // A sheet is the modal sheet or the plate calculator, which opens above everything.
      const modal = el.closest('#modalSheet, dialog[open]');
      if (!modal && !modalRoot().hidden) return;
      const t = ev.touches[0];
      gesture = { x: t.clientX, y: t.clientY, at: ev.timeStamp, el, sheet: modal, atTop: !!modal && sheetScroller(el, modal).scrollTop <= 0, decided: false, drag: false, dy: 0 };
    }, { passive: true });
    modalRoot().addEventListener('touchmove', onSheetTouchMove, { passive: false });
    document.addEventListener('touchend', (ev) => {
      const s = gesture;
      gesture = null;
      if (!s) return;
      const dx = ev.changedTouches[0].clientX - s.x;
      const dy = ev.changedTouches[0].clientY - s.y;
      const ms = Math.max(1, ev.timeStamp - s.at);
      if (s.drag) {
        // A quick flick down closes, like a long drag.
        sheetDragEnd(s.sheet, s.dy, s.dy > 48 && s.dy / ms > 0.5);
        return;
      }
      const sideways = Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5 && ms < 700;
      if (!sideways || s.x < SWIPE_EDGE || s.x > window.innerWidth - SWIPE_EDGE) return;
      if (s.el.closest('.chart-box, .bmi-bar, .goal-read') || scrollsSideways(s.el, s.sheet || document.body)) return;
      if (s.sheet) {
        const back = dx > 0 && s.sheet.querySelector('.modal-back-link');
        if (back) back.click();
        return;
      }
      swipePage(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener('touchcancel', () => {
      if (gesture && gesture.drag) {
        gesture.sheet.style.height = gesture.sheet.style.maxHeight = '';
        settleSheet(gesture.sheet, false);
      }
      gesture = null;
    }, { passive: true });
  }

  // The dialog closes itself before running onConfirm: callbacks must not call closeModal().
  /* Confirmations
     A question before something that can't be taken back opens in its own small sheet above
     everything, so Cancel leaves the screen or sheet underneath as it was. Yes also closes the
     sheet it was asked from, unless that is a Settings page or `closeSheet` is false.
     opts: danger (a red action; Delete always is), cancel (its label), closeSheet. */
  let asking = null;
  function confirmDialog(title, body, confirmLabel, onConfirm, opts = {}) {
    const { danger = /^(Delete|Erase)/.test(confirmLabel), cancel = 'Cancel', closeSheet = true } = opts;
    asking?.answer(false);
    const icon = /^(Delete|Erase)/.test(confirmLabel) ? 'trash' : danger ? 'triangle-alert' : 'info';
    const root = document.createElement('div');
    root.className = 'pick-root ask-root';
    root.innerHTML = `<div class="pick-backdrop"></div>
      <div class="pick-sheet ask-sheet" role="alertdialog" aria-modal="true" aria-labelledby="askTitle" aria-describedby="askBody">
        <div class="ask-head"><div class="modal-handle" aria-hidden="true"></div><span class="ask-icon${danger ? ' is-danger' : ''}" aria-hidden="true">${STATIC_ICONS[icon]}</span></div>
        <h2 id="askTitle">${escapeHtml(title)}</h2>
        <p id="askBody">${escapeHtml(body)}</p>
        <div class="ask-actions">
          <button type="button" class="btn btn-secondary" data-ask="no">${escapeHtml(cancel)}</button>
          <button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" id="confirmDialogBtn">${escapeHtml(confirmLabel)}</button>
        </div>
      </div>`;
    document.body.append(root);
    const back = document.activeElement;
    const buttons = [...root.querySelectorAll('.ask-actions .btn')];
    const keys = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); answer(false); }
      else if (e.key === 'Tab') { e.preventDefault(); buttons[(buttons.indexOf(document.activeElement) + 1) % 2].focus(); }
      else return;
      e.stopImmediatePropagation();
    };
    const answer = (yes) => {
      if (asking?.root !== root) return;
      asking = null;
      document.removeEventListener('keydown', keys, true);
      slideAway(root);
      if (back && document.body.contains(back)) back.focus({ preventScroll: true });
      if (!yes) return;
      if (closeSheet && !modalRoot().hidden && !settingsPage) closeModal(true);
      onConfirm();
    };
    asking = { root, answer, nav: history.state };
    document.addEventListener('keydown', keys, true);
    root.querySelector('.pick-backdrop').onclick = () => answer(false);
    root.querySelector('[data-ask="no"]').onclick = () => answer(false);
    root.querySelector('#confirmDialogBtn').onclick = () => answer(true);
    dragToClose(root.querySelector('.ask-head'), root.querySelector('.ask-sheet'), () => answer(false));
    buttons[danger ? 0 : 1].focus({ preventScroll: true });
  }

  /* Chip picker
     A row of tap targets for a few discrete choices (sleep quality 1-5). The
     container's data-value is the source of truth ('' = none); tapping the
     selected chip clears it. */
  function qualityChipsHtml(id, selected) {
    const opts = [1, 2, 3, 4, 5];
    return `<div class="chip-picker" id="${id}" data-value="${selected != null ? selected : ''}" role="radiogroup" aria-label="Sleep quality">
      ${opts.map((v) => `<button type="button" class="chip-option ${v === selected ? 'is-active' : ''}" data-value="${v}" role="radio" aria-checked="${v === selected}">${v}</button>`).join('')}
    </div>`;
  }
  function wireChipPicker(el) {
    if (!el) return;
    el.querySelectorAll('.chip-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        const turningOff = el.dataset.value === btn.dataset.value;
        el.dataset.value = turningOff ? '' : btn.dataset.value;
        el.querySelectorAll('.chip-option').forEach((b) => {
          const active = !turningOff && b.dataset.value === btn.dataset.value;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-checked', String(active));
        });
      });
    });
  }
  // Make a clickable div operable by keyboard and screen reader (focusable, Enter/Space).
  function wireOpenable(el, onOpen) {
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.addEventListener('click', onOpen);
    el.addEventListener('keydown', (ev) => {
      if (ev.target === el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); onOpen(); }
    });
  }
  function resetChipPicker(el) {
    if (!el) return;
    el.dataset.value = '';
    el.querySelectorAll('.chip-option').forEach((b) => { b.classList.remove('is-active'); b.setAttribute('aria-checked', 'false'); });
  }

  // The same ceilings the backup validator enforces. The forms apply them too, so anything the
  // app lets you save can also be exported and imported back (a 99999999 fl oz typo would
  // otherwise make your own backup unimportable).
  const LIMITS = window.FitBackup.LIMITS;
  const tooBigWater = (ml) => ml > LIMITS.waterMl;
  // Reads a date input; a blank one falls back, an impossible or far-future one is refused
  // (the backup validator would reject it on import). Returns null after showing the reason.
  function readDate(id, fallback) {
    const v = document.getElementById(id).value || fallback;
    if (!window.FitBackup.validDate(v, todayISO())) { warn('Pick a valid date, no more than a day or two ahead.'); return null; }
    return v;
  }
  // A rating tracker's scale. Trackers saved before the scale could be edited start at 1,
  // unless a 0 was logged under an older version.
  function ratingRange(tracker) {
    const max = Number(tracker.ratingMax) || 5;
    if (tracker.ratingMin === 0 || tracker.ratingMin === 1) return { min: tracker.ratingMin, max };
    return { min: state.measurements.some((m) => m.trackerId === tracker.id && m.value === 0) ? 0 : 1, max };
  }
  // A tracker value in storage units (lb, cm, hours) that makes no sense, or null when fine.
  function measurementError(tracker, canon) {
    if (!tracker || Number.isNaN(canon)) return null;
    if (tracker.kind === 'sleep' && (canon < 0 || canon > 24)) return 'Sleep must be between 0 and 24 hours.';
    if (tracker.unitKind === 'weight' && (canon <= 0 || canon > LIMITS.weightLb)) return 'That weight is out of range. Check the number and unit.';
    if (tracker.unitKind === 'length' && (canon <= 0 || canon > 1000)) return 'That length is out of range. Check the number and unit.';
    if (tracker.unitKind === 'rating') {
      const { min, max } = ratingRange(tracker);
      if (canon < min || canon > max || canon !== Math.round(canon)) return `Pick a rating from ${min} to ${max}.`;
    }
    if (tracker.unitKind === 'percent' && (canon < 0 || canon > 100)) return 'A percentage must be between 0 and 100.';
    if (tracker.unitKind === 'hours' && (canon < 0 || canon > 24)) return 'Hours must be between 0 and 24.';
    if (tracker.unitKind === 'count' && canon < 0) return "A count can't be negative.";
    return null;
  }
  const WATER_TOO_BIG = 'That amount is too large to be right. Check the number and unit.';
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Column labels show only above the first set row. Later rows keep them in the
  // markup, hidden by CSS (`.set-row:not(:first-child) .field-label`), so screen
  // readers still announce them.
  /* Pre-filled number fields show a rounded display value (135 lb -> 61.23 kg). Saving an
     untouched field must not turn that rounded number back into a slightly different stored
     value (61.23 kg -> 134.99 lb), so such fields carry the stored canonical value in
     data-canon and fieldCanon() returns it while the field still equals its initial value. */
  const canonAttr = (canon) => (canon == null ? '' : ` data-canon="${canon}"`);
  function fieldCanon(el, toCanon) {
    const v = parseFloat(el.value);
    if (Number.isNaN(v)) return v;
    if (el.dataset.canon !== undefined && el.value === el.defaultValue) return Number(el.dataset.canon);
    return toCanon(v);
  }
  const setRowKind = (ex) => (isTimed(ex) ? 'timed' : ex.kind);
  // With RPE switched off in Settings the field stays in the form, hidden, so editing an
  // entry never drops a rating logged earlier.
  const rpeHidden = (simple) => (state.settings.showRpe && !simple ? '' : ' hidden');
  // The plain lift form lasts until three days with a lift are logged.
  const LIFT_FEELS = [['6', 'Easy'], ['7', 'Good'], ['9', 'Hard']];
  // Easy, Good or Hard instead of RPE numbers. Turned on in setup or Settings it stays until
  // switched off; installs from before v123 keep their old rule of the first three workout days.
  function simpleLiftForm() {
    if (!state.settings.simpleLiftForm || !state.settings.showRpe) return false;
    if (state.settings.simpleLiftFormKeep) return true;
    const days = new Set(state.entries.filter((e) => { const ex = exerciseById(e.exerciseId); return ex && ex.kind === 'weight' && !isDailyEx(ex); }).map((e) => e.date));
    return days.size < 3;
  }
  // The plain form's rating goes into the RPE of the last work set marked done (or the last
  // one filled in), and moves along when a later set is done.
  function applyLiftFeel(container) {
    const value = container.dataset.feel;
    if (!value) return;
    const rows = [...container.querySelectorAll('.work-sets .set-row')];
    rows.forEach((row) => { if (row.dataset.feelSet) { row.querySelector('.set-rpe').value = ''; delete row.dataset.feelSet; } });
    const finished = rows.filter((row) => row.classList.contains('finished'));
    const target = (finished.length ? finished : rows.filter((row) => row.querySelector('.set-weight').value)).pop();
    if (!target) return;
    target.querySelector('.set-rpe').value = value;
    target.dataset.feelSet = '1';
  }
  // Explains RPE under the sets until the first rating is logged anywhere.
  const rpeHintShown = (ex) => state.settings.showRpe && (ex.kind === 'weight' || ex.kind === 'reps') && !isTimed(ex)
    && !state.entries.some((e) => (e.sets || []).some((st) => st.rpe != null));
  // What the weight box holds, so a pair of dumbbells isn't entered as one number or a barbell
  // without its bar.
  function weightLabel(ex) {
    const unit = Units.weightUnitLabel();
    const eq = ex && (ex.equipment || MOVEMENTS[ex.catalogId]?.defaultEquipment);
    if (eq === 'dumbbell') return `Each dumbbell (${unit})`;
    if (eq === 'kettlebell') return `Each bell (${unit})`;
    if (['barbell', 'smith', 'trapbar', 'ezbar'].includes(eq) || (!eq && usesPlates(ex))) return `Total with bar (${unit})`;
    return `Weight (${unit})`;
  }
  function setRowHtml(kind, idx, set, plates, compact = false, simple = false, label = `Weight (${Units.weightUnitLabel()})`) {
    const noRpe = state.settings.showRpe && !simple ? '' : ' no-rpe';
    set = set?.warmup ? { ...set, primary: false } : set || {};
    const timed = kind === 'timed';
    if (kind === 'weight') {
      const w = set.weight != null ? round(Units.lbToDisplay(set.weight), 2) : '';
      const input = `<input type="number" step="any" inputmode="decimal" class="set-weight" value="${w}"${canonAttr(set.weight)}${plates ? ` aria-label="${label}"` : ''} />`;
      // The plates button sits beside the input, outside the <label>, so tapping it never focuses the field.
      const weightField = plates
        ? `<div class="field"><span class="field-label" aria-hidden="true">${label}</span><div class="weight-plates">${input}<button type="button" class="plates-btn" data-action="plates" aria-label="Plate calculator" title="Plate calculator">${PLATES_ICON_SVG}</button></div></div>`
        : `<label class="field"><span class="field-label">${label}</span>${input}</label>`;
      return `
        <div class="set-row set-row-3${set.done ? ' finished' : ''}${plates ? ' has-plates' : ''}${noRpe}" data-set-idx="${idx}" data-primary="${set.primary ? '1' : '0'}">
          ${weightField}
          <label class="field"><span class="field-label">Reps</span>
            <input type="number" step="1" min="1" inputmode="numeric" class="set-reps" value="${set.reps ?? ''}" /></label>
          <label class="field"${rpeHidden(simple)}><span class="field-label">RPE</span>
            <input type="number" step="0.5" min="1" max="10" inputmode="decimal" class="set-rpe" value="${set.rpe ?? ''}" placeholder="opt." /></label>
          ${compact ? `<button type="button" class="set-done" aria-label="Done" aria-pressed="${!!set.done}">${CHECK_ICON_SVG}</button><button type="button" class="set-more" data-action="set-options" aria-expanded="false" aria-label="Set options">${uiIcon('more')}</button>
          <div class="set-actions" hidden>
            <button type="button" class="btn-ghost" data-action="move-set"><span class="to-work">Work set</span><span class="to-warm">Warm-up</span></button>` : ''}
          <button type="button" class="set-row-star ${set.primary ? 'is-active' : ''}" data-action="toggle-primary" aria-pressed="${!!set.primary}" aria-label="Star this set" title="Use as the top set">★${compact ? ' Top set' : ''}</button>
          <button type="button" class="set-row-remove" data-action="remove-set" aria-label="Remove set">${compact ? 'Remove' : CLOSE_ICON_SVG}</button>
          ${compact ? '</div>' : ''}
        </div>`;
    }
    // reps kind (bodyweight), or a timed hold
    const aw = set.addedWeight ? round(Units.lbToDisplay(set.addedWeight), 2) : '';
    return `
      <div class="set-row set-row-3 rep-row${set.done ? ' finished' : ''}${noRpe}" data-set-idx="${idx}">
        <label class="field"><span class="field-label">${timed ? 'Time (sec)' : 'Reps'}</span>
          <input type="number" step="1" min="1" inputmode="numeric" class="set-reps" value="${set.reps ?? ''}" /></label>
        <label class="field"><span class="field-label">Added wt (${Units.weightUnitLabel()})</span>
          <input type="number" step="any" inputmode="decimal" class="set-addedweight" value="${aw}"${canonAttr(set.addedWeight || null)} placeholder="opt." /></label>
        <label class="field"${rpeHidden()}><span class="field-label">RPE</span>
          <input type="number" step="0.5" min="1" max="10" inputmode="decimal" class="set-rpe" value="${set.rpe ?? ''}" placeholder="opt." /></label>
        ${
          compact
            ? `<button type="button" class="set-done" aria-label="Done" aria-pressed="${!!set.done}">${CHECK_ICON_SVG}</button>
          <div class="set-actions" hidden><button type="button" class="set-row-remove" data-action="remove-set">Remove set</button></div>`
            : `<button type="button" class="set-row-remove" data-action="remove-set" aria-label="Remove set">${CLOSE_ICON_SVG}</button>`
        }
      </div>`;
  }

  function cardioFieldsHtml(entry) {
    entry = entry || {};
    const dist = entry.distance != null ? round(Units.miToDisplay(entry.distance), 2) : '';
    const dur = entry.duration || 0;
    const hrs = entry.duration != null && dur >= 3600 ? Math.floor(dur / 3600) : '';
    const mins = entry.duration != null ? Math.floor((dur % 3600) / 60) : '';
    const secs = entry.duration != null ? dur % 60 : '';
    return `
      <div class="set-row" data-cardio="1">
        <label class="field"><span class="field-label">Distance (${Units.distanceUnitLabel()})</span>
          <input type="number" step="any" inputmode="decimal" id="cardioDistance" value="${dist}"${canonAttr(entry.distance)} placeholder="e.g. 3" /></label>
        <div class="field"><span class="field-label">Time</span>
          <div class="inline-time-fields">
            <input type="number" step="1" min="0" inputmode="numeric" id="cardioHr" value="${hrs}" placeholder="h" aria-label="Hours" />
            <input type="number" step="1" min="0" inputmode="numeric" id="cardioMin" value="${mins}" placeholder="min" aria-label="Minutes" />
            <input type="number" step="1" min="0" max="59" inputmode="numeric" id="cardioSec" value="${secs}" placeholder="sec" />
          </div>
        </div>
      </div>
      <label class="field"${rpeHidden()}><span class="field-label">How hard was it? <span class="muted-text">(optional, 1 easy to 10 all-out)</span></span>
        <input type="number" step="0.5" min="1" max="10" inputmode="decimal" id="cardioRpe" value="${entry.rpe ?? ''}" placeholder="1 to 10" /></label>`;
  }

  /* Plate calculator
     Barbell lifts get a plates button beside each set's weight. The sheet draws one side of a
     standard bar (45 lb or 20 kg, following the weight unit), adds plates in pairs, and can work
     back from a typed total. Use fills that set's weight. It is a <dialog>, so it opens above the
     Edit entry sheet as well as the Log form without replacing either. */
  const PLATES_ICON_SVG = '<svg class="icon" viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M1.5 12H3m7.5 0h5m7.5 0h1.5"/><rect x="3" y="7.5" width="3.4" height="9" rx="1"/><rect x="6.4" y="4" width="4" height="16" rx="1.4"/><rect x="15.6" y="4" width="4" height="16" rx="1.4"/><rect x="19.6" y="7.5" width="3.4" height="9" rx="1"/></svg>';
  // [height, width] of each plate in the drawing, so bigger plates read as bigger.
  const PLATE_SIZE = {
    lb: { 1.25: [36, 12], 45: [104, 24], 35: [94, 22], 25: [82, 20], 10: [64, 16], 5: [52, 14], 2.5: [44, 12] },
    kg: { 0.25: [32, 11], 0.5: [36, 12], 25: [104, 26], 20: [100, 24], 15: [94, 22], 10: [82, 20], 5: [64, 16], 2.5: [52, 14], 1.25: [44, 12] },
  };
  const PLATE_MAX_TOTAL = { lb: 1000, kg: 450 };

  // A guess for exercises that never had the switch set: barbell equipment, a catalog movement
  // done on a barbell by default, or an older name like "Bench Press" or "Barbell Row".
  function looksLikeBarbell(ex) {
    if (ex.equipment) return ex.equipment === 'barbell';
    const mv = ex.catalogId && Object.hasOwn(MOVEMENTS, ex.catalogId) && MOVEMENTS[ex.catalogId];
    if (mv) return mv.defaultEquipment === 'barbell';
    const name = (ex.name || '').toLowerCase();
    if (EQUIPMENT_WORDS.some(([id, re]) => id !== 'barbell' && re.test(name))) return false;
    return /\b(barbell|bb|bench press|squats?|deadlifts?|overhead press|military press|power clean)\b/.test(name)
      || ['bench', 'squat', 'deadlift'].includes(ex.liftType);
  }
  function usesPlates(ex) {
    if (!ex || ex.kind !== 'weight') return false;
    return typeof ex.plateCalc === 'boolean' ? ex.plateCalc : looksLikeBarbell(ex);
  }

  // The right-hand end of the bar: shaft, collar, then the sleeve the plates slide onto,
  // heaviest against the collar. The collar moves left only when a long stack needs the room.
  function plateBarSvg(perSide, unit, bar) {
    const W = 300, H = 116, mid = H / 2, endGap = 14;
    const sizes = perSide.map((p) => PLATE_SIZE[unit][p]);
    const need = sizes.reduce((t, sz) => t + sz[1] + 2, 0);
    // Leave a short bit of sleeve past the last plate, as on a loaded bar.
    const collarX = Math.max(40, Math.min(210, W - endGap - 10 - need - 30));
    const room = W - collarX - 10 - endGap;
    const k = Math.min(1, room / Math.max(1, need));
    let x = collarX + 12;
    const platesSvg = perSide.map((p, i) => {
      const [h, w0] = sizes[i];
      const w = w0 * k;
      const g = `<g class="pb-plate" data-plate-idx="${i}" role="button" tabindex="0" aria-label="Take a ${p} ${unit} plate off each side">
        <rect x="${round(x, 1)}" y="${round(mid - h / 2, 1)}" width="${round(w, 1)}" height="${h}" rx="3"></rect>
        ${w >= 11 ? `<text transform="translate(${round(x + w / 2, 1)} ${mid}) rotate(-90)" text-anchor="middle" dominant-baseline="central">${p}</text>` : ''}
      </g>`;
      x += w + 2;
      return g;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="plate-svg" role="group" aria-label="${perSide.length ? `Each side: ${perSide.join(', ')} ${unit}` : 'Just the bar'}">
      <rect class="pb-shaft" x="0" y="${mid - 4}" width="${collarX}" height="8" rx="2"></rect>
      ${collarX >= 70 ? `<text class="pb-bar-label" x="${collarX / 2}" y="${mid - 12}" text-anchor="middle">Bar ${bar} ${unit}</text>` : ''}
      <rect class="pb-collar" x="${collarX}" y="${mid - 15}" width="10" height="30" rx="2"></rect>
      <rect class="pb-sleeve" x="${collarX + 10}" y="${mid - 7}" width="${W - collarX - 14}" height="14" rx="3"></rect>
      ${platesSvg}
    </svg>`;
  }

  let plateDialogEl = null;
  function plateDialog() {
    if (plateDialogEl) return plateDialogEl;
    plateDialogEl = document.createElement('dialog');
    plateDialogEl.className = 'plate-dialog';
    plateDialogEl.setAttribute('aria-labelledby', 'plateTitle');
    // Keys stay inside the calculator, so Escape or Tab never reaches a sheet underneath it.
    plateDialogEl.addEventListener('keydown', (ev) => ev.stopPropagation());
    plateDialogEl.addEventListener('click', (ev) => { if (ev.target === plateDialogEl) plateDialogEl.close(); });
    plateDialogEl.addEventListener('touchmove', onSheetTouchMove, { passive: false });
    document.body.appendChild(plateDialogEl);
    return plateDialogEl;
  }

  function openPlateCalculator(row, exercise) {
    const input = row.querySelector('.set-weight');
    const unit = Units.weightUnitLabel() === 'kg' ? 'kg' : 'lb';
    const bar = S.BAR_WEIGHT[unit];
    const micro = plannedLift(exercise) && state.settings.liftTips[exStandardKey(exercise)].increment === 0.5;
    const plates = micro ? S.PLATES[unit].concat(unit === 'kg' ? [0.5, 0.25] : [1.25]) : S.PLATES[unit];
    const C = window.FitCalc;
    // Start from this set's weight, else the set above it, else the empty bar.
    const above = row.previousElementSibling && row.previousElementSibling.querySelector('.set-weight');
    const start = parseFloat(input.value) || (above && parseFloat(above.value)) || bar;
    let perSide = C.platesPerSide(start, bar, plates).perSide;
    const total = () => round(bar + 2 * perSide.reduce((t, p) => t + p, 0), 2);
    const dlg = plateDialog();
    dlg.innerHTML = `
      <div class="plate-sheet">
        <div class="modal-title-row"><h2 id="plateTitle">Plates</h2><button type="button" class="modal-close" data-plate="close" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
        <div class="plate-total" aria-live="polite"></div>
        <div class="plate-bar"></div>
        <div class="plate-add">
          <span class="field-label">Add to each side</span>
          <div class="plate-chips">${plates.map((p) => `<button type="button" class="plate-chip" data-add-plate="${p}" aria-label="Add a ${p} ${unit} plate to each side">${p}</button>`).join('')}</div>
        </div>
        <label class="field"><span class="field-label">Or type a total (${unit})</span>
          <input type="number" step="any" inputmode="decimal" class="plate-typed" placeholder="${bar}" /></label>
        <p class="plate-note" hidden></p>
        <div class="btn-row plate-actions">
          <button type="button" class="btn btn-secondary" data-plate="clear">Clear</button>
          <button type="button" class="btn btn-primary" data-plate="use"></button>
        </div>
      </div>`;
    const typed = dlg.querySelector('.plate-typed');
    const note = dlg.querySelector('.plate-note');
    const paint = () => {
      const t = total();
      const side = perSide.reduce((a, p) => a + p, 0);
      dlg.querySelector('.plate-total').innerHTML = `<b class="num">${t}</b> <span class="plate-unit">${unit}</span>
        <span class="plate-sub">${perSide.length ? `Bar ${bar} + ${round(side, 2)} each side` : `Just the bar, ${bar} ${unit}`}</span>`;
      dlg.querySelector('.plate-bar').innerHTML = plateBarSvg(perSide, unit, bar);
      dlg.querySelector('[data-plate="use"]').textContent = `Use ${t} ${unit}`;
    };
    const fromTyped = () => {
      const v = parseFloat(typed.value);
      if (Number.isNaN(v)) { note.hidden = true; return; }
      const r = C.platesPerSide(Math.min(v, PLATE_MAX_TOTAL[unit]), bar, plates);
      perSide = r.perSide;
      note.hidden = !(v < bar || r.short > 0);
      note.textContent = v < bar ? `The empty bar is ${bar} ${unit}.` : `Closest you can load is ${r.loaded} ${unit}, ${r.short} ${unit} short.`;
      paint();
    };
    dlg.querySelector('.plate-chips').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-add-plate]');
      if (!b) return;
      const p = Number(b.dataset.addPlate);
      if (total() + 2 * p > PLATE_MAX_TOTAL[unit]) { warn(`That's more than ${PLATE_MAX_TOTAL[unit]} ${unit}.`); return; }
      perSide = [...perSide, p].sort((a, c) => c - a);
      typed.value = total();
      note.hidden = true;
      paint();
    });
    const takeOff = (el) => {
      perSide.splice(Number(el.dataset.plateIdx), 1);
      typed.value = perSide.length ? total() : '';
      note.hidden = true;
      paint();
      const next = dlg.querySelector(`.pb-plate[data-plate-idx="${Math.min(Number(el.dataset.plateIdx), perSide.length - 1)}"]`);
      (next || dlg.querySelector('.plate-chip')).focus();
    };
    const barEl = dlg.querySelector('.plate-bar');
    barEl.addEventListener('click', (ev) => { const g = ev.target.closest('.pb-plate'); if (g) takeOff(g); });
    barEl.addEventListener('keydown', (ev) => {
      const g = ev.target.closest('.pb-plate');
      if (g && (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Delete' || ev.key === 'Backspace')) { ev.preventDefault(); takeOff(g); }
    });
    typed.addEventListener('input', fromTyped);
    dlg.querySelector('[data-plate="clear"]').addEventListener('click', () => { perSide = []; typed.value = ''; note.hidden = true; paint(); });
    dlg.querySelector('[data-plate="close"]').addEventListener('click', () => dlg.close());
    dlg.querySelector('[data-plate="use"]').addEventListener('click', () => {
      input.value = String(total());
      delete input.dataset.canon;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      dlg.close();
      const reps = row.querySelector('.set-reps');
      (reps && !reps.value ? reps : input).focus();
    });
    paint();
    if (start > bar) { typed.value = start; fromTyped(); }
    dlg.showModal();
  }

  function renderDynamicFields(container, exercise, existingEntry) {
    const form = container.closest('#logForm');
    if (form) {
      container.dataset.exercise = exercise?.id || '';
      container.dataset.kind = exercise?.kind || '';
      document.getElementById('logDate').disabled = false;
      container.dataset.liftId = showPlan(exercise) ? exercise.id : '';
      container.dataset.unit = Units.weightUnitLabel();
      container.dataset.rpe = String(state.settings.showRpe);
      form.classList.toggle('is-lift', focusedSets(exercise));
      syncLogExtras(focusedSets(exercise));
    }
    if (form) form.classList.toggle('is-habit', !!exercise && exercise.kind === 'habit');
    if (!exercise) { container.innerHTML = ''; return; }
    if (exercise.kind === 'habit') {
      // Logged in one tap, so there is nothing to fill in (and nothing to edit but date and note).
      container.innerHTML = existingEntry ? '' : `${habitPanelHtml(exercise)}<button type="button" class="btn btn-primary btn-block" data-action="habit-done">Done</button><p class="muted-text habit-hint">One tap saves an entry with the time.</p>`;
      const done = container.querySelector('[data-action="habit-done"]');
      if (done) done.addEventListener('click', () => (isRoutine(exercise) ? finishRoutine : logHabit)(exercise.id));
      return;
    }
    if (exercise.kind === 'cardio') {
      container.innerHTML = `<div class="sets-wrap">${cardioFieldsHtml(existingEntry)}</div>`;
      return;
    }
    const sets = (existingEntry && existingEntry.sets && existingEntry.sets.length) ? existingEntry.sets : [{}];
    const plates = usesPlates(exercise);
    const assisted = showPlan(exercise) || !!existingEntry?.training;
    const manual = !assisted && focusedSets(exercise) && (!existingEntry || exercise.kind === 'weight');
    const coach = assisted || manual;
    const weighted = exercise.kind === 'weight';
    const simple = assisted && weighted && !existingEntry && simpleLiftForm();
    container.dataset.simple = simple ? '1' : '';
    delete container.dataset.feel;
    const warmups = sets.filter((st) => st.warmup);
    const work = sets.filter((st) => !st.warmup);
    const rowHtml = (st, i) => setRowHtml(setRowKind(exercise), i, st, plates, coach, simple, weightLabel(exercise));
    // "Last time": the previous session on this exact exercise, with a one-tap way
    // to start from the same sets.
    const logDate = document.getElementById('logDate').value || todayISO();
    const partialId = pendingSession(exercise.id)?.entryId;
    const lastEntry = existingEntry ? null : entriesFor(exercise.id).filter((en) => en.id !== partialId && en.date <= logDate && en.sets && en.sets.length).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id))[0];
    const setText = (st) => exercise.kind === 'weight' ? `${st.warmup ? 'Warm-up ' : ''}${round(Units.lbToDisplay(st.weight), 2)} × ${st.reps}` : `${isTimed(exercise) ? fmtHold(st.reps) : st.reps}${st.addedWeight ? ` +${round(Units.lbToDisplay(st.addedWeight), 2)}` : ''}`;
    const lastHtml = lastEntry ? `
      <div class="last-time">
        <div class="last-time-head"><span class="last-time-label">Last time · ${escapeHtml(fmtDateShort(lastEntry.date))}</span><button type="button" class="btn btn-secondary btn-sm" data-action="copy-last">Copy sets</button></div>
        <div class="last-time-sets num">${lastEntry.sets.map(setText).join(' · ')}</div>
      </div>` : '';
    container.innerHTML = `
      ${
        manual
          ? `<div class="lift-plan">
        <div class="sets-label manual-head">${manualSelector(existingEntry)}</div>
      </div>`
          : coach
            ? `<div class="lift-plan">
        <div class="sets-label">${existingEntry ? '<span class="field-label">Session type</span>' : ''}${simple ? `<span hidden>${sessionFieldHtml()}</span>` : sessionFieldHtml(existingEntry)}
          ${existingEntry ? '' : `<button type="button" class="link-btn lift-info" data-action="lift-info" aria-label="See session plan and progression">${uiIcon('info')} Plan</button>`}
        </div>
        ${
          existingEntry
            ? ''
            : `<div class="lift-target" aria-live="polite">
          <div class="last-time-head">
            <div><div class="suggestion-label"></div><div class="suggestion-headline num"></div></div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="use-target">Use sets</button>
          </div>
          <div class="suggestion-detail"></div>
        </div>`
        }
      </div>`
            : lastHtml
      }
      <div class="sets-wrap${coach ? ' lift-sets' : ''}" data-kind="${exercise.kind}">
        ${coach ? `<div class="sets-container warmup-sets">${warmups.map(rowHtml).join('')}</div>` : ''}
        <div class="sets-label"><span class="field-label">${coach ? 'Work sets' : 'Sets'}</span>
          ${coach && weighted ? '<button type="button" class="btn-ghost" data-action="add-warmup">+ Warm-up</button>' : ''}
          <button type="button" class="btn-ghost" data-action="add-set">+ Add set</button></div>
        ${coach && !existingEntry ? '<div class="session-actions"><button type="button" class="link-btn" id="editSets">Edit sets</button><button type="button" class="link-btn" id="finishDraft" hidden>Finish session</button></div>' : ''}
        <div class="sets-container work-sets">${(work.length ? work : [{}]).map(rowHtml).join('')}</div>
        ${coach && !existingEntry ? '<div class="live-cue" aria-live="polite" hidden></div>' : ''}
        ${simple ? `<div class="lift-feel"><span class="field-label">How did the last set feel?</span>
          ${'<div class="segmented segmented-fill" role="radiogroup" aria-label="How the last set felt">' + LIFT_FEELS.map(([v, l]) => `<button type="button" role="radio" aria-checked="false" data-feel="${v}">${l}</button>`).join('') + '</div>'}
          <p class="field-hint">Easy: 4 or more reps left. Good: 2 or 3. Hard: 1 or none. This sets your next weight.</p></div>`
          : coach && state.settings.showRpe ? '<p class="field-hint work-rpe-hint">RPE is optional. 8 means about two reps left.</p>' : ''}
        ${!coach && rpeHintShown(exercise) ? '<p class="field-hint muted-text rpe-hint">RPE is how hard the set felt, from 1 to 10: 10 means no reps left. Optional.</p>' : ''}
        ${exercise.kind === 'weight' ? '<div class="best-note" aria-live="polite"></div>' : ''}
      </div>
      ${
        coach && lastEntry
          ? `<details class="compact-fold previous-lift"${state.settings.liftTips.showLast ? ' open' : ''}>
        <summary>Last workout · ${escapeHtml(fmtDateShort(lastEntry.date))}${CHEVRON_RIGHT_SVG}</summary>
        <div class="last-time-sets num">${lastEntry.sets.map((st) => (st.warmup ? 'Warm-up ' : '') + sessionSetText(exercise, st)).join(' · ')}</div>
        <div class="last-time-head"><span class="field-label">${weighted && priorBestWeight(exercise) ? 'Best ' + fmtWeight(priorBestWeight(exercise)) : ''}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-action="copy-last">Copy sets</button></div>
      </details>`
          : ''
      }
      ${coach && existingEntry && showPlan(exercise) ? `<details class="compact-fold"><summary>${uiIcon('info')} Next target after this edit${CHEVRON_RIGHT_SVG}</summary><div class="edit-preview"></div></details>` : ''}`;
    if (coach && weighted) wireSetOptions(container.querySelector('.sets-wrap'));
    if (simple) {
      container.querySelectorAll('[data-feel]').forEach((b) => b.addEventListener('click', () => {
        container.dataset.feel = b.dataset.feel;
        container.querySelectorAll('[data-feel]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        applyLiftFeel(container);
      }));
      container.querySelector('.sets-wrap').addEventListener('click', () => setTimeout(() => applyLiftFeel(container), 0));
    }
    if (container.querySelector('.edit-preview')) wireEditPreview(container, exercise, existingEntry);


    if (assisted && !existingEntry) {
      const session = container.querySelector('.lift-session');
      session.addEventListener('change', () => renderLiftTip(container, exercise));
      renderLiftTip(container, exercise);
    }
    if (plates) container.querySelector('.sets-wrap').addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-action="plates"]');
      if (btn) openPlateCalculator(btn.closest('.set-row'), exercise);
    });
    if (exercise.kind === 'weight') {
      const refresh = () => updateBestNote(container, exercise, existingEntry);
      container.querySelector('.sets-wrap').addEventListener('input', refresh);
      container.querySelector('.sets-wrap').addEventListener('click', (ev) => { if (ev.target.closest('[data-action="remove-set"]')) setTimeout(refresh, 0); });
      refresh();
    }
    const copyBtn = container.querySelector('[data-action="copy-last"]');
    if (copyBtn) copyBtn.addEventListener('click', () => {
      if (Array.from(container.querySelectorAll('.set-row input')).some((input) => input.value)) {
        warn('Clear the current sets before copying a workout.');
        return;
      }
      const copy = (st) => ({ weight: st.weight, reps: st.reps, addedWeight: st.addedWeight });
      const copied = lastEntry.sets.filter((st) => !coach || !st.warmup).map(copy);
      if (coach) container.querySelector('.warmup-sets').innerHTML = lastEntry.sets.filter((st) => st.warmup).map(copy).map(rowHtml).join('');
      container.querySelector('.work-sets').innerHTML = (copied.length ? copied : [{}]).map(rowHtml).join('');
      wireSetRemoveButtons(container); wireSetPrimaryButtons(container);
      if (exercise.kind === 'weight') updateBestNote(container, exercise, existingEntry);
    });
    function addRow(selector) {
      const wrap = container.querySelector(selector);
      wrap.insertAdjacentHTML('beforeend', rowHtml({}, wrap.children.length));
      wireSetRemoveButtons(container);
      wireSetPrimaryButtons(container);
    }
    container.querySelector('[data-action="add-set"]').addEventListener('click', () => addRow('.work-sets'));
    if (coach && weighted) container.querySelector('[data-action="add-warmup"]').addEventListener('click', () => addRow('.warmup-sets'));
    wireSetRemoveButtons(container);
    wireSetPrimaryButtons(container);
  }

  // "Best" is the heaviest weight logged on this exact exercise (each equipment
  // variant has its own). A set that beats it is tagged New best, one that matches
  // it Ties best (once per weight). Nothing is tagged before the first logged set.
  function priorBestWeight(exercise, excludeEntryId) {
    let best = null;
    entriesFor(exercise.id).forEach((en) => {
      if (excludeEntryId && en.id === excludeEntryId) return;
      (en.sets || []).forEach((st) => { if (!st.warmup && st.weight != null && (best == null || st.weight > best)) best = st.weight; });
    });
    return best;
  }
  function updateBestNote(container, exercise, existingEntry) {
    const note = container.querySelector('.best-note'); if (!note) return;
    const priorLb = priorBestWeight(exercise, existingEntry && existingEntry.id);
    const unit = Units.weightUnitLabel();
    const compact = !!container.querySelector('.lift-plan');
    note.hidden = compact && priorLb == null;
    if (priorLb == null) { note.innerHTML = '<span class="muted-text">No best yet. Your heaviest set here becomes it.</span>'; return; }
    let running = round(Units.lbToDisplay(priorLb), 2);
    const tagged = new Set(); const tags = [];
    Array.from(container.querySelectorAll('.work-sets .set-row')).forEach((row, i) => {
      if (compact && !existingEntry && !row.classList.contains('finished')) return;
      const w = round(parseFloat(row.querySelector('.set-weight').value), 2);
      const r = parseFloat(row.querySelector('.set-reps').value);
      if (Number.isNaN(w) || Number.isNaN(r) || w <= 0) return;
      if (w > running) { running = w; tagged.add(w); tags.push(`<span class="tag tag-good">Set ${i + 1} · New best</span>`); }
      else if (w === running && !tagged.has(w)) { tagged.add(w); tags.push(`<span class="tag tag-good">Set ${i + 1} · Ties best</span>`); }
    });
    if (compact) {
      note.hidden = !tags.length;
      note.innerHTML = tags.join(' ');
      return;
    }
    note.innerHTML = `${tags.length ? `<div class="best-tags">${tags.join('')}</div>` : ''}<span class="muted-text">Best = heaviest set on ${escapeHtml(exerciseLabel(exercise))}: ${fmtWeight(priorLb)}. Tying it is tagged too.</span>`;
  }

  function wireSetRemoveButtons(container) {
    container.querySelectorAll('[data-action="remove-set"]').forEach((btn) => {
      btn.onclick = () => {
        const wrap = btn.closest('.sets-container');
        if (wrap.children.length <= 1 && !wrap.classList.contains('warmup-sets')) {
          if (!container.querySelector('.lift-plan')) { warn('Keep at least one set, or pick a different exercise.'); return; }
          container.querySelector('[data-action="add-set"]').click();
        }
        delete wrap.dataset.filled;
        btn.closest('.set-row').remove();
      };
    });
  }

  // The star picks a single top set for records. Progression uses all work sets.
  function wireSetPrimaryButtons(container) {
    container.querySelectorAll('[data-action="toggle-primary"]').forEach((btn) => {
      btn.onclick = () => {
        const row = btn.closest('.set-row');
        if (row.closest('.warmup-sets')) return;
        const turningOn = row.dataset.primary !== '1';
        container.querySelectorAll('.set-row').forEach((r) => {
          r.dataset.primary = '0';
          const b = r.querySelector('[data-action="toggle-primary"]');
          if (b) { b.classList.remove('is-active'); b.setAttribute('aria-pressed', 'false'); }
        });
        if (turningOn) { row.dataset.primary = '1'; btn.classList.add('is-active'); btn.setAttribute('aria-pressed', 'true'); }
        delete row.parentElement.dataset.filled;
      };
    });
  }

  // RPE is a 1-10 scale; shared so the cardio and weight branches below agree.
  const RPE_MIN = 1;
  const RPE_MAX = 10;
  function invalidRpe(rpe) { return !Number.isNaN(rpe) && (rpe < RPE_MIN || rpe > RPE_MAX); }

  function readDynamicFields(container, exercise) {
    if (exercise.kind === 'habit') return {};
    if (exercise.kind === 'cardio') {
      const distV = parseFloat(container.querySelector('#cardioDistance').value);
      const hrV = parseFloat(container.querySelector('#cardioHr')?.value);
      const minOnly = parseFloat(container.querySelector('#cardioMin').value);
      // Hours fold into minutes, so the rest of the checks see one number.
      const minV = Number.isNaN(hrV) ? minOnly : hrV * 60 + (Number.isNaN(minOnly) ? 0 : minOnly);
      const secV = parseFloat(container.querySelector('#cardioSec').value);
      const rpeV = parseFloat(container.querySelector('#cardioRpe').value);
      if (!Number.isNaN(distV) && distV < 0) return { error: "Distance can't be negative." };
      if (!Number.isNaN(distV) && Units.displayToMi(distV) > LIMITS.distanceMi) return { error: 'That distance is too large to be right. Check the number and unit.' };
      if (!Number.isNaN(minV) && minV * 60 > LIMITS.durationSec) return { error: 'That time is too long to be right.' };
      if ((!Number.isNaN(minV) && minV < 0) || (!Number.isNaN(secV) && secV < 0) || hrV < 0) return { error: "Time can't be negative." };
      if (!Number.isNaN(secV) && secV >= 60) return { error: 'Seconds must be less than 60. Carry the rest over into minutes.' };
      if (invalidRpe(rpeV)) return { error: `RPE must be between ${RPE_MIN} and ${RPE_MAX}.` };
      const hasDist = !Number.isNaN(distV) && distV > 0;
      const minPart = Number.isNaN(minV) ? 0 : minV;
      const secPart = Number.isNaN(secV) ? 0 : secV;
      const hasTime = minPart > 0 || secPart > 0;
      if (!hasDist && !hasTime) return null;
      return {
        distance: hasDist ? fieldCanon(container.querySelector('#cardioDistance'), Units.displayToMi) : null,
        duration: hasTime ? Math.round(minPart * 60 + secPart) : null,
        rpe: Number.isNaN(rpeV) ? null : rpeV,
      };
    }
    const rows = Array.from(container.querySelectorAll(container.id === 'logDynamicFields' && container.querySelector('.lift-plan') ? '.set-row.finished' : '.set-row'));
    const sets = [];
    for (const row of rows) {
      if (exercise.kind === 'weight') {
        const w = parseFloat(row.querySelector('.set-weight').value);
        const r = parseFloat(row.querySelector('.set-reps').value);
        const rpe = parseFloat(row.querySelector('.set-rpe').value);
        const hasW = !Number.isNaN(w);
        const hasR = !Number.isNaN(r);
        if (!hasW && !hasR && !row.classList.contains('finished')) continue; // fully blank row: not a set, ignore it
        // A set needs weight and reps together. Filling the missing side with 0 would
        // write a fake set, so a half-filled row is rejected.
        if (!hasW || !hasR) return { error: 'Each set needs both a weight and reps. Fill in the missing one, or clear the row.' };
        // Also reject values that make no sense: zero or negative weight, a fractional
        // or non-positive rep count, or an RPE outside 1-10.
        if (w <= 0) return { error: 'Weight must be greater than zero.' };
        if (Units.displayToLb(w) > LIMITS.weightLb) return { error: 'That weight is too large to be right. Check the number and unit.' };
        if (r <= 0 || !Number.isInteger(r)) return { error: 'Reps must be a whole number greater than zero.' };
        if (r > LIMITS.reps) return { error: 'That rep count is too large to be right.' };
        if (invalidRpe(rpe)) return { error: `RPE must be between ${RPE_MIN} and ${RPE_MAX}.` };
        sets.push({ weight: fieldCanon(row.querySelector('.set-weight'), Units.displayToLb), reps: r, warmup: !!row.closest('.warmup-sets') || undefined, primary: (!row.closest('.warmup-sets') && row.dataset.primary === '1') || undefined, rpe: Number.isNaN(rpe) ? null : rpe });
      } else {
        const r = parseFloat(row.querySelector('.set-reps').value);
        const aw = parseFloat(row.querySelector('.set-addedweight').value);
        const rpe = parseFloat(row.querySelector('.set-rpe').value);
        if (Number.isNaN(r)) {
          if (Number.isNaN(aw) && Number.isNaN(rpe) && !row.classList.contains('finished')) continue;
          return { error: 'Add the reps for this set, or clear the row.' };
        }
        if (r <= 0 || !Number.isInteger(r)) return { error: 'Reps must be a whole number greater than zero.' };
        if (!Number.isNaN(aw) && aw < 0) return { error: "Added weight can't be negative." };
        if (r > (exercise.unit === 'time' ? LIMITS.holdSeconds : LIMITS.reps)) return { error: 'That value is too large to be right.' };
        if (!Number.isNaN(aw) && Units.displayToLb(aw) > LIMITS.weightLb) return { error: 'That added weight is too large to be right.' };
        if (invalidRpe(rpe)) return { error: `RPE must be between ${RPE_MIN} and ${RPE_MAX}.` };
        sets.push({ reps: r, addedWeight: Number.isNaN(aw) ? 0 : fieldCanon(row.querySelector('.set-addedweight'), Units.displayToLb), rpe: Number.isNaN(rpe) ? null : rpe });
      }
    }
    const session = container.querySelector('.lift-session');
    if (session && session.value === 'sick') return { error: 'Rest today. No workout is needed.' };
    if (!sets.length) return null;
    return session ? { sets, training: session.value } : { sets };
  }

  // Every date with something logged in a section you track (see
  // FitStandards.STREAK_RULE): workouts/habits, food, water, body entries.
  const trackedAreas = () => ({
    workout: (e) => domainTracked(isDailyEntry(e) ? 'daily' : 'workout'), measurements: domainTracked('measurements'),
    water: domainTracked('water'), food: domainTracked('food'),
  });
  function activityDays() { return window.FitCalc.activityDays(state, trackedAreas()); }
  function computeStreak() { return window.FitCalc.computeStreak(activityDays(), todayISO()); }

  // The streak card at the top of Home: the current streak over a dot for each of
  // the last 7 days. The card opens a breakdown with a link to History.
  const homeBlocks = {
    checklist:['Routine','dailyTargetsHead','dailyTargetsWrap'],
    training:['Workout','trainingHead','trainingWrap'],
    nutrition:['Food','homeFoodTile'],
    mini:['Water and body','miniGrid'],
    goals:['Goals','goalsHead','goalsWrap']
  };
  function homeOrder() {
    const order = state.settings.homeOrder;
    return [
      ...new Set([
        ...(Array.isArray(order) ? order : []).filter((k) => typeof k === 'string' && Object.hasOwn(homeBlocks, k)),
        ...Object.keys(homeBlocks),
      ]),
    ];
  }
  function applyHomeOrder() {
    const home = document.getElementById('view-dashboard');
    const old = home.querySelectorAll('.glance-grid');
    let grid = null;
    for (const key of homeOrder()) {
      const nodes = homeBlocks[key].slice(1).map(byId);
      if (['nutrition', 'mini', 'goals'].includes(key)) {
        if (!grid) {
          grid = document.createElement('div');
          grid.className = 'glance-grid';
          home.append(grid);
        }
        grid.append(...nodes);
      } else {
        home.append(...nodes);
        if (nodes.some((el) => !el.hidden)) grid = null;
      }
    }
    old.forEach((el) => el.remove());
    home.querySelectorAll('.glance-grid').forEach((el) => (el.hidden = ![...el.children].some((n) => !n.hidden)));
  }
  function pickTarget(ex, long=false) {
    const draft = setDrafts.get(ex.id);
    if (draft?.rows.length && focusedSets(ex)) {
      const pending = pendingSession(ex.id);
      const saved = pending ? state.entries.find((e) => e.id === pending.entryId).sets.filter((s) => !s.warmup).length : 0;
      const done = saved + draft.rows.filter((r) => r.done && !r.warmup).length;
      return 'Resume · '+ (done ? done+' done' : plural(draft.rows.length,'set'));
    }
    if (!showPlan(ex)) return '';
    return (long ? 'Target · ' : '') + liftTip(ex).headline;
  }
  const weekSources = {all:'Lifting and cardio', strength:'Lifting only', cardio:'Cardio only'};
  const workoutSource = () => (Object.hasOwn(weekSources, state.settings.weekSource) ? state.settings.weekSource : 'all');
  function workoutWeeks(goal = state.settings.weekTarget, source = workoutSource()) {
    const types = new Map(state.exercises.map((ex) => [ex.id, isDailyEx(ex) ? null : ex.kind === 'cardio' ? 'cardio' : 'strength']));
    return window.FitCalc.workoutWeeks(state.entries, (e) => types.get(e.exerciseId), todayISO(), goal, source);
  }
  function weeklyPreferences(back) {
    const w = workoutWeeks();
    openModal(`<div class="modal-title-row"><h2>Workout days</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        <label class="field"><span class="field-label">Workout days per week</span>
        <select id="weekTarget">${Array.from({ length: 7 }, (_, i) => `<option value="${i + 1}" ${w.goal === i + 1 ? 'selected' : ''}>${plural(i + 1, 'day')}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">What counts as a workout day</span>
        <select id="weekSource">${Object.entries(weekSources)
          .map(([v, name]) => `<option value="${v}" ${workoutSource() === v ? 'selected' : ''}>${name}</option>`)
          .join('')}</select></label>
        <div class="week-preview" aria-live="polite"></div>
        <p class="field-hint">Each date counts once, Monday through Sunday. The current week stays open until Sunday ends. Changing the rule recalculates past weeks and leaves your logs and daily checks intact.</p>
        <button id="saveWeek" class="btn btn-primary">Save streak rule</button>
      </div>`);
    const days = byId('weekTarget'),
      source = byId('weekSource');
    const preview = () => {
      const w = workoutWeeks(Number(days.value), source.value);
      modalSheet().querySelector('.week-preview').textContent =
        'This week · ' + w.days + ' of ' + w.goal + ' days · ' + plural(w.current, 'week') + ' in a row';
    };
    days.onchange = source.onchange = preview;
    preview();
    byId('saveWeek').onclick = () => {
      const prior = state.settings;
      state.settings = { ...prior, weekTarget: Number(days.value), weekSource: source.value };
      if (!save()) {
        state.settings = prior;
        return;
      }
      renderSummary();
      renderCalendarLegend();
      settingsCaptions();
      if (back) back();
      else closeModal();
    };
    if (back)
      modalSheet().querySelector('.modal-close').onclick = (e) => {
        e.stopPropagation();
        back();
      };
  }
  function streakDetails(selectedDate) {
    const days = Array.from({ length: 7 }, (_, i) => addDays(todayISO(), i - 6));
    const activity = activityDays();
    const counters = calendarStreaks();
    const areas = [
      ['daily', 'Routine', 'daily'],
      ['workout', 'Workout', 'workout'],
      ['measurements', 'Body', 'measurements'],
      ['water', 'Water', 'water'],
    ];
    function entries(area, d) {
      if (!domainTracked(area)) return [];
      if (area === 'water') return waterEntriesForDate(d);
      if (area === 'measurements') return state.measurements.filter((m) => m.date === d);
      if (area === 'food') return state.food.entries.filter((e) => e.date === d);
      return state.entries.filter((e) => e.date === d && isDailyEntry(e) === (area === 'daily'));
    }
    function summary(key, list, d) {
      if (!list.length) {
        if (key === 'workout' && domainTracked(key)) {
          const last = state.entries
            .filter((e) => !isDailyEntry(e) && e.date < d)
            .map((e) => e.date)
            .sort()
            .pop();
          if (last) return 'None · last ' + chartDay(last);
        }
        return 'No entries';
      }
      if (key === 'water') return fmtVolume(waterTotalForDate(d)) + (state.water.goalMl ? ' / ' + fmtVolume(state.water.goalMl) : '');
      if (key === 'measurements') {
        const m = list[list.length - 1],
          t = trackerById(m.trackerId);
        return (
          (t ? escapeHtml(t.name) + ' · ' + fmtTrackerValue(t, m.value) : 'Measurement') + (list.length > 1 ? ' +' + (list.length - 1) : '')
        );
      }
      return (
        list
          .slice(0, 2)
          .map((e) => {
            const ex = exerciseById(e.exerciseId);
            return (
              escapeHtml(ex?.name || 'Entry') +
              (ex?.kind === 'weight'
                ? ' · ' + plural((e.sets || []).filter((s) => !s.warmup).length, 'set')
                : ex && ex.kind !== 'habit'
                  ? ' · ' + escapeHtml(entrySummaryText(ex, e))
                  : '')
            );
          })
          .join(' / ') + (list.length > 2 ? ' +' + (list.length - 2) : '')
      );
    }
    openModal(
      `<div class="modal-title-row"><h2>Your streak</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div><div id="streakDetails"></div>`,
    );
    const root = document.getElementById('streakDetails');
    function select(d) {
      const labels = [];
      const strip = days
        .map(
          (day) =>
            `<button class="streak-pick ${day === d ? 'is-selected' : ''}" aria-label="${fmtDateShort(day)}" aria-pressed="${day === d}" data-day="${day}"><small>${dayLabel(day)[0]}</small><b>${Number(day.slice(-2))}</b><span class="streak-dot ${activity.has(day) ? 'on' : ''}">${activity.has(day) ? CHECK_ICON_SVG : ''}</span></button>`,
        )
        .join('');
      const cards = areas
        .map(([key, label, icon]) => {
          const hits = days.map((day) => entries(key, day).length > 0),
            count = hits.filter(Boolean).length;
          const selected = entries(key, d);
          if (selected.length) labels.push([key, label]);
          const run = counters[key];
          const caption = !domainTracked(key)
            ? 'Tracking off'
            : key === 'water' && !state.water.goalMl
              ? 'No goal'
              : plural(run.current, run.unit) + (key === 'water' ? ' at goal' : '');
          return `<div class="streak-area"><div class="streak-area-head"><span class="setting-icon">${STATIC_ICONS[icon] || itemIconSvg(icon)}</span><b>${label}</b><span>${FLAME_ICON_SVG}${caption}</span></div>
          <div class="streak-days">${hits.map((hit, i) => `<button data-day="${days[i]}" aria-label="${label} · ${fmtDateShort(days[i])} · ${hit ? 'Logged' : 'No entry'}" class="streak-hit ${days[i] === d ? 'is-selected' : ''}"><i class="${hit ? 'is-on' : ''}"></i></button>`).join('')}</div>
          <div class="streak-area-bar"><progress max="7" value="${count}"></progress><small>${count}/7 days</small><span>${summary(key, selected, d)}</span></div>
          ${key === 'workout' && domainTracked('workout') ? `<button class="week-rule" id="weekRule"><span>This week · ${run.days}/${run.goal} days${run.days >= run.goal ? ' ✓' : ''}</span><span>Streak rule ${CHEVRON_RIGHT_SVG}</span></button>` : ''}</div>`;
        })
        .join('');
      if (entries('food', d).length) labels.push(['food', 'Food']);
      root.innerHTML = `<div class="streak-sheet-head">${FLAME_ICON_SVG}${plural(computeStreak(), 'day')} in a row<span>${chartDay(days[0])} – ${chartDay(days[6])}</span></div>
        <div class="streak-days">${strip}</div>${cards}
        <div class="streak-note"><b>${dayLabel(d)} ${Number(d.slice(-2))} · ${labels.map((a) => a[1]).join(', ') || 'No activity'}</b>
        <span>${labels.length ? 'Each logged area counts toward this check.' : 'No tracked entries for this date.'}</span></div>
        <button class="link-btn streak-history-link">View day in History ›</button>`;
      root.querySelectorAll('[data-day]').forEach(
        (btn) =>
          (btn.onclick = () => {
            select(btn.dataset.day);
            root.querySelector('.streak-pick.is-selected').focus({ preventScroll: true });
          }),
      );
      const rule = root.querySelector('#weekRule');
      if (rule) rule.onclick = () => weeklyPreferences(() => streakDetails(d));
      root.querySelector('.streak-history-link').onclick = () => {
        closeModal();
        historyCategory = labels[0]?.[0] || historyCategory;
        calendarAnchor = historySelectedDate = d;
        document.getElementById('historyFilter').value = '__all__';
        switchTab('history');
      };
    }
    select(days.includes(selectedDate) ? selectedDate : todayISO());
  }

  let expandedHistory = null;
  function renderSessionHistory(wrap, list) {
    wrap.innerHTML = list
      .map((e) => {
        const ex = exerciseById(e.exerciseId);
        if (!e.sets?.length || !focusedSets(ex)) return entryRowHtml(e);
        const weighted = ex.kind === 'weight';
        const ordered = [...e.sets.filter((s) => s.warmup), ...e.sets.filter((s) => !s.warmup)];
        let workNumber = 0;
        const table = ordered
          .map(
            (s) =>
              `<tr><th scope="row">${s.warmup ? 'Warm-up' : ++workNumber}${s.primary && !s.warmup ? ' ★' : ''}</th><td>${weighted ? fmtWeight(s.weight) : s.addedWeight ? '+' + fmtWeight(s.addedWeight) : '—'}</td><td>${isTimed(ex) ? fmtHold(s.reps) : Number(s.reps)}</td><td>${s.rpe == null ? '—' : Number(s.rpe)}</td></tr>`,
          )
          .join('');
        return `<div class="history-session"><div class="entry-row"><button class="session-toggle" aria-expanded="${expandedHistory === e.id}" data-expand="${e.id}">${exerciseIconHtml(ex, true)}<span class="entry-row-main"><b>${escapeHtml(exerciseLabel(ex))}${sessionTag(e)}</b><span class="entry-row-sub">${fmtDateShort(e.date)} · ${plural(e.sets.length, 'set')}${e.note ? ' · ' + escapeHtml(e.note) : ''}</span></span>${uiIcon(expandedHistory === e.id ? 'chevron-up' : 'chevron-down')}</button><button class="link-btn" data-edit-log="${e.id}">Edit</button></div>
      <table class="lift-table" ${expandedHistory === e.id ? '' : 'hidden'}><thead><tr><th>Set</th><th>${weighted ? 'Weight' : 'Added'}</th><th>${isTimed(ex) ? 'Time' : 'Reps'}</th><th>RPE</th></tr></thead><tbody>${table}</tbody></table></div>`;
      })
      .join('');
    wireEntryRowClicks(wrap);
    wrap.querySelectorAll('[data-expand]').forEach(
      (b) =>
        (b.onclick = () => {
          expandedHistory = expandedHistory === b.dataset.expand ? null : b.dataset.expand;
          const y = b.getBoundingClientRect().top;
          renderSessionHistory(wrap, list);
          const next = [...wrap.querySelectorAll('[data-expand]')].find((el) => el.dataset.expand === b.dataset.expand);
          next.focus({ preventScroll: true });
          window.scrollBy(0, next.getBoundingClientRect().top - y);
        }),
    );
    wrap.querySelectorAll('[data-edit-log]').forEach((b) => (b.onclick = () => openEntryModal(b.dataset.editLog)));
  }
  function arrangeLists() {
    document.getElementById('historyEmpty').after(document.getElementById('weekFold'));
    const panel = document.getElementById('workoutTrackedFields');
    const title = panel.querySelector('.section-head');
    title.before(panel.querySelector('.search-row'), panel.querySelector('.filter-note'));
    panel.append(panel.querySelector('.manage-tools'));
    const actions = title.querySelector('.head-actions');
    actions.hidden = true;
    const add = document.createElement('button');
    add.className = 'btn btn-secondary btn-sm';
    add.textContent = '+ Add';
    title.append(add);
    add.onclick = () => {
      openModal(
        `<div class="modal-title-row"><h2>Add exercise</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div><button class="btn btn-primary" id="catalogAdd">Find in the exercise list</button><button class="btn btn-secondary" id="customAdd">Create your own</button>`,
      );
      document.getElementById('catalogAdd').onclick = openLibrarySearch;
      document.getElementById('customAdd').onclick = () => openExerciseForm(null);
    };
  }

  function renderSummary() {
    const days = activityDays();
    const today = new Date(todayISO() + 'T00:00:00');
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      week.push({ on: days.has(localDateISO(d)), label: d.toLocaleDateString(undefined, { weekday: 'narrow' }) });
    }
    const streak = computeStreak();
    const card = document.getElementById('streakCard');
    // Nothing logged yet means no streak to show.
    card.hidden = !availableDomainCategories().length || !days.size;
    card.classList.toggle('is-hot', streak > 0);
    card.innerHTML = `
      <span class="streak-top">
        <span class="streak-main">${FLAME_ICON_SVG}<span class="streak-num">${streak}</span><span class="streak-label">day streak</span></span>
        <span class="streak-week-text">${week.filter((d) => d.on).length} of 7 days${CHEVRON_RIGHT_SVG}</span>
      </span>
      <span class="streak-week">
        ${week.map((d) => `<span class="streak-day">${d.label}<span class="streak-dot${d.on ? ' on' : ''}">${d.on ? CHECK_ICON_SVG : ''}</span></span>`).join('')}
      </span>`;
    document.getElementById('todayDate').textContent = today.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  // Current value, goal and meter for one goal; shared by the dashboard card and
  // the exercise detail modal. Cardio with two goals renders it once per metric.
  function progressBlockHtml(ex, metric, opts = {}) {
    const { pct, achieved, best: b } = progressPct(ex, metric);
    const goal = ex.kind === 'cardio' ? cardioGoalFor(ex, metric) : ex.goal;
    const fillPct = Math.min(100, pct);
    // A bodyweight-standard goal is measured on estimated 1RM, not the heaviest set; say so.
    const oneRM = ex.kind === 'weight' && ex.goalMode === 'standard';
    const label = oneRM ? 'Est. 1RM' : metric === 'pace' ? 'Pace' : 'Distance';
    return `
      <div class="ex-card-metric">
        ${opts.labeled || oneRM ? `<div class="ex-card-metric-label">${label}</div>` : ''}
        <div class="ex-card-values">
          <div class="ex-card-current">${opts.current || formatValueForExercise(ex, b, metric)}</div>
          ${goal ? `<div class="ex-card-goal">/ ${goalLabelForExercise(ex, metric).replace('Goal ', '')}</div>` : ''}
        </div>
        ${goal ? `
          ${ex.kind === 'weight' && !metric ? `<div class="meter goal-read"${liftMeterRead(ex)}><div class="meter-fill ${achieved ? 'is-complete' : ''}" style="--fill:${fillPct}%"></div>${GOAL_READ_PARTS}</div>`
            : `<div class="meter"><div class="meter-fill ${achieved ? 'is-complete' : ''}" style="--fill:${fillPct}%"></div></div>`}
          ${achieved ? '<div class="ex-card-foot"><span class="ex-card-pct is-complete">✓ Goal reached</span></div>' : ''}` : ''}
      </div>`;
  }


  // A compact tier bar (used by sleep insights). `abbrevLabels` are the short
  // segment labels; full names and thresholds go in the caption.
  function tierBarHtml(abbrevLabels, currentAbbrev, captionText) {
    return `
      <div class="tier-bar">${abbrevLabels.map((l) => `<div class="tier-seg ${l === currentAbbrev ? 'is-current' : ''}">${l}</div>`).join('')}</div>
      ${captionText ? `<div class="tier-bar-caption muted-text">${captionText}</div>` : ''}`;
  }

  // Strength level card for the exercise detail modal: for each way the table
  // measures the exercise (estimated 1RM, reps at body weight, added weight), a
  // `.standards-preview` table of the tier thresholds at the current body weight,
  // with the current tier marked `.is-selected`.
  function strengthStandardsDetailHtml(ex) {
    const info = strengthLevelInfo(ex);
    if (!info) return '';
    const calcBtn = calcBtnHtml('strength', ` data-calc-lift="${exStandardKey(ex) || ''}"`);
    const head = `<div class="section-head"><div class="setting-row-label"><span class="setting-icon">${STATIC_ICONS.trophy}</span><h2>Strength level</h2></div></div>`;
    if (info.missing === 'bodyweight') return `<div class="card">${head}<p class="muted-text">Log your body weight to see your strength level.</p></div>`;
    if (info.missing === 'sex') return `<div class="card">${head}<p class="muted-text">Set your sex in Settings > Profile &amp; units to see your strength level.</p></div>`;
    const logged = entriesFor(ex.id).length > 0;
    if (info.best < 0) {
      if (!logged) return '';
      const need = info.metric === '1rm' ? `Log a set of ${S.ONE_RM_MAX_REPS} reps or fewer to see your strength level. The estimate is not reliable on longer sets.` : 'Log a set of reps to see your strength level.';
      return `<div class="card">${head}<p class="muted-text">${need}</p></div>`;
    }
    // Assisted pull-up and dip tables run below zero ("−6 lb" is 6 lb of assistance).
    const fmtVal = (mode, v) => {
      if (mode === 'reps') return `${v} rep${v === 1 ? '' : 's'}`;
      if (mode === 'added') return v < 0 ? `\u2212${fmtWeight(-v)}` : `+${fmtWeight(v)}`;
      return fmtWeight(v);
    };
    const blocks = info.results.map((r) => {
      // A line at zero can't be missed, so the row below it is shown as "Any" and the
      // "Untrained" row, which would read "Under 0", is dropped.
      const rows = S.TIER_LABELS.map((label, j) => ({
        label,
        rightText: j === 0 ? `Under ${fmtVal(r.mode, r.thresholds[0])}` : r.thresholds[j - 1] <= 0 && r.mode === 'reps' ? 'Any' : `${fmtVal(r.mode, r.thresholds[j - 1])}${r.mode === 'added' && r.thresholds[j - 1] < 0 ? ' or more' : '+'}`,
        isCurrent: r.value != null && j === r.tier,
      })).filter((row, j) => !(j === 0 && r.thresholds[0] <= 0 && r.mode === 'reps'));
      let line;
      let sub = '';
      if (r.value == null) line = r.mode === 'added' ? 'Added weight: log a set with weight added to see this.' : 'Log a set to see this.';
      else if (r.mode === '1rm') {
        line = `${r.detail.method === 'actual' ? '1RM (logged single)' : 'Estimated 1RM'} ${fmtWeight(r.value)} &middot; <strong>${S.TIER_LABELS[r.tier]}</strong>`;
        sub = r.detail.method === 'actual' ? 'A real lift you logged.' : `Calculated from ${fmtWeight(r.detail.weight)} &times; ${r.detail.reps}.`;
      } else if (r.mode === 'reps') {
        line = `Best set at body weight ${fmtVal('reps', r.value)} &middot; <strong>${S.TIER_LABELS[r.tier]}</strong>`;
      } else {
        line = `Added weight, estimated 1RM ${fmtVal('added', r.value)} &middot; <strong>${S.TIER_LABELS[r.tier]}</strong>`;
        sub = `Calculated from body weight plus ${fmtWeight(r.detail.addedWeight)} &times; ${r.detail.reps}.`;
      }
      const title = info.results.length > 1 ? `<div class="insight-line"><strong>${r.mode === 'reps' ? 'Reps at body weight' : 'With added weight'}</strong></div>` : '';
      // The same ladder as the lift's goal in Charts, for the one-rep max and for reps.
      const ladder = r.value != null && r.mode !== 'added' ? ladderHtml({ cuts: r.thresholds, now: r.value, goal: r.mode === '1rm' ? Number(ex.goal) || null : null, nowLabel: 'Your est. 1RM', name: ex.name, readable: r.mode === '1rm' }) : '';
      return `<div class="standards-block">${title}<div class="insight-line">${line}</div>${sub ? `<div class="insight-line muted-text">${sub}</div>` : ''}${ladder ? `<div class="standards-ladder">${ladder}</div>` : ''}
        <div class="standards-preview">
          ${rows.map((row) => `<div class="standards-preview-row${row.isCurrent ? ' is-selected' : ''}"><span>${row.label}</span><span>${row.rightText}</span></div>`).join('')}
        </div></div>`;
    }).join('');
    const loadNote = { hand: 'Weights are per dumbbell.', bar: 'Weights include the bar.', machine: 'Weights are the stack as shown.' }[info.load] || '';
    const how = info.metric === '1rm' ? `Estimates use the Epley formula on sets of ${S.ONE_RM_MAX_REPS} reps or fewer. ` : '';
    return `
      <div class="card">
        ${head}
        <div class="standards-title"><strong>${escapeHtml(info.label)}</strong>${calcBtn}</div>
        ${blocks}
        <p class="muted-text field-hint">${how}${loadNote} Compared with Strength Level's tables for your sex and body weight: each tier means stronger than about 5%, 20%, 50%, 80% and 95% of lifters. See About the numbers in Settings.</p>
      </div>`;
  }

  // The running counterpart: Running Level's 5K tiers for your sex and age. Each
  // run is converted to its 5K-equivalent time first.
  function runStandardsDetailHtml(ex) {
    const info = runLevelInfo(ex);
    if (!info) return '';
    const head = `<div class="section-head"><div class="setting-row-label"><span class="setting-icon">${STATIC_ICONS.trophy}</span><h2>Running level</h2></div></div>`;
    if (info.needsSex) return `<div class="card">${head}<p class="muted-text">Set your sex in Settings > Profile &amp; units to see your running level.</p></div>`;
    if (!info.hasRuns) return '';
    if (!info.best) return `<div class="card">${head}<p class="muted-text">Log a run of 1 mile to a marathon with a time to see your running level.</p></div>`;
    const { entry, level } = info.best;
    const labels = S.RUN_TIER_LABELS;
    const rows = labels.map((label, j) => ({
      label,
      rightText: j === 0 ? `Slower than ${fmtDuration(level.thresholds[0])}` : `${fmtDuration(level.thresholds[j - 1])} or faster`,
      isCurrent: j === level.tier,
    }));
    return `
      <div class="card">
        ${head}
        <div class="standards-title"><span>Best run ${fmtDistance(entry.distance)} in ${fmtDuration(entry.duration)} &middot; 5K equivalent ${fmtDuration(Math.round(level.equivalentSec))} &middot; <strong>${labels[level.tier]}</strong></span>${calcBtnHtml('running')}</div>
        <div class="standards-preview">
          ${rows.map((r) => `<div class="standards-preview-row${r.isCurrent ? ' is-selected' : ''}"><span>${r.label}</span><span>${r.rightText}</span></div>`).join('')}
        </div>
        <p class="muted-text field-hint">5K finish times for your sex, ${info.ageAssumed ? `with an adult age of ${info.age} assumed (add your age in Settings > Profile)` : `age ${info.age}`}. Runs from 1 mile to a marathon are converted to a 5K time with Riegel's formula, so the level is the best effort you have logged. Running Level's tiers: faster than about 5%, 20%, 50%, 80% and 95% of runners.</p>
      </div>`;
  }

  // BMI card for the Weight tracker detail modal: a `.standards-preview` table
  // with a colored dot and range per category. The current one gets `.is-selected`.
  function bmiDetailHtml() {
    if (!state.profile.heightCm) {
      return `<div class="card"><div class="section-head"><h2>BMI</h2>${calcBtnHtml('bmi')}</div><p class="muted-text">Set your height in Settings > Profile &amp; units to see your BMI.</p></div>`;
    }
    const insights = weightInsights();
    if (!insights || !insights.bmi) {
      return `<div class="card"><div class="section-head"><h2>BMI</h2>${calcBtnHtml('bmi')}</div><p class="muted-text">Log your body weight to see your BMI.</p></div>`;
    }
    const { value } = insights.bmi;
    return `
      <div class="card">
        <div class="section-head"><h2>BMI</h2></div>
        <div class="insight-line"><strong>${value}</strong> &middot; ${insights.bmi.category}</div>
        ${bmiBarHtml(value, !(state.profile.age != null && state.profile.age < 20), bmiHistory())}
        ${bmiRangesHtml(insights.bmi.category)}
      </div>`;
  }
  // The BMI categories as a table that is also the bar's legend: colour, name, BMI and the
  // matching weight at your height. Your row is highlighted.
  function bmiRangesHtml(category, heightCm = state.profile.heightCm, heightLabel) {
    const h = heightCm / 100;
    // Whole numbers in the unit shown, so the columns stay narrow in kilograms too.
    const weight = (b) => fmtWeight(Units.displayToLb(Math.round(Units.lbToDisplay((b * h * h) / LB_PER_KG))));
    const rows = BMI_CATEGORIES.map((c, i) => {
      const lo = i ? BMI_CATEGORIES[i - 1].max : null,
        hi = c.max === Infinity ? null : c.max;
      return {
        label: c.label,
        bmi: lo == null ? `< ${hi}` : hi == null ? `${lo}+` : `${lo}–${hi}`,
        weight: h ? (lo == null ? `< ${weight(hi)}` : hi == null ? `${weight(lo).replace(/ (\D+)$/, '+ $1')}` : `${weight(lo).replace(/ \D+$/, '')}–${weight(hi)}`) : '',
        className: BMI_CATEGORY_CLASS[c.label],
        isCurrent: c.label === category,
      };
    });
    return `<div class="standards-preview bmi-table">
        <div class="standards-preview-row bmi-table-head"><span>Category</span><span>BMI</span><span>${heightLabel || `At ${h ? heightText() : 'your height'}`}</span></div>
        ${rows.map((r) => `<div class="standards-preview-row${r.isCurrent ? ' is-selected' : ''}"><span><span class="category-dot ${r.className}"></span>${r.label}</span><span>${r.bmi}</span><span>${r.weight}</span></div>`).join('')}
      </div>`;
  }


  // Sleep card for the tracker detail modal: average and category over recent
  // nights, a tier bar, and average quality when logged.
  function sleepInsightDetailHtml() {
    const insights = sleepInsights();
    if (!insights) {
      return `<div class="card"><div class="section-head"><h2>Sleep insights</h2></div><p class="muted-text">Log a night's sleep to see your trend.</p></div>`;
    }
    const w = insights.window; const r = insights.recent;
    const cats = S.SLEEP.categories;
    const abbrev = cats.map((c) => c.short);
    const current = w.category ? cats.find((c) => c.label === w.category).short : null;
    const caption = '&lt;6h Short &middot; 6&ndash;7h Slightly short &middot; 7&ndash;9h Adequate &middot; &gt;9h Long';
    const first = new Date(r.since + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `
      <div class="card">
        <div class="section-head"><h2>Sleep insights</h2></div>
        ${w.nights ? `<div class="insight-line">Last ${w.days} nights: avg ${round(w.avgHours, 1)}h &middot; ${w.nights} of ${w.days} logged${w.category ? ` &middot; <strong>${w.category}</strong>` : ''}</div>` : `<div class="insight-line muted-text">No nights logged in the last ${w.days} days.</div>`}
        ${w.nights && !w.category ? `<div class="insight-line muted-text">Log ${S.SLEEP.minNightsForLabel} or more nights in a week for a label.</div>` : ''}
        <div class="insight-line muted-text">Last ${r.nights} logged night${r.nights === 1 ? '' : 's'} (since ${first}): avg ${round(r.avgHours, 1)}h &middot; ${r.category}</div>
        ${(w.avgQuality ?? r.avgQuality) != null ? `<div class="insight-line muted-text">Avg quality ${fmtQuality(round(w.avgQuality ?? r.avgQuality, 1))}</div>` : ''}
        ${current ? tierBarHtml(abbrev, current, caption) : ''}
        <p class="muted-text field-hint">Against the 7&ndash;9 hour adult range (NSF). Not a medical assessment.</p>
      </div>`;
  }

  /* Home rows
     Every Home section is a card of `.glance-row`s: icon, name, value, meter, optional action. */

  // Today's progress toward one daily target, as display text plus a 0-100+
  // percentage (null when the exercise has no goal to measure against).
  const todayProgressOf = (ex) => progressOn(ex, todayISO());
  function progressOn(ex, date) {
    const today = entriesFor(ex.id).filter((e) => e.date === date);
    if (isRoutine(ex)) {
      const n = routineSteps(ex).length;
      const done = today.length ? n : date === todayISO() ? routineTicks(ex).length : 0;
      return { curText: String(done), goalText: `/ ${n} stretches`, pct: (done / n) * 100 };
    }
    if (ex.kind === 'habit') {
      const goal = ex.goal || 1;
      return { curText: String(today.length), goalText: `/ ${goal} today`, pct: (today.length / goal) * 100 };
    }
    if (ex.kind === 'cardio') {
      const metric = cardioMetricsOf(ex)[0] || 'distance';
      const vals = today.map((e) => entryValue(ex, e, metric)).filter((v) => v != null);
      const cur = vals.length ? (isLowerBetter(ex, metric) ? Math.min(...vals) : Math.max(...vals)) : null;
      const goal = cardioGoalFor(ex, metric);
      const pct = cur == null || !goal ? 0 : (isLowerBetter(ex, metric) ? (goal / cur) * 100 : (cur / goal) * 100);
      return { curText: cur == null ? '0' : formatValueForExercise(ex, cur, metric), goalText: goal ? `/ ${goalLabelForExercise(ex, metric).replace('Goal ', '')}` : '', pct: goal ? pct : null };
    }
    if (ex.kind === 'weight') {
      const vals = today.map((e) => entryValue(ex, e)).filter((v) => v != null);
      const cur = vals.length ? Math.max(...vals) : null;
      return { curText: cur == null ? '0' : fmtWeight(cur), goalText: ex.goal ? `/ ${fmtWeight(ex.goal)}` : '', pct: ex.goal ? ((cur || 0) / ex.goal) * 100 : null };
    }
    const cur = today.reduce((sum, e) => sum + (e.sets || []).reduce((m, st) => m + (st.reps || 0), 0), 0);
    return { curText: isTimed(ex) ? fmtHold(cur) : String(cur), goalText: isTimed(ex) ? (ex.goal ? `/ ${fmtHold(ex.goal)}` : '') : (ex.goal ? `/ ${Math.round(ex.goal)} reps` : 'reps'), pct: ex.goal ? (cur / ex.goal) * 100 : null };
  }

  function glanceMeterHtml(ex, pct) {
    if (isRoutine(ex) && routineSteps(ex).length <= 12) {
      const ticked = routineTicks(ex).length;
      return `<div class="meter-segs">${routineSteps(ex).map((_, i) => `<span class="meter-seg${i < ticked ? ' on' : ''}"></span>`).join('')}</div>`;
    }
    if (ex.kind === 'habit' && !isRoutine(ex)) {
      const goal = Math.min(ex.goal || 1, 6);
      const done = entriesFor(ex.id).filter((e) => e.date === todayISO()).length;
      return `<div class="meter-segs">${Array.from({ length: goal }, (_, i) => `<span class="meter-seg${i < done ? ' on' : ''}"></span>`).join('')}</div>`;
    }
    if (pct == null) return '';
    return `<div class="meter meter-sm"><div class="meter-fill ${pct >= 100 ? 'is-complete' : ''}" style="--fill:${Math.min(100, pct)}%"></div></div>`;
  }

  // A Routine row on Home. A habit logs in one tap ("Done", then "+1" once its count
  // is met); others open Log. The button stays after the target is met.
  function dailyTargetRowHtml(ex, repLabel) {
    if (awaitsStretches(ex)) return `
      <div class="glance-row" data-exercise-id="${ex.id}">
        <div class="glance-open">
          ${exerciseIconHtml(ex)}
          <div class="glance-main"><div class="glance-line"><span class="glance-name">${exerciseLabelHtml(ex)}</span><span class="glance-value muted-text">No stretches yet</span></div></div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm glance-btn" data-action="open-routine">Pick</button>
      </div>`;
    const prog = todayProgressOf(ex);
    const complete = prog.pct != null && prog.pct >= 100;
    const isHabit = ex.kind === 'habit';
    return `
      <div class="glance-row${complete ? ' is-complete' : ''}${complete && ex.id === justDoneId ? ' just-done' : ''}" data-exercise-id="${ex.id}">
        <div class="glance-open">
          ${exerciseIconHtml(ex)}
          <div class="glance-main">
            <div class="glance-line">
              <span class="glance-name">${exerciseLabelHtml(ex)}</span>
              <span class="glance-value">${complete ? CHECK_ICON_SVG : ''}<span>${prog.curText}<span class="muted-text"> ${prog.goalText}</span></span></span>
            </div>
            ${glanceMeterHtml(ex, prog.pct)}
          </div>
        </div>
        ${isRoutine(ex) ? `<button type="button" class="btn btn-secondary btn-sm glance-btn" data-action="open-routine">${complete ? 'Open' : routineTicks(ex).length ? 'Go on' : 'Start'}</button>`
          : `<button type="button" class="btn btn-secondary btn-sm glance-btn" data-action="${isHabit ? 'log-habit' : 'log-daily'}">${isHabit ? (complete ? '+1' : 'Done') : (repLabel || 'Add')}</button>`}
      </div>`;
  }

  // Whether a trend delta is good news for this tracker, by its `direction`
  // (down: shrinking is good; otherwise growing). With no direction it stays neutral.
  function deltaSentiment(tracker, delta) {
    if (!tracker.direction || delta === 0) return 'neutral';
    return (tracker.direction === 'down' ? delta < 0 : delta > 0) ? 'good' : 'bad';
  }

  // Water is one tap (pick a cup), so it can be logged from the dashboard as well as Log.
  function logWaterAmount(amountMl, cupId) {
    if (!amountMl || amountMl <= 0) { warn('Enter an amount greater than zero.'); return; }
    if (tooBigWater(amountMl)) { warn(WATER_TOO_BIG); return; }
    state.waterEntries.push({ id: genId('wtr'), date: todayISO(), amountMl, cupId: cupId || null });
    if (!save()) return;
    toast('Water logged');
    renderDashboard();
    renderRecentEntries();
    renderHistory();
  }

  // Id of exId's newest entry today, or ''. genId() ids start with a base36
  // timestamp, so string comparison sorts by time. Orders the "logged today" list.
  function latestTodayEntryId(exId) {
    return entriesFor(exId)
      .filter((en) => en.date === todayISO())
      .reduce((max, en) => (en.id > max ? en.id : max), '');
  }

  /* Returning-user setup review
     Offers a lightly used existing install a one-time look at tracking options
     added since it started (new defaults do not reach saved settings). It is not
     a re-run of the wizard, which replaces data; it only flips settings booleans. */

  const SETUP_REVIEW_MAX_ENTRIES = 3; // "lightly used": this many logged items or fewer, across every domain
  const SETUP_REVIEW_MIN_INSTALL_DAYS = 3; // give a fresh install a few days before treating light use as "gone stale" rather than "just started"

  function totalLoggedItemCount() {
    return state.entries.length + state.food.entries.length + state.waterEntries.length + state.measurements.length;
  }

  // The earliest createdAt on any exercise or tracker stands in for the install
  // date; nothing else records one.
  function installedAtEstimate() {
    const stamps = [...state.exercises, ...state.trackers].map((x) => x.createdAt).filter(Boolean);
    return stamps.length ? stamps.reduce((a, b) => (a < b ? a : b)) : null;
  }

  function shouldOfferSetupReview() {
    if (state.settings.setupReviewPromptSeen) return false;
    if (totalLoggedItemCount() > SETUP_REVIEW_MAX_ENTRIES) return false; // already in real use: the review is not for active users
    const installedAt = installedAtEstimate();
    if (!installedAt) return false;
    const daysSinceInstall = (Date.now() - new Date(installedAt).getTime()) / 86400000;
    return daysSinceInstall >= SETUP_REVIEW_MIN_INSTALL_DAYS;
  }

  function renderSetupReviewBanner() {
    document.getElementById('setupReviewBanner').hidden = !shouldOfferSetupReview();
  }

  /* Home reminders
     All data lives in this browser, so Home asks, one thing at a time, for the two habits that
     keep it safe: installing the app (Safari clears a website's storage after 7 days without a
     visit, but not an app on the Home Screen) and exporting a backup every two weeks. */
  const BACKUP_EVERY_DAYS = 14;
  let installPrompt = null;
  let homeNotice = null;
  const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
  function nextHomeNotice() {
    const st = state.settings;
    const today = todayISO();
    if (!st.installHintDone && !isInstalled() && (installPrompt || isAppleMobile())) {
      const done = () => { st.installHintDone = true; if (save()) renderHome(); };
      return installPrompt
        ? { title: 'Install Fit Log', text: "It opens like an app from your Home Screen, and the browser keeps its data the way it keeps an app's.", action: 'Install',
          run: () => { installPrompt.prompt(); installPrompt = null; done(); }, later: done }
        : { title: 'Add Fit Log to your Home Screen', text: "Tap Share, then Add to Home Screen. Safari clears a website's data after a week without a visit, but not an app's.", action: 'Got it',
          run: done, later: done };
    }
    const logged = state.entries.length + state.measurements.length + state.waterEntries.length + state.food.entries.length;
    const due = !st.lastBackupAt || dayGap(st.lastBackupAt, today) >= BACKUP_EVERY_DAYS;
    if (logged >= 10 && due && (!st.backupNudgeAfter || today >= st.backupNudgeAfter)) {
      return {
        title: 'Back up your data',
        text: `${st.lastBackupAt ? `Your last backup was ${dayGap(st.lastBackupAt, today)} days ago.` : 'There is no backup yet.'} Everything lives only on this phone, so a backup file is the one copy you can restore from.`,
        action: 'Export backup',
        run: exportBackup,
        later: () => { st.backupNudgeAfter = addDays(today, 7); if (save()) renderHome(); },
      };
    }
    return null;
  }
  function renderHomeNotice() {
    homeNotice = document.getElementById('setupReviewBanner').hidden ? nextHomeNotice() : null;
    document.getElementById('homeNotice').hidden = !homeNotice;
    if (!homeNotice) return;
    document.getElementById('homeNoticeTitle').textContent = homeNotice.title;
    document.getElementById('homeNoticeText').textContent = homeNotice.text;
    document.getElementById('homeNoticeAction').textContent = homeNotice.action;
  }
  // Asks the browser not to clear this site's storage when space runs low. Chrome decides on its
  // own and shows nothing; where it is not supported this does nothing.
  function keepStorage() {
    if (!navigator.storage || !navigator.storage.persist) return;
    navigator.storage.persisted().then((kept) => { if (!kept) navigator.storage.persist(); }).catch(() => {});
  }

  // "Not now": marks the prompt seen without changing any setting.
  function dismissSetupReviewPrompt() {
    state.settings.setupReviewPromptSeen = true;
    if (!save()) return;
    renderSetupReviewBanner();
  }

  // The review screen: a checklist over live settings (no draft, unlike the
  // wizard), using the wizard's setupBoolRowHtml/wireSetupBoolRow. Each toggle
  // saves and re-renders at once.
  function openSetupReviewModal() {
    const s = state.settings;
    const macroRowHtml = (k) => setupBoolRowHtml(`review_macro_${k}`, MACRO_LABELS[k], macroGoalInfo(k).enabled);
    openModal(`
      <div class="modal-title-row"><h2>Review your tracking</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text">Fit Log has added tracking options and insight cards since you started. Here's a chance to check what's on. Nothing you've logged changes either way.</p>
      <div class="card form-card">
        <div class="section-head"><h2>What do you track?</h2></div>
        ${setupBoolRowHtml('review_trackWorkout', 'Lifting', s.trackWorkout)}
        ${setupBoolRowHtml('review_trackCardio', 'Running & cardio', s.trackCardio)}
        ${setupBoolRowHtml('review_trackHabits', 'Routine (habits, reps, stretching)', s.trackHabits)}
        ${setupBoolRowHtml('review_trackMeasurements', 'Body', s.trackMeasurements)}
        ${setupBoolRowHtml('review_trackWater', 'Water', s.trackWater)}
        ${setupBoolRowHtml('review_trackFood', 'Food', s.trackFood)}
      </div>
      ${s.trackFood ? `<div class="card form-card">
        <div class="section-head"><h2>Food extras</h2></div>
        ${macroRowHtml('sugar')}
        ${macroRowHtml('sodium')}
        ${macroRowHtml('caffeine')}
      </div>` : ''}
      <div class="card form-card">
        <div class="section-head"><h2>Insights &amp; guidance</h2></div>
        ${setupBoolRowHtml('review_showWeightInsights', 'Body weight insights', s.showWeightInsights)}
        ${setupBoolRowHtml('review_showStrengthLevel', 'Strength level', s.showStrengthLevel)}
        ${setupBoolRowHtml('review_showPaceLevel', 'Running level', s.showPaceLevel)}
        ${setupBoolRowHtml('review_showSleepInsights', 'Sleep insights', s.showSleepInsights)}
        ${setupBoolRowHtml('review_showMacroGuidance', 'Daily-value guidance', s.showMacroGuidance)}
      </div>
      <button type="button" class="btn btn-primary btn-block" id="setupReviewDoneBtn">Done</button>
    `, { tall: true });

    const rerender = () => openSetupReviewModal();
    wireSetupBoolRow('review_trackWorkout', (v) => { if (v) { turnAreaOn('lifting'); return; } turnAreaOff('lifting'); rerender(); });
    wireSetupBoolRow('review_trackCardio', (v) => { if (v) { turnAreaOn('cardio'); return; } turnAreaOff('cardio'); rerender(); });
    wireSetupBoolRow('review_trackHabits', (v) => { if (v) { turnAreaOn('habits'); return; } turnAreaOff('habits'); rerender(); });
    wireSetupBoolRow('review_trackMeasurements', (v) => { if (v) { turnAreaOn('body'); return; } turnAreaOff('body'); rerender(); });
    wireSetupBoolRow('review_trackWater', (v) => { if (v) { turnAreaOn('water'); return; } turnAreaOff('water'); rerender(); });
    wireSetupBoolRow('review_trackFood', (v) => { if (v) { turnAreaOn('food'); return; } turnAreaOff('food'); rerender(); });
    ['sugar', 'sodium', 'caffeine'].forEach((k) => {
      if (document.getElementById(`review_macro_${k}`)) {
        wireSetupBoolRow(`review_macro_${k}`, (v) => { macroGoalInfo(k).enabled = v; if (!save()) return; renderAll(); rerender(); });
      }
    });
    wireSetupBoolRow('review_showWeightInsights', (v) => { s.showWeightInsights = v; if (!save()) return; renderAll(); rerender(); });
    wireSetupBoolRow('review_showStrengthLevel', (v) => { s.showStrengthLevel = v; if (!save()) return; renderAll(); rerender(); });
    wireSetupBoolRow('review_showPaceLevel', (v) => { s.showPaceLevel = v; if (!save()) return; renderAll(); rerender(); });
    wireSetupBoolRow('review_showSleepInsights', (v) => { s.showSleepInsights = v; if (!save()) return; renderAll(); rerender(); });
    wireSetupBoolRow('review_showMacroGuidance', (v) => { s.showMacroGuidance = v; if (!save()) return; renderAll(); rerender(); });

    document.getElementById('setupReviewDoneBtn').addEventListener('click', () => {
      dismissSetupReviewPrompt();
      closeModal();
      toast('Preferences updated');
    });
  }

  /* Home sections
     Each section belongs to one module and disappears with it. Home only reads existing data. */

  const dayLabel = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' });
  function openLogCategory(cat) { logCategory = cat; switchTab('log'); }
  function openManageCategory(cat) { manageCategory = cat; switchTab('manage'); }

  // Home's Workout section: lifts and cardio. Habits and daily reps belong to Routine.
  function trainingExercises() {
    return activeExercises().filter((e) => !isDailyEx(e));
  }

  const homeSectionOn = (key) => F.homeSectionOn(state.settings, key);

  function renderChecklist(all) {
    const goal = workoutGoalOn();
    const started = (e) => entriesFor(e.id).some((en) => en.date === todayISO());
    const daily = homeSectionOn('checklist') ? all.filter((e) => isDailyEx(e) && (e.kind === 'habit' ? habitDueToday(e) : !goal || started(e))) : [];
    // An empty Routine still gets its place on Home, with the way to fill it, once Getting
    // started (which says the same) is closed.
    const empty = homeSectionOn('checklist') && domainTracked('daily') && !goal && !activeExercises().some(isDailyEx) && byId('gettingStarted').hidden;
    const show = homeSectionOn('checklist') && (daily.length > 0 || goal || empty);
    document.getElementById('dailyTargetsHead').hidden = !show;
    // With nothing in the routine yet, the section holds only the weekly workout target, so it
    // is named for that.
    document.querySelector('#dailyTargetsHead h2').textContent = daily.length || empty || activeExercises().some(isDailyEx) ? 'Routine' : 'Workout';
    const tally = dailyTally();
    document.getElementById('checklistCount').textContent = tally.total ? `${tally.done} of ${tally.total} done` : '';
    const wrap = document.getElementById('dailyTargetsWrap');
    wrap.hidden = !show;
    if (!show) { wrap.innerHTML = ''; return; }
    if (empty) {
      wrap.innerHTML = `<div class="home-card-body routine-empty"><p class="muted-text">Your routine is empty. Add a habit like vitamins, a stretch routine, or a daily target like push-ups.</p>
        <div class="btn-row"><button type="button" class="btn btn-secondary btn-sm" data-action="add-daily">Add your own</button><button type="button" class="btn btn-secondary btn-sm" data-action="daily-suggested">Suggested habits</button></div></div>`;
      wrap.querySelector('[data-action="add-daily"]').addEventListener('click', () => openExerciseForm(null, { section: 'daily' }));
      wrap.querySelector('[data-action="daily-suggested"]').addEventListener('click', () => openCatalogSheet('habits'));
      return;
    }
    // Rep items not started today wait as one-tap chips under the Workout goal, whether or not
    // the goal is met: an item done every day must stay within reach on a gym day too.
    const idle = goal ? dailyRepItems().filter((e) => !started(e)) : [];
    wrap.innerHTML = (goal ? workoutGoalRowHtml() : '')
      + daily.filter((e) => e.kind !== 'habit').map((e) => dailyTargetRowHtml(e, 'Log')).join('')
      + (idle.length ? `<div class="home-card-foot"><div class="quick-chips">${idle.map((e) => `<button type="button" class="quick-chip" data-quick-ex="${e.id}">${itemIconSvg(exerciseIconKey(e))}<span>${exerciseLabelHtml(e)}</span></button>`).join('')}</div></div>` : '')
      + daily.filter((e) => e.kind === 'habit').map((e) => dailyTargetRowHtml(e, 'Log')).join('');
    wrap.querySelectorAll('[data-quick-ex]').forEach((b) => b.addEventListener('click', () => openLogFor(b.dataset.quickEx)));
    const goalRow = wrap.querySelector('[data-workout-goal]');
    if (goalRow) {
      wireOpenable(goalRow.querySelector('.glance-open'), openWorkoutCharts);
      goalRow.querySelector('.glance-btn').addEventListener('click', () => openLogCategory('workout'));
    }
    wrap.querySelectorAll('.glance-row[data-exercise-id]').forEach((row) => {
      const exId = row.getAttribute('data-exercise-id');
      wireOpenable(row.querySelector('.glance-open'), () => openExerciseDetail(exId));
      row.querySelector('.glance-btn').addEventListener('click', () => {
        const action = row.querySelector('.glance-btn').dataset.action;
        if (action === 'log-habit') logHabit(exId);
        else if (action === 'open-routine') openExerciseDetail(exId);
        else openLogFor(exId);
      });
    });
  }

  function renderTraining() {
    const lifts = trainingExercises();
    // Until the first lift or run, Routine's Workout row already offers Log, and an empty card here
    // would only say the same thing again.
    const firstTime = workoutGoalOn() && homeSectionOn('checklist') && !lifts.some((e) => entriesFor(e.id).length);
    const show = homeSectionOn('training') && (state.settings.trackWorkout || cardioTracked()) && !firstTime;
    document.getElementById('trainingHead').hidden = !show;
    const wrap = document.getElementById('trainingWrap');
    wrap.hidden = !show;
    if (!show) return;
    const today = todayISO();
    const doneToday = lifts
      .filter((e) => entriesFor(e.id).some((en) => en.date === today))
      .sort((a, b) => latestTodayEntryId(b.id).localeCompare(latestTodayEntryId(a.id)));
    const planned = lifts.filter(showPlan);
    const favs = [...new Set([...lifts.filter((e) => pendingSession(e.id)), ...lifts.filter(isFavoriteExercise), ...planned])].slice(0, 3);
    const heading = document.getElementById('trainingHead');
    // Without the Routine row, the weekly Workout target shows beside the heading instead.
    const week = !workoutGoalOn() && workoutWeek();
    const title = '<h2>' + (planned.length ? 'Next lifts' : 'Workout') + '</h2>';
    heading.innerHTML = (week ? `<span class="head-title">${title}<span class="muted-text">${week.done} of ${week.goal} this week</span></span>` : title) +
      (planned.length ? '<button type="button" class="link-btn" id="homeLiftTargets">All plans ›</button>' : '');
    // Names drop their equipment unless two rows would read the same.
    const shown = [...new Set([...doneToday,...favs])];
    const nameOf = (ex) => (shown.filter((e) => e.name === ex.name).length > 1 ? exerciseLabelHtml(ex) : escapeHtml(ex.name));
    const line = (ex, attrs, right) => `<div class="glance-row glance-item" ${attrs}>${exerciseIconHtml(ex)}<span class="glance-name">${nameOf(ex)}</span>${right}</div>`;
    let body;
    if (doneToday.length) {
      // One line per exercise logged today: a green Best when it beat every earlier session, and the set count.
      body = doneToday.map((ex) => {
        const todays = entriesFor(ex.id).filter((x) => x.date === today);
        const sets = todays.reduce((n, x) => n + (x.sets ? x.sets.length : 0), 0);
        const best = todays.map((x) => entryValue(ex, x)).filter((v) => v != null);
        const val = best.length ? (isLowerBetter(ex) ? Math.min(...best) : Math.max(...best)) : null;
        const prior = entriesFor(ex.id).filter((x) => x.date < today).map((x) => entryValue(ex, x)).filter((v) => v != null);
        const priorTop = prior.length ? (isLowerBetter(ex) ? Math.min(...prior) : Math.max(...prior)) : null;
        const isBest = val != null && priorTop != null && (isLowerBetter(ex) ? val < priorTop : val > priorTop);
        const count = ex.kind === 'cardio' ? plural(todays.length, ex.name.toLowerCase() === 'running' ? 'run' : 'session') : plural(sets, 'set');
        return line(ex, `data-exercise-id="${ex.id}"`, `${isBest ? '<span class="glance-best">Best</span>' : ''}<span class="glance-count">${count}</span>`);
      }).join('');
    } else {
      // Nothing yet: one line about the last workout, then the favorites, each a tap away from its log form.
      const last = lifts.flatMap((e) => entriesFor(e.id).map((en) => ({ e, en }))).sort((a, b) => b.en.date.localeCompare(a.en.date));
      const lastDate = last.length ? last[0].en.date : null;
      const lastCount = lastDate ? new Set(last.filter((x) => x.en.date === lastDate).map((x) => x.e.id)).size : 0;
      body = `<div class="glance-row glance-item glance-head"><span class="glance-name">Nothing yet today</span>
          <span class="glance-count">${lastDate ? `Last: ${dayLabel(lastDate)}, ${plural(lastCount, 'exercise')}` : 'No workouts yet'}</span></div>`
        + favs.map((ex) => {
          const prev = entriesFor(ex.id).filter((x) => x.date < today).sort((a, b) => b.date.localeCompare(a.date))[0];
          return line(ex, `data-quick-ex="${ex.id}"`, prev ? `<span class="glance-count">${escapeHtml(lastResultText(ex, prev))}</span>` : '');
        }).join('');
    }
    if (planned.length) {
      const targets = favs.map(ex => {
        const last = entriesFor(ex.id).sort((a, b) => b.date.localeCompare(a.date))[0];
        const target = pickTarget(ex);
        const text = target || (last ? lastResultText(ex,last) : 'Log');
        const coachedText = target && !target.startsWith('Resume');
        return line(ex, `data-quick-ex="${ex.id}"`, `<span class="glance-count">${coachedText ? coachNumHtml(escapeHtml(text)) : escapeHtml(text)}</span>${CHEVRON_RIGHT_SVG}`);
      }).join('');
      body = targets + (doneToday.length ? '<div class="mini-title">Logged today</div>'+body : '');
    }
    wrap.innerHTML =
      body +
      '<div class="home-card-foot"><button type="button" class="btn btn-primary btn-block" id="homeLogSetBtn">' +
      uiIcon('plus') +
      (doneToday.length ? 'Log another exercise' : favs.length && favs.every((e) => e.kind === 'cardio') ? `Log ${cardioNoun(favs[0])}` : 'Log a workout') +
      '</button></div>';
    wrap.querySelectorAll('[data-exercise-id]').forEach((row) => wireOpenable(row, () => openExerciseDetail(row.dataset.exerciseId)));
    wrap.querySelectorAll('[data-quick-ex]').forEach((row) => wireOpenable(row, () => openLogFor(row.dataset.quickEx)));
    if (planned.length) document.getElementById('homeLiftTargets').addEventListener('click', () => openLiftTargets(planned));
    document.getElementById('homeLogSetBtn').onclick = () => { logEx.pickerOpen = true; openLogCategory('workout'); };
  }

  function foodRingHtml(eaten, goal) {
    const r = 38, c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(1, eaten / goal));
    const over = eaten > goal;
    return `<svg class="food-ring${over ? ' is-over' : ''}" width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="${Math.round(eaten)} of ${Math.round(goal)} calories">
      <circle cx="46" cy="46" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="10"/>
      ${pct > 0 ? `<circle class="food-ring-arc" cx="46" cy="46" r="${r}" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 46 46)"/>` : ''}
      <text x="46" y="43" text-anchor="middle" font-size="19" font-weight="800" fill="var(--text-primary)">${Math.round(eaten).toLocaleString()}</text>
      <text x="46" y="61" text-anchor="middle" font-size="12" fill="var(--muted)">of ${Math.round(goal).toLocaleString()}</text>
    </svg>`;
  }

  function renderNutrition() {
    const show = state.settings.trackFood;
    document.getElementById('nutritionHead').hidden = !show;
    const wrap = document.getElementById('nutritionWrap');
    wrap.hidden = !show;
    if (!show) return;
    const totals = foodTotalsForDate(todayISO());
    const cal = macroGoalInfo('calories');
    const hasGoal = cal.enabled && cal.goal != null;
    const eaten = totals.calories || 0;
    const keys = trackedMacroKeys().filter((k) => k !== 'calories');
    const bars = keys.filter((k) => macroGoalInfo(k).enabled && macroGoalInfo(k).goal != null && ['protein', 'carbs', 'fat'].includes(k)).slice(0, 3);
    const rest = keys.filter((k) => !bars.includes(k));
    const barHtml = bars.map((k) => {
      const info = macroGoalInfo(k); const v = totals[k] || 0; const pct = Math.min(100, (v / info.goal) * 100);
      return `<div class="macro${v > info.goal ? ' is-over' : ''}"><div class="top"><span>${MACRO_LABELS[k]}</span><span><b>${Math.round(v)}</b> / ${fmtMacroValue(k, info.goal)}</span></div><div class="meter meter-sm"><div class="meter-fill" style="--fill:${pct}%"></div></div></div>`;
    }).join('');
    const tiles = rest
      .map(
        (k) =>
          `<div class="mini-tile"><b>${totals[k] == null ? '—' : fmtMacroValue(k, totals[k])}</b><span>${MACRO_LABELS[k]}${macroGoalInfo(k).goal != null ? ' · ' + fmtMacroValue(k, macroGoalInfo(k).goal) + ' goal' : ''}</span></div>`,
      )
      .join('');
    const lastUsed = savedFoodLastUsedMap();
    const recent = state.food.savedFoods.filter((f) => lastUsed[f.id]).sort((a, b) => lastUsed[b.id].localeCompare(lastUsed[a.id])).slice(0, 3);
    wrap.innerHTML = `
      <div class="home-card-body" id="foodGlance" role="button" tabindex="0" aria-label="Open today's food">
        <div class="nutri-top">
          ${caloriesMissing(todayISO()) ? '<div class="nutri-total"><span class="big">—</span><span class="muted-text">Calories not logged</span></div>'
            : hasGoal ? foodRingHtml(eaten, cal.goal) : `<div class="nutri-total"><span class="big">${Math.round(eaten).toLocaleString()}</span><span class="muted-text">cal today</span></div>`}
          ${barHtml ? `<div class="nutri-bars">${barHtml}</div>` : ''}
        </div>
        ${tiles ? `<div class="mini-tiles">${tiles}</div>` : ''}
      </div>
      <div class="home-card-foot">
        ${recent.length ? `<div class="quick-chips">${recent.map((f) => `<button type="button" class="quick-chip" data-quick-food="${f.id}">${uiIcon('plus')}<span>${escapeHtml(f.name)}</span></button>`).join('')}</div>` : ''}
        <button type="button" class="btn btn-primary btn-block" id="homeAddFoodBtn">${uiIcon('plus')}Add food</button>
      </div>`;
    wireOpenable(document.getElementById('foodGlance'), () => openFoodDetail());
    wrap.querySelectorAll('[data-quick-food]').forEach((b) => b.addEventListener('click', () => logSavedFood(b.dataset.quickFood, 1, todayISO())));
    document.getElementById('homeAddFoodBtn').addEventListener('click', () => openLogCategory('food'));
  }

  function sparklineHtml(values) {
    if (values.length < 2) return '';
    const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
    const pts = values.map((v, i) => `${(i / (values.length - 1)) * 120},${(30 - ((v - lo) / span) * 26 - 2).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function goCharts(group, anchor, tracker) {
    if (tracker) {
      const key =
        tracker.id === BODY_WEIGHT_TRACKER_ID
          ? 'weight'
          : tracker.unitKind === 'length'
            ? 'measure'
            : tracker.kind === 'sleep'
              ? 'sleep'
              : 'other';
      foldedBody.delete(key);
      bodySelection[key] = tracker.id;
      anchor = key === 'weight' ? null : '[data-body-group="' + key + '"]';
    }
    state.settings.progressGroup = group;
    save();
    switchTab('progress');
    if (anchor) {
      // Closing an import sheet can trigger browser scroll restoration.
      const scroll = () => requestAnimationFrame(() => byId('chartsOverview').querySelector(anchor)?.scrollIntoView({ block: 'start' }));
      if (suppressNextPopHandling) {
        const previous = pendingNav;
        pendingNav = () => {
          previous?.();
          scroll();
        };
      } else scroll();
    }
  }
  function quickMeasure(id) {
    openBodyLog(id);
  }
  function snapTile(icon, title, value, hint, detail, action = 'Log', extra = '') {
    return `<div class="card snap-tile">
      <button class="snap-main" type="button" aria-label="View ${escapeHtml(title)} in Charts">
        <span class="snap-title">${icon}<span>${escapeHtml(title)}</span>${CHEVRON_RIGHT_SVG}</span>
        <span class="snap-value">${value}</span><span class="snap-hint">${hint}</span>
        <span class="snap-visual">${detail}</span>
      </button><div class="snap-actions">${extra}<button class="link-btn snap-log" type="button" aria-label="Log ${escapeHtml(title)}">+ ${action}</button></div></div>`;
  }
  function renderFoodTile() {
    const wrap = byId('homeFoodTile');
    wrap.hidden = !(homeSectionOn('nutrition') && state.settings.trackFood);
    if (wrap.hidden) return;
    const cal = macroGoalInfo('calories'),
      total = foodTotalsForDate(todayISO());
    const goal = cal.enabled && cal.goal,
      v = Math.round(total.calories || 0);
    const protein = trackedMacroKeys().includes('protein') ? Math.round(total.protein || 0) + ' g protein' : 'Today';
    const missing = caloriesMissing(todayISO());
    wrap.innerHTML = snapTile(
      itemIconHtml('apple', true),
      'Food',
      missing ? '—' : v.toLocaleString() + ' cal',
      missing ? 'Calories not logged' : goal ? (state.settings.nutritionCalc.enabled && state.settings.coach !== false ? coachNumHtml(`of ${goal.toLocaleString()} cal`) : `of ${goal.toLocaleString()} cal`) : protein,
      goal && !missing ? glanceMeter((v / goal) * 100, v > goal ? ' is-over' : '') : '',
    );
    wrap.querySelector('.snap-main').onclick = () => goCharts('food');
    wrap.querySelector('.snap-log').onclick = () => openLogCategory('food');
  }
  function trackerMiniHtml(t) {
    const list = measurementsFor(t.id)
      .slice()
      .sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
    const last = list.at(-1);
    return snapTile(
      trackerIconHtml(t, true),
      t.id === BODY_WEIGHT_TRACKER_ID ? 'Weight' : t.name,
      last ? fmtTrackerValue(t, last.value) : '—',
      last ? (last.date === todayISO() ? 'Today' : chartDay(last.date)) : 'No entries',
      sparklineHtml(list.slice(-9).map((m) => m.value)),
      'Log',
    );
  }

  // The daily water goal in a sheet. Cup sizes are a list, so they stay in Manage.
  function openWaterGoalSheet() {
    const unit = Units.volumeUnitLabel();
    openModal(`
      <div class="modal-title-row"><h2>Water goal</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        <label class="field"><span class="field-label">Daily goal (${unit})</span>
          <input type="number" step="any" min="0" inputmode="decimal" id="waterGoalSheetInput" value="${state.water.goalMl ? round(Units.mlToDisplay(state.water.goalMl), 1) : ''}" /></label>
        <button type="button" class="btn btn-primary btn-block" id="waterGoalSheetSave">Save goal</button>
        <button type="button" class="btn btn-secondary btn-block" id="waterCupsBtn">Edit cup sizes</button>
      </div>`);
    const input = document.getElementById('waterGoalSheetInput');
    const shown = input.value;
    document.getElementById('waterGoalSheetSave').addEventListener('click', () => {
      const blank = input.value.trim() === '';
      const raw = parseFloat(input.value);
      if (!blank && !(raw > 0)) { warn('Enter a goal above zero, or clear the field to remove it.'); return; }
      // An untouched field keeps the stored milliliters instead of a rounded round trip.
      const goalMl = blank ? null : input.value === shown ? state.water.goalMl : Units.displayToMl(raw);
      if (goalMl != null && tooBigWater(goalMl)) { warn(WATER_TOO_BIG); return; }
      state.water.goalMl = goalMl;
      state.settings.waterGuide = false;
      if (!save()) return;
      closeModal();
      toast(blank ? 'Water goal removed' : 'Water goal saved');
      renderAll();
    });
    document.getElementById('waterCupsBtn').addEventListener('click', () => { closeModal(); openManageCategory('water'); });
  }

  function waterMiniHtml() {
    const { pct, total } = waterProgressPct(todayISO()),
      goal = state.water.goalMl,
      cup = state.water.cups[0];
    const quick = cup
      ? `<button type="button" class="link-btn" data-cup-id="${cup.id}" aria-label="Add ${fmtVolume(cup.amountMl)}">+ ${fmtVolume(cup.amountMl)}</button>`
      : '';
    return snapTile(
      itemIconHtml('droplets', true),
      'Water',
      fmtVolume(total),
      goal ? (state.settings.waterGuide && state.settings.coach !== false ? coachNumHtml('of ' + fmtVolume(goal)) : 'of ' + fmtVolume(goal)) : 'Today',
      goal ? glanceMeter(pct, total >= goal ? ' is-complete' : '') : '',
      'Log',
      quick,
    );
  }
  function renderMiniGrid() {
    // A tile that has gone QUIET_DAYS without an entry steps aside until the next one.
    const quiet = (dates) => {
      const last = dates.reduce((m, d) => (d > m ? d : m), '');
      return !!last && dayGap(last, todayISO()) >= QUIET_DAYS;
    };
    const on = homeSectionOn('mini'),
      water = on && domainTracked('water') && !quiet(state.waterEntries.map((w) => w.date));
    const trackers =
      on && domainTracked('measurements')
        ? activeTrackers().filter((t) => t.showOnDashboard !== false && !quiet(measurementsFor(t.id).map((m) => m.date)))
        : [];
    const wrap = byId('miniGrid');
    wrap.hidden = !(water || trackers.length);
    wrap.innerHTML = (water ? waterMiniHtml() : '') + trackers.map(trackerMiniHtml).join('');
    if (water) {
      const card = wrap.firstElementChild;
      card.id = 'homeWaterCard';
      card.querySelector('.snap-main').onclick = () => goCharts('water');
      card.querySelector('.snap-log').onclick = () => openLogCategory('water');
    }
    trackers.forEach((t, i) => {
      const el = wrap.children[i + Number(water)];
      el.dataset.trackerId = t.id;
      el.querySelector('.snap-main').onclick = () => goCharts('measurements', null, t);
      el.querySelector('.snap-log').onclick = () => quickMeasure(t.id);
    });
    wireCups(wrap);
  }
  function wireCups(wrap) {
    wrap.querySelectorAll('[data-cup-id]').forEach(
      (b) =>
        (b.onclick = () => {
          const cup = cupById(b.dataset.cupId);
          if (cup) logWaterAmount(cup.amountMl, cup.id);
        }),
    );
  }

  // Every goal in one list, computed from the logs each time it is shown:
  // a goal stores only what you want, never how far along you are.
  function collectGoals() {
    const items = [];
    activeExercises().forEach((ex) => {
      const sec = sectionOf(ex);
      if (ex.kind === 'habit' || sec === 'daily') {
        if (!ex.goal && ex.kind !== 'habit') return;
        if (ex.kind === 'habit' && !habitDueToday(ex)) return;
        const p = todayProgressOf(ex);
        if (p.pct == null) return;
        items.push({ type: 'daily', ex, name: exerciseLabel(ex), icon: exerciseIconHtml(ex), cur: p.curText, goal: p.goalText.replace(/^\/ /, ''), pct: p.pct, met: p.pct >= 100, open: () => openExerciseDetail(ex.id) });
        return;
      }
      // A run can have a distance goal and a pace goal; each gets its own row.
      const metrics = ex.kind === 'cardio' ? (cardioMetricsOf(ex).length ? cardioMetricsOf(ex) : ['distance']) : [undefined];
      metrics.forEach((metric) => {
        const goal = ex.kind === 'cardio' ? cardioGoalFor(ex, metric) : ex.goal;
        if (!goal) return;
        const { pct, best: b } = progressPct(ex, metric);
        items.push({ type: ex.kind === 'cardio' ? 'cardio' : 'lift', ex, name: exerciseLabel(ex), icon: exerciseIconHtml(ex), cur: formatValueForExercise(ex, b, metric), goal: goalLabelForExercise(ex, metric).replace('Goal ', ''), pct, met: pct >= 100, open: () => openExerciseDetail(ex.id) });
      });
    });
    if (domainTracked('measurements')) {
      activeTrackers().forEach((t) => {
        if (t.goal == null) return;
        const latest = t.kind === 'sleep' ? null : latestMeasurement(t.id);
        if (!latest) return;
        const { pct, achieved } = trackerProgressPct(t, latest.value);
        items.push({ type: 'body', tracker: t, name: t.name, icon: trackerIconHtml(t), cur: fmtTrackerValue(t, latest.value), goal: fmtTrackerValue(t, t.goal), arrow: true, pct: achieved ? pct : Math.min(pct, 99), met: achieved, open: () => openTrackerDetail(t.id) });
      });
    }
    if (state.settings.trackFood) {
      const totals = foodTotalsForDate(todayISO());
      ['calories', 'protein'].forEach((k) => {
        const info = macroGoalInfo(k);
        if (!info || !info.enabled || info.goal == null || (k !== 'calories' && !macroTracked(k))) return;
        const v = totals[k] || 0;
        items.push({ type: 'food', name: `${MACRO_LABELS[k]} today`, icon: itemIconHtml('apple'), cur: fmtMacroValue(k, v), goal: fmtMacroValue(k, info.goal), pct: (v / info.goal) * 100, met: k === 'protein' && v >= info.goal, open: () => openFoodDetail() });
      });
    }
    return items;
  }

  function goalRowHtml(g, idx) {
    const pct = Math.min(100, g.pct || 0);
    return `
      <div class="glance-row${g.met ? ' is-complete' : ''}" data-goal-idx="${idx}">
        <div class="glance-open">
          ${g.icon}
          <div class="glance-main">
            <div class="glance-line">
              <span class="glance-name">${escapeHtml(g.name)}</span>
              <span class="glance-value">${g.met ? '<span class="tag tag-good">Goal met</span>' : `<span>${g.cur}<span class="muted-text"> ${g.arrow ? '→' : '/'} ${g.goal}</span></span>`}</span>
            </div>
            <div class="meter meter-sm"><div class="meter-fill ${g.met ? 'is-complete' : ''}" style="--fill:${pct}%"></div></div>
          </div>
        </div>
      </div>`;
  }

  function renderGoalsStrip() {
    const wrap = byId('goalsWrap');
    const all = collectGoals().filter((g) => ['lift', 'cardio', 'body'].includes(g.type));
    wrap.hidden = !homeSectionOn('goals') || !all.length;
    if (wrap.hidden) return;
    const pick = all.filter((g) => !g.met).sort((a, b) => b.pct - a.pct)[0] || all[0];
    const area = { lift: 'workout', body: 'measurements', cardio: 'workout' }[pick.type];
    wrap.innerHTML = snapTile(
      pick.icon,
      'Goals',
      pick.cur === '—' ? `Not started<small> · goal ${escapeHtml(pick.goal)}</small>` : escapeHtml(pick.cur) + '<small> / ' + escapeHtml(pick.goal) + '</small>',
      escapeHtml(pick.name),
      glanceMeter(pick.pct, pick.met ? ' is-complete' : ''),
      'Log',
    );
    wrap.querySelector('.snap-main').onclick = () => goCharts(area, null, pick.tracker);
    wrap.querySelector('.snap-log').onclick = () => (pick.tracker ? quickMeasure(pick.tracker.id) : openLogFor(pick.ex.id));
  }

  // Home (streak, checklist, training, nutrition, goals strip) plus Progress (goal
  // list and trend cards). Call renderDashboard() to refresh both.
  function renderDashboard() {
    renderHome();
    renderProgress();
  }

  /* Getting started
     After setup, Home opens with a few first steps picked from what is tracked. Each ticks
     itself off once done; the card leaves when all are done, after 7 days, or when closed.
     Installs set up before v123 never see it. */
  function gettingStartedSteps() {
    const s = state.settings;
    const logged = (kind) => state.entries.some((e) => { const ex = exerciseById(e.exerciseId); return ex && !isDailyEx(ex) && (kind === 'cardio' ? ex.kind === 'cardio' : ex.kind !== 'cardio'); });
    const days = new Set([...state.entries, ...state.measurements, ...state.waterEntries, ...state.food.entries].map((e) => e.date)).size;
    const go = (cat) => () => { if (cat === 'workout') logEx.pickerOpen = true; openLogCategory(cat); };
    // The Body step names the tracker it waits for: weight when Weight is on, sleep for
    // someone who only tracks sleep, otherwise any measurement.
    const body = activeTrackers();
    const bodyStep = body.some((t) => t.id === BODY_WEIGHT_TRACKER_ID)
      ? { text: "Log today's weight", done: state.measurements.some((m) => m.trackerId === BODY_WEIGHT_TRACKER_ID) }
      : body.length && body.every((t) => t.kind === 'sleep')
        ? { text: "Log last night's sleep", done: state.measurements.some((m) => m.trackerId === SLEEP_TRACKER_ID) }
        : { text: 'Log your first measurement', done: state.measurements.length > 0 };
    const steps = [
      s.trackWorkout && { area: 'workout', text: 'Log your first workout', done: logged('lift') || logged('cardio'), run: go('workout') },
      !s.trackWorkout && cardioTracked() && { area: 'workout', text: 'Log your first run or ride', done: logged('cardio'), run: go('workout') },
      domainTracked('daily') && { area: 'habits', text: 'Add a habit, stretches or a daily target', done: activeExercises().some(isDailyEx), run: () => openExerciseForm(null, { section: 'daily' }) },
      domainTracked('measurements') && { area: 'body', ...bodyStep, run: go('measurements') },
      domainTracked('water') && { text: 'Log a glass of water', done: state.waterEntries.length > 0, run: go('water') },
      domainTracked('food') && { text: 'Log something you ate', done: state.food.entries.length > 0, run: go('food') },
    ].filter(Boolean);
    if (days >= 3) steps.push({ text: 'Make your first backup', done: !!s.lastBackupAt, run: exportBackup });
    return steps;
  }
  // An area added later gets its own short first steps for a week, under its name.
  function areaFirstSteps(key, from) {
    const since = (list) => list.some((e) => e.date >= from);
    const lifts = (cardio) => since(state.entries.filter((e) => { const ex = exerciseById(e.exerciseId); return ex && !isDailyEx(ex) && (ex.kind === 'cardio') === cardio; }));
    const go = (cat) => () => { if (cat === 'workout') logEx.pickerOpen = true; openLogCategory(cat); };
    const body = activeTrackers();
    const weight = body.find((t) => t.id === BODY_WEIGHT_TRACKER_ID);
    const weighIns = (id) => since(state.measurements.filter((m) => m.trackerId === id && !m.fromSetup));
    const steps = {
      lifting: [{ text: 'Log your first lift', done: lifts(false), run: go('workout') }],
      cardio: [{ text: 'Log your first run or ride', done: lifts(true), run: go('workout') }],
      habits: [{ text: 'Add a habit, stretches or a daily target', done: activeExercises().some(isDailyEx), run: () => openExerciseForm(null, { section: 'daily' }) },
        { text: 'Check off something today', done: since(state.entries.filter(isDailyEntry)), run: go('daily') }],
      body: [weight ? { text: "Log today's weight", done: weighIns(weight.id), run: () => openBodyLog(weight.id) }
        : body.some((t) => t.kind === 'sleep') ? { text: "Log last night's sleep", done: weighIns(SLEEP_TRACKER_ID), run: () => openBodyLog(SLEEP_TRACKER_ID) }
          : { text: 'Log your first measurement', done: since(state.measurements.filter((m) => !m.fromSetup)), run: go('measurements') },
      weight && { text: 'Set a target weight (optional)', done: weight.goal != null, run: () => openTrackerForm(weight.id, { goalOnly: true }) }],
      water: [{ text: 'Log a glass of water', done: since(state.waterEntries), run: go('water') }],
      food: [{ text: 'Log something you ate', done: since(state.food.entries), run: go('food') }],
    }[key] || [];
    return steps.filter(Boolean);
  }
  function renderGettingStarted() {
    const host = byId('gettingStarted');
    const from = state.settings.gettingStartedFrom;
    let steps = from && !state.settings.gettingStartedDone && dayGap(from, todayISO()) < 7 ? gettingStartedSteps() : [];
    let title = 'Getting started';
    const added = state.settings.areaAdded;
    if ((!steps.length || steps.every((x) => x.done)) && added && !added.done && dayGap(added.from, todayISO()) < 7 && areaByKey(added.key) && state.settings[areaByKey(added.key).setting]) {
      steps = areaFirstSteps(added.key, added.from);
      title = `${areaByKey(added.key).name} is on`;
    }
    host.hidden = !steps.length || steps.every((x) => x.done);
    if (host.hidden) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="gs-head"><h3>${escapeHtml(title)}</h3><span class="muted-text">${steps.filter((x) => x.done).length} of ${steps.length}</span>
        <button type="button" class="icon-btn-sm" data-gs-close aria-label="Close Getting started">${CLOSE_ICON_SVG}</button></div>
      ${steps.map((x, i) => `<button type="button" class="gs-step${x.done ? ' is-done' : ''}" data-gs="${i}"${x.done ? ' disabled' : ''}>
        <span class="daily-cb${x.done ? ' is-on' : ''}" aria-hidden="true">${x.done ? CHECK_ICON_SVG : ''}</span><span class="grow">${x.text}</span>${x.done ? '' : CHEVRON_RIGHT_SVG}</button>`).join('')}`;
    host.querySelectorAll('[data-gs]').forEach((b) => b.addEventListener('click', () => steps[Number(b.dataset.gs)].run()));
    host.querySelector('[data-gs-close]').addEventListener('click', () => {
      if (title === 'Getting started') state.settings.gettingStartedDone = true; else state.settings.areaAdded = { ...added, done: true };
      if (save()) renderHome();
    });
  }

  // Coach's mark beside a coached number, and its note: the one place Coach speaks on a screen.
  const coachMarkHtml = (size = 'sm') => `<span class="coach-mark is-${size}" aria-hidden="true">${STATIC_ICONS.coach}</span>`;
  const coachNumHtml = (text) => `<span class="coach-num" title="Suggested by Coach">${coachMarkHtml('xs')}<span>${text}</span></span>`;
  function coachNoteHtml(who, say, opts = {}) {
    return `<div class="coach-note">${coachMarkHtml('md')}<div class="grow"><span class="coach-who">${escapeHtml(who)}</span>
      ${opts.big ? `<span class="coach-big num">${opts.big}</span>` : ''}<span class="coach-say">${say}</span>${opts.acts ? `<div class="coach-acts">${opts.acts}</div>` : ''}</div></div>`;
  }

  // Home's Coach note sits under the streak: the next planned lift and why, or how water is
  // going late in the day. Later puts it away until tomorrow.
  function coachMessage() {
    if (state.settings.coach === false || state.settings.coachLater === todayISO()) return null;
    const today = todayISO();
    if (state.settings.trackWorkout && coached('showSuggestions')) {
      // The lifts take turns: the one left longest goes next (one never done counts as longest),
      // from the starred lifts when there are any.
      const lifts = trainingExercises().filter((ex) => showPlan(ex) && !entriesFor(ex.id).some((e) => e.date === today));
      const pool = lifts.some(isFavoriteExercise) ? lifts.filter(isFavoriteExercise) : lifts;
      const lastDone = (ex) => entriesFor(ex.id).reduce((d, e) => (e.date > d ? e.date : d), '');
      const ex = pool.slice().sort((a, b) => lastDone(a).localeCompare(lastDone(b)))[0];
      if (ex) {
        const tip = liftTip(ex);
        const last = lastDone(ex);
        const why = last ? ` Next in turn: last done ${relDay(last)}.` : '';
        if (tip.headline) return { key: 'lift', big: `${escapeHtml(ex.name)} ${escapeHtml(tip.headline)}`, say: escapeHtml((tip.detail || 'Your next session, worked out from the last one.') + why), act: 'Start', run: () => openLogFor(ex.id) };
      }
    }
    const goal = state.water.goalMl;
    const hour = new Date().getHours();
    if (domainTracked('water') && goal && hour >= 14) {
      const total = waterTotalForDate(today);
      const due = goal * Math.min(1, (hour - 7) / 14);
      const cup = state.water.cups[0];
      if (cup && total + cup.amountMl < due) {
        const behind = Math.max(1, Math.round((due - total) / cup.amountMl));
        return { key: 'water', say: `${escapeHtml(fmtVolume(total))} of ${escapeHtml(fmtVolume(goal))} so far: about ${plural(behind, cup.name.toLowerCase())} behind for this time of day.`, act: `+ ${escapeHtml(cup.name)}`, run: () => logWaterAmount(cup.amountMl, cup.id) };
      }
    }
    return null;
  }
  function renderHomeCoach() {
    const host = byId('homeCoach');
    const m = coachMessage();
    host.hidden = !m;
    if (!m) { host.innerHTML = ''; return; }
    host.innerHTML = coachNoteHtml('Coach', m.say, { big: m.big, acts: `<button type="button" class="coach-btn is-fill" data-coach-go>${m.act}</button><button type="button" class="coach-btn" data-coach-later>Later</button>` });
    host.querySelector('[data-coach-go]').onclick = m.run;
    host.querySelector('[data-coach-later]').onclick = () => { state.settings.coachLater = todayISO(); if (save()) renderHome(); };
  }

  function renderHome() {
    renderSetupReviewBanner();
    renderHomeNotice();
    renderHomeCoach();
    renderGettingStarted();
    renderSummary();
    renderChecklist(activeExercises());
    renderTraining();
    renderFoodTile();
    renderMiniGrid();
    renderGoalsStrip();
    applyHomeOrder();
  }

  /* Progress charts
     Charts leads with one card per tracked area, all scoped by one range: the last 4, 12, 26
     or 52 weeks, Monday to Sunday. Details opens a sheet per area with the same range. Today
     and this week are drawn but not judged: they stay out of averages and on-target counts
     until they are over, and a day with nothing logged is left out rather than counted as 0. */
  const CHART_RANGES = [
    ['4w', '4 weeks', 4, '4 weeks', 'the last 4 weeks'], ['12w', '12 weeks', 12, '12 weeks', 'the last 12 weeks'],
    ['6m', '6 months', 26, '6 months', 'the last 6 months'], ['1y', '1 year', 52, 'a year', 'the last year'],
    ['all', 'All time', 0, '', ''],
  ];
  // One saved range for Progress, the Details sheets, item pages and Home.
  const chartRange = () => (CHART_RANGES.some((r) => r[0] === state.settings.chartRange) ? state.settings.chartRange : '12w');
  function setChartRange(id) {
    state.settings.chartRange = id;
    save();
  }
  // Charts showing their table instead, by card id. Kept while the app is open.
  const chartTables = new Set();
  const ALERT_ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';

  // Workout, water and food ranges do not inherit the date of the oldest tape measurement.
  // Body trackers each get their own All time window.
  function allWeeks() {
    const first = [state.entries, state.waterEntries, state.food.entries]
      .reduce((min, list) => list.reduce((m, x) => (x.date < m ? x.date : m), min), todayISO());
    return Math.max(4, Math.round(dayGap(weekOf(first), weekOf(todayISO())) / 7) + 1);
  }
  function rangeInfo() {
    if (chartRange() !== 'all') return CHART_RANGES.find((r) => r[0] === chartRange());
    const n = allWeeks();
    return ['all', 'All time', n, `${n} weeks`, `the last ${n} weeks`];
  }
  const addDays = (iso, n) => window.FitCalc.addDaysISO(iso, n);
  const weekOf = (iso) => window.FitCalc.weekStartISO(iso);
  // Tape measurements come every few months, so they keep their own range (All time unless
  // changed on the Measurements card) instead of the Charts range.
  const MEASURE_RANGES = [['3m', '3 mo', 91], ['6m', '6 mo', 182], ['1y', '1 yr', 365], ['all', 'All', null]];
  let measureRange = 'all';
  function bodyFrom(t) {
    if (t.unitKind === 'length') {
      const days = MEASURE_RANGES.find((r) => r[0] === measureRange)[2];
      if (days) return addDays(todayISO(), -days);
    } else if (chartRange() !== 'all') return rangeFrom();
    return measurementsFor(t.id).reduce((start, m) => (m.date < start ? m.date : start), addDays(todayISO(), -6));
  }
  function rangeWeeks() {
    const n = rangeInfo()[2];
    const cur = weekOf(todayISO());
    return Array.from({ length: n }, (_, i) => addDays(cur, -7 * (n - 1 - i)));
  }
  const rangeFrom = () => rangeWeeks()[0];
  // Daily columns only fit the 4-week range; longer ranges group days into weeks.
  const rangeIsDaily = () => chartRange() === '4w';
  function daysBetween(from, to) {
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
    return out;
  }
  const fmtInt = (n) => Math.round(n).toLocaleString();
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const signed = (n, dp = 1) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(round(n, dp))}`;
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
  const chartDay = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const weekLabel = (w) => (w === weekOf(todayISO()) ? 'This week' : chartDay(w));
  const dayTitle = (d) => (d === todayISO() ? 'Today' : chartDay(d));

  // The range is a native menu styled as a link, so it costs no row and works in any sheet.
  function rangeMenuHtml() {
    return `<label class="range-menu"><select data-range-menu aria-label="Chart range">${CHART_RANGES.map((r) => `<option value="${r[0]}"${r[0] === chartRange() ? ' selected' : ''}>${r[1]}</option>`).join('')}</select>${uiIcon('chevron-down')}</label>`;
  }
  // What to redraw in the open sheet when the range changes (set by the sheet that has a chart).
  let sheetRepaint = null;
  function onRangeChange(id) {
    setChartRange(id);
    if (!modalRoot().hidden && sheetRepaint) sheetRepaint();
    renderHome();
    if (!document.getElementById('view-progress').hidden) renderProgressCharts();
  }

  function chartTableHtml(t) {
    return `<div class="cc-table-scroll"><table class="data-table">
      <thead><tr>${t.head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
      <tbody>${t.rows.map((r) => `<tr>${r.map((v, i) => (i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`)).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }

  // A card's long-term goals (collectGoals rows), as compact meters under its chart.
  function cardGoalsHtml(goals, calcTab) {
    if (!goals || !goals.length) return '';
    const met = goals.filter((g) => g.met).length;
    return `<div class="cc-goals"><div class="cc-goals-head"><span>Goals</span>${met ? `<span class="cc-goals-met">${met} of ${goals.length} met</span>` : ''}${calcTab ? calcBtnHtml(calcTab) : ''}</div>${goals.map((g, i) => `
      <button type="button" class="cc-goal${g.met ? ' is-complete' : ''}" data-goal-i="${i}">
        <span class="cc-goal-line"><span class="cc-goal-name">${escapeHtml(g.name)}</span>
          ${g.met ? '<span class="tag tag-good">Goal met</span>' : `<span class="cc-goal-value">${g.cur}<span class="muted-text"> ${g.arrow ? '→' : '/'} ${g.goal}</span></span>`}</span>
        ${(g.type === 'lift' && liftLadderHtml(g)) || `<span class="meter meter-sm${g.type === 'lift' && g.ex.kind === 'weight' ? ' goal-read' : ''}"${g.type === 'lift' && g.ex.kind === 'weight' ? liftMeterRead(g.ex, true) : ''}><span class="meter-fill${g.met ? ' is-complete' : ''}" style="--fill:${Math.min(100, g.pct || 0)}%"></span>${g.type === 'lift' && g.ex.kind === 'weight' ? GOAL_READ_PARTS : ''}</span>`}
      </button>`).join('')}</div>`;
  }

  // A lift goal drawn on its strength levels: six bands from Untrained to Elite for your sex
  // and body weight, a dot at your best estimated 1RM and a dashed line at the goal. Null
  // when the lift has no 1RM table or Profile lacks sex or weight; the plain bar shows then.
  /* Workout goals to read along, like the BMI bar: press and slide on a lift goal's bar, or focus
     it and use the arrow keys, to read any weight on it: its level, what it is in body weights,
     and how far it is from your best and your goal. It snaps to your best, your goal and each
     level. */
  const GOAL_READ_PARTS = '<span class="chart-tip" hidden></span><span class="read-hair" hidden></span>';
  // Inside a goal row's button the bar stays out of the tab order; the row already reads its numbers.
  const goalReadAttrs = ({ lo, hi, now, nowLabel, goal, cuts, name, inRow, bw }) => (inRow ? ' aria-hidden="true"' : ` tabindex="0" role="img" aria-label="${escapeHtml(name)}${goal ? ' goal' : ' levels'}. Press and slide along the bar, or use the arrow keys, to read any weight."`)
    + ` data-read-lo="${lo}" data-read-hi="${hi}" data-read-now="${now ?? ''}" data-read-now-label="${nowLabel}" data-read-goal="${goal ?? ''}"${cuts ? ` data-read-cuts="${cuts.join(',')}"` : ''}${bw ? ` data-read-bw="${bw}"` : ''}`;
  function liftMeterRead(ex, inRow = false) {
    const goal = Number(ex.goal) || 0;
    if (!goal) return '';
    const { best } = progressPct(ex);
    const oneRM = ex.goalMode === 'standard';
    return goalReadAttrs({ lo: 0, hi: Math.max(goal, best || 0), now: best || null, nowLabel: oneRM ? 'Your est. 1RM' : 'Your best', goal, name: ex.name, inRow });
  }
  let goalRead = null;
  function goalReadout(el, raw, snap = true) {
    const d = el.dataset;
    const lo = Number(d.readLo), hi = Number(d.readHi);
    const now = d.readNow === '' ? null : Number(d.readNow), goal = d.readGoal === '' ? null : Number(d.readGoal);
    const cuts = d.readCuts ? d.readCuts.split(',').map(Number) : [];
    const marks = [...(now != null ? [[now, d.readNowLabel]] : []), ...(goal ? [[goal, 'Your goal']] : []), ...cuts.map((c, i) => [c, `${S.TIER_LABELS[i + 1]} starts`])];
    const tol = (hi - lo) * (snap ? 0.03 : 0.001);
    const near = marks.filter(([v]) => Math.abs(v - raw) <= tol).sort((a, b) => Math.abs(a[0] - raw) - Math.abs(b[0] - raw))[0];
    const v = Math.min(hi, Math.max(lo, near ? near[0] : Units.displayToLb(Math.round(Units.lbToDisplay(raw)))));
    goalRead = { el, v };
    const bw = Number(d.readBw) || currentBodyWeightLb();
    const rows = [];
    if (cuts.length && !(near && /starts$/.test(near[1]))) rows.push([S.TIER_LABELS[S.tierIndex(v, cuts)], 'level']);
    if (bw) rows.push([`${round(v / bw, 2)}×`, 'body weight']);
    if (now != null && near?.[1] !== d.readNowLabel) { const diff = v - now; rows.push([Math.abs(diff) < 0.5 ? 'Same' : `${diff > 0 ? '+' : '−'}${fmtWeight(Math.round(Math.abs(diff)))}`, `from ${d.readNowLabel.charAt(0).toLowerCase()}${d.readNowLabel.slice(1)}`]); }
    if (goal && near?.[1] !== 'Your goal') rows.push([fmtWeight(Math.round(Math.abs(goal - v))), v < goal ? 'to your goal' : 'past your goal']);
    const tip = el.querySelector('.chart-tip');
    tip.innerHTML = `<b>${escapeHtml(`${fmtWeight(Math.round(v))}${near ? ' · ' + near[1] : ''}`)}</b>${rows.map(([a, b]) => `<span class="tip-row"><span class="tip-v">${a}</span> <span class="tip-n">${b}</span></span>`).join('')}`;
    tip.hidden = false;
    const x = ((v - lo) / (hi - lo || 1)) * el.clientWidth;
    const hair = el.querySelector('.read-hair');
    hair.hidden = false;
    hair.style.left = `${x}px`;
    tip.style.left = `${Math.max(0, Math.min(el.clientWidth - tip.offsetWidth, x - tip.offsetWidth / 2))}px`;
  }
  function goalReadHide() {
    if (!goalRead) return;
    goalRead.el.querySelector('.chart-tip').hidden = true;
    goalRead.el.querySelector('.read-hair').hidden = true;
    goalRead = null;
  }
  function wireGoalReads() {
    const valueAt = (el, clientX) => { const r = el.getBoundingClientRect(); return Number(el.dataset.readLo) + ((clientX - r.left) / r.width) * (Number(el.dataset.readHi) - Number(el.dataset.readLo)); };
    let down = false;
    document.addEventListener('pointerdown', (e) => { const el = e.target.closest('.goal-read'); if (!el) return; down = true; goalReadout(el, valueAt(el, e.clientX)); });
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest('.goal-read');
      if (el && (down || e.pointerType === 'mouse')) goalReadout(el, valueAt(el, e.clientX));
      else if (!el && e.pointerType === 'mouse' && !down) goalReadHide();
    });
    const up = (e) => { down = false; if (e.pointerType !== 'mouse') goalReadHide(); };
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    // Reading the bar does not open the goal it sits in.
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.goal-read')) { e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('focusout', (e) => { if (e.target.closest && e.target.closest('.goal-read')) goalReadHide(); });
    document.addEventListener('keydown', (e) => {
      const el = e.target.closest && e.target.closest('.goal-read');
      if (!el) return;
      if (e.key === 'Escape' && goalRead) { e.stopImmediatePropagation(); goalReadHide(); return; }
      const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!dir) return;
      e.preventDefault();
      const from = goalRead?.el === el ? goalRead.v : Number(el.dataset.readNow || el.dataset.readGoal || el.dataset.readLo);
      goalReadout(el, from + dir * Units.displayToLb(Units.weightUnitLabel() === 'kg' ? 1 : 5), false);
    });
  }

  /* A strength ladder: six bands from Untrained to Elite to scale, a dot at `now` and a dashed
     line at `goal`. Readable along its length unless it counts reps. */
  function ladderHtml({ cuts, now = null, goal = null, nowLabel, name, inRow, bw, readable = true }) {
    const lo = Math.max(0, cuts[0] * 0.6),
      hi = Math.max(cuts[4] * 1.08, (goal || 0) * 1.04, (now || 0) * 1.04);
    const at = (v) => round((100 * (Math.min(Math.max(v, lo), hi) - lo)) / (hi - lo), 2);
    const edges = [lo, ...cuts, hi];
    const bands = edges
      .slice(0, -1)
      .map((e, i) => `<i class="tier-${i}" style="width:${round(at(edges[i + 1]) - at(e), 2)}%"></i>`)
      .join('');
    const short = ['Beg', 'Nov', 'Int', 'Adv', 'Elite'];
    const ticks = cuts.map((c, i) => `<span style="left:${at(c)}%">${short[i]}</span>`).join('');
    const attrs = readable ? goalReadAttrs({ lo, hi, now, nowLabel, goal, cuts, name, inRow, bw }) : ' aria-hidden="true"';
    return `<span class="ladder${readable ? ' goal-read' : ''}"${attrs}>${bands}${goal ? `<span class="ladder-goal" style="left:${at(goal)}%"></span>` : ''}${now != null ? `<span class="ladder-now" style="left:${at(now)}%"></span>` : ''}${readable ? GOAL_READ_PARTS : ''}</span>
      <span class="ladder-ticks" aria-hidden="true">${ticks}</span>`;
  }
  function liftLadderHtml(g) {
    if (!shown('showStrengthLevel') || g.ex.kind !== 'weight') return null;
    const info = strengthLevelInfo(g.ex);
    const r = info && info.results && info.results.find((x) => x.mode === '1rm');
    if (!r || r.value == null) return null;
    const cuts = r.thresholds;
    const tier = r.tier,
      next = cuts[tier];
    const note = `${S.TIER_LABELS[tier]} · est. 1RM ${fmtWeight(Math.round(r.value))}${next != null ? ` · ${fmtWeight(Math.ceil(next - r.value))} to ${S.TIER_LABELS[tier + 1]}` : ''}`;
    return `${ladderHtml({ cuts, now: r.value, goal: Number(g.ex.goal) || null, nowLabel: 'Your est. 1RM', name: g.ex.name, inRow: true })}<span class="ladder-note">${note}</span>`;
  }

  // One chart card: { id, icon, name, sub, range, open, extra, plot, table, legend, note, goals, empty: { text, have, need } }.
  // `about` opens the card's own sheet from an i in the top-right corner, for cards with no Details. `range` puts the range menu in the card's title line; `swap: { label, run }` adds a link to a second view.
  function chartCardHtml(c) {
    const table = state.settings.showChartTables ? c.table : null;
    const asTable = !!table && chartTables.has(c.id);
    const head = `
      <div class="cc-head">
        ${c.icon || ''}
        <div class="cc-titles"><div class="cc-name${c.range ? ' has-range' : ''}"><span>${c.name}</span>${c.range ? rangeMenuHtml() : ''}</div>${c.sub ? `<div class="cc-sub">${c.sub}</div>` : ''}</div>
        ${c.open ? `<button type="button" class="link-btn cc-more" data-cc-open>Details${CHEVRON_RIGHT_SVG}</button>`
          : c.about && !c.empty ? `<button type="button" class="icon-btn-sm cc-about" data-cc-about aria-label="About ${c.name}">${uiIconInfo()}</button>` : ''}
      </div>`;
    if (c.empty) {
      const { text, have, need, action } = c.empty;
      return `<div class="card chart-card" data-chart-card="${c.id}">${head}${c.extra || ''}
        <div class="cc-empty"><p>${text}</p>${need > 1 ? `<div class="meter meter-sm"><div class="meter-fill" style="--fill:${Math.min(100, (have / need) * 100)}%"></div></div><p class="muted-text">${have} of ${need} logged</p>` : ''}
          ${action ? `<button type="button" class="btn btn-secondary btn-sm" data-cc-action>${action.label}</button>` : ''}</div>
        ${cardGoalsHtml(c.goals)}
      </div>`;
    }
    return `<div class="card chart-card" data-chart-card="${c.id}">${head}${c.extra || ''}
      <div class="cc-plot"${asTable ? ' hidden' : ''}>${c.plot}</div>
      ${table ? `<div class="cc-table"${asTable ? '' : ' hidden'}>${chartTableHtml(table)}</div>` : ''}
      ${c.legend || table || c.swap ? `<div class="cc-foot"><div class="cc-key">${c.legend || ''}</div><div class="cc-links">${c.swap ? `<button type="button" class="link-btn" data-cc-swap>${c.swap.label}</button>` : ''}${table ? `<button type="button" class="link-btn" data-cc-table aria-pressed="${asTable}">${asTable ? 'Show chart' : 'Show table'}</button>` : ''}</div></div>` : ''}
      ${c.note ? `<p class="cc-note">${c.note}</p>` : ''}
      ${cardGoalsHtml(c.goals)}
    </div>`;
  }

  function wireChartCards(root, cards) {
    cards.forEach((c) => {
      const el = root.querySelector(`[data-chart-card="${c.id}"]`);
      if (!el) return;
      const more = el.querySelector('[data-cc-open]');
      if (more && c.open) more.addEventListener('click', c.open);
      el.querySelector('[data-cc-action]')?.addEventListener('click', c.empty.action.run);
      const about = el.querySelector('[data-cc-about]');
      if (about && c.about) about.addEventListener('click', c.about);
      el.querySelectorAll('[data-goal-i]').forEach((b) => b.addEventListener('click', () => c.goals[Number(b.dataset.goalI)].open()));
      const swapBtn = el.querySelector('[data-cc-swap]');
      if (swapBtn && c.swap) swapBtn.addEventListener('click', c.swap.run);
      const tbl = el.querySelector('[data-cc-table]');
      if (tbl) tbl.addEventListener('click', () => {
        const on = !chartTables.has(c.id);
        if (on) chartTables.add(c.id); else chartTables.delete(c.id);
        el.querySelector('.cc-plot').hidden = on;
        el.querySelector('.cc-table').hidden = !on;
        tbl.setAttribute('aria-pressed', String(on));
        tbl.textContent = on ? 'Show chart' : 'Show table';
      });
    });
    Charts.wire(root);
  }

  const keyItem = (swatch, text) => `<span><i class="${swatch}"></i>${text}</span>`;

  function kpiRowHtml(tiles) {
    if (!tiles.length) return '';
    return `<div class="kpi-row">${tiles.map((t) => `<div class="kpi"><b>${t.value}${t.unit ? ` <small>${t.unit}</small>` : ''}</b><span>${t.label}</span></div>`).join('')}</div>`;
  }

  /* Workout */

  function workoutWeekRows(weeks) {
    const rows = Object.fromEntries(weeks.map((w) => [w, { week: w, dates: new Set(), logged: 0 }]));
    state.entries.forEach((e) => {
      if (isDailyEntry(e) || e.date > todayISO()) return;
      const row = rows[weekOf(e.date)];
      if (row) { row.dates.add(e.date); row.logged++; }
    });
    return weeks.map((w) => ({ ...rows[w], days: rows[w].dates.size }));
  }

  function workoutOverviewCard() {
    if (!domainTracked('workout')) return null;
    const base = { id: 'workout', icon: itemIconHtml('dumbbell'), name: 'Workout', open: () => openWorkoutCharts() };
    if (!state.entries.some((e) => !isDailyEntry(e))) return { ...base, empty: { text: 'Log a workout and your weeks show up here.' } };
    const rows = workoutWeekRows(rangeWeeks());
    const firstWeek = weekOf(state.entries.filter((e) => !isDailyEntry(e)).map((e) => e.date).sort()[0]);
    const done = rows.slice(0, -1).filter((r) => r.week >= firstWeek);
    const cur = rows[rows.length - 1];
    const avg = mean(done.map((r) => r.days)) || 0;
    const best = Math.max(0, ...done.map((r) => r.days));
    const bestIdx = best ? done.map((r) => r.days).lastIndexOf(best) : -1;
    const bars = rows.map((r, i) => {
      const now = i === rows.length - 1;
      return {
        value: r.days,
        tone: now ? 'now' : '',
        label: i === bestIdx ? `${r.days} best` : now && r.days ? String(r.days) : '',
        tip: { title: now ? 'This week, so far' : `Week of ${chartDay(r.week)}`, rows: [['Workout days', String(r.days)], ['Exercises logged', String(r.logged)]] },
      };
    });
    return {
      ...base,
      sub: done.some((r) => r.days) ? `${round(avg, 1)} ${round(avg, 1) === 1 ? 'day' : 'days'} a week on average` : `${plural(cur.days, 'day')} this week so far`,
      plot: Charts.columns(bars, { max: 7, height: 116, first: chartDay(rows[0].week), last: 'This week, so far', label: `Workout days per week over ${rangeInfo()[3]}: ${round(avg, 1)} on average, best ${best}, this week ${cur.days} so far` }),
      table: { head: ['Week of', 'Days', 'Exercises'], rows: rows.map((r) => [weekLabel(r.week), r === cur ? `${r.days} so far` : String(r.days), String(r.logged)]) },
    };
  }

  // One value per session date for a lift or bodyweight movement: { date, value, detail }.
  // Values are in display units so the axis and the readout agree.
  function sessionSeries(ex, metric) {
    const byDate = {};
    // A light session still adds volume; it is left out of the top-set and 1RM lines.
    entriesFor(ex.id).filter((e) => metric === 'vol' || !e.light).forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(...(e.sets || [])); });
    const out = [];
    Object.keys(byDate).sort().forEach((date) => {
      const sets = byDate[date];
      if (ex.kind === 'weight') {
        const done = sets.filter((st) => (metric === 'vol' || !st.warmup) && st.reps > 0 && st.weight != null);
        if (!done.length) return;
        if (metric === 'vol') {
          const v = done.reduce((t, st) => t + st.weight * st.reps, 0);
          out.push({ date, value: Units.lbToDisplay(v), detail: plural(done.length, 'set') });
        } else if (metric === '1rm') {
          let best = null;
          done.forEach((st) => { const e = S.estimateOneRM(st.weight, st.reps); if (e && (!best || e.value > best.value)) best = { value: e.value, st }; });
          if (best) out.push({ date, value: Units.lbToDisplay(best.value), detail: `from ${fmtWeight(best.st.weight)} × ${best.st.reps}` });
        } else {
          const top = done.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
          out.push({ date, value: Units.lbToDisplay(top.weight), detail: `× ${top.reps}` });
        }
      } else if (ex.kind === 'reps') {
        const reps = sets.map((st) => st.reps).filter((r) => r > 0);
        if (!reps.length) return;
        out.push(metric === 'vol'
          ? { date, value: reps.reduce((a, b) => a + b, 0), detail: plural(reps.length, 'set') }
          : { date, value: Math.max(...reps), detail: '' });
      }
    });
    return out;
  }

  // Cardio entries keep distance and time on the entry, not in sets.
  function cardioSeries(ex, metric) {
    const byDate = {};
    entriesFor(ex.id).forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });
    const out = [];
    Object.keys(byDate).sort().forEach((date) => {
      const vals = byDate[date].map((e) => entryValue(ex, e, metric)).filter((v) => v != null);
      if (!vals.length) return;
      const v = metric === 'pace' ? Math.min(...vals) : Math.max(...vals);
      out.push({ date, value: metric === 'pace' ? Units.secPerMiToDisplaySecPerUnit(v) : Units.miToDisplay(v), raw: v, detail: '' });
    });
    return out;
  }

  function movementMetrics(ex) {
    if (ex.kind === 'weight') return [['top', 'Top set'], ['1rm', 'Est. 1RM'], ['vol', 'Volume']];
    if (ex.kind === 'reps') return isTimed(ex) ? [['top', 'Longest'], ['vol', 'Total time']] : [['top', 'Best set'], ['vol', 'Total reps']];
    const hasPace = entriesFor(ex.id).some((e) => entryValue(ex, e, 'pace') != null);
    return hasPace ? [['dist', 'Distance'], ['pace', 'Pace']] : [['dist', 'Distance']];
  }

  // How a display-unit value reads for this movement and metric.
  function movementFormat(ex, metric) {
    if (ex.kind === 'weight') return (v) => `${round(v, 1)} ${Units.weightUnitLabel()}`;
    if (ex.kind === 'reps') return (v) => fmtCount(ex, v);
    if (metric === 'pace') return (v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')} /${Units.distanceUnitLabel()}`;
    return (v) => `${round(v, 2)} ${Units.distanceUnitLabel()}`;
  }

  // Whether a goal sits close enough to the data to draw without squashing the line.
  function goalFits(goal, values) {
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const span = Math.max(hi - lo, Math.abs(hi) * 0.04, 1);
    return goal >= lo - span * 2 && goal <= hi + span * 2;
  }

  function movementCard(ex, metric) {
    const from = rangeFrom();
    const all = ex.kind === 'cardio' ? cardioSeries(ex, metric) : sessionSeries(ex, metric);
    const pts = all.filter((p) => p.date >= from);
    const fmt = movementFormat(ex, metric);
    const metrics = movementMetrics(ex);
    const extra = metrics.length > 1 ? `<div class="segmented segmented-fill seg-sm cc-metric" role="radiogroup" aria-label="Measure">${segHtml(metrics, metric)}</div>` : '';
    const base = { id: `mv-${metric}`, name: exerciseLabelHtml(ex), extra };
    if (all.length < 2) return { ...base, empty: { text: 'Log a second session to draw a line.', have: all.length, need: 2 } };
    if (pts.length < 2) return { ...base, sub: `Last session ${chartDay(all[all.length - 1].date)}`, empty: { text: `Fewer than 2 sessions in ${rangeInfo()[4]}. Try a longer range.` } };
    const subs = [plural(pts.length, 'session')];
    // The goal is drawn only on the measure it is set in: the heaviest set, or estimated
    // 1RM for a goal picked from the strength standards.
    let goal = null;
    if (ex.kind === 'weight' && ex.goal && metric === (ex.goalMode === 'standard' ? '1rm' : 'top')) {
      const g = Units.lbToDisplay(ex.goal);
      if (goalFits(g, pts.map((p) => p.value))) goal = g;
      else subs.push(`goal ${fmtWeight(ex.goal)} is ${g > pts[pts.length - 1].value ? 'above' : 'below'} the chart`);
    }
    const name = metrics.find((m) => m[0] === metric)[1];
    return {
      ...base,
      sub: subs.join(' · '),
      plot: Charts.line({
        from, to: todayISO(), dots: pts, connect: true, goal, goalText: goal != null ? `Goal ${round(goal, 1)}` : '',
        format: metric === 'pace' ? (v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}` : Charts.compact,
        tipRows: (d) => { const p = pts.find((q) => q.date === d); return [[name, `${fmt(p.value)}${p.detail ? ` ${p.detail}` : ''}`]]; },
        label: `${exerciseLabel(ex)}, ${name} over ${rangeInfo()[3]}: from ${fmt(pts[0].value)} to ${fmt(pts[pts.length - 1].value)}`,
      }),
      table: { head: ['Date', name], rows: pts.map((p) => [chartDay(p.date), `${fmt(p.value)}${p.detail ? ` ${p.detail}` : ''}`]) },
    };
  }

  function weeklyVolumeCard() {
    const weeks = rangeWeeks();
    const vol = Object.fromEntries(weeks.map((w) => [w, 0]));
    state.entries.forEach((e) => {
      const ex = exerciseById(e.exerciseId);
      if (!ex || ex.kind !== 'weight' || isDailyEx(ex) || e.date > todayISO() || !(weekOf(e.date) in vol)) return;
      (e.sets || []).forEach((st) => { if (st.reps > 0 && st.weight != null) vol[weekOf(e.date)] += st.weight * st.reps; });
    });
    const vals = weeks.map((w) => Units.lbToDisplay(vol[w]));
    if (!vals.some((v) => v > 0)) return null;
    const done = vals.slice(0, -1);
    const best = Math.max(0, ...done);
    const bestIdx = best ? done.lastIndexOf(best) : -1;
    const unit = Units.weightUnitLabel();
    const bars = vals.map((v, i) => {
      const now = i === vals.length - 1;
      return { value: v, tone: now ? 'now' : '', label: i === bestIdx || (now && v) ? Charts.compact(v) : '', tip: { title: now ? 'This week, so far' : `Week of ${chartDay(weeks[i])}`, rows: [['Volume', `${fmtInt(v)} ${unit}`]] } };
    });
    return {
      id: 'volume', name: 'Weekly volume', sub: `All lifts, weight × reps, ${unit}`,
      plot: Charts.columns(bars, { height: 112, first: chartDay(weeks[0]), last: 'This week, so far', label: `Weekly lifting volume over ${rangeInfo()[3]}, best week ${fmtInt(best)} ${unit}` }),
      table: { head: ['Week of', `Volume, ${unit}`], rows: weeks.map((w, i) => [weekLabel(w), `${fmtInt(vals[i])}${i === weeks.length - 1 ? ' so far' : ''}`]) },
    };
  }

  // All-time records for one movement: [{ label, sub, value }].
  function movementRecords(ex) {
    const out = [];
    const sets = [];
    entriesFor(ex.id).forEach((e) => (e.sets || []).forEach((st) => sets.push({ ...st, date: e.date })));
    const pick = (list, better) => list.reduce((a, b) => (better(b, a) ? b : a));
    if (ex.kind === 'weight') {
      const done = sets.filter((st) => !st.warmup && st.reps > 0 && st.weight != null);
      if (!done.length) return out;
      const heavy = pick(done, (b, a) => b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps));
      out.push({ label: 'Best set', sub: fmtDateShort(heavy.date), value: `${fmtWeight(heavy.weight)} × ${heavy.reps}` });
      const ests = done.map((st) => ({ st, e: S.estimateOneRM(st.weight, st.reps) })).filter((x) => x.e);
      if (ests.length) {
        const b = pick(ests, (x, y) => x.e.value > y.e.value);
        out.push({ label: 'Best est. 1RM', sub: `${fmtDateShort(b.st.date)} · from ${fmtWeight(b.st.weight)} × ${b.st.reps}`, value: fmtWeight(b.e.value) });
      }
      const most = pick(done, (b, a) => b.reps > a.reps || (b.reps === a.reps && b.weight > a.weight));
      out.push({ label: 'Most reps', sub: `${fmtDateShort(most.date)} · at ${fmtWeight(most.weight)}`, value: `${most.reps} reps` });
    } else if (ex.kind === 'reps') {
      const done = sets.filter((st) => st.reps > 0);
      if (!done.length) return out;
      const most = pick(done, (b, a) => b.reps > a.reps);
      out.push({ label: isTimed(ex) ? 'Longest hold' : 'Most in a set', sub: fmtDateShort(most.date), value: fmtCount(ex, most.reps) });
      const tot = sessionSeries(ex, 'vol');
      const bestDay = pick(tot, (b, a) => b.value > a.value);
      out.push({ label: isTimed(ex) ? 'Most in a day' : 'Most in a day', sub: fmtDateShort(bestDay.date), value: fmtCount(ex, bestDay.value) });
    } else {
      const dist = cardioSeries(ex, 'dist');
      const pace = cardioSeries(ex, 'pace');
      if (dist.length) { const b = pick(dist, (x, y) => x.raw > y.raw); out.push({ label: 'Longest', sub: fmtDateShort(b.date), value: fmtDistance(b.raw) }); }
      if (pace.length) { const b = pick(pace, (x, y) => x.raw < y.raw); out.push({ label: paceStyle(ex) === 'speed' ? 'Fastest' : 'Fastest pace', sub: fmtDateShort(b.date), value: fmtPaceFor(ex, b.raw) }); }
      const timed = entriesFor(ex.id).filter((e) => e.duration > 0);
      if (!dist.length && timed.length) { const b = pick(timed, (x, y) => x.duration > y.duration); out.push({ label: 'Longest session', sub: fmtDateShort(b.date), value: fmtDuration(b.duration) }); }
    }
    return out;
  }

  // A Details sheet lists its area's items; a row opens that item's page.
  function areaListHtml(title, rows) {
    return `<div class="section-head"><h2>${title}</h2></div>
      <div class="card card-list">${rows.map((r) => `
        <div class="entry-row area-row" data-item-id="${r.id}">
          ${r.icon}
          <div class="entry-row-main"><div class="entry-row-title">${r.name}</div>${r.sub ? `<div class="entry-row-sub">${r.sub}</div>` : ''}</div>
          <div class="rec-value">${r.value}</div>${CHEVRON_RIGHT_SVG}
        </div>`).join('')}</div>`;
  }
  function wireAreaList(body, open) {
    body.querySelectorAll('.area-row').forEach((row) => wireOpenable(row, () => open(row.dataset.itemId)));
  }

  function openWorkoutCharts() {
    const movements = activeExercises()
      .filter((ex) => !isDailyEx(ex) && entriesFor(ex.id).length)
      .sort((a, b) => entriesFor(b.id).length - entriesFor(a.id).length);
    openChartSheet('Workout', itemIconHtml('dumbbell'), (body) => {
      const cards = [];
      let html = '';
      const vol = weeklyVolumeCard();
      if (vol) { vol.range = true; cards.push(vol); html += chartCardHtml(vol); }
      if (movements.length) {
        html += areaListHtml('Exercises', movements.map((ex) => {
          const last = entriesFor(ex.id).reduce((m, e) => (e.date > m ? e.date : m), '');
          return { id: ex.id, icon: exerciseIconHtml(ex, true), name: exerciseLabelHtml(ex), value: (movementRecords(ex)[0] || {}).value || '', sub: `Last ${chartDay(last)}` };
        }));
      } else {
        html += '<div class="empty-state"><p>Log a lift, a bodyweight exercise or a run and it shows up here.</p></div>';
      }
      body.innerHTML = html;
      wireAreaList(body, (id) => openExerciseDetail(id, { label: 'Workout', run: openWorkoutCharts }));
      wireChartCards(body, cards);
    });
  }

  function openDailyCharts() {
    const items = activeExercises().filter(isDailyEx);
    const iconHtml = `<span class="item-icon" aria-hidden="true">${STATIC_ICONS.daily}</span>`;
    openChartSheet('Routine', iconHtml, (body) => {
      const card = { ...dailyOverviewCard(), id: 'daily-sheet', icon: '', name: 'Last weeks', open: null };
      const note = `${workoutGoalOn() ? 'Workout fills with a lift, a run, or one Routine rep item at its full target. Less than that shows as partly done. ' : ''}A weekly habit only gets a square on the days it is due. Today stays open until midnight.`;
      body.innerHTML = aboutNoteHtml(note) + chartCardHtml(card) + areaListHtml('Today', items.map((ex) => {
        const p = todayProgressOf(ex);
        return { id: ex.id, icon: exerciseIconHtml(ex, true), name: exerciseLabelHtml(ex), value: p.pct == null ? '' : `${p.curText}<span class="muted-text"> ${p.goalText}</span>` };
      }));
      wireAreaList(body, (id) => openExerciseDetail(id, { label: 'Routine', run: openDailyCharts }));
      wireChartCards(body, [card]);
    });
  }

  /* Sets per muscle */

  // Working sets per muscle and per body area, Monday to Sunday, for the range's weeks: every lift
  // and bodyweight exercise, Routine items included, cardio left out. See S.REFERENCES 'weeklySets'.
  function muscleSetsByWeek(weeks) {
    const items = [];
    // Warm-ups are left out: a weighted set under S.WARMUP_CUTOFF of that day's heaviest set
    // of the same exercise does not count.
    const top = {};
    state.entries.forEach((e) => (e.sets || []).forEach((st) => {
      const k = e.exerciseId + e.date;
      if (!st.warmup && st.reps > 0 && st.weight > (top[k] || 0)) top[k] = st.weight;
    }));
    state.entries.forEach((e) => {
      if (e.date > todayISO()) return;
      const ex = exerciseById(e.exerciseId);
      if (!ex || !countsForMuscles(ex)) return;
      const floor = ex.kind === 'weight' ? (top[e.exerciseId + e.date] || 0) * S.WARMUP_CUTOFF : 0;
      const sets = (e.sets || []).filter((st) => !st.warmup && st.reps > 0 && (st.weight || 0) >= floor).length;
      if (!sets) return;
      const m = exerciseMuscles(ex);
      items.push({ date: e.date, sets, primary: m.primary, secondary: m.secondary });
    });
    return window.FitCalc.setsPerMuscleWeek(items, weeks, MUSCLE_AREA, S.SECONDARY_SET_SHARE);
  }

  const MAP_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];
  const fmtNum = (n) => String(round(n, 1));
  // What one muscle got: "Front delts: 2 sets, all as a helper".
  function muscleSetsText(id, total, direct) {
    if (!total) return `${MUSCLE_LABELS[id]}: no sets`;
    const helper = total - direct;
    return `${MUSCLE_LABELS[id]}: ${fmtSets(total)}${!direct ? ', all as a helper' : helper > 0 ? `, ${fmtNum(helper)} as a helper` : ''}`;
  }
  const setsLevel = (v) => { const t = S.WEEKLY_SETS_TARGET; return v <= 0 ? 'l0' : v >= t ? 'l3' : v >= t / 2 ? 'l2' : 'l1'; };
  // The map and six-row list for one week: { html, striped } from muscleSetsByWeek's output at index i.
  function muscleWeekMap(sets, i, label, suffix = '') {
    const total = (id) => (sets.muscles[id] ? sets.muscles[id][i] : 0);
    const direct = (id) => (sets.direct[id] ? sets.direct[id][i] : 0);
    const striped = MUSCLES.map(([id]) => id).filter((id) => total(id) > 0 && !direct(id));
    const map = Charts.bodyMap(Object.fromEntries(MUSCLES.map(([id]) => [id, setsLevel(total(id))])),
      Object.fromEntries(MUSCLES.map(([id]) => [id, `${muscleSetsText(id, total(id), direct(id))}${suffix}`])), label, { striped });
    return {
      striped,
      html: `${mapWithPick(map, SETS_HINT)}${setsKey(striped)}`,
    };
  }
  // The map with one line under it: a hint until a muscle is tapped, then that muscle's numbers.
  // The line is always there, so a tap never changes the card's height.
  const mapWithPick = (map, hint) => `<div class="mm-wrap">${map}<p class="mm-pick" aria-live="polite">${hint}</p></div>`;
  const SETS_HINT = 'Tap a muscle for its sets';
  const RECOVERY_HINT = "Tap a muscle to see when it's ready";
  const keyScale = (levels) => `<span class="mm-scale">${levels.map((l) => `<i class="sw mm-${l}"></i>`).join('')}</span>`;
  function setsKey(striped) {
    return `<div class="mm-key"><span>0${keyScale(['l0', 'l1', 'l2', 'l3'])}${S.WEEKLY_SETS_TARGET}+ sets</span>${striped.length ? '<span><i class="sw mm-striped"></i>Helper only</span>' : ''}</div>`;
  }
  // One row per muscle in area order, as in the other Details sheets.
  function muscleListHtml(rowFor) {
    const order = MAP_GROUPS.flatMap((g) => MUSCLES.filter(([, , area]) => area === g));
    return `<div class="section-head"><h2>Each muscle</h2></div>
      <div class="card card-list">${order.map(([id, name]) => {
        const r = rowFor(id);
        return `<div class="entry-row muscle-row${r.quiet ? ' is-quiet' : ''}"><div class="entry-row-main"><div class="entry-row-title">${name}</div>${r.sub ? `<div class="entry-row-sub">${r.sub}</div>` : ''}</div><div class="rec-value">${r.value}</div></div>`;
      }).join('')}</div>`;
  }

  // Sets per muscle for one week (a Monday), from Progress or from History.
  function openMuscleSheet(week) {
    const thisWeek = week === weekOf(todayISO());
    openChartSheet('Sets per muscle', itemIconHtml('biceps'), (body) => {
      const sets = muscleSetsByWeek([week]);
      const map = muscleWeekMap(sets, 0, `Sets per muscle, ${thisWeek ? 'this week so far' : `week of ${chartDay(week)}`}`);
      const t = S.WEEKLY_SETS_TARGET;
      body.innerHTML = `${aboutNoteHtml(`Each working set counts once for its main muscles and half for the ones that help: a bench set is 1 for chest, ½ each for front delts and triceps. Routine reps count; warm-ups under ${S.WARMUP_CUTOFF * 100}% of the day's top set do not. Striped means helper sets only. Aim for ${t} or more sets a week.`)}
        <div class="card chart-card"><div class="cc-head"><div class="cc-titles"><div class="cc-name">${thisWeek ? 'This week so far' : `Week of ${chartDay(week)}`}</div></div></div>
          <div class="cc-plot">${map.html}</div></div>
        ${muscleListHtml((id) => {
          const total = sets.muscles[id] ? sets.muscles[id][0] : 0;
          const direct = sets.direct[id] ? sets.direct[id][0] : 0;
          return { value: fmtNum(total), quiet: !total, sub: !total ? 'No sets' : !direct ? 'All as a helper' : total > direct ? `${fmtNum(total - direct)} as a helper` : '' };
        })}`;
    });
  }

  function muscleSetsCard() {
    if (!domainTracked('workout') || !shown('showMuscleSets')) return null;
    const weeks = rangeWeeks();
    const { muscles, direct, areas } = muscleSetsByWeek(weeks);
    const groups = MAP_GROUPS.filter((g) => areas[g]);
    if (!groups.length) return null;
    const target = S.WEEKLY_SETS_TARGET;
    const now = weeks.length - 1;
    const rows = groups.map((g) => ({ label: EXERCISE_GROUP_LABELS[g], value: areas[g][now], prev: now > 0 ? areas[g][now - 1] : null }));
    const view = state.settings.muscleView === 'map' ? 'map' : 'bars';
    const swap = { label: view === 'map' ? 'Show bars' : 'Show map', run: () => { state.settings.muscleView = view === 'map' ? 'bars' : 'map'; if (save()) renderProgressCharts(); } };
    // The 10-set aim is Coach's guide, drawn in its color; without Coach the bars are just counts.
    const guide = state.settings.coach !== false;
    const label = `Sets per muscle group this week so far: ${rows.map((r) => `${r.label} ${fmtNum(r.value)}`).join(', ')}.${guide ? ` Coach's guide is ${target} sets a week.` : ''}`;
    const map = muscleWeekMap({ muscles, direct, areas }, now, label, ' this week');
    return {
      id: 'muscles', icon: itemIconHtml('biceps'), name: 'Sets per muscle', swap, about: () => openMuscleSheet(weeks[now]),
      sub: 'This week so far',
      plot: view === 'map' ? map.html : Charts.hbars(rows, guide ? { mark: target, markText: `${target} sets`, markClass: 'is-coach', label } : { label }),
      legend: view === 'map' ? '' : [keyItem('sw now', 'This week, so far'), now > 0 ? keyItem('tk', 'Last week') : '', guide ? keyItem('ln goal is-coach', `Coach: ${target} sets a week`) : ''].join(''),
    };
  }

  /* Recovery
     For each muscle, its most recent hard days say how long it needs: 1, 2 or 3 days by that
     day's sets (helper sets as half) and effort (S.RECOVERY). The clock runs from the entry's
     time, or the evening when it has none. An estimate from what is logged; see
     S.REFERENCES 'recovery'. */
  const RECOVERY_LOOKBACK_DAYS = 4;
  function recoveryByMuscle(now = new Date()) {
    const R = S.RECOVERY;
    const from = addDays(todayISO(), -RECOVERY_LOOKBACK_DAYS);
    const days = {};
    const top = {};
    state.entries.forEach((e) => (e.sets || []).forEach((st) => {
      const k = e.exerciseId + e.date;
      if (!st.warmup && st.reps > 0 && st.weight > (top[k] || 0)) top[k] = st.weight;
    }));
    state.entries.forEach((e) => {
      if (e.date < from || e.date > todayISO()) return;
      const ex = exerciseById(e.exerciseId);
      if (!ex || !countsForMuscles(ex)) return;
      const floor = ex.kind === 'weight' ? (top[e.exerciseId + e.date] || 0) * S.WARMUP_CUTOFF : 0;
      const work = (e.sets || []).filter((st) => !st.warmup && st.reps > 0 && (st.weight || 0) >= floor);
      if (!work.length) return;
      const m = exerciseMuscles(ex);
      const hour = /^\d\d:\d\d$/.test(e.time || '') ? Number(e.time.slice(0, 2)) + Number(e.time.slice(3)) / 60 : R.startHour;
      const hard = work.some((st) => st.rpe != null && st.rpe >= R.failureRpe);
      const add = (id, share, primary) => {
        const d = (days[id] = days[id] || {});
        const day = (d[e.date] = d[e.date] || { sets: 0, hour: 0, hard: false, light: true });
        day.sets += work.length * share;
        day.hour = Math.max(day.hour, hour);
        day.hard = day.hard || (primary && hard);
        day.light = day.light && !!e.light;
      };
      m.primary.forEach((id) => add(id, 1, true));
      m.secondary.forEach((id) => add(id, S.SECONDARY_SET_SHARE, false));
    });
    const out = {};
    Object.entries(days).forEach(([id, byDate]) => {
      Object.entries(byDate).forEach(([date, d]) => {
        let n = d.light || d.sets <= R.fewSets ? 1 : d.sets < R.manySets ? 2 : 3;
        if (d.hard && !d.light) n = Math.min(R.maxDays, n + 1);
        const start = new Date(`${date}T00:00:00`);
        start.setMinutes(Math.round(d.hour * 60));
        const end = start.getTime() + n * 86400000;
        if (!out[id] || end > out[id].end) out[id] = { end, span: n * 86400000, date, sets: d.sets, days: n };
      });
    });
    Object.values(out).forEach((r) => { r.left = Math.max(0, (r.end - now.getTime()) / r.span); });
    return out;
  }
  // "tonight", "tomorrow morning", "Thu evening"
  function readyWhen(ms, now = new Date()) {
    const end = new Date(ms);
    const part = end.getHours() < 12 ? 'morning' : end.getHours() < 17 ? 'afternoon' : 'evening';
    const gap = dayGap(localDateISO(now), localDateISO(end));
    if (gap <= 0) return part === 'evening' ? 'tonight' : `this ${part}`;
    if (gap === 1) return `tomorrow ${part}`;
    return `${end.toLocaleDateString(undefined, { weekday: 'short' })} ${part}`;
  }
  const recoveryLevel = (left) => (left <= 0 ? 'l0' : left > 2 / 3 ? 'r3' : left > 1 / 3 ? 'r2' : 'r1');
  function recoveryMap(rec, now, label) {
    const titles = Object.fromEntries(MUSCLES.map(([id, name]) => {
      const r = rec[id];
      return [id, r && r.left > 0 ? `${name}: recovering, ready ${readyWhen(r.end, now)}` : `${name}: ready`];
    }));
    return Charts.bodyMap(Object.fromEntries(MUSCLES.map(([id]) => [id, recoveryLevel(rec[id] ? rec[id].left : 0)])), titles, label);
  }
  const recoveryKey = () => `<div class="mm-key"><span>Just trained${keyScale(['r3', 'r2', 'r1', 'l0'])}Ready</span></div>`;

  function recoveryCard() {
    if (!domainTracked('workout') || !shown('showRecovery')) return null;
    if (!state.entries.some((e) => { const ex = exerciseById(e.exerciseId); return ex && countsForMuscles(ex); })) return null;
    const now = new Date();
    const rec = recoveryByMuscle(now);
    const busy = MUSCLES.filter(([id]) => rec[id] && rec[id].left > 0).sort((a, b) => rec[a[0]].end - rec[b[0]].end);
    // Muscles that are ready at the same part of the same day share a row.
    const groups = [];
    busy.forEach(([id, name]) => {
      const when = readyWhen(rec[id].end, now);
      const g = groups.find((x) => x.when === when);
      if (g) g.names.push(name); else groups.push({ when, names: [name], level: recoveryLevel(rec[id].left) });
    });
    const view = state.settings.recoveryView === 'map' ? 'map' : 'bars';
    const swap = { label: view === 'map' ? 'Show bars' : 'Show map', run: () => { state.settings.recoveryView = view === 'map' ? 'bars' : 'map'; if (save()) renderProgressCharts(); } };
    return {
      id: 'recovery', icon: itemIconHtml('timer'), name: 'Recovery', swap, about: openRecoverySheet,
      sub: busy.length ? `${plural(busy.length, 'muscle')} still recovering` : 'Everything is ready',
      plot: view === 'map'
        ? `${mapWithPick(recoveryMap(rec, now, `Recovery now: ${busy.length ? busy.map(([, n]) => n).join(', ') + ' still recovering' : 'everything is ready'}`), RECOVERY_HINT)}${recoveryKey()}`
        : recoveryBars(rec, now),
      legend: view === 'map' ? '' : `<span>Just trained${keyScale(['r3', 'r2', 'r1', 'l0'])}Ready</span>`,
    };
  }

  // One bar per area: the hours until its last muscle is ready, on a scale of the longest
  // recovery (S.RECOVERY.maxDays). An area is ready when all of its muscles are.
  function recoveryBars(rec, now) {
    const span = S.RECOVERY.maxDays * 24;
    const rows = MAP_GROUPS.map((g) => {
      const slowest = MUSCLES.filter(([id, , area]) => area === g && rec[id] && rec[id].left > 0)
        .reduce((a, [id]) => (!a || rec[id].end > a.end ? rec[id] : a), null);
      if (!slowest) return { label: EXERCISE_GROUP_LABELS[g], value: 0, text: 'Ready' };
      const when = readyWhen(slowest.end, now).replace(/ (morning|afternoon|evening)$/, '').replace(/^this$/, 'today');
      return { label: EXERCISE_GROUP_LABELS[g], value: Math.min(span, (slowest.end - now.getTime()) / 3600000), text: `${when[0].toUpperCase()}${when.slice(1)}`, tone: recoveryLevel(slowest.left) };
    });
    const label = `Recovery by area: ${rows.map((r) => `${r.label} ${r.text.toLowerCase()}`).join(', ')}.`;
    return Charts.hbars(rows, { max: span, valueW: 70, label });
  }

  function openRecoverySheet() {
    const R = S.RECOVERY;
    openChartSheet('Recovery', itemIconHtml('timer'), (body) => {
      const now = new Date();
      const rec = recoveryByMuscle(now);
      const last = {};
      state.entries.forEach((e) => {
        const ex = exerciseById(e.exerciseId);
        if (!ex || !countsForMuscles(ex) || e.date > todayISO()) return;
        const m = exerciseMuscles(ex);
        m.primary.concat(m.secondary).forEach((id) => { if (!last[id] || e.date > last[id]) last[id] = e.date; });
      });
      body.innerHTML = `${aboutNoteHtml(`A muscle needs 1 day after 1 to ${R.fewSets} sets or a Light session, 2 days after ${R.fewSets + 1} to ${R.manySets - 1}, and 3 after ${R.manySets} or more. Helper sets count half; a set at RPE ${R.failureRpe} or 10 adds a day. The same rule for every muscle. An estimate, not a measurement.`)}
        <div class="card chart-card"><div class="cc-head"><div class="cc-titles"><div class="cc-name">Right now</div></div></div>
          <div class="cc-plot">${mapWithPick(recoveryMap(rec, now, 'Recovery now'), RECOVERY_HINT)}${recoveryKey()}</div></div>
        ${muscleListHtml((id) => {
          const r = rec[id];
          if (r && r.left > 0) return { value: `Ready ${readyWhen(r.end, now)}`, sub: `${fmtSets(round(r.sets, 1))} ${chartDay(r.date) === chartDay(todayISO()) ? 'today' : `on ${new Date(`${r.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}`}` };
          return { value: 'Ready', quiet: !last[id], sub: last[id] ? `Last worked ${dayGap(last[id], todayISO()) < 7 ? dayLabel(last[id]) : chartDay(last[id])}` : 'Not worked yet' };
        })}`;
    });
  }

  /* Routine */

  const DAILY_STATE_LABELS = { done: 'Done', part: 'Partly', miss: 'Missed', off: 'Not due', open: 'Not yet' };

  // One item's square for one day. Every-other-day and weekly items are only due once
  // enough days have passed since they were last done, and nothing is due before the
  // first check-in.
  function dailyCellState(ex, iso, byDate, firstDate) {
    const list = byDate[iso] || [];
    const goal = ex.kind === 'habit' ? ex.goal || 1 : ex.goal;
    const amount = ex.kind === 'habit' ? list.length : list.reduce((t, e) => t + (e.sets || []).reduce((m, st) => m + (st.reps || 0), 0), 0);
    if (list.length) return !goal || amount >= goal ? 'done' : 'part';
    if (iso === todayISO()) return 'open';
    if (!firstDate || iso < firstDate) return 'off';
    const gap = ex.kind === 'habit' ? habitRepeatDays(ex) : 1;
    if (gap > 1) {
      const prev = Object.keys(byDate).filter((d) => d < iso).sort().pop();
      if (prev && dayGap(prev, iso) < gap) return 'off';
    }
    return 'miss';
  }

  function dailyOverviewCard() {
    if (!domainTracked('daily')) return null;
    const items = activeExercises().filter(isDailyEx);
    const base = { id: 'daily', icon: `<span class="item-icon" aria-hidden="true">${STATIC_ICONS.daily}</span>`, name: 'Routine', open: items.length ? openDailyCharts : null };
    if (!items.length) return { ...base, empty: { text: 'Add a habit, a stretch routine or a daily target like push-ups, and the days you keep it up show here.', action: { label: 'Add to Routine', run: () => openExerciseForm(null, { section: 'daily' }) } } };
    if (!items.some((ex) => entriesFor(ex.id).length)) return { ...base, empty: { text: 'Check off a Routine item and your days show up here.' } };
    const dates = daysBetween(addDays(todayISO(), -13), todayISO());
    const goal = workoutGoalOn();
    // Counts cover the days an item was due: today once it is checked, and nothing before
    // its first check-in, so a habit added this week isn't charged with missed days.
    const tally = (name, cells, extra) => {
      const count = (k) => cells.filter((c) => c === k).length;
      return { name, cells, done: count('done'), part: count('part'), miss: count('miss'), due: count('done') + count('part') + count('miss'), ...extra };
    };
    const rows = items.filter((ex) => !goal || ex.kind === 'habit').map((ex) => {
      const byDate = {};
      entriesFor(ex.id).forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });
      const checked = Object.keys(byDate).sort();
      const gap = ex.kind === 'habit' ? habitRepeatDays(ex) : 1;
      return tally(exerciseLabel(ex), dates.map((d) => dailyCellState(ex, d, byDate, checked[0])),
        { started: checked[0] > dates[0], next: gap > 1 && checked.length ? addDays(checked[checked.length - 1], gap) : null });
    });
    if (goal) {
      const shares = workoutShares();
      const first = Object.keys(shares).sort()[0];
      rows.unshift(tally('Workout', dates.map((d) => workoutCellState(d, shares, first)), { started: first > dates[0] }));
    }
    const ranked = rows.slice().sort((a, b) => b.done - a.done);
    const span = (r) => (r.started ? `${plural(r.due, 'day')} since you started` : `the last ${plural(r.due, 'day')}`);
    const dueOn = (iso) => (iso <= todayISO() ? 'today' : dayGap(todayISO(), iso) === 1 ? 'tomorrow' : `${dayLabel(iso)} ${Number(iso.slice(-2))}`);
    let sub;
    if (rows.length === 1 && rows[0].next) sub = `Done ${rows[0].done} of ${plural(rows[0].due, 'time')} it was due · next due ${dueOn(rows[0].next)}`;
    else if (rows.length === 1) sub = `Done ${rows[0].done} of ${span(rows[0])}`;
    else if (!ranked[0].done) sub = 'Nothing checked in the last 2 weeks';
    else if (goal) sub = `Worked out on ${rows[0].done} of ${span(rows[0])}`;
    else if (ranked[1].done === ranked[0].done || ranked[1].done >= 9) sub = `${escapeHtml(ranked[0].name)} and ${escapeHtml(ranked[1].name)} are the steadiest`;
    else sub = `${escapeHtml(ranked[0].name)} is the steadiest`;
    const tips = dates.map((d, i) => ({ title: dayTitle(d), rows: rows.map((r) => ['', `${r.name}: ${DAILY_STATE_LABELS[r.cells[i]]}`]) }));
    return {
      ...base,
      sub,
      plot: Charts.heatmap(rows, dates, tips, `Routine items over the last 14 days: ${rows.map((r) => `${r.name} done ${r.done} of ${r.due}`).join(', ')}`),
      legend: ['done', 'part', 'miss', 'off'].map((k) => keyItem(`sw hm-${k}`, DAILY_STATE_LABELS[k])).join(''),

      table: { head: ['Item', 'Done', 'Partly', 'Missed'], rows: rows.map((r) => [escapeHtml(r.name), String(r.done), String(r.part), String(r.miss)]) },
    };
  }

  /* Body */

  // A tracker's readings in display units, one per day (the last one logged that day).
  function trackerPoints(t) {
    const byDate = {};
    measurementsFor(t.id).filter((m) => m.value != null).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id)).forEach((m) => { byDate[m.date] = m; });
    return Object.keys(byDate).sort().map((d) => ({ date: d, value: Number(trackerDisplayFromCanonical(t, byDate[d].value)) }));
  }
  const trackerFmt = (t) => (v) => `${round(v, t.unitKind === 'length' ? 2 : 1)}${trackerUnitLabel(t) ? ` ${trackerUnitLabel(t)}` : ''}`;
  const trackerNoun = (t) => (t.id === BODY_WEIGHT_TRACKER_ID ? ['weigh-in', 'weigh-ins'] : t.unitKind === 'hours' ? ['night', 'nights'] : ['entry', 'entries']);
  const SLEEP_BAND = { lo: 7, hi: 9 };

  // The trend pieces a Body chart and its tiles share: points in range, the 7-day average
  // (daily trackers only), the change over the range and the pace toward the goal.
  function trackerTrend(t) {
    const all = trackerPoints(t);
    const from = bodyFrom(t);
    const pts = all.filter((p) => p.date >= from && p.date <= todayISO());
    const daily = t.unitKind !== 'length' && window.FitCalc.loggingRhythm(all.map((p) => p.date)) === 'day';
    const avg = daily ? window.FitCalc.trailingAverage(all, 7).filter((p) => p.date >= from && p.date <= todayISO()) : pts;
    const goal = t.goal != null ? Number(trackerDisplayFromCanonical(t, t.goal)) : null;
    const last = avg.length ? avg[avg.length - 1].value : null;
    const recent = all.filter((p) => p.date >= addDays(todayISO(), -27));
    const trend = window.FitCalc.linearTrend(recent);
    let weeksToGoal = null;
    if (trend && goal != null && last != null && Math.abs(trend.slope) > 1e-6) {
      const days = (goal - last) / trend.slope;
      if (days > 0) weeksToGoal = days / 7;
    }
    const reached = goal != null && last != null && (t.direction === 'down' ? last <= goal : last >= goal);
    return { all, pts, avg, daily, goal, last, trend, weeksToGoal: reached ? null : weeksToGoal, reached };
  }

  function sleepColumnsCard(t, base) {
    const all = trackerPoints(t);
    const from = bodyFrom(t);
    const byDate = Object.fromEntries(all.map((p) => [p.date, p.value]));
    const fmt = trackerFmt(t);
    const isSleep = t.kind === 'sleep';
    const goal = t.goal != null ? Number(t.goal) : null;
    const inRange = all.filter((p) => p.date >= from && p.date <= todayISO());
    const avgAll = mean(inRange.map((p) => p.value));
    const under = inRange.filter((p) => p.value < SLEEP_BAND.lo).length;
    let bars;
    let table;
    let first;
    if (rangeIsDaily()) {
      const dates = daysBetween(from, todayISO());
      const lastLogged = inRange.length ? inRange[inRange.length - 1].date : null;
      bars = dates.map((d) => ({ value: byDate[d] || 0, tone: d === lastLogged ? 'now' : '', label: d === lastLogged ? round(byDate[d], 1) : '', tip: byDate[d] != null ? { title: dayTitle(d), rows: [[t.name, fmt(byDate[d])]] } : { title: dayTitle(d), rows: [['', 'Nothing logged']] } }));
      first = chartDay(dates[0]);
      table = { head: ['Date', 'Hours'], rows: inRange.map((p) => [fmtDateShort(p.date), fmt(p.value)]) };
    } else {
      const weeks =
        chartRange() === 'all'
          ? Array.from({ length: 1 + Math.round(dayGap(weekOf(from), weekOf(todayISO())) / 7) }, (_, i) => addDays(weekOf(from), i * 7))
          : rangeWeeks();
      const avgs = weeks.map((w) => mean(inRange.filter((p) => weekOf(p.date) === w).map((p) => p.value)));
      bars = weeks.map((w, i) => ({ value: avgs[i] || 0, tone: i === weeks.length - 1 ? 'now' : '', tip: { title: i === weeks.length - 1 ? 'This week, so far' : `Week of ${chartDay(w)}`, rows: [[avgs[i] != null ? 'a night on average' : '', avgs[i] != null ? fmt(avgs[i]) : 'Nothing logged']] } }));
      first = chartDay(weeks[0]);
      table = { head: ['Week of', 'Average'], rows: weeks.map((w, i) => [weekLabel(w), avgs[i] != null ? fmt(avgs[i]) : '—']) };
    }
    return {
      ...base,
      sub: avgAll != null ? `${round(avgAll, 1)} hr average${isSleep ? `, ${under} of ${plural(inRange.length, 'night')} under 7 hr` : ''}` : '',
      plot: Charts.columns(bars, {
        height: 124, max: Math.max(10, Charts.niceMax(Math.max(...bars.map((b) => b.value), goal || 0))), goal: isSleep ? null : goal,
        band: isSleep ? { ...SLEEP_BAND, text: '7–9 hr guideline for adults' } : null,
        first, last: rangeIsDaily() ? 'Last night' : 'This week', label: `${t.name} over ${rangeInfo()[3]}${avgAll != null ? `, ${round(avgAll, 1)} hours on average` : ''}`,
      }),
      legend: isSleep ? keyItem('sw band', '7–9 hr guideline') : '',
      table,
    };
  }

  function trackerChartCard(t, { withEstimate = false, open, goalText = true } = {}) {
    const base = { id: `trk-${t.id}`, name: escapeHtml(t.name), open };
    const [one, many] = trackerNoun(t);
    const all = trackerPoints(t);
    const need = t.unitKind === 'hours' ? 1 : t.unitKind === 'length' ? 2 : 3;
    if (all.length < need) return { ...base, empty: { text: `Log ${need} ${need === 1 ? one : many} to see a trend.`, have: all.length, need } };
    if (t.unitKind === 'hours') return sleepColumnsCard(t, base);
    const tr = trackerTrend(t);
    const fmt = trackerFmt(t);
    const unit = trackerUnitLabel(t);
    if (tr.pts.length < 2) {
      const last = all[all.length - 1];
      return { ...base, sub: `Last ${fmt(last.value)} on ${chartDay(last.date)}`, empty: { text: `Fewer than 2 ${many} in ${rangeInfo()[4]}. Try a longer range.` } };
    }
    const vals = [...tr.pts, ...tr.avg].map((p) => p.value);
    const tape = t.unitKind === 'length';
    const goalOn = tr.goal != null && (tape || goalFits(tr.goal, vals));
    const change = tr.avg[tr.avg.length - 1].value - tr.avg[0].value;
    const span =
      chartRange() === 'all'
        ? 'since ' + fmtDateShort(tr.avg[0].date)
        : tr.avg[0].date > addDays(bodyFrom(t), 7)
          ? `since ${chartDay(tr.avg[0].date)}`
          : `in ${rangeInfo()[3]}`;
    const subs = [Math.abs(change) < 0.05 ? `Steady ${span}` : `${change < 0 ? 'Down' : 'Up'} ${round(Math.abs(change), 1)}${unit ? ` ${unit}` : ''} ${span}`];
    if (tr.goal != null && goalText) subs.push(tr.reached ? 'goal reached' : `${round(Math.abs(tr.goal - tr.last), 1)}${unit ? ` ${unit}` : ''} to goal${goalOn ? '' : ` (${tr.goal > tr.last ? 'above' : 'below'})`}`);
    let estimate = null;
    if (withEstimate && !(tape&&tr.pts.length<=5) && tr.weeksToGoal != null && goalOn) {
      const lastDate = tr.avg[tr.avg.length - 1].date;
      const ext = Math.max(1, Math.min(tr.weeksToGoal * 7, dayGap(bodyFrom(t),todayISO()) * 0.25));
      estimate = [{ date: lastDate, value: tr.last }, { date: addDays(lastDate, Math.round(ext)), value: tr.last + tr.trend.slope * Math.round(ext) }];
    }
    const avgByDate = Object.fromEntries(tr.avg.map((p) => [p.date, p.value]));
    const dotNoun = many[0].toUpperCase() + many.slice(1);
    return {
      ...base,
      sub: subs.join(', '),
      plot: Charts.line({
        from: bodyFrom(t), to: todayISO(), dots: tr.pts, gapDays:t.id===BODY_WEIGHT_TRACKER_ID?30:null,
        byVisit:tape&&tr.pts.length<=5, dateYears:true, avg: tr.daily ? tr.avg : null, connect: !tr.daily,
        goal: goalOn ? tr.goal : null, goalText: goalOn ? `Goal ${round(tr.goal,tape?2:1)}` : '', estimate,
        tipRows: (d) => {
          const p = tr.pts.find((q) => q.date === d);
          const rows = p ? [[one, fmt(p.value), 'dot']] : [];
          if (tr.daily && avgByDate[d] != null) rows.push(['7-day average', fmt(avgByDate[d]), 'line']);
          return rows;
        },
        label: `${t.name} over ${rangeInfo()[3]}: ${subs.join(', ')}`,
      }),
      legend: tr.daily
        ? [keyItem('dt', dotNoun), keyItem('ln', '7-day average'), estimate ? keyItem('ln est', 'Estimate') : ''].join('')
        : estimate ? keyItem('ln est', 'Estimate') : '',
      table: { head: tr.daily ? ['Date', dotNoun, '7-day avg'] : ['Date', dotNoun], rows: tr.pts.map((p) => (tr.daily ? [fmtDateShort(p.date), fmt(p.value), fmt(avgByDate[p.date])] : [fmtDateShort(p.date), fmt(p.value)])) },
      note: tape&&tr.pts.length<=5?'Each point is a visit. Time between visits varies.':estimate && tr.weeksToGoal <= 104 ? `Estimate: about ${new Date(addDays(todayISO(), Math.round(tr.weeksToGoal * 7)) + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' })} at the pace of the last 4 weeks.` : '',
    };
  }

  function trackerTiles(t) {
    const fmt = trackerFmt(t);
    const unit = trackerUnitLabel(t);
    const from = bodyFrom(t);
    if (t.unitKind === 'hours') {
      const pts = trackerPoints(t).filter((p) => p.date >= from && p.date <= todayISO());
      if (!pts.length) return [];
      const tiles = [{ value: round(mean(pts.map((p) => p.value)), 1), unit, label: 'Average' }];
      if (t.kind === 'sleep') tiles.push({ value: `${pts.filter((p) => p.value < SLEEP_BAND.lo).length}`, label: 'Nights under 7 hr' });
      tiles.push({ value: round(pts[pts.length - 1].value, 1), unit, label: `Last, ${chartDay(pts[pts.length - 1].date)}` });
      return tiles;
    }
    const tr = trackerTrend(t);
    if (!tr.pts.length) return [];
    // With under three readings the average is just the reading again, which the headline shows.
    const tiles = tr.pts.length < 3 ? [] : [{ value: round(tr.last, 1), unit, label: tr.daily ? '7-day average' : 'Latest' }];
    if (tr.trend) tiles.push({ value: signed(tr.trend.slope * 7), unit, label: 'a week, last 4 weeks' });
    if (tr.goal != null) {
      if (tr.reached) tiles.push({ value: fmt(tr.goal), label: 'Goal reached' });
      else if (tr.weeksToGoal != null && tr.weeksToGoal <= 104) tiles.push({ value: `~${Math.max(1, Math.round(tr.weeksToGoal))}`, unit: 'wk', label: 'to goal at this pace' });
      else tiles.push({ value: round(Math.abs(tr.goal - tr.last), 1), unit, label: 'to goal' });
    }
    return tiles;
  }

  function bodyOverviewCard() {
    if (!domainTracked('measurements')) return null;
    const trackers = activeTrackers();
    if (!trackers.length) return null;
    const t = trackers.find((x) => x.id === BODY_WEIGHT_TRACKER_ID && measurementsFor(x.id).length)
      || trackers.find((x) => measurementsFor(x.id).length) || trackers[0];
    const card = trackerChartCard(t, { open: () => openBodyCharts(t.id) });
    const sub = t.id === BODY_WEIGHT_TRACKER_ID || !card.sub ? card.sub : `${escapeHtml(t.name)}: ${card.sub.charAt(0).toLowerCase()}${card.sub.slice(1)}`;
    return { ...card, id: 'body', name: 'Body', icon: itemIconHtml('scale'), sub };
  }

  function bodyNoteHtml(t) {
    if (t.unitKind === 'hours') return '';
    const parts = [];
    if (trackerTrend(t).daily) parts.push('Dots are single readings; the line is the 7-day average, so one odd day does not move it.');
    if (t.goal != null) parts.push('The estimate only shows when the last 4 weeks move toward the goal.');
    return parts.length ? `<p class="cc-note">${parts.join(' ')}</p>` : '';
  }

  // With one tracker there is nothing to list, so Details goes straight to its page.
  function openBodyCharts() {
    const trackers = activeTrackers();
    if (trackers.length === 1) { openTrackerDetail(trackers[0].id); return; }
    openModal(`
      <div class="modal-title-row"><h2 class="title-with-icon">${itemIconHtml('scale')}Body</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="chart-sheet" id="bodyAreaList">${trackers.length ? areaListHtml('Trackers', trackers.map((t) => {
        const latest = latestMeasurement(t.id);
        return { id: t.id, icon: trackerIconHtml(t, true), name: escapeHtml(t.name), value: latest ? fmtTrackerValue(t, latest.value) : '', sub: latest ? `Last ${chartDay(latest.date)}` : 'No entries yet' };
      })) : '<div class="empty-state"><p>Add a tracker in Manage, Body, and it shows up here.</p></div>'}</div>`, { tall: true });
    wireAreaList(document.getElementById('bodyAreaList'), (id) => openTrackerDetail(id, { label: 'Body', run: openBodyCharts }));
  }

  /* Water */

  function waterByDate() {
    const out = {};
    state.waterEntries.forEach((w) => { out[w.date] = (out[w.date] || 0) + w.amountMl; });
    return out;
  }
  const waterShown = (ml) => round(Units.mlToDisplay(ml), state.settings.volumeUnit === 'mL' ? 0 : 1);

  // The average over the full days with water logged in the range. Today is still filling up.
  function waterRangeAverage(byDate) {
    return mean(daysBetween(rangeFrom(), addDays(todayISO(), -1)).filter((d) => byDate[d]).map((d) => byDate[d]));
  }

  function waterOverviewCard() {
    if (!domainTracked('water')) return null;
    const base = { id: 'water', icon: itemIconHtml('droplets'), name: 'Water' };
    const byDate = waterByDate();
    if (!Object.keys(byDate).length) return { ...base, empty: { text: 'Log water and your weeks show up here.' } };
    const goal = state.water.goalMl;
    const weeks = rangeWeeks();
    const unit = Units.volumeUnitLabel();
    // A week's bar is its average over the days with water logged, today included.
    const rows = weeks.map((w) => {
      const days = daysBetween(w, addDays(w, 6)).filter((d) => d <= todayISO() && byDate[d]);
      return { week: w, logged: days.length, avg: mean(days.map((d) => byDate[d])) };
    });
    const avg = waterRangeAverage(byDate);
    const last = rows.length - 1;
    return {
      ...base,
      sub: avg != null ? `Average ${fmtVolume(avg)} a day` : `${fmtVolume(byDate[todayISO()] || 0)} today so far`,
      plot: Charts.columns(rows.map((r, i) => ({
        value: r.avg ? waterShown(r.avg) : 0, tone: i === last ? 'now' : '',
        tip: { title: i === last ? 'This week, so far' : `Week of ${chartDay(r.week)}`, rows: [['a day on average', r.avg ? fmtVolume(r.avg) : 'Nothing logged'], ['days logged', String(r.logged)]] },
      })), { height: 110, goal: goal ? waterShown(goal) : null, goalText: goal ? String(Math.round(waterShown(goal))) : '', first: chartDay(weeks[0]), last: 'This week, so far', label: `Average water a day, by week, over ${rangeInfo()[3]}${goal ? `, against a goal of ${fmtVolume(goal)}` : ''}` }),
      legend: goal ? keyItem('ln goal', `Goal ${fmtVolume(goal)} a day`) : '',
      table: { head: ['Week of', `Average a day, ${unit}`, 'Days logged'], rows: rows.map((r, i) => [weekLabel(r.week), r.avg ? `${waterShown(r.avg)}${i === last ? ' so far' : ''}` : '-', String(r.logged)]) },
    };
  }

  /* Food */

  function foodCaloriesByDate() {
    const out = {};
    state.food.entries.forEach((e) => { if (e.calories != null) out[e.date] = (out[e.date] || 0) + e.calories; });
    return out;
  }
  const calorieTarget = () => (macroGoalInfo('calories').enabled && macroGoalInfo('calories').goal ? macroGoalInfo('calories').goal : null);
  const onTarget = (kcal, target) => Math.abs(kcal - target) <= target * 0.1;

  // Full days are days before today with calories logged.
  function foodRangeStats() {
    const byDate = foodCaloriesByDate();
    const target = calorieTarget();
    const full = daysBetween(rangeFrom(), addDays(todayISO(), -1)).filter((d) => byDate[d] != null);
    return { byDate, target, full, avg: mean(full.map((d) => byDate[d])), onTarget: target ? full.filter((d) => onTarget(byDate[d], target)).length : null };
  }

  function caloriesCard(open) {
    const base = { id: open ? 'food' : 'food-cal', icon: open ? itemIconHtml('apple') : '', name: open ? 'Food' : 'Calories', open };
    const st = foodRangeStats();
    const fullEver = Object.keys(st.byDate).filter((d) => d < todayISO()).length;
    if (fullEver < 7) return { ...base, empty: { text: 'Log 7 full days to see a trend.', have: fullEver, need: 7 } };
    const { byDate, target, full } = st;
    const over = (kcal) => target && kcal > target * 1.1;
    const today = byDate[todayISO()];
    let bars;
    let first;
    let table;
    if (rangeIsDaily()) {
      const dates = daysBetween(rangeFrom(), todayISO());
      bars = dates.map((d) => {
        const v = byDate[d] || 0;
        const isToday = d === todayISO();
        const rows = v ? [['cal', `${fmtInt(v)}${isToday ? ' so far' : ''}`]] : [['', 'Nothing logged']];
        if (v && target && !isToday) rows.push(['', onTarget(v, target) ? 'On target' : over(v) ? 'Over by 10%+' : 'Under by 10%+']);
        return { value: v, tone: isToday ? 'open' : over(v) ? 'over' : '', tip: { title: dayTitle(d), rows } };
      });
      first = chartDay(dates[0]);
      table = { head: target ? ['Date', 'cal', 'Target'] : ['Date', 'cal'], rows: dates.filter((d) => byDate[d] != null).map((d) => {
        const row = [dayTitle(d), `${fmtInt(byDate[d])}${d === todayISO() ? ' so far' : ''}`];
        if (target) row.push(d === todayISO() ? '—' : onTarget(byDate[d], target) ? 'On' : over(byDate[d]) ? 'Over' : 'Under');
        return row;
      }) };
    } else {
      const weeks = rangeWeeks();
      const avgs = weeks.map((w) => mean(full.filter((d) => weekOf(d) === w).map((d) => byDate[d])));
      bars = weeks.map((w, i) => ({ value: avgs[i] || 0, tone: i === weeks.length - 1 ? 'now' : avgs[i] && over(avgs[i]) ? 'over' : '', tip: { title: i === weeks.length - 1 ? 'This week, so far' : `Week of ${chartDay(w)}`, rows: [['cal a day', avgs[i] ? fmtInt(avgs[i]) : '—']] } }));
      first = chartDay(weeks[0]);
      table = { head: ['Week of', 'cal a day'], rows: weeks.map((w, i) => [weekLabel(w), avgs[i] ? fmtInt(avgs[i]) : '—']) };
    }
    return {
      ...base,
      sub: target ? `On target ${st.onTarget} of the last ${plural(full.length, 'full day')}` : st.avg != null ? `${fmtInt(st.avg)} cal a day on full days` : 'No full days in this range',
      plot: Charts.columns(bars, { height: 120, goal: target, goalText: target ? fmtInt(target) : '', first, last: rangeIsDaily() ? 'Today' : 'This week', label: `Calories ${rangeIsDaily() ? 'per day' : 'per day, weekly average'} over ${rangeInfo()[3]}${target ? `, target ${fmtInt(target)}, on target ${st.onTarget} of ${full.length} full days` : ''}` }),
      legend: [
        target ? keyItem('ln goal', `Target ${fmtInt(target)}`) : '',
        bars.some((x) => x.tone === 'over') ? `<span><i class="sw over"></i>${ALERT_ICON_SVG}Over by 10%+</span>` : '',
        rangeIsDaily() && today ? keyItem('sw open', `Today, ${fmtInt(today)} so far`) : '',
      ].join(''),
      table,
    };
  }

  // Protein per full day against its goal, in the Food color.
  function proteinCard() {
    if (!macroTracked('protein')) return null;
    const byDate = {};
    state.food.entries.forEach((e) => { if (e.protein != null) byDate[e.date] = (byDate[e.date] || 0) + e.protein; });
    const pts = daysBetween(rangeFrom(), addDays(todayISO(), -1)).filter((d) => byDate[d] != null).map((d) => ({ date: d, value: byDate[d] }));
    if (pts.length < 2) return null;
    const pg = macroGoalInfo('protein');
    const goal = pg.goal || null;
    const avg = mean(pts.map((p) => p.value));
    const week = window.FitCalc.trailingAverage(pts, 7);
    const weekBy = Object.fromEntries(week.map((p) => [p.date, p.value]));
    const hit = goal ? pts.filter((p) => p.value >= goal).length : 0;
    return {
      id: 'protein', name: 'Protein',
      sub: goal ? `Goal hit on ${hit} of ${plural(pts.length, 'day')}, average ${Math.round(avg)}g` : `Average ${Math.round(avg)}g a day`,
      plot: `<div class="is-food">${Charts.line({
        from: rangeFrom(), to: todayISO(), dots: pts, avg: week, goal, goalText: goal ? `Goal ${Math.round(goal)}g` : '', height: 116, format: (v) => String(Math.round(v)),
        tipRows: (d) => [['protein', `${Math.round(byDate[d])}g`, 'dot food'], ['7-day average', `${Math.round(weekBy[d])}g`, 'line food']],
        label: `Protein per full day over ${rangeInfo()[3]}, average ${Math.round(avg)} grams`,
      })}</div>`,
      legend: keyItem('dt food', 'Days') + keyItem('ln food', '7-day average'),
      table: { head: ['Date', 'Protein', '7-day avg'], rows: pts.map((p) => [chartDay(p.date), `${Math.round(p.value)}g`, `${Math.round(weekBy[p.date])}g`]) },
    };
  }

  // Share of calories from protein, carbs and fat over the last 7 days with any of them logged.
  function macroSplitCard() {
    if (!['protein', 'carbs', 'fat'].every(macroTracked)) return null;
    const sums = { protein: 0, carbs: 0, fat: 0 };
    const days = new Set();
    state.food.entries.forEach((e) => {
      if (e.date >= todayISO() || e.date < addDays(todayISO(), -7)) return;
      ['protein', 'carbs', 'fat'].forEach((k) => { if (e[k] != null) { sums[k] += e[k]; days.add(e.date); } });
    });
    if (!days.size) return null;
    const kcal = { protein: sums.protein * 4, carbs: sums.carbs * 4, fat: sums.fat * 9 };
    const total = kcal.protein + kcal.carbs + kcal.fat;
    if (!total) return null;
    const parts = ['protein', 'carbs', 'fat'].map((k, i) => ({ k, label: MACRO_LABELS[k], pct: Math.round((kcal[k] / total) * 100), g: sums[k] / days.size, cls: `m${i + 1}` }));
    return {
      id: 'macros', name: 'Where calories came from', sub: `Last 7 days, ${plural(days.size, 'day')} logged`,
      plot: `<div class="split-bar" role="img" aria-label="${parts.map((p) => `${p.label} ${p.pct}%`).join(', ')}">${parts.map((p) => `<span class="${p.cls}" style="flex:${Math.max(p.pct, 1)} 1 0"></span>`).join('')}</div>
        <div class="split-key">${parts.map((p) => `<div><span class="split-name"><i class="sw ${p.cls}"></i>${p.label}</span><b>${p.pct}%</b><span class="muted-text">${Math.round(p.g)}g a day</span></div>`).join('')}</div>`,
      table: { head: ['Macro', 'g a day', 'Share'], rows: parts.map((p) => [p.label, String(Math.round(p.g)), `${p.pct}%`]) },
    };
  }

  function openFoodCharts() {
    openChartSheet('Food', itemIconHtml('apple'), (body) => {
      const cards = [];
      let html = '';
      const cal = caloriesCard();
      cal.range = true;
      cards.push(cal);
      html += chartCardHtml(cal);
      const st = foodRangeStats();
      if (!cal.empty && st.full.length) {
        html += kpiRowHtml([
          st.target ? { value: `${st.onTarget} of ${st.full.length}`, label: 'Days on target (within 10%)' } : null,
          { value: fmtInt(st.avg), label: 'Average cal, full days' },
        ].filter(Boolean));
      }
      [proteinCard(), macroSplitCard()].filter(Boolean).forEach((c) => { cards.push(c); html += chartCardHtml(c); });
      body.innerHTML = `${html}<p class="cc-note">A day counts once it is over. Days with nothing logged are left out of averages rather than counted as zero.</p>`;
      wireChartCards(body, cards);
    });
  }

  /* Overview and sheets */

  // A card's inner width inside `el`, or inside the page when `el` is not laid out yet.
  function chartWidthIn(el) {
    const outer = el && el.clientWidth ? el.clientWidth : document.getElementById('main').clientWidth - 40;
    return outer - 34;
  }

  // An area that is on but has had no entry for QUIET_DAYS stops taking a full card and a
  // tile on Charts, and its Home tile steps aside too. It comes back with the next entry.
  const QUIET_DAYS = 14;
  const QUIET_AREAS = {
    workout: { name: 'Workout', setting: 'trackWorkout', log: 'workout', dates: () => state.entries.filter((e) => !isDailyEntry(e)).map((e) => e.date) },
    daily: { name: 'Routine', setting: 'trackHabits', log: 'daily', dates: () => state.entries.filter(isDailyEntry).map((e) => e.date) },
    body: { name: 'Body', setting: 'trackMeasurements', log: 'measurements', dates: () => state.measurements.map((m) => m.date) },
    water: { name: 'Water', setting: 'trackWater', log: 'water', dates: () => state.waterEntries.map((w) => w.date) },
    food: { name: 'Food', setting: 'trackFood', log: 'food', dates: () => state.food.entries.map((f) => f.date) },
  };
  // Card id -> days since the last entry, for areas that have gone quiet. Never-used areas
  // keep their normal empty card, which explains what will show.
  function quietAreas() {
    const out = {};
    Object.keys(QUIET_AREAS).forEach((id) => {
      const last = QUIET_AREAS[id].dates().reduce((m, d) => (d > m ? d : m), '');
      if (last && dayGap(last, todayISO()) >= QUIET_DAYS) out[id] = dayGap(last, todayISO());
    });
    return out;
  }
  function quietCardHtml(c, days) {
    const area = QUIET_AREAS[c.id];
    return `<div class="card chart-card is-quiet" data-chart-card="${c.id}">
      <div class="cc-head">${c.icon || ''}<div class="cc-titles"><div class="cc-name">${c.name}</div><div class="cc-sub">Nothing logged in ${days} days</div></div></div>
      <div class="btn-row"><button type="button" class="btn btn-secondary btn-sm" data-quiet-log="${area.log}">Log</button><button type="button" class="btn btn-secondary btn-sm" data-quiet-off="${c.id}">Turn off</button></div>
    </div>`;
  }

  // Measurements start folded: they change every few months, the trackers above every day.
  const foldedBody = new Set(['measure']),
    bodySelection = {};
  // Today's food or water card at the top of its Charts tab.
  function todayHtml(kind) {
    if (kind === 'food') return domainTracked('food') ? '<div id="nutritionToday"></div>' : '';
    const { total, pct } = waterProgressPct(todayISO()),
      goal = state.water.goalMl;
    return `<div id="waterToday"><div class="section-head"><h2>Water today</h2>
      <button type="button" class="icon-btn icon-btn-sm" id="homeWaterPencil" aria-label="Edit water goal">${EDIT_ICON_SVG}</button></div>
      <div class="card"><div class="water-row"><strong>${fmtVolume(total)}${goal ? ' / ' + fmtVolume(goal) : ''}</strong>
        <button class="link-btn" id="chartLogWater">+ Log water</button></div>
      ${goal ? glanceMeter(pct, total >= goal ? ' is-complete' : '') : ''}
      <div class="quick-chips">${state.water.cups.map((c) => `<button class="quick-chip" data-cup-id="${c.id}">${uiIcon('plus')}<span>${escapeHtml(c.name)} · ${fmtVolume(c.amountMl)}</span></button>`).join('')}</div></div></div>`;
  }

  // BMI moves only with weight, so it gets a level bar instead of a second trend line. Built
  // like the strength ladder: the four CDC adult bands to scale on a 15 to 40 bar, a pointer
  // above at today's BMI and, under it, the range you have been in.
  const BMI_SCALE = { min: 15, max: 40 };
  function bmiBarHtml(value, adult, history, own) {
    const at = (v) => round((100 * (Math.min(Math.max(v, BMI_SCALE.min), BMI_SCALE.max) - BMI_SCALE.min)) / (BMI_SCALE.max - BMI_SCALE.min), 2);
    const bands = adult
      ? BMI_CATEGORIES.map((c, i) => {
          const lo = i ? BMI_CATEGORIES[i - 1].max : BMI_SCALE.min,
            hi = Math.min(c.max, BMI_SCALE.max);
          const here = (!i || value >= BMI_CATEGORIES[i - 1].max) && value < c.max;
          return `<i class="${BMI_CATEGORY_CLASS[c.label]}${here ? ' is-here' : ''}" style="width:${round(at(hi) - at(lo), 2)}%"></i>`;
        }).join('')
      : '<i style="width:100%"></i>';
    const ticks = adult ? BMI_CATEGORIES.slice(0, -1).map((c) => `<span style="left:${at(c.max)}%">${c.max}</span>`).join('') : '';
    const range =
      history && history.max - history.min >= 0.1
        ? `<span class="bmi-range" style="left:${at(history.min)}%;width:${round(at(history.max) - at(history.min), 2)}%"></span>`
        : '';
    const data = own ? ` data-weight-lb="${own.weightLb}" data-height-cm="${own.heightCm}"` : '';
    return `<div class="bmi-bar"${data} tabindex="0" role="img" aria-label="BMI ${value}. Press and slide along the bar, or use the arrow keys, to read any point."><span class="bmi-pointer" style="left:${at(value)}%"></span><span class="bmi-bands">${bands}</span>${range}<span class="bmi-ticks">${ticks}</span><span class="bmi-hair" hidden></span><div class="chart-tip" aria-live="polite" hidden></div></div>`;
  }

  // Press and slide on a BMI bar, or focus it and use the arrow keys: the BMI under the finger,
  // its range and the weight it means at your height. It snaps to today's mark, your lowest
  // and highest, and the edges between ranges.
  const bmiRead = { bar: null, bmi: null };
  // The bar's weight and height: a calculator's own, else today's weight at your height.
  function bmiBase(bar) {
    if (bar.dataset.heightCm) return { weightLb: Number(bar.dataset.weightLb), h: Number(bar.dataset.heightCm) / 100, own: true };
    const latest = latestMeasurement(BODY_WEIGHT_TRACKER_ID);
    return { weightLb: latest ? latest.value : null, h: state.profile.heightCm / 100, own: false };
  }
  function bmiReadout(bar, raw, snap = true) {
    const { weightLb, h, own } = bmiBase(bar);
    if (!weightLb || !h) return;
    const today = (weightLb * LB_PER_KG) / (h * h);
    const hist = own ? null : bmiHistory();
    const marks = [[today, own ? 'This weight' : 'Today']];
    if (hist) marks.push([hist.min, `Your lowest, ${fmtDateShort(hist.minDate)}`], [hist.max, `Your highest, ${fmtDateShort(hist.maxDate)}`]);
    BMI_CATEGORIES.slice(0, -1).forEach((c, i) => marks.push([c.max, `${BMI_CATEGORIES[i + 1].label} starts`]));
    const near = marks.filter(([v]) => Math.abs(v - raw) <= (snap ? 0.3 : 0.05)).sort((a, b) => Math.abs(a[0] - raw) - Math.abs(b[0] - raw))[0];
    const bmi = Math.min(BMI_SCALE.max, Math.max(BMI_SCALE.min, near ? near[0] : Math.round(raw * 10) / 10));
    bmiRead.bar = bar;
    bmiRead.bmi = bmi;
    const lb = bmi * h * h / LB_PER_KG;
    const diff = Math.round(lb - weightLb);
    const adult = !(state.profile.age != null && state.profile.age < 20);
    const title = `BMI ${round(bmi, 1).toFixed(1)} · ${near ? near[1] : adult ? bmiCategory(bmi) : 'At your height'}`;
    const rows = [[fmtWeight(Math.round(lb)), own ? 'at this height' : 'at your height']];
    if (!near || near[0] !== today) rows.push([diff ? `${diff > 0 ? '+' : '−'}${fmtWeight(Math.abs(diff))}` : 'Same', own ? 'from this weight' : 'as today']);
    const tip = bar.querySelector('.chart-tip');
    tip.innerHTML = `<b>${escapeHtml(title)}</b>${rows.map(([v, n]) => `<span class="tip-row"><span class="tip-v">${v}</span> <span class="tip-n">${n}</span></span>`).join('')}`;
    tip.hidden = false;
    const x = ((bmi - BMI_SCALE.min) / (BMI_SCALE.max - BMI_SCALE.min)) * bar.clientWidth;
    const hair = bar.querySelector('.bmi-hair');
    hair.hidden = false;
    hair.style.left = `${x}px`;
    tip.style.left = `${Math.max(0, Math.min(bar.clientWidth - tip.offsetWidth, x - tip.offsetWidth / 2))}px`;
  }
  function bmiHide() {
    if (!bmiRead.bar) return;
    bmiRead.bar.querySelector('.chart-tip').hidden = true;
    bmiRead.bar.querySelector('.bmi-hair').hidden = true;
    bmiRead.bar = null;
  }
  function wireBmiBars() {
    const bmiAt = (bar, clientX) => {
      const r = bar.querySelector('.bmi-bands').getBoundingClientRect();
      return BMI_SCALE.min + ((clientX - r.left) / r.width) * (BMI_SCALE.max - BMI_SCALE.min);
    };
    let down = false;
    document.addEventListener('pointerdown', (e) => {
      const bar = e.target.closest('.bmi-bar');
      if (!bar) return;
      down = true;
      bmiReadout(bar, bmiAt(bar, e.clientX));
    });
    document.addEventListener('pointermove', (e) => {
      const bar = e.target.closest('.bmi-bar');
      if (bar && (down || e.pointerType === 'mouse')) bmiReadout(bar, bmiAt(bar, e.clientX));
      else if (!bar && e.pointerType === 'mouse' && !down) bmiHide();
    });
    const up = (e) => { down = false; if (e.pointerType !== 'mouse') bmiHide(); };
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    document.addEventListener('focusout', (e) => { if (e.target.closest && e.target.closest('.bmi-bar')) bmiHide(); });
    document.addEventListener('keydown', (e) => {
      const bar = e.target.closest && e.target.closest('.bmi-bar');
      if (!bar) return;
      if (e.key === 'Escape' && bmiRead.bar) { e.stopImmediatePropagation(); bmiHide(); return; }
      const step = { ArrowLeft: -0.1, ArrowRight: 0.1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const { weightLb, h } = bmiBase(bar);
      const from = bmiRead.bar === bar ? bmiRead.bmi : weightLb && h ? (weightLb * LB_PER_KG) / (h * h) : 22;
      bmiReadout(bar, Math.round((from + step) * 10) / 10, false);
    });
  }
  // Height in the length unit Profile shows it in.
  function heightText() {
    const cm = state.profile.heightCm;
    if (state.settings.lengthUnit === 'cm') return Math.round(cm) + ' cm';
    const inches = Math.round(cm / 2.54);
    return `${Math.floor(inches / 12)}′${inches % 12}″`;
  }
  // Lowest, highest and first BMI from every weigh-in, at today's height.
  function bmiHistory() {
    const h = state.profile.heightCm;
    const list = measurementsFor(BODY_WEIGHT_TRACKER_ID)
      .filter((m) => m.value > 0 && m.date <= todayISO())
      .sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
    if (!h || list.length < 2) return null;
    const bmi = (m) => S.bmiFromKgCm(m.value * LB_PER_KG, h);
    const values = list.map(bmi);
    const lo = values.indexOf(Math.min(...values)), hi = values.indexOf(Math.max(...values));
    return { start: values[0], startDate: list[0].date, min: values[lo], minDate: list[lo].date, max: values[hi], maxDate: list[hi].date };
  }
  function bmiCardHtml() {
    if (!shown('showWeightInsights')) return '';
    const bmi = weightInsights()?.bmi;
    const adult = !(state.profile.age != null && state.profile.age < 20);
    const history = bmi ? bmiHistory() : null;
    if (!bmi)
      return `<div class="card bmi-card"><div class="bmi-head"><div class="bmi-title">BMI</div>${calcBtnHtml('bmi')}</div><p class="muted-text">${state.profile.heightCm ? 'Log your weight to see your BMI.' : 'Your height is needed for BMI. <button type="button" class="link-btn" data-open-profile>Add your height</button>'}</p></div>`;
    const since = history ? new Date(history.startDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '';
    return `<div class="card bmi-card">
      <div class="bmi-head"><div><div class="bmi-title">BMI</div><div class="cc-sub">At ${heightText()}</div></div>${calcBtnHtml('bmi')}</div>
      <div class="bmi-now"><b>${bmi.value}</b>${adult ? `<span class="${BMI_CATEGORY_CLASS[bmi.category]}">${bmi.category}</span>` : ''}</div>
      ${bmiBarHtml(bmi.value, adult, history)}
      <div class="bmi-key"><span><i class="bmi-key-now"></i>Today</span>${history && history.max - history.min >= 0.1 ? `<span><i class="bmi-key-range"></i>Your range ${round(history.min, 1)}–${round(history.max, 1)} since ${since}</span>` : ''}</div>
      ${adult ? bmiRangesHtml(bmi.category) : '<p class="muted-text">Adult ranges start at age 20.</p>'}
    </div>`;
  }


  function inlineWeight(t, card) {
    // The headline already gives the latest weight and the distance to goal, so the tiles
    // keep only what it doesn't: the 7-day average, the weekly pace and the time to goal.
    const tiles = trackerTiles(t).filter((x) => x.label !== 'Latest' && x.label !== 'to goal' && x.label !== 'Goal reached');
    // The weekly pace says the same as "moving toward it / away", so it replaces those words.
    const pace = tiles.find((x) => x.label === 'a week, last 4 weeks');
    let headline = trackerHeadlineHtml(t);
    if (pace) {
      const said = headline.replace(/, moving (toward it|away)(?=<)/, `, ${pace.value} ${pace.unit || ''} a week`.replace(/\s+a week/, ' a week'));
      if (said !== headline) {
        headline = said;
        tiles.splice(tiles.indexOf(pace), 1);
      }
    }
    const records = trackerRecords(t).map((r) => ({ value: r.value, label: r.label + ' · ' + r.sub }));
    return `<div class="weight-summary">
        ${headline}
        ${kpiRowHtml(tiles)}
      </div>${chartCardHtml(card)}${bmiCardHtml()}
      <div class="weight-summary">
        ${kpiRowHtml(records)}
      </div>`;
  }
  function renderProgressGroups(wrap, cards, quiet) {
    byId('nutritionStore').append(byId('nutritionHead'), byId('nutritionWrap'));
    // The same five areas, names and icons as Log, History and Manage.
    const available = availableDomainCategories();
    byId('dashboardEmpty').hidden = !!available.length;
    byId('progressRange').innerHTML = available.length ? rangeMenuHtml() : '';
    if (!available.length) {
      wrap.replaceChildren();
      return;
    }
    // Names saved by v104 and earlier.
    const legacy = { Strength: 'workout', Activity: 'daily', Daily: 'daily', Routine: 'daily', Body: 'measurements', Nutrition: 'food' };
    const saved = legacy[state.settings.progressGroup] || state.settings.progressGroup;
    const current = available.some((c) => c.id === saved) ? saved : available[0].id;
    const goalTypes = { workout: ['lift', 'cardio'], daily: ['daily'], measurements: ['body'], water: [], food: ['food'] };
    const goals = collectGoals().filter(
      (g) => goalTypes[current].includes(g.type) && g.tracker?.id !== BODY_WEIGHT_TRACKER_ID && g.tracker?.unitKind !== 'length',
    );
    const allowed = { workout: ['workout', 'muscles', 'recovery'], daily: ['daily'], measurements: [], water: ['water'], food: ['food'] }[current];
    // No summary tiles here: each repeated the headline of the card under it.
    let content = `<div class="domain-tabs progress-tabs" role="radiogroup" aria-label="Chart area">${domainTabsHtml(available, current)}</div>`;
    if (current === 'water' || current === 'food') content += todayHtml(current);
    // Lift goals and the calorie target come from formulas, so their cards open the calculator.
    const goalCalc = current === 'workout' && goals.some((g) => g.type === 'lift' && g.ex.kind === 'weight') ? 'strength' : current === 'food' ? 'calories' : null;
    const goalList = () =>
      '<div class="card group-goals">' + cardGoalsHtml(goals, goalCalc).replace('<span>Goals</span>', '<span>' + DOMAIN_LABELS[current] + ' goals</span>') + '</div>';
    if (goals.length && current !== 'measurements') content += goalList();
    // The body maps wait for three workout days; one set on a map of every muscle says little.
    const liftDays = new Set(state.entries.filter((e) => { const ex = exerciseById(e.exerciseId); return ex && countsForMuscles(ex) && !isDailyEx(ex); }).map((e) => e.date)).size;
    const visible = cards.filter((c) => allowed.includes(c.id) && !((quiet.workout || liftDays < 3) && ['muscles', 'recovery'].includes(c.id)));
    if (current === 'food' || current === 'water') {
      content += '<div class="section-head"><h2>Trends</h2></div>';
      if (current === 'food')
        for (const extra of [proteinCard(), macroSplitCard()].filter(Boolean)) {
          cards.push(extra);
          visible.push(extra);
        }
    }
    content += visible.map((c) => (current !== 'food' && current !== 'water' && quiet[c.id] ? quietCardHtml(c, quiet[c.id]) : chartCardHtml(c))).join('');
    if (current === 'measurements') {
      content += bodySections(cards);
      if (goals.length) content += goalList();
    } else if (!visible.length && !goals.length) content += '<p class="muted-text">Log an entry to see progress.</p>';
    wrap.innerHTML = content;
    if (byId('bodyLabs')) labUI.render(byId('bodyLabs'));
    if (byId('nutritionToday')) {
      byId('nutritionToday').append(byId('nutritionHead'), byId('nutritionWrap'));
      renderNutrition();
    }
    if (byId('waterToday')) {
      byId('homeWaterPencil').onclick = openWaterGoalSheet;
      byId('chartLogWater').onclick = () => openLogCategory('water');
      wireCups(byId('waterToday'));
    }
    wrap.querySelectorAll('.progress-tabs [data-domain-cat]').forEach(
      (b) =>
        (b.onclick = () => {
          state.settings.progressGroup = b.dataset.domainCat;
          save();
          renderProgressCharts();
        }),
    );
    wrap.querySelectorAll('.group-goals [data-goal-i]').forEach((b) => (b.onclick = () => goals[Number(b.dataset.goalI)].open()));
    function redraw(id) {
      const top = wrap.querySelector('[data-body-group="' + id + '"]')?.getBoundingClientRect().top;
      renderProgressCharts();
      const el = wrap.querySelector('[data-body-group="' + id + '"]');
      if (el && top != null) window.scrollBy(0, el.getBoundingClientRect().top - Math.max(68, Math.min(top, 165)));
    }
    wrap.querySelectorAll('[data-body-group]').forEach(
      (b) =>
        (b.onclick = () => {
          const key = b.dataset.bodyGroup;
          if (foldedBody.has(key)) foldedBody.delete(key);
          else foldedBody.add(key);
          redraw(b.dataset.bodyGroup);
        }),
    );
    wrap.querySelectorAll('[data-body-select]').forEach(
      (b) =>
        (b.onclick = () => {
          const key = b.closest('.body-group').querySelector('[data-body-group]').dataset.bodyGroup;
          bodySelection[key] = b.dataset.bodySelect;
          redraw(key);
        }),
    );
    wrap.querySelectorAll('[data-body-batch]').forEach((b) => (b.onclick = () => openBatch()));
    wrap.querySelectorAll('[data-measure-range]').forEach(
      (b) =>
        (b.onclick = () => {
          measureRange = b.dataset.measureRange;
          redraw('measure');
        }),
    );
    wrap.querySelectorAll('[data-body-manage]').forEach((b) => (b.onclick = () => openManageCategory('measurements')));
    wrap.querySelectorAll('[data-body-log]').forEach(
      (b) =>
        (b.onclick = () => openBodyLog(b.dataset.bodyLog)),
    );
  }

  // Readings in the range as dots on a short line, for a Measurements row.
  function tapeSparkSvg(pts) {
    if (pts.length < 2) return '<span></span>';
    const vals = pts.map((p) => p.value),
      lo = Math.min(...vals),
      hi = Math.max(...vals);
    const xy = pts.map((p, i) => [round(4 + (i * 56) / (pts.length - 1), 1), round(20 - ((p.value - lo) / (hi - lo || 1)) * 16, 1)]);
    return `<svg class="tape-spark" viewBox="0 0 64 24" aria-hidden="true"><polyline points="${xy.map((p) => p.join(',')).join(' ')}"></polyline>${xy.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2"></circle>`).join('')}</svg>`;
  }
  function bodySections(cards) {
    const trackers = activeTrackers();
    const groups = [
      ['weight', 'Weight', 'scale', trackers.filter((t) => t.id === BODY_WEIGHT_TRACKER_ID)],
      ['sleep', 'Sleep', 'moon', trackers.filter((t) => t.kind === 'sleep')],
      [
        'other',
        'Other trackers',
        'gauge',
        trackers.filter((t) => t.id !== BODY_WEIGHT_TRACKER_ID && t.kind !== 'sleep' && t.unitKind !== 'length'),
      ],
      ['measure', 'Measurements', 'ruler', trackers.filter((t) => t.unitKind === 'length')],
    ];
    return (
      groups
        .filter(([key, , , list]) => list.length || key === 'measure')
        .map(([key, title, icon, list]) => {
          // An empty Measurements group stays open, so its one action is in sight.
          const open = !foldedBody.has(key) || (key === 'measure' && !list.length);
          const selected = list.find((t) => t.id === bodySelection[key]) || list[0];
          const last = list
            .map((t) => latestMeasurement(t.id))
            .filter(Boolean)
            .sort((a, b) => b.date.localeCompare(a.date))[0];
          const subtitle =
            open && key === 'weight'
              ? last
                ? 'Last logged ' + chartDay(last.date)
                : 'No entries'
              : (key === 'measure' || key === 'other'
                  ? (list.length ? plural(list.length, 'tracker') : 'Waist, arms and more')
                  : last
                    ? fmtTrackerValue(selected, last.value)
                    : 'No entries') + (last ? ' · ' + chartDay(last.date) : '');
          let body = '';
          if (open && selected) {
            // Weight states its goal once, in the headline above the chart.
            const card = trackerChartCard(selected, {
              withEstimate: true,
              goalText: key !== 'weight',
              open: key === 'weight' ? null : () => openTrackerDetail(selected.id),
            });
            cards.push(card);
            body += key === 'weight' ? inlineWeight(selected, card) : chartCardHtml(card);
            if (key === 'measure') {
              const unit = Units.lengthUnitLabel();
              const display = (v) => (v == null ? '—' : round(Units.cmToDisplay(v), 2));
              body += `<div class="chips measure-range" role="radiogroup" aria-label="Measurement range">${MEASURE_RANGES.map(
                ([id, label]) => `<button type="button" class="chip-option${measureRange === id ? ' is-active' : ''}" role="radio" aria-checked="${measureRange === id}" data-measure-range="${id}">${label}</button>`,
              ).join('')}</div>`;
              if (last && dayGap(last.date, todayISO()) > 60)
                body += `<p class="stale-note">Last measured ${fmtDateShort(last.date)}, ${plural(Math.round(dayGap(last.date, todayISO()) / 30), 'month')} ago</p>`;
              body += `<div class="tape-row tape-label"><span>Part (${unit})</span><span></span><span>Latest</span><span>Change</span></div>`;
              body += list
                .map((t) => {
                  const { pts } = trackerTrend(t),
                    m = latestMeasurement(t.id);
                  const change = pts.length > 1 ? signed(pts.at(-1).value - pts[0].value, 1) : '—';
                  const pct = m && t.goal > 0 && t.direction !== 'down' ? Math.round((100 * m.value) / t.goal) : null;
                  return `<button type="button" class="tape-row" data-body-select="${t.id}" aria-pressed="${t === selected}">
              <span>${escapeHtml(t.name)}${pct == null ? '' : `<small>${pct}% of goal ${display(t.goal)}</small>`}</span>
              ${tapeSparkSvg(pts)}<span>${display(m?.value)}</span><span class="${pts.length > 1 ? 'tape-change' : ''}">${change}</span></button>`;
                })
                .join('');
              body += '<p class="tape-foot">Change is first to last reading in the range. Tap a part for its chart.</p>';
            } else if (list.length > 1) {
              body += '<div class="metric-row metric-label"><span>Tracker</span><span>Latest</span><span>Change</span></div>';
              body += list
                .map((t) => {
                  const { pts } = trackerTrend(t),
                    m = latestMeasurement(t.id);
                  const delta = pts.length > 1 ? round(pts[pts.length - 1].value - pts[0].value, 2) : null;
                  return `<button class="metric-row" data-body-select="${t.id}" aria-pressed="${t === selected}"><span>${escapeHtml(t.name)}</span><span>${m ? fmtTrackerValue(t, m.value) : '—'}</span><span>${delta == null ? '—' : (delta > 0 ? '+' : '') + delta}</span></button>`;
                })
                .join('');
            }
            if (key !== 'measure' && key !== 'weight')
              body += `<button type="button" class="btn btn-secondary log-body" data-body-log="${selected.id}">Log ${escapeHtml(selected.name)}</button>`;
          }
          if (open && key === 'measure' && !list.length) body += '<p class="muted-text">Measure with a tape and log any parts you like; each becomes its own chart.</p>';
          if (open && key === 'measure') body += '<button type="button" class="btn btn-secondary btn-block" data-body-batch>Log measurements</button>';
          const labsHere = key === 'measure' && labRows().length ? '<div id="bodyLabs"></div>' : '';
          return `<div class="card card-list body-group"><button class="pref-link" data-body-group="${key}" aria-expanded="${open}"><span class="setting-icon">${STATIC_ICONS[icon]}</span><span>${title}<small>${subtitle}</small></span>${uiIcon(open ? 'chevron-up' : 'chevron-down')}</button>${body}</div>${labsHere}`;
        })
        .join('') +
      `<div class="card card-list"><button type="button" class="pref-link" data-body-manage><span class="setting-icon">${STATIC_ICONS.gauge || itemIconSvg('gauge')}</span><span>Manage Body<small>Add, edit or hide trackers</small></span>${CHEVRON_RIGHT_SVG}</button></div>`
    );
  }

  const noLabs = Object.freeze([]);
  const labRows = () => state.labResults || noLabs;
  function writeLabs(rows) {
    const before = state;
    state = { ...before, labResults: rows };
    if (!save()) {
      state = before;
      return false;
    }
    return true;
  }
  // Body parts for Log measurements. Common ones are always listed; arms, thighs, calves and
  // forearms can be measured once or per side (the L/R mark), and the rarer parts are added
  // with a tap. Parts already tracked always show, under the names they were saved with.
  const BODY_PARTS = [
    { name: 'Waist' }, { name: 'Chest' }, { name: 'Hips' }, { name: 'Shoulders' }, { name: 'Neck' },
    { name: 'Arms', side: 'Biceps', also: ['arm', 'biceps', 'bicep'] }, { name: 'Thigh', side: 'Thigh', also: ['thighs'] },
    { name: 'Calf', side: 'Calf', also: ['calves'] }, { name: 'Forearm', side: 'Forearm', also: ['forearms'] },
    { name: 'Glutes', rare: true }, { name: 'Wrist', rare: true }, { name: 'Ankle', rare: true }, { name: 'Knee', rare: true },
  ];
  function openBatch() {
    const B = window.FitBody;
    const unit = Units.lengthUnitLabel();
    const length = activeTrackers().filter((t) => t.unitKind === 'length');
    const byKey = new Map(length.map((t) => [B.key(t.name), t]));
    const tracked = (name) => byKey.get(B.key(name));
    const lastDate = (t) => (t && latestMeasurement(t.id)?.date) || '';
    const used = new Set();
    const parts = BODY_PARTS.map((p) => {
      const single = [p.name, ...(p.also || [])].map(tracked).find(Boolean) || null;
      const left = p.side && tracked(`${p.side} · L`), right = p.side && tracked(`${p.side} · R`);
      [single, left, right].forEach((t) => t && used.add(t.id));
      // Per side when sides were measured more recently than the single number.
      const sides = !!p.side && !!(left || right) && (lastDate(left) || lastDate(right)) >= lastDate(single);
      return { ...p, single, left, right, sides, shown: !p.rare || !!single };
    });
    length.filter((t) => !used.has(t.id)).forEach((t) => parts.push({ name: t.name, single: t, shown: true }));
    const input = (name, t, label) => `<label class="field"><span class="field-label">${escapeHtml(label || name)}</span><input type="number" min="0.01" step="any" inputmode="decimal" data-measure="${escapeHtml(name)}"${t ? ` data-trk="${t.id}"` : ''} placeholder="—"></label>`;
    const partHtml = (p, i) => {
      const mark = p.side ? `<button type="button" class="side-mark" data-sides="${i}" aria-pressed="${p.sides}" title="Measure each side">L/R</button>` : '';
      const fields = p.sides
        ? input(`${p.side} · L`, p.left, 'Left') + input(`${p.side} · R`, p.right, 'Right')
        : input(p.single ? p.single.name : p.name, p.single, p.single ? p.single.name : p.name);
      return `<div class="measure-part${p.sides ? ' is-sided' : ''}" data-part="${i}">${p.sides ? `<span class="field-label">${escapeHtml(p.side)}</span>` : ''}<div class="measure-fields">${fields}</div>${mark}</div>`;
    };
    const rareChips = () => parts.map((p, i) => (p.shown ? '' : `<button type="button" class="f-chip" data-add-part="${i}">+ ${escapeHtml(p.name)}</button>`)).join('');
    openModal(`<div class="modal-title-row"><h2>Log measurements</h2><button class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>
      <form class="form-card body-batch">
        <label class="field"><span class="field-label">Date</span><input id="measureDay" required type="date" value="${todayISO()}" max="${todayISO()}"></label>
        <p class="field-hint">Enter ${unit}. Blank fields stay empty. L/R measures each side on its own.</p>
        <div class="measure-list" id="measureList"></div>
        <div class="measure-add" id="measureAdd"></div>
        <label class="field">Notes<input id="measureNote" maxlength="200" placeholder="Morning · relaxed"></label>
        <div id="batchPreview" aria-live="polite"></div><button class="btn btn-primary" id="applyBatch" type="submit">Review measurements</button></form>`);
    const form = modalSheet().querySelector('.body-batch');
    const preview = byId('batchPreview'),
      button = byId('applyBatch');
    let stage = null,
      revision = 0,
      source = null;
    // Typed values survive a redraw (adding a part or switching sides) by their tracker name.
    function paintParts() {
      const typed = new Map([...form.querySelectorAll('[data-measure]')].filter((i) => i.value).map((i) => [i.dataset.measure, i.value]));
      byId('measureList').innerHTML = parts.map((p, i) => (p.shown ? partHtml(p, i) : '')).join('');
      form.querySelectorAll('[data-measure]').forEach((i) => { if (typed.has(i.dataset.measure)) i.value = typed.get(i.dataset.measure); });
      const chips = rareChips();
      byId('measureAdd').innerHTML = `${chips ? `<span class="field-label">Add a part</span><div class="measure-chips">${chips}</div>` : ''}
        <details class="compact-fold"><summary>Something else ${CHEVRON_RIGHT_SVG}</summary><div class="field-pair">
        <label class="field">Name<input id="extraMeasure" maxlength="60"></label>
        <label class="field">Value (${unit})<input id="extraValue" type="number" min="0.01" step="any" inputmode="decimal"></label></div></details>`;
    }
    paintParts();
    form.addEventListener('click', (ev) => {
      const side = ev.target.closest('[data-sides]');
      const add = ev.target.closest('[data-add-part]');
      if (side) parts[Number(side.dataset.sides)].sides = !parts[Number(side.dataset.sides)].sides;
      else if (add) parts[Number(add.dataset.addPart)].shown = true;
      else return;
      paintParts();
    });
    form.oninput = () => {
      revision++;
      form.dataset.dirty = '1';
      stage = null;
      preview.replaceChildren();
      button.disabled = false;
      button.textContent = 'Review measurements';
    };
    function manualRows() {
      const date = byId('measureDay').value,
        note = byId('measureNote').value;
      const rows = [...form.querySelectorAll('[data-measure]')]
        .filter((i) => i.value)
        .map((i) => ({ tracker: i.dataset.measure, trackerId: i.dataset.trk || undefined, date, note, unit, value: i.valueAsNumber }));
      if (byId('extraValue')?.value)
        rows.push({ tracker: byId('extraMeasure').value, date, note, unit, value: byId('extraValue').valueAsNumber });
      return rows;
    }
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!stage) {
        const token = revision;
        try {
          const rows = manualRows();
          if (token !== revision || !form.isConnected) return;
          const next = B.stage(rows, state, {
            id: genId,
            validDate: (d) => FitBackup.validDate(d, todayISO()) && d <= todayISO(),
            check: measurementError,
            kgPerLb: LB_PER_KG,
          });
          const { trackers, additions, skipped } = next;
          const namesById = new Map(trackers.map((t) => [t.id, t]));
          const fresh = new Set(trackers.slice(state.trackers.length).map((t) => t.id));
          const log = additions.map((m) => {
            const t = namesById.get(m.trackerId);
            return `<li>${m.date} · ${escapeHtml(t.name)} · ${fmtTrackerValue(t, m.value)}${fresh.has(t.id) ? ' (new tracker)' : ''}</li>`;
          });
          const skip = skipped.map((m) => `<li>${m.date} · ${escapeHtml(m.name)} · ${m.reason}</li>`);
          preview.innerHTML = `<b>${additions.length} to add · ${skipped.length} skipped</b><ul>${[...log, ...skip].join('')}</ul>`;
          if (additions.length) {
            source = state;
            stage = next;
            button.textContent = 'Save ' + plural(additions.length, 'measurement');
          }
          button.scrollIntoView({ block: 'nearest' });
        } catch (err) {
          preview.textContent = err.message;
        }
        return;
      }
      if (source !== state) {
        form.oninput();
        preview.textContent = 'Your data changed. Review these measurements again.';
        return;
      }
      const previous = state;
      state = {
        ...state,
        measurements: [...state.measurements, ...stage.additions],
        trackers: stage.trackers.map((t) => ({ ...t })),
        exercises: state.exercises.map((e) => ({ ...e })),
      };
      for (const t of state.trackers)
        if (t.goal != null && t.baseline == null && stage.additions.some((m) => m.trackerId === t.id)) {
          t.baseline =
            previous.measurements.filter((m) => m.trackerId === t.id).sort((a, b) => b.date.localeCompare(a.date))[0]?.value ??
            stage.additions.filter((m) => m.trackerId === t.id).sort((a, b) => a.date.localeCompare(b.date))[0].value;
        }
      if (stage.additions.some((m) => m.trackerId === BODY_WEIGHT_TRACKER_ID)) recomputeStandardGoals();
      if (!save()) {
        state = previous;
        return;
      }
      delete form.dataset.dirty;
      closeModal();
      renderAll();
      toast('Saved ' + plural(stage.additions.length, 'measurement'));
    };
  }

  function renderProgressCharts() {
    const wrap = document.getElementById('chartsOverview');
    Charts.setWidth(chartWidthIn(wrap));
    chartsDrawnAt = wrap.clientWidth;
    const cards = [workoutOverviewCard(), muscleSetsCard(), recoveryCard(), dailyOverviewCard(), bodyOverviewCard(), waterOverviewCard(), domainTracked('food') ? caloriesCard(() => openFoodCharts()) : null].filter(Boolean);
    const quiet = quietAreas();
    renderProgressGroups(wrap,cards,quiet);
    wrap.querySelectorAll('[data-quiet-log]').forEach((b) => b.addEventListener('click', () => openLogCategory(b.dataset.quietLog)));
    wrap.querySelectorAll('[data-quiet-off]').forEach((b) => b.addEventListener('click', () => {
      const area = QUIET_AREAS[b.dataset.quietOff];
      state.settings[area.setting] = false;
      if (!save()) return;
      renderAll();
      toast(`${area.name} is off. Turn it back on in Settings.`, { kind: 'info' });
    }));
    wireChartCards(wrap, cards);
  }

  // Redraw the overview when the page width changes (rotation, a resized window).
  let chartsDrawnAt = 0;
  window.addEventListener('resize', () => {
    const wrap = document.getElementById('chartsOverview');
    if (!wrap || !wrap.clientWidth || Math.abs(wrap.clientWidth - chartsDrawnAt) < 8) return;
    renderProgressCharts();
  });

  // A tall sheet with the shared range on top. `paint(body, repaint)` fills the body; a
  // range change repaints it (and the overview behind it) without reopening the sheet.
  const aboutNoteHtml = (text) => `<div class="note-box sheet-note">${uiIconInfo()}<span>${text}</span></div>`;

  function openChartSheet(title, iconHtml, paint) {
    openModal(`
      <div class="modal-title-row"><h2 class="title-with-icon">${iconHtml}${title}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="chart-sheet" id="chartSheetBody"></div>`, { tall: true });
    const body = modalSheet().querySelector('#chartSheetBody');
    const repaint = () => { keepSheetHeight(); Charts.setWidth(chartWidthIn(body)); paint(body, repaint); };
    sheetRepaint = repaint;
    repaint();
  }

  function renderProgress() {
    renderProgressCharts();
  }

  // A sheet that is open grows with its content but never shrinks under the thumb, so
  // switching a chart range does not make it jump.
  function keepSheetHeight() {
    const sheet = modalSheet();
    if (sheet.offsetHeight) sheet.style.minHeight = `${sheet.offsetHeight}px`;
  }

  // Daily {date, value} points for one macro, for the Food detail Trend chart.
  // Days with no value are left out (a gap, not a zero).
  function foodChartEntriesFor(key) {
    const dates = Array.from(new Set(state.food.entries.map((e) => e.date))).sort();
    return dates
      .map((date) => ({ date, value: foodTotalsForDate(date)[key] }))
      .filter((p) => p.value != null);
  }

  // Trend footer such as "+180 cal vs last week": the average of the latest 7
  // logged days against the 7 before. Empty until a full earlier week exists. Left
  // uncolored on purpose: whether more is good depends on the user's goal.
  function foodTrendDeltaText(key, chartEntries) {
    const last7 = chartEntries.slice(-7);
    const prev7 = chartEntries.slice(-14, -7);
    if (!prev7.length) return '';
    const avg = (arr) => arr.reduce((s, p) => s + p.value, 0) / arr.length;
    const diff = Math.round(avg(last7) - avg(prev7));
    if (diff === 0) return 'No change vs last week';
    return `${diff > 0 ? '+' : ''}${fmtMacroValue(key, diff)} vs last week`;
  }

  function openFoodDetail(chartMetric) {
    const totals = foodTotalsForDate(todayISO());
    const calc = state.settings.nutritionCalc;
    const suggestion = calc.enabled ? computeNutritionTargets(calc.activityLevel, calc.goal) : null;
    const trackedKeys = trackedMacroKeys();
    // With guidance on, the %DV is appended to each row instead of a second table.
    const guidanceOn = shown('showMacroGuidance');
    let anyDvShown = false;
    const rows = trackedKeys.map((k) => {
      const goalInfo = macroGoalInfo(k);
      const hasGoal = goalInfo.enabled && goalInfo.goal != null;
      const value = totals[k];
      const mainText = hasGoal ? `${fmtMacroValue(k, value)} / ${fmtMacroValue(k, goalInfo.goal)}` : fmtMacroValue(k, value);
      const subParts = [];
      if (hasGoal) {
        const pct = value != null ? Math.round((value / goalInfo.goal) * 100) : null;
        if (pct != null) subParts.push(`${pct}% of goal`);
      }
      const hasDv = guidanceOn && MACRO_DV[k] != null;
      const over = hasDv && macroDvOver(k, value);
      if (hasDv) {
        anyDvShown = true;
        const dvPct = macroDvPct(k, value);
        subParts.push(`${dvPct != null ? dvPct : '—'}% DV`);
      }
      return `<div class="standards-preview-row${over ? ' over' : ''}"><span>${MACRO_LABELS[k]}</span><span class="macro-val"><span>${mainText}</span>${subParts.length ? `<span class="pct">${subParts.join(' &middot; ')}</span>` : ''}</span></div>`;
    }).join('');
    // Caveats for the %DV figures; shown only when a DV appears.
    const guidanceNoteHtml = anyDvShown
      ? `<p class="muted-text field-hint food-dv-note">DV = % of a general adult daily value for a 2,000-calorie diet, not personalized. Sugar shows no %DV: the FDA's 50g limit is for <i>added</i> sugar, and Fit Log logs total sugar. Caffeine has no official DV; 400mg is the FDA's general guidance, shown the same way.</p>`
      : '';

    let calcHtml;
    if (!calc.enabled) {
      calcHtml = `
        <div class="section-head"><h2>Recommendation</h2></div>
        <p class="muted-text">Turn on the nutrition calculator (Adjust goals below) for a calorie/protein recommendation based on your profile.</p>`;
    } else if (suggestion.missing) {
      const list = suggestion.missing.length > 1
        ? `${suggestion.missing.slice(0, -1).join(', ')} and ${suggestion.missing[suggestion.missing.length - 1]}`
        : suggestion.missing[0];
      calcHtml = `
        <div class="section-head"><h2>Recommendation</h2></div>
        <p class="muted-text">Set your ${list} to get a calorie/protein recommendation.</p>`;
    } else {
      calcHtml = `
        <div class="section-head"><h2>Recommendation</h2></div>
        <div class="card">
          <div class="insight-line">${suggestion.calories} cal &middot; ${suggestion.protein}g protein</div>
          <p class="muted-text field-hint">For ${NUTRITION_GOAL_LABELS[calc.goal]}, ${ACTIVITY_LEVELS[calc.activityLevel].label.toLowerCase()}.</p>
        </div>`;
    }

    // Trend chart with a metric switcher, since food has several trackable numbers.
    const activeMetric = trackedKeys.includes(chartMetric) ? chartMetric : trackedKeys[0];
    const chartEntries = foodChartEntriesFor(activeMetric);
    const chartGoalInfo = macroGoalInfo(activeMetric);
    const chartGoal = chartGoalInfo.enabled ? chartGoalInfo.goal : null;
    const metricSegHtml = trackedKeys.length > 1 ? `
      <div class="segmented${trackedKeys.length > 4 ? ' segmented-grid' : ''}" id="foodChartMetricSegmented" role="radiogroup" aria-label="Chart metric">
        ${trackedKeys.map((k) => `<button type="button" data-metric="${k}" role="radio">${MACRO_LABELS[k]}</button>`).join('')}
      </div>` : '';
    const lastPoint = chartEntries[chartEntries.length - 1];
    const deltaText = lastPoint ? foodTrendDeltaText(activeMetric, chartEntries) : '';
    const trendFootHtml = lastPoint ? `
      <div class="ex-card-foot">
        <div class="ex-card-current">${fmtMacroValue(activeMetric, lastPoint.value)}</div>
        ${deltaText ? `<div class="ex-card-delta">${deltaText}</div>` : ''}
      </div>` : '';

    openModal(`
      <div class="modal-title-row"><h2>Food today</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <button type="button" class="btn btn-primary btn-block" id="logFoodFromDetailBtn">Log food</button>
      <div class="section-head"><h2>Today's totals</h2></div>
      <div class="standards-preview food-totals">${rows}</div>
      ${guidanceNoteHtml}
      <div class="section-head"><h2>Trend</h2></div>
      ${metricSegHtml}
      <div class="chart-wrap">${Charts.lineChart(chartEntries, { goal: chartGoal, formatValue: (v) => fmtMacroValue(activeMetric, v) })}</div>
      ${trendFootHtml}
      ${calcHtml}
      <div class="btn-row">
        <button class="btn btn-secondary" id="adjustFoodGoalsBtn">Adjust goals</button>
      </div>
    `, { tall: true });
    document.getElementById('logFoodFromDetailBtn').addEventListener('click', logFoodFromDetail);
    document.getElementById('adjustFoodGoalsBtn').addEventListener('click', openFoodGoalsFromDetail);
    const metricSeg = document.getElementById('foodChartMetricSegmented');
    if (metricSeg) {
      metricSeg.querySelectorAll('button').forEach((btn) => {
        btn.setAttribute('aria-checked', String(btn.dataset.metric === activeMetric));
        btn.addEventListener('click', () => openFoodDetail(btn.dataset.metric));
      });
    }
  }

  // Jumps to the Log tab's Food form, same "quick access" pattern as
  // logExerciseFromDetail()/logTrackerFromDetail() above.
  function logFoodFromDetail() {
    closeModal();
    logCategory = 'food';
    switchTab('log');
  }

  // Open Manage > Food (macro tracking and goals, nutrition calculator).
  function openFoodGoalsFromDetail() {
    closeModal();
    manageCategory = 'food';
    switchTab('manage');
  }

  function groupBySection(list) {
    const groups = { goal: [], daily: [], accessory: [] };
    list.forEach((ex) => { groups[sectionOf(ex)].push(ex); });
    return groups;
  }

  /* Organization: groups, favorites, search
     Exercises and saved foods share a favorite star, "recent" (derived from logged
     entries, never stored) and search/filter chips; exercises also have a muscle
     group (`ex.group`). No migration: a missing `group` is inferred from the name. */

  const UI_ICON_PATHS = {
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v5M12 8h.01"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-up': '<path d="m18 15-6-6-6 6"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
  };
  const uiIcon = (name) => lucide(UI_ICON_PATHS[name]);

  const EXERCISE_GROUPS = [
    ['chest', 'Chest'], ['back', 'Back'], ['legs', 'Legs'], ['shoulders', 'Shoulders'],
    ['arms', 'Arms'], ['core', 'Core'], ['cardio', 'Cardio'], ['full', 'Full body'], ['stretch', 'Stretching'], ['other', 'Other'],
  ];
  const EXERCISE_GROUP_LABELS = Object.fromEntries(EXERCISE_GROUPS);

  // Guess a muscle group from the exercise's kind and name, for exercises saved
  // before groups existed and to preselect the chip on a new one.
  function inferExerciseGroup(ex) {
    if (!ex) return 'other';
    if (ex.kind === 'cardio') return 'cardio';
    if (ex.kind === 'habit') return 'other';
    const n = (ex.name || '').toLowerCase();
    const has = (re) => re.test(n);
    if (has(/plank|crunch|sit[- ]?up|\babs?\b|\bcore\b|leg raise|russian twist|wood ?chop/)) return 'core';
    if (has(/overhead|\bohp\b|shoulder|lateral raise|front raise|shrug|face pull|delt|arnold|military/)) return 'shoulders';
    if (has(/squat|lunge|\bleg\b|calf|calves|glute|hip thrust|\brdl\b|romanian|hamstring|quad|step[- ]?up/)) return 'legs';
    if (has(/curl|tricep|bicep|skull|pushdown|kickback|\barm\b/)) return 'arms';
    if (has(/deadlift|\brow\b|rows\b|pull[- ]?up|chin[- ]?up|pulldown|\blat\b|back ext|\bback\b|rack pull/)) return 'back';
    if (has(/bench|chest|push[- ]?up|\bfly\b|flye|\bdips?\b|\bpec\b|incline|decline|\bpress\b/)) return 'chest';
    if (has(/burpee|clean|snatch|thruster|kettlebell|swing|full body/)) return 'full';
    return 'other';
  }
  function exerciseGroup(ex) { return Object.hasOwn(EXERCISE_GROUP_LABELS, ex.group) ? ex.group : inferExerciseGroup(ex); }
  function exerciseGroupLabel(ex) { return EXERCISE_GROUP_LABELS[exerciseGroup(ex)]; }
  // Until someone stars or unstars an exercise, the lifts they set a goal for count
  // as favorites, so Favorites is useful from day one.
  function isFavoriteExercise(ex) {
    if (ex.favorite === undefined) return sectionOf(ex) === 'goal' && ex.kind !== 'habit';
    return !!ex.favorite;
  }

  function agoText(iso) {
    const d = Math.round((new Date(`${todayISO()}T00:00:00`) - new Date(`${iso}T00:00:00`)) / 86400000);
    if (!(d > 0)) return 'today';
    if (d === 1) return 'yesterday';
    if (d < 14) return `${d} days ago`;
    if (d < 60) return `${Math.round(d / 7)} weeks ago`;
    return `${Math.round(d / 30)} months ago`;
  }

  // exerciseId -> { k: sortable "date+id", entry } for its most recent entry.
  function lastEntryMap() {
    const m = {};
    state.entries.forEach((e) => {
      const k = e.date + e.id;
      if (!m[e.exerciseId] || k > m[e.exerciseId].k) m[e.exerciseId] = { k, entry: e };
    });
    return m;
  }

  // A set like "165 lb × 5" wraps as one piece, never leaving the 5 on a line of its own.
  const keepTogether = (text) => text.replace(/ /g, '\u00a0');

  function lastResultText(ex, entry) {
    if (ex.kind === 'habit') return 'done';
    const top = topSetOf(ex, entry);
    if (ex.kind === 'weight' && top) return keepTogether(`${round(Units.lbToDisplay(top.weight), 1)} ${Units.weightUnitLabel()} × ${top.reps}`);
    if (ex.kind === 'reps' && top) return isTimed(ex) ? fmtHold(top.reps) : `${top.reps} reps`;
    if (ex.kind === 'cardio') {
      const bits = [];
      if (entry.distance != null) bits.push(fmtDistance(entry.distance));
      if (entry.duration != null) bits.push(fmtDuration(entry.duration));
      if (bits.length) return bits.join(' · ');
    }
    return entrySummaryText(ex, entry);
  }

  function exercisePickSub(ex, lastMap) {
    const last = lastMap[ex.id];
    const group = exerciseGroupLabel(ex);
    if (!last) return `${group} · No entries yet`;
    if (ex.kind === 'habit') return `${group} · last done ${agoText(last.entry.date)}`;
    return `${group} · last ${lastResultText(ex, last.entry)} · ${agoText(last.entry.date)}`;
  }

  function starButtonHtml(attr, id, on) {
    return `<button type="button" class="org-star" ${attr}="${id}" aria-pressed="${!!on}" aria-label="${on ? 'Remove from favorites' : 'Add to favorites'}">${uiIcon('star')}</button>`;
  }
  function chipHtml(value, label, count, on) {
    return `<button type="button" class="f-chip" role="radio" aria-checked="${!!on}" data-chip="${value}">${label}${count != null ? `<span class="n">${count}</span>` : ''}</button>`;
  }
  function segHtml(items, active) {
    return items.map(([v, label]) => `<button type="button" role="radio" aria-checked="${v === active}" data-seg="${v}">${label}</button>`).join('');
  }
  // Re-render a chip row without losing where the user had scrolled it to.
  function setChips(chipsEl, html) {
    const left = chipsEl.scrollLeft;
    chipsEl.innerHTML = html;
    chipsEl.scrollLeft = left;
    refreshFScroll(chipsEl);
  }
  function refreshFScroll(chipsEl) {
    const wrap = chipsEl.closest('.f-scroll');
    if (!wrap) return;
    const update = () => {
      wrap.classList.toggle('at-start', chipsEl.scrollLeft <= 4);
      wrap.classList.toggle('at-end', chipsEl.scrollLeft + chipsEl.clientWidth >= chipsEl.scrollWidth - 4);
    };
    update();
    requestAnimationFrame(update);
  }
  // One shared resize listener refreshes every chip row; rows removed from the page (a closed
  // sheet, a re-rendered panel) are dropped instead of accumulating listeners.
  const fScrollEls = new Set();
  window.addEventListener('resize', () => {
    fScrollEls.forEach((el) => { if (el.isConnected) refreshFScroll(el); else fScrollEls.delete(el); });
  });
  document.addEventListener('scroll', (e) => { if (e.target.matches?.('.f-scroll > .f-chips')) refreshFScroll(e.target); }, { capture: true, passive: true });
  function wireFScroll(chipsEl) {
    const wrap = chipsEl.closest('.f-scroll');
    if (!wrap) return;
    chipsEl.addEventListener('scroll', () => refreshFScroll(chipsEl), { passive: true });
    fScrollEls.add(chipsEl);
    const more = wrap.querySelector('.f-more');
    if (more) more.addEventListener('click', () => chipsEl.scrollBy({ left: Math.max(120, chipsEl.clientWidth * 0.7), behavior: 'smooth' }));
  }
  /* Keyboard activation for role="button" rows. Only fires when the row itself has focus, so
     nested real buttons (the favorite star) keep their own Enter/Space handling. */
  function onEnterOrSpace(handler) {
    return (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.hasAttribute('data-pick')) { ev.preventDefault(); handler(ev); } };
  }

  /* Catalog & equipment variants
     js/catalog.js is reference data (movements, habits, foods). A movement becomes the user's
     own exercise when they log, star or set a goal on it (openLibraryMovement); habits and foods
     when ticked in Suggested habits or Common foods. Copies are ordinary items. Each equipment
     variant of a movement is its own exercise (same `catalogId`, different `equipment`). */

  const CATALOG = window.FitCatalog || { equipment: [], groupIcons: {}, packs: [], movements: [], habits: [], foods: [] };
  const EQUIPMENT = Object.fromEntries(CATALOG.equipment.map((e) => [e.id, e]));
  const MOVEMENTS = Object.fromEntries(CATALOG.movements.map((m) => [m.id, m]));
  // Stretches belong to stretch routines (Routine), not to the Workout lists.
  const WORKOUT_MOVEMENTS = CATALOG.movements.filter((m) => m.group !== 'stretch');
  const CATALOG_HABITS = Object.fromEntries(CATALOG.habits.map((h) => [h.id, h]));

  function equipmentLabel(id) { return EQUIPMENT[id] ? EQUIPMENT[id].label : ''; }
  // The name to show for an exercise: with its equipment for a catalog variant,
  // otherwise just its own name.
  // The equipment shown after a name, for movements that come in more than one.
  function labelEquipment(ex) {
    const mv = ex.catalogId && Object.hasOwn(MOVEMENTS, ex.catalogId) && MOVEMENTS[ex.catalogId];
    return ex.equipment && mv && mv.equipment.length > 1 && ex.equipment !== 'bodyweight' ? equipmentLabel(ex.equipment) : '';
  }
  function exerciseLabel(ex) {
    if (!ex) return '';
    const eq = labelEquipment(ex);
    return eq ? `${ex.name} · ${eq}` : ex.name;
  }
  function exerciseLabelHtml(ex) {
    if (!ex) return '';
    const eq = labelEquipment(ex);
    return eq ? `${escapeHtml(ex.name)}&nbsp;·&nbsp;${escapeHtml(eq)}` : escapeHtml(ex.name);
  }
  const normName = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function variantRecord(movId, eq) {
    return state.exercises.find((e) => e.catalogId === movId && (e.equipment || null) === (eq || null));
  }
  // An older exercise of the user's that is already this movement on this
  // equipment (matched by name), so adding from the catalog links to it
  // instead of duplicating it.
  function legacyVariantMatch(mv, eq) {
    if ((eq || null) !== (mv.defaultEquipment || null)) return null;
    return state.exercises.find((e) => !e.catalogId && normName(e.name) === normName(mv.name) && e.kind === mv.kind) || null;
  }

  // Adds one movement on each ticked piece of equipment. Returns how many
  // exercises were created or brought back from the archive.
  function addCatalogMovement(mv, eqIds) {
    let n = 0;
    const list = eqIds && eqIds.length ? eqIds : [null];
    list.forEach((eq) => {
      const existing = variantRecord(mv.id, eq) || legacyVariantMatch(mv, eq);
      if (existing) {
        if (!existing.catalogId) { existing.catalogId = mv.id; if (eq) existing.equipment = eq; n += 1; }
        else if (existing.archived) { existing.archived = false; n += 1; }
        return;
      }
      const ex = {
        id: genId('ex'), name: mv.name, kind: mv.kind, section: 'accessory', group: mv.group,
        goal: null, goalMode: 'fixed', goalTier: null, archived: false, createdAt: new Date().toISOString(),
        catalogId: mv.id, icon: ITEM_ICONS[mv.icon] ? mv.icon : undefined,
      };
      if (eq) ex.equipment = eq;
      if (mv.kind === 'weight') ex.bodyRegion = guessBodyRegion(mv.name);
      if (mv.kind === 'cardio') { ex.distanceGoal = null; ex.paceGoal = null; }
      if (mv.unit) ex.unit = mv.unit;
      if (!ex.icon) delete ex.icon;
      state.exercises.push(ex);
      n += 1;
    });
    return n;
  }
  function addCatalogHabit(h) {
    if (state.exercises.some((e) => e.catalogId === h.id && !e.archived)) return 0;
    const back = state.exercises.find((e) => e.catalogId === h.id);
    if (back) { back.archived = false; return 1; }
    state.exercises.push({
      id: genId('ex'), name: h.name, kind: 'habit', section: 'daily', group: 'other', goal: h.goal || 1, repeat: h.repeat || 'daily',
      goalMode: 'fixed', goalTier: null, archived: false, createdAt: new Date().toISOString(), catalogId: h.id,
      ...(ITEM_ICONS[h.icon] && { icon: h.icon }),
      ...(h.id === STRETCHING_HABIT && { stretches: [], hold: 30 }),
    });
    return 1;
  }
  /* Stretch routines
     A habit can hold stretches (ex.stretches, catalog ids, head to toe) and a hold time
     (ex.hold, seconds). Its page lists them to tick off one by one, and the last tick saves the
     day's entry, the same entry Done saves for any habit. Ticks last the day (ex.ticks). */
  const STRETCHING_HABIT = 'cat_hb_stretching';
  const STRETCH_AREAS = [
    ['Neck and shoulders', ['traps', 'frontDelts', 'sideDelts', 'rearDelts']],
    ['Chest', ['chest']],
    ['Arms', ['biceps', 'triceps', 'forearms']],
    ['Back', ['lats', 'upperBack', 'lowerBack', 'abs', 'obliques']],
    ['Hips and glutes', ['glutes', 'abductors', 'adductors']],
    ['Thighs', ['quads', 'hamstrings']],
    ['Calves', ['calves']],
  ];
  const STRETCHES = CATALOG.movements.filter((m) => m.group === 'stretch');
  // Quick starts in the picker. Nothing is ticked until the user picks; a set only ticks its
  // stretches, which can then be changed one by one.
  const STRETCH_SETS = [
    ['Full body', ['neck_side_stretch', 'chest_and_front_of_shoulder_stretch', 'kneeling_lat_stretch', 'seated_lower_back_stretch',
      'seated_glute_stretch', 'intermediate_hip_flexor_and_quad_stretch', 'hamstring_stretch', 'calf_stretch_with_hands_against_wall']],
    ['Neck and back', ['neck_side_stretch', 'side_push_neck_stretch', 'chest_and_front_of_shoulder_stretch', 'kneeling_lat_stretch',
      'standing_lateral_stretch', 'seated_lower_back_stretch', 'spine_stretch']],
    ['Hips and legs', ['seated_glute_stretch', 'seated_piriformis_stretch', 'rocking_frog_stretch', 'intermediate_hip_flexor_and_quad_stretch',
      'lying_side_quads_stretch', 'hamstring_stretch', 'calf_stretch_with_hands_against_wall']],
    ['After a run', ['runners_stretch', 'hamstring_stretch', 'lying_side_quads_stretch', 'intermediate_hip_flexor_and_quad_stretch',
      'seated_glute_stretch', 'calf_stretch_with_hands_against_wall']],
  ].map(([label, ids]) => [label, ids.map((id) => `cat_mv_${id}`).filter((id) => MOVEMENTS[id])]);
  const HOLD_CHOICES = [15, 30, 45, 60];
  const stretchCount = (n) => `${n} ${n === 1 ? 'stretch' : 'stretches'}`;
  const stretchArea = (m) => Math.max(0, STRETCH_AREAS.findIndex(([, ids]) => ids.includes((m.primary || [])[0])));
  const stretchOrder = (ids) => ids.filter((id) => MOVEMENTS[id])
    .sort((a, b) => stretchArea(MOVEMENTS[a]) - stretchArea(MOVEMENTS[b]) || MOVEMENTS[a].name.localeCompare(MOVEMENTS[b].name));
  const isRoutine = (ex) => !!ex && ex.kind === 'habit' && Array.isArray(ex.stretches) && ex.stretches.some((id) => MOVEMENTS[id]);
  const routineSteps = (ex) => ex.stretches.filter((id) => MOVEMENTS[id]);
  // Habits that would make sense as a routine get the Stretches field in their form.
  const stretchyHabit = (ex) => Array.isArray(ex.stretches) || ex.catalogId === STRETCHING_HABIT || /stretch|mobility|yoga|flexib/i.test(ex.name || '');
  // A routine added from Suggested habits or setup starts with no stretches: they are picked
  // the first time it is opened.
  const awaitsStretches = (ex) => !!ex && ex.kind === 'habit' && Array.isArray(ex.stretches) && !isRoutine(ex);
  const entriesToday = (ex) => entriesFor(ex.id).filter((e) => e.date === todayISO());
  function routineTicks(ex) {
    const steps = routineSteps(ex);
    if (entriesToday(ex).length) return steps;
    return ex.ticks && ex.ticks.date === todayISO() ? steps.filter((id) => ex.ticks.ids.includes(id)) : [];
  }
  function afterRoutineChange(ex) {
    if (!modalRoot().hidden && sheetRepaint) sheetRepaint();
    if (logCategory === 'daily') renderLogDailyPanel();
    renderDashboard();
  }
  // Unticking a finished routine takes back the day's entry, so the list and the check agree.
  function tickStretch(exId, id) {
    const ex = exerciseById(exId);
    const done = entriesToday(ex);
    let ids = routineTicks(ex);
    if (ids.includes(id)) {
      ids = ids.filter((x) => x !== id);
      if (done.length) state.entries = state.entries.filter((e) => e !== done[done.length - 1]);
    } else ids = ids.concat(id);
    ex.ticks = { date: todayISO(), ids };
    if (!done.length && routineSteps(ex).every((x) => ids.includes(x))) { logHabit(exId); return; }
    if (!save()) return;
    afterRoutineChange(ex);
    if (done.length) { renderRecentEntries(); renderHistory(); }
  }
  function pickRoutineStretches(exId) {
    const ex = exerciseById(exId);
    openStretchPicker(isRoutine(ex) ? routineSteps(ex) : [], (ids) => {
      ex.stretches = ids;
      if (!ex.hold) ex.hold = 30;
      if (!save()) return;
      if (!entriesToday(ex).length && routineTicks(ex).length === routineSteps(ex).length) logHabit(exId);
      else afterRoutineChange(ex);
    });
  }
  function finishRoutine(exId) {
    const ex = exerciseById(exId);
    if (entriesToday(ex).length) return;
    ex.ticks = { date: todayISO(), ids: routineSteps(ex) };
    logHabit(exId);
  }
  function routinePanelHtml(ex) {
    const n = routineSteps(ex).length;
    const done = routineTicks(ex).length;
    return `
      <div class="habit-panel routine-panel">
        <div class="habit-count">${done}<span class="muted-text"> / ${n} stretches today</span></div>
        <div class="meter meter-sm"><div class="meter-fill${done >= n ? ' is-complete' : ''}" style="--fill:${round((done / n) * 100, 1)}%"></div></div>
      </div>`;
  }
  // Pictures open bigger in place; which ones stay open lasts until the app is closed.
  const bigStretches = new Set();
  function routineListHtml(ex) {
    const ticked = routineTicks(ex);
    const hold = ex.hold || 30;
    return `<div class="card card-list routine-list">${routineSteps(ex).map((id) => {
      const m = MOVEMENTS[id];
      const on = ticked.includes(id);
      const big = bigStretches.has(id);
      return `<div class="routine-step${on ? ' is-on' : ''}${big ? ' is-large' : ''}" data-step="${id}">
        <button type="button" class="routine-art" data-step-art aria-expanded="${big}" aria-label="${big ? 'Smaller' : 'Bigger'} picture of ${escapeHtml(m.name)}">${exerciseArtSvg({ catalogId: id, kind: 'reps' })}</button>
        <button type="button" class="routine-tick" data-step-tick role="checkbox" aria-checked="${on}">
          <span class="routine-text"><span class="routine-name">${escapeHtml(m.name)}</span><span class="routine-sub">${STRETCH_AREAS[stretchArea(m)][0]} · ${hold} s</span></span>
          <span class="daily-cb${on ? ' is-on' : ''}" aria-hidden="true">${on ? CHECK_ICON_SVG : ''}</span>
        </button>
      </div>`;
    }).join('')}</div>
    <p class="muted-text routine-hint">Hold each one ${hold} s, both sides where there are two, at mild tightness and never pain.</p>`;
  }
  function wireRoutineList(body, exId) {
    body.querySelectorAll('.routine-step').forEach((row) => {
      const id = row.dataset.step;
      row.querySelector('[data-step-tick]').addEventListener('click', () => tickStretch(exId, id));
      row.querySelector('[data-step-art]').addEventListener('click', (e) => {
        if (bigStretches.has(id)) bigStretches.delete(id); else bigStretches.add(id);
        row.classList.toggle('is-large', bigStretches.has(id));
        e.currentTarget.setAttribute('aria-expanded', String(bigStretches.has(id)));
      });
    });
  }

  // Picking stretches: a small sheet over the form or page, grouped head to toe, with a
  // picture on every row and the quick-start sets on top. A set's chip is on while all its
  // stretches are ticked; tapping it ticks them all, or unticks them all. `done` gets the
  // chosen ids in routine order, at least one.
  function openStretchPicker(chosen, done) {
    const picked = new Set(chosen);
    const first = !picked.size;
    const root = document.createElement('div');
    root.className = 'pick-root';
    const rows = STRETCH_AREAS.map(([label], area) => {
      const list = STRETCHES.filter((m) => stretchArea(m) === area).sort((a, b) => a.name.localeCompare(b.name));
      return list.length ? `<div class="pick-group">${label}</div>${list.map((m) => `
        <button type="button" class="pick-option stretch-option" role="checkbox" aria-checked="${picked.has(m.id)}" data-stretch="${m.id}">
          <span class="stretch-art" aria-hidden="true">${exerciseArtSvg({ catalogId: m.id, kind: 'reps' })}</span><span class="grow">${escapeHtml(m.name)}</span><span class="daily-cb" aria-hidden="true"></span>
        </button>`).join('')}` : '';
    }).join('');
    root.innerHTML = `<div class="pick-backdrop"></div><div class="pick-sheet" role="dialog" aria-modal="true" aria-labelledby="stretchPickTitle">
      <div class="pick-head"><div class="modal-handle" aria-hidden="true"></div>
        <div class="pick-title-row"><h2 class="pick-title" id="stretchPickTitle">${first ? 'Pick your stretches' : 'Stretches'}</h2><button type="button" class="modal-close" aria-label="Close">${CLOSE_ICON_SVG}</button></div></div>
      <div class="pick-list">
        <div class="stretch-sets"><span class="muted-text">${first ? 'Tick your own, or start from a set:' : 'Sets'}</span>
          <div class="f-chips wrap" role="group" aria-label="Quick-start sets">${STRETCH_SETS.map(([label], i) => `<button type="button" class="f-chip" role="checkbox" aria-checked="false" data-stretch-set="${i}">${label}</button>`).join('')}</div></div>
        ${rows}</div>
      <div class="pick-foot"><button type="button" class="btn btn-primary btn-block" data-stretch-use></button></div></div>`;
    document.body.append(root);
    const use = root.querySelector('[data-stretch-use]');
    const paint = () => {
      root.querySelectorAll('[data-stretch]').forEach((b) => {
        const on = picked.has(b.dataset.stretch);
        b.setAttribute('aria-checked', String(on));
        const cb = b.querySelector('.daily-cb');
        cb.classList.toggle('is-on', on);
        cb.innerHTML = on ? CHECK_ICON_SVG : '';
      });
      root.querySelectorAll('[data-stretch-set]').forEach((b) => b.setAttribute('aria-checked', String(STRETCH_SETS[b.dataset.stretchSet][1].every((id) => picked.has(id)))));
      use.disabled = !picked.size;
      use.textContent = picked.size ? `Use ${stretchCount(picked.size)}` : 'Pick at least one';
    };
    const close = () => slideAway(root);
    root.querySelector('.pick-backdrop').onclick = close;
    root.querySelector('.pick-head .modal-close').onclick = close;
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    dragToClose(root.querySelector('.pick-head'), root.querySelector('.pick-sheet'), close);
    root.querySelector('.pick-list').addEventListener('click', (e) => {
      const set = e.target.closest('[data-stretch-set]');
      if (set) {
        const ids = STRETCH_SETS[set.dataset.stretchSet][1];
        const all = ids.every((id) => picked.has(id));
        ids.forEach((id) => (all ? picked.delete(id) : picked.add(id)));
      }
      const b = e.target.closest('[data-stretch]');
      if (b) { if (picked.has(b.dataset.stretch)) picked.delete(b.dataset.stretch); else picked.add(b.dataset.stretch); }
      if (set || b) paint();
    });
    use.addEventListener('click', () => { if (!picked.size) return; close(); done(stretchOrder([...picked])); });
    paint();
    (root.querySelector('[data-stretch][aria-checked="true"]') || root.querySelector('[data-stretch-set]')).focus({ preventScroll: true });
  }

  function addCatalogFood(f) {
    if (state.food.savedFoods.some((x) => x.catalogId === f.id)) return 0;
    const food = {
      id: genId('savedfood'), name: f.name, serving: f.serving, category: f.category, favorite: false, catalogId: f.id,
      ...(ITEM_ICONS[f.icon] && { icon: f.icon }),
    };
    MACRO_KEYS.forEach((k) => { food[k] = f[k] != null ? f[k] : null; });
    state.food.savedFoods.push(food);
    return 1;
  }

  /* Muscles
     Sets per muscle counts a working set in full for an exercise's primary muscles and as half
     a set for its secondary ones. An exercise's muscles are, in order: the ones picked in Edit
     exercise (`ex.muscles`), the catalog movement of the same name, the movement it was added
     from, and last the usual muscles of its muscle group. Only the first is ever saved. */

  // [id, label, the muscle group it rolls up into]
  const MUSCLES = [
    ['chest', 'Chest', 'chest'],
    ['traps', 'Traps', 'back'], ['upperBack', 'Upper back', 'back'], ['lats', 'Lats', 'back'], ['lowerBack', 'Lower back', 'back'],
    ['quads', 'Quads', 'legs'], ['hamstrings', 'Hamstrings', 'legs'], ['glutes', 'Glutes', 'legs'], ['abductors', 'Abductors', 'legs'],
    ['adductors', 'Adductors', 'legs'], ['calves', 'Calves', 'legs'],
    ['frontDelts', 'Front delts', 'shoulders'], ['sideDelts', 'Side delts', 'shoulders'], ['rearDelts', 'Rear delts', 'shoulders'],
    ['biceps', 'Biceps', 'arms'], ['triceps', 'Triceps', 'arms'], ['forearms', 'Forearms', 'arms'],
    ['abs', 'Abs', 'core'], ['obliques', 'Obliques', 'core'],
  ];
  const MUSCLE_LABELS = Object.fromEntries(MUSCLES.map(([id, label]) => [id, label]));
  const MUSCLE_AREA = Object.fromEntries(MUSCLES.map(([id, , area]) => [id, area]));
  // Muscles saved by v78 to v81 that have since been split: a saved "Shoulders" pick means the
  // whole shoulder.
  const OLD_MUSCLES = { shoulders: ['frontDelts', 'sideDelts', 'rearDelts'] };
  const USUAL_MUSCLES = {
    chest: { primary: ['chest'], secondary: [] }, back: { primary: ['lats', 'upperBack'], secondary: [] },
    legs: { primary: ['quads', 'glutes'], secondary: [] }, shoulders: { primary: ['frontDelts', 'sideDelts'], secondary: [] },
    arms: { primary: ['biceps', 'triceps'], secondary: [] }, core: { primary: ['abs'], secondary: [] },
    full: { primary: [], secondary: ['quads', 'glutes', 'lats', 'frontDelts', 'abs'] },
  };

  // Names compare without case, punctuation, plurals or filler words: "Push-ups" is "push up".
  const FILLER_WORDS = ['the', 'a', 'an', 'to', 'and', 'with', 'of', 'on'];
  function nameWords(name) {
    return normName((name || '').replace(/'/g, '')).split(' ')
      .map((w) => w.replace(/(ch|sh|x|ss)es$/, '$1'))
      .map((w) => (w.length < 4 || w.endsWith('ss') ? w : w.replace(/s$/, '')))
      .filter((w) => w && !FILLER_WORDS.includes(w));
  }
  // Only the hand-picked movements lend their muscles to an exercise by name; the imported ones
  // ("more") reach an exercise through its catalog id.
  const MOVEMENT_NAMES = CATALOG.movements.filter((m) => m.primary && m.tier !== 'more')
    .flatMap((m) => [m.name, ...(m.aka || [])].map((n) => ({ words: nameWords(n), mv: m })));
  const MOVEMENT_BY_NAME = Object.fromEntries(MOVEMENT_NAMES.map((n) => [n.words.join(' '), n.mv]));
  Object.setPrototypeOf(MOVEMENT_BY_NAME, null);
  const movementNameCache = new Map();

  // The catalog movement an exercise name means: the same name, the same name once equipment
  // words are dropped ("Dumbbell Bench Press"), or the longest movement name found inside it
  // ("Seated Preacher Curl" is a Preacher Curl).
  function movementByName(name) {
    if (movementNameCache.has(name)) return movementNameCache.get(name);
    let plain = normName(name);
    EQUIPMENT_WORDS.forEach(([, re]) => { plain = plain.replace(re, ' '); });
    const words = nameWords(plain);
    let hit = MOVEMENT_BY_NAME[nameWords(name).join(' ')] || MOVEMENT_BY_NAME[words.join(' ')] || null;
    if (!hit) {
      let longest = 0;
      MOVEMENT_NAMES.forEach((n) => {
        if (n.words.length > longest && n.words.every((w) => words.includes(w))) { hit = n.mv; longest = n.words.length; }
      });
    }
    movementNameCache.set(name, hit);
    return hit;
  }

  // { primary, secondary, source }; source says where they came from: 'own', 'catalog' or 'group'.
  function exerciseMuscles(ex) {
    const known = (list) => (Array.isArray(list) ? [...new Set(list.flatMap((id) => OLD_MUSCLES[id] || [id]))].filter((id) => Object.hasOwn(MUSCLE_LABELS, id)) : []);
    if (ex.muscles && Array.isArray(ex.muscles.primary)) return { primary: known(ex.muscles.primary), secondary: known(ex.muscles.secondary), source: 'own' };
    const mv = movementByName(ex.name) || (ex.catalogId && Object.hasOwn(MOVEMENTS, ex.catalogId) && MOVEMENTS[ex.catalogId]);
    if (mv && mv.primary) return { primary: mv.primary, secondary: mv.secondary, source: 'catalog' };
    return { ...(USUAL_MUSCLES[exerciseGroup(ex)] || { primary: [], secondary: [] }), source: 'group' };
  }
  function musclesText(m) {
    const main = m.primary.map((id) => MUSCLE_LABELS[id]).join(', ');
    const also = m.secondary.map((id) => MUSCLE_LABELS[id]).join(', ').toLowerCase();
    if (!main) return also ? `Half sets for ${also}` : 'None';
    return also ? `${main}; also ${also}` : main;
  }
  const countsForMuscles = (ex) => (ex.kind === 'weight' || ex.kind === 'reps') && ex.group !== 'stretch';
  const fmtSets = (n) => plural(round(n, 1), 'set');

  /* Tidy up: group older exercises under catalog movements
     Offers to link exercises that predate the catalog (e.g. "Cable Bicep Curl") to a movement
     plus equipment. Entries and goals stay on the same record unless a variant already exists,
     in which case the two merge. Nothing changes until ticked rows are applied; Manage can undo. */

  const EQUIPMENT_WORDS = [
    ['dumbbell', /\b(dumbbells?|dumbells?|db)\b/], ['barbell', /\b(barbell|bb)\b/], ['cable', /\bcable\b/],
    ['machine', /\b(machine|hammer strength)\b/], ['smith', /\bsmith\b/], ['kettlebell', /\b(kettlebell|kb)\b/],
    ['trapbar', /\b(trap bar|hex bar)\b/],
  ];
  // [pattern on the name once equipment words are removed, movement, note when something is lost]
  const MOVEMENT_ALIASES = [
    [/^incline (bench )?press$/, 'incline_press'], [/^bench press$/, 'bench_press'], [/^(flat )?chest press$/, 'bench_press'],
    [/^decline (bench |chest )?press$/, 'bench_press', 'Loses the decline angle'],
    [/^biceps? curls?$/, 'curl'], [/^curls?$/, 'curl'], [/^hammer curls?$/, 'hammer_curl'],
    [/^(overhead )?tricep(s)? (overhead )?extensions?$/, 'overhead_tri'], [/^lateral raises?$/, 'lateral_raise'],
    [/^(side|lat) raises?$/, 'lateral_raise'], [/^crunch(es)?$/, 'crunch'], [/^push[- ]?ups?$/, 'pushups'],
    [/^pull[- ]?ups?$/, 'pullups'], [/^rows?$/, 'row'], [/^squats?$/, 'squat'], [/^deadlifts?$/, 'deadlift'],
    [/^running$/, 'running'],
  ];

  function tidyCandidates() {
    const out = [];
    state.exercises.forEach((ex) => {
      if (ex.catalogId || ex.archived || ex.kind === 'habit') return;
      let n = normName(ex.name); let eq = null;
      EQUIPMENT_WORDS.forEach(([id, re]) => { if (re.test(n)) { eq = eq || id; n = n.replace(re, ' ').replace(/\s+/g, ' ').trim(); } });
      let hit = MOVEMENT_ALIASES.find(([re]) => re.test(n));
      let mv = hit ? MOVEMENTS[`cat_mv_${hit[1]}`] : null;
      if (!mv) mv = CATALOG.movements.find((m) => normName(m.name) === n) || null;
      if (!mv || mv.kind !== ex.kind) return;
      if (eq && mv.equipment.length && !mv.equipment.includes(eq)) return;
      const equipment = eq || (mv.equipment.length ? mv.defaultEquipment : null);
      if (mv.equipment.length > 1 && !eq && !(normName(ex.name) === normName(mv.name))) return;
      const target = variantRecord(mv.id, equipment);
      out.push({
        ex, mv, equipment, note: (hit && hit[2]) || '', merge: target && target.id !== ex.id ? target : null,
        entries: state.entries.filter((e) => e.exerciseId === ex.id).length,
      });
    });
    return out;
  }

  function tidyAfterLabel(c) {
    return c.equipment && c.mv.equipment.length > 1 ? `${c.mv.name} · ${equipmentLabel(c.equipment)}` : c.mv.name;
  }

  function applyTidy(items) {
    const undo = { at: new Date().toISOString(), renamed: [], merged: [] };
    items.forEach((c) => {
      const ex = c.ex;
      // Looked up again here: an earlier row in this same batch may just have become the
      // variant this one maps to (two old exercises for one movement), and two records must
      // never end up with the same movement and equipment.
      const target = c.merge || variantRecord(c.mv.id, c.equipment);
      if (target && target.id !== ex.id) {
        const rec = { ex: JSON.parse(JSON.stringify(ex)), targetId: target.id, targetGoal: { goal: target.goal, goalMode: target.goalMode, goalTier: target.goalTier }, targetArchived: !!target.archived, moved: [] };
        // Merging into a hidden (archived) variant would make the user's entries vanish.
        target.archived = false;
        state.entries.forEach((e) => { if (e.exerciseId === ex.id) { rec.moved.push(e.id); e.exerciseId = target.id; } });
        if (target.goal == null && ex.goal != null) { target.goal = ex.goal; target.goalMode = ex.goalMode; target.goalTier = ex.goalTier; }
        state.exercises = state.exercises.filter((x) => x.id !== ex.id);
        undo.merged.push(rec);
      } else {
        undo.renamed.push({ id: ex.id, name: ex.name });
        ex.name = c.mv.name; ex.catalogId = c.mv.id;
        if (c.equipment) ex.equipment = c.equipment;
      }
    });
    state.settings.tidyUndo = undo;
    state.settings.tidyDismissed = true; // reviewed: the card goes away; Undo lives on the toast
    return save();
  }

  // Edit exercise > Link it: ties one of the user's own exercises to a movement and equipment in
  // the list, so it gets that drawing, its muscles and the equipment switch. Entries and goals
  // stay; if that variant already exists the two merge, as in Tidy up, with Undo on the toast.
  function linkToMovement(ex, mv, eq, useName) {
    const dismissed = state.settings.tidyDismissed;
    const oldName = ex.name;
    const existing = variantRecord(mv.id, eq);
    const target = existing && existing.id !== ex.id ? existing : null;
    if (!applyTidy([{ ex, mv, equipment: eq, merge: target }])) return;
    state.settings.tidyDismissed = dismissed;
    const kept = target || ex;
    if (!target && !useName) kept.name = oldName;
    if (kept.icon && (!mv.icon || kept.icon !== mv.icon)) delete kept.icon;
    if (!save()) return;
    closeModal();
    renderAll();
    toast(target ? `Merged into ${exerciseLabel(kept)}` : `Linked to ${exerciseLabel(kept)}`, { label: 'Undo', run: undoTidy });
  }
  function openLinkPicker(exId) {
    const ex = exerciseById(exId);
    if (!ex) return;
    const mine = new Set(nameWords(ex.name));
    const fits = WORKOUT_MOVEMENTS.filter((m) => m.kind === ex.kind);
    let query = '', pick = null, eq = null, useName = true;
    openModal(`<div class="modal-title-row"><h2>Link to the exercise list</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text">${escapeHtml(ex.name)} takes the drawing, muscles and equipment of the one you pick. Its entries and goals stay.</p>
      <div class="search"><input type="search" id="linkSearch" placeholder="Search the exercise list" aria-label="Search the exercise list" autocomplete="off" spellcheck="false"></div>
      <div id="linkList" class="entry-list link-list"></div><div id="linkPick"></div>`, { tall: true });
    const shared = (m) => nameWords(m.name).filter((w) => mine.has(w)).length;
    function paint() {
      const q = query.trim().toLowerCase();
      const list = q ? fits.filter((m) => movementMatches(m, parseExerciseQuery(q))).sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.name.localeCompare(b.name))
        : fits.filter((m) => shared(m)).sort((a, b) => shared(b) - shared(a) || TIER_RANK[a.tier] - TIER_RANK[b.tier]);
      byId('linkList').innerHTML = (q ? '' : '<div class="cat-tier">Closest names</div>') + list.slice(0, 30).map((m) => libRowHtml(m).replace(/<button[^>]*data-fav-lib[\s\S]*?<\/button>/, '').replace('data-lib=', `aria-pressed="${pick === m}" data-link=`)).join('')
        || '<p class="muted-text org-empty">Nothing by that name. Try another word.</p>';
      byId('linkPick').innerHTML = pick ? `<div class="link-pick">
          ${pick.equipment.length > 1 ? `<span class="field-label">Equipment</span><div class="f-chips">${pick.equipment.map((e) => `<button type="button" class="f-chip${e === eq ? ' is-on' : ''}" aria-pressed="${e === eq}" data-link-eq="${e}">${escapeHtml(equipmentLabel(e))}</button>`).join('')}</div>` : ''}
          <div class="setting-row"><span>Use the name "${escapeHtml(pick.name)}"</span>${switchHtml('id="linkUseName"', 'Use the list name', useName)}</div>
          <button type="button" class="btn btn-primary btn-block" id="linkApply">Link to ${escapeHtml(pick.name)}${eq && pick.equipment.length > 1 ? ' · ' + escapeHtml(equipmentLabel(eq)) : ''}</button></div>` : '';
      byId('linkUseName')?.addEventListener('click', () => { useName = !useName; paint(); });
      byId('linkApply')?.addEventListener('click', () => linkToMovement(ex, pick, eq, useName));
    }
    byId('linkSearch').addEventListener('input', (e) => { query = e.target.value; paint(); });
    byId('linkList').addEventListener('click', (e) => {
      const row = e.target.closest('[data-link]');
      if (!row) return;
      pick = MOVEMENTS[row.dataset.link];
      eq = ex.equipment && pick.equipment.includes(ex.equipment) ? ex.equipment : pick.defaultEquipment || null;
      paint();
      byId('linkPick').scrollIntoView({ block: 'nearest' });
    });
    byId('linkPick').addEventListener('click', (e) => {
      const b = e.target.closest('[data-link-eq]');
      if (b) { eq = b.dataset.linkEq; paint(); }
    });
    paint();
  }

  function undoTidy() {
    const u = state.settings.tidyUndo; if (!u) return;
    u.renamed.forEach((r) => {
      const ex = state.exercises.find((x) => x.id === r.id); if (!ex) return;
      ex.name = r.name; delete ex.catalogId; delete ex.equipment;
    });
    u.merged.forEach((m) => {
      state.exercises.push(m.ex);
      const moved = new Set(m.moved);
      state.entries.forEach((e) => { if (moved.has(e.id)) e.exerciseId = m.ex.id; });
      const target = state.exercises.find((x) => x.id === m.targetId);
      if (target) { Object.assign(target, m.targetGoal); target.archived = !!m.targetArchived; }
    });
    state.settings.tidyUndo = null;
    state.settings.tidyDismissed = false;
    save(); renderAll(); toast('Tidy up undone');
  }



  function renderTidyCard() {
    const host = document.getElementById('tidyCard'); if (!host) return;
    const items = state.settings.tidyDismissed ? [] : tidyCandidates();
    const fold = host.closest('.manage-tools');
    if (fold) fold.hidden = !items.length;
    if (!items.length) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    host.innerHTML = `
      <div class="tidy-text"><b>Tidy up your exercises</b><span class="muted-text">${items.length} can be grouped by equipment, like Bicep Curl · Cable. Nothing changes until you pick.</span></div>
      <div class="tidy-actions"><button type="button" class="btn btn-primary btn-sm" id="tidyReviewBtn">Review</button><button type="button" class="link-btn" id="tidyDismissBtn">Not now</button></div>`;
    const r = document.getElementById('tidyReviewBtn'); if (r) r.addEventListener('click', openTidySheet);
    const d = document.getElementById('tidyDismissBtn'); if (d) d.addEventListener('click', () => { state.settings.tidyDismissed = true; save(); renderTidyCard(); });
  }

  function openTidySheet() {
    const items = tidyCandidates();
    const on = new Set(items.map((c, i) => (c.note ? -1 : i)).filter((i) => i >= 0));
    openModal(`
      <div class="split-shell">
        <div class="modal-title-row"><h2>Tidy up</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
        <p class="muted-text">Tick the ones you want grouped. Your entries and goals stay with each exercise${items.some((c) => c.merge) ? '; where a variant already exists the two are merged' : ''}.</p>
        <div class="split-scroll"><div id="tidyList" class="cat-list"></div></div>
        <div class="split-foot"><button type="button" class="btn btn-primary btn-block" id="tidyApplyBtn"></button></div>
      </div>`, { tall: true, split: true });
    const paint = () => {
      document.getElementById('tidyList').innerHTML = items.map((c, i) => `
        <div class="entry-row cat-row" data-tidy="${i}" role="checkbox" aria-checked="${on.has(i)}" tabindex="0">
          ${catCheck(on.has(i), false)}
          <div class="entry-row-main"><div class="entry-row-title">${escapeHtml(c.ex.name)} <span class="muted-text">→</span> ${escapeHtml(tidyAfterLabel(c))}</div>
            <div class="entry-row-sub">${c.entries} logged entr${c.entries === 1 ? 'y' : 'ies'}${c.merge ? ' · merges into your existing one' : ''}${c.note ? ` · ${escapeHtml(c.note)}` : ''}</div></div>
        </div>`).join('');
      const btn = document.getElementById('tidyApplyBtn');
      btn.disabled = on.size === 0; btn.textContent = on.size ? `Tidy up ${on.size}` : 'Pick something to tidy';
    };
    paint();
    document.getElementById('tidyList').addEventListener('click', (ev) => {
      const row = ev.target.closest('[data-tidy]'); if (!row) return;
      const i = Number(row.dataset.tidy); if (on.has(i)) on.delete(i); else on.add(i); paint();
    });
    document.getElementById('tidyApplyBtn').addEventListener('click', () => {
      const chosen = items.filter((c, i) => on.has(i));
      if (chosen.some((item) => pendingSession(item.ex.id))) {
        warn('Finish the pending session before reorganizing that lift.');
        return;
      }
      if (!applyTidy(chosen)) return;
      closeModal(); renderAll(); toast(`Tidied up ${chosen.length}`, { label: 'Undo', run: undoTidy });
    });
  }

  // Transient UI state (never saved). `pick` holds what is ticked per tab.
  const cat = { scope: ['habits'], tab: 'habits', query: '', cat: 'all', pick: { habits: new Set(), foods: new Set() } };

  // Suggested habits (Manage > Routine) or common foods (Manage > Food) to tick and add.
  // Exercises need no such step: every one can be logged straight from search.
  function openCatalogSheet(tab) {
    cat.scope = tab === 'foods' ? ['foods'] : ['habits'];
    cat.tab = cat.scope[0]; cat.query = ''; cat.cat = 'all';
    cat.pick = { habits: new Set(), foods: new Set() };
    openModal(`
      <div class="split-shell">
        <div class="modal-title-row"><h2>${cat.scope[0] === 'foods' ? 'Common foods' : 'Suggested habits'}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
        ${cat.scope.length > 1 ? `<div class="segmented segmented-fill" id="catTabs" role="radiogroup" aria-label="Catalog">
          ${cat.scope.map((t) => `<button type="button" role="radio" data-cat-tab="${t}">${{ habits: 'Habits', foods: 'Foods' }[t]}</button>`).join('')}
        </div>` : '<div id="catTabs" hidden></div>'}
        <div class="split-controls" id="catControls"></div>
        <div class="split-scroll" id="catScroll"><div id="catList" class="cat-list"></div></div>
        <div class="split-foot"><button type="button" class="btn btn-primary btn-block" id="catAddBtn" disabled>Add</button></div>
      </div>`, { tall: true, split: true });
    document.getElementById('catTabs').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-cat-tab]'); if (!b) return;
      cat.tab = b.dataset.catTab; cat.query = ''; renderCatalogSheet();
    });
    const controls = document.getElementById('catControls');
    controls.addEventListener('input', (ev) => {
      if (ev.target.id !== 'catSearch') return;
      cat.query = ev.target.value; renderCatalogList();
    });
    controls.addEventListener('click', onCatalogClick);
    document.getElementById('catScroll').addEventListener('click', onCatalogClick);
    document.getElementById('catAddBtn').addEventListener('click', applyCatalogPicks);
    renderCatalogSheet();
  }

  function catPickCount() { return cat.pick[cat.tab].size; }

  // Search text for a movement: its names, group and the muscles it mainly works.
  const movementSearchText = (m) => [m.name, ...(m.aka || []), EXERCISE_GROUP_LABELS[m.group] || '', ...(m.primary || []).map((id) => MUSCLE_LABELS[id])].join(' ').toLowerCase();
  // A search can name the equipment: "db bench", "dumbbell bench press" and "bench dumbbell"
  // all find the dumbbell bench press, and "kettlebell" alone lists what a kettlebell can do.
  // The other words each have to appear somewhere in the name, its other names, its group or
  // a main muscle, in any order.
  const SEARCH_EQUIPMENT = [['trap bar', 'trapbar'], ['hex bar', 'trapbar'], ['ez bar', 'ezbar'], ['exercise ball', 'ball'], ['medicine ball', 'medball'],
    ['med ball', 'medball'], ['dumbbells', 'dumbbell'], ['dumbbell', 'dumbbell'], ['dumbells', 'dumbbell'], ['dumbell', 'dumbbell'], ['db', 'dumbbell'], ['barbell', 'barbell'], ['bb', 'barbell'],
    ['kettlebells', 'kettlebell'], ['kettlebell', 'kettlebell'], ['kb', 'kettlebell'], ['cables', 'cable'], ['cable', 'cable'], ['machine', 'machine'],
    ['smith', 'smith'], ['trapbar', 'trapbar'], ['ezbar', 'ezbar'], ['bands', 'band'], ['band', 'band'], ['bodyweight', 'bodyweight']];
  function parseExerciseQuery(query) {
    const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
    let rest = ` ${q} `, equipment = null;
    const hit = SEARCH_EQUIPMENT.find(([word]) => rest.includes(` ${word} `));
    if (hit) { equipment = hit[1]; rest = rest.replace(` ${hit[0]} `, ' '); }
    return { q, equipment, words: rest.trim().split(' ').filter(Boolean) };
  }
  function movementMatches(m, p) {
    const text = movementSearchText(m);
    if (text.includes(p.q)) return true;
    if (p.equipment ? !m.equipment.includes(p.equipment) : p.words.length < 2) return false;
    return p.words.every((w) => text.includes(w));
  }
  function exerciseMatches(ex, p) {
    const label = `${exerciseLabel(ex)} ${exerciseGroupLabel(ex)}`.toLowerCase();
    if (label.includes(p.q)) return true;
    const mv = MOVEMENTS[ex.catalogId];
    if (p.equipment ? (ex.equipment || mv?.defaultEquipment) !== p.equipment : p.words.length < 2) return false;
    const text = mv ? `${label} ${movementSearchText(mv)}` : label;
    return p.words.every((w) => text.includes(w));
  }
  function renderCatalogSheet() {
    document.querySelectorAll('#catTabs button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.catTab === cat.tab)));
    const body = document.getElementById('catControls');
    let chips = '';
    if (cat.tab === 'foods') {
      chips = `<div class="f-scroll"><div class="f-chips" id="catFoodChips" role="radiogroup">
        ${chipHtml('all', 'All', null, cat.cat === 'all')}
        ${SAVED_FOOD_CATEGORIES.filter((c) => CATALOG.foods.some((f) => f.category === c.value)).map((c) => chipHtml(c.value, SAVED_FOOD_CHIP_LABELS[c.value], null, cat.cat === c.value)).join('')}
      </div></div>`;
    }
    body.innerHTML = `
      <div class="search"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        <input type="search" id="catSearch" placeholder="Search ${cat.tab}" aria-label="Search ${cat.tab}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(cat.query)}" />
        <button type="button" class="search-clear" aria-label="Clear search"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
      ${chips}`;
    ['catGroupChips', 'catFoodChips', 'catPackChips'].forEach((id) => { const el = document.getElementById(id); if (el) wireFScroll(el); });
    renderCatalogList();
  }

  const catCheck = (on, disabled) => `<span class="cat-check${on ? ' is-on' : ''}${disabled ? ' is-disabled' : ''}" aria-hidden="true">${on ? CHECK_ICON_SVG : ''}</span>`;

  // What the current tab, filters and search show, as the pick keys of the ones not added yet.
  // Exercises pick their usual equipment, like "Tick the whole pack".
  function catUnaddedKeys() {
    const q = cat.query.trim().toLowerCase();
    if (cat.tab === 'habits') {
      return CATALOG.habits.filter((h) => (!q || h.name.toLowerCase().includes(q)) && !state.exercises.some((e) => e.catalogId === h.id && !e.archived)).map((h) => h.id);
    }
    return CATALOG.foods.filter((f) => (cat.cat === 'all' || f.category === cat.cat) && (!q || f.name.toLowerCase().includes(q)) && !state.food.savedFoods.some((x) => x.catalogId === f.id)).map((f) => f.id);
  }

  function renderCatalogList() {
    const list = document.getElementById('catList');
    const q = cat.query.trim().toLowerCase();
    let html = '';
    if (cat.tab === 'habits') {
      let items = CATALOG.habits;
      if (q) items = items.filter((h) => h.name.toLowerCase().includes(q));
      html = items.map((h) => {
        const have = state.exercises.some((e) => e.catalogId === h.id && !e.archived);
        const on = cat.pick.habits.has(h.id);
        return `
          <div class="entry-row cat-row${have ? ' is-toggled-off' : ''}" data-cat-habit="${h.id}" role="button" tabindex="0">
            ${catCheck(on || have, have)}
            ${itemIconHtml(ITEM_ICONS[h.icon] ? h.icon : 'standing', true)}
            <div class="entry-row-main"><div class="entry-row-title">${escapeHtml(h.name)}</div>
              <div class="entry-row-sub">${escapeHtml((HABIT_REPEATS.find((r) => r[0] === h.repeat) || HABIT_REPEATS[0])[1])} · ${escapeHtml(h.note || '')}</div></div>
            ${have ? '<span class="chip">Added</span>' : ''}
          </div>`;
      }).join('');
    } else {
      let items = CATALOG.foods.filter((f) => cat.cat === 'all' || f.category === cat.cat);
      if (q) items = items.filter((f) => f.name.toLowerCase().includes(q));
      items = items.slice().sort((a, b) => (a.tier === b.tier ? a.name.localeCompare(b.name) : a.tier === 'starter' ? -1 : 1));
      let lastTier = null;
      html = items.map((f) => {
        const have = state.food.savedFoods.some((x) => x.catalogId === f.id);
        const on = cat.pick.foods.has(f.id);
        const head = f.tier !== lastTier && !q ? `<div class="cat-tier">${f.tier === 'starter' ? 'Everyday foods' : 'More foods'}</div>` : '';
        lastTier = f.tier;
        return `${head}
          <div class="entry-row cat-row${have ? ' is-toggled-off' : ''}" data-cat-food="${f.id}" role="button" tabindex="0">
            ${catCheck(on || have, have)}
            ${itemIconHtml(ITEM_ICONS[f.icon] ? f.icon : 'utensils', true)}
            <div class="entry-row-main"><div class="entry-row-title">${escapeHtml(f.name)}</div>
              <div class="entry-row-sub">${escapeHtml(f.serving)} · ${f.calories} cal · ${f.protein != null ? `${f.protein} g protein` : ''}</div></div>
            ${have ? '<span class="chip">Added</span>' : ''}
          </div>`;
      }).join('');
    }
    const unadded = catUnaddedKeys();
    const ticked = unadded.length > 0 && unadded.every((k) => cat.pick[cat.tab].has(k));
    const bulk = unadded.length > 1 ? `<div class="cat-bulk"><span class="muted-text">${unadded.length} not added yet</span>
      <button type="button" class="btn btn-secondary btn-sm" data-cat-tickall="1">${ticked ? 'Clear ticks' : `Tick all ${unadded.length}`}</button></div>` : '';
    list.innerHTML = html ? bulk + html : '<p class="muted-text org-empty">Nothing matches.</p>';
    const n = catPickCount();
    const btn = document.getElementById('catAddBtn');
    btn.disabled = n === 0;
    btn.textContent = n ? `Add ${n} ${cat.tab === 'foods' ? (n === 1 ? 'food' : 'foods') : n === 1 ? 'habit' : 'habits'}` : 'Choose something to add';
  }

  function toggleSet(set, key) { if (set.has(key)) set.delete(key); else set.add(key); }

  function onCatalogClick(ev) {
    const chip = ev.target.closest('[data-chip]');
    if (chip) {
      if (chip.parentElement.id === 'catFoodChips') cat.cat = chip.dataset.chip;
      renderCatalogSheet(); return;
    }
    if (ev.target.closest('[data-cat-tickall]')) {
      const keys = catUnaddedKeys(); const set = cat.pick[cat.tab];
      if (keys.every((k) => set.has(k))) keys.forEach((k) => set.delete(k)); else keys.forEach((k) => set.add(k));
      renderCatalogList(); return;
    }
    const hRow = ev.target.closest('[data-cat-habit]');
    if (hRow) { if (!state.exercises.some((e) => e.catalogId === hRow.dataset.catHabit && !e.archived)) toggleSet(cat.pick.habits, hRow.dataset.catHabit); renderCatalogList(); return; }
    const fRow = ev.target.closest('[data-cat-food]');
    if (fRow) { if (!state.food.savedFoods.some((x) => x.catalogId === fRow.dataset.catFood)) toggleSet(cat.pick.foods, fRow.dataset.catFood); renderCatalogList(); }
  }

  function applyCatalogPicks() {
    let added = 0; let label = 'exercise';
    if (cat.tab === 'habits') {
      label = 'habit';
      cat.pick.habits.forEach((id) => { if (CATALOG_HABITS[id]) added += addCatalogHabit(CATALOG_HABITS[id]); });
    } else {
      label = 'food';
      const byId = Object.fromEntries(CATALOG.foods.map((f) => [f.id, f]));
      cat.pick.foods.forEach((id) => { if (byId[id]) added += addCatalogFood(byId[id]); });
    }
    if (!save()) return;
    closeModal();
    toast(added ? `Added ${added} ${label}${added === 1 ? '' : 's'}` : 'Nothing new to add', { kind: added ? 'done' : 'info' });
    renderAll();
  }

  // Transient UI state (never saved).
  // seg: 'mine' (starred, then recent) | 'fav' | 'recent' | 'all'.
  const logEx = { seg: 'mine', group: 'all', query: '', showAll: false, pickerOpen: false, libShown: 40 };
  const LOG_LIST_LIMIT = 6;
  // Until something is starred or logged, these lead the list, after any exercise with a goal.
  const STARTER_LIFTS = ['cat_mv_bench_press', 'cat_mv_squat', 'cat_mv_deadlift', 'cat_mv_ohp', 'cat_mv_lat_pulldown', 'cat_mv_pullups', 'cat_mv_running'];
  const PICKER_SHOWS = [['mine', 'Starred and recent'], ['fav', 'Favorites'], ['recent', 'Recent'], ['all', 'All']];

  function toggleExerciseFavorite(id) {
    const ex = exerciseById(id);
    if (!ex) return;
    ex.favorite = !isFavoriteExercise(ex);
    if (!save()) return;
    renderLogExercisePicker();
    renderExerciseManageList();
  }

  // The whole exercise list beyond the user's own: catalog movements they have no exercise for
  // yet, in the areas they track. The most used movements come first, and within each tier the
  // names that start with the search.
  const LIB_PAGE = 40;
  const TIER_RANK = { starter: 0, library: 1, more: 2 };
  function libraryMovements(q, group) {
    const p = parseExerciseQuery(q);
    // With equipment named, a movement is hidden only when that variant is already the user's.
    const have = p.equipment ? (m) => state.exercises.some((e) => e.catalogId === m.id && (e.equipment || m.defaultEquipment) === p.equipment) : ((ids) => (m) => ids.has(m.id))(new Set(state.exercises.filter((e) => e.catalogId).map((e) => e.catalogId)));
    const term = p.words.join(' ') || p.q;
    const fit = (m) => {
      const n = m.name.toLowerCase();
      if (!q) return 0;
      if (!movementMatches(m, p)) return 0;
      if (n.startsWith(term)) return 1;
      if (n.split(/[\s(-]+/).some((w) => w.startsWith(term))) return 2;
      return 3;
    };
    return WORKOUT_MOVEMENTS
      .filter((m) => !have(m) && F.exerciseTracked(state.settings, { kind: m.kind, section: 'accessory' }) && (group === 'all' || m.group === group))
      .map((m) => [m, fit(m)])
      .filter(([, f]) => !q || f)
      .sort(([x, fx], [y, fy]) => TIER_RANK[x.tier] - TIER_RANK[y.tier] || fx - fy || x.name.localeCompare(y.name))
      .map(([m]) => m);
  }
  function libRowHtml(m, eq) {
    // The main muscles first; equipment is picked on the lift screen, so the row only says how
    // many kinds there are, or the one the search named.
    if (typeof eq !== 'string' || !m.equipment.includes(eq)) eq = '';
    const muscles = (m.primary || []).map((id) => MUSCLE_LABELS[id]).join(', ');
    const gear = eq ? equipmentLabel(eq) : m.equipment.length > 1 ? `${m.equipment.length} equipment options` : m.equipment.map(equipmentLabel).join('');
    const sub = [muscles, gear].filter(Boolean).join(' · ');
    const art = { catalogId: m.id, kind: m.kind, ...(eq && { equipment: eq }) };
    const icon = exerciseArtSvg(art) ? exerciseIconHtml(art, true) : itemIconHtml(ITEM_ICONS[m.icon] ? m.icon : 'dumbbell', true);
    return `<div class="entry-row" data-lib="${m.id}"${eq ? ` data-eq="${eq}"` : ''} role="button" tabindex="0">
      ${icon}
      <div class="entry-row-main"><div class="entry-row-title">${escapeHtml(m.name)}</div><div class="entry-row-sub">${escapeHtml(sub)}</div></div>
      ${starButtonHtml('data-fav-lib', m.id, false)}
    </div>`;
  }
  function libSectionHtml(title, list, eq) {
    if (!list.length) return '';
    const shown = list.slice(0, logEx.libShown);
    const rest = list.length - shown.length;
    return `<div class="cat-tier">${title}<span class="n">${list.length.toLocaleString()}</span></div>${shown.map((m) => libRowHtml(m, eq)).join('')}` +
      (rest ? `<button type="button" class="link-btn lib-more" data-lib-more="1">Show ${Math.min(rest, LIB_PAGE)} more of ${rest} ${uiIcon('chevron-right')}</button>` : '');
  }

  // Opening a movement from the whole list makes a working copy so it can be logged. Until a set,
  // a star, a goal or an edit makes it the user's own, it is removed again on the way out.
  const trialIds = new Set();
  function openLibraryMovement(mvId, star, want) {
    const mv = MOVEMENTS[mvId];
    if (!mv) return;
    const eq = want && mv.equipment.includes(want) ? want : mv.defaultEquipment || null;
    addCatalogMovement(mv, eq ? [eq] : []);
    const ex = variantRecord(mv.id, eq);
    if (!ex) return;
    if (star) ex.favorite = true;
    else trialIds.add(ex.id);
    if (!save()) return;
    renderAll();
    if (!star) chooseLogExercise(ex.id);
  }
  function pruneTrials(keepId) {
    let gone = 0;
    [...trialIds].forEach((id) => {
      if (id === keepId) return;
      trialIds.delete(id);
      const ex = exerciseById(id);
      if (!ex || entriesFor(id).length || isFavoriteExercise(ex) || ex.goal != null || ex.distanceGoal != null || ex.paceGoal != null || setDrafts.has(id)) return;
      state.exercises = state.exercises.filter((e) => e.id !== id);
      gone += 1;
    });
    if (gone) save();
  }

  function renderLogExercisePicker() {
    const lastMap = lastEntryMap();
    const q = logEx.query.trim().toLowerCase();
    const active = activeExercises().filter((e) => !isDailyEx(e));
    const favs = active.filter(isFavoriteExercise);
    const recent = active.filter((e) => lastMap[e.id]).sort((a, b) => lastMap[b.id].k.localeCompare(lastMap[a.id].k));
    const byName = (a, b) => a.name.localeCompare(b.name);
    const searching = !!q;
    const seg = searching ? 'all' : logEx.seg;
    // A lift with sets waiting to be saved comes first.
    const drafted = active.filter((e) => typedRows(setDrafts.get(e.id) || {}));
    const mine = drafted.concat(favs.concat(recent.filter((e) => !isFavoriteExercise(e))).filter((e) => !drafted.includes(e)));
    // Before anything is logged: the user's own (goals from setup) and then popular lifts.
    const withGoal = (e) => e.goal != null || e.distanceGoal != null || e.paceGoal != null;
    let base = seg === 'mine' ? (recent.length ? mine : mine.concat(active.filter((e) => withGoal(e) && !mine.includes(e))))
      : seg === 'fav' ? favs : seg === 'recent' ? recent : active.slice().sort(byName);
    // Search looks through every exercise, Routine rep items included, and lists the ones with
    // entries first, so a logged item is never hidden behind an unused one of a similar name.
    const parsed = parseExerciseQuery(q);
    if (searching) {
      base = activeExercises().filter((e) => e.kind !== 'habit')
        .filter((e) => exerciseMatches(e, parsed))
        .sort((a, b) => (lastMap[b.id] ? 1 : 0) - (lastMap[a.id] ? 1 : 0) || byName(a, b));
    }
    const browsing = searching || seg === 'all';
    const libAll = browsing ? libraryMovements(q, 'all') : [];

    const counts = {};
    base.forEach((e) => { const g = exerciseGroup(e); counts[g] = (counts[g] || 0) + 1; });
    libAll.forEach((m) => { counts[m.group] = (counts[m.group] || 0) + 1; });
    if (logEx.group !== 'all' && !counts[logEx.group]) logEx.group = 'all';
    logEx.groups = EXERCISE_GROUPS.filter(([g]) => counts[g]).map(([g, label]) => [g, label, counts[g]]);
    syncPickerFilter('logEx', searching ? null : pickerFilterText(logEx.seg, logEx.group === 'all' ? '' : EXERCISE_GROUP_LABELS[logEx.group]));

    const filtered = logEx.group === 'all' ? base : base.filter((e) => exerciseGroup(e) === logEx.group);
    const lib = logEx.group === 'all' ? libAll : libAll.filter((m) => m.group === logEx.group);
    // Popular lifts stay under the user's own until five different exercises have been logged.
    const loggedKinds = new Set(state.entries.map((e) => exerciseById(e.exerciseId)).filter((ex) => ex && !isDailyEx(ex)).map((ex) => ex.id)).size;
    const popular = seg === 'mine' && !searching && loggedKinds < 5
      ? STARTER_LIFTS.map((id) => MOVEMENTS[id]).filter((m) => m && !state.exercises.some((e) => e.catalogId === m.id) && F.exerciseTracked(state.settings, { kind: m.kind, section: 'accessory' }))
      : [];
    const limited = !browsing && logEx.group === 'all' && !logEx.showAll && filtered.length > LOG_LIST_LIMIT;
    const shown = limited ? filtered.slice(0, LOG_LIST_LIMIT) : filtered;

    const list = document.getElementById('logExList');
    const rows = shown.map((ex) => `
        <div class="entry-row" data-pick="${ex.id}" role="button" tabindex="0">
          ${exerciseIconHtml(ex, true)}
          <div class="entry-row-main">
            <div class="entry-row-title">${exerciseLabelHtml(ex)}</div>
            <div class="entry-row-sub">${isDailyEx(ex) ? 'Daily · ' : ''}${escapeHtml(pickTarget(ex, true) || exercisePickSub(ex, lastMap))}</div>
          </div>
          ${starButtonHtml('data-fav', ex.id, isFavoriteExercise(ex))}
        </div>`).join('');
    const libHtml = popular.length ? `<div class="cat-tier">${recent.length ? 'Popular' : 'Popular to start'}</div>${popular.map((m) => libRowHtml(m)).join('')}` : libSectionHtml(searching ? 'All exercises' : 'More exercises', lib, parsed.equipment);
    if (!shown.length && !libHtml) {
      let msg;
      if (searching) msg = `No exercises match "${escapeHtml(logEx.query.trim())}".`;
      else if (seg === 'fav') msg = 'No favorites yet. Tap the ☆ on an exercise to keep it here.';
      else if (seg === 'recent') msg = 'Nothing logged yet. Exercises you log show up here.';
      else msg = 'No exercises in this group.';
      list.innerHTML = `<p class="muted-text org-empty">${msg}</p>` + (searching ? `<button type="button" class="btn btn-secondary btn-sm" data-org-add="exercise">Create your own</button>` : '');
    } else {
      list.innerHTML = (shown.length && (libHtml || searching) ? `<div class="cat-tier">Yours<span class="n">${filtered.length}</span></div>` : '') + rows + libHtml +
        (searching ? `<button type="button" class="btn btn-secondary btn-sm lib-create" data-org-add="exercise">Not here? Create your own</button>` : '');
    }
    const more = document.getElementById('logExShowAll');
    more.hidden = !limited;
    if (limited) more.innerHTML = `${seg === 'fav' ? 'Show all favorites' : seg === 'recent' ? 'Show all recent' : `Show all ${filtered.length}`} ${uiIcon('chevron-right')}`;
    // Starred and recent is a short list, so its way out is the whole list.
    if (seg === 'mine' && !searching && logEx.group === 'all') {
      more.hidden = false;
      more.innerHTML = `Browse all ${(active.length + libraryMovements('', 'all').length).toLocaleString('en-US')} exercises ${uiIcon('chevron-right')}`;
    }
  }

  // Above the sets: the exercise's drawing and muscles, small or large (remembered), and a way
  // to its technique notes. The header above stays text only.
  function renderLiftPicture(ex) {
    const host = byId('liftPic');
    const art = ex && exerciseArtSvg(ex);
    // Cues are written for the movement's usual equipment; with other equipment they would give
    // the wrong advice ("eyes under the bar" on a dumbbell press), so they are left out.
    const usual = ex && MOVEMENTS[ex.catalogId] && MOVEMENTS[ex.catalogId].defaultEquipment;
    const cues = ex && ex.catalogId && (!ex.equipment || !usual || ex.equipment === usual) && window.FitTechnique && window.FitTechnique.cues[ex.catalogId];
    const muscles = ex && countsForMuscles(ex) ? musclesText(exerciseMuscles(ex)) : '';
    host.hidden = !art && !cues;
    if (host.hidden) { host.innerHTML = ''; return; }
    const large = state.settings.liftPicture === 'large' && !!art;
    host.classList.toggle('is-large', large);
    host.innerHTML = `${art ? `<button type="button" class="lift-pic-art" data-pic-size aria-expanded="${large}" aria-label="${large ? 'Smaller picture' : 'Bigger picture'}">${art}</button>` : ''}
      <div class="lift-pic-text">${muscles && muscles !== 'None' ? `<span class="lift-pic-muscles">${escapeHtml(muscles)}</span>` : ''}
        ${cues ? `<button type="button" class="link-btn" data-technique>How to do it ${uiIcon('chevron-right')}</button>` : ''}</div>`;
    host.querySelector('[data-pic-size]')?.addEventListener('click', () => {
      state.settings.liftPicture = large ? 'small' : 'large';
      save();
      renderLiftPicture(ex);
    });
    host.querySelector('[data-technique]')?.addEventListener('click', () => openTechnique(ex));
  }
  function openTechnique(ex) {
    const T = window.FitTechnique;
    const t = T.cues[ex.catalogId];
    const mv = MOVEMENTS[ex.catalogId];
    const art = exerciseArtSvg(ex);
    const list = (title, items) => `<h3 class="tech-head">${title}</h3><ul class="tech-list">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`;
    const other = mv && mv.defaultEquipment && ex.equipment && ex.equipment !== mv.defaultEquipment;
    openModal(`
      <div class="modal-title-row"><h2>${exerciseLabelHtml(ex)}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      ${art ? `<div class="tech-art">${art}</div>` : ''}
      <p class="muted-text">${escapeHtml(musclesText(exerciseMuscles(ex)))}</p>
      ${list('Set up', t.setup)}${list('Move', t.move)}${list('Avoid', t.avoid)}
      ${other ? `<p class="muted-text field-hint">Written for the ${escapeHtml(equipmentLabel(mv.defaultEquipment).toLowerCase())} version; the same points hold with ${escapeHtml(equipmentLabel(ex.equipment).toLowerCase())}.</p>` : ''}
      <p class="muted-text field-hint">Reminders for a lift you already know, not coaching. Stop if something hurts.</p>
      <details class="compact-fold"><summary>Sources ${CHEVRON_RIGHT_SVG}</summary><ol class="tech-src">${t.src.map((k) => `<li>${escapeHtml(T.sources[k])}</li>`).join('')}</ol></details>`);
  }

  function renderLogExerciseHead() {
    const head = document.getElementById('logExerciseHead');
    const ex = exerciseById(document.getElementById('logExercise').value);
    renderLiftPicture(ex);
    if (!ex) { head.innerHTML = ''; return; }
    // The equipment chips below name the variant, so the title is just the movement.
    const variants = variantChipsHtml(ex);
    const compact = focusedSets(ex);
    const mv = variants && MOVEMENTS[ex.catalogId];
    const menu = compact && mv ? `<label class="range-menu"><select aria-label="Equipment" class="lift-equipment">
      ${mv.equipment.map((eq) => {
        const known = variantRecord(mv.id, eq) || legacyVariantMatch(mv, eq);
        return `<option value="${eq}"${eq === ex.equipment ? ' selected' : ''}>${known ? '' : '+ '}${escapeHtml(equipmentLabel(eq))}</option>`;
      }).join('')}</select>${uiIcon('chevron-down')}</label>` : '';
    head.innerHTML = `
      <div class="log-head-main">
        ${compact ? '' : '<div class="log-head-label">Logging</div>'}
        <div class="log-head-name">${variants ? escapeHtml(ex.name) : exerciseLabelHtml(ex)}</div>
        ${compact ? menu : `<div class="entry-row-sub">${escapeHtml(exercisePickSub(ex, lastEntryMap()))}</div>`}
      </div>
      <button type="button" class="btn btn-secondary btn-sm" id="logChangeBtn">Change</button>
      ${showPlan(ex) ? '<button type="button" class="link-btn" id="sessionPlan">Plan</button>' : ''}
      <button type="button" class="modal-close lift-close" data-close-lift aria-label="Close lift">${CLOSE_ICON_SVG}</button>
      ${compact ? '' : variants}`;
    if (showPlan(ex)) head.querySelector('#sessionPlan').onclick = () => document.querySelector('#logForm .lift-info').click();
    function changeVariant(eq) {
      let target = variantRecord(mv.id, eq) || legacyVariantMatch(mv, eq);
      if (!target) {
        addCatalogMovement(mv, [eq]);
        target = variantRecord(mv.id, eq);
        if (target) trialIds.add(target.id);
        if (!save()) return;
        renderAll();
      }
      if (target && target.id !== ex.id) {
        openLogFor(target.id);
        if (setDrafts.has(ex.id)) toast('Draft kept for ' + equipmentLabel(ex.equipment) + '. Switch back to resume.', { kind: 'info' });
      }
    }
    head.querySelectorAll('[data-variant]').forEach((btn) => btn.addEventListener('click', () => changeVariant(btn.dataset.variant)));
    head.querySelector('.lift-equipment')?.addEventListener('change', (ev) => changeVariant(ev.target.value));
  }


  // Equipment chips on the Log form: switch to (or start) the same movement
  // on other equipment. Each variant keeps its own records and goals.
  function variantChipsHtml(ex) {
    const mv = ex.catalogId && Object.hasOwn(MOVEMENTS, ex.catalogId) && MOVEMENTS[ex.catalogId];
    if (!mv || mv.equipment.length < 2) return '';
    return `<div class="variant-chips" role="group" aria-label="Equipment">${mv.equipment.map((eq) => {
      const rec = variantRecord(mv.id, eq) || legacyVariantMatch(mv, eq);
      const current = (ex.equipment || null) === eq;
      return `<button type="button" class="variant-chip${current ? ' is-active' : ''}${rec ? '' : ' is-new'}" data-variant="${eq}" aria-pressed="${current}">${rec ? '' : '+ '}${escapeHtml(equipmentLabel(eq))}</button>`;
    }).join('')}</div>`;
  }

  // Decides what shows on Log > Workout: the picker (nothing chosen, or "Switch
  // exercise" open) or the form, plus the "Switch exercise" row.
  function syncLogWorkoutUI() {
    const on = logCategory === 'workout' && availableDomainCategories().length > 0;
    const select = document.getElementById('logExercise');
    const ex = exerciseById(select.value);
    if (!ex) logEx.pickerOpen = false;
    const pickerShown = on;
    const formShown = on && !!ex && !logEx.pickerOpen;
    const form = document.getElementById('logForm');
    document.getElementById('logExercisePicker').hidden = !pickerShown;
    // The entry opens only where it can be seen: on Log, not while Log is out of sight.
    if (formShown) { if (!byId('view-log').hidden) showLogPage(form); }
    else if (logPage === form) dropLogPage();
    else form.hidden = true;
    // From the list, the way back to a lift only shows while it has sets waiting to be saved.
    const unsaved = !!ex && (!!pendingSession(ex.id) || !!setDrafts.get(ex.id)?.rows?.some((r) => r.edited && (r.reps || r.weight != null || r.addedWeight != null)));
    // The way back to an exercise in progress is its row on the bottom bar.
    document.getElementById('logSwitchCard').hidden = true;
    if (on) renderLogGlance();
    if (pickerShown) renderLogExercisePicker();
    if (formShown) renderLogExerciseHead();
    updateSessionUI();
    if (on && ex) {
      document.getElementById('logSwitchBtn').innerHTML = logEx.pickerOpen
        ? `<span>Continue ${exerciseLabelHtml(ex)}<span class="muted-text">Sets not saved yet</span></span>${uiIcon('chevron-up')}`
        : `<span>Switch exercise<span class="muted-text">Search or browse your list</span></span>${uiIcon('chevron-down')}`;
    }
  }

  function chooseLogExercise(id) {
    pruneTrials(id);
    const select = document.getElementById('logExercise');
    select.value = id;
    select.dispatchEvent(new Event('change'));
    const form = document.getElementById('logForm');
    if (!form.hidden && form.scrollIntoView) form.scrollIntoView({ block: 'nearest' });
  }

  // "Favorites · Chest", or nothing for the default list.
  function pickerFilterText(seg, groupLabel) {
    const parts = [seg === 'mine' ? '' : PICKER_SHOWS.find((s) => s[0] === seg)[1], groupLabel].filter(Boolean);
    return parts.join(' · ');
  }
  // The filter button lights up while a filter is on, and a line under search says which.
  function syncPickerFilter(prefix, text) {
    document.getElementById(`${prefix}FilterBtn`).classList.toggle('is-on', !!text);
    const note = document.getElementById(`${prefix}FilterNote`);
    note.hidden = !text;
    if (text) note.querySelector('span').textContent = `Showing ${text}`;
  }
  function wirePickerFilter(prefix, current) {
    document.getElementById(`${prefix}FilterBtn`).addEventListener('click', () => openPickerFilter(current));
    document.getElementById(`${prefix}FilterNote`).querySelector('button').addEventListener('click', () => { const c = current(); c.set((c.shows || PICKER_SHOWS)[0][0], 'all'); });
  }
  // One sheet for every picker: what to show, and which group. A tap applies at once.
  function openPickerFilter(current) {
    const paint = () => {
      const c = current();
      openModal(`
        <div class="modal-title-row"><h2>${c.title}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
        <div class="form-card">
          <div class="field"><span class="field-label">Show</span><div class="f-chips is-wrap" id="pickerShow" role="radiogroup" aria-label="Show">${(c.shows || PICKER_SHOWS).map(([v, label, n]) => chipHtml(v, label, n == null ? null : n, c.show === v)).join('')}</div></div>
          ${c.groups.length > 1 ? `<div class="field"><span class="field-label">${c.groupLabel}</span><div class="f-chips is-wrap" id="pickerGroup" role="radiogroup" aria-label="${c.groupLabel}">${chipHtml('all', 'All', null, c.group === 'all')}${c.groups.map(([v, label, n]) => chipHtml(v, label, n, c.group === v)).join('')}</div></div>` : ''}
          ${c.sorts ? `<div class="field"><span class="field-label">Sort by</span><div class="f-chips is-wrap" id="pickerSort" role="radiogroup" aria-label="Sort by">${c.sorts.map(([v, label]) => chipHtml(v, label, null, c.sort === v)).join('')}</div></div>` : ''}
          <button type="button" class="btn btn-primary btn-block" data-action="close-modal">Done</button>
        </div>`);
      const on = (id, apply) => { const el = document.getElementById(id); if (el) el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-chip]'); if (b) { apply(b.dataset.chip); paint(); } }); };
      on('pickerShow', (v) => c.set(v, 'all'));
      on('pickerGroup', (v) => c.set(c.show, v));
      on('pickerSort', (v) => c.setSort(v));
    };
    paint();
  }

  function wireLogExercisePicker() {
    wirePickerFilter('logEx', () => ({
      title: 'Filter exercises', groupLabel: 'Muscle group', show: logEx.seg, group: logEx.group, groups: logEx.groups || [],
      set: (seg, group) => { logEx.seg = seg; logEx.group = group; logEx.showAll = false; logEx.libShown = LIB_PAGE; renderLogExercisePicker(); },
    }));
    document.getElementById('logExSearch').addEventListener('input', (ev) => {
      logEx.query = ev.target.value; logEx.group = 'all'; logEx.libShown = LIB_PAGE;
      renderLogExercisePicker();
    });
    const list = document.getElementById('logExList');
    const pick = (ev) => {
      const star = ev.target.closest('[data-fav]');
      if (star) { ev.stopPropagation(); toggleExerciseFavorite(star.dataset.fav); return; }
      const libStar = ev.target.closest('[data-fav-lib]');
      if (libStar) { ev.stopPropagation(); openLibraryMovement(libStar.dataset.favLib, true, libStar.closest('[data-lib]')?.dataset.eq); return; }
      if (ev.target.closest('[data-lib-more]')) { logEx.libShown += LIB_PAGE; renderLogExercisePicker(); return; }
      const add = ev.target.closest('[data-org-add]');
      if (add) { openExerciseForm(null, { name: logEx.query.trim() }); return; }
      const lib = ev.target.closest('[data-lib]');
      if (lib) { openLibraryMovement(lib.dataset.lib, false, lib.dataset.eq); return; }
      const row = ev.target.closest('[data-pick]');
      if (row) chooseLogExercise(row.dataset.pick);
    };
    list.addEventListener('click', pick);
    list.addEventListener('keydown', onEnterOrSpace(pick));
    document.getElementById('logExShowAll').addEventListener('click', () => { if (logEx.seg === 'mine') logEx.seg = 'all'; logEx.showAll = true; logEx.libShown = LIB_PAGE; renderLogExercisePicker(); });
    document.getElementById('logSwitchBtn').addEventListener('click', () => { logEx.pickerOpen = !logEx.pickerOpen; syncLogWorkoutUI(); });
    document.getElementById('logExerciseHead').addEventListener('click', (ev) => {
      if (ev.target.closest('#logChangeBtn')) { logEx.pickerOpen = true; syncLogWorkoutUI(); }
    });
  }

  const manageEx = { query: '', filter: 'used', open: {} };
  // 'used' is the default: logged, starred or with a goal. The catalog fills All.
  const MANAGE_EX_FILTERS = [['used', 'In use'], ['all', 'All'], ['goal', 'Goals'], ['accessory', 'Log only']];
  function manageExMatchesFilter(ex, f) {
    if (f === 'used') return isFavoriteExercise(ex) || sectionOf(ex) === 'goal' || entriesFor(ex.id).length > 0;
    return f === 'all' || sectionOf(ex) === f;
  }

  function manageExRowHtml(ex, { star = true } = {}) {
    return `
      <div class="entry-row is-manage${ex.archived ? ' is-toggled-off' : ''}" data-exercise-id="${ex.id}">
        ${exerciseIconHtml(ex, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${exerciseLabelHtml(ex)}</div>
          ${manageRowSub(ex)}
        </div>
        <div class="entry-row-actions">
          ${ex.archived ? `<button class="btn btn-secondary btn-sm" data-action="unarchive-exercise" data-id="${ex.id}">Unarchive</button>` : ''}
          <button class="icon-btn" data-action="edit-exercise" data-id="${ex.id}" aria-label="Edit">${EDIT_ICON_SVG}</button>
        </div>
        ${ex.archived || !star ? '' : starButtonHtml('data-fav', ex.id, isFavoriteExercise(ex))}
      </div>`;
  }

  // A collapsible group in a Manage list: header with a count, then its rows when open.
  function manageGroupHtml(s, open, rowHtml) {
    return `<div class="g-sec">
        <button type="button" class="g-head" data-sec="${s.key}" aria-expanded="${open}">${uiIcon(open ? 'chevron-down' : 'chevron-right')}<span>${s.label}</span><span class="n">${s.items.length}</span></button>
        ${open ? `<div class="g-list">${s.items.map(rowHtml).join('')}</div>` : ''}
      </div>`;
  }

  function renderExerciseManageList() {
    if (!renderDomainTrackToggle('workout')) return;
    const wrap = document.getElementById('exerciseManageList');
    const q = manageEx.query.trim().toLowerCase();
    const parsed = parseExerciseQuery(q);
    const matchesQ = (ex) => !q || exerciseMatches(ex, parsed);
    const queried = state.exercises.filter((ex) => !isDailyEx(ex)).filter(matchesQ);

    const fcounts = {};
    MANAGE_EX_FILTERS.forEach(([f]) => { fcounts[f] = queried.filter((ex) => manageExMatchesFilter(ex, f)).length; });
    if (!fcounts[manageEx.filter]) manageEx.filter = 'all';
    manageEx.shows = MANAGE_EX_FILTERS.filter(([f]) => f === 'used' || f === 'all' || fcounts[f]).map(([f, label]) => [f, label, fcounts[f]]);
    syncPickerFilter('exManage', q || manageEx.filter === 'used' || !state.exercises.some((e) => !isDailyEx(e)) ? null : MANAGE_EX_FILTERS.find(([f]) => f === manageEx.filter)[1]);

    const visible = queried.filter((ex) => manageExMatchesFilter(ex, manageEx.filter));
    const active = visible.filter((e) => !e.archived);
    const archived = visible.filter((e) => e.archived);
    const pinned = active.filter(isFavoriteExercise);
    const rest = active.filter((e) => !isFavoriteExercise(e));
    const sections = [{ key: 'pinned', label: '★ Favorites', items: pinned }];
    EXERCISE_GROUPS.forEach(([g, label]) => sections.push({ key: g, label, items: rest.filter((e) => exerciseGroup(e) === g) }));
    sections.push({ key: 'archived', label: 'Archived', items: archived });

    // A small list opens fully; a long one starts with just Pinned open so
    // the group headers (with counts) are what you scan.
    const totalActive = state.exercises.filter((e) => !e.archived && !isDailyEx(e)).length;
    const tools = wrap.parentElement.querySelector('.manage-tools');
    if (totalActive && tools.previousElementSibling !== wrap) wrap.after(tools);
    else if (!totalActive && tools.nextElementSibling !== wrap) wrap.before(tools);
    const filtering = !!q || manageEx.filter !== 'all';
    const isOpen = (key) => {
      if (filtering) return true;
      if (key in manageEx.open) return manageEx.open[key];
      if (key === 'archived') return false;
      return key === 'pinned' || totalActive <= 12;
    };

    const html = sections.filter((s) => s.items.length).map((s) => manageGroupHtml(s, isOpen(s.key), (ex) => manageExRowHtml(ex))).join('');
    wrap.innerHTML = html
      ? `<div class="card org-card">${html}</div>`
      : state.exercises.some((e) => !isDailyEx(e)) ? '<div class="card org-card"><p class="muted-text org-empty">No exercises match.</p></div>'
        // Every exercise can be logged without adding it here first, so the empty list says so.
        : `<div class="card org-card"><p class="muted-text org-empty">No saved exercises yet. Any exercise can be logged straight from the list in Log; the ones you log, star or give a goal are kept here.</p>
          <button type="button" class="btn btn-secondary btn-block" data-browse-exercises>Browse exercises</button></div>`;
    wrap.querySelector('[data-browse-exercises]')?.addEventListener('click', () => { logEx.seg = 'all'; logEx.pickerOpen = true; openLogCategory('workout'); });
  }

  function wireManageExercises() {
    document.getElementById('exManageSearch').addEventListener('input', (ev) => { manageEx.query = ev.target.value; renderExerciseManageList(); });
    wirePickerFilter('exManage', () => ({
      title: 'Filter exercises', shows: manageEx.shows || MANAGE_EX_FILTERS, show: manageEx.filter, group: 'all', groups: [],
      set: (filter) => { manageEx.filter = filter; renderExerciseManageList(); },
    }));
    document.getElementById('exerciseManageList').addEventListener('click', (ev) => {
      const star = ev.target.closest('[data-fav]');
      if (star) { toggleExerciseFavorite(star.dataset.fav); return; }
      const head = ev.target.closest('[data-sec]');
      if (head) {
        const key = head.dataset.sec;
        manageEx.open[key] = head.getAttribute('aria-expanded') !== 'true';
        renderExerciseManageList();
        return;
      }
      const edit = ev.target.closest('[data-action="edit-exercise"]');
      if (edit) { openExerciseForm(edit.dataset.id); return; }
      const un = ev.target.closest('[data-action="unarchive-exercise"]');
      if (un) {
        const ex = exerciseById(un.dataset.id);
        if (!ex) return;
        ex.archived = false;
        if (!save()) return;
        toast('Exercise unarchived');
        renderAll();
      }
    });
  }

  // Manage > Routine: every habit and daily rep target, split into Habits, Daily reps and
  // Archived. Editing, archiving and the catalog work as they do for exercises.
  const manageDailyOpen = {};
  function renderDailyManageList() {
    if (!renderDomainTrackToggle('daily')) return;
    const wrap = document.getElementById('dailyManageList');
    const items = state.exercises.filter(isDailyEx);
    const byName = (a, b) => a.name.localeCompare(b.name);
    const live = items.filter((e) => !e.archived);
    const sections = [
      { key: 'habits', label: 'Habits', items: live.filter((e) => e.kind === 'habit').sort(byName) },
      { key: 'reps', label: 'Daily reps', items: live.filter((e) => e.kind !== 'habit').sort(byName) },
      { key: 'archived', label: 'Archived', items: items.filter((e) => e.archived).sort(byName) },
    ].filter((s) => s.items.length);
    const isOpen = (key) => (key in manageDailyOpen ? manageDailyOpen[key] : key !== 'archived');
    wrap.innerHTML = items.length
      ? `<div class="card org-card">${sections.map((s) => manageGroupHtml(s, isOpen(s.key), (ex) => manageExRowHtml(ex, { star: false }))).join('')}</div>`
      : `<div class="card org-card"><p class="muted-text org-empty">Nothing here yet. Add a habit like Creatine or Stretching, or a daily rep target like Push-ups.</p></div>`;
  }

  function wireManageDaily() {
    document.querySelectorAll('#manageDailyPanel [data-action="add-daily"]').forEach((btn) => btn.addEventListener('click', () => openExerciseForm(null, { section: 'daily' })));
    document.getElementById('dailyManageList').addEventListener('click', (ev) => {
      const head = ev.target.closest('[data-sec]');
      if (head) {
        manageDailyOpen[head.dataset.sec] = head.getAttribute('aria-expanded') !== 'true';
        renderDailyManageList();
        return;
      }
      const edit = ev.target.closest('[data-action="edit-exercise"]');
      if (edit) { openExerciseForm(edit.dataset.id); return; }
      const un = ev.target.closest('[data-action="unarchive-exercise"]');
      if (un) {
        const ex = exerciseById(un.dataset.id);
        if (!ex) return;
        ex.archived = false;
        if (!save()) return;
        toast('Unarchived');
        renderAll();
      }
    });
  }

  // savedFoodId -> sortable date+id of its last use. Entries from a saved food
  // carry its id; older ones match by the note holding its name.
  function savedFoodLastUsedMap() {
    const byName = {};
    state.food.savedFoods.forEach((f) => { byName[f.name] = f.id; });
    const m = {};
    state.food.entries.forEach((e) => {
      const id = e.savedFoodId || (e.note && byName[e.note]);
      if (!id) return;
      const k = e.date + e.id;
      if (!m[id] || k > m[id]) m[id] = k;
    });
    return m;
  }
  function savedFoodCategoryLabel(food) {
    const c = SAVED_FOOD_CATEGORIES.find((x) => x.value === (food.category || 'other'));
    return c ? c.label : 'Other';
  }
  const SAVED_FOOD_CHIP_LABELS = { meal: 'Meals', snack: 'Snacks', drink: 'Drinks', other: 'Other' };
  function toggleSavedFoodFavorite(id) {
    const f = savedFoodById(id);
    if (!f) return;
    f.favorite = !f.favorite;
    if (!save()) return;
    renderSavedFoodLogList();
    renderSavedFoodManageList();
  }

  function populateExerciseSelect(select, { includeArchived = false } = {}) {
    const list = includeArchived ? state.exercises : activeExercises();
    const groups = groupBySection(list);
    let html = '';
    ['goal', 'daily', 'accessory'].forEach((sec) => {
      if (!groups[sec].length) return;
      html += `<optgroup label="${SECTION_LABELS[sec]}">` +
        groups[sec].map((ex) => `<option value="${ex.id}">${exerciseLabelHtml(ex)}${ex.archived ? ' (archived)' : ''}</option>`).join('') +
        `</optgroup>`;
    });
    html += `<option value="__add_new__">+ Add new exercise…</option>`;
    select.innerHTML = html;
  }

  // The Log tab switches between Workout, Routine, Body, Water and Food with a segmented
  // control; they share the "Recent entries" list. availableDomainCategories()
  // says which are shown.
  let logCategory = 'workout';

  // Inline SVG icons are Lucide (https://lucide.dev, ISC license), copied in so
  // the app works offline: 24x24 viewBox, stroke currentColor, width 2, round caps.
  // Edit (pencil) glyph for a detail modal's title row.
  const EDIT_ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>';

  // Modal close button and the set-row remove button (Lucide `x`).
  const CLOSE_ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

  // Back link in the "Next session" modal (Lucide `chevron-left`).
  const BACK_CHEVRON_ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';

  // Leading "+" on the Add exercise / tracker / cup buttons (Lucide `plus`).

  // The day-streak flame (see renderSummary); Lucide `flame`.
  const FLAME_ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/></svg>';

  // Icons for the five domain tabs (Workout, Routine, Body, Water, Food), shared by Log,
  // History and Manage. They resolve to ITEM_ICONS (js/icons.js); getters because
  // ITEM_ICONS is declared further down.
  const DOMAIN_TAB_ICONS = {
    get workout() { return itemIconSvg('dumbbell'); },
    get measurements() { return itemIconSvg('ruler'); },
    get water() { return itemIconSvg('droplets'); },
    get food() { return itemIconSvg('apple'); },
    get daily() { return STATIC_ICONS.daily; },
  };

  // Icons for the static `data-icon="name"` spots in index.html (and the trophy
  // on the Strength level card). Same Lucide style as every icon above.
  const lucide = (paths) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const CHEVRON_RIGHT_SVG = lucide('<path d="m9 18 6-6-6-6"/>');
  const CHECK_ICON_SVG = lucide('<path d="M20 6 9 17l-5-5"/>');
  const STATIC_ICONS = {
    medal: lucide('<path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/><path d="M12 18v-2h-.5"/>'),
    // Coach's mark: a clipboard, a coach's tool rather than a face.
    coach: lucide('<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>'),
    layers: lucide('<path d="M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5"/>'),
    table: lucide('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M10 9v11"/>'),
    disclosure: CHEVRON_RIGHT_SVG,
    get workout() { return DOMAIN_TAB_ICONS.workout; },
    get measurements() { return DOMAIN_TAB_ICONS.measurements; },
    get ruler() { return DOMAIN_TAB_ICONS.measurements; },
    get water() { return DOMAIN_TAB_ICONS.water; },
    get food() { return DOMAIN_TAB_ICONS.food; },
    get dumbbell() { return DOMAIN_TAB_ICONS.workout; },
    get person() { return itemIconSvg('standing'); },
    get sun() { return itemIconSvg('sun'); },
    get apple() { return DOMAIN_TAB_ICONS.food; },
    get scale() { return itemIconSvg('scale'); },
    get moon() { return itemIconSvg('moon'); },
    get footprints() { return itemIconSvg('footprints'); },
    get gauge() { return itemIconSvg('gauge'); },
    trophy: lucide('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
    chart: lucide('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>'),
    calendar: lucide('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>'),
    contrast: lucide('<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>'),
    get check() { return STATIC_ICONS.habits; },
    daily: lucide('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>'),
    habits: lucide('<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>'),
    calculator: lucide('<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>'),
    trash: lucide('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>'),
    tick: CHECK_ICON_SVG,
    undo: lucide('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>'),
    refresh: lucide('<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'),
    info: lucide('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'),
    'triangle-alert': lucide('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
    download: lucide('<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>'),
    upload: lucide('<path d="M12 3v12"/><path d="m17 8-5-5-5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>'),
  };
  function hydrateStaticIcons() {
    document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = STATIC_ICONS[el.dataset.icon] || (ITEM_ICONS[el.dataset.icon] ? itemIconSvg(el.dataset.icon) : ''); });
  }

  /* Item icons
     Every exercise, tracker, cup and saved food shows an icon: the user's choice (an optional
     `icon` key) or a default by type. ITEM_ICONS (js/icons.js) maps key -> [label, picker
     category, Lucide paths]. */
  const { ITEM_ICONS } = window.FitIcons;
  const ITEM_ICON_CATEGORIES = [['common', 'Common'], ['training', 'Training'], ['body', 'Body'], ['food', 'Food']];
  const COMMON_ICONS = ['dumbbell', 'weight', 'activity', 'footprints', 'bike', 'timer', 'flame', 'scale', 'ruler', 'heart', 'moon', 'droplets', 'glass', 'apple', 'utensils', 'coffee', 'biceps', 'pill'];
  const EXERCISE_DEFAULT_ICON = { weight: 'dumbbell', reps: 'activity', cardio: 'footprints', habit: 'standing' };

  function itemIconSvg(key) { return lucide((ITEM_ICONS[key] || ITEM_ICONS.dumbbell)[2]); }
  function itemIconHtml(key, small) {
    return `<span class="item-icon${small ? ' item-icon-sm' : ''}" aria-hidden="true">${itemIconSvg(key)}</span>`;
  }
  function exerciseIconKey(ex) { return ex && ITEM_ICONS[ex.icon] ? ex.icon : (ex && EXERCISE_DEFAULT_ICON[ex.kind]) || 'dumbbell'; }
  function trackerDefaultIcon(t) { return t && t.kind === 'sleep' ? 'moon' : t && t.unitKind === 'weight' ? 'scale' : 'ruler'; }
  function trackerIconKey(t) { return t && ITEM_ICONS[t.icon] ? t.icon : trackerDefaultIcon(t); }
  function cupIconKey(cup) { return cup && ITEM_ICONS[cup.icon] ? cup.icon : 'droplets'; }
  function savedFoodIconKey(food) { return food && ITEM_ICONS[food.icon] ? food.icon : 'utensils'; }
  // A catalog lift shows its drawing (js/exercise-art.js) for its movement and equipment, unless
  // its owner picked another icon. The icon the catalog copied in when the lift was added counts
  // as no pick, so older lifts get their drawing too. Without a drawing, the Lucide icon stays.
  function exerciseArtSvg(ex) {
    if (!ex || !ex.catalogId || !window.FitExerciseArt) return '';
    const mv = MOVEMENTS[ex.catalogId];
    if (ex.icon && (!mv || ex.icon !== mv.icon)) return '';
    return window.FitExerciseArt.svg({ catalogId: ex.catalogId, equipment: ex.equipment || (mv && mv.defaultEquipment), kind: ex.kind });
  }
  // `size`: true for the small list size, 'lg' for the lift screen and the exercise page.
  function exerciseIconHtml(ex, size) {
    const art = exerciseArtSvg(ex);
    if (!art) return itemIconHtml(exerciseIconKey(ex), size === true);
    return `<span class="item-icon has-art${size === true ? ' item-icon-sm' : size === 'lg' ? ' item-icon-lg' : ''}" aria-hidden="true">${art}</span>`;
  }
  const trackerIconHtml = (t, small) => itemIconHtml(trackerIconKey(t), small);
  const cupIconHtml = (cup, small) => itemIconHtml(cupIconKey(cup), small);
  const savedFoodIconHtml = (food, small) => itemIconHtml(savedFoodIconKey(food), small);

  // The "Icon" field of an Add/Edit form: shows the current icon and opens a grid
  // to pick another. `getDefault` gives the icon shown when none is chosen;
  // `value()` returns the chosen key, or null for the default.
  const PENCIL_ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>';
  // Top of every Add/Edit form: a large icon tile with a pencil badge beside the
  // Name field; tapping it opens the icon picker. Shared by the exercise, tracker,
  // cup and saved-food forms.
  function nameIconHtml({ iconId, inputId, value, placeholder, maxlength, label = 'Name' }) {
    return `
      <div class="field">
        <span class="field-label">${label}</span>
        <div class="name-icon-row">
          <button type="button" class="itile" id="${iconId}" aria-expanded="false" aria-label="Change icon"></button>
          <input type="text" id="${inputId}" value="${value ? escapeHtml(value) : ''}" placeholder="${placeholder}" maxlength="${maxlength}" aria-label="${label}" />
        </div>
        <span class="field-hint">Tap the icon to change it</span>
        <div class="icon-picker" id="${iconId}Picker" hidden>
          <input type="search" id="${iconId}Search" placeholder="Search icons" aria-label="Search icons" />
          <div class="segmented" role="radiogroup" aria-label="Icon category">
            ${ITEM_ICON_CATEGORIES.map(([k, l]) => `<button type="button" data-icon-cat="${k}" role="radio">${l}</button>`).join('')}
          </div>
          <div class="icon-grid" role="radiogroup" aria-label="Icons"></div>
          <button type="button" class="btn btn-secondary btn-block" data-action="icon-default">Use default icon</button>
        </div>
      </div>`;
  }
  // `getArt(chosen)`, when given, returns the drawing shown while `chosen` leaves the default in place.
  function wireIconField(id, getDefault, initial, getArt) {
    let chosen = initial && ITEM_ICONS[initial] ? initial : null;
    let category = 'common';
    const row = document.getElementById(id);
    const picker = document.getElementById(`${id}Picker`);
    const search = document.getElementById(`${id}Search`);
    const grid = picker.querySelector('.icon-grid');
    const current = () => chosen || getDefault();
    const art = () => (getArt ? getArt(chosen) : '');
    function paintRow() {
      const drawing = art();
      row.innerHTML = `<span class="itile-ico${drawing ? ' has-art' : ''}">${drawing || itemIconSvg(current())}</span><span class="itile-badge">${PENCIL_ICON_SVG}</span>`;
      row.title = drawing ? 'Exercise drawing (default). Tap to change.' : `${ITEM_ICONS[current()][0]}${chosen ? '' : ' (default)'}. Tap to change.`;
    }
    function paintGrid() {
      const q = search.value.trim().toLowerCase();
      picker.querySelectorAll('[data-icon-cat]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.iconCat === category)));
      const keys = q ? Object.keys(ITEM_ICONS).filter((k) => ITEM_ICONS[k][0].toLowerCase().includes(q))
        : category === 'common' ? COMMON_ICONS : Object.keys(ITEM_ICONS).filter((k) => ITEM_ICONS[k][1] === category);
      grid.innerHTML = keys
        .map((key) => `<button type="button" class="icon-cell" data-icon-key="${key}" role="radio" aria-checked="${key === current() && !art()}" aria-label="${ITEM_ICONS[key][0]}">${itemIconSvg(key)}</button>`).join('')
        || '<p class="muted-text">No icons match.</p>';
    }
    function choose(key) {
      chosen = key;
      picker.hidden = true;
      row.setAttribute('aria-expanded', 'false');
      paintRow();
      row.focus();
    }
    row.addEventListener('click', () => {
      picker.hidden = !picker.hidden;
      row.setAttribute('aria-expanded', String(!picker.hidden));
      if (!picker.hidden) { paintGrid(); if (picker.scrollIntoView) picker.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    });
    search.addEventListener('input', paintGrid);
    picker.querySelectorAll('[data-icon-cat]').forEach((b) => b.addEventListener('click', () => { category = b.dataset.iconCat; paintGrid(); }));
    grid.addEventListener('click', (ev) => { const b = ev.target.closest('[data-icon-key]'); if (b) choose(b.dataset.iconKey); });
    picker.querySelector('[data-action="icon-default"]').addEventListener('click', () => choose(null));
    paintRow();
    return { value: () => chosen, refresh: paintRow };
  }

  // Display label per domain. The id stays `measurements` (matching
  // settings.trackMeasurements) though it is labeled "Body".
  const DOMAIN_LABELS = { workout: 'Workout', daily: 'Routine', measurements: 'Body', water: 'Water', food: 'Food' };
  const DOMAIN_ORDER = ['workout', 'daily', 'measurements', 'water', 'food'];

  // Master "Track this" switch per domain (settings.trackWorkout/trackMeasurements/
  // trackWater/trackFood). Workout counts as on while Lifting or Running & cardio is
  // on; Routine (habits and daily reps) follows trackHabits (js/features.js).
  function domainTracked(id) { return F.domainTracked(state.settings, id); }

  // Log, History and Manage offer only domains that are on. Settings switches them.
  function availableDomainCategories() {
    return DOMAIN_ORDER.filter(domainTracked).map((id) => ({ id, label: DOMAIN_LABELS[id] }));
  }


  // Domain tab markup shared by Log, History and Manage. An off domain gets
  // `.is-toggled-off` (dimmed but still tappable); only Manage shows one.
  function domainTabsHtml(cats, activeId) {
    return cats.map((c) => `
      <button type="button" class="domain-tab${domainTracked(c.id) ? '' : ' is-toggled-off'}" data-domain-cat="${c.id}" role="radio" aria-checked="${c.id === activeId}">
        ${DOMAIN_TAB_ICONS[c.id] || ''}
        <span>${c.label}</span>
      </button>`).join('');
  }

  // A daily rep target logs through the workout form, even when the Workout area is off.
  let logWorkoutBorrowed = false;

  function renderLogCategorySegmented() {
    const cats = availableDomainCategories();
    if (logWorkoutBorrowed && logCategory === 'workout' && !cats.some((c) => c.id === 'workout')) cats.unshift({ id: 'workout', label: DOMAIN_LABELS.workout });
    // All domains can be off at once, so cats[0] may not exist.
    if (cats.length && !cats.some((c) => c.id === logCategory)) logCategory = cats[0].id;
    const seg = document.getElementById('logCategorySegmented');
    seg.innerHTML = domainTabsHtml(cats, logCategory);
    seg.hidden = cats.length < 2; // a single tracked section needs no switcher
    seg.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => { logCategory = b.dataset.domainCat; logWorkoutBorrowed = false; renderLogView(); });
    });
  }

  // Each equipment variant is a separate exercise. Keep partial rows (including rows
  // without reps) out of history.
  const setDrafts = new Map();
  // Typed sets survive a reload or the phone closing the app: they sit under their own key,
  // apart from the data and out of backups, until they are saved or cleared. Two days on,
  // they are dropped.
  const DRAFTS_KEY = STORAGE_KEY + '.drafts';
  const typedRows = (d) => d.rows?.some((r) => r.edited && (r.reps || r.weight != null || r.addedWeight != null));
  function writeDrafts() {
    const drafts = {};
    setDrafts.forEach((d, id) => { if (typedRows(d)) drafts[id] = d; });
    try {
      if (Object.keys(drafts).length) localStorage.setItem(DRAFTS_KEY, JSON.stringify({ at: todayISO(), drafts }));
      else localStorage.removeItem(DRAFTS_KEY);
    } catch (e) { console.warn('Could not keep the unsaved sets', e); }
  }
  function keepDrafts() {
    const host = byId('logDynamicFields');
    if (host.dataset.exercise && !byId('logForm').hidden) rememberSets(host);
    writeDrafts();
  }
  function dropDraft(id) {
    setDrafts.delete(id);
    queueMicrotask(renderActiveStack);
    writeDrafts();
  }
  /* Active exercises
     An exercise with sets typed in and not saved stays in progress, up to three at once, until it
     is saved or cancelled. Each is a row in the bottom bar, newest nearest the tabs: its name, a
     bar per set and Resume. Cancelling is in the lift's own sheet, so the bar has no × buttons. */
  const ACTIVE_MAX = 3;
  let activeSeen = [];
  function activeLifts() {
    const ids = new Set();
    setDrafts.forEach((d, id) => { if (typedRows(d) || d.rows?.some((r) => r.done)) ids.add(id); });
    (state.pendingLifts || []).forEach((p) => ids.add(p.exerciseId));
    const rank = (id) => (activeSeen.includes(id) ? activeSeen.indexOf(id) : activeSeen.length);
    return [...ids].filter((id) => { const ex = exerciseById(id); return ex && !ex.archived; }).sort((a, b) => rank(a) - rank(b));
  }
  const seenActive = (id) => { activeSeen = [id, ...activeSeen.filter((x) => x !== id)]; renderActiveStack(); };
  // Work sets done and in all: the saved part of a session plus what is still in the draft.
  function activeCounts(id) {
    const pending = pendingSession(id);
    const entry = pending && state.entries.find((e) => e.id === pending.entryId);
    const saved = entry ? entry.sets.filter((x) => !x.warmup).length : 0;
    const rows = (setDrafts.get(id)?.rows || pending?.rows || []).filter((r) => !r.warmup);
    return { done: saved + rows.filter((r) => r.done).length, total: saved + rows.length };
  }
  // One bar per set, up to eight; a longer session shares the eight out.
  function setBarsHtml(done, total) {
    const n = Math.min(total, 8), on = total > 8 ? Math.round((done * 8) / total) : done;
    return `<span class="set-bars" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i${i < on ? ' class="on"' : ''}></i>`).join('')}</span>`;
  }
  function renderActiveStack() {
    const host = byId('activeStack');
    const ids = activeLifts();
    host.hidden = !ids.length;
    document.body.classList.toggle('has-active', ids.length > 0);
    host.innerHTML = ids.slice().reverse().map((id, i, all) => {
      const ex = exerciseById(id);
      const { done, total } = activeCounts(id);
      const eq = labelEquipment(ex);
      const sets = total ? `${done} of ${plural(total, 'set')}` : 'In progress';
      return `<div class="active-row" data-active="${id}">${exerciseIconHtml(ex)}
        <span class="active-text"><span class="active-name">${escapeHtml(ex.name)}</span><span class="active-line">${total ? setBarsHtml(done, total) : ''}<span class="active-sets">${eq ? `${escapeHtml(eq)} · ` : ''}${sets}</span></span></span>
        <button type="button" class="btn btn-sm active-go ${i === all.length - 1 ? 'btn-primary' : 'btn-secondary'}" data-active="${id}" aria-label="Resume ${escapeHtml(exerciseLabel(ex))}">Resume</button></div>`;
    }).join('');
    document.documentElement.style.setProperty('--active-h', `${host.hidden ? 0 : host.offsetHeight}px`);
  }
  function cancelActive(id) {
    const ex = exerciseById(id);
    const pending = pendingSession(id);
    confirmDialog(`Cancel ${ex.name}?`, pending ? 'Its unsaved sets are discarded. The sets you already saved stay.' : 'Its unsaved sets are discarded.', 'Discard sets', () => {
      if (pending) {
        const prior = state.pendingLifts;
        state.pendingLifts = prior.filter((p) => p.exerciseId !== id);
        if (!save()) { state.pendingLifts = prior; return; }
      }
      const host = byId('logDynamicFields');
      if (host.dataset.exercise === id) resetSession(ex, host);
      else dropDraft(id);
      activeSeen = activeSeen.filter((x) => x !== id);
      renderActiveStack();
      renderLogView();
    }, { danger: true });
  }
  // A fourth exercise needs room: the oldest of the three can be put away first.
  function roomForActive(id, go) {
    const ids = activeLifts();
    if (!focusedSets(exerciseById(id)) || ids.includes(id) || ids.length < ACTIVE_MAX) return true;
    const oldest = exerciseById(ids[ids.length - 1]);
    confirmDialog('Three exercises in progress', `Save or cancel one to start another, or put away the oldest, ${oldest.name}. Its unsaved sets are discarded.`, `Put away ${oldest.name}`, () => {
      const host = byId('logDynamicFields');
      if (host.dataset.exercise === oldest.id) resetSession(oldest, host);
      else dropDraft(oldest.id);
      const p = state.pendingLifts || [];
      if (p.some((x) => x.exerciseId === oldest.id)) { state.pendingLifts = p.filter((x) => x.exerciseId !== oldest.id); save(); }
      renderActiveStack();
      go();
    }, { danger: true, closeSheet: false });
    return false;
  }

  function restoreDrafts() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(DRAFTS_KEY)); } catch (e) { return; }
    if (!kept || typeof kept.drafts !== 'object') return;
    let first = null;
    Object.entries(kept.drafts).forEach(([id, d]) => {
      const ex = exerciseById(id);
      if (!ex || ex.archived || !d || d.kind !== ex.kind || !Array.isArray(d.rows)) return;
      const rows = cleanDraftRows(d.rows);
      if (!rows.length) return;
      setDrafts.set(id, { kind: ex.kind, rows, date: /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : todayISO(),
        note: typeof d.note === 'string' ? d.note : '', session: typeof d.session === 'string' ? d.session : undefined,
        light: !!d.light, raised: d.raised, dismissed: d.dismissed });
      first = first || id;
    });
    return first;
  }
  // After a reload, Log opens on the list with a way back to the lift that has sets waiting.
  function resumeDraft(id) {
    const ex = exerciseById(id);
    if (!ex || ex.archived || isDailyEx(ex)) return;
    const select = byId('logExercise');
    select.value = id;
    select.dispatchEvent(new Event('change'));
    logEx.pickerOpen = true;
    syncLogWorkoutUI();
  }
  function rememberSets(host) {
    const { exercise: id, kind, unit } = host.dataset;
    if (!id || !['weight', 'reps'].includes(kind)) return;
    const work = host.querySelector('.work-sets');
    if (!work) return;
    const session = host.querySelector('.lift-session')?.value || work.dataset.session;
    const light = isOn(document.getElementById('logLightSwitch'));
    const note = document.getElementById('logNote').value;
    const date = document.getElementById('logDate').value;
    const rows = Array.from(host.querySelectorAll('.set-row'), (row) => {
      const input = row.querySelector('.set-weight, .set-addedweight');
      const lb = fieldCanon(input, (v) => unit === 'kg' ? v / LB_PER_KG : v);
      const reps = row.querySelector('.set-reps').value;
      const rpe = row.querySelector('.set-rpe').value;
      return { [kind === 'weight' ? 'weight' : 'addedWeight']: Number.isFinite(lb) ? lb : null,
        reps, rpe, done: row.classList.contains('finished'), primary: row.dataset.primary === '1', warmup: !!row.closest('.warmup-sets'),
        typed: row.dataset.typed === '1', unticked: row.dataset.unticked === '1',
        edited: row.dataset.edited || Array.from(row.querySelectorAll('input:not(.set-rpe)')).some((el) => el.value !== el.defaultValue) };
    });
    const active = pendingSession(id) || note || light || (session && session !== 'main' && session !== 'regular') || rows.length > 1 ||
      rows.some((r) => r.reps || r.rpe || r.weight != null || r.addedWeight != null || r.primary || r.warmup);
    if (!active) { setDrafts.delete(id); return; }
    setDrafts.set(id, { kind, rows, note, date, session, light, raised: work.dataset.raised, dismissed: work.dataset.dismissed });
  }

  function showLogFields(host, ex) {
    const previous = host.dataset.exercise;
    rememberSets(host);
    const draft = ex && setDrafts.get(ex.id);
    const sameExercise = previous && previous === ex?.id;
    if (!sameExercise && previous) {
      document.getElementById('logNote').value = '';
      document.getElementById('logDate').value = todayISO();
    }
    if (draft) {
      document.getElementById('logDate').value = draft.date;
      document.getElementById('logNote').value = draft.note;
    }
    syncLogLight(ex);
    if (draft?.light || (!showPlan(ex) && draft?.session === 'light'))
      document.getElementById('logLightSwitch').setAttribute('aria-checked', 'true');
    // Preserve focus, selection and unfinished decimal input on ordinary redraws.
    if (sameExercise && draft && draft.kind === ex.kind && host.dataset.unit === Units.weightUnitLabel()
        && host.dataset.rpe === String(state.settings.showRpe) && !!host.dataset.liftId === !!showPlan(ex)) {
      if (showPlan(ex)) renderLiftTip(host, ex);
      return;
    }
    renderDynamicFields(host, ex);
    if (!draft || draft.kind !== ex.kind) return;
    const work = host.querySelector('.work-sets');
    const coach = !!host.querySelector('.lift-session');
    if (coach && (draft.session || draft.light))
      host.querySelector('.lift-session').value = draft.session || (showPlan(ex) ? 'light' : 'practice');
    if (draft.session) work.dataset.session = draft.session;
    if (draft.raised) work.dataset.raised = draft.raised;
    if (draft.dismissed) work.dataset.dismissed = draft.dismissed;
    let warm = host.querySelector('.warmup-sets');
    if (!warm && draft.rows.some((r) => r.warmup)) {
      warm = document.createElement('div');
      warm.className = 'sets-container warmup-sets';
      work.closest('.sets-wrap').prepend(warm);
    }
    work.replaceChildren();
    for (const r of draft.rows) {
      const dest = r.warmup ? warm : work;
      dest.insertAdjacentHTML('beforeend', setRowHtml(setRowKind(ex), dest.children.length, r, usesPlates(ex), coach, host.dataset.simple === '1', weightLabel(ex)));
      if (r.edited) dest.lastElementChild.dataset.edited = '1';
      if (r.typed) dest.lastElementChild.dataset.typed = '1';
      if (r.unticked) dest.lastElementChild.dataset.unticked = '1';
    }
    wireSetRemoveButtons(host);
    wireSetPrimaryButtons(host);
    if (showPlan(ex)) renderLiftTip(host, ex);
    if (ex.kind === 'weight') updateBestNote(host, ex);
  }

  function renderLogForm() {
    const select = document.getElementById('logExercise');
    const prevValue = select.value;
    populateExerciseSelect(select);
    // Nothing is chosen until the user picks one (or opens one from elsewhere in
    // the app), hence the blank first option.
    select.insertAdjacentHTML('afterbegin', '<option value=""></option>');
    select.value = prevValue && [...select.options].some((o) => o.value === prevValue) ? prevValue : '';
    document.getElementById('logDate').value = document.getElementById('logDate').value || todayISO();
    const ex = exerciseById(select.value);
    const fields = document.getElementById('logDynamicFields');
    showLogFields(fields, ex);
    syncLogWorkoutUI();
  }

  function populateTrackerSelect(select) {
    const prevValue = select.value;
    select.innerHTML = activeTrackers().map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
    if (prevValue && [...select.options].some((o) => o.value === prevValue)) select.value = prevValue;
  }

  // The Body entry starts at the tracker's last value, so a routine weigh-in is a tap on
  // Save or a nudge of the stepper instead of typing the whole number. measFilledFor
  // remembers which tracker the field was filled for, so a value being typed survives
  // re-renders.
  let measFilledFor = null;
  const MEAS_STEP = { weight: 0.1, length: 0.1, percent: 0.1, hours: 0.25, rating: 1, count: 1 };

  function renderLogMeasurementForm() {
    const select = document.getElementById('logTracker');
    populateTrackerSelect(select);
    const tracker = trackerById(select.value);
    renderLogTrackerList();
    const dateEl = document.getElementById('logMeasurementDate');
    dateEl.value = dateEl.value || todayISO();
    syncMeasurementDateBtn();
    const isSleep = tracker && tracker.kind === 'sleep';
    document.getElementById('logMeasurementValueLabel').textContent = isSleep ? 'Hours slept' : 'New entry';
    byId('logMeasurementTitle').innerHTML = tracker ? `${trackerIconHtml(tracker)}<span>${escapeHtml(tracker.name)}</span>` : '';
    const lastOne = tracker && latestMeasurement(tracker.id);
    byId('logMeasurementLast').textContent = lastOne ? `Last ${fmtTrackerValue(tracker, lastOne.value)} · ${relDay(lastOne.date)}` : '';
    // innerHTML on purpose: trackerUnitLabel() already escapes, so textContent would show "&amp;".
    document.getElementById('logMeasurementUnit').innerHTML = tracker ? trackerUnitLabel(tracker) : '';
    document.getElementById('logMeasurementSaveBtn').textContent = tracker ? `Save ${tracker.name.toLowerCase()}` : 'Save entry';
    document.getElementById('logSleepQualityField').hidden = !isSleep;
    if (tracker && measFilledFor !== tracker.id) {
      const latest = latestMeasurement(tracker.id);
      document.getElementById('logMeasurementValue').value = latest ? trackerDisplayFromCanonical(tracker, latest.value) : '';
      measFilledFor = tracker.id;
    }
  }

  // Everyday trackers (weight, sleep, headache...) newest entry first; tape measurements are
  // one row that opens the form for every part, and lab results another. Search lists every
  // tracker, parts included.
  function renderLogTrackerList() {
    const list = byId('logTrackerChips'),
      select = byId('logTracker');
    const q = byId('logTrackerSearch').value.trim().toLowerCase();
    const last = (t) => latestMeasurement(t.id)?.date || '';
    const all = activeTrackers();
    const parts = all.filter((t) => t.unitKind === 'length');
    // Rows keep their Manage order: picking one only highlights it, nothing moves.
    let shown = q ? all.filter((t) => t.name.toLowerCase().includes(q)) : all.filter((t) => t.unitKind !== 'length');
    const row = (t) => {
      const m = latestMeasurement(t.id);
      const sub = m ? `Last ${fmtTrackerValue(t, m.value)} · ${relDay(m.date)}` : 'Nothing logged yet';
      return `<button type="button" class="pref-link" data-tracker-pick="${t.id}">${trackerIconHtml(t)}<span>${escapeHtml(t.name)}<small>${escapeHtml(sub)}</small></span>${CHEVRON_RIGHT_SVG}</button>`;
    };
    const lastPart = parts.map(last).sort().pop();
    let html = shown.map(row).join('');
    if (!q && (parts.length || state.settings.bodyParts))
      html += `<button type="button" class="pref-link" data-log-parts><span class="setting-icon">${itemIconSvg('ruler')}</span><span>Body measurements<small>${plural(parts.length, 'part')}${lastPart ? ' · last ' + fmtDateShort(lastPart) : ''}</small></span>${CHEVRON_RIGHT_SVG}</button>`;
    // Lab results stay out of sight until one is saved; a search for lab words or a marker
    // name still finds the form.
    const L = window.FitLabs;
    const labIcon = `<span class="setting-icon">${itemIconSvg('flask-conical')}</span>`;
    if (labRows().length || state.settings.bodyLabs ? !q || 'lab results'.includes(q) || L.wants(q) || L.matches(q).length : L.wants(q))
      html += `<button type="button" class="pref-link" data-log-lab>${labIcon}<span>Lab result<small>Type in a result from a blood test</small></span>${CHEVRON_RIGHT_SVG}</button>`;
    else if (q && !labRows().length)
      html += L.matches(q).slice(0, 4).map((m) => `<button type="button" class="pref-link" data-log-marker="${escapeHtml(m)}">${labIcon}<span>${escapeHtml(m)}<small>Lab result</small></span>${CHEVRON_RIGHT_SVG}</button>`).join('');
    // A search that matches nothing hides the form below it, so a waist number can't be saved
    // into the tracker that happened to be selected; it offers a new tracker by that name.
    const name = byId('logTrackerSearch').value.trim();
    list.innerHTML = html || `<p class="muted-text log-body-empty">No tracker by that name.</p>
      <button type="button" class="btn btn-secondary btn-block" data-add-tracker>Add “${escapeHtml(name)}” as a tracker</button>`;
    list.querySelector('[data-add-tracker]')?.addEventListener('click', () => openTrackerForm(null, { name }));
    list.querySelectorAll('[data-tracker-pick]').forEach((b) => (b.onclick = () => openBodyLog(b.dataset.trackerPick)));
    list.querySelector('[data-log-parts]')?.addEventListener('click', () => openBatch());
    list.querySelector('[data-log-lab]')?.addEventListener('click', () => (labRows().length ? labUI.choose() : labUI.start()));
    list.querySelectorAll('[data-log-marker]').forEach((b) => b.addEventListener('click', () => labUI.start(b.dataset.logMarker)));
  }

  function syncMeasurementDateBtn() {
    const date = document.getElementById('logMeasurementDate').value || todayISO();
    const label = relDay(date);
    document.getElementById('logMeasurementDateBtn').textContent = label[0].toUpperCase() + label.slice(1);
  }

  function stepMeasurement(dir) {
    const tracker = trackerById(document.getElementById('logTracker').value);
    if (!tracker) return;
    const input = document.getElementById('logMeasurementValue');
    const step = MEAS_STEP[tracker.unitKind] || 1;
    const cur = parseFloat(input.value);
    let next = round((Number.isNaN(cur) ? 0 : cur) + dir * step, 2);
    if (tracker.unitKind === 'rating') { const { min, max } = ratingRange(tracker); next = Math.min(max, Math.max(min, next)); }
    input.value = Math.max(0, next);
  }

  function wireLogMeasurementForm() {
    document.querySelectorAll('[data-meas-step]').forEach((b) => b.addEventListener('click', () => stepMeasurement(Number(b.dataset.measStep))));
    const reveal = (btnId, fieldId, focusId) => document.getElementById(btnId).addEventListener('click', (ev) => {
      const field = document.getElementById(fieldId);
      field.hidden = !field.hidden;
      ev.currentTarget.setAttribute('aria-expanded', String(!field.hidden));
      if (!field.hidden) document.getElementById(focusId).focus();
    });
    reveal('logMeasurementDateBtn', 'logMeasurementDateField', 'logMeasurementDate');
    reveal('logMeasurementNoteBtn', 'logMeasurementNoteField', 'logMeasurementNote');
    document.getElementById('logMeasurementDate').addEventListener('change', syncMeasurementDateBtn);
  }

  function handleLogMeasurementSubmit(ev) {
    ev.preventDefault();
    const tracker = trackerById(document.getElementById('logTracker').value);
    if (!tracker) { warn('Add a tracker first.'); return; }
    const raw = parseFloat(document.getElementById('logMeasurementValue').value);
    if (Number.isNaN(raw)) { warn('Enter a value.'); return; }
    const date = readDate('logMeasurementDate', todayISO());
    if (!date) return;
    const valueError = measurementError(tracker, trackerCanonicalFromDisplay(tracker, raw));
    if (valueError) { warn(valueError); return; }
    const note = document.getElementById('logMeasurementNote').value.trim();
    const quality = tracker.kind === 'sleep' ? clampQuality(document.getElementById('logSleepQuality').dataset.value) : undefined;
    // A goal with no baseline (e.g. an older tracker with no history to backfill)
    // takes the previous latest value as its baseline, or this entry's value if it
    // is the first.
    if (tracker.goal != null && tracker.baseline == null) {
      const prevLatest = latestMeasurement(tracker.id);
      tracker.baseline = prevLatest ? prevLatest.value : trackerCanonicalFromDisplay(tracker, raw);
    }
    state.measurements.push({ id: genId('meas'), trackerId: tracker.id, date, value: trackerCanonicalFromDisplay(tracker, raw), quality, note: note || null });
    // A new bodyweight entry can move a lift's bodyweight-standard goal (see
    // recomputeStandardGoals()). A no-op for other trackers.
    if (tracker.id === BODY_WEIGHT_TRACKER_ID) recomputeStandardGoals();
    if (!save()) return;
    toast(`${tracker.name} saved`);
    closeBodySheet();
    // The field keeps the value just saved; date and note fold away again.
    resetChipPicker(document.getElementById('logSleepQuality'));
    document.getElementById('logMeasurementNote').value = '';
    document.getElementById('logMeasurementDate').value = todayISO();
    ['logMeasurementDateField', 'logMeasurementNoteField'].forEach((id) => { document.getElementById(id).hidden = true; });
    ['logMeasurementDateBtn', 'logMeasurementNoteBtn'].forEach((id) => document.getElementById(id).setAttribute('aria-expanded', 'false'));
    syncMeasurementDateBtn();
    renderRecentEntries();
    renderDashboard();
    renderHistory();
  }

  function renderLogWaterPanel() {
    document.getElementById('logWaterUnitLabel').textContent = Units.volumeUnitLabel();
    const wrap = document.getElementById('waterCupList');
    wrap.hidden = state.water.cups.length === 0;
    wrap.innerHTML = state.water.cups.map((cup) => `
      <div class="glance-row">
        ${itemIconHtml(cupIconKey(cup))}
        <div class="glance-main">
          <div class="glance-name">${escapeHtml(cup.name)}</div>
          <div class="glance-sub">${fmtVolume(cup.amountMl)}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm glance-btn" data-cup-id="${cup.id}" aria-label="Log one ${escapeHtml(cup.name)}">Log</button>
      </div>`).join('');
    wrap.querySelectorAll('[data-cup-id]').forEach((btn) => btn.addEventListener('click', () => {
      const cup = cupById(btn.dataset.cupId);
      if (cup) logWaterAmount(cup.amountMl, cup.id);
    }));
  }

  // A food entry needs at least one tracked value; no single field is required.
  const anyMacro = (values) => Object.values(values).some((v) => v != null);

  function renderLogFoodForm() {
    document.getElementById('logFoodDate').value = document.getElementById('logFoodDate').value || todayISO();
    const wrap = document.getElementById('logFoodDynamicFields');
    wrap.innerHTML = trackedMacroKeys().map((k) => {
      return `
      <label class="field"><span class="field-label">${MACRO_LABELS[k]}${MACRO_UNITS[k] ? ` (${MACRO_UNITS[k]})` : ''} <span class="muted-text">(optional)</span></span>
        <input type="number" step="any" min="0" id="logFood_${k}" placeholder="e.g. ${MACRO_PLACEHOLDERS[k]}" /></label>`;
    }).join('');
  }

  function handleLogFoodSubmit(ev) {
    ev.preventDefault();
    const values = {};
    trackedMacroKeys().forEach((k) => {
      const el = document.getElementById(`logFood_${k}`);
      const raw = el ? parseFloat(el.value) : NaN;
      values[k] = (!Number.isNaN(raw) && raw >= 0) ? raw : null;
    });
    if (!anyMacro(values)) { warn('Enter at least one value to log a food entry.'); return; }
    if (macroTooBig(values)) return;
    const date = readDate('logFoodDate', todayISO());
    if (!date) return;
    const note = document.getElementById('logFoodNote').value.trim();
    state.food.entries.push({ id: genId('food'), date, ...values, note: note || null });
    if (!save()) return;
    toast('Food logged');
    trackedMacroKeys().forEach((k) => { const el = document.getElementById(`logFood_${k}`); if (el) el.value = ''; });
    document.getElementById('logFoodNote').value = '';
    renderRecentEntries();
    renderDashboard();
    renderHistory();
  }

  /* Log > Routine
     Habits and daily-rep targets, one screen (today's count is in the glance card above
     it): a tap-to-check list of the habits due today, then the daily rep targets with a meter and a Log
     button (which opens the same rep form as Workout). Nothing here is new data: it is
     the Home Routine list, given its own home. */
  /* The daily Workout goal
     Daily rep items (push-ups, crunches) are there for days without the gym, so with
     settings.dailyWorkoutGoal on they are not judged one by one: the day has one Workout
     goal. A lift or a run meets it outright. A Routine rep item meets it only at its own full
     target for the day; short of that the day is partly done. Habits stay daily checks. */
  const dailyRepItems = () => activeExercises().filter((e) => isDailyEx(e) && e.kind !== 'habit');
  function workoutGoalOn() {
    return state.settings.dailyWorkoutGoal && domainTracked('daily') && (state.settings.trackWorkout || cardioTracked() || dailyRepItems().length > 0);
  }
  // How far each day got toward the Workout goal, 0 to 1, by date: 1 for a lift or a run, else
  // the share of its target reached by the Routine rep item that got closest. An item with no
  // target has nothing to fall short of, so logging it counts in full.
  function workoutShares() {
    const shares = {};
    const seen = new Set();
    state.entries.forEach((e) => {
      const ex = exerciseById(e.exerciseId);
      if (!ex || ex.kind === 'habit' || seen.has(e.date + ex.id)) return;
      seen.add(e.date + ex.id);
      const pct = isDailyEx(ex) ? progressOn(ex, e.date).pct : 100;
      shares[e.date] = Math.max(shares[e.date] || 0, pct == null ? 1 : Math.min(1, pct / 100));
    });
    return shares;
  }
  const workoutShareToday = () => workoutShares()[todayISO()] || 0;
  // Workout days so far this week against the Workout streak's target; null while the goal is daily.
  function workoutWeek() {
    if (!state.settings.workoutGoalWeekly) return null;
    const w = workoutWeeks();
    return { done: w.days, goal: w.goal };
  }
  // One day of the Workout row in the Routine grids. With a weekly target, a day without a
  // workout is a rest day rather than a miss.
  function workoutCellState(d, shares, first) {
    if (d > todayISO()) return 'off';
    if (shares[d] >= 1) return 'done';
    if (shares[d] > 0) return 'part';
    if (d === todayISO()) return 'open';
    return !first || d < first || state.settings.workoutGoalWeekly ? 'off' : 'miss';
  }
  // Today's Routine list as { done, total }: habits due, plus the Workout goal or each rep item.
  function dailyTally() {
    const { habits, reps } = dailyItemsToday();
    const goal = workoutGoalOn();
    // A weekly Workout goal is not part of today's count: rest days are planned.
    const daily = goal && !workoutWeek();
    const done = habits.filter(dailyComplete).length + (daily ? (workoutShareToday() >= 1 ? 1 : 0) : goal ? 0 : reps.filter(dailyComplete).length);
    return { done, total: habits.length + (daily ? 1 : goal ? 0 : reps.length) };
  }
  function workoutGoalRowHtml() {
    const week = workoutWeek();
    const share = week ? Math.min(1, week.done / week.goal) : workoutShareToday();
    const done = share >= 1;
    const text = week ? `${week.done} of ${week.goal} this week` : share > 0 ? `${Math.floor(share * 100)}%` : 'Not yet today';
    const value = done ? `${CHECK_ICON_SVG}<span>Done</span>` : `<span class="muted-text">${text}</span>`;
    return `
      <div class="glance-row${done ? ' is-complete' : ''}" data-workout-goal>
        <div class="glance-open">
          ${itemIconHtml('dumbbell')}
          <div class="glance-main">
            <div class="glance-line">
              <span class="glance-name">${week ? 'Workout days' : 'Workout goal'}</span>
              <span class="glance-value">${value}</span>
            </div>
            <div class="meter meter-sm"><div class="meter-fill${done ? ' is-complete' : ''}" style="--fill:${round(share * 100, 1)}%"></div></div>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm glance-btn" data-action="log-workout">Log</button>
      </div>`;
  }

  function dailyItemsToday() {
    const all = activeExercises().filter(isDailyEx);
    return { habits: all.filter((e) => e.kind === 'habit' && habitDueToday(e)), reps: all.filter((e) => e.kind !== 'habit') };
  }
  const dailyComplete = (ex) => { const p = todayProgressOf(ex); return p.pct != null && p.pct >= 100; };

  function dailyHabitRowHtml(ex) {
    const goal = ex.goal || 1;
    const done = entriesFor(ex.id).filter((e) => e.date === todayISO()).length;
    const complete = done >= goal;
    const repeat = (HABIT_REPEATS.find((r) => r[0] === ex.repeat) || HABIT_REPEATS[0])[1];
    const routine = isRoutine(ex);
    const ticked = routine ? routineTicks(ex).length : 0;
    const unpicked = awaitsStretches(ex);
    const sub = unpicked ? 'No stretches yet'
      : routine ? (ticked && !complete ? `${ticked} of ${stretchCount(routineSteps(ex).length)}` : `${stretchCount(routineSteps(ex).length)} · ${repeat}`)
      : goal > 1 ? `${goal} times · ${Math.min(done, goal)} of ${goal} today` : repeat;
    const pips = goal > 1 ? `<span class="daily-pips" aria-hidden="true">${Array.from({ length: Math.min(goal, 6) }, (_, i) => `<i class="daily-pip${i < done ? ' on' : ''}"></i>`).join('')}</span>` : '';
    return `
      <div class="glance-row daily-row${complete ? ' is-complete' : ''}" data-exercise-id="${ex.id}">
        <div class="glance-open">
          ${exerciseIconHtml(ex)}
          <div class="glance-main">
            <div class="glance-name">${exerciseLabelHtml(ex)}</div>
            <div class="glance-sub">${escapeHtml(sub)}</div>
          </div>
        </div>
        ${pips}
        ${unpicked ? '<button type="button" class="btn btn-secondary btn-sm" data-action="daily-check">Pick</button>' : `<button type="button" class="daily-cb${complete ? ' is-on' : ''}" data-action="daily-check" aria-label="${complete ? `${escapeHtml(ex.name)} is done today. Open details` : routine ? `Open ${escapeHtml(ex.name)}` : `Mark ${escapeHtml(ex.name)} done`}">${complete ? CHECK_ICON_SVG : ''}</button>`}
      </div>`;
  }

  function renderLogDailyPanel() {
    const panel = document.getElementById('logDailyPanel');
    if (panel.hidden) return;
    const { habits, reps } = dailyItemsToday();
    const all = habits.concat(reps);
    const goal = workoutGoalOn();
    const section = (title, items, rowFn, note) => items.length ? `
      <div class="section-head daily-head"><h2>${title}</h2><span class="muted-text">${note || `${items.filter(dailyComplete).length} of ${items.length}`}</span></div>
      <div class="card card-list">${items.map(rowFn).join('')}</div>` : '';
    panel.innerHTML = `
      ${all.length ? '' : activeExercises().some(isDailyEx) ? '<p class="muted-text">Nothing is due today.</p>'
        : '<p class="muted-text">Your routine is empty. Add a habit like vitamins, a stretch routine, or a daily target like push-ups.</p>'}
      ${section('Habits', habits, dailyHabitRowHtml)}
      ${section('Daily reps', reps, (ex) => dailyTargetRowHtml(ex, 'Log'), goal ? (workoutShareToday() >= 1 ? 'Workout done today' : 'One full target finishes today\'s workout') : '')}
      <button type="button" class="card daily-add" data-action="add-daily">${uiIcon('plus')}<span>Add to Routine</span></button>
      ${activeExercises().some(isDailyEx) ? '' : '<button type="button" class="btn btn-secondary btn-block" data-action="daily-suggested">Suggested habits</button>'}`;
    panel.querySelectorAll('.glance-row').forEach((row) => {
      const exId = row.getAttribute('data-exercise-id');
      const ex = exerciseById(exId);
      wireOpenable(row.querySelector('.glance-open'), () => openExerciseDetail(exId));
      const check = row.querySelector('[data-action="daily-check"]');
      if (check) { check.addEventListener('click', () => { if (dailyComplete(ex) || isRoutine(ex) || awaitsStretches(ex)) openExerciseDetail(exId); else logHabit(exId); }); return; }
      row.querySelector('.glance-btn').addEventListener('click', () => openLogFor(exId));
    });
    panel.querySelector('[data-action="add-daily"]').addEventListener('click', () => openExerciseForm(null, { section: 'daily' }));
    panel.querySelector('[data-action="daily-suggested"]')?.addEventListener('click', () => openCatalogSheet('habits'));
  }

  // Redraw the selected Log form and the shared "Recent entries" list.
  function renderLogView() {
    renderLogCategorySegmented();
    const cats = availableDomainCategories();
    // With every domain off, `logCategory` may be stale, so `allOff` forces every form hidden.
    const allOff = cats.length === 0;
    document.getElementById('logAllOffHint').hidden = !allOff;
    // Which of the workout pieces (picker / form / switch row) show is decided in syncLogWorkoutUI().
    if (allOff || logCategory !== 'workout') {
      document.getElementById('logExercisePicker').hidden = true;
      document.getElementById('logSwitchCard').hidden = true;
    }
    document.getElementById('logTrackerChipsWrap').hidden = allOff || logCategory !== 'measurements' || activeTrackers().length === 0;
    document.getElementById('logWaterPanel').hidden = allOff || logCategory !== 'water';
    document.getElementById('logDailyPanel').hidden = allOff || logCategory !== 'daily';
    // Food: saved foods lead; typing one in by hand is collapsed under them
    // (open straight away when nothing is saved yet).
    const hasSaved = state.food.savedFoods.length > 0;
    const foodOn = !allOff && logCategory === 'food';
    document.getElementById('logFoodForm').hidden = !foodOn || (hasSaved && !foodLog.manualOpen);
    document.getElementById('logFoodManualCard').hidden = !foodOn || !hasSaved;
    document.getElementById('savedFoodsWrap').hidden = !foodOn || !hasSaved;
    if (foodOn && hasSaved) {
      document.getElementById('logFoodCreateBtn').innerHTML = `<span class="row-icon">${uiIcon('plus')}</span><span class="row-lead"><b class="link-text">Create a food</b><span class="muted-text">Name, serving and macros</span></span>${uiIcon('chevron-right')}`;
      document.getElementById('logFoodManualBtn').innerHTML = `<span class="row-icon">${uiIcon('plus')}</span><span class="row-lead"><b class="link-text">Quick calories</b><span class="muted-text">Calories and macros without saving a food</span></span>${uiIcon(foodLog.manualOpen ? 'chevron-up' : 'chevron-down')}`;
    }
    if (!allOff) {
      if (logCategory === 'workout') renderLogForm(); else syncLogWorkoutUI();
      if (logCategory === 'daily') renderLogDailyPanel();
      if (logCategory === 'measurements') renderLogMeasurementForm();
      if (logCategory === 'water') renderLogWaterPanel();
      if (logCategory === 'food') { renderLogFoodForm(); renderSavedFoodLogList(); }
    }
    renderRecentEntries();
  }

  // "Recent entries" follows the active Log category.
  function renderRecentEntries() {
    renderLogGlance();
    const wrap = document.getElementById('recentEntries');
    const head = document.getElementById('recentHead');
    // Routine's rows already show what is done today, so it has no Latest entry section.
    const show = availableDomainCategories().length > 0 && logCategory !== 'daily';
    head.hidden = !show;
    if (!show) { wrap.innerHTML = ''; return; }
    head.querySelector('h2').textContent = logCategory === 'measurements' ? 'Latest entries' : 'Latest entry';
    if (logCategory === 'measurements') {
      const shown = new Set(activeTrackers().map((t) => t.id));
      const recent = state.measurements.filter((m) => shown.has(m.trackerId) && !m.fromSetup).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 3);
      wrap.innerHTML = recent.length ? recent.map((m) => measurementRowHtml(m)).join('') : `<p class="muted-text">Nothing logged yet.</p>`;
      wireMeasurementRowClicks(wrap);
      return;
    }
    if (logCategory === 'water') {
      const recent = state.waterEntries.slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 1);
      wrap.innerHTML = recent.length ? recent.map((e) => waterEntryRowHtml(e)).join('') : `<p class="muted-text">Nothing logged yet.</p>`;
      wireWaterEntryRowClicks(wrap);
      return;
    }
    if (logCategory === 'food') {
      const recent = state.food.entries.slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 1);
      wrap.innerHTML = recent.length ? recent.map((e) => foodEntryRowHtml(e)).join('') : `<p class="muted-text">Nothing logged yet.</p>`;
      wireFoodEntryRowClicks(wrap);
      return;
    }
    // A daily rep target logs through the Workout form; show it there too.
    const wantDaily = logWorkoutBorrowed;
    const recent = state.entries.filter((e) => isDailyEntry(e) === wantDaily).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 1);
    if (!recent.length) { wrap.innerHTML = `<p class="muted-text">Nothing logged yet. Your latest entry will show up here.</p>`; return; }
    wrap.innerHTML = recent.map((e) => entryRowHtml(e)).join('');
    wireEntryRowClicks(wrap);
  }

  function entrySummaryText(exercise, entry) {
    if (!exercise) return '';
    if (exercise.kind === 'habit') return entry.time ? `Done · ${new Date(`2000-01-01T${entry.time}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Done';
    if (exercise.kind === 'weight') {
      const sets = (entry.sets || []).map((s) => keepTogether(`${s.warmup ? 'Warm-up ' : ''}${round(Units.lbToDisplay(s.weight), 1)} × ${s.reps}`));
      return sets.length ? `${sets.join(' · ')} ${Units.weightUnitLabel()}` : '';
    }
    if (exercise.kind === 'reps') {
      return (entry.sets || []).map((s) => `${isTimed(exercise) ? fmtHold(s.reps) : s.reps}${s.addedWeight ? ` (+${round(Units.lbToDisplay(s.addedWeight), 1)}${Units.weightUnitLabel()})` : ''}`).join(', ') + (isTimed(exercise) ? '' : ' reps');
    }
    const bits = [];
    if (entry.distance != null) bits.push(fmtDistance(entry.distance));
    if (entry.duration != null) bits.push(fmtDuration(entry.duration));
    if (entry.distance && entry.duration) bits.push(fmtPaceFor(exercise, entry.duration / entry.distance));
    if (entry.rpe != null) bits.push(`RPE ${entry.rpe}`);
    return bits.join(' · ');
  }

  function sessionTag(entry) {
    if (entry.light) return ' <span class="tag">Light</span>';
    if (!Progression || !entry.training || entry.training === 'main') return '';
    return ` <span class="tag">${escapeHtml(Progression.sessions[entry.training])}</span>`;
  }

  function entryRowHtml(entry) {
    const ex = exerciseById(entry.exerciseId);
    return `
      <div class="entry-row" data-entry-id="${entry.id}">
        ${exerciseIconHtml(ex, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(ex ? exerciseLabel(ex) : 'Deleted exercise')}${sessionTag(entry)}</div>
          <div class="entry-row-sub">${escapeHtml(entrySummaryText(ex, entry))}${entry.note ? ` · ${escapeHtml(entry.note)}` : ''}</div>
        </div>
        <div class="entry-row-date">${fmtDateShort(entry.date)}</div>
      </div>`;
  }

  function wireEntryRowClicks(container) {
    container.querySelectorAll('.entry-row[data-entry-id]').forEach((row) => {
      wireOpenable(row, () => openEntryModal(row.getAttribute('data-entry-id')));
    });
  }

  function waterEntryRowHtml(e) {
    const cup = e.cupId ? cupById(e.cupId) : null;
    return `
      <div class="entry-row" data-water-entry-id="${e.id}">
        ${cupIconHtml(cup, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${cup ? escapeHtml(cup.name) : e.cupName ? escapeHtml(e.cupName) : 'Custom amount'}</div>
          <div class="entry-row-sub">${fmtVolume(e.amountMl)}</div>
        </div>
        <div class="entry-row-date">${fmtDateShort(e.date)}</div>
      </div>`;
  }

  function wireWaterEntryRowClicks(container) {
    container.querySelectorAll('.entry-row[data-water-entry-id]').forEach((row) => {
      wireOpenable(row, () => openWaterEntryModal(row.getAttribute('data-water-entry-id')));
    });
  }

  function openWaterEntryModal(entryId) {
    const e = state.waterEntries.find((x) => x.id === entryId);
    if (!e) return;
    openModal(`
      <div class="modal-title-row"><h2>Edit water entry</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        <label class="field"><span class="field-label">Date</span><input type="date" id="editWaterDate" value="${e.date}" /></label>
        <label class="field"><span class="field-label">Amount (${Units.volumeUnitLabel()})</span>
          <input type="number" step="any" min="0" id="editWaterAmount" value="${round(Units.mlToDisplay(e.amountMl), 1)}"${canonAttr(e.amountMl)} /></label>
        <div class="btn-row"><button class="btn btn-primary btn-block" id="saveWaterEntryBtn">Save changes</button></div>
        <button class="btn btn-danger btn-block" id="deleteWaterEntryBtn">Delete entry</button>
      </div>
    `);
    document.getElementById('saveWaterEntryBtn').addEventListener('click', () => {
      const raw = parseFloat(document.getElementById('editWaterAmount').value);
      if (Number.isNaN(raw) || raw <= 0) { warn('Enter an amount greater than zero.'); return; }
      const newMl = fieldCanon(document.getElementById('editWaterAmount'), Units.displayToMl);
      if (tooBigWater(newMl)) { warn(WATER_TOO_BIG); return; }
      const newDate = readDate('editWaterDate', e.date);
      if (!newDate) return;
      e.date = newDate;
      e.amountMl = newMl;
      if (!save()) return;
      closeModal();
      toast('Entry updated');
      renderRecentEntries(); renderDashboard(); renderHistory();
    });
    document.getElementById('deleteWaterEntryBtn').addEventListener('click', () => {
      confirmDialog('Delete this entry?', "This can't be undone.", 'Delete', () => {
        state.waterEntries = state.waterEntries.filter((x) => x.id !== entryId);
        if (!save()) return;
        toast('Entry deleted');
        renderRecentEntries(); renderDashboard(); renderHistory();
      }, true);
    });
  }

  function foodEntryRowHtml(e) {
    return `
      <div class="entry-row" data-food-entry-id="${e.id}">
        ${savedFoodIconHtml(savedFoodMatching(e), true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${e.note ? escapeHtml(e.note) : 'Quick calories'}</div>
          <div class="entry-row-sub num">${compactFoodLine(e)}</div>
        </div>
        <div class="entry-row-date">${fmtDateShort(e.date)}</div>
      </div>`;
  }

  function wireFoodEntryRowClicks(container) {
    container.querySelectorAll('.entry-row[data-food-entry-id]').forEach((row) => {
      wireOpenable(row, () => openFoodEntryModal(row.getAttribute('data-food-entry-id')));
    });
  }

  // Whether an entry is already a saved food: its note matches a saved food's
  // name (case-insensitive). Used only to hide the "Save as a saved food" button.
  function savedFoodMatching(entry) {
    if (!entry.note) return null;
    const name = entry.note.trim().toLowerCase();
    return state.food.savedFoods.find((f) => f.name.trim().toLowerCase() === name) || null;
  }
  function foodEntryAlreadySaved(entry) { return !!savedFoodMatching(entry); }

  // Only tracked macro fields are shown, so `Object.assign(e, values)` below
  // leaves any saved value for an untracked macro alone.
  function openFoodEntryModal(entryId) {
    const e = state.food.entries.find((x) => x.id === entryId);
    if (!e) return;
    // "Save as a saved food" prefills the saved-food form from this entry (its
    // `prefill` param). Hidden once a saved food with this name exists.
    const offerSaveAsFood = !foodEntryAlreadySaved(e);
    openModal(`
      <div class="modal-title-row"><h2>Edit food entry</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        <label class="field"><span class="field-label">Date</span><input type="date" id="editFoodDate" value="${e.date}" /></label>
        ${trackedMacroKeys().map((k) => {
          return `
        <label class="field"><span class="field-label">${MACRO_LABELS[k]}${MACRO_UNITS[k] ? ` (${MACRO_UNITS[k]})` : ''} <span class="muted-text">(optional)</span></span>
          <input type="number" step="any" min="0" id="editFood_${k}" value="${e[k] != null ? e[k] : ''}" /></label>`;
        }).join('')}
        <label class="field"><span class="field-label">Note</span><input type="text" id="editFoodNote" value="${e.note ? escapeHtml(e.note) : ''}" maxlength="200" /></label>
        ${offerSaveAsFood ? `<button type="button" class="btn btn-secondary btn-block" id="saveAsSavedFoodBtn">Save as a saved food</button>` : ''}
        <div class="btn-row"><button class="btn btn-primary btn-block" id="saveFoodEntryBtn">Save changes</button></div>
        <button class="btn btn-danger btn-block" id="deleteFoodEntryBtn">Delete entry</button>
      </div>
    `);
    const readMacro = (id) => {
      const raw = parseFloat(document.getElementById(id).value);
      return (!Number.isNaN(raw) && raw >= 0) ? raw : null;
    };
    document.getElementById('saveFoodEntryBtn').addEventListener('click', () => {
      const values = {};
      trackedMacroKeys().forEach((k) => { values[k] = readMacro(`editFood_${k}`); });
      if (!anyMacro(values)) { warn('Enter at least one value to save this entry.'); return; }
      if (macroTooBig(values)) return;
      const newDate = readDate('editFoodDate', e.date);
      if (!newDate) return;
      e.date = newDate;
      Object.assign(e, values);
      e.note = document.getElementById('editFoodNote').value.trim() || null;
      if (!save()) return;
      closeModal();
      toast('Entry updated');
      renderRecentEntries(); renderDashboard(); renderHistory();
    });
    const saveAsSavedFoodBtn = document.getElementById('saveAsSavedFoodBtn');
    if (saveAsSavedFoodBtn) {
      saveAsSavedFoodBtn.addEventListener('click', () => {
        const prefill = { name: e.note || '' };
        trackedMacroKeys().forEach((k) => { prefill[k] = e[k]; });
        openSavedFoodForm(null, prefill);
      });
    }
    document.getElementById('deleteFoodEntryBtn').addEventListener('click', () => {
      confirmDialog('Delete this entry?', "This can't be undone.", 'Delete', () => {
        state.food.entries = state.food.entries.filter((x) => x.id !== entryId);
        if (!save()) return;
        toast('Entry deleted');
        renderRecentEntries(); renderDashboard(); renderHistory();
      }, true);
    });
  }

  /* Saved Foods
     Named food templates (Manage -> Food -> Saved foods). Logging one is a
     single tap, optionally scaled by quantity, and creates a normal food entry. */

  function savedFoodById(id) { return state.food.savedFoods.find((f) => f.id === id); }

  // Category per saved food (default 'other'), used by the Log > Food filter
  // chips (see renderSavedFoodLogList()).
  const SAVED_FOOD_CATEGORIES = [
    { value: 'meal', label: 'Meal' },
    { value: 'snack', label: 'Snack' },
    { value: 'drink', label: 'Drink' },
    { value: 'other', label: 'Other' },
  ];

  function openSavedFoodForm(foodId, prefill) {
    const editing = !!foodId;
    const food = editing ? savedFoodById(foodId) : null;
    const seed = food || prefill || null;
    let selectedCategory = (seed && seed.category) || 'other';
    openModal(`
      <div class="modal-title-row"><h2>${editing ? 'Edit food' : 'Add a food'}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        ${nameIconHtml({ iconId: 'savedFoodIcon', inputId: 'savedFoodName', value: seed && seed.name, placeholder: 'e.g. Chicken breast, 6oz', maxlength: 60 })}
        <label class="field"><span class="field-label">Serving <span class="muted-text">(optional)</span></span>
          <input type="text" id="savedFoodServing" maxlength="40" placeholder="e.g. 1 cup, 100 g, 1 medium" value="${escapeHtml((seed && seed.serving) || '')}" autocomplete="off" />
          <span class="muted-text field-hint">You pick how many servings when you log it.</span></label>
        <div class="field">
          <span class="field-label">Category</span>
          <div class="segmented" id="savedFoodCategorySegmentedForm" role="radiogroup" aria-label="Category">
            ${SAVED_FOOD_CATEGORIES.map((c) => `<button type="button" data-category="${c.value}" role="radio">${c.label}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <span class="field-label">Per serving <span class="muted-text">(fill in what you know)</span></span>
          <div class="field-pair">
            ${trackedMacroKeys().map((k) => `
            <label class="field"><span class="field-label">${MACRO_LABELS[k]}${MACRO_UNITS[k] ? ` (${MACRO_UNITS[k]})` : ''}</span>
              <input type="number" step="any" min="0" inputmode="decimal" id="savedFood_${k}" value="${seed && seed[k] != null ? seed[k] : ''}" /></label>`).join('')}
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="saveSavedFoodBtn">${editing ? 'Save changes' : 'Save food'}</button>
        ${editing ? `<button type="button" class="btn-text-danger" id="deleteSavedFoodBtn">Delete saved food</button>` : ''}
      </div>
    `);
    const iconField = wireIconField('savedFoodIcon', () => 'utensils', seed && seed.icon);
    function setCategoryUI(val) {
      selectedCategory = val;
      document.querySelectorAll('#savedFoodCategorySegmentedForm button').forEach((btn) => {
        btn.setAttribute('aria-checked', String(btn.dataset.category === val));
      });
    }
    setCategoryUI(selectedCategory);
    document.querySelectorAll('#savedFoodCategorySegmentedForm button').forEach((btn) => {
      btn.addEventListener('click', () => setCategoryUI(btn.dataset.category));
    });
    document.getElementById('saveSavedFoodBtn').addEventListener('click', () => {
      const name = document.getElementById('savedFoodName').value.trim();
      if (!name) { warn('Give it a name.'); return; }
      const values = {};
      trackedMacroKeys().forEach((k) => {
        const el = document.getElementById(`savedFood_${k}`);
        const raw = el ? parseFloat(el.value) : NaN;
        values[k] = (!Number.isNaN(raw) && raw >= 0) ? raw : null;
      });
      if (!anyMacro(values)) { warn('Enter at least one value to save this food.'); return; }
      if (macroTooBig(values)) return;
      if (editing) {
        food.name = name;
        food.category = selectedCategory;
        const serving = document.getElementById('savedFoodServing').value.trim();
        if (serving) food.serving = serving; else delete food.serving;
        Object.assign(food, values);
        if (iconField.value()) food.icon = iconField.value(); else delete food.icon;
      } else {
        state.food.savedFoods.push({ id: genId('savedfood'), name, category: selectedCategory, favorite: false, ...values, ...(document.getElementById('savedFoodServing').value.trim() && { serving: document.getElementById('savedFoodServing').value.trim() }), ...(iconField.value() && { icon: iconField.value() }) });
      }
      if (!save()) return;
      closeModal();
      toast(editing ? 'Saved food updated' : 'Food saved');
      renderManage();
      renderLogView();
    });
    if (editing) {
      document.getElementById('deleteSavedFoodBtn').addEventListener('click', () => {
        confirmDialog('Delete this saved food?', "This can't be undone. Food entries already logged from it aren't affected.", 'Delete', () => {
          state.food.savedFoods = state.food.savedFoods.filter((f) => f.id !== foodId);
          if (!save()) return;
          toast('Saved food deleted');
          renderManage();
          renderLogView();
        }, true);
      });
    }
  }

  // Transient UI state (not saved) for the Log > Food quantity picker: the
  // expanded saved food and its quantity, reset to 1x when another row opens.
  let expandedSavedFoodId = null;
  let savedFoodQty = 1;
  
  // Every tracked macro on `food` scaled by `qty` and rounded to 1 decimal;
  // macros it has no value for stay null.
  function scaledSavedFoodValues(food, qty) {
    const values = {};
    // Every macro, tracked or not, so turning one on later still shows it for past entries.
    MACRO_KEYS.forEach((k) => { values[k] = food[k] != null ? round(food[k] * qty, 1) : null; });
    return values;
  }
  // Same ceilings the backup validator uses, so anything saved here can be exported and re-imported.
  function macroTooBig(values) {
    const bad = Object.keys(values).find((k) => values[k] != null && values[k] > window.FitBackup.macroLimit(k));
    if (!bad) return false;
    warn(`That ${MACRO_LABELS[bad].toLowerCase()} value is too large to be right.`);
    return true;
  }

  // Transient UI state (never saved).
  const foodLog = { seg: 'mine', cat: 'all', query: '', showAll: false, manualOpen: false };
  const FOOD_LIST_LIMIT = 5;
  let savedFoodDate = null;

  // Compact food line: serving, calories, tracked macros (P/C/F) and caffeine.
  function compactFoodLine(food) {
    const tracked = trackedMacroKeys();
    const parts = [];
    if (food.serving) parts.push(escapeHtml(food.serving));
    if (food.calories != null) parts.push(`${Math.round(food.calories)} cal`);
    [['protein', 'P'], ['carbs', 'C'], ['fat', 'F']].forEach(([k, l]) => { if (tracked.includes(k) && food[k] != null) parts.push(`${l} ${Math.round(food[k])}`); });
    if (tracked.includes('caffeine') && food.caffeine) parts.push(`${Math.round(food.caffeine)} mg caffeine`);
    return parts.join(' · ');
  }

  // The weekly summaries now live in the Home streak sheet.
  function relDay(iso) {
    const gap = dayGap(iso, todayISO());
    if (gap === 0) return 'today';
    if (gap === 1) return 'yesterday';
    return gap > 1 && gap < 7 ? dayLabel(iso) : fmtDateShort(iso);
  }
  function glanceMeter(pct, fillClass = '') {
    return `<div class="meter meter-sm"><div class="meter-fill${fillClass}" style="--fill:${Math.max(0, Math.min(100, pct))}%"></div></div>`;
  }
  function glanceHtml({ eyebrow, value, unit, empty, row2, action }) {
    return `
      <div class="lg-r1">
        <div class="lg-ev"><span class="lg-eb">${eyebrow}</span>${empty ? '<span class="lg-v is-empty">None yet</span>' : `<span class="lg-v">${value} <span class="lg-u">${unit}</span></span>`}</div>
        ${action ? `<button type="button" class="btn btn-secondary btn-sm" data-glance-link>${action}</button>` : ''}
      </div>
      <div class="lg-r2">${row2}</div>`;
  }

  function logGoalLink() {
    if (logCategory === 'water') {
      const { total, pct } = waterProgressPct(todayISO());
      const goal = state.water.goalMl;
      const value = waterShown(total);
      const status = !goal ? 'No daily goal' : total >= goal ? 'Goal reached' : fmtVolume(goal - total) + ' left';
      return {
        html: glanceHtml({
          eyebrow: 'Today',
          value,
          unit: goal ? 'of ' + fmtVolume(goal) : Units.volumeUnitLabel(),
          row2: (goal ? glanceMeter(pct, total >= goal ? ' is-complete' : '') : '') + '<span class="lg-tx">' + status + '</span>',
          action: goal ? 'Edit goal' : 'Set goal',
        }),
        link: openWaterGoalSheet,
      };
    }
    const t = trackerById(byId('logTracker').value);
    if (!t) return null;
    const last = latestMeasurement(t.id);
    const value = last ? fmtTrackerValue(t, last.value) + ' · ' + relDay(last.date) : 'No readings yet';
    return {
      html: `<div class="lg-r1"><span class="muted-text">${value}</span><button type="button" class="link-btn" data-glance-link>${t.goal != null ? 'Edit' : 'Set'} goal</button></div>`,
      link: () => openTrackerForm(t.id, { goalOnly: true }),
    };
  }
  function foodGlance() {
    const eaten = foodTotalsForDate(todayISO()).calories || 0;
    const cal = macroGoalInfo('calories');
    const goal = cal.enabled && cal.goal != null ? cal.goal : null;
    const fmt = (n) => Math.round(n).toLocaleString();
    if (caloriesMissing(todayISO())) return {
      html: glanceHtml({ eyebrow: 'Today', value: '—', unit: '', row2: '<span class="lg-tx">Calories not logged</span>', action: 'Details' }),
      link: () => openFoodDetail(),
    };
    const status = goal == null ? 'No calorie target' : eaten > goal ? `${fmt(eaten - goal)} over ${fmt(goal)}` : `${fmt(goal - eaten)} left of ${fmt(goal)}`;
    return {
      html: glanceHtml({ eyebrow: 'Today', value: fmt(eaten), unit: 'cal',
        row2: `${goal != null ? glanceMeter((eaten / goal) * 100, eaten > goal ? ' is-over' : '') : ''}<span class="lg-tx">${status}</span>`, action: 'Details' }),
      link: () => openFoodDetail(),
    };
  }

  function renderLogGlance() {
    const card = document.getElementById('logGlance');
    const on = availableDomainCategories().some((c) => c.id === logCategory) || (logWorkoutBorrowed && logCategory === 'workout');

    const g = on && logCategory === 'food' ? foodGlance() :
      on && logCategory === 'water' ? logGoalLink() : null;
    card.classList.toggle('inline-goal',logCategory === 'measurements');
    card.hidden = !g;
    if (!g) return;
    card.innerHTML = g.html;
    const link = card.querySelector('[data-glance-link]');
    if (link && g.link) link.addEventListener('click', g.link);
  }

  function renderSavedFoodLogList() {
    const wrap = document.getElementById('savedFoodsWrap');
    const list = document.getElementById('savedFoodLogList');
    const foods = state.food.savedFoods;
    wrap.hidden = foods.length === 0 || logCategory !== 'food';
    if (!foods.length) { list.innerHTML = ''; return; }

    const lastUsed = savedFoodLastUsedMap();
    const q = foodLog.query.trim().toLowerCase();
    const favs = foods.filter((f) => f.favorite);
    const recent = foods.filter((f) => lastUsed[f.id]).sort((a, b) => lastUsed[b.id].localeCompare(lastUsed[a.id]));
    const byName = (a, b) => a.name.localeCompare(b.name);
    const searching = !!q;
    const seg = searching ? 'all' : foodLog.seg;
    const mine = favs.concat(recent.filter((f) => !f.favorite));
    let base = seg === 'mine' ? (mine.length ? mine : foods.slice().sort(byName)) : seg === 'fav' ? favs : seg === 'recent' ? recent : foods.slice().sort(byName);
    if (searching) base = foods.filter((f) => f.name.toLowerCase().includes(q)).sort(byName);

    const counts = {};
    base.forEach((f) => { const c = f.category || 'other'; counts[c] = (counts[c] || 0) + 1; });
    if (foodLog.cat !== 'all' && !counts[foodLog.cat]) foodLog.cat = 'all';
    foodLog.groups = SAVED_FOOD_CATEGORIES.filter((c) => counts[c.value]).map((c) => [c.value, SAVED_FOOD_CHIP_LABELS[c.value], counts[c.value]]);
    syncPickerFilter('food', searching ? null : pickerFilterText(foodLog.seg, foodLog.cat === 'all' ? '' : SAVED_FOOD_CHIP_LABELS[foodLog.cat]));

    const filtered = foodLog.cat === 'all' ? base : base.filter((f) => (f.category || 'other') === foodLog.cat);
    const limited = !searching && foodLog.cat === 'all' && !foodLog.showAll && filtered.length > FOOD_LIST_LIMIT;
    const shown = limited ? filtered.slice(0, FOOD_LIST_LIMIT) : filtered;
    const more = document.getElementById('foodShowAll');
    more.hidden = !limited;
    if (limited) more.innerHTML = `${seg === 'fav' ? 'Show all favorites' : seg === 'recent' ? 'Show all recent' : `Show all ${filtered.length}`} ${uiIcon('chevron-right')}`;
    if (seg === 'mine' && !searching && foodLog.cat === 'all') { more.hidden = foods.length <= shown.length; more.innerHTML = `Show all ${foods.length} foods ${uiIcon('chevron-right')}`; }

    if (!shown.length) {
      list.innerHTML = `<p class="muted-text org-empty">${searching ? `No saved foods match "${escapeHtml(foodLog.query.trim())}".`
        : seg === 'fav' ? 'No favorites yet. Tap the ☆ on a saved food to keep it here.'
        : seg === 'recent' ? 'Nothing logged from a saved food yet.' : 'No saved foods in this category.'}</p>`;
      return;
    }
    // Until the first food is logged, a key for the short macro letters in each row.
    const tracked = trackedMacroKeys().filter((k) => ['protein', 'carbs', 'fat'].includes(k));
    const key = !state.food.entries.length && tracked.length
      ? `<p class="muted-text food-key">${tracked.map((k) => `${k[0].toUpperCase()} ${k}`).join(' · ')}, in grams. Tap Log for one serving.</p>` : '';
    list.innerHTML = key + shown.map((food) => {
      const expanded = expandedSavedFoodId === food.id;
      return `
        <div class="entry-row saved-food-log-row" data-saved-food-id="${food.id}" role="button" tabindex="0">
          ${savedFoodIconHtml(food, true)}
          <div class="entry-row-main">
            <div class="entry-row-title">${escapeHtml(food.name)}</div>
            <div class="entry-row-sub num">${compactFoodLine(food)}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm glance-btn" data-quick-add="${food.id}" aria-label="Log one serving of ${escapeHtml(food.name)}">Log</button>
        </div>
        ${expanded ? `
        <div class="card form-card saved-food-qty-card">
          <div class="field"><span class="field-label qty-label"><span>Servings${food.serving ? ` <span class="muted-text">(1 = ${escapeHtml(food.serving)})</span>` : ''}</span>${starButtonHtml('data-fav', food.id, food.favorite)}</span>
            <div class="stepper" id="savedFoodStepper" role="group" aria-label="Servings">
              <button type="button" class="stepper-btn" data-step="-1" aria-label="Fewer servings">${uiIcon('minus')}</button>
              <input type="number" inputmode="decimal" step="0.25" min="0.25" id="savedFoodCustomQty" value="${savedFoodQty}" aria-label="Servings" data-enter-clicks="logSavedFoodBtn" />
              <button type="button" class="stepper-btn" data-step="1" aria-label="More servings">${uiIcon('plus')}</button>
            </div></div>
          <label class="field"><span class="field-label">Date</span>
            <input type="date" id="savedFoodDate" value="${savedFoodDate || todayISO()}" /></label>
          <p class="muted-text field-hint" id="savedFoodLogsHint">Logs: ${macroSummaryText(scaledSavedFoodValues(food, savedFoodQty))}</p>
          <button type="button" class="btn btn-primary btn-block" id="logSavedFoodBtn">Log it</button>
        </div>` : ''}`;
    }).join('');
    const stepper = document.getElementById('savedFoodStepper');
    if (stepper) {
      stepper.querySelectorAll('[data-step]').forEach((btn) => btn.addEventListener('click', () => {
        const next = Math.round((savedFoodQty + Number(btn.dataset.step) * 0.25) * 100) / 100;
        savedFoodQty = Math.min(99, Math.max(0.25, next));
        renderSavedFoodLogList();
      }));
      const customInput = document.getElementById('savedFoodCustomQty');
      // Only store the amount here. Re-rendering on blur would replace the Log it button under a tap.
      customInput.addEventListener('input', () => {
        const raw = parseFloat(customInput.value);
        if (Number.isNaN(raw) || raw <= 0) return;
        savedFoodQty = Math.min(99, raw);
        const f = savedFoodById(expandedSavedFoodId);
        const hint = document.getElementById('savedFoodLogsHint');
        if (f && hint) hint.textContent = `Logs: ${macroSummaryText(scaledSavedFoodValues(f, savedFoodQty))}`;
      });
    }
    const dateInput = document.getElementById('savedFoodDate');
    if (dateInput) dateInput.addEventListener('input', () => { savedFoodDate = dateInput.value || null; });
    const logBtn = document.getElementById('logSavedFoodBtn');
    if (logBtn) logBtn.addEventListener('click', () => {
      const customInput = document.getElementById('savedFoodCustomQty');
      if (customInput) {
        const raw = parseFloat(customInput.value);
        if (Number.isNaN(raw) || raw <= 0) { warn('Enter how many servings, more than 0.'); return; }
        savedFoodQty = Math.min(99, raw);
      }
      logSavedFood(expandedSavedFoodId, savedFoodQty);
    });
  }

  // `date` is given by one-tap quick-add (always today); the expanded row's Log button omits it
  // and uses that row's date picker.
  function logSavedFood(foodId, qty, date) {
    const food = savedFoodById(foodId);
    if (!food) return;
    const values = scaledSavedFoodValues(food, qty);
    if (macroTooBig(values)) return;
    const dateEl = document.getElementById('savedFoodDate');
    date = date || (dateEl && dateEl.value) || savedFoodDate || todayISO();
    if (!window.FitBackup.validDate(date, todayISO())) { warn('Pick a valid date, no more than a day or two ahead.'); return; }
    state.food.entries.push({ id: genId('food'), date, ...values, note: food.name, savedFoodId: food.id });
    if (!save()) return;
    toast(`${food.name} logged`);
    expandedSavedFoodId = null;
    savedFoodQty = 1;
    savedFoodDate = null;
    renderSavedFoodLogList();
    renderSavedFoodManageList();
    renderRecentEntries();
    renderDashboard();
    renderHistory();
  }

  function wireFoodLog() {
    const reset = () => { expandedSavedFoodId = null; savedFoodQty = 1; };
    wirePickerFilter('food', () => ({
      title: 'Filter foods', groupLabel: 'Type', show: foodLog.seg, group: foodLog.cat, groups: foodLog.groups || [],
      set: (seg, cat) => { foodLog.seg = seg; foodLog.cat = cat; foodLog.showAll = false; reset(); renderSavedFoodLogList(); },
    }));
    document.getElementById('foodSearch').addEventListener('input', (ev) => {
      foodLog.query = ev.target.value; foodLog.cat = 'all';
      reset(); renderSavedFoodLogList();
    });
    const list = document.getElementById('savedFoodLogList');
    const pick = (ev) => {
      const star = ev.target.closest('[data-fav]');
      if (star) { ev.stopPropagation(); toggleSavedFoodFavorite(star.dataset.fav); return; }
      const quick = ev.target.closest('[data-quick-add]');
      if (quick) { ev.stopPropagation(); logSavedFood(quick.dataset.quickAdd, 1, todayISO()); return; }
      const row = ev.target.closest('.saved-food-log-row');
      if (!row) return;
      const id = row.dataset.savedFoodId;
      expandedSavedFoodId = expandedSavedFoodId === id ? null : id;
      savedFoodQty = 1;
      renderSavedFoodLogList();
    };
    list.addEventListener('click', pick);
    list.addEventListener('keydown', (ev) => {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList.contains('saved-food-log-row')) { ev.preventDefault(); pick(ev); }
    });
    document.getElementById('foodShowAll').addEventListener('click', () => { if (foodLog.seg === 'mine') foodLog.seg = 'all'; foodLog.showAll = true; renderSavedFoodLogList(); });
    document.getElementById('logFoodManualBtn').addEventListener('click', () => { foodLog.manualOpen = !foodLog.manualOpen; renderLogView(); });
    document.getElementById('logFoodCreateBtn').addEventListener('click', () => openSavedFoodForm(null));
  }

  const foodManage = { query: '', show: 'all', cat: 'all', sort: 'recent', showAll: false };
  const FOOD_SORTS = [['recent', 'Recently used'], ['az', 'A–Z']];

  function savedFoodRowHtml(food) {
    return `
      <div class="entry-row is-manage" data-saved-food-id="${food.id}">
        ${savedFoodIconHtml(food, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(food.name)}</div>
          <div class="entry-row-sub">${savedFoodCategoryLabel(food)}${food.serving ? ` · ${escapeHtml(food.serving)}` : ''} · ${macroSummaryText(food)}</div>
        </div>
        <div class="entry-row-actions">
          <button class="icon-btn" data-action="edit-saved-food" data-id="${food.id}" aria-label="Edit">${EDIT_ICON_SVG}</button>
        </div>
        ${starButtonHtml('data-fav', food.id, food.favorite)}
      </div>`;
  }

  function renderSavedFoodManageList() {
    const wrap = document.getElementById('savedFoodManageList');
    const foods = state.food.savedFoods;
    document.getElementById('foodManageSearch').closest('.search-row').hidden = foods.length === 0;
    if (!foods.length) {
      syncPickerFilter('foodManage', null);
      wrap.innerHTML = '<p class="muted-text">No saved foods yet. Look a food up once, save it here, then log it in one tap from Log > Food.</p>';
      return;
    }
    const q = foodManage.query.trim().toLowerCase();
    const queried = q ? foods.filter((f) => f.name.toLowerCase().includes(q) || savedFoodCategoryLabel(f).toLowerCase().includes(q)) : foods;
    const favCount = queried.filter((f) => f.favorite).length;
    const counts = {};
    queried.forEach((f) => { const c = f.category || 'other'; counts[c] = (counts[c] || 0) + 1; });
    if (foodManage.show === 'fav' && !favCount) foodManage.show = 'all';
    if (foodManage.cat !== 'all' && !counts[foodManage.cat]) foodManage.cat = 'all';
    foodManage.shows = [['all', 'All', queried.length], ...(favCount ? [['fav', 'Favorites', favCount]] : [])];
    foodManage.groups = SAVED_FOOD_CATEGORIES.filter((c) => counts[c.value]).map((c) => [c.value, SAVED_FOOD_CHIP_LABELS[c.value], counts[c.value]]);
    const catLabel = foodManage.cat === 'all' ? '' : SAVED_FOOD_CHIP_LABELS[foodManage.cat];
    syncPickerFilter('foodManage', [foodManage.show === 'fav' ? 'Favorites' : '', catLabel].filter(Boolean).join(' · ') || null);

    let visible = queried.filter((f) => (foodManage.show !== 'fav' || f.favorite) && (foodManage.cat === 'all' || (f.category || 'other') === foodManage.cat));
    const lastUsed = savedFoodLastUsedMap();
    visible = visible.slice().sort((a, b) => {
      if (foodManage.sort === 'recent') {
        const ka = lastUsed[a.id] || '', kb = lastUsed[b.id] || '';
        if (ka !== kb) return kb.localeCompare(ka);
      }
      return a.name.localeCompare(b.name);
    });
    const filtering = !!q || foodManage.show !== 'all' || foodManage.cat !== 'all';
    const limited = !filtering && !foodManage.showAll && visible.length > FOOD_LIST_LIMIT;
    const shown = limited ? visible.slice(0, FOOD_LIST_LIMIT) : visible;
    wrap.innerHTML = `<div class="card org-card flush">${shown.length
      ? `<div class="g-list">${shown.map(savedFoodRowHtml).join('')}</div>`
      : '<p class="muted-text org-empty">No saved foods match.</p>'}
      ${limited ? `<button type="button" class="showall" id="foodManageShowAll">Show all ${visible.length} ${uiIcon('chevron-right')}</button>` : ''}</div>`;
  }

  function wireManageFood() {
    document.getElementById('foodManageSearch').addEventListener('input', (ev) => { foodManage.query = ev.target.value; renderSavedFoodManageList(); });
    wirePickerFilter('foodManage', () => ({
      title: 'Filter foods', groupLabel: 'Type', shows: foodManage.shows, show: foodManage.show, group: foodManage.cat, groups: foodManage.groups || [],
      sorts: FOOD_SORTS, sort: foodManage.sort,
      set: (show, cat) => { foodManage.show = show; foodManage.cat = cat; renderSavedFoodManageList(); },
      setSort: (sort) => { foodManage.sort = sort; renderSavedFoodManageList(); },
    }));
    document.getElementById('savedFoodManageList').addEventListener('click', (ev) => {
      const star = ev.target.closest('[data-fav]');
      if (star) { toggleSavedFoodFavorite(star.dataset.fav); return; }
      const edit = ev.target.closest('[data-action="edit-saved-food"]');
      if (edit) { openSavedFoodForm(edit.dataset.id); return; }
      if (ev.target.closest('#foodManageShowAll')) { foodManage.showAll = true; renderSavedFoodManageList(); }
    });
  }

  // The Light session switch shows for lifts and rep exercises, and starts off for each entry.
  function syncLogLight(ex) {
    document.getElementById('logLightRow').hidden = !canBeLight(ex) || focusedSets(ex);
    document.getElementById('logLightSwitch').setAttribute('aria-checked', 'false');
  }

  function handleLogSubmit(ev) {
    ev.preventDefault();
    const select = document.getElementById('logExercise');
    const ex = exerciseById(select.value);
    if (!ex) { warn('Pick an exercise first.'); return; }
    if (ex.kind === 'habit') return;
    const host = document.getElementById('logDynamicFields');
    if (host.querySelector('.lift-plan')) { reviewSession(ex, host); return; }
    const fields = readDynamicFields(host, ex);
    if (fields && fields.error) { warn(fields.error); return; }
    if (!fields) { warn('Enter at least one value before saving.'); return; }
    const date = readDate('logDate', todayISO());
    if (!date) return;
    const note = document.getElementById('logNote').value.trim();
    // Add sets to the same session. Keep light practice separate from main work.
    const light = fields.training ? fields.training === 'light' : canBeLight(ex) && isOn(document.getElementById('logLightSwitch'));
    const sameDay = Array.isArray(fields.sets)
      ? state.entries
          .filter(
            (e) =>
              e.exerciseId === ex.id &&
              e.date === date &&
              e.training === fields.training &&
              !!e.light === !!light &&
              Array.isArray(e.sets) &&
              e.sets.length,
          )
          .pop()
      : null;
    let message = 'Entry saved';
    const originalEntries = state.entries;
    if (sameDay) {
      const hasPrimary = sameDay.sets.some((st) => !st.warmup && st.primary);
      const sets = sameDay.sets.concat(fields.sets.map((st) => (hasPrimary && st.primary ? Object.assign({}, st, { primary: undefined }) : st)));
      const combined = note && note !== sameDay.note ? [sameDay.note,note].filter(Boolean).join(' · ') : sameDay.note;
      if (combined?.length > 2000) { warn('Shorten the session notes to 2,000 characters.'); return; }
      state.entries = state.entries.map(e => e === sameDay ? {...e,sets,note:combined} : e);
      message = `Added ${fields.sets.length === 1 ? 'a set' : `${fields.sets.length} sets`} to ${date === todayISO() ? "today's" : "that day's"} ${ex.name}`;
    } else {
      state.entries = [...originalEntries, Object.assign({ id: genId('en'), exerciseId: ex.id, date, note: note || null }, fields, light ? { light: true } : {})];
    }
    if (!save()) {
      state.entries = originalEntries;
      return;
    }
    toast(message);
    dropDraft(ex.id);
    document.getElementById('logNote').value = '';
    syncLogLight(ex);
    renderDynamicFields(document.getElementById('logDynamicFields'), ex);
    renderLogExerciseHead();
    renderRecentEntries();
    renderDashboard();
    renderHistory();
    closeLift();
  }

  // A month calendar above the entry list, with a dot per category active that day
  // (colors in `.cal-dot-*` in styles.css, slots in CAL_DOT_SLOTS): workout, daily, water goal
  // met, food, body measurement. Tapping a day filters "All entries" (within the active
  // domain tab) to that day; tapping it again clears the filter.

  let calendarMonth = (() => { const d = new Date(); d.setDate(1); return d; })();

  // Date filter for the "All entries" list; null shows everything. Starts as today.
  let historySelectedDate = todayISO();
  let calendarExpanded = false;
  let calendarAnchor = historySelectedDate;

  // Fixed order (left to right) for the calendar dots and their legend.
  const CAL_DOT_SLOTS = [['workout', 'cal-dot-workout'], ['daily', 'cal-dot-daily'], ['water', 'cal-dot-water'], ['food', 'cal-dot-food'], ['measurements', 'cal-dot-body']];

  function dayActivity(dateIso) {
    // A domain that is switched off shows no dot.
    const dayEntries = state.entries.filter((e) => e.date === dateIso);
    const workout = domainTracked('workout') && dayEntries.some((e) => !isDailyEntry(e));
    const daily = domainTracked('daily') && dayEntries.some(isDailyEntry);
    const body =
      domainTracked('measurements') && (state.measurements.some((m) => m.date === dateIso && !m.fromSetup) || labRows().some((r) => r.date === dateIso));
    const waterHit = domainTracked('water') && !!(state.water.goalMl && waterTotalForDate(dateIso) >= state.water.goalMl);
    const food = domainTracked('food') && state.food.entries.some((e) => e.date === dateIso);
    return { workout, daily, body, waterHit, food };
  }

  /* Calendar streaks
     Each legend entry carries its area's current streak, counted on the same days its dot
     marks: weeks for workouts (rest days never break it), days for Routine, Water goal and
     Food, and days or weeks for Body depending on how often it is logged
     (FitCalc.loggingRhythm). Today may still be empty without breaking a streak. */
  const CAL_AREA_NAMES = { workout: 'Workout', daily: 'Routine', water: 'Water goal', food: 'Food', measurements: 'Body' };
  function calendarStreaks() {
    const C = window.FitCalc;
    const dates = { workout: new Set(), daily: new Set(), water: new Set(), food: new Set(), measurements: new Set() };
    state.entries.forEach((e) => (isDailyEntry(e) ? dates.daily : dates.workout).add(e.date));
    state.measurements.forEach((m) => { if (!m.fromSetup) dates.measurements.add(m.date); });
    state.food.entries.forEach((f) => dates.food.add(f.date));
    const goal = state.water.goalMl;
    if (goal) Object.entries(waterByDate()).forEach(([d, ml]) => { if (ml >= goal) dates.water.add(d); });
    const out = {};
    Object.entries(dates).forEach(([area, set]) => {
      if (area === 'workout') {
        out[area] = workoutWeeks();
        return;
      }
      const unit = (area === 'measurements' && C.loggingRhythm([...set]) === 'week') ? 'week' : 'day';
      out[area] = { unit, current: unit === 'week' ? C.computeWeekStreak(set, todayISO()) : C.computeStreak(set, todayISO()), best: C.longestStreak(set, unit) };
    });
    return out;
  }

  function renderCalendarLegend() {
    const streaks = calendarStreaks();
    document.getElementById('calendarLegend').innerHTML = CAL_DOT_SLOTS.filter(([area]) => domainTracked(area)).map(([area, cls]) => {
      const { unit, current, best } = streaks[area];
      const count = current ? `<span class="cal-streak">${FLAME_ICON_SVG}${plural(current, unit)}<span class="sr-only"> in a row, best ${plural(best, unit)}</span></span>` : '';
      return `<span class="cal-key"><i class="cal-dot ${cls}"></i>${CAL_AREA_NAMES[area]}${count}</span>`;
    }).join('');
  }

  function renderHistoryCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const todayIso = todayISO();
    const week = historySelectedDate ? weekOf(historySelectedDate) : null;
    const first = weekOf(calendarAnchor);
    const last = addDays(first, 6);
    const label = (iso, withYear) => new Date(iso + 'T12:00:00').toLocaleDateString(undefined,
      { month: 'short', day: 'numeric', year: withYear ? 'numeric' : undefined });
    const range = label(first, first.slice(0, 4) !== last.slice(0, 4)) + ' – ' + label(last, true);
    document.getElementById('calMonthLabel').textContent = calendarExpanded
      ? calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : range;
    const mode = document.getElementById('historyMode');
    mode.textContent = calendarExpanded ? 'Week' : 'Month';
    mode.setAttribute('aria-expanded', String(calendarExpanded));
    document.getElementById('calendarLegend').hidden = !calendarExpanded;
    document.getElementById('historyAll').textContent = historySelectedDate ? 'All dates' : 'Today';
    for (const side of ['Prev', 'Next']) document.getElementById('cal' + side + 'Btn').setAttribute('aria-label',
      (side === 'Next' ? 'Next' : 'Previous') + (calendarExpanded ? ' month' : ' week'));
    const offset = calendarExpanded ? (new Date(year, month, 1).getDay() + 6) % 7 : 0;
    const dates = calendarExpanded ? Array.from({ length: new Date(year, month + 1, 0).getDate() },
      (_, i) => localDateISO(new Date(year, month, i + 1))) : weekDays(first);
    let html = '<button type="button" class="calendar-day" disabled></button>'.repeat(offset);
    for (const dateIso of dates) {
      const day = Number(dateIso.slice(-2));
      const { workout, daily, body, waterHit, food } = dayActivity(dateIso);
      const doneToday = [workout && 'workout', daily && 'daily', waterHit && 'water goal', food && 'food', body && 'body'].filter(Boolean);
      const label = `${new Date(dateIso + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}${doneToday.length ? ', ' + doneToday.join(', ') : ''}`;
      const dots = CAL_DOT_SLOTS.filter(([area]) => domainTracked(area))
        .map(([area, cls]) => `<span class="cal-dot ${cls}${({ workout, daily, water: waterHit, food, measurements: body })[area] ? '' : ' is-empty'}"></span>`).join('');
      html += `
        <button type="button" class="calendar-day ${dateIso === todayIso ? 'is-today' : ''} ${dateIso === historySelectedDate ? 'is-selected' : ''}${week && weekOf(dateIso) === week ? ' in-week' : ''}" data-date="${dateIso}" aria-label="${label}" aria-pressed="${dateIso === historySelectedDate}">
          <span>${day}</span>
          <span class="calendar-day-dots">${dots}</span>
        </button>`;
    }
    document.getElementById('calendarGrid').innerHTML = html;
    renderCalendarLegend();
    document.querySelectorAll('#calendarGrid .calendar-day[data-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const date = btn.dataset.date;
        calendarAnchor = date;
        historySelectedDate = historySelectedDate === date ? null : date;
        renderHistory();
      });
    });
  }

  function renderHistoryFilter() {
    const select = document.getElementById('historyFilter');
    const prev = select.value;
    const daily = historyCategory === 'daily';
    // Only what has entries: filtering to something never logged would show nothing.
    const groups = groupBySection(state.exercises.filter((e) => isDailyEx(e) === daily && entriesFor(e.id).length));
    let html = `<option value="__all__">${daily ? 'All daily items' : 'All exercises'}</option>`;
    ['goal', 'daily', 'accessory'].forEach((sec) => {
      if (!groups[sec].length) return;
      html += `<optgroup label="${SECTION_LABELS[sec]}">` +
        groups[sec].map((ex) => `<option value="${ex.id}">${exerciseLabelHtml(ex)}${ex.archived ? ' (archived)' : ''}</option>`).join('') +
        `</optgroup>`;
    });
    select.innerHTML = html;
    if (prev && [...select.options].some((o) => o.value === prev)) select.value = prev;
  }

  let historyCategory = 'workout';

  function renderHistoryCategorySegmented() {
    const cats = availableDomainCategories();
    if (cats.length && !cats.some((c) => c.id === historyCategory)) historyCategory = cats[0].id;
    const seg = document.getElementById('historyCategorySegmented');
    seg.innerHTML = domainTabsHtml(cats, historyCategory);
    seg.hidden = cats.length < 2;
    seg.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => { historyCategory = b.dataset.domainCat; renderHistory(); });
    });
    document.getElementById('historyFilterField').hidden = !(historyCategory === 'workout' || historyCategory === 'daily') || !cats.length;
  }

  // Heading for the list: "All entries", "Today", or the selected date.
  function historyListHeadingText() {
    if (!historySelectedDate) return 'All entries';
    if (historySelectedDate === todayISO()) return 'Today';
    return new Date(historySelectedDate + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  // Set #historyEmpty's visibility and wording; an empty selected day reads
  // differently from an empty history.
  function setHistoryEmpty(isEmpty) {
    document.getElementById('historyEmpty').hidden = !isEmpty;
    if (!isEmpty) return;
    const textEl = document.getElementById('historyEmptyText');
    if (textEl) textEl.textContent = historySelectedDate ? `Nothing logged for ${historyListHeadingText().toLowerCase() === 'today' ? 'today' : 'this day'}.` : 'No entries logged yet.';
  }

  /* The week card
     Above the tapped day's entries: that day's Monday-to-Sunday week for the area being shown,
     drawn with the same pieces as Progress. Days after today are left out. */
  function weekRange(week) {
    const end = addDays(week, 6);
    const fmt = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return end >= todayISO() && week <= todayISO() ? `${fmt(week)} to today` : `${fmt(week)} to ${fmt(end)}`;
  }
  const weekDays = (week) => daysBetween(week, addDays(week, 6));
  const weekNone = (text) => `<p class="muted-text week-none">${text}</p>`;

  function workoutWeekHtml(week) {
    const days = weekDays(week).filter((d) => d <= todayISO());
    const inWeek = state.entries.filter((e) => days.includes(e.date));
    const top = {};
    inWeek.forEach((e) => (e.sets || []).forEach((st) => { const k = e.exerciseId + e.date; if (!st.warmup && st.reps > 0 && st.weight > (top[k] || 0)) top[k] = st.weight; }));
    let sets = 0;
    let volume = 0;
    let best = null;
    const trained = new Set();
    let cardio = 0;
    inWeek.forEach((e) => {
      const ex = exerciseById(e.exerciseId);
      if (!ex) return;
      if (!isDailyEx(ex) && ex.kind !== 'habit') trained.add(e.date);
      if (ex.kind === 'cardio') { cardio += 1; return; }
      if (!countsForMuscles(ex)) return;
      const floor = ex.kind === 'weight' ? (top[e.exerciseId + e.date] || 0) * S.WARMUP_CUTOFF : 0;
      sets += (e.sets || []).filter((st) => !st.warmup && st.reps > 0 && (st.weight || 0) >= floor).length;
      if (ex.kind !== 'weight' || isDailyEx(ex)) return;
      (e.sets || []).forEach((st) => {
        if (!(st.reps > 0) || st.weight == null) return;
        volume += st.weight * st.reps;
        if (st.warmup) return;
        const est = S.estimateOneRM(st.weight, st.reps);
        if (est && (!best || est.value > best.value)) best = { value: est.value, text: `${exerciseLabel(ex)} ${fmtWeight(st.weight)} × ${st.reps}` };
      });
    });
    if (!trained.size && !sets) return weekNone('No workouts this week.');
    const tiles = [
      { value: String(trained.size), label: trained.size === 1 ? 'Workout day' : 'Workout days' },
      { value: String(sets), label: 'Working sets' },
      volume ? { value: fmtInt(Units.lbToDisplay(volume)), unit: Units.weightUnitLabel(), label: 'Volume' } : null,
      cardio ? { value: String(cardio), label: cardio === 1 ? 'Cardio session' : 'Cardio sessions' } : null,
    ].filter(Boolean).slice(0, 3);
    let muscles = '';
    if (state.settings.showMuscleSets) {
      const map = muscleWeekMap(muscleSetsByWeek([week]), 0, `Sets per muscle, week of ${chartDay(week)}`);
      muscles = `<div class="week-muscles">${map.html}<div class="cc-foot">
        <div class="cc-links"><button type="button" class="link-btn" data-week-muscles>Each muscle${CHEVRON_RIGHT_SVG}</button></div></div></div>`;
    }
    return `${kpiRowHtml(tiles)}${best ? `<p class="week-fact muted-text">Best set: ${escapeHtml(best.text)}</p>` : ''}${muscles}`;
  }

  function dailyWeekHtml(week) {
    const dates = weekDays(week);
    const goal = workoutGoalOn();
    const items = activeExercises().filter(isDailyEx).filter((ex) => !goal || ex.kind === 'habit');
    const rows = items.map((ex) => {
      const byDate = {};
      entriesFor(ex.id).forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });
      const first = Object.keys(byDate).sort()[0];
      const cells = dates.map((d) => (d > todayISO() ? 'off' : dailyCellState(ex, d, byDate, first)));
      return { name: exerciseLabel(ex), cells, done: cells.filter((c) => c === 'done').length };
    });
    if (goal) {
      const shares = workoutShares();
      const first = Object.keys(shares).sort()[0];
      const cells = dates.map((d) => workoutCellState(d, shares, first));
      rows.unshift({ name: 'Workout', cells, done: cells.filter((c) => c === 'done').length });
    }
    if (!rows.length) return weekNone('No Routine items yet.');
    const tips = dates.map((d, i) => ({ title: dayTitle(d), rows: rows.map((r) => ['', `${r.name}: ${DAILY_STATE_LABELS[r.cells[i]]}`]) }));
    return `${Charts.heatmap(rows, dates, tips, `Routine items, week of ${chartDay(week)}: ${rows.map((r) => `${r.name} done ${r.done} of 7`).join(', ')}`, { first: 'Mon', last: 'Sun' })}
      <div class="cc-foot"><div class="cc-key">${['done', 'part', 'miss', 'off'].map((k) => keyItem(`sw hm-${k}`, DAILY_STATE_LABELS[k])).join('')}</div></div>`;
  }

  function bodyWeekHtml(week) {
    const dates = weekDays(week);
    const rows = activeTrackers().map((t) => {
      const list = measurementsFor(t.id).filter((m) => dates.includes(m.date) && m.value != null).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
      if (!list.length) return null;
      const first = list[0].value;
      const last = list[list.length - 1].value;
      const change = last - first;
      const value = list.length > 1 ? `${fmtTrackerValue(t, first)} → ${fmtTrackerValue(t, last)}` : fmtTrackerValue(t, last);
      const sub = list.length > 1 ? `${change > 0 ? '+' : change < 0 ? '−' : ''}${fmtTrackerValue(t, Math.abs(change))} · ${list.length} readings` : '1 reading';
      return `<div class="entry-row"><div class="entry-row-main"><div class="entry-row-title">${escapeHtml(t.name)}</div><div class="entry-row-sub">${sub}</div></div><div class="rec-value">${value}</div></div>`;
    }).filter(Boolean);
    return rows.length ? `<div class="card-list week-rows">${rows.join('')}</div>` : weekNone('No readings this week.');
  }

  function waterWeekHtml(week) {
    const dates = weekDays(week);
    const byDate = waterByDate();
    const logged = dates.filter((d) => d <= todayISO() && byDate[d]);
    if (!logged.length) return weekNone('No water logged this week.');
    const goal = state.water.goalMl;
    const avg = mean(logged.map((d) => byDate[d]));
    const bars = dates.map((d) => ({ value: byDate[d] ? waterShown(byDate[d]) : 0, tone: d === todayISO() ? 'open' : '', tip: { title: dayTitle(d), rows: [['', byDate[d] ? fmtVolume(byDate[d]) : 'Nothing logged']] } }));
    const [value, ...unit] = fmtVolume(avg).split(' ');
    return `${kpiRowHtml([{ value, unit: unit.join(' '), label: 'Average a day' }, { value: `${logged.length} of 7`, label: 'Days logged' }])}
      ${Charts.columns(bars, { height: 96, goal: goal ? waterShown(goal) : null, goalText: goal ? String(Math.round(waterShown(goal))) : '', first: 'Mon', last: 'Sun', label: `Water each day, week of ${chartDay(week)}` })}
      ${goal ? `<div class="cc-foot"><div class="cc-key">${keyItem('ln goal', `Goal ${fmtVolume(goal)} a day`)}</div></div>` : ''}`;
  }

  function foodWeekHtml(week) {
    const dates = weekDays(week).filter((d) => d <= todayISO());
    const days = dates.map((d) => foodTotalsForDate(d)).filter((t) => t.calories != null);
    if (!days.length) return weekNone('No food logged this week.');
    const tiles = [{ value: fmtInt(mean(days.map((t) => t.calories))), label: 'Average cal' }];
    if (macroTracked('protein')) {
      const p = days.map((t) => t.protein).filter((v) => v != null);
      if (p.length) tiles.push({ value: String(Math.round(mean(p))), unit: 'g', label: 'Average protein' });
    }
    tiles.push({ value: `${days.length} of 7`, label: 'Days logged' });
    return kpiRowHtml(tiles);
  }

  const WEEK_CARDS = { workout: workoutWeekHtml, daily: dailyWeekHtml, measurements: bodyWeekHtml, water: waterWeekHtml, food: foodWeekHtml };
  function renderHistoryWeek() {
    const host = document.getElementById('historyWeek');
    const draw = WEEK_CARDS[historyCategory];
    const fold = document.getElementById('weekFold');
    fold.hidden = !historySelectedDate || !draw || !availableDomainCategories().some((c) => c.id === historyCategory);
    if (fold.hidden || !fold.open) { host.hidden = true; host.innerHTML = ''; return; }
    const week = weekOf(historySelectedDate);
    host.hidden = false;
    Charts.setWidth(chartWidthIn(host));
    host.innerHTML = `<div class="card chart-card week-card"><div class="cc-head"><div class="cc-titles">
      <div class="cc-name">${week === weekOf(todayISO()) ? 'This week' : `Week of ${chartDay(week)}`}</div><div class="cc-sub">${weekRange(week)}</div></div></div>
      ${draw(week)}</div>`;
    const more = host.querySelector('[data-week-muscles]');
    if (more) more.addEventListener('click', () => openMuscleSheet(week));
    Charts.wire(host);
  }

  function renderHistory() {
    renderHistoryCalendar();
    renderHistoryCategorySegmented();
    renderHistoryWeek();
    const headingEl = document.getElementById('historyListHeading');
    if (headingEl) headingEl.textContent = historyListHeadingText();
    const wrap = document.getElementById('historyList');
    const cats = availableDomainCategories();

    if (!cats.length) {
      document.getElementById('historyEmpty').hidden = false;
      wrap.innerHTML = '';
      return;
    }
    if (historyCategory === 'measurements') {
      const list = state.measurements
        .filter((m) => !historySelectedDate || m.date === historySelectedDate)
        .slice()
        .sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
      setHistoryEmpty(list.length === 0 && !labRows().some((r) => !historySelectedDate || r.date === historySelectedDate));
      wrap.innerHTML = list.map((m) => measurementRowHtml(m)).join('');
      labUI.history(wrap,historySelectedDate);
      wireMeasurementRowClicks(wrap);
      return;
    }
    if (historyCategory === 'water') {
      const list = state.waterEntries
        .filter((e) => !historySelectedDate || e.date === historySelectedDate)
        .slice()
        .sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
      setHistoryEmpty(list.length === 0);
      wrap.innerHTML = list.map((e) => waterEntryRowHtml(e)).join('');
      wireWaterEntryRowClicks(wrap);
      return;
    }
    if (historyCategory === 'food') {
      // Grouped by date with each day's totals as the header; a selected calendar day
      // shows only its own group.
      const relevantEntries = state.food.entries.filter((e) => !historySelectedDate || e.date === historySelectedDate);
      setHistoryEmpty(relevantEntries.length === 0);
      const byDate = {};
      relevantEntries.forEach((e) => { (byDate[e.date] = byDate[e.date] || []).push(e); });
      const dates = Object.keys(byDate).sort().reverse();
      wrap.innerHTML = dates.map((date) => {
        const dayEntries = byDate[date].sort((a, b) => b.id.localeCompare(a.id));
        return `<div class="manage-group-label">${fmtDateShort(date)} · ${macroSummaryText(foodTotalsForDate(date))}</div>` +
          dayEntries.map(foodEntryRowHtml).join('');
      }).join('');
      wireFoodEntryRowClicks(wrap);
      return;
    }

    renderHistoryFilter();
    const filter = document.getElementById('historyFilter').value || '__all__';
    const list = state.entries
      .filter((e) => isDailyEntry(e) === (historyCategory === 'daily'))
      .filter((e) => filter === '__all__' || e.exerciseId === filter)
      .filter((e) => !historySelectedDate || e.date === historySelectedDate)
      .slice()
      .sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    setHistoryEmpty(list.length === 0);
    renderSessionHistory(wrap,list);
  }

  function refreshLiftTip(ex) {
    if (!focusedSets(ex) || document.getElementById('logExercise').value !== ex.id) return;
    const fields = document.getElementById('logDynamicFields');
    showLogFields(fields, ex);
  }

  function openEntryModal(entryId) {
    const entry = state.entries.find((e) => e.id === entryId);
    if (!entry) return;
    // An older cached page can open during an update, before it has the new script.
    if (entry.training && !Progression) { warn('Reload Fit Log to edit this session.'); return; }
    const ex = exerciseById(entry.exerciseId);
    openModal(`
      <div class="modal-title-row"><h2>Edit entry</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text modal-subtitle">${escapeHtml(ex ? exerciseLabel(ex) : 'Deleted exercise')}</p>
      <div class="form-card">
        <label class="field"><span class="field-label">Date</span><input type="date" id="editEntryDate" value="${entry.date}" /></label>
        <div id="editEntryFields"></div>
        <label class="field"><span class="field-label">Note</span><input type="text" id="editEntryNote" value="${entry.note ? escapeHtml(entry.note) : ''}" maxlength="200" /></label>
        ${canBeLight(ex) && ex.kind !== 'weight' && !entry.training ? `<div class="setting-row"><span>Light session <span class="muted-text">(not a working day: left out of the trend and tips)</span></span>${switchHtml('id="editEntryLightSwitch"', 'Light session', entry.light)}</div>` : ''}
        <div class="btn-row">
          <button class="btn btn-primary btn-block" id="saveEntryBtn">Save changes</button>
        </div>
        <button class="btn btn-danger btn-block" id="deleteEntryBtn">Delete entry</button>
      </div>
    `);
    if (ex) renderDynamicFields(document.getElementById('editEntryFields'), ex, entry);
    const lightSwitch = document.getElementById('editEntryLightSwitch');
    if (lightSwitch) lightSwitch.addEventListener('click', () => lightSwitch.setAttribute('aria-checked', String(!isOn(lightSwitch))));
    document.getElementById('saveEntryBtn').addEventListener('click', () => {
      if (!ex) { closeModal(); return; }
      const fields = readDynamicFields(document.getElementById('editEntryFields'), ex);
      if (fields && fields.error) { warn(fields.error); return; }
      if (!fields) { warn('Enter at least one value.'); return; }
      const newDate = readDate('editEntryDate', entry.date);
      if (!newDate) return;
      const partial = pendingSession(ex.id);
      if (partial?.entryId === entryId && (newDate !== entry.date || sessionKey(entry) !== (fields.training || (lightSwitch && isOn(lightSwitch) ? 'practice':'regular')))) {
        warn('Finish the pending workout before changing its date or session type.'); return;
      }
      const original = {...entry};
      entry.date = newDate;
      entry.note = document.getElementById('editEntryNote').value.trim() || null;
      if (manualKey(fields.training)) {
        if (fields.training === 'practice') fields.light = true;
        else delete entry.light;
        delete fields.training;
      }
      if (!entry.training && fields.training === 'free') delete fields.training;
      Object.assign(entry, fields);
      if (fields.training ? fields.training === 'light' : fields.light || (lightSwitch && isOn(lightSwitch))) entry.light = true;
      else delete entry.light;
      if (!save()) {
        for (const k of Object.keys(entry)) if (!(k in original)) delete entry[k];
        Object.assign(entry, original); return;
      }
      closeModal();
      toast('Entry updated');
      if (logCategory === 'daily') renderLogDailyPanel();
      refreshLiftTip(ex);
      renderRecentEntries(); renderDashboard(); renderHistory();
    });
    document.getElementById('deleteEntryBtn').addEventListener('click', () => {
      const partial = ex && pendingSession(ex.id)?.entryId === entryId;
      confirmDialog('Delete this entry?', partial ? 'This also deletes the remaining draft for this session.' : "This can't be undone.", 'Delete', () => {
        const entries = state.entries, plans = state.pendingLifts;
        state.entries = entries.filter(e => e.id !== entryId);
        if (partial) state.pendingLifts = plans.filter(p => p.entryId !== entryId);
        if (!save()) { state.entries = entries; state.pendingLifts = plans; return; }
        if (partial) {
          dropDraft(ex.id);
          const host = byId('logDynamicFields');
          if (host.dataset.exercise === ex.id) resetSession(ex,host);
        }
        toast('Entry deleted');
        refreshLiftTip(ex);
        if (logCategory === 'daily') renderLogDailyPanel();
        renderRecentEntries(); renderDashboard(); renderHistory();
      }, true);
    });
  }

  // The detail modal's "Log entry" button: opens Log with this exercise selected,
  // dispatching a real 'change' event so the dropdown's own handler runs.
  function logExerciseFromDetail(exId) {
    closeModal();
    openLogFor(exId);
  }
  function openLogFor(exId) {
    logCategory = 'workout';
    logWorkoutBorrowed = isDailyEx(exerciseById(exId));
    switchTab('log');
    const select = document.getElementById('logExercise');
    select.value = exId;
    logEx.pickerOpen = false;
    select.dispatchEvent(new Event('change'));
  }
  function logTrackerFromDetail(trackerId) {
    closeModal();
    openBodyLog(trackerId);
  }

  /* Item pages
     One layout for every exercise, daily item and tracker, whichever row opened it: the
     number and its goal, Log and Edit goal, one chart on the shared range, records, the
     latest entries, then optional insights. The modal holds one sheet, so a page opened
     from a Details sheet keeps its way back in `itemBack`. */
  let itemBack = null;
  // Folding rows the reader opened, kept while the app is open.
  const openFolds = new Set();
  const itemMetric = {};
  const ITEM_ENTRY_LIMIT = 3;

  function openItemSheet(iconHtml, titleHtml, editLabel, paint) {
    openModal(`
      ${itemBack ? `<button type="button" class="modal-back-link" id="itemBackBtn">${BACK_CHEVRON_ICON_SVG}${itemBack.label}</button>` : ''}
      <div class="modal-title-row">
        <h2 class="title-with-icon">${iconHtml}${titleHtml}</h2>
        <div class="modal-title-actions">
          <button class="icon-btn" id="itemEditBtn" aria-label="${editLabel}">${EDIT_ICON_SVG}</button>
          <button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button>
        </div>
      </div>
      <div class="item-page" id="itemBody"></div>`, { tall: true });
    const sheet = modalSheet();
    const body = sheet.querySelector('#itemBody');
    const repaint = () => { keepSheetHeight(); Charts.setWidth(chartWidthIn(body)); paint(body, repaint); };
    sheetRepaint = repaint;
    const back = sheet.querySelector('#itemBackBtn');
    if (back) back.addEventListener('click', () => { const b = itemBack; itemBack = null; b.run(); });
    repaint();
  }

  function recordsHtml(recs) {
    if (!recs.length) return '';
    return `<div class="section-head"><h2>Records</h2></div>
      <div class="card card-list">${recs.map((r) => `<div class="entry-row rec-row"><div class="entry-row-main"><div class="entry-row-title">${r.label}</div><div class="entry-row-sub">${r.sub}</div></div><div class="rec-value">${r.value}</div></div>`).join('')}</div>`;
  }

  // A row that says its answer in one line and opens to the detail underneath.
  function foldHtml(key, title, summary, inner) {
    return `<details class="card item-fold" data-fold="${key}"${openFolds.has(key) ? ' open' : ''}>
      <summary><span class="fold-title">${title}</span>${summary ? `<span class="fold-value">${summary}</span>` : ''}${CHEVRON_RIGHT_SVG}</summary>
      ${inner}
    </details>`;
  }

  // The newest few entries, folded away. The whole list lives in History, filtered to this item.
  function itemEntriesHtml(rows, latest) {
    if (!rows.length) return '';
    return foldHtml('entries', 'Latest entries', latest ? `Last ${chartDay(latest)}` : '', `
      <div class="entry-list" id="itemEntryList">${rows.slice(0, ITEM_ENTRY_LIMIT).join('')}</div>
      <button type="button" class="link-btn" id="itemHistoryBtn">See all${rows.length > ITEM_ENTRY_LIMIT ? ` ${rows.length}` : ''} in History</button>`);
  }

  // Inside an item's own page the name is already the title, so a row leads with what was logged.
  function itemEntryRowHtml(entry) {
    const ex = exerciseById(entry.exerciseId);
    return `
      <div class="entry-row" data-entry-id="${entry.id}">
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(entrySummaryText(ex, entry))}${sessionTag(entry)}</div>
          ${entry.note ? `<div class="entry-row-sub">${escapeHtml(entry.note)}</div>` : ''}
        </div>
        <div class="entry-row-date">${fmtDateShort(entry.date)}</div>
      </div>`;
  }
  function itemMeasurementRowHtml(m) {
    const tracker = trackerById(m.trackerId);
    const quality = tracker.kind === 'sleep' && m.quality != null ? ` · Quality ${fmtQuality(m.quality)}` : '';
    return `
      <div class="entry-row" data-measurement-id="${m.id}">
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(fmtTrackerValue(tracker, m.value))}${quality}</div>
          ${m.note ? `<div class="entry-row-sub">${escapeHtml(m.note)}</div>` : ''}
        </div>
        <div class="entry-row-date">${fmtDateShort(m.date)}</div>
      </div>`;
  }

  // "Novice, 5.3 lb to Intermediate": the level in one line.
  function levelSummaryText(ex) {
    const info = strengthLevelInfo(ex);
    const r = info && !info.missing && info.results && info.results.find((x) => x.value != null);
    if (!r) return '';
    const next = r.tier < 5 ? r.thresholds[r.tier] : null;
    if (next == null) return S.TIER_LABELS[r.tier];
    const gap = next - r.value;
    return `${S.TIER_LABELS[r.tier]}, ${r.mode === 'reps' ? plural(Math.ceil(gap), 'rep') : fmtWeight(gap)} to ${S.TIER_LABELS[r.tier + 1]}`;
  }

  function wireItemPage(body, repaint, cards, toHistory) {
    body.querySelectorAll('.item-fold').forEach((fold) => fold.addEventListener('toggle', () => {
      if (fold.open) openFolds.add(fold.dataset.fold); else openFolds.delete(fold.dataset.fold);
    }));
    const all = body.querySelector('#itemHistoryBtn');
    if (all) all.addEventListener('click', toHistory);
    wireChartCards(body, cards);
  }

  // Opens History on every date, filtered to one exercise where the area has a filter.
  function showInHistory(category, exId) {
    if (!modalRoot().hidden) closeModal();
    historyCategory = category;
    historySelectedDate = null;
    switchTab('history');
    const select = document.getElementById('historyFilter');
    if (!exId || ![...select.options].some((o) => o.value === exId)) return;
    select.value = exId;
    renderHistory();
  }

  // Edit goal reuses the edit form with everything but its goal fields hidden, so both
  // paths save through the same code.
  function showGoalOnly() {
    const sheet = modalSheet();
    const keep = ['goalFieldWrap', 'saveExerciseBtn', 'trkGoalFieldWrap', 'trkDirectionField', 'saveTrackerBtn'];
    [...sheet.querySelector('.form-card').children].forEach((el) => { if (!keep.includes(el.id)) el.classList.add('goal-only-hidden'); });
    sheet.querySelector('h2').textContent = 'Edit goal';
  }

  // The best set leads for a lift, because that is what a fixed goal is measured on.
  function exerciseHeadlineHtml(ex) {
    const badge = (extra = '') => `<div class="ex-card-badge badge-standalone">${kindBadge(ex)}${extra}</div>`;
    if (ex.kind === 'habit') {
      const goal = ex.goal || 1;
      const perDay = {};
      entriesFor(ex.id).forEach((e) => { perDay[e.date] = (perDay[e.date] || 0) + 1; });
      let hit = 0;
      for (let i = 0; i < 30; i++) if ((perDay[addDays(todayISO(), -i)] || 0) >= goal) hit++;
      const every = habitRepeatDays(ex);
      if (awaitsStretches(ex)) return `${badge(escapeHtml(exerciseGoalSummary(ex)))}<p class="routine-empty">No stretches yet. Pick the ones you want: each has a picture and is ticked off one by one.</p>`;
      return `${badge(escapeHtml(exerciseGoalSummary(ex)))}
        ${isRoutine(ex) ? routinePanelHtml(ex) : habitPanelHtml(ex)}
        <p class="muted-text">${every === 1 ? `Target met on ${hit} of the last 30 days.` : `Done ${plural(hit, 'time')} in the last 30 days, about ${Math.floor(30 / every)} due.`}</p>`;
    }
    if (ex.kind === 'cardio') {
      const metrics = cardioMetricsOf(ex);
      return badge() + (metrics.length
        ? metrics.map((m) => progressBlockHtml(ex, m, { labeled: metrics.length > 1 })).join('')
        : '<p class="muted-text">No distance or pace goal set yet.</p>');
    }
    const best = ex.kind === 'weight' && ex.goalMode !== 'standard' ? (movementRecords(ex)[0] || {}).value : null;
    const last = sessionSeries(ex, 'top').pop();
    return `${badge()}${progressBlockHtml(ex, undefined, { current: best })}
      ${last ? `<p class="item-facts muted-text">Latest ${movementFormat(ex, 'top')(last.value)}${last.detail ? ` ${last.detail}` : ''}, ${chartDay(last.date)}</p>` : ''}
      ${state.settings.showMuscleSets ? `<p class="item-facts muted-text">Muscles: ${escapeHtml(musclesText(exerciseMuscles(ex)))}</p>` : ''}`;
  }

  function renderExerciseDetail(exId) {
    const ex = exerciseById(exId);
    if (!ex) return;
    const habit = ex.kind === 'habit';
    // The equipment goes under the name, as on the Log sheet, so a long name wraps whole.
    const eq = labelEquipment(ex);
    const title = eq ? `<span class="title-stack">${escapeHtml(ex.name)}<small>${escapeHtml(eq)}</small></span>` : escapeHtml(ex.name);
    openItemSheet(exerciseIconHtml(ex, 'lg'), title, habit ? 'Edit habit' : 'Edit exercise', (body, repaint) => {
      const routine = isRoutine(ex);
      const unpicked = awaitsStretches(ex);
      const finished = routine && entriesToday(ex).length > 0;
      const entries = entriesFor(exId).slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
      const cards = [];
      if (!habit) {
        const metrics = movementMetrics(ex);
        if (!metrics.some((m) => m[0] === itemMetric[exId])) itemMetric[exId] = metrics[0][0];
        cards.push({ ...movementCard(ex, itemMetric[exId]), name: 'Trend', range: true });
      }
      const suggestions = habit || !coached('showSuggestions') ? [] : suggestNextTarget(ex);
      const levels = habit ? ''
        : ex.kind === 'cardio' ? (shown('showPaceLevel') ? runStandardsDetailHtml(ex) : '')
        : (shown('showStrengthLevel') ? strengthStandardsDetailHtml(ex) : '');
      const medals = msUI.fold(ex.id, [ex.id, milestoneExerciseId(ex)]);
      body.innerHTML = `
        <div class="card">${exerciseHeadlineHtml(ex)}</div>
        ${routine ? routineListHtml(ex) : ''}
        ${unpicked ? `<button type="button" class="btn btn-primary btn-block" id="itemPickBtn">Pick stretches</button>` : `
        <div class="btn-row detail-actions">
          <button type="button" class="btn btn-primary" id="itemLogBtn"${finished ? ' disabled' : ''}>${finished ? 'Done today' : routine ? 'All done' : habit ? 'Done' : 'Log'}</button>
          <button type="button" class="btn btn-secondary" id="itemGoalBtn">${routine ? 'Stretches' : 'Edit goal'}</button>
        </div>`}
        ${suggestions.map((sugg, i) => `
          <div class="card suggestion-card" data-sugg-idx="${i}">
            <div class="suggestion-label">Next session${sugg.metric ? ` · ${sugg.metric === 'pace' ? 'Pace' : 'Distance'}` : ''}</div>
            <div class="suggestion-headline">${escapeHtml(sugg.headline)}</div>
            ${sugg.detail || sugg.method ? '<div class="suggestion-tap-hint">Why? &rsaquo;</div>' : ''}
          </div>`).join('')}
        ${levels.trim() ? foldHtml('level', ex.kind === 'cardio' ? 'Running level' : 'Strength level', ex.kind === 'cardio' ? '' : levelSummaryText(ex), levels) : ''}
        ${medals ? foldHtml('milestones', 'Milestones', medals.summary, medals.html) : ''}
        ${cards.length ? chartCardHtml(cards[0]) : ''}
        ${recordsHtml(habit ? [] : movementRecords(ex))}
        ${itemEntriesHtml(entries.map(itemEntryRowHtml), entries.length ? entries[0].date : '')}`;
      wireItemPage(body, repaint, cards, () => showInHistory(isDailyEx(ex) ? 'daily' : 'workout', exId));
      if (medals) medals.wire(body, ex.name);
      const seg = body.querySelector('.cc-metric');
      if (seg) seg.addEventListener('click', (ev) => { const b = ev.target.closest('[data-seg]'); if (b) { itemMetric[exId] = b.dataset.seg; repaint(); } });
      if (entries.length) wireEntryRowClicks(body.querySelector('#itemEntryList'));
      body.querySelectorAll('.suggestion-card[data-sugg-idx]').forEach((card) => {
        const sugg = suggestions[Number(card.dataset.suggIdx)];
        if (sugg && (sugg.detail || sugg.method)) wireOpenable(card, () => openSuggestionInfoModal(exId, sugg));
      });
      if (routine) wireRoutineList(body, exId);
      if (unpicked) { body.querySelector('#itemPickBtn').addEventListener('click', () => pickRoutineStretches(exId)); return; }
      body.querySelector('#itemLogBtn').addEventListener('click', () => (routine ? finishRoutine(exId) : habit ? logHabit(exId) : logExerciseFromDetail(exId)));
      body.querySelector('#itemGoalBtn').addEventListener('click', () => (routine ? pickRoutineStretches(exId) : openExerciseForm(exId, null, { goalOnly: true })));
    });
    document.getElementById('itemEditBtn').addEventListener('click', () => openExerciseForm(exId));
    if (awaitsStretches(ex)) pickRoutineStretches(exId);
  }

  function openExerciseDetail(exId, back) {
    itemBack = back || null;
    renderExerciseDetail(exId);
  }

  // The "Why?" screen for a suggestion: this suggestion's method note plus the
  // general progression logic (see suggestWeightOrReps()/suggestCardioMetric()).
  // The modal is one sheet with no stack, so Back re-renders the exercise detail.
  function openSuggestionInfoModal(exId, sugg) {
    const ex = exerciseById(exId);
    openModal(`
      <button type="button" class="modal-back-link" data-action="back-to-exercise">${BACK_CHEVRON_ICON_SVG}${ex ? exerciseLabelHtml(ex) : 'Back'}</button>
      <div class="modal-title-row"><h2>Next session</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>

      ${sugg.plan ? liftReportHtml(sugg, true) : sugg.detail || sugg.method ? `
        <div class="card suggestion-card">
          <div class="suggestion-label">This suggestion${sugg.metric ? ` · ${sugg.metric === 'pace' ? 'Pace' : 'Distance'}` : ''}</div>
          <div class="suggestion-headline">${escapeHtml(sugg.headline)}</div>
          ${sugg.detail ? `<div class="suggestion-detail">${escapeHtml(sugg.detail)}</div>` : ''}
          ${sugg.method ? `<div class="suggestion-method">${SUGGESTION_METHOD_NOTE[sugg.method]}</div>` : ''}
        </div>` : ''}

      ${sugg.plan ? '' : `<div class="section-head"><h2>How progression decisions work</h2></div>
      <div class="info-block">
        <p>Each suggestion comes from two things you've logged: how hard your last top set or run felt (RPE, if you log it: 1 is easy, 10 is all-out) and how you did at the same weight, reps or pace from one session to the next.</p>
        <h3>When to increase weight (or reps, or pace)</h3>
        <p>An RPE of 6–6.5 or lower on your last top set means you probably had 3 or more reps left, so the load is too light and a bigger jump is suggested. Around RPE 7 a smaller bump makes sense. With no RPE logged, matching or beating your reps at the same weight two sessions in a row also means you're ready for more. That is double progression: build reps at one weight, then add weight and let the reps drop back for the next round.</p>
        <h3>When to repeat</h3>
        <p>RPE 7.5–9 is a solid working effort, and the load is doing its job. The suggestion is to stay there and add a rep or two before adding weight.</p>
        <h3>When to back off (and aim for more reps instead)</h3>
        <p>RPE 9–10, at or near failure, or reps or pace dropping two sessions in a row at the same load, means fatigue is building faster than you recover. The suggestion holds or trims the load a little and nudges reps up instead.</p>
        <p class="muted-text">These are rules of thumb (RPE-based autoregulation plus simple session-to-session trends), not personal coaching. They don't know about a bad night's sleep, an old injury or how the bar felt today, so adjust for how you feel. Logging an RPE after your top set or run makes them more specific.</p>
      </div>`}
    `);
    if (sugg.plan) wirePreview(sugg);
    document.querySelector('[data-action="back-to-exercise"]').addEventListener('click', () => renderExerciseDetail(exId));
  }

  // `preset` ({ kind, section }) only sets the starting choices of a new exercise; Manage > Routine
  // passes a habit.
  const KIND_CHOICES = {
    weight: ['Weighted lift', 'Sets, reps and weight, like a bench press'],
    reps: ['Bodyweight', 'Reps or a timed hold, like push-ups or a plank'],
    cardio: ['Cardio', 'Distance and time, like a run or a ride'],
    habit: ['Habit', 'Something you check off, like creatine'],
  };

  // Adding starts with what it is, so the form after it only asks what that kind needs.
  function openKindStep(preset = {}) {
    const daily = preset.section === 'daily';
    const kinds = daily ? ['habit', 'routine', 'reps'] : ['weight', 'reps', 'cardio', 'habit'];
    const hints = daily ? { reps: 'A rep target for each day, like push-ups' }
      : { habit: `Something you check off, like creatine. It goes in Routine${domainTracked('daily') ? '' : ', which this turns on'}` };
    const choice = (k) => (k === 'routine' ? ['Stretch routine', 'Stretches with pictures to tick off one by one'] : KIND_CHOICES[k]);
    openModal(`
      <div class="modal-title-row"><h2>${daily ? 'Add to Routine' : 'What are you adding?'}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        ${daily || preset.name ? '' : `<button type="button" class="btn btn-primary btn-block" id="exKindFindBtn">Find it in the exercise list</button>
        <span class="muted-text field-hint">${WORKOUT_MOVEMENTS.length.toLocaleString('en-US')} exercises with muscles and drawings, ready to log. Or make your own:</span>`}
        <div class="option-list" id="exKindStep">
          ${kinds.map((k) => `
          <button type="button" class="option-row" data-kind="${k}">
            <span class="option-text"><span class="option-name">${choice(k)[0]}</span><br><span class="option-hint">${hints[k] || choice(k)[1]}</span></span>
            ${CHEVRON_RIGHT_SVG}
          </button>`).join('')}
        </div>
        ${daily ? '<button type="button" class="btn btn-secondary btn-block" id="exKindCatalogBtn">Suggested habits</button>' : ''}
      </div>
    `);
    document.querySelectorAll('#exKindStep .option-row').forEach((b) => b.addEventListener('click', () => openExerciseForm(null, b.dataset.kind === 'routine'
      ? { ...preset, kind: 'habit', routine: true, name: preset.name || 'Stretching', icon: 'accessibility' }
      : { ...preset, kind: b.dataset.kind })));
    byId('exKindCatalogBtn')?.addEventListener('click', () => openCatalogSheet('habits'));
    byId('exKindFindBtn')?.addEventListener('click', openLibrarySearch);
  }
  // Add exercise starts with the whole list: Log > Workout with the search box ready.
  function openLibrarySearch() {
    closeModal();
    logCategory = 'workout';
    switchTab('log');
    logEx.pickerOpen = true;
    syncLogWorkoutUI();
    byId('logExSearch').focus();
  }

  function openExerciseForm(exId, preset, opts = {}) {
    if (!exId && !(preset && preset.kind)) { openKindStep(preset || {}); return; }
    const editing = !!exId;
    const ex = editing ? exerciseById(exId) : null;
    const hasEntries = editing && entriesFor(exId).length > 0;
    const kind = ex ? ex.kind : preset.kind;
    const section = ex ? sectionOf(ex) : (preset.section || 'goal');
    const bodyRegion = ex ? (ex.bodyRegion || 'upper') : 'upper';
    const offerStretches = ex ? stretchyHabit(ex) : !!preset.routine;
    let selectedStretches = ex && isRoutine(ex) ? routineSteps(ex) : [];
    let selectedHold = (ex && ex.hold) || 30;
    const startedAsRoutine = ex ? Array.isArray(ex.stretches) : !!preset.routine;
    const routineForm = () => offerStretches && (startedAsRoutine || selectedStretches.length > 0);
    const nounOf = (k) => (k !== 'habit' ? 'exercise' : routineForm() ? 'routine' : 'habit');
    const capital = (w) => w[0].toUpperCase() + w.slice(1);

    openModal(`
      <div class="modal-title-row"><h2>${editing ? 'Edit' : 'Add'} ${nounOf(kind)}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        ${nameIconHtml({ iconId: 'exIcon', inputId: 'exName', value: ex ? ex.name : preset.name, placeholder: kind === 'habit' ? 'e.g. Creatine' : 'e.g. Overhead Press', maxlength: 60 })}
        ${ex && !ex.catalogId && (kind === 'weight' || kind === 'reps') ? '<p class="muted-text field-hint link-hint">Not in the exercise list, so no drawing. <button type="button" class="link-btn" id="exLinkBtn">Link it</button></p>' : ''}

        <div class="field-stack" id="goalFieldWrap"></div>
        ${showPlan(ex) ? `<details class="compact-fold"><summary>${uiIcon('info')} View training plan${CHEVRON_RIGHT_SVG}</summary>${liftReportHtml(liftTip(ex))}</details>` : ''}

        <div class="field" id="exSectionField">
          <span class="field-label">Where it shows</span>
          <div class="segmented" id="exSectionSegmented" role="radiogroup" aria-label="Where it shows">
            <button type="button" data-section="goal" role="radio">Home</button>
            <button type="button" data-section="daily" role="radio">Routine</button>
            <button type="button" data-section="accessory" role="radio">Log only</button>
          </div>
          <span class="muted-text field-hint" id="sectionHint"></span>
        </div>

        <div class="field" id="exMusclesField">
          <span class="field-label" id="exMusclesLabel"></span>
          <div class="value-line"><span id="exMusclesText"></span><button type="button" class="link-btn" id="exMusclesEdit" aria-expanded="false">Change</button></div>
          <span class="muted-text field-hint" id="exMusclesHint"></span>
          <div class="line-editor" id="exMusclesEditor" hidden>
            <span class="field-label" id="exGroupLabel">Filed under</span>
            <div class="f-chips wrap" id="exGroupChips" role="radiogroup" aria-label="Muscle group">
              ${EXERCISE_GROUPS.map(([g, label]) => chipHtml(g, label, null, false)).join('')}
            </div>
            <div class="line-editor" id="exMusclesPick">
              <span class="field-label">Main muscles, a full set each</span>
              <div class="f-chips wrap" id="exMusclesMain" role="group" aria-label="Main muscles"></div>
              <span class="field-label">Helping muscles, half a set each</span>
              <div class="f-chips wrap" id="exMusclesAlso" role="group" aria-label="Helping muscles"></div>
              <button type="button" class="link-btn" id="exMusclesReset" hidden>Use the usual ones</button>
            </div>
          </div>
        </div>

        <details class="card card-list form-fold" id="exMoreFold">
          <summary><span class="row-lead">More settings<span class="muted-text" id="exMoreSummary"></span></span>${CHEVRON_RIGHT_SVG}</summary>
          <div class="setting-row" id="plateCalcRow">
            <span>Plate calculator<span class="muted-text">A plates button beside the weight when you log a set</span></span>
            ${switchHtml('id="exPlates"', 'Plate calculator', false)}
          </div>
          <div class="field" id="bodyRegionField">
            <span class="field-label">Move pattern</span>
            <div class="segmented" id="exBodyRegionSegmented" role="radiogroup" aria-label="Move pattern">
              <button type="button" data-region="upper" role="radio">Upper body</button>
              <button type="button" data-region="lower" role="radio">Lower body</button>
            </div>
            <span class="muted-text field-hint">Sets the size of the suggested weight jump.</span>
          </div>
          <div class="field" id="liftTypeField">
            <label class="field-label" for="exStandard">Strength standard</label>
            <select id="exStandard"></select>
            <span class="muted-text field-hint">Used by the optional Strength level insight in Settings.</span>
          </div>
        </details>

        <div class="field" id="exKindField">
          <span class="field-label">Type</span>
          <div class="value-line"><span id="exKindText"></span>${hasEntries ? '' : '<button type="button" class="link-btn" id="exKindEdit" aria-expanded="false">Change</button>'}</div>
          <span class="muted-text field-hint" id="exKindHint"${hasEntries ? '' : ' hidden'}></span>
          <div class="line-editor" id="exKindEditor" hidden>
            <div class="option-list" id="exKindList" role="radiogroup" aria-label="Type">
              ${Object.entries(KIND_CHOICES).map(([k, [name, hint]]) => `
              <button type="button" class="option-row" data-kind="${k}" role="radio">
                <span class="option-text"><span class="option-name">${name}</span><br><span class="option-hint">${hint}</span></span>
                <span class="option-radio"></span>
              </button>`).join('')}
            </div>
          </div>
        </div>

        <button type="button" class="btn btn-primary btn-block" id="saveExerciseBtn">${editing ? 'Save changes' : `Add ${nounOf(kind)}`}</button>
        ${editing ? `<button type="button" class="btn btn-secondary btn-block" id="archiveToggleBtn"></button>` : ''}
        ${editing ? `<button type="button" class="btn-text-danger" id="deleteExerciseBtn"></button>` : ''}
      </div>
    `);

    let selectedKind = kind;
    let selectedUnit = ex && ex.unit === 'time' ? 'time' : 'reps';
    let selectedSection = section;
    let selectedRegion = bodyRegion;
    let selectedLiftType = (ex && ex.liftType) || '';
    // Muscle group: the saved one, or inferred from the name for older exercises. A
    // new exercise follows its name/type until a chip is tapped.
    let selectedGroup = ex ? exerciseGroup(ex) : 'other';
    let groupTouched = !!ex;
    // With no saved flag an exercise is a favorite because of its section (isFavoriteExercise),
    // so saving keeps what it was when the form opened even if the section changes.
    const wasFavorite = ex ? isFavoriteExercise(ex) : false;
    const paintGroup = () => document.querySelectorAll('#exGroupChips .f-chip').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.chip === selectedGroup)));
    const followGroup = () => {
      if (groupTouched) return;
      selectedGroup = inferExerciseGroup({ name: document.getElementById('exName').value, kind: selectedKind });
      paintGroup();
    };
    // Muscles follow the name and the group until the user picks their own.
    const savedMuscles = ex ? exerciseMuscles(ex) : null;
    let ownMuscles = savedMuscles && savedMuscles.source === 'own' ? { primary: savedMuscles.primary, secondary: savedMuscles.secondary } : null;
    const formMuscles = () => ownMuscles || exerciseMuscles({ name: document.getElementById('exName').value, kind: selectedKind, group: selectedGroup, catalogId: ex && ex.catalogId });
    const MUSCLE_SOURCES = { catalog: 'From the catalog.', group: 'A guess from the muscle group.' };
    // One line for the muscle group and the muscles; Change opens both. With sets per
    // muscle switched off, or for cardio, it is just the group.
    function paintMuscles() {
      const withMuscles = state.settings.showMuscleSets && countsForMuscles({ kind: selectedKind });
      const groupLabel = EXERCISE_GROUP_LABELS[selectedGroup] || 'Other';
      const m = formMuscles();
      document.getElementById('exMusclesField').hidden = selectedKind === 'habit';
      document.getElementById('exMusclesLabel').textContent = withMuscles ? 'Muscles' : 'Muscle group';
      document.getElementById('exGroupLabel').hidden = !withMuscles;
      document.getElementById('exMusclesPick').hidden = !withMuscles;
      document.getElementById('exMusclesText').textContent = withMuscles ? musclesText(m) : groupLabel;
      document.getElementById('exMusclesHint').textContent = withMuscles
        ? `${ownMuscles ? 'Your own pick.' : MUSCLE_SOURCES[m.source]} Filed under ${groupLabel}. A full set counts for the main muscles, half for the helpers.`
        : 'Groups it in your exercise lists.';
      const chips = (on) => MUSCLES.map(([id, label]) => `<button type="button" class="f-chip" role="checkbox" aria-checked="${on.includes(id)}" data-chip="${id}">${label}</button>`).join('');
      document.getElementById('exMusclesMain').innerHTML = chips(m.primary);
      document.getElementById('exMusclesAlso').innerHTML = chips(m.secondary);
      document.getElementById('exMusclesReset').hidden = !ownMuscles;
    }
    // A muscle is main or helping, never both, so ticking it in one list clears it from the other.
    const pickMuscle = (list, other) => (ev) => {
      const chip = ev.target.closest('[data-chip]');
      if (!chip) return;
      const m = formMuscles();
      const id = chip.dataset.chip;
      ownMuscles = { primary: m.primary.slice(), secondary: m.secondary.slice() };
      ownMuscles[other] = ownMuscles[other].filter((x) => x !== id);
      ownMuscles[list] = ownMuscles[list].includes(id) ? ownMuscles[list].filter((x) => x !== id) : ownMuscles[list].concat(id);
      paintMuscles();
    };
    document.getElementById('exMusclesMain').addEventListener('click', pickMuscle('primary', 'secondary'));
    document.getElementById('exMusclesAlso').addEventListener('click', pickMuscle('secondary', 'primary'));
    document.getElementById('exMusclesReset').addEventListener('click', () => { ownMuscles = null; paintMuscles(); });
    // A value line's Change opens its editor underneath and turns into Done.
    const wireLineEditor = (btnId, editorId) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener('click', () => {
        const editor = document.getElementById(editorId);
        editor.hidden = !editor.hidden;
        btn.setAttribute('aria-expanded', String(!editor.hidden));
        btn.textContent = editor.hidden ? 'Change' : 'Done';
      });
    };
    wireLineEditor('exMusclesEdit', 'exMusclesEditor');
    wireLineEditor('exKindEdit', 'exKindEditor');
    document.querySelectorAll('#exGroupChips .f-chip').forEach((b) => b.addEventListener('click', () => { groupTouched = true; selectedGroup = b.dataset.chip; paintGroup(); paintMuscles(); }));
    document.getElementById('exName').addEventListener('input', () => { followGroup(); paintMuscles(); });
    // Plate calculator: the saved choice, else a guess from the name that follows typing
    // until the switch is touched.
    let selectedPlates = ex ? usesPlates(ex) : false;
    let platesTouched = !!ex;
    const platesSwitch = document.getElementById('exPlates');
    const paintPlates = () => platesSwitch.setAttribute('aria-checked', String(selectedPlates));
    paintPlates();
    platesSwitch.addEventListener('click', () => { platesTouched = true; selectedPlates = !selectedPlates; paintPlates(); });
    document.getElementById('exName').addEventListener('input', () => {
      if (platesTouched) return;
      selectedPlates = looksLikeBarbell({ name: document.getElementById('exName').value, kind: 'weight' });
      paintPlates();
    });
    // Goal style for a weight exercise with a lift type: 'fixed' (typed number) or
    // 'standard' (bodyweight tier; see computeStandardGoal). Defaults to the saved
    // value, else 'fixed', so an existing goal is never overwritten silently.
    let selectedGoalMode = (ex && ex.goalMode) || 'fixed';
    let selectedGoalTier = (ex && ex.goalTier) || 'intermediate';
    let selectedTimes = (ex && ex.kind === 'habit' && ex.goal) || 1;
    let selectedRepeat = (ex && ex.repeat) || 'daily';
    const iconField = wireIconField('exIcon', () => EXERCISE_DEFAULT_ICON[selectedKind] || 'dumbbell', ex ? ex.icon : preset.icon,
      (chosen) => (ex ? exerciseArtSvg({ ...ex, kind: selectedKind, icon: chosen }) : ''));

    const SECTION_HINTS = {
      goal: 'In Charts under goals. Home highlights the closest unfinished goal.',
      daily: 'In your Routine with a target for each day, like push-ups. Routine shows on Home too.',
      accessory: 'Not on Home. You can still log it and see it in History.',
    };

    // A daily target adds up every set logged that day (todayProgressOf); a goal counts the best single set.
    function repsGoalLabel(timed) {
      if (selectedSection === 'daily') return timed ? 'Time per day (seconds, all sets)' : 'Reps per day (all sets)';
      return timed ? 'Goal time (seconds, single set)' : 'Goal reps (single set)';
    }
    function setSectionUI(s) {
      selectedSection = s;
      const repsLabel = document.getElementById('repsGoalLabel');
      if (repsLabel) repsLabel.textContent = repsGoalLabel(selectedUnit === 'time');
      document.querySelectorAll('#exSectionSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.section === s)));
      document.getElementById('sectionHint').textContent = SECTION_HINTS[s];
    }
    function setRegionUI(r) {
      selectedRegion = r;
      document.querySelectorAll('#exBodyRegionSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.region === r)));
    }
    // The Strength Level table for this form: the one picked in the select, else the
    // library's match for a movement added from it. Weight exercises use 1RM tables and
    // rep exercises (not timed holds) use rep tables.
    const standardMetric = () => (selectedKind === 'weight' ? '1rm' : selectedKind === 'reps' && selectedUnit !== 'time' ? 'reps' : null);
    function formAutoKey() {
      const k = ex ? autoStandardKey(ex) : null;
      return k && S.STRENGTH[k].metric === standardMetric() ? k : null;
    }
    function formStandardKey() {
      const std = selectedLiftType && S.STRENGTH[selectedLiftType];
      if (std && std.metric === standardMetric()) return selectedLiftType;
      return formAutoKey();
    }
    let standardBuiltFor = null;
    function renderStandardField() {
      const metric = standardMetric();
      document.getElementById('liftTypeField').hidden = !metric;
      if (!metric) return;
      const sel = document.getElementById('exStandard');
      if (selectedLiftType && (!S.STRENGTH[selectedLiftType] || S.STRENGTH[selectedLiftType].metric !== metric)) selectedLiftType = '';
      if (standardBuiltFor !== metric) {
        standardBuiltFor = metric;
        const auto = formAutoKey();
        const groups = {};
        S.STRENGTH_KEYS.filter((k) => S.STRENGTH[k].metric === metric).forEach((k) => { (groups[S.STRENGTH[k].group] = groups[S.STRENGTH[k].group] || []).push(k); });
        sel.innerHTML = `<option value="">${auto ? `Automatic: ${escapeHtml(S.STRENGTH[auto].label)}` : 'None'}</option>`
          + Object.keys(groups).map((g) => `<optgroup label="${g[0].toUpperCase()}${g.slice(1)}">${groups[g].map((k) => `<option value="${k}">${escapeHtml(S.STRENGTH[k].label)}</option>`).join('')}</optgroup>`).join('');
      }
      sel.value = selectedLiftType;
    }
    document.getElementById('exStandard').addEventListener('change', (e) => {
      selectedLiftType = e.target.value;
      if (!formStandardKey()) selectedGoalMode = 'fixed';
      renderGoalField();
    });
    document.querySelectorAll('#exSectionSegmented button').forEach((b) => b.addEventListener('click', () => setSectionUI(b.dataset.section)));
    document.querySelectorAll('#exBodyRegionSegmented button').forEach((b) => b.addEventListener('click', () => setRegionUI(b.dataset.region)));
    setSectionUI(selectedSection);
    setRegionUI(selectedRegion);

    // The weight goal field: a plain number, or, with a lift type, a "Fixed number" /
    // "Bodyweight standard" toggle with the same Beginner..Elite preview as the wizard.
    function weightGoalFieldHtml() {
      const fixedVal = ex && ex.goal ? round(Units.lbToDisplay(ex.goal), 1) : '';
      const stdKey = formStandardKey();
      if (!stdKey) {
        return `<label class="field"><span class="field-label">Goal weight (${Units.weightUnitLabel()})</span><input type="number" step="any" id="goalInput" value="${fixedVal}"${canonAttr(ex && ex.goal)} placeholder="e.g. 225" /></label>`;
      }
      const bw = currentBodyWeightLb();
      const sex = state.profile.sex;
      const rows = standardGoalPreviewRows(stdKey, bw, sex);
      const canUseStandards = !!rows;
      // A standard goal saved earlier stays selected while body weight or sex is missing;
      // it fills in again by itself (recomputeStandardGoals) once both exist.
      const waitingStandard = !canUseStandards && selectedGoalMode === 'standard';
      return `
        <div class="field">
          <span class="field-label">Goal style</span>
          <div class="segmented" id="exGoalModeSegmented" role="radiogroup" aria-label="Goal style">
            <button type="button" data-goal-mode="fixed" role="radio" aria-checked="${selectedGoalMode === 'fixed'}">Fixed number</button>
            <button type="button" data-goal-mode="standard" role="radio" aria-checked="${selectedGoalMode === 'standard'}" ${canUseStandards || waitingStandard ? '' : 'disabled'}>Bodyweight standard</button>
          </div>
          ${!canUseStandards ? `<span class="muted-text field-hint">Log your body weight and set your sex in Settings > Profile &amp; units to use bodyweight-standard goals.</span>` : ''}
        </div>
        ${selectedGoalMode === 'standard' && canUseStandards ? `
          <div class="field">
            <span class="field-label">Tier</span>
            <div class="segmented seg-2x2" id="exGoalTierSegmented" role="radiogroup" aria-label="Goal tier">
              ${GOAL_TIERS.map((t) => `<button type="button" data-tier-choice="${t}" role="radio" aria-checked="${selectedGoalTier === t}">${t[0].toUpperCase()}${t.slice(1)}</button>`).join('')}
            </div>
          </div>
          <div class="standards-preview">
            ${rows.map((r) => `<div class="standards-preview-row${r.tierKey === selectedGoalTier ? ' is-selected' : ''}"><span>${r.label}</span><span>${fmtWeight(r.goalLb)}</span></div>`).join('')}
          </div>
          <p class="muted-text field-hint">This goal updates automatically whenever your logged body weight changes.</p>
        ` : waitingStandard ? `
          <p class="muted-text field-hint">Your ${escapeHtml(selectedGoalTier || 'standard')} goal is kept and shows again once body weight and sex are set. Pick Fixed number to type a goal instead.</p>
        ` : `
          <label class="field"><span class="field-label">Goal weight (${Units.weightUnitLabel()})</span>
            <input type="number" step="any" id="goalInput" value="${fixedVal}"${canonAttr(ex && ex.goal)} placeholder="e.g. 225" /></label>
        `}`;
    }

    function wireWeightGoalField() {
      const modeSeg = document.getElementById('exGoalModeSegmented');
      if (modeSeg) modeSeg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        if (b.disabled) return;
        selectedGoalMode = b.dataset.goalMode;
        renderGoalField();
      }));
      const tierSeg = document.getElementById('exGoalTierSegmented');
      if (tierSeg) tierSeg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        selectedGoalTier = b.dataset.tierChoice;
        renderGoalField();
      }));
    }

    // More settings holds what is set once and rarely changed. It only shows when this
    // kind has something in it.
    function paintMore() {
      const parts = [['plateCalcRow', 'Plate calculator'], ['bodyRegionField', 'Move pattern'], ['liftTypeField', 'Strength standard']]
        .filter(([id]) => !document.getElementById(id).hidden)
        .map(([, label], i) => (i ? label.toLowerCase() : label));
      document.getElementById('exMoreFold').hidden = !parts.length;
      document.getElementById('exMoreSummary').textContent = parts.join(', ');
    }
    // The type is chosen when adding. Once something is logged it can't change, so it is
    // shown as a fact instead of a choice.
    function paintKind() {
      const name = KIND_CHOICES[selectedKind][0];
      const unit = selectedUnit === 'time' ? 'timed in seconds' : 'counted in reps';
      document.getElementById('exKindText').textContent = hasEntries && selectedKind === 'reps' ? `${name}, ${unit}` : name;
      document.getElementById('exKindHint').textContent = `The type${selectedKind === 'reps' ? ' and unit are' : ' is'} fixed once something is logged.`;
      document.querySelectorAll('#exKindList .option-row').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.kind === selectedKind)));
    }

    function renderGoalField() {
      const wrap = document.getElementById('goalFieldWrap');
      document.getElementById('bodyRegionField').hidden = selectedKind !== 'weight';
      document.getElementById('plateCalcRow').hidden = selectedKind !== 'weight';
      renderStandardField();
      paintMore();
      paintKind();
      if (selectedKind === 'weight') {
        wrap.innerHTML = weightGoalFieldHtml();
        wireWeightGoalField();
      } else if (selectedKind === 'habit') {
        // A routine is checked off by its last stretch, once a day, so it has no Times per day.
        const routine = routineForm();
        const n = selectedStretches.length;
        wrap.innerHTML = `
          ${offerStretches ? `<div class="field"><span class="field-label">Stretches</span>
            <div class="value-line"><span>${n ? escapeHtml(stretchCount(n)) : routine ? 'None yet' : 'None'}</span><button type="button" class="link-btn" id="exStretchEdit">${n ? 'Change' : routine ? 'Pick' : 'Add'}</button></div>
            <span class="muted-text field-hint">${n ? 'Ticked off one by one. The last one checks the habit off for the day.' : routine ? 'Pick the stretches you want, each with a picture.' : 'Add stretches to tick them off one by one, each with a picture.'}</span></div>` : ''}
          ${routine ? `<div class="field"><span class="field-label">Hold each</span>
            <div class="segmented" id="exHoldSegmented" role="radiogroup" aria-label="Hold each">${HOLD_CHOICES.map((n) => `<button type="button" data-hold="${n}" role="radio">${n} s</button>`).join('')}</div>
            <span class="muted-text field-hint">ACSM: 10 to 30 s suits most adults; 30 to 60 s may help more in later life.</span></div>`
          : `<div class="field"><span class="field-label">Times per day</span>
            <div class="segmented" id="exTimesSegmented" role="radiogroup">${[1, 2, 3].map((n) => `<button type="button" data-times="${n}" role="radio">${n}</button>`).join('')}</div></div>`}
          <div class="field"><span class="field-label">Repeats</span>
            <div class="segmented" id="exRepeatSegmented" role="radiogroup">${HABIT_REPEATS.map(([k, label]) => `<button type="button" data-repeat="${k}" role="radio">${label}</button>`).join('')}</div></div>`;
        const paint = () => {
          wrap.querySelectorAll('[data-times]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.times) === selectedTimes)));
          wrap.querySelectorAll('[data-hold]').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.hold) === selectedHold)));
          wrap.querySelectorAll('[data-repeat]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.repeat === selectedRepeat)));
        };
        wrap.querySelectorAll('[data-times]').forEach((b) => b.addEventListener('click', () => { selectedTimes = Number(b.dataset.times); paint(); }));
        wrap.querySelectorAll('[data-hold]').forEach((b) => b.addEventListener('click', () => { selectedHold = Number(b.dataset.hold); paint(); }));
        wrap.querySelectorAll('[data-repeat]').forEach((b) => b.addEventListener('click', () => { selectedRepeat = b.dataset.repeat; paint(); }));
        byId('exStretchEdit')?.addEventListener('click', () => openStretchPicker(selectedStretches, (ids) => {
          selectedStretches = ids;
          if (!opts.goalOnly) modalSheet().querySelector('h2').textContent = `${editing ? 'Edit' : 'Add'} ${nounOf(selectedKind)}`;
          document.getElementById('saveExerciseBtn').textContent = editing ? 'Save changes' : `Add ${nounOf(selectedKind)}`;
          renderGoalField();
        }));
        paint();
      } else if (selectedKind === 'reps') {
        const v = ex && ex.goal ? ex.goal : '';
        const timed = selectedUnit === 'time';
        wrap.innerHTML = `
          ${hasEntries ? '' : `<div class="field"><span class="field-label">Measured in</span>
            <div class="segmented" id="exUnitSeg" role="radiogroup" aria-label="Measured in">
              <button type="button" role="radio" data-unit="reps" aria-checked="${!timed}">Reps</button>
              <button type="button" role="radio" data-unit="time" aria-checked="${timed}">Seconds held</button>
            </div></div>`}
          <label class="field"><span class="field-label" id="repsGoalLabel">${repsGoalLabel(timed)}</span><input type="number" step="1" min="1" id="goalInput" value="${v}" placeholder="${timed ? 'e.g. 60' : 'e.g. 20'}" /></label>`;
        wrap.querySelectorAll('#exUnitSeg button').forEach((b) => b.addEventListener('click', () => { selectedUnit = b.dataset.unit; renderGoalField(); }));
      } else {
        // Cardio has optional distance and pace goals, either or both: one run yields both.
        const distVal = ex && ex.distanceGoal ? round(Units.miToDisplay(ex.distanceGoal), 2) : '';
        // Round the total first: rounding only the seconds could produce 60 (5:59.7 -> 5:60).
        const secPerUnit = ex && ex.paceGoal ? Math.round(Units.secPerMiToDisplaySecPerUnit(ex.paceGoal)) : null;
        const mins = secPerUnit != null ? Math.floor(secPerUnit / 60) : '';
        const secs = secPerUnit != null ? secPerUnit % 60 : '';
        wrap.innerHTML = `
          <label class="field"><span class="field-label">Distance goal (${Units.distanceUnitLabel()}) <span class="muted-text">(optional)</span></span>
            <input type="number" step="any" id="goalDistanceInput" value="${distVal}"${canonAttr(ex && ex.distanceGoal)} placeholder="e.g. 5" /></label>
          ${paceGoalOffered(ex || { kind: 'cardio', name: document.getElementById('exName').value }) ? `<div class="field"><span class="field-label">Pace goal (min:sec per ${Units.distanceUnitLabel()}) <span class="muted-text">(optional)</span></span>
            <div class="inline-time-fields"><input type="number" step="1" min="0" id="goalPaceMin" value="${mins}"${canonAttr(ex && ex.paceGoal)} placeholder="min" /><input type="number" step="1" min="0" max="59" id="goalPaceSec" value="${secs}" placeholder="sec" /></div></div>
          <p class="field-hint muted-text">Leave either blank to skip that goal. One logged session counts toward both.</p>` : ''}`;
      }
    }

    // A habit is always on Routine and has no muscles, so it skips both.
    function setKindUI(k) {
      selectedKind = k;
      const noun = nounOf(k);
      document.getElementById('exSectionField').hidden = k === 'habit';
      // A habit has nothing to convert to, so its form does not offer the type.
      document.getElementById('exKindField').hidden = k === 'habit';
      if (!opts.goalOnly) modalSheet().querySelector('h2').textContent = `${editing ? 'Edit' : 'Add'} ${noun}`;
      if (editing) {
        document.getElementById('archiveToggleBtn').textContent = `${ex.archived ? 'Unarchive' : 'Archive'} ${noun}`;
        document.getElementById('deleteExerciseBtn').textContent = `Delete ${noun} permanently`;
      } else {
        document.getElementById('saveExerciseBtn').textContent = `Add ${noun}`;
      }
      setSectionUI(k === 'habit' ? 'daily' : selectedSection);
      iconField.refresh();
      renderGoalField();
      followGroup();
      paintMuscles();
    }

    document.querySelectorAll('#exKindList .option-row').forEach((b) => b.addEventListener('click', () => setKindUI(b.dataset.kind)));
    paintGroup();
    setKindUI(selectedKind);
    if (opts.goalOnly) showGoalOnly();
    if (!editing && preset.routine) byId('exStretchEdit')?.click();
    // A daily target added from Routine asks only what it needs: name, the daily number and how it
    // is measured. Muscles follow the name; the rest is in Edit later.
    if (!editing && preset.section === 'daily' && preset.kind === 'reps') {
      modalSheet().querySelector('.form-card').classList.add('slim-form');
      modalSheet().querySelector('h2').textContent = 'Add daily target';
      document.getElementById('saveExerciseBtn').textContent = 'Add daily target';
    }

    byId('exLinkBtn')?.addEventListener('click', () => openLinkPicker(exId));
    document.getElementById('saveExerciseBtn').addEventListener('click', () => {
      if (exId) trialIds.delete(exId);
      const name = document.getElementById('exName').value.trim();
      if (!name) { warn('Give it a name.'); return; }
      let goal = null;
      let distanceGoal = null;
      let paceGoal = null;
      let standardPending = false;
      const usingStandardGoal = selectedKind === 'weight' && !!formStandardKey() && selectedGoalMode === 'standard';
      if (usingStandardGoal) {
        goal = computeStandardGoal(formStandardKey(), selectedGoalTier, currentBodyWeightLb(), state.profile.sex);
        // No body weight or sex yet: save anyway. The goal stays empty and fills in by itself
        // (recomputeStandardGoals) once both exist. Refusing to save left the user stuck.
        standardPending = goal == null;
      } else if (selectedKind === 'habit') {
        goal = routineForm() ? 1 : selectedTimes;
      } else if (selectedKind === 'weight' || selectedKind === 'reps') {
        const raw = parseFloat(document.getElementById('goalInput').value);
        if (!Number.isNaN(raw) && raw > 0) {
          goal = selectedKind === 'weight' ? fieldCanon(document.getElementById('goalInput'), Units.displayToLb) : raw;
        }
      } else {
        // Cardio: read both optional goals independently; either, neither or both may be set.
        const rawDist = parseFloat(document.getElementById('goalDistanceInput').value);
        if (!Number.isNaN(rawDist) && rawDist > 0) distanceGoal = fieldCanon(document.getElementById('goalDistanceInput'), Units.displayToMi);
        // Sports without a pace goal field keep whatever pace goal they already had.
        if (!byId('goalPaceMin') && ex) paceGoal = ex.paceGoal ?? null;
        const m = parseFloat(byId('goalPaceMin')?.value) || 0;
        const s = parseFloat(byId('goalPaceSec')?.value) || 0;
        if (m < 0 || s < 0 || s >= 60) { warn('Pace needs whole minutes and 0 to 59 seconds.'); return; }
        if (m > 0 || s > 0) {
          const minEl = document.getElementById('goalPaceMin');
          const secEl = document.getElementById('goalPaceSec');
          const untouched = minEl.dataset.canon !== undefined && minEl.value === minEl.defaultValue && secEl.value === secEl.defaultValue;
          paceGoal = untouched ? Number(minEl.dataset.canon) : Units.displaySecPerUnitToSecPerMi(m * 60 + s);
        }
      }
      if (editing) {
        ex.name = name;
        ex.kind = selectedKind;
        ex.section = selectedSection;
        ex.group = selectedGroup;
        if (ownMuscles && countsForMuscles({ kind: selectedKind })) ex.muscles = ownMuscles; else delete ex.muscles;
        if (ex.favorite === undefined) ex.favorite = wasFavorite;
        if (selectedKind === 'weight') ex.plateCalc = selectedPlates; else delete ex.plateCalc;
        if (selectedKind === 'weight') {
          ex.bodyRegion = selectedRegion;
          ex.goalMode = usingStandardGoal ? 'standard' : 'fixed';
          ex.goalTier = usingStandardGoal ? selectedGoalTier : null;
        } else {
          delete ex.bodyRegion; ex.goalMode = 'fixed'; ex.goalTier = null;
        }
        ex.liftType = standardMetric() ? (selectedLiftType || null) : null;
        if (selectedKind === 'cardio') {
          ex.distanceGoal = distanceGoal;
          ex.paceGoal = paceGoal;
        }
        ex.goal = goal; // meaningful for weight/reps only; left null and unread for cardio
        if (selectedKind === 'reps' && selectedUnit === 'time') ex.unit = 'time'; else delete ex.unit;
        if (selectedKind === 'habit') ex.repeat = selectedRepeat; else delete ex.repeat;
        if (selectedKind === 'habit' && routineForm()) { ex.stretches = selectedStretches; ex.hold = selectedHold; }
        else { delete ex.stretches; delete ex.hold; delete ex.ticks; }
        if (iconField.value()) ex.icon = iconField.value(); else delete ex.icon;
      } else {
        const newEx = { id: genId('ex'), name, kind: selectedKind, section: selectedSection, group: selectedGroup, favorite: false, goal, goalMode: 'fixed', goalTier: null, archived: false, createdAt: new Date().toISOString() };
        if (ownMuscles && countsForMuscles(newEx)) newEx.muscles = ownMuscles;
        if (selectedKind === 'weight') {
          newEx.plateCalc = selectedPlates;
          newEx.bodyRegion = selectedRegion;
          newEx.goalMode = usingStandardGoal ? 'standard' : 'fixed';
          newEx.goalTier = usingStandardGoal ? selectedGoalTier : null;
        }
        if (standardMetric()) newEx.liftType = selectedLiftType || null;
        if (selectedKind === 'cardio') { newEx.distanceGoal = distanceGoal; newEx.paceGoal = paceGoal; }
        if (selectedKind === 'habit') newEx.repeat = selectedRepeat;
        if (selectedKind === 'habit' && routineForm()) { newEx.stretches = selectedStretches; newEx.hold = selectedHold; }
        if (selectedKind === 'reps' && selectedUnit === 'time') newEx.unit = 'time';
        if (iconField.value()) newEx.icon = iconField.value();
        state.exercises.push(newEx);
      }
      // Habits and daily targets live in Routine, so adding one with Routine off turns it on.
      const routineOn = !editing && isDailyEx(state.exercises[state.exercises.length - 1]) && !domainTracked('daily');
      if (routineOn) state.settings.trackHabits = true;
      if (!save()) { if (routineOn) state.settings.trackHabits = false; return; }
      closeModal();
      toast(standardPending ? 'Saved. The goal appears once you log your body weight and set your sex in Settings.'
        : `${capital(nounOf(selectedKind))} ${editing ? 'updated' : 'added'}${routineOn ? '. Routine is on now, on Home and in Log.' : ''}`);
      renderAll();
    });

    if (editing) {
      // Archiving hides an exercise reversibly and is always offered, as in the detail
      // modal. Permanent deletion is a separate, lower-emphasis action below it.
      document.getElementById('archiveToggleBtn').addEventListener('click', () => {
        ex.archived = !ex.archived;
        if (!save()) return;
        closeModal();
        toast(`${capital(nounOf(selectedKind))} ${ex.archived ? 'archived' : 'unarchived'}`);
        renderAll();
      });
      document.getElementById('deleteExerciseBtn').addEventListener('click', () => {
        const noun = nounOf(selectedKind);
        const entryCount = entriesFor(exId).length;
        const body = entryCount
          ? `${pendingSession(exId) ? 'The unfinished draft will also be deleted. ' : ''}This permanently deletes "${ex.name}" and its ${entryCount} logged entr${entryCount === 1 ? 'y' : 'ies'}. This can't be undone.`
          : `This ${noun} has no logged entries. This can't be undone.`;
        confirmDialog(
          `Delete ${noun} permanently?`,
          body,
          'Delete',
          () => {
            const old = state;
            state = {
              ...old,
              exercises: old.exercises.filter((e) => e.id !== exId),
              entries: old.entries.filter((e) => e.exerciseId !== exId),
            };
            if (old.pendingLifts) state.pendingLifts = old.pendingLifts.filter((p) => p.exerciseId !== exId);
            if (!save()) {
              state = old;
              return;
            }
            if (byId('logDynamicFields').dataset.exercise === exId) byId('logDynamicFields').dataset.exercise = '';
            dropDraft(exId);
            toast(`${capital(noun)} deleted`);
            renderAll();
          },
          true,
        );
      });
    }
  }

  function measurementRowHtml(m) {
    const tracker = trackerById(m.trackerId);
    const valueText = tracker ? fmtTrackerValue(tracker, m.value) : m.value;
    const qualityText = tracker && tracker.kind === 'sleep' && m.quality != null ? ` · Quality ${fmtQuality(m.quality)}` : '';
    return `
      <div class="entry-row" data-measurement-id="${m.id}">
        ${trackerIconHtml(tracker, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(tracker ? tracker.name : 'Deleted tracker')}</div>
          <div class="entry-row-sub">${escapeHtml(valueText)}${qualityText}${m.fromSetup ? ' · From setup' : ''}${m.note ? ` · ${escapeHtml(m.note)}` : ''}</div>
        </div>
        <div class="entry-row-date">${fmtDateShort(m.date)}</div>
      </div>`;
  }

  function wireMeasurementRowClicks(container) {
    container.querySelectorAll('.entry-row[data-measurement-id]').forEach((row) => {
      wireOpenable(row, () => openMeasurementModal(row.getAttribute('data-measurement-id')));
    });
  }

  function openMeasurementModal(measurementId) {
    const m = state.measurements.find((x) => x.id === measurementId);
    if (!m) return;
    const tracker = trackerById(m.trackerId);
    const isSleep = tracker && tracker.kind === 'sleep';
    openModal(`
      <div class="modal-title-row"><h2>Edit entry</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text modal-subtitle">${escapeHtml(tracker ? tracker.name : 'Deleted tracker')}</p>
      <div class="form-card">
        <label class="field"><span class="field-label">Date</span><input type="date" id="editMeasurementDate" value="${m.date}" /></label>
        <label class="field"><span class="field-label">${isSleep ? 'Hours slept' : `Value${tracker ? ` (${trackerUnitLabel(tracker)})` : ''}`}</span>
          <input type="number" step="any" id="editMeasurementValue" value="${tracker ? trackerDisplayFromCanonical(tracker, m.value) : m.value}"${canonAttr(m.value)} /></label>
        ${isSleep ? `<div class="field"><span class="field-label">Sleep quality <span class="muted-text">(optional; tap again to clear)</span></span>
          ${qualityChipsHtml('editMeasurementQuality', m.quality != null ? m.quality : null)}</div>` : ''}
        <label class="field"><span class="field-label">Note</span><input type="text" id="editMeasurementNote" value="${m.note ? escapeHtml(m.note) : ''}" maxlength="200" /></label>
        <div class="btn-row"><button class="btn btn-primary btn-block" id="saveMeasurementBtn">Save changes</button></div>
        <button class="btn btn-danger btn-block" id="deleteMeasurementBtn">Delete entry</button>
      </div>
    `);
    wireChipPicker(document.getElementById('editMeasurementQuality'));
    document.getElementById('saveMeasurementBtn').addEventListener('click', () => {
      const raw = parseFloat(document.getElementById('editMeasurementValue').value);
      if (Number.isNaN(raw)) { warn('Enter a value.'); return; }
      const newDate = readDate('editMeasurementDate', m.date);
      if (!newDate) return;
      const newValue = tracker ? fieldCanon(document.getElementById('editMeasurementValue'), (v) => trackerCanonicalFromDisplay(tracker, v)) : raw;
      // Preserve an existing zero on legacy rating entries when only the date or note changes.
      const legacyZero = tracker.unitKind === 'rating' && m.value === 0 && newValue === 0;
      const valueError = legacyZero ? null : measurementError(tracker, newValue);
      if (valueError) { warn(valueError); return; }
      m.date = newDate;
      m.value = newValue;
      if (isSleep) m.quality = clampQuality(document.getElementById('editMeasurementQuality').dataset.value);
      m.note = document.getElementById('editMeasurementNote').value.trim() || null;
      if (m.trackerId === BODY_WEIGHT_TRACKER_ID) recomputeStandardGoals();
      if (!save()) return;
      closeModal();
      toast('Entry updated');
      renderRecentEntries(); renderDashboard(); renderHistory();
    });
    document.getElementById('deleteMeasurementBtn').addEventListener('click', () => {
      confirmDialog('Delete this entry?', "This can't be undone.", 'Delete', () => {
        state.measurements = state.measurements.filter((x) => x.id !== measurementId);
        if (m.trackerId === BODY_WEIGHT_TRACKER_ID) recomputeStandardGoals();
        if (!save()) return;
        toast('Entry deleted');
        renderRecentEntries(); renderDashboard(); renderHistory();
      }, true);
    });
  }

  // How far the latest reading is from the goal and which way the last four weeks point.
  // A percentage only means something once there is a start to measure from.
  function trackerGapText(tracker, value) {
    const gap = Math.abs(tracker.goal - value);
    const side = value < tracker.goal ? 'below' : 'above';
    const tr = trackerTrend(tracker);
    const slope = tr.trend ? tr.trend.slope : 0;
    const travel = Math.abs(slope) < 1e-6 ? '' : (tracker.goal - value) * slope > 0 ? ', moving toward it' : ', moving away';
    return `${fmtTrackerValue(tracker, gap)} ${side} goal${travel}`;
  }

  function trackerHeadlineHtml(tracker) {
    const latest = latestMeasurement(tracker.id);
    const value = latest ? latest.value : null;
    const hasGoal = tracker.goal != null && value != null;
    const { pct, achieved } = trackerProgressPct(tracker, value);
    const meter = hasGoal && (achieved || trackerStart(tracker) != null);
    return `
      <div class="ex-card-values">
        <div class="ex-card-current">${fmtTrackerValue(tracker, value)}</div>
        ${tracker.goal != null ? `<div class="ex-card-goal">/ ${trackerGoalLabel(tracker).replace('Goal ', '')}</div>` : ''}
      </div>
      ${tracker.kind === 'sleep' && latest && latest.quality != null ? `<div class="insight-line">Last quality ${fmtQuality(latest.quality)}</div>` : ''}
      ${meter ? `<div class="meter"><div class="meter-fill ${achieved ? 'is-complete' : ''}" style="--fill:${Math.min(100, pct)}%"></div></div>` : ''}
      ${hasGoal ? `<div class="ex-card-foot"><span class="ex-card-pct ${achieved ? 'is-complete' : ''}">${achieved ? '✓ Goal reached' : trackerGapText(tracker, value)}</span></div>` : ''}`;
  }

  function trackerRecords(tracker) {
    const list = measurementsFor(tracker.id);
    if (list.length < 2 || tracker.unitKind === 'rating') return [];
    const hi = list.reduce((a, b) => (b.value > a.value ? b : a));
    const lo = list.reduce((a, b) => (b.value < a.value ? b : a));
    return [
      { label: 'Highest', sub: fmtDateShort(hi.date), value: fmtTrackerValue(tracker, hi.value) },
      { label: 'Lowest', sub: fmtDateShort(lo.date), value: fmtTrackerValue(tracker, lo.value) },
    ];
  }

  function renderTrackerDetail(trackerId) {
    const tracker = trackerById(trackerId);
    if (!tracker) return;
    openItemSheet(trackerIconHtml(tracker), escapeHtml(tracker.name), 'Edit tracker', (body, repaint) => {
      const history = measurementsFor(trackerId).slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
      const card = { ...trackerChartCard(tracker, { withEstimate: true }), name: 'Trend', range: true };
      // BMI and the sleep breakdown, each behind its own switch in Settings.
      const isWeight = tracker.id === BODY_WEIGHT_TRACKER_ID && shown('showWeightInsights');
      const isSleep = tracker.kind === 'sleep' && shown('showSleepInsights');
      const bmi = isWeight ? (weightInsights() || {}).bmi : null;
      const insightFold = isWeight ? foldHtml('bmi', 'BMI', bmi ? `${bmi.value} · ${bmi.category}` : '', bmiDetailHtml())
        : isSleep ? foldHtml('sleep', 'Sleep insights', '', sleepInsightDetailHtml())
        : '';
      body.innerHTML = `
        <div class="card">${trackerHeadlineHtml(tracker)}</div>
        <div class="btn-row detail-actions">
          <button type="button" class="btn btn-primary" id="itemLogBtn">Log</button>
          <button type="button" class="btn btn-secondary" id="itemGoalBtn">Edit goal</button>
        </div>
        ${insightFold}
        ${chartCardHtml(card)}
        ${card.empty ? '' : kpiRowHtml(trackerTiles(tracker)) + bodyNoteHtml(tracker)}
        ${recordsHtml(trackerRecords(tracker))}
        ${itemEntriesHtml(history.map(itemMeasurementRowHtml), history.length ? history[0].date : '')}`;
      wireItemPage(body, repaint, [card], () => showInHistory('measurements'));
      if (history.length) wireMeasurementRowClicks(body.querySelector('#itemEntryList'));
      body.querySelector('#itemLogBtn').addEventListener('click', () => logTrackerFromDetail(trackerId));
      body.querySelector('#itemGoalBtn').addEventListener('click', () => openTrackerForm(trackerId, { goalOnly: true }));
    });
    document.getElementById('itemEditBtn').addEventListener('click', () => openTrackerForm(trackerId));
  }

  function openTrackerDetail(trackerId, back) {
    if (trackerId === BODY_WEIGHT_TRACKER_ID && domainTracked('measurements') && activeTrackers().some((t) => t.id === trackerId)) {
      if (!modalRoot().hidden) closeModal();
      goCharts('measurements', null, trackerById(trackerId));
      return;
    }
    itemBack = back || null;
    renderTrackerDetail(trackerId);
  }

  const UNIT_KIND_LABELS = { weight: 'Weight', length: 'Length', percent: 'Percent', hours: 'Hours', rating: 'Rating', count: 'Custom number' };

  function unitLabelForKind(unitKind, ratingMax) {
    switch (unitKind) {
      case 'weight': return Units.weightUnitLabel();
      case 'length': return Units.lengthUnitLabel();
      case 'percent': return '%';
      case 'hours': return 'hr';
      case 'rating': return `/ ${Number(ratingMax) || 5}`;
      default: return '';
    }
  }

  function guessTrackerKind(name) {
    const n = name.toLowerCase();
    if (/waist|chest|hips?\b|neck|arm|bicep|thigh|calf|forearm|shoulder|glute|wrist|ankle|knee|measure/.test(n)) return { kind: 'length', direction: /waist|hips?\b|neck/.test(n) ? 'down' : 'up' };
    if (/fat|percent|%/.test(n)) return { kind: 'percent', direction: 'down' };
    if (/sleep|nap/.test(n)) return { kind: 'hours' };
    if (/mood|energy|pain|headache|stress|sore|rating/.test(n)) return { kind: 'rating' };
    if (/steps|count/.test(n)) return { kind: 'count' };
    if (/weight|scale/.test(n)) return { kind: 'weight' };
    return null;
  }
  function openTrackerForm(trackerId, opts = {}) {
    const editing = !!trackerId;
    const tracker = editing ? trackerById(trackerId) : null;
    const hasEntries = editing && measurementsFor(trackerId).length > 0;
    const unitKind = tracker ? tracker.unitKind : 'weight';
    const direction = tracker ? (tracker.direction || 'up') : 'up';
    // Sleep's value type is fixed (hours plus a quality rating come with
    // `kind: 'sleep'`), so the type is locked like an in-use tracker's.
    const isSleep = tracker && tracker.kind === 'sleep';
    const typeLocked = hasEntries || isSleep;

    openModal(`
      <div class="modal-title-row"><h2>${editing ? 'Edit tracker' : 'Add tracker'}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        ${nameIconHtml({ iconId: 'trkIcon', inputId: 'trkName', value: tracker ? tracker.name : opts.name, placeholder: 'e.g. Waist, Protein, Resting Heart Rate', maxlength: 60 })}
        ${editing ? '' : '<p class="field-hint" id="trkLabHint" hidden></p>'}

        ${typeLocked ? '' : `<div class="field">
          <span class="field-label">Value type</span>
          <div class="segmented segmented-grid" id="trkUnitKindSegmented" role="radiogroup" aria-label="Value type">
            ${['weight', 'length', 'percent', 'hours', 'rating', 'count'].map((k) => `<button type="button" data-unit-kind="${k}" role="radio">${UNIT_KIND_LABELS[k]}</button>`).join('')}
          </div>
        </div>`}

        <div class="field" id="trkScaleField" hidden>
          <span class="field-label">Scale</span>
          <div class="segmented" id="trkScaleMin" role="radiogroup" aria-label="Lowest rating">${[0, 1].map((n) => `<button type="button" role="radio" data-min="${n}">${n === 0 ? 'From 0 (none)' : 'From 1'}</button>`).join('')}</div>
          <div class="segmented" id="trkScaleMax" role="radiogroup" aria-label="Highest rating">${[...new Set([3, 5, 7, 10, Number(tracker && tracker.ratingMax) || 5])].sort((a, b) => a - b).map((n) => `<button type="button" role="radio" data-max="${n}">To ${n}</button>`).join('')}</div>
          ${hasEntries && unitKind === 'rating' ? '<span class="muted-text field-hint">Ratings already logged stay as they are, so the scale must still include them.</span>' : ''}
        </div>

        <div class="field" id="trkUnitLabelField" hidden>
          <span class="field-label">Unit label <span class="muted-text">(optional, e.g. "cal", "g", "steps")</span></span>
          <input type="text" id="trkUnitLabelInput" value="${tracker && tracker.unitLabel ? escapeHtml(tracker.unitLabel) : ''}" maxlength="20" />
        </div>

        <div class="field-stack" id="trkGoalFieldWrap"></div>

        <div class="field" id="trkDirectionField">
          <span class="field-label">Progress means</span>
          <div class="segmented" id="trkDirectionSegmented" role="radiogroup" aria-label="Progress means">
            <button type="button" data-direction="up" role="radio">Going up</button>
            <button type="button" data-direction="down" role="radio">Going down</button>
          </div>
        </div>

        <div class="card card-list"><div class="setting-row">
          <span>Show on Home<span class="muted-text">A tile with the latest value and a Log button</span></span>
          ${switchHtml('id="trkShowOnDashboardSwitch"', 'Show on Home', true)}
        </div></div>

        ${typeLocked ? `<div class="field">
          <span class="field-label">Value type</span>
          <div class="value-line"><span>${UNIT_KIND_LABELS[unitKind]}${['weight', 'length'].includes(unitKind) ? ` (${unitLabelForKind(unitKind)})` : ''}</span></div>
          <span class="muted-text field-hint">${isSleep ? 'Fixed, since Sleep also tracks quality.' : 'Fixed once something is logged.'}</span>
        </div>` : ''}

        <button type="button" class="btn btn-primary btn-block" id="saveTrackerBtn">${editing ? 'Save changes' : 'Add tracker'}</button>
        ${editing ? `<button type="button" class="btn btn-secondary btn-block" id="archiveTrackerToggleBtn">${tracker.archived ? 'Unarchive tracker' : 'Archive tracker'}</button>` : ''}
        ${editing ? `<button type="button" class="btn-text-danger" id="deleteTrackerBtn">Delete tracker permanently</button>` : ''}
      </div>
    `);

    if (opts.goalOnly) showGoalOnly();
    let selectedUnitKind = unitKind;
    const iconField = wireIconField('trkIcon', () => trackerDefaultIcon({ kind: tracker && tracker.kind, unitKind: selectedUnitKind }), tracker && tracker.icon);
    let selectedDirection = direction;
    let selectedRatingMax = tracker && tracker.ratingMax ? tracker.ratingMax : 5;
    // New rating trackers start at 0, so "none" can be logged.
    let selectedRatingMin = tracker && tracker.unitKind === 'rating' ? ratingRange(tracker).min : 0;
    const logged = editing ? measurementsFor(trackerId).map((m) => m.value) : [];
    function paintScale() {
      document.getElementById('trkScaleField').hidden = selectedUnitKind !== 'rating';
      document.querySelectorAll('#trkScaleMin [data-min]').forEach((b) => {
        const n = Number(b.dataset.min);
        b.setAttribute('aria-checked', String(n === selectedRatingMin));
        b.disabled = logged.some((v) => v < n);
      });
      document.querySelectorAll('#trkScaleMax [data-max]').forEach((b) => {
        const n = Number(b.dataset.max);
        b.setAttribute('aria-checked', String(n === selectedRatingMax));
        b.disabled = logged.some((v) => v > n);
      });
    }
    let selectedShowOnDashboard = tracker ? tracker.showOnDashboard !== false : true;
    let typeTouched = editing;

    function renderGoalField() {
      const wrap = document.getElementById('trkGoalFieldWrap');
      document.getElementById('trkUnitLabelField').hidden = selectedUnitKind !== 'count';
      const unitLabel = selectedUnitKind === 'count'
        ? escapeHtml(document.getElementById('trkUnitLabelInput').value.trim())
        : unitLabelForKind(selectedUnitKind, selectedRatingMax);
      // Only a goal in the tracker's own unit kind can be shown; after switching kind the
      // old number would be meaningless. Typing in the unit-label box re-renders this field,
      // so keep whatever the user has typed while the kind is unchanged.
      const stored = tracker && tracker.unitKind === selectedUnitKind && tracker.goal != null ? tracker.goal : null;
      const prev = document.getElementById('trkGoalInput');
      const keepTyped = !!prev && wrap.dataset.kind === selectedUnitKind;
      const untouched = !prev || prev.value === prev.defaultValue;
      const v = keepTyped ? prev.value : (stored != null ? trackerDisplayFromCanonical(tracker, stored) : '');
      const canon = stored != null && (!keepTyped || untouched) ? stored : null;
      wrap.dataset.kind = selectedUnitKind;
      wrap.innerHTML = `<label class="field"><span class="field-label">Goal ${unitLabel ? `(${unitLabel})` : ''} <span class="muted-text">(optional)</span></span>
        <input type="number" step="any" id="trkGoalInput" value="${v}"${canonAttr(canon)} placeholder="Leave blank to just track" /></label>`;
    }

    function setUnitKindUI(k) {
      selectedUnitKind = k;
      iconField.refresh();
      paintScale();
      document.querySelectorAll('#trkUnitKindSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.unitKind === k)));
      renderGoalField();
    }
    function setDirectionUI(d) {
      selectedDirection = d;
      document.querySelectorAll('#trkDirectionSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.direction === d)));
    }
    function setShowOnDashboardUI(show) {
      selectedShowOnDashboard = show;
      document.getElementById('trkShowOnDashboardSwitch').setAttribute('aria-checked', String(show));
    }

    document.querySelectorAll('#trkUnitKindSegmented button').forEach((b) => b.addEventListener('click', () => { typeTouched = true; setUnitKindUI(b.dataset.unitKind); }));
    // A new tracker's type, direction and Home tile follow its name until a type is tapped:
    // "Waist" is a length that is better going down, and not a Home tile.
    if (!editing) byId('trkName').addEventListener('input', () => {
      if (typeTouched) return;
      const guess = guessTrackerKind(byId('trkName').value);
      if (!guess) return;
      setUnitKindUI(guess.kind);
      if (guess.direction) setDirectionUI(guess.direction);
      setShowOnDashboardUI(guess.kind !== 'length');
    });
    // A new tracker named like a blood test marker is offered the lab result form instead,
    // which keeps units and the report's reference range.
    if (!editing) byId('trkName').addEventListener('input', () => {
      const marker = window.FitLabs.markerNamed(byId('trkName').value.trim());
      const hint = byId('trkLabHint');
      hint.hidden = !marker;
      if (!marker) return;
      hint.innerHTML = `${escapeHtml(marker)} is usually a lab result. <button type="button" class="link-btn">Log it as a lab result</button>`;
      hint.querySelector('button').onclick = () => labUI.start(marker);
    });
    document.querySelectorAll('#trkScaleMin [data-min]').forEach((b) => b.addEventListener('click', () => { selectedRatingMin = Number(b.dataset.min); paintScale(); }));
    document.querySelectorAll('#trkScaleMax [data-max]').forEach((b) => b.addEventListener('click', () => { selectedRatingMax = Number(b.dataset.max); paintScale(); renderGoalField(); }));
    document.querySelectorAll('#trkDirectionSegmented button').forEach((b) => b.addEventListener('click', () => setDirectionUI(b.dataset.direction)));
    document.getElementById('trkShowOnDashboardSwitch').addEventListener('click', () => setShowOnDashboardUI(!selectedShowOnDashboard));
    document.getElementById('trkUnitLabelField').querySelector('input').addEventListener('input', renderGoalField);
    setUnitKindUI(selectedUnitKind);
    setDirectionUI(selectedDirection);
    if (!editing && opts.name) byId('trkName').dispatchEvent(new Event('input'));
    setShowOnDashboardUI(selectedShowOnDashboard);

    document.getElementById('saveTrackerBtn').addEventListener('click', () => {
      const name = document.getElementById('trkName').value.trim();
      if (!name) { warn('Give it a name.'); return; }
      const unitLabel = selectedUnitKind === 'count' ? (document.getElementById('trkUnitLabelInput').value.trim() || null) : null;
      const rawGoal = parseFloat(document.getElementById('trkGoalInput').value);
      const hasGoal = !Number.isNaN(rawGoal) && document.getElementById('trkGoalInput').value !== '';
      const fields = { unitKind: selectedUnitKind, unitLabel, ratingMax: selectedUnitKind === 'rating' ? selectedRatingMax : null, ratingMin: selectedUnitKind === 'rating' ? selectedRatingMin : null, direction: selectedDirection, showOnDashboard: selectedShowOnDashboard, ...(iconField.value() && { icon: iconField.value() }) };
      const canonicalGoal = hasGoal ? fieldCanon(document.getElementById('trkGoalInput'), (v) => trackerCanonicalFromDisplay(Object.assign({}, tracker, fields), v)) : null;
      if (editing) {
        // A baseline is where progress toward this goal starts. A new goal number or
        // direction can leave the old baseline on the wrong side of the goal, so
        // recapture it from the latest value; removing the goal clears it.
        const prevGoal = tracker.goal;
        const prevDirection = tracker.direction || 'up';
        const goalOrDirectionChanged = canonicalGoal != null
          && (tracker.baseline == null || canonicalGoal !== prevGoal || fields.direction !== prevDirection);
        Object.assign(tracker, { name }, fields, { goal: canonicalGoal });
        if (!iconField.value()) delete tracker.icon;
        if (canonicalGoal == null) {
          tracker.baseline = null;
        } else if (goalOrDirectionChanged) {
          const latest = latestMeasurement(trackerId);
          tracker.baseline = latest ? latest.value : null;
        }
      } else {
        state.trackers.push(Object.assign({ id: genId('trk'), name, archived: false, kind: 'metric', baseline: null, createdAt: new Date().toISOString() }, fields, { goal: canonicalGoal }));
      }
      if (!save()) return;
      closeModal();
      toast(editing ? 'Tracker updated' : 'Tracker added');
      renderAll();
    });

    if (editing) {
      document.getElementById('archiveTrackerToggleBtn').addEventListener('click', () => {
        tracker.archived = !tracker.archived;
        if (!save()) return;
        closeModal();
        toast(tracker.archived ? 'Tracker archived' : 'Tracker unarchived');
        renderAll();
      });
      document.getElementById('deleteTrackerBtn').addEventListener('click', () => {
        const entryCount = measurementsFor(trackerId).length;
        const body = entryCount
          ? `This permanently deletes "${tracker.name}" and its ${entryCount} logged entr${entryCount === 1 ? 'y' : 'ies'}. This can't be undone.`
          : `This tracker has no logged entries. This can't be undone.`;
        confirmDialog('Delete tracker permanently?', body, 'Delete', () => {
          state.trackers = state.trackers.filter((t) => t.id !== trackerId);
          state.measurements = state.measurements.filter((m) => m.trackerId !== trackerId);
          if (trackerId === BODY_WEIGHT_TRACKER_ID) recomputeStandardGoals();
          if (!save()) return;
          toast('Tracker deleted'); renderAll();
        }, true);
      });
    }
  }

  function cupRowHtml(cup) {
    return `
      <div class="entry-row is-manage" data-cup-id="${cup.id}">
        ${cupIconHtml(cup, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(cup.name)}</div>
          <div class="entry-row-sub">${fmtVolume(cup.amountMl)}${cup === state.water.cups[0] ? ' · Home shortcut' : ''}</div>
        </div>
        <div class="entry-row-actions">
          <button class="icon-btn" data-action="edit-cup" data-id="${cup.id}" aria-label="Edit">${EDIT_ICON_SVG}</button>
        </div>
      </div>`;
  }

  function openCupForm(cupId) {
    const editing = !!cupId;
    const cup = editing ? cupById(cupId) : null;
    openModal(`
      <div class="modal-title-row"><h2>${editing ? 'Edit cup' : 'Add cup'}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="form-card">
        ${nameIconHtml({ iconId: 'cupIcon', inputId: 'cupName', value: cup && cup.name, placeholder: 'e.g. Water bottle', maxlength: 40 })}
        <label class="field"><span class="field-label">Amount (${Units.volumeUnitLabel()})</span>
          <input type="number" step="any" min="0" id="cupAmount" value="${cup ? round(Units.mlToDisplay(cup.amountMl), 1) : ''}"${canonAttr(cup && cup.amountMl)} placeholder="e.g. 16" /></label>
        <div class="setting-row"><span>Home shortcut<span class="field-hint">The + button on the Water tile adds this one</span></span>${switchHtml('id="cupHomeSwitch"', 'Home shortcut', !!cup && cup === state.water.cups[0])}</div>
        <button type="button" class="btn btn-primary btn-block" id="saveCupBtn">${editing ? 'Save changes' : 'Add cup'}</button>
        ${editing ? `<button type="button" class="btn-text-danger" id="deleteCupBtn">Delete cup</button>` : ''}
      </div>
    `);
    const iconField = wireIconField('cupIcon', () => 'droplets', cup && cup.icon);
    const homeSwitch = byId('cupHomeSwitch');
    homeSwitch.addEventListener('click', () => homeSwitch.setAttribute('aria-checked', String(!isOn(homeSwitch))));
    document.getElementById('saveCupBtn').addEventListener('click', () => {
      const name = document.getElementById('cupName').value.trim();
      const raw = parseFloat(document.getElementById('cupAmount').value);
      if (!name) { warn('Give it a name.'); return; }
      if (Number.isNaN(raw) || raw <= 0) { warn('Enter an amount greater than zero.'); return; }
      const amountMl = fieldCanon(document.getElementById('cupAmount'), Units.displayToMl);
      if (tooBigWater(amountMl)) { warn(WATER_TOO_BIG); return; }
      if (editing) {
        cup.name = name;
        cup.amountMl = amountMl;
        if (iconField.value()) cup.icon = iconField.value(); else delete cup.icon;
      } else {
        state.water.cups.push({ id: genId('cup'), name, amountMl, ...(iconField.value() && { icon: iconField.value() }) });
      }
      // The Home shortcut is the first cup.
      const saved = editing ? cup : state.water.cups[state.water.cups.length - 1];
      if (isOn(homeSwitch)) state.water.cups = [saved, ...state.water.cups.filter((c) => c !== saved)];
      if (!save()) return;
      closeModal();
      toast(editing ? 'Cup updated' : 'Cup added');
      renderManage();
      renderDashboard();
      renderLogForm();
    });
    if (editing) {
      document.getElementById('deleteCupBtn').addEventListener('click', () => {
        confirmDialog('Delete this cup?', "This can't be undone. Water already logged with it keeps its amount and name.", 'Delete', () => {
          // Keep the name on past entries so History still says what was logged.
          state.waterEntries.forEach((w) => { if (w.cupId === cupId) w.cupName = cup.name; });
          state.water.cups = state.water.cups.filter((c) => c.id !== cupId);
          if (!save()) return;
          toast('Cup deleted');
          renderManage();
          renderDashboard();
          renderLogWaterPanel();
          renderRecentEntries();
          renderHistory();
        }, true);
      });
    }
  }

  /* Manage
     One tab with five domain panels (Workout, Routine, Body, Water, Food) switched by
     manageCategorySegmented. Only areas that are on show; Settings > What you track
     switches them (renderDomainTrackToggle() hides a panel's fields when its area is off). */

  let manageCategory = 'workout';

  function setManageCategory(cat) {
    const cats = availableDomainCategories();
    if (!cats.some((c) => c.id === cat)) cat = cats.length ? cats[0].id : null;
    manageCategory = cat || manageCategory;
    document.getElementById('manageAllOffHint').hidden = cats.length > 0;
    const seg = document.getElementById('manageCategorySegmented');
    seg.innerHTML = domainTabsHtml(cats, cat);
    seg.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => setManageCategory(b.dataset.domainCat));
    });
    document.getElementById('manageExercisesPanel').hidden = cat !== 'workout';
    document.getElementById('manageDailyPanel').hidden = cat !== 'daily';
    document.getElementById('manageMeasurementsPanel').hidden = cat !== 'measurements';
    document.getElementById('manageWaterPanel').hidden = cat !== 'water';
    document.getElementById('manageFoodPanel').hidden = cat !== 'food';
  }

  // Shared "Track this" switch logic for the Manage panels: sets the switch, shows
  // or hides the off hint and the panel's `${id}TrackedFields`. Returns whether the
  // domain is tracked, so a panel can skip rebuilding hidden fields.
  function renderDomainTrackToggle(id) {
    const tracked = domainTracked(id);
    const cap = id.charAt(0).toUpperCase() + id.slice(1);
    syncSwitches();
    document.getElementById(`track${cap}OffHint`).hidden = tracked;
    document.getElementById(`${id}TrackedFields`).hidden = !tracked;
    return tracked;
  }

  // Nutrition calculator card (bottom of the Food panel). The activity options are
  // built once; the rest refreshes each render so the preview follows Profile and body weight.
  function renderNutritionCalcCard() {
    const select = document.getElementById('nutritionActivityLevel');
    if (!select.dataset.built) {
      select.innerHTML = Object.keys(ACTIVITY_LEVELS)
        .map((k) => `<option value="${k}">${ACTIVITY_LEVELS[k].label}</option>`)
        .join('');
      select.dataset.built = '1';
    }
    const calc = state.settings.nutritionCalc;
    document.querySelectorAll('#calorieModeSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.calorieMode === calorieMode())));
    document.getElementById('nutritionCalcCard').hidden = !calc.enabled;
    document.getElementById('nutritionCalcFields').hidden = !calc.enabled;
    if (!calc.enabled) return;
    select.value = calc.activityLevel;
    document.getElementById('nutritionActivityHint').textContent = `${ACTIVITY_LEVELS[calc.activityLevel].hint}.`;
    document.querySelectorAll('#nutritionGoalSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.goalChoice === calc.goal)));

    const result = computeNutritionTargets(calc.activityLevel, calc.goal);
    const missingEl = document.getElementById('nutritionCalcMissing');
    const previewEl = document.getElementById('nutritionCalcPreview');
    const applyBtn = document.getElementById('applyNutritionCalcBtn');
    if (result.missing) {
      const list = result.missing.length > 1
        ? `${result.missing.slice(0, -1).join(', ')} and ${result.missing[result.missing.length - 1]}`
        : result.missing[0];
      missingEl.hidden = false;
      missingEl.textContent = `Set your ${list} (Settings > Profile & units, or log a body weight) to calculate this.`;
      previewEl.hidden = true;
      applyBtn.disabled = true;
    } else {
      missingEl.hidden = true;
      previewEl.hidden = false;
      document.getElementById('nutritionCalcCalories').textContent = result.calories.toLocaleString();
      document.getElementById('nutritionCalcProtein').textContent = `${result.protein}g`;
      applyBtn.disabled = false;
    }
  }

  // Chip row for which non-calorie macros are tracked. Built once (wrap.dataset.built)
  // because MACRO_KEYS can grow; the goal lives in renderMacroGoalRows().
  function renderMacroTrackChips() {
    const wrap = document.getElementById('macroTrackChips');
    const keys = MACRO_KEYS.filter((k) => k !== 'calories');
    if (!wrap.dataset.built) {
      wrap.innerHTML = keys.map((k) => `<button type="button" class="chip-option" data-macro-chip="${k}" role="checkbox">${MACRO_LABELS[k]}</button>`).join('');
      wrap.dataset.built = '1';
      wrap.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-macro-chip]');
        if (!btn) return;
        const info = macroGoalInfo(btn.dataset.macroChip);
        info.enabled = !info.enabled;
        if (!save()) return;
        renderMacroTrackChips();
        renderMacroGoalRows();
        renderDashboard();
      });
    }
    keys.forEach((k) => {
      const tracked = macroTracked(k);
      const btn = wrap.querySelector(`[data-macro-chip="${k}"]`);
      btn.classList.toggle('is-active', tracked);
      btn.classList.toggle('is-toggled-off', !tracked);
      btn.setAttribute('aria-checked', String(tracked));
    });
  }

  // Daily-goal rows, one per MACRO_KEYS entry, shown for tracked macros (Calories
  // always). Built once so a re-render does not wipe a half-typed value; click and
  // change are delegated on the container.
  function renderMacroGoalRows() {
    const wrap = document.getElementById('macroGoalRows');
    if (!wrap.dataset.built) {
      wrap.innerHTML = MACRO_KEYS.map((k) => `
        <div class="setting-row" data-macro-goal-row="${k}">
          <span>${MACRO_LABELS[k]} <span class="muted-text" data-macro-hint="${k}"></span></span>
        </div>
        <label class="field" data-macro-goal-field="${k}" hidden>
          <span class="field-label">Daily goal (${MACRO_UNITS[k] || 'cal'})</span>
          <input type="number" step="any" min="0" data-macro-goal-input="${k}" />
        </label>`).join('');
      wrap.dataset.built = '1';
      wrap.addEventListener('change', (ev) => {
        const input = ev.target.closest('[data-macro-goal-input]');
        if (!input) return;
        const k = input.dataset.macroGoalInput;
        const raw = parseFloat(input.value);
        const info = macroGoalInfo(k);
        info.goal = (!Number.isNaN(raw) && raw > 0) ? raw : null;
        if (info.goal != null && info.goal > window.FitBackup.macroLimit(k)) { warn(`That ${MACRO_LABELS[k].toLowerCase()} goal is too large to be right.`); info.goal = null; renderMacroGoalRows(); return; }
        // A typed goal is a goal: switch it on (clearing calories keeps the calorie mode as it is).
        if (info.goal != null) info.enabled = true;
        else if (k !== 'calories') info.enabled = false;
        if (!save()) return;
        renderMacroGoalRows();
        renderDashboard();
      });
    }
    MACRO_KEYS.forEach((k) => {
      const info = macroGoalInfo(k);
      const tracked = macroTracked(k);
      const row = wrap.querySelector(`[data-macro-goal-row="${k}"]`);
      if (row) row.hidden = k === 'calories' ? calorieMode() === 'none' : !tracked;
      const field = wrap.querySelector(`[data-macro-goal-field="${k}"]`);
      if (field) field.hidden = k === 'calories' ? calorieMode() === 'none' : !tracked;
      const input = wrap.querySelector(`[data-macro-goal-input="${k}"]`);
      if (input && document.activeElement !== input) input.value = info.goal != null ? info.goal : '';
      const hint = wrap.querySelector(`[data-macro-hint="${k}"]`);
      if (hint) {
        hint.textContent = k === 'calories'
          ? (info.enabled && info.goal != null ? `(goal: ${fmtMacroValue(k, info.goal)} cal)` : '(type a number)')
          : (info.goal != null ? `(goal: ${fmtMacroValue(k, info.goal)})` : '(no goal set)');
      }
    });
  }

  function renderFoodManagePanel() {
    if (!renderDomainTrackToggle('food')) return;
    renderSavedFoodManageList();
    renderMacroTrackChips();
    renderMacroGoalRows();
    renderNutritionCalcCard();
  }

  function trackerManageRowHtml(tracker) {
    return `
      <div class="entry-row is-manage${tracker.archived ? ' is-toggled-off' : ''}" data-tracker-id="${tracker.id}">
        ${trackerIconHtml(tracker, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(tracker.name)} ${tracker.archived ? '<span class="chip chip-archived">archived</span>' : ''}${tracker.showOnDashboard === false ? '<span class="chip">hidden from dashboard</span>' : ''}</div>
          <div class="entry-row-sub">${UNIT_KIND_LABELS[tracker.unitKind] || ''}${tracker.goal != null ? ` · ${trackerGoalLabel(tracker)}` : ' · no goal set'}</div>
        </div>
        <div class="entry-row-actions">
          ${tracker.archived ? `<button class="btn btn-secondary btn-sm" data-action="unarchive-tracker" data-id="${tracker.id}">Unarchive</button>` : ''}
          <button class="icon-btn" data-action="edit-tracker" data-id="${tracker.id}" aria-label="Edit">${EDIT_ICON_SVG}</button>
        </div>
      </div>`;
  }

  // Off and never logged (a setup's starting weight does not count): offered to start, not
  // listed as archived.
  const trackerUnused = (t) => t.archived && !state.measurements.some((m) => m.trackerId === t.id && !m.fromSetup);
  const TRACKER_OFFER_SUBS = { trk_weight: 'Weigh-ins with a weekly trend', trk_sleep: 'Hours and how well you slept, typed in' };
  function trackerOfferRowHtml(t) {
    return `
      <div class="entry-row is-manage" data-tracker-id="${t.id}">
        ${trackerIconHtml(t, true)}
        <div class="entry-row-main">
          <div class="entry-row-title">${escapeHtml(t.name)}</div>
          <div class="entry-row-sub">${escapeHtml(TRACKER_OFFER_SUBS[t.id] || UNIT_KIND_LABELS[t.unitKind] || '')}</div>
        </div>
        <div class="entry-row-actions"><button class="btn btn-secondary btn-sm" data-action="unarchive-tracker" data-id="${t.id}">Track</button></div>
      </div>`;
  }
  function renderTrackerManageList() {
    if (!renderDomainTrackToggle('measurements')) return;
    labUI.manage(byId('manageLabs'));
    const wrap = document.getElementById('trackerManageList');
    const offers = state.trackers.filter(trackerUnused);
    wrap.innerHTML = (state.trackers.filter((t) => !trackerUnused(t)).map(trackerManageRowHtml).join('') || '<p class="muted-text">No trackers yet. Add one to track anything you like.</p>')
      + (offers.length ? `<div class="manage-group-label">Not tracked</div>${offers.map(trackerOfferRowHtml).join('')}` : '');
    wrap.querySelectorAll('[data-action="edit-tracker"]').forEach((btn) => btn.addEventListener('click', () => openTrackerForm(btn.dataset.id)));
    wrap.querySelectorAll('[data-action="unarchive-tracker"]').forEach((btn) => btn.addEventListener('click', () => {
      const t = trackerById(btn.dataset.id);
      if (!t) return;
      const wasUnused = trackerUnused(t);
      t.archived = false;
      if (!save()) return;
      toast(wasUnused ? `${t.name} is on` : 'Tracker unarchived');
      renderAll();
    }));
  }

  function renderWaterManagePanel() {
    if (!renderDomainTrackToggle('water')) return;
    document.getElementById('waterGoalUnitLabel').textContent = Units.volumeUnitLabel();
    // Same re-render-clobbers-an-unsaved-field guard as the Profile height
    // field above.
    if (document.activeElement !== document.getElementById('waterGoalInput')) {
      const goalInput = document.getElementById('waterGoalInput');
      goalInput.value = state.water.goalMl ? round(Units.mlToDisplay(state.water.goalMl), 0) : '';
      // See fieldCanon(): saving the untouched field must keep the stored milliliters.
      goalInput.defaultValue = goalInput.value;
      if (state.water.goalMl) goalInput.dataset.canon = state.water.goalMl; else delete goalInput.dataset.canon;
    }
    const wrap = document.getElementById('cupManageList');
    wrap.innerHTML = state.water.cups.map(cupRowHtml).join('') || '<p class="muted-text">No cups yet.</p>';
    wrap.querySelectorAll('[data-action="edit-cup"]').forEach((btn) => btn.addEventListener('click', () => openCupForm(btn.dataset.id)));
  }

  function renderManage() {
    setManageCategory(manageCategory);
    // One section failing must not blank the others.
    [renderExerciseManageList, renderDailyManageList, renderTidyCard, renderTrackerManageList, renderWaterManagePanel, renderFoodManagePanel].forEach((fn) => {
      try { fn(); } catch (e) { console.error('Manage section failed:', fn.name, e); }
    });
  }

  // Settings flags driven by a plain on/off switch in index.html.
  const settingSwitches = {
    trackWorkoutSwitch: 'trackWorkout', trackMeasurementsSwitch: 'trackMeasurements',
    trackWaterSwitch: 'trackWater', trackFoodSwitch: 'trackFood', trackHabitsSwitch: 'trackHabits', trackCardioSwitch: 'trackCardio',
    showWeightInsightsSwitch: 'showWeightInsights', showStrengthLevelSwitch: 'showStrengthLevel',
    showPaceLevelSwitch: 'showPaceLevel', showSleepInsightsSwitch: 'showSleepInsights',
    showMacroGuidanceSwitch: 'showMacroGuidance',
    showSuggestionsSwitch: 'showSuggestions', showMuscleSetsSwitch: 'showMuscleSets', showRecoverySwitch: 'showRecovery', dailyWorkoutGoalSwitch: 'dailyWorkoutGoal', workoutGoalWeeklySwitch: 'workoutGoalWeekly',
    showChartTablesSwitch: 'showChartTables', coachSwitch: 'coach', milestonesSwitch: 'milestones',
  };
  // Home-block switches write into settings.homeSections rather than a flat key.
  const homeSwitches = {
    homeChecklistSwitch: 'checklist', homeTrainingSwitch: 'training', homeNutritionSwitch: 'nutrition',
    homeMiniSwitch: 'mini', homeGoalsSwitch: 'goals',
  };
  // How sets are rated: RPE numbers, Easy / Good / Hard (written as RPE 6, 7 or 9), or not at all.
  const rateSets = () => (!state.settings.showRpe ? 'off' : state.settings.simpleLiftForm ? 'feel' : 'rpe');
  function setRateSets(v) {
    state.settings.showRpe = v !== 'off';
    state.settings.simpleLiftForm = v === 'feel';
    state.settings.simpleLiftFormKeep = true;
  }
  function syncSwitches() {
    Object.entries(settingSwitches).forEach(([id, key]) => document.getElementById(id).setAttribute('aria-checked', String(state.settings[key])));
    document.querySelectorAll('#rateSets [data-rate]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.rate === rateSets())));
    document.querySelectorAll('#milestoneAfter [data-after]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.after === state.settings.milestoneAfterSave)));
    Object.entries(homeSwitches).forEach(([id, key]) => document.getElementById(id).setAttribute('aria-checked', String(homeSectionOn(key))));
  }

  let settingsPage = '';
  const settingsGroups = [
    ['Training', [
      ['lifting','workout','Lifting & progression',''],
      ['cardio','footprints','Running & cardio','Distance and running level']]],
    ['Personalize',[
      ['areas','calendar','Tracking areas','Workout, Routine, Body, Water, Food'],
      ['coach','coach','Coach','Suggested workouts and targets'],
      ['milestones','medal','Milestones',''],
      ['week','calendar','Workout days',''],
      ['layout','layers','Home screen','Section order and visibility'],
      ['insights','gauge','Charts','Levels, BMI, muscles and tables'],
      ['profile','person','Profile & units','']]],
    ['Data & help',[
      ['backup','download','Backup & restore','Export, import or erase data'],
      ['calc','calculator','Calculators','BMI, strength, 1RM, running, water, calories, plates'],
      ['info','gauge','About the numbers','Formulas and references']]]
  ];
  const byId = (id) => document.getElementById(id);
  function parkPreferences() {
    const page = modalSheet().querySelector('[data-settings-page]');
    if (!page) return false;
    page.hidden = true;
    byId('view-settings').append(page);
    return true;
  }
  function showSettingsPage(id) {
    if (!id) {
      if (settingsPage) closeModal();
      return;
    }
    if (id === 'week') {
      weeklyPreferences();
      return;
    }
    const page = document.querySelector('[data-settings-page="' + id + '"]');
    const title = settingsGroups.flatMap((g) => g[1]).find((g) => g[0] === id)[2];
    openModal(
      `<div class="modal-title-row"><h2>${escapeHtml(title)}</h2><button type="button" class="modal-close" data-action="close-modal">${CLOSE_ICON_SVG}</button></div>`,
    );
    settingsPage = id;
    page.hidden = false;
    modalSheet().append(page);
    if (id === 'layout') buildOrder();
    renderSettings();
    modalSheet().scrollTop = 0;
  }
  function settingsCaptions() {
    const s = state.settings;
    const w = workoutWeeks();
    byId('subtitle-week').textContent = plural(w.goal, 'day') + ' a week · ' + weekSources[workoutSource()];
    byId('subtitle-lifting').textContent = !s.trackWorkout ? 'Off' : { rpe: 'Sets rated by RPE', feel: 'Sets rated Easy, Good or Hard', off: 'Sets not rated' }[rateSets()];
    byId('subtitle-profile').textContent = [s.weightUnit, s.distanceUnit, s.lengthUnit, Units.volumeUnitLabel()].join(', ');
    // Settings for an area that is off stay out of the way; Tracking areas turns it on.
    const link = (id) => document.querySelector(`#view-settings .pref-link[data-pref="${id}"]`);
    link('lifting').hidden = !s.trackWorkout;
    link('cardio').hidden = !cardioTracked();
    link('week').hidden = !s.trackWorkout && !cardioTracked();
    const training = link('lifting').parentElement;
    training.hidden = training.previousElementSibling.hidden = link('lifting').hidden && link('cardio').hidden;
    const on = [s.trackWorkout && 'Lifting', cardioTracked() && 'Cardio', domainTracked('daily') && 'Routine', domainTracked('measurements') && 'Body',
      domainTracked('water') && 'Water', domainTracked('food') && 'Food'].filter(Boolean);
    byId('subtitle-areas').textContent = on.length ? on.join(', ') : 'Nothing tracked yet';
    byId('subtitle-coach').textContent = s.coach === false ? 'Off: just logging' : 'On';
    byId('subtitle-milestones').textContent = !s.milestones ? 'Off' : { sheet: 'Shown after a workout', note: 'A quick note after a workout', off: 'Only on the Milestones page' }[s.milestoneAfterSave];
  }
  function buildSettings() {
    const root = byId('view-settings');
    const existing = [...root.children];
    const theme = root.querySelector('.theme-card-wrap');
    const index = document.createElement('div');
    index.className = 'pref-page';
    index.dataset.settingsPage = '';
    root.append(index);
    index.append(theme.previousElementSibling, theme);
    const parts = {};
    for (const [section, groups] of settingsGroups) {
      const h = document.createElement('h2');
      h.textContent = section;
      index.append(h);
      const links = document.createElement('div');
      links.className = 'card card-list';
      index.append(links);
      for (const [id, icon, title, sub] of groups) {
        const link = document.createElement('button');
        link.className = 'pref-link';
        link.type = 'button';
        link.dataset.pref = id;
        link.innerHTML = `<span class="setting-icon">${STATIC_ICONS[icon] || itemIconSvg(icon)}</span><span>${escapeHtml(title)}<small id="subtitle-${id}">${sub}</small></span>${CHEVRON_RIGHT_SVG}`;
        links.append(link);
        link.setAttribute('aria-haspopup', 'dialog');
        if (id === 'calc') {
          link.dataset.calc = 'bmi';
          continue;
        }
        if (id === 'info') {
          byId('aboutNumbersBtn').removeAttribute('id');
          link.id = 'aboutNumbersBtn';
          continue;
        }
        link.onclick = () => showSettingsPage(id);
        if (id === 'week') continue;
        const page = document.createElement('div');
        page.className = 'pref-page';
        page.hidden = true;
        page.dataset.settingsPage = id;
        root.append(page);
        parts[id] = page;
      }
    }
    function relocate(id, ids) {
      const group = document.createElement('div');
      group.className = 'card card-list';
      parts[id].append(group);
      ids.forEach((key) => group.append((byId(key + 'Switch') || byId(key)).closest('.setting-row')));
    }
    relocate('lifting', ['trackWorkout', 'rateSets']);
    relocate('cardio', ['trackCardio']);
    relocate('areas', ['trackHabits', 'dailyWorkoutGoal', 'workoutGoalWeekly', 'trackMeasurements', 'trackWater', 'trackFood']);
    parts.areas.insertAdjacentHTML('beforeend', '<h3 class="areas-add-head">Add more</h3><div class="card card-list" id="areasAddList"></div>');
    relocate('insights', ['showChartTables']);
    // Coach: the main switch and its suggestions, shown while Coach is on. Charts: each insight by
    // area, shown while its area is on, Coach or not.
    relocate('coach', ['coach']);
    relocate('milestones', ['milestones', 'milestoneAfter']);
    const groups = (page, cls, list) => list.forEach(([name, area, keys]) => {
      const wrap = document.createElement('div');
      wrap.className = cls;
      wrap.dataset.area = area;
      wrap.innerHTML = `<h3>${name}</h3><div class="card card-list"></div>`;
      keys.forEach((key) => wrap.lastElementChild.append(byId(key + 'Switch').closest('.setting-row')));
      parts[page].append(wrap);
    });
    groups('coach', 'coach-group', [['Lifting', 'trackWorkout', ['showSuggestions']]]);
    groups('insights', 'insight-group', [['Lifting', 'trackWorkout', ['showStrengthLevel', 'showMuscleSets', 'showRecovery']], ['Cardio', 'trackCardio', ['showPaceLevel']],
      ['Body', 'trackMeasurements', ['showWeightInsights', 'showSleepInsights']], ['Food', 'trackFood', ['showMacroGuidance']]]);
    parts.coach.insertAdjacentHTML('beforeend', '<p class="muted-text coach-off-note">Off, Fit Log keeps and charts what you enter, and suggests nothing.</p><button type="button" class="btn btn-secondary btn-block" id="coachNumbersBtn">How Coach works out its numbers</button>');
    // Keep tracking switches in reach without a second navigation level.
    for (const id of ['trackCardioSwitch', 'trackWorkoutSwitch']) {
      const row = byId(id).closest('.setting-row').cloneNode(true);
      const sw = row.querySelector('.switch');
      sw.removeAttribute('id');
      sw.dataset.mirror = id;
      sw.onclick = () => byId(id).click();
      parts.areas.firstElementChild.prepend(row);
    }
    parts.areas.insertAdjacentHTML('afterbegin', '<p class="muted-text areas-lead">Turning an area off hides it. Everything you logged stays, ready for when it comes back.</p>');
    const tables = byId('showChartTablesSwitch').parentElement.firstElementChild;
    tables.className = 'setting-row-label';
    tables.innerHTML =
      '<span class="setting-icon">' +
      STATIC_ICONS.table +
      '</span><span>Tables under charts<span class="muted-text">Add a table option to each chart</span></span>';
    for (const row of root.querySelectorAll('.pref-page .setting-row.is-sub')) row.classList.remove('is-sub');
    byId('coachNumbersBtn').onclick = () => byId('aboutNumbersBtn').click();
    parts.layout.innerHTML +=
      '<p class="muted-text">Drag the handle to reorder. Hide a section without turning off tracking.</p><h3>Always first</h3><div class="card card-list"><div class="pref-link"><span class="setting-icon">' +
      STATIC_ICONS.calendar +
      '</span><span>Streak<small>Tap to see what counted</small></span></div></div><h3>Sections</h3><div class="card card-list" id="orderRows"></div><div class="btn-row"><button class="btn btn-secondary" id="resetOrder">Reset order</button><button class="btn btn-primary grow" id="saveOrder">Save layout</button></div>';
    const grip =
      '<svg width="16" height="22" viewBox="0 0 16 22" fill="currentColor" aria-hidden="true">' +
      [4, 11, 18].map((y) => `<circle cx="5" cy="${y}" r="1.7"/><circle cx="11" cy="${y}" r="1.7"/>`).join('') +
      '</svg>';
    for (const [id, k] of Object.entries(homeSwitches)) {
      const row = byId(id).closest('.setting-row');
      row.removeAttribute('data-sub-of');
      row.className = 'order-row';
      row.dataset.block = k;
      row.querySelector('.setting-row-label>span:last-child').textContent = homeBlocks[k][0];
      // Each section shows its area's icon, as on the area tabs.
      const icon = { checklist: DOMAIN_TAB_ICONS.daily, training: DOMAIN_TAB_ICONS.workout, nutrition: DOMAIN_TAB_ICONS.food, mini: DOMAIN_TAB_ICONS.water, goals: STATIC_ICONS.trophy }[k];
      const spot = row.querySelector('.setting-icon');
      if (icon && spot) { spot.removeAttribute('data-icon'); spot.innerHTML = icon; }
      row.insertAdjacentHTML(
        'afterbegin',
        `<button class="drag-home" type="button" aria-label="Move ${homeBlocks[k][0]} with up or down arrows">${grip}</button>`,
      );
      byId('orderRows').append(row);
    }
    wireOrder();
    for (const row of root.querySelectorAll('.pref-page .setting-row')) {
      const sw = row.querySelector(':scope > .switch');
      if (!sw) continue;
      row.classList.add('toggle-control');
      row.addEventListener('click', (e) => {
        if (!e.target.closest('button,input,a,select')) sw.click();
      });
    }
    const profile = byId('profileList'),
      units = byId('weightUnitSegmented').closest('.card');
    parts.profile.append(profile.previousElementSibling, profile, profile.nextElementSibling, units.previousElementSibling, units);
    const backup = byId('exportBtn').closest('.card'),
      danger = byId('eraseAllBtn').closest('.card');
    parts.backup.append(backup, danger.previousElementSibling, danger);
    for (const node of existing) if (node.parentNode === root && !node.matches('.modal-title-row')) node.remove();
  }

  function buildOrder(order = homeOrder()) {
    const rows = byId('orderRows');
    for (const k of order) rows.append(rows.querySelector('[data-block="' + k + '"]'));
  }
  function wireOrder() {
    const rows = byId('orderRows');
    const order = () => [...rows.children].map((r) => r.dataset.block);
    let drag = null;
    rows.onpointerdown = (e) => {
      const handle = e.target.closest('.drag-home');
      if (!handle || drag || e.button !== 0) return;
      const row = handle.parentElement;
      const rect = row.getBoundingClientRect();
      // Keep the actual controls in place. A non-interactive copy follows the pointer.
      const ghost = row.cloneNode(true);
      ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      ghost.classList.add('drag-copy');
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      drag = { row, origin: order(), id: e.pointerId, ghost, rect, offset: e.clientY - rect.top };
      moveCopy(e.clientY);
      rows.setPointerCapture(e.pointerId);
      row.classList.add('is-dragging');
    };
    function moveCopy(y) {
      const { ghost, rect, offset } = drag;
      const frame = {
        width: rect.width + 'px',
        height: rect.height + 'px',
        transform: 'translate(' + rect.left + 'px,' + (y - offset) + 'px)',
      };
      drag.effect?.cancel();
      drag.effect = ghost.animate([frame, frame], { duration: 1, fill: 'both' });
    }
    rows.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return;
      moveCopy(e.clientY);
      const before = [...rows.children].find((row) => {
        const r = row.getBoundingClientRect();
        return row !== drag.row && e.clientY < r.top + r.height / 2;
      });
      rows.insertBefore(drag.row, before || null);
      const bounds = modalSheet().getBoundingClientRect();
      if (e.clientY > bounds.bottom - 65) modalSheet().scrollBy(0, 12);
      if (e.clientY < bounds.top + 65) modalSheet().scrollBy(0, -12);
    };
    rows.onpointerup =
      rows.onpointercancel =
      rows.onlostpointercapture =
        (e) => {
          if (drag?.id !== e.pointerId) return;
          if (e.type === 'pointercancel') buildOrder(drag.origin);
          drag.ghost.remove();
          drag.row.classList.remove('is-dragging');
          drag = null;
        };
    rows.onkeydown = (e) => {
      const grip = e.target.closest('.drag-home');
      if (!grip || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const row = grip.parentElement;
      if (e.key === 'ArrowUp') row.previousElementSibling?.before(row);
      else row.nextElementSibling?.after(row);
      grip.focus();
    };
    byId('resetOrder').onclick = () => buildOrder(Object.keys(homeBlocks));
    byId('saveOrder').onclick = () => {
      const old = state.settings.homeOrder;
      state.settings.homeOrder = order();
      if (!save()) {
        state.settings.homeOrder = old;
        return;
      }
      applyHomeOrder();
      showSettingsPage('');
      toast('Home layout saved');
    };
  }

  function renderSettings() {
    syncSwitches();
    settingsCaptions();
    // What you track: an area's own switches show only while the area is on, and a row
    // tied to one kind of item only while such an item is active.
    document
      .querySelectorAll('[data-mirror]')
      .forEach((el) => el.setAttribute('aria-checked', byId(el.dataset.mirror).getAttribute('aria-checked')));
    document.querySelectorAll('.pref-page [data-sub-of]').forEach((row) => {
      row.hidden = !state.settings[row.dataset.subOf] || (row.dataset.needs === 'sleep' && !activeTrackers().some((t) => t.kind === 'sleep'))
        || (row.dataset.needs === 'workoutGoal' && !state.settings.dailyWorkoutGoal);
    });
    // Coach's own switches show while Coach is on, under the areas in use.
    const coachOn = state.settings.coach !== false;
    document.querySelectorAll('.coach-group').forEach((g) => {
      g.hidden = !coachOn || !state.settings[g.dataset.area] || ![...g.querySelectorAll('.setting-row')].some((r) => !r.hidden);
    });
    document.querySelectorAll('.insight-group').forEach((g) => {
      g.hidden = !state.settings[g.dataset.area] || ![...g.querySelectorAll('.setting-row')].some((r) => !r.hidden);
    });
    byId('coachNumbersBtn').hidden = !coachOn;
    document.querySelector('.coach-off-note').hidden = coachOn;
    // Tracking areas: the areas in use keep their switch; the rest are offered under "Add more".
    const areasPage = document.querySelector('[data-settings-page="areas"]');
    const off = AREAS.filter((x) => !state.settings[x.setting]);
    AREAS.forEach((x) => {
      const sw = areasPage.querySelector(`#${x.setting}Switch, [data-mirror="${x.setting}Switch"]`);
      if (sw) sw.closest('.setting-row').hidden = !state.settings[x.setting];
    });
    areasPage.querySelector('.areas-add-head').hidden = !off.length;
    const addList = byId('areasAddList');
    addList.hidden = !off.length;
    addList.innerHTML = off.map((x) => `<div class="setting-row area-add-row"><span class="setting-row-label"><span class="setting-icon">${areaIcon(x.key)}</span><span>${x.name}<span class="muted-text">${x.desc}</span></span></span>
      <button type="button" class="btn btn-secondary btn-sm" data-area-add="${x.key}">Add</button></div>`).join('');
    addList.querySelectorAll('[data-area-add]').forEach((b) => (b.onclick = () => turnAreaOn(b.dataset.areaAdd)));

    document.getElementById('distanceUnitSegmented').closest('.setting-row').hidden = !state.settings.trackCardio;
    document.getElementById('volumeUnitSegmented').closest('.setting-row').hidden = !state.settings.trackWater;
    document.querySelectorAll('#themeSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === state.settings.theme)));
    document.querySelectorAll('#weightUnitSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.unitChoice === state.settings.weightUnit)));
    document.querySelectorAll('#distanceUnitSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.unitChoice === state.settings.distanceUnit)));
    document.querySelectorAll('#lengthUnitSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.unitChoice === state.settings.lengthUnit)));
    document.querySelectorAll('#volumeUnitSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.unitChoice === state.settings.volumeUnit)));

    // Which height field shows follows the unit setting. The values are not synced
    // here: that would overwrite a height typed but not yet saved whenever another
    // Settings control re-renders this view (see syncProfileHeightInputs()).
    document.getElementById('profileHeightFieldCm').hidden = state.settings.lengthUnit !== 'cm';
    document.getElementById('profileHeightFieldFtIn').hidden = state.settings.lengthUnit === 'cm';
    document.querySelectorAll('#profileSexSegmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.sexChoice === (state.profile.sex || ''))));
    const hv = document.getElementById('profileHeightVal');
    if (!state.profile.heightCm) hv.textContent = 'Not set';
    else if (state.settings.lengthUnit === 'cm') hv.textContent = `${round(state.profile.heightCm, 1)} cm`;
    else { const { ft, inch } = cmToFtIn(state.profile.heightCm); hv.textContent = `${ft} ft ${inch} in`; }
    document.getElementById('profileAgeVal').textContent = state.profile.age != null ? String(state.profile.age) : 'Not set';
    document.getElementById('profileSexVal').textContent = state.profile.sex === 'male' ? 'Male' : state.profile.sex === 'female' ? 'Female' : 'Not set';



  }

  // Settings > About the numbers: built from FitStandards.REFERENCES so the
  // screen and the maths cannot drift apart.
  function openReferencesModal() {
    const link = (r) => (r && r.url ? `<a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(r.label)}</a>` : r ? escapeHtml(r.label) : '');
    const badge = (k) => `<span class="tag${k === 'reference' ? ' tag-good' : ''}">${k === 'reference' ? 'Published reference' : 'App assumption'}</span>`;
    const card = (r) => `
        <div class="card ref-card">
          <div class="ref-head"><h3>${escapeHtml(r.title)}</h3>${badge(r.kind)}</div>
          <p>${escapeHtml(r.summary)}</p>
          ${r.caveat ? `<p class="muted-text">${escapeHtml(r.caveat)}</p>` : ''}
          ${r.source || r.alt ? `<p class="muted-text ref-src">Source: ${[link(r.source), link(r.alt)].filter(Boolean).join(' &middot; ')}</p>` : '<p class="muted-text ref-src">No single published source.</p>'}
        </div>`;
    // A topic is in use while the feature it explains is switched on.
    const st = state.settings;
    const on = {
      sleep: st.trackMeasurements && activeTrackers().some((t) => t.kind === 'sleep'),
      weeklySets: st.trackWorkout && shown('showMuscleSets'), recovery: st.trackWorkout && shown('showRecovery'), oneRM: st.trackWorkout, nextSession: st.trackWorkout && coached('showSuggestions'),
      workoutGoal: st.trackHabits && st.dailyWorkoutGoal, muscles: st.trackWorkout && (shown('showMuscleSets') || shown('showRecovery')),
      setupGoals: st.trackWorkout && st.coach !== false, plates: st.trackWorkout, bodyTrend: st.trackMeasurements,
      liftLevels: st.trackWorkout && shown('showStrengthLevel'), runLevels: st.trackCardio && shown('showPaceLevel'),
      bmi: st.trackMeasurements && shown('showWeightInsights'), calories: st.trackFood, protein: st.trackFood, dv: st.trackFood && st.showMacroGuidance, water: st.trackWater,
    };
    const inUse = (r) => on[r.id] !== false;
    const unused = S.REFERENCES.filter((r) => !inUse(r));
    openModal(`
      <div class="modal-title-row"><h2>About the numbers</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text">Fit Log estimates are general guides, not medical advice. A published reference comes from a named source. An app assumption is a sensible default the app chose.</p>
      ${S.REFERENCES.filter(inUse).map(card).join('')}
      ${unused.length ? `<details class="item-fold is-plain"><summary><span class="fold-title">Not in use (${unused.length})</span>${CHEVRON_RIGHT_SVG}</summary>${unused.map(card).join('')}</details>` : ''}
      <p class="muted-text">Standards version ${S.version}, reviewed ${S.reviewed}.</p>
    `, { tall: true });
  }

  /* Backup validation
     The checks live in js/backup.js (FitBackup.validate). Returns an error string or null. */

  function validateBackupShape(parsed) {
    return window.FitBackup.validate(parsed, { schemaVersion: SCHEMA_VERSION, macroKeys: MACRO_KEYS, todayIso: todayISO(), strengthKeys: S.STRENGTH_KEYS, activityKeys: Object.keys(S.ACTIVITY_LEVELS), goalKeys: Object.keys(S.GOAL_ADJUST) });
  }

  function downloadJson(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking immediately can cancel the download in Safari.
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function exportBackup() {
    downloadJson(`fit-log-backup-${todayISO()}.json`, JSON.stringify(state, null, 2));
    state.settings.lastBackupAt = todayISO();
    state.settings.backupNudgeAfter = null;
    const days = state.settings.backupDays || [];
    if (!days.some((d) => d.slice(0, 7) === todayISO().slice(0, 7))) state.settings.backupDays = [...days, todayISO()];
    if (save()) renderHome();
    toast('Backup downloaded');
  }

  // Settings > Erase data. Removes the one storage key and reloads, so the app comes back
  // exactly as on a first install (the setup guide). Nothing is sent anywhere; there is no
  // other copy, which is why the dialog says so and offers a backup first.
  function eraseAllData() {
    openModal(`
      <div class="modal-title-row"><h2>Erase all data?</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text"><strong>This can&rsquo;t be reversed.</strong> Every exercise, entry, measurement, lab result, water and food log, habit, your profile and your settings will be deleted from this device, and Fit Log will start over from the setup guide.</p>
      <p class="muted-text">There is no other copy. Export a backup first if you might want your data back.</p>
      <button type="button" class="btn btn-secondary btn-block btn-icon-label" id="eraseExportBtn"><span data-icon="download"></span>Export a backup first</button>
      <div class="btn-row confirm-actions">
        <button class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button class="btn btn-danger-solid" id="eraseConfirmBtn">Erase everything</button>
      </div>
    `);
    hydrateStaticIcons();
    document.getElementById('eraseExportBtn').addEventListener('click', exportBackup);
    document.getElementById('eraseConfirmBtn').addEventListener('click', () => {
      try { localStorage.removeItem(BEFORE_UPGRADE_KEY); localStorage.removeItem(STORAGE_KEY); } catch (e) { warn('Could not erase: your browser blocked access to storage.'); return; }
      location.reload();
    });
  }

  // A real backup is well under a few MB; refuse absurd files before parsing them.
  const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
  // `fromSetup`: restoring from the first setup screen, where there is nothing to overwrite.
  function importBackup(file, fromSetup = false) {
    if (file && file.size > MAX_IMPORT_BYTES) { warn("Can't import: that file is too large to be a Fit Log backup."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        // Imported data is untrusted: check its shape in full before upgradeData() or state see it.
        const shapeError = validateBackupShape(parsed);
        if (shapeError) { warn(`Can't import: ${shapeError}`); return; }
        const restore = () => {
          // Kept so a failed write below can restore the in-memory state.
          const previousState = state;
          // Same pipeline as load(): older backups are upgraded additively, not rejected.
          try { state = upgradeData(parsed); } catch (e) { state = previousState; warn("Can't import: that backup could not be upgraded."); return; }
          if (!save()) { state = previousState; return; }
          setDrafts.clear();
          writeDrafts();
          labUI.reset();
          knownEarned = null;
          restoreSessions();
          document.getElementById('logDynamicFields').dataset.exercise = '';
          document.getElementById('logNote').value = '';
          applyTheme();
          if (fromSetup) {
            needsSetup = false;
            keepStorage();
            showAppChrome();
            switchTab('dashboard');
          }
          renderAll();
          toast('Backup imported');
        };
        if (fromSetup) restore();
        else confirmDialog('Replace all data?', 'Importing will overwrite everything currently in the app with this backup file.', 'Import', restore, { danger: true });
      } catch (e) {
        warn("That file doesn't look like a valid Fit Log backup.");
      }
    };
    reader.onerror = () => warn('Could not read that file.');
    reader.readAsText(file);
  }

  /* First-run setup wizard
     Shown once, only when there is no saved data (see load()). It builds a starting state like
     defaultData(), tailored to the answers; anything skipped can be added later in Manage or
     Settings. */

  // The step list is computed from the Interests answers (setupStepSequence()),
  // so `setupStepIndex` indexes whatever that sequence currently is. Turning an
  // interest off removes its step.
  // A fresh set of answers. The same shape serves the setup wizard and the sheet that sets up one
  // area later (openAreaSheet), which fills it from what the app already knows.
  function newSetupAnswers() {
    return {
      // What this install tracks (see renderSetupStepInterests); nothing starts ticked.
      interests: { lifting: false, running: false, habits: false, bodyweight: false, water: false, food: false },
      // Coach me or Just log (renderSetupStepHelp). Coach adds the questions its suggestions need.
      coach: true,
      // How the calorie target is set: 'calc' | 'manual' | 'none'.
      calorieMode: 'none', calorieManual: '', calorieGoal: 'maintain', commonFoods: true, macros: null,
      heightFt: '', heightIn: '', heightCm: '',
      weight: '', age: '', sex: '',
      // Which card first asked each personal answer ('profile' when it came from the app), and the
      // card whose Change reopened them.
      askedOn: {}, profileEdit: null,
      // Body: what to track, and an optional target weight. '' = none.
      trackWeight: true, trackSleep: false, bodyParts: false, bodyLabs: false, weightGoalValue: '',
      // Habits ticked on the Routine card (catalog ids), custom ones typed in, and whether the full list is open.
      habits: {}, habitsAll: false, customHabits: [], habitForm: null,
      // Goals ticked on the Lifting and Routine cards: id -> { on, mode: 'fixed'|'standard', tier, text }.
      // `text` is what the goal box holds once edited; null means the typical goal, untouched.
      liftGoals: {}, customGoals: [], goalForm: null, experience: 'new', goalsOpen: false,
      // Workout days a week, kept as the Workout streak's target (settings.weekTarget).
      workoutDays: '3',
      // Cardio goals ticked on the Cardio card: id -> { on, type: 'distance'|'pace'|'both', dist, min, sec }
      // (each null until edited).
      cardioGoals: {},
      // Water: 'calc' | 'manual' | 'none', the activity level, the goal box once edited (null = the
      // guide's number), and the cup the Home + button adds.
      waterMode: 'calc', waterActivity: 'moderate', waterText: null, waterCup: 'glass', waterCupText: '',
    };
  }
  let setupStepIndex = 0;
  let setupAnswers = newSetupAnswers();
  // Set while one area's card is open in a sheet (openAreaSheet) rather than in the wizard.
  let setupCardKey = null;

  // The areas, in the order their cards come. `interest` is the setup answer, `setting` the switch.
  const AREAS = [
    { key: 'lifting', interest: 'lifting', setting: 'trackWorkout', name: 'Lifting', desc: 'Sets, reps, weight and personal bests' },
    { key: 'cardio', interest: 'running', setting: 'trackCardio', name: 'Cardio', desc: 'Running, walking, cycling, swimming' },
    { key: 'body', interest: 'bodyweight', setting: 'trackMeasurements', name: 'Body', desc: 'Weight, sleep and other measurements' },
    { key: 'water', interest: 'water', setting: 'trackWater', name: 'Water', desc: 'Glasses and bottles against a daily goal' },
    { key: 'food', interest: 'food', setting: 'trackFood', name: 'Food', desc: 'Calories and macros, common foods ready' },
    { key: 'habits', interest: 'habits', setting: 'trackHabits', name: 'Routine', desc: 'Habits, stretching, daily push-ups' },
  ];
  const areaByKey = (k) => AREAS.find((x) => x.key === k);
  const areaIcon = (k) => ({ lifting: DOMAIN_TAB_ICONS.workout, cardio: STATIC_ICONS.footprints, body: DOMAIN_TAB_ICONS.measurements,
    water: DOMAIN_TAB_ICONS.water, food: DOMAIN_TAB_ICONS.food, habits: STATIC_ICONS.daily })[k];

  // Recomputed on every render: the two opening screens, one card per area picked, then Ready.
  function setupStepSequence() {
    const i = setupAnswers.interests;
    return ['interests', 'help', ...AREAS.filter((x) => i[x.interest]).map((x) => x.key), 'ready'];
  }
  const currentSetupKey = () => setupCardKey || setupStepSequence()[setupStepIndex];
  const SETUP_STEP_LEADS = {
    interests: () => "Free, with no account, and everything stays on this phone. Pick what you'll use: each one gets a short setup next, and anything left off can be added later.",
    help: () => 'Either way, everything you log is kept and charted. You can switch any time in Settings, Coach.',
    lifting: () => (setupAnswers.coach ? 'Every exercise is ready to log. Coach needs a few answers to pick your starting weights.' : 'Every exercise is ready to log. Nothing is needed first.'),
    cardio: () => 'Every cardio activity is ready to log. Tick one only if you want a distance or pace goal for it.',
    body: () => 'Pick what to track. Anything left off can be added later in Manage.',
    water: () => 'A daily goal, and the cup you reach for most.',
    food: () => 'A daily calorie target and what to track. All of it can be changed in Manage, Food.',
    habits: () => 'Anything you want to check off and keep consistent. Tap to add, or add your own.',
    ready: () => 'Add more areas or change any answer later in Settings, Tracking areas.',
  };
  const SETUP_STEP_TITLES = { interests: 'What do you want to track?', help: 'How much help do you want?', lifting: 'Lifting', cardio: 'Cardio', body: 'Body', water: 'Water', food: 'Food', habits: 'Routine', ready: 'All set' };
  // The picture beside each step's title.
  const SETUP_STEP_ICONS = {
    get interests() { return itemIconSvg('target'); }, get help() { return STATIC_ICONS.coach; },
    get lifting() { return itemIconSvg('dumbbell'); }, get cardio() { return itemIconSvg('sport-shoe'); },
    get body() { return itemIconSvg('ruler'); }, get food() { return itemIconSvg('apple'); }, get water() { return itemIconSvg('droplets'); },
    get habits() { return STATIC_ICONS.habits; }, get ready() { return CHECK_ICON_SVG; },
  };

  // The topbar normally carries its own iOS safe-area padding (a sticky element
  // must). Screens that hide it (setup wizard, recovery screen) use the
  // `#app.no-topbar` CSS rule, toggled by these helpers.
  function hideAppChrome() {
    document.getElementById('topbar').hidden = true;
    document.getElementById('tabbar').hidden = true;
    document.getElementById('app').classList.add('no-topbar');
  }
  function showAppChrome() {
    document.getElementById('topbar').hidden = false;
    document.getElementById('tabbar').hidden = false;
    document.getElementById('app').classList.remove('no-topbar');
  }

  function startSetupWizard() {
    setupStepIndex = 0;
    if (!byId('view-setup').contains(byId('setupContent'))) byId('view-setup').insertBefore(setupContentHost(), byId('setupHomePreview'));
    new MutationObserver(() => { if (needsSetup) refreshSetupSummary(); }).observe(document.getElementById('setupContent'), { childList: true, subtree: true });
    hideAppChrome();
    switchTab('setup');
    renderSetupStep();
  }

  // On/off switch markup for rows built in JS; `attrs` is the id or data-* hook.
  function switchHtml(attrs, label, on) {
    return `<button type="button" class="switch" ${attrs} role="switch" aria-checked="${!!on}" aria-label="${label}"><span class="switch-track"><span class="switch-thumb"></span></span></button>`;
  }
  const isOn = (el) => el.getAttribute('aria-checked') === 'true';

  // Every wizard toggle re-renders its whole step, since flipping one shows or hides fields below it.
  function setupBoolRowHtml(id, label, checked) {
    return `<div class="setting-row"><span>${label}</span>${switchHtml(`id="${id}"`, label, checked)}</div>`;
  }
  function wireSetupBoolRow(id, onChange) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => onChange(!isOn(el)));
  }

  function renderSetupStep() {
    const seq = setupStepSequence();
    if (setupStepIndex >= seq.length) setupStepIndex = seq.length - 1;
    const key = seq[setupStepIndex];
    const areas = seq.filter((k) => areaByKey(k));
    document.getElementById('setupProgress').innerHTML = seq.map((_, i) => `<i class="${i <= setupStepIndex ? 'on' : ''}"></i>`).join('');
    document.getElementById('setupKicker').textContent = setupStepIndex === 0 ? 'Welcome to Fit Log'
      : key === 'ready' ? 'Ready' : areaByKey(key) ? `${SETUP_STEP_TITLES[key]} · ${areas.indexOf(key) + 1} of ${areas.length}` : `Step ${setupStepIndex + 1} of ${seq.length}`;
    document.getElementById('setupStepLabel').textContent = SETUP_STEP_TITLES[key];
    document.getElementById('setupLead').textContent = SETUP_STEP_LEADS[key]();
    document.getElementById('setupBackBtn').hidden = setupStepIndex === 0;
    document.getElementById('setupRestoreBtn').hidden = setupStepIndex !== 0;
    document.getElementById('setupNextBtn').textContent = key === 'ready' ? 'Open Fit Log' : 'Continue';
    document.getElementById('setupSkipBtn').hidden = true;
    const hero = document.getElementById('setupHero');
    hero.classList.toggle('is-coach', key === 'help');
    hero.innerHTML = SETUP_STEP_ICONS[key] || '';
    window.scrollTo(0, 0);
    renderSetupCard(key);
    refreshSetupSummary();
  }
  function renderSetupCard(key) {
    ({ interests: renderSetupStepInterests, help: renderSetupStepHelp, lifting: renderSetupStepLifting, cardio: renderSetupStepCardio,
      body: renderSetupStepBody, water: renderSetupStepWater, food: renderSetupStepFood, habits: renderSetupStepHabits, ready: renderSetupStepReady })[key]();
  }

  // Independent on/off tiles: any combination is valid, including none. Tapping
  // one flips its answer and re-renders this step; the step sequence updates when
  // Next/Back leaves it.
  function interestTileHtml(key, icon, label, on, desc) {
    return `<button type="button" class="setup-tile${on ? ' is-on' : ''}" data-interest="${key}" aria-pressed="${on}">
      <span class="setup-tile-ico">${icon}</span>
      <span class="setup-tile-name">${label}</span>
      <span class="setup-tile-desc">${desc}</span>
      <span class="setup-tile-check" aria-hidden="true">${on ? CHECK_ICON_SVG : ''}</span>
    </button>`;
  }
  function renderSetupStepInterests() {
    const i = setupAnswers.interests;
    const system = setupUnitSystem();
    document.getElementById('setupContent').innerHTML = `
      <div class="setup-tiles">
        ${interestTileHtml('lifting', DOMAIN_TAB_ICONS.workout, 'Lifting', i.lifting, 'Sets, reps, weight and personal bests')}
        ${interestTileHtml('running', STATIC_ICONS.footprints, 'Cardio', i.running, 'Running, walking, cycling, with distance and pace goals')}
        ${interestTileHtml('habits', STATIC_ICONS.daily, 'Routine', i.habits, 'Supplements, stretching, daily push-ups, any habit')}
        ${interestTileHtml('food', DOMAIN_TAB_ICONS.food, 'Food', i.food, 'Calories and macros, common foods ready')}
        ${interestTileHtml('water', DOMAIN_TAB_ICONS.water, 'Water', i.water, 'Glasses and bottles against a daily goal')}
        ${interestTileHtml('bodyweight', DOMAIN_TAB_ICONS.measurements, 'Body', i.bodyweight, 'Weight, sleep and other measurements')}
      </div>
      <div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('ruler', true)}<span class="lbl">Units</span></span></div>
        <div class="segmented segmented-fill" id="setupUnitSeg" role="radiogroup" aria-label="Units">
          <button type="button" role="radio" data-system="us" aria-checked="${system === 'us'}">US (lb, mi)</button>
          <button type="button" role="radio" data-system="metric" aria-checked="${system === 'metric'}">Metric (kg, km)</button>
        </div>
      </div>`;
    document.querySelectorAll('#setupContent [data-interest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.interest;
        setupAnswers.interests[key] = !setupAnswers.interests[key];
        renderSetupStepInterests();
      });
    });
    document.querySelectorAll('#setupUnitSeg button').forEach((b) => b.addEventListener('click', () => { setSetupUnitSystem(b.dataset.system); renderSetupStepInterests(); }));
  }
  const uiIconInfo = () => lucide('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>');

  // US and Metric each set all four display units at once; Settings still lets them be mixed.
  const SETUP_UNIT_SYSTEMS = {
    us: { weightUnit: 'lb', distanceUnit: 'mi', lengthUnit: 'in', volumeUnit: 'flOz' },
    metric: { weightUnit: 'kg', distanceUnit: 'km', lengthUnit: 'cm', volumeUnit: 'mL' },
  };
  const setupUnitSystem = () => (state.settings.weightUnit === 'kg' && state.settings.lengthUnit === 'cm' ? 'metric' : 'us');

  // Switching system carries any weight and height already typed across, so nothing is lost.
  function setSetupUnitSystem(system) {
    const a = setupAnswers;
    // The exact stored value is remembered next to the text it produced, so switching back
    // and forth does not wear 178 lb down to 177.9 through rounding.
    const w = parseFloat(a.weight);
    const weightLb = a.weight === a.weightShown && a.weightCanon != null ? a.weightCanon : (w > 0 ? Units.displayToLb(w) : null);
    const heightKey = `${a.heightCm}|${a.heightFt}|${a.heightIn}`;
    const heightCm = heightKey === a.heightShown && a.heightCanon != null ? a.heightCanon : heightCmFromSetup();
    // Goal boxes already edited are carried across in pounds; untouched ones simply follow the new unit.
    const carryLb = (text) => (parseFloat(text) > 0 ? Units.displayToLb(parseFloat(text)) : null);
    const lbGoals = SETUP_LIFTS.filter(isWeightGoal).map((d) => [a.liftGoals[d.id], a.liftGoals[d.id] && a.liftGoals[d.id].text != null ? carryLb(a.liftGoals[d.id].text) : null]);
    const lbCustom = a.customGoals.filter((c) => c.kind === 'weight').map((c) => [c, carryLb(c.text)]);
    const waterMl = a.waterText != null && parseFloat(a.waterText) > 0 ? Units.displayToMl(parseFloat(a.waterText)) : null;
    const wGoal = carryLb(a.weightGoalValue);
    Object.assign(state.settings, SETUP_UNIT_SYSTEMS[system]);
    lbGoals.forEach(([g, lb]) => { if (g && lb != null) g.text = String(round(Units.lbToDisplay(lb), 1)); });
    lbCustom.forEach(([c, lb]) => { if (lb != null) c.text = String(round(Units.lbToDisplay(lb), 1)); });
    if (waterMl != null) a.waterText = String(round(Units.mlToDisplay(waterMl), 0));
    if (wGoal != null) a.weightGoalValue = String(round(Units.lbToDisplay(wGoal), 1));
    Object.values(a.cardioGoals).forEach((g) => { g.dist = null; g.min = null; g.sec = null; });
    if (weightLb != null) a.weight = String(round(Units.lbToDisplay(weightLb), 1));
    a.heightCm = ''; a.heightFt = ''; a.heightIn = '';
    if (heightCm != null) {
      if (system === 'metric') a.heightCm = String(Math.round(heightCm));
      else { const totalIn = Math.round(Units.cmToDisplay(heightCm)); a.heightFt = String(Math.floor(totalIn / 12)); a.heightIn = String(totalIn % 12); }
    }
    a.weightCanon = weightLb; a.weightShown = a.weight;
    a.heightCanon = heightCm; a.heightShown = `${a.heightCm}|${a.heightFt}|${a.heightIn}`;
  }

  /* Personal answers
     Weight, height, age and sex are asked in the first card that uses them, then shown as a
     line with Change on the cards after it. All of them are optional. */
  const PROFILE_LABELS = { weight: 'Weight', height: 'Height', age: 'Age', sex: 'Sex' };
  function setupProfileKnown(k) {
    const a = setupAnswers;
    if (k === 'weight') return parseFloat(a.weight) > 0;
    if (k === 'height') return !!heightCmFromSetup();
    if (k === 'age') return parseInt(a.age, 10) > 0;
    return !!a.sex;
  }
  function setupProfileText(k) {
    const a = setupAnswers;
    if (k === 'weight') return `${a.weight} ${Units.weightUnitLabel()}`;
    if (k === 'height') return state.settings.lengthUnit === 'cm' ? `${a.heightCm} cm` : `${a.heightFt || 0} ft ${a.heightIn || 0} in`;
    if (k === 'age') return a.age;
    return a.sex === 'male' ? 'Male' : 'Female';
  }
  // The fields this card needs that are still open, or the answers it borrows from earlier cards.
  function setupProfileHtml(needs) {
    const a = setupAnswers; const key = currentSetupKey();
    const open = needs.filter((k) => !setupProfileKnown(k) || a.askedOn[k] === key || a.profileEdit === key);
    open.forEach((k) => { if (!a.askedOn[k] || a.profileEdit === key) a.askedOn[k] = key; });
    const known = needs.filter((k) => !open.includes(k));
    const cm = state.settings.lengthUnit === 'cm';
    const field = (id, value, suffix, label, extra) => `<div class="input-unit"><input type="number" ${extra} id="${id}" value="${escapeHtml(value)}" aria-label="${label}" /><span class="u">${suffix}</span></div>`;
    const html = {
      weight: () => field('setupWeight', a.weight, Units.weightUnitLabel(), `Body weight in ${Units.weightUnitLabel()}`, 'step="any" min="0" inputmode="decimal"'),
      height: () => (cm ? field('setupHeightCm', a.heightCm, 'cm', 'Height in centimeters', 'step="any" min="50" max="272" inputmode="decimal"')
        : `<div class="input-pair">${field('setupHeightFt', a.heightFt, 'ft', 'Height, feet', 'step="1" min="0" max="8" inputmode="numeric"')}${field('setupHeightIn', a.heightIn, 'in', 'Height, inches', 'step="1" min="0" max="11" inputmode="numeric"')}</div>`),
      age: () => field('setupAge', a.age, 'age', 'Age in years', 'step="1" min="1" max="120" inputmode="numeric"'),
      sex: () => `<div class="segmented segmented-fill" id="setupSexSegmented" role="radiogroup" aria-label="Sex">
          <button type="button" data-sex-choice="male" role="radio" aria-checked="${a.sex === 'male'}">Male</button>
          <button type="button" data-sex-choice="female" role="radio" aria-checked="${a.sex === 'female'}">Female</button></div>`,
    };
    const labelled = (k) => `<span class="lbl">${PROFILE_LABELS[k]}</span>${html[k]()}`;
    const fields = open.length === 2 && open.includes('weight') && open.includes('sex')
      ? `<div class="input-pair">${html.weight()}${html.sex()}</div>`
      : open.map((k) => (open.length > 1 ? labelled(k) : html[k]())).join('');
    const from = (k) => (a.askedOn[k] === 'profile' ? 'your profile' : SETUP_STEP_TITLES[a.askedOn[k]] || 'earlier');
    const sources = [...new Set(known.map(from))];
    const line = known.length ? `<div class="from"><span>${known.map((k) => `${PROFILE_LABELS[k]} <b>${escapeHtml(setupProfileText(k))}</b>`).join(' · ')} from ${escapeHtml(sources.join(' and '))}</span>
      <button type="button" class="link-btn" data-profile-edit>Change</button></div>` : '';
    return fields + line;
  }
  function wireSetupProfile(rerender) {
    const host = byId('setupContent');
    host.querySelectorAll('#setupSexSegmented button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); setupAnswers.sex = b.dataset.sexChoice; rerender();
    }));
    host.querySelector('[data-profile-edit]')?.addEventListener('click', () => { captureSetupStep(); setupAnswers.profileEdit = currentSetupKey(); rerender(); });
    host.querySelectorAll('#setupWeight, #setupHeightCm, #setupHeightFt, #setupHeightIn, #setupAge').forEach((el) => el.addEventListener('change', () => {
      captureSetupStep();
      // Redrawn once the tap that left this box has landed, then the box it landed in gets its
      // focus back, so moving on to the next box keeps typing there.
      setTimeout(() => {
        if (!el.isConnected) return;
        const at = document.activeElement?.matches?.('#setupContent input') ? document.activeElement.id : null;
        captureSetupStep();
        rerender();
        if (at) byId(at)?.focus({ preventScroll: true });
      }, 0);
    }));
  }

  // Coach me or Just log: the one choice that decides what the area cards ask.
  function renderSetupStepHelp() {
    const a = setupAnswers;
    const opt = (coach, icon, title, body) => `<button type="button" class="help-opt${a.coach === coach ? ' is-on' : ''}" data-help="${coach ? 'coach' : 'log'}" role="radio" aria-checked="${a.coach === coach}">
        ${icon}<span><span class="t">${title}</span>${body}</span><span class="help-radio" aria-hidden="true"></span></button>`;
    byId('setupContent').innerHTML = `<div class="help-opts" role="radiogroup" aria-label="How much help">
        ${opt(false, `<span class="help-ico">${uiIcon('pencil')}</span>`, 'Just log', '<span class="d">You type your own goals and weights. Fit Log saves them, charts them with your levels and BMI, and keeps your streak. No suggestions.</span>')}
        ${opt(true, coachMarkHtml('lg'), 'Coach me', `<span class="d">Coach suggests numbers from what you log:</span>
          <ul><li>Starting weights, then the next weight for each lift</li><li>Goals that fit your size and experience</li><li>Water and calorie targets from a calculator</li><li>A weekly guide of 10 sets per muscle</li></ul>`)}
      </div>
      <div class="note-box">${uiIconInfo()}<span>Coach works only from what you enter and log, on this phone.</span></div>`;
    byId('setupContent').querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', () => { a.coach = b.dataset.help === 'coach'; renderSetupStepHelp(); }));
  }

  // Body: what to track, today's and target weight, and height and age for BMI.
  const BODY_PICKS = [
    ['trackWeight', 'scale', 'Weight', 'Weigh-ins with a weekly trend'],
    ['trackSleep', 'moon', 'Sleep', 'Hours and how well you slept'],
    ['bodyParts', 'ruler', 'Measurements', 'Waist, chest, arms and more'],
    ['bodyLabs', 'flask-conical', 'Lab results', "From a blood test, with the report's ranges"],
  ];
  function renderSetupStepBody() {
    const a = setupAnswers;
    byId('setupContent').innerHTML = `
      <div class="card pick-wrap">${BODY_PICKS.map(([k, icon, name, d]) => pickRowHtml(`data-body-pick="${k}"`, icon, name, escapeHtml(d), !!a[k])).join('')}</div>
      ${a.trackWeight ? `<div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('scale', true)}<span class="lbl">Weight</span></span></div>
        ${setupProfileHtml(['weight'])}
        <span class="lbl">Target (optional)</span>
        <div class="input-unit"><input type="number" step="any" min="0" inputmode="decimal" id="setupWeightGoal" value="${escapeHtml(a.weightGoalValue)}" aria-label="Target weight in ${Units.weightUnitLabel()}" /><span class="u">${Units.weightUnitLabel()}</span></div>
      </div>` : ''}
      ${a.trackWeight ? `<div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('standing', true)}<span class="lbl">For BMI</span></span></div>
        ${setupProfileHtml(['height', 'age'])}
        <div class="why">${uiIconInfo()}<span>With your height, Body shows your BMI. Age is optional: without it, the adult ranges are used.</span></div>
      </div>` : ''}`;
    byId('setupContent').querySelectorAll('[data-body-pick]').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a[b.dataset.bodyPick] = !a[b.dataset.bodyPick]; renderSetupStepBody();
    }));
    wireSetupProfile(renderSetupStepBody);
  }

  // The last screen: what Home will show, what Coach does first, and the first steps waiting.
  function renderSetupStepReady() {
    const a = setupAnswers; const i = a.interests;
    const first = [
      (i.lifting || i.running) && (i.lifting ? 'Log your first workout' : 'Log your first run or ride'),
      i.habits && 'Add a habit, stretches or a daily target',
      i.bodyweight && (a.trackWeight ? "Log today's weight" : a.trackSleep ? "Log last night's sleep" : 'Log your first measurement'),
      i.water && 'Log a glass of water',
      i.food && 'Log something you ate',
    ].filter(Boolean);
    const coachLine = i.lifting ? 'Your first lifts each get a starting weight. After that, every session sets the next one.'
      : i.water || i.food ? 'Your targets come from your answers, and change as your weight does.'
        : 'Coach adds targets and a weekly guide as you log.';
    byId('setupContent').innerHTML = `${setupHomePreviewHtml()}
      ${a.coach ? coachNoteHtml('Coach is on', escapeHtml(coachLine)) : ''}
      ${first.length ? `<div class="card pad setup-card"><span class="lbl">First steps on Home</span>
        ${first.map((t) => `<div class="gs-step is-static"><span class="daily-cb" aria-hidden="true"></span><span class="grow">${t}</span></div>`).join('')}</div>` : ''}`;
  }

  // Wizard last step: the habits catalog, with the five suggested ones up front and the rest
  // behind "Browse all", then a summary of what Home will show.
  const REPEAT_LABELS = { daily: 'Daily', 'every-other': 'Every other day', weekly: 'Weekly' };
  function setupHomePreviewHtml() {
    const a = setupAnswers; const i = a.interests;
    const chips = [];
    const nHabits = Object.keys(a.habits).filter((k) => a.habits[k]).length + a.customHabits.length;
    const nGoals = (i.lifting ? setupLiftGoalCount() : 0) + (i.running ? setupCardioGoalCount() : 0);
    if (i.lifting || i.running) chips.push(i.lifting ? `Workout · ${a.workoutDays} days a week` : 'Workout');
    if (i.habits) chips.push(nHabits ? `Routine · ${plural(nHabits, 'habit')}` : 'Routine');
    if (nGoals) chips.push(`Goals · ${nGoals}`);
    if (i.food) {
      const kcal = a.calorieMode === 'manual' ? Math.round(parseFloat(a.calorieManual)) : a.calorieMode === 'calc' ? (setupCalcPreview() || {}).calories : null;
      chips.push(kcal > 0 ? `Food · ${kcal.toLocaleString()} cal` : 'Food');
    }
    if (i.water) chips.push(setupWaterMl() == null ? 'Water · no daily goal' : `Water · ${fmtWaterAmount(setupWaterMl())}`);
    if (i.bodyweight) chips.push(...[a.trackWeight && (a.weightGoalValue !== '' ? 'Weight · target set' : 'Weight'), a.trackSleep && 'Sleep', a.bodyParts && 'Measurements'].filter(Boolean));
    const off = AREAS.filter((x) => !i[x.interest]).map((x) => x.name);
    return `<div class="card pad setup-card">
      <div class="setup-card-head setup-ready-head"><span class="tag tag-good">Ready</span><b>Here is what Home will show</b></div>
      <div class="mini-chips">${chips.map((c) => `<span>${escapeHtml(c)}</span>`).join('')}</div>
      ${off.length ? `<div class="muted-text">${off.join(', ').replace(/, ([^,]*)$/, ' and $1')} ${off.length === 1 ? 'stays' : 'stay'} hidden until you add ${off.length === 1 ? 'it' : 'them'}.</div>` : ''}
    </div>`;
  }
  // Ready is its own screen now, so the old summary box under the last step stays empty.
  function refreshSetupSummary() {
    const box = document.getElementById('setupHomePreview');
    box.hidden = true;
    box.innerHTML = '';
  }

  function renderSetupStepHabits() {
    const a = setupAnswers;
    const all = CATALOG.habits;
    const shown = a.habitsAll ? all : all.filter((h) => h.suggested);
    const form = a.habitForm;
    document.getElementById('setupContent').innerHTML = `
      <div class="card pick-wrap">
        ${a.customHabits.map((c) => `
        <div class="pick-row is-static">
          ${itemIconHtml('standing')}
          <span class="grow"><span class="pick-name"><span class="t">${escapeHtml(c.name)}</span><span class="tag">${REPEAT_LABELS[c.repeat] || 'Daily'}</span></span><span class="d">Your own habit</span></span>
          <button type="button" class="btn btn-ghost btn-sm" data-habit-remove="${c.id}" aria-label="Remove ${escapeHtml(c.name)}">Remove</button>
        </div>`).join('')}
        ${shown.map((h) => pickRowHtml(`data-habit="${h.id}"`, ITEM_ICONS[h.icon] ? h.icon : 'standing', h.name, escapeHtml(h.note), a.habits[h.id], REPEAT_LABELS[h.repeat] || 'Daily')).join('')}
        ${a.habitsAll ? '' : `<button type="button" class="pick-row pick-more" id="setupHabitsMore"><span>Browse all ${all.length} habits</span><span aria-hidden="true">›</span></button>`}
      </div>
      ${form ? `<div class="card pad setup-card" id="setupHabitForm">
        <div class="setup-card-head"><span class="lbl">Add your own habit</span></div>
        <label class="field"><span class="field-label">Name</span><input type="text" id="habitFormName" maxlength="60" placeholder="e.g. Take vitamin D" value="${escapeHtml(form.name)}" /></label>
        ${setupSegHtml('data-habit-repeat', 'How often', [['daily', 'Daily'], ['every-other', 'Every other day'], ['weekly', 'Weekly']], form.repeat)}
        ${form.error ? `<p class="setup-error" role="alert">${escapeHtml(form.error)}</p>` : ''}
        <div class="setup-actions-row"><button type="button" class="btn btn-primary" id="habitFormAdd">Add habit</button><button type="button" class="btn btn-ghost" id="habitFormCancel">Cancel</button></div>
      </div>` : `<button type="button" class="btn btn-secondary btn-block" id="setupHabitAdd">${uiIcon('plus')} Add your own habit</button>`}
      <span class="lbl">Daily targets</span>
      <div class="card pick-wrap">${SETUP_LIFTS.filter((d) => !isWeightGoal(d)).map(setupGoalRowHtml).join('')}</div>
      <div class="note-box">${uiIconInfo()}<span>${a.coach ? 'Typical numbers follow your experience; change any of them.' : 'Tick one and type your own number.'} A daily total counts every set you log that day.</span></div>
`;
    wireSetupGoalRows(renderSetupStepHabits);
    document.querySelectorAll('#setupContent [data-habit]').forEach((b) => b.addEventListener('click', () => {
      a.habits[b.dataset.habit] = !a.habits[b.dataset.habit];
      b.setAttribute('aria-pressed', String(!!a.habits[b.dataset.habit]));
      b.querySelector('.pick-cb').innerHTML = a.habits[b.dataset.habit] ? CHECK_ICON_SVG : '';
      refreshSetupSummary();
    }));
    const more = document.getElementById('setupHabitsMore');
    if (more) more.addEventListener('click', () => { captureSetupStep(); a.habitsAll = true; renderSetupStepHabits(); });
    document.querySelectorAll('#setupContent [data-habit-remove]').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.customHabits = a.customHabits.filter((c) => c.id !== b.dataset.habitRemove); renderSetupStepHabits();
    }));
    const add = document.getElementById('setupHabitAdd');
    if (add) add.addEventListener('click', () => { a.habitForm = { name: '', repeat: 'daily', error: '' }; renderSetupStepHabits(); document.getElementById('habitFormName').focus(); });
    document.querySelectorAll('#setupContent [data-habit-repeat] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.habitForm.repeat = b.dataset.choice; renderSetupStepHabits();
    }));
    const cancel = document.getElementById('habitFormCancel');
    if (cancel) cancel.addEventListener('click', () => { a.habitForm = null; renderSetupStepHabits(); });
    const addBtn = document.getElementById('habitFormAdd');
    if (addBtn) addBtn.addEventListener('click', () => {
      captureSetupStep();
      const name = a.habitForm.name.trim();
      if (!name) { a.habitForm.error = 'Give the habit a name.'; renderSetupStepHabits(); return; }
      a.customHabits.push({ id: genId('habit'), name, repeat: a.habitForm.repeat });
      a.habitForm = null; renderSetupStepHabits();
    });
  }

  /* Goal pickers: Lifting, Cardio
     Typical goals offered at setup. Names, icons and kinds come from the catalog movement (`mv`).
     Weights are pounds, rep goals are a count for the day, and the plank is seconds held. */
  // Each goal has a typical value for someone new, with some experience, and experienced; the
  // step's Experience switch picks which one shows.
  const LIFT_LEVELS = [['new', 'New'], ['some', 'Some'], ['experienced', 'Experienced']];
  const LIFT_LEVEL_HINTS = [
    'Lifting regularly for under 6 months, or starting out. Suggested goals and the first workouts start easy.',
    'About 6 months to 2 years of regular lifting.',
    '2 years or more of regular lifting.',
  ];
  const liftLevel = () => Math.max(0, LIFT_LEVELS.findIndex(([k]) => k === setupAnswers.experience));
  // The typical numbers live in S.SETUP_GOALS, so About the numbers lists the same ones.
  const SETUP_LIFTS = [
    { id: 'bench', mv: 'cat_mv_bench_press', lift: 'bench' },
    { id: 'squat', mv: 'cat_mv_squat', lift: 'squat' },
    { id: 'deadlift', mv: 'cat_mv_deadlift', lift: 'deadlift' },
    { id: 'ohp', mv: 'cat_mv_ohp', lift: 'shoulder-press' },
    { id: 'pushups', mv: 'cat_mv_pushups', notes: 'in a day' },
    { id: 'pullups', mv: 'cat_mv_pullups', notes: 'in a day' },
    { id: 'bwsquats', mv: 'cat_mv_bw_squats', notes: 'in a day' },
    { id: 'dips', mv: 'cat_mv_dips', notes: 'in a day' },
    { id: 'plank', mv: 'cat_mv_plank', notes: 'held at once' },
  ].map((def) => Object.defineProperties(def, {
    typical: { get: () => setupTypical(def), enumerable: true },
    note: { get: () => (def.lift ? plateNote(setupTypical(def)) : def.notes), enumerable: true },
  }));
  // Barbell goals for metric setups, on 2.5 kg steps rather than converted pounds.
  const SETUP_GOALS_KG = { bench: [40, 60, 100], squat: [60, 80, 140], deadlift: [60, 100, 180], ohp: [30, 40, 60] };
  // The suggested goal in pounds. With body weight and sex it is the strength standard for the
  // chosen experience; without them, the typical number for the unit system.
  function setupTypical(def) {
    const level = liftLevel();
    if (!def.lift) return S.SETUP_GOALS[def.id][level];
    const metric = Units.weightUnitLabel() === 'kg';
    const w = parseFloat(setupAnswers.weight);
    const fitted = w > 0 && setupAnswers.sex ? computeStandardGoal(def.lift, EXPERIENCE_TIER[setupAnswers.experience], Units.displayToLb(w), setupAnswers.sex) : null;
    if (fitted) return metric ? Units.displayToLb(Math.round(Units.lbToDisplay(fitted) / 2.5) * 2.5) : fitted;
    return metric ? Units.displayToLb(SETUP_GOALS_KG[def.id][level]) : S.SETUP_GOALS[def.id][level];
  }
  const setupFitted = () => parseFloat(setupAnswers.weight) > 0 && !!setupAnswers.sex;
  // What a barbell weight looks like on the bar: 45 lb plates on a 45 lb bar, or 20 kg plates
  // on a 20 kg bar.
  function plateNote(lb) {
    const metric = Units.weightUnitLabel() === 'kg';
    const unit = metric ? 'kg' : 'lb';
    const total = metric ? Math.round(Units.lbToDisplay(lb) / 2.5) * 2.5 : lb;
    const bar = metric ? 20 : 45;
    const side = (total - bar) / 2;
    if (side <= 0) return 'the empty bar';
    const n = Math.floor(side / bar + 1e-9);
    const rest = round(side - n * bar, 2);
    const plates = n ? `${['one', 'two', 'three', 'four', 'five', 'six'][n - 1] || n} ${metric ? '20 kg ' : ''}plate${n > 1 ? 's' : ''}` : '';
    if (!n) return `the bar and ${rest} ${unit} a side`;
    return `${plates}${rest ? ` and ${rest} ${unit}` : ''} a side`;
  }
  // Distance in miles, pace in seconds per mile.
  const SETUP_CARDIO = [
    { id: 'running', mv: 'cat_mv_running', dist: 3.1, pace: 600, km: 5, perKm: 360 },
    { id: 'walking', mv: 'cat_mv_walking', dist: 3, pace: 900, km: 5, perKm: 570 },
    { id: 'cycling', mv: 'cat_mv_cycling', dist: 15, pace: 240, km: 25, perKm: 150 },
    { id: 'hiking', mv: 'cat_mv_hiking', dist: 5, pace: 1200, km: 8, perKm: 750 },
    { id: 'rowing', mv: 'cat_mv_rowing', dist: 3, pace: 480, km: 5, perKm: 300 },
    { id: 'swimming', mv: 'cat_mv_swimming', dist: 1, pace: 2400, km: 1.5, perKm: 1500 },
  ];
  const setupMv = (def) => MOVEMENTS[def.mv];
  const isWeightGoal = (def) => setupMv(def).kind === 'weight';
  const isTimedGoal = (def) => setupMv(def).unit === 'time';
  const setupLiftDefaultText = (def) => (isWeightGoal(def) ? String(round(Units.lbToDisplay(def.typical), Units.weightUnitLabel() === 'kg' ? 1 : 0)) : String(def.typical));
  const setupLiftUnit = (def) => (isWeightGoal(def) ? Units.weightUnitLabel() : isTimedGoal(def) ? 'sec' : 'reps');
  const setupLiftLabel = (def) => (isWeightGoal(def) ? 'Goal weight' : isTimedGoal(def) ? 'Hold goal' : 'Reps in a day');
  const setupLiftTypicalText = (def) => (isWeightGoal(def) ? fmtWeight(def.typical) : isTimedGoal(def) ? fmtHold(def.typical) : `${def.typical} reps`);
  // Typical cardio goals come in round numbers for each unit system: 5 km, not 3.1 mi converted.
  const metricCardio = () => Units.distanceUnitLabel() === 'km';
  const typicalDistMi = (def) => (metricCardio() ? def.km / 1.609344 : def.dist);
  const typicalPaceMi = (def) => (metricCardio() ? def.perKm * 1.609344 : def.pace);
  const cardioDefaults = (def) => {
    const s = metricCardio() ? def.perKm : Math.round(Units.secPerMiToDisplaySecPerUnit(def.pace));
    return { dist: String(metricCardio() ? def.km : round(Units.miToDisplay(def.dist), 1)), min: String(Math.floor(s / 60)), sec: String(s % 60) };
  };
  const newLiftGoal = () => ({ on: true, mode: 'fixed', tier: EXPERIENCE_TIER[setupAnswers.experience] || 'intermediate', text: null });
  const newCardioGoal = () => ({ on: true, type: 'distance', dist: null, min: null, sec: null });

  // A goal's number in storage units: the typical value when the box was never edited (so kg
  // and lb users get exactly 225 lb, not 224.9), otherwise what was typed.
  function setupLiftValue(def, g) {
    if (g.text == null || g.text === setupLiftDefaultText(def)) return def.typical;
    const n = parseFloat(g.text);
    if (!(n > 0)) return def.typical;
    return isWeightGoal(def) ? Units.displayToLb(n) : Math.round(n);
  }
  function setupCustomValue(c) {
    const n = parseFloat(c.text);
    if (!(n > 0)) return null;
    return c.kind === 'weight' ? Units.displayToLb(n) : Math.round(n);
  }
  function setupCardioValues(def, g) {
    const d = cardioDefaults(def);
    const n = parseFloat(g.dist);
    const dist = g.dist == null || g.dist === d.dist || !(n > 0) ? typicalDistMi(def) : Units.displayToMi(n);
    const untouched = (g.min == null || g.min === d.min) && (g.sec == null || g.sec === d.sec);
    const paceSec = (parseInt(g.min == null ? d.min : g.min, 10) || 0) * 60 + (parseInt(g.sec == null ? d.sec : g.sec, 10) || 0);
    const pace = untouched ? typicalPaceMi(def) : (paceSec > 0 ? Units.displaySecPerUnitToSecPerMi(paceSec) : typicalPaceMi(def));
    return { distanceGoal: g.type !== 'pace' ? dist : null, paceGoal: g.type !== 'distance' ? pace : null };
  }
  // Picks the number of ticked goals, for the summary on the last step.
  const setupLiftGoalCount = () => SETUP_LIFTS.filter((d) => (setupAnswers.liftGoals[d.id] || {}).on).length + setupAnswers.customGoals.length;
  const setupCardioGoalCount = () => SETUP_CARDIO.filter((d) => (setupAnswers.cardioGoals[d.id] || {}).on).length;

  // One tappable row of a pick list: icon, name, detail and a tick box. The caller supplies the
  // data attribute that identifies it.
  // `iconKey` is a Lucide key, or ready icon markup (a lift's drawing).
  function pickRowHtml(attr, iconKey, name, desc, on, tag) {
    return `<button type="button" class="pick-row" ${attr} aria-pressed="${!!on}">
      ${iconKey.startsWith('<') ? iconKey : itemIconHtml(iconKey)}
      <span class="grow"><span class="pick-name"><span class="t">${escapeHtml(name)}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</span><span class="d">${desc}</span></span>
      <span class="pick-cb" aria-hidden="true">${on ? CHECK_ICON_SVG : ''}</span>
    </button>`;
  }
  const goalInputHtml = (attr, label, unit, value, aria) => `<label class="field"><span class="field-label">${label}</span>
    <div class="input-unit"><input type="number" step="any" min="0" inputmode="decimal" ${attr} value="${escapeHtml(value)}" aria-label="${escapeHtml(aria)}" /><span class="u">${unit}</span></div></label>`;
  // How sets are rated, asked with experience: new lifters start on Easy / Good / Hard.
  const setupRate = (a) => a.rateSets || (a.experience === 'new' ? 'feel' : 'rpe');
  const setupSegHtml = (attr, label, options, current, extra = '') => `<div class="segmented segmented-fill${extra}" ${attr} role="radiogroup" aria-label="${label}">
    ${options.map(([v, l]) => `<button type="button" data-choice="${v}" role="radio" aria-checked="${current === v}">${l}</button>`).join('')}</div>`;

  // One goal row of the Lifting or Routine card, with its panel when ticked. With Just log the
  // box starts empty: the goal is whatever the person types.
  function setupGoalRowHtml(def) {
    const a = setupAnswers;
    const coach = a.coach;
    const canUseStandards = coach && parseFloat(a.weight) > 0 && a.sex !== '';
    const bwLb = canUseStandards ? Units.displayToLb(parseFloat(a.weight)) : null;
    const g = a.liftGoals[def.id];
    const on = !!(g && g.on);
    const mv = setupMv(def);
    let panel = '';
    if (on) {
      if (def.lift && coach) panel += setupSegHtml(`data-lift-mode="${def.id}"`, `${mv.name} goal style`, [['fixed', 'Fixed weight'], ['standard', 'By body weight']], g.mode);
      if (def.lift && coach && g.mode === 'standard' && canUseStandards) {
        const rows = standardGoalPreviewRows(def.lift, bwLb, a.sex);
        panel += setupSegHtml(`data-lift-tier="${def.id}"`, `${mv.name} tier`, GOAL_TIERS.map((t) => [t, t[0].toUpperCase() + t.slice(1)]), g.tier, ' seg-2x2');
        panel += `<div class="standards-preview">${rows.map((r) => `<div class="standards-preview-row${r.tierKey === g.tier ? ' is-selected' : ''}"><span>${r.label}</span><span>${fmtWeight(r.goalLb)}</span></div>`).join('')}</div>`;
      } else {
        if (def.lift && coach && g.mode === 'standard') panel += `<div class="note-box">${uiIconInfo()}<span>Needs your weight and sex above. Until then this uses the fixed weight.</span></div>`;
        panel += goalInputHtml(`data-goal-input="${def.id}"`, setupLiftLabel(def), setupLiftUnit(def), g.text == null ? (coach ? setupLiftDefaultText(def) : '') : g.text, `${mv.name} ${setupLiftLabel(def).toLowerCase()}`);
      }
    }
    const std = on && coach && def.lift && g.mode === 'standard' && canUseStandards;
    const typed = on && (coach || setupTyped(g));
    const desc = typed ? `Goal ${escapeHtml(setupLiftTypicalText(Object.assign({}, def, { typical: std ? computeStandardGoal(def.lift, g.tier, bwLb, a.sex) : setupLiftValue(def, g) })))}`
      : on ? 'Type your goal below' : coach ? `${def.lift && setupFitted() ? 'For you' : 'Typical'} ${escapeHtml(setupLiftTypicalText(def))}, ${def.note}` : 'Tap to set your own';
    const icon = exerciseArtSvg({ catalogId: mv.id, kind: mv.kind }) ? exerciseIconHtml({ catalogId: mv.id, kind: mv.kind }) : mv.icon;
    return pickRowHtml(`data-lift-pick="${def.id}"`, icon, mv.name, desc, on) + (panel ? `<div class="pick-panel">${panel}</div>` : '');
  }
  const setupTyped = (g) => !!g && g.text != null && parseFloat(g.text) > 0;
  function wireSetupGoalRows(rerender) {
    const a = setupAnswers;
    const host = byId('setupContent');
    host.querySelectorAll('[data-lift-pick]').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep();
      const id = b.dataset.liftPick;
      if (a.liftGoals[id] && a.liftGoals[id].on) a.liftGoals[id].on = false; else a.liftGoals[id] = Object.assign(newLiftGoal(), a.liftGoals[id] || {}, { on: true });
      rerender();
    }));
    host.querySelectorAll('[data-lift-mode] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.liftGoals[b.parentElement.dataset.liftMode].mode = b.dataset.choice; rerender();
    }));
    host.querySelectorAll('[data-lift-tier] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.liftGoals[b.parentElement.dataset.liftTier].tier = b.dataset.choice; rerender();
    }));
  }

  function renderSetupStepLifting() {
    const a = setupAnswers;
    const coach = a.coach;
    const barbell = SETUP_LIFTS.filter(isWeightGoal);
    const nGoals = barbell.filter((d) => (a.liftGoals[d.id] || {}).on).length + a.customGoals.length;
    const open = a.goalsOpen || nGoals > 0;
    const customRows = a.customGoals.map((c) => `
      ${pickRowHtml(`data-custom-pick="${c.id}"`, c.kind === 'weight' ? 'dumbbell' : 'activity', c.name, c.kind === 'weight' ? 'Your own · weight goal' : 'Your own · reps in a day', true, 'Yours')}
      <div class="pick-panel">
        ${goalInputHtml(`data-custom-input="${c.id}"`, c.kind === 'weight' ? 'Goal weight' : 'Reps in a day', c.kind === 'weight' ? Units.weightUnitLabel() : 'reps', c.text, `${c.name} goal`)}
        <button type="button" class="btn btn-ghost btn-sm" data-custom-remove="${c.id}">Remove</button>
      </div>`).join('');
    const form = a.goalForm;
    const suggested = coach && setupFitted() ? `Coach suggests ${barbell.slice(0, 3).map((d) => `${fmtWeight(d.typical)} ${setupMv(d).name.toLowerCase().replace(' press', '')}`).join(', ')}.` : coach ? 'Coach suggests a goal for each.' : 'Type your own numbers.';
    document.getElementById('setupContent').innerHTML = `
      ${coach ? `<div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('trophy', true)}<span class="lbl">Your experience</span></span></div>
        ${setupSegHtml('data-lift-level', 'Lifting experience', LIFT_LEVELS, LIFT_LEVELS[liftLevel()][0])}
        <div class="why">${uiIconInfo()}<span>${LIFT_LEVEL_HINTS[liftLevel()]}</span></div>
        <span class="field-label setup-rate-label">Rate each set by</span>
        ${setupSegHtml('data-rate-sets', 'Rate each set by', [['feel', 'Easy, Good, Hard'], ['rpe', 'RPE 1–10']], setupRate(a))}
        <div class="why">${uiIconInfo()}<span>${setupRate(a) === 'rpe' ? 'RPE is effort out of 10: 8 means about two reps left.' : 'Pick how the last set felt. Easy, Good and Hard count as RPE 6, 7 and 9.'} You can change it in Settings.</span></div>
      </div>` : ''}
      <div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title"><span class="item-icon item-icon-sm" aria-hidden="true">${STATIC_ICONS.calendar}</span><span class="lbl">Days a week</span></span></div>
        ${setupSegHtml('data-lift-days', 'Workout days a week', ['2', '3', '4', '5'].map((n) => [n, n]), a.workoutDays)}
        <div class="why">${uiIconInfo()}<span>${coach && a.experience === 'new' ? 'Most new lifters do best on 2 or 3 days a week, with a rest day between. ' : ''}Your weekly Workout goal.</span></div>
      </div>
      ${coach ? `<div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('scale', true)}<span class="lbl">About you</span></span></div>
        ${setupProfileHtml(['weight', 'sex'])}
        <div class="why">${uiIconInfo()}<span>For starting weights and strength levels. Asked once: other areas use it too.</span></div>
      </div>` : ''}
      <div class="card pick-wrap">
        <button type="button" class="pick-row" id="setupGoalsFold" aria-expanded="${open}">${itemIconHtml('target')}
          <span class="grow"><span class="pick-name"><span class="t">Goals for main lifts</span></span><span class="d">${nGoals ? `${plural(nGoals, 'goal')} set` : `Optional. ${escapeHtml(suggested)}`}</span></span>
          <span class="fold-chev" aria-hidden="true">${uiIcon(open ? 'chevron-up' : 'chevron-down')}</span></button>
        ${open ? barbell.map(setupGoalRowHtml).join('') + customRows : ''}
      </div>
      ${open ? (form ? `<div class="card pad setup-card" id="setupGoalForm">
        <div class="setup-card-head"><span class="lbl">Add your own goal</span></div>
        <label class="field"><span class="field-label">Name</span><input type="text" id="goalFormName" maxlength="60" placeholder="e.g. Barbell Row" value="${escapeHtml(form.name)}" /></label>
        ${setupSegHtml('data-goal-kind', 'Goal type', [['weight', 'Weight'], ['reps', 'Reps in a day']], form.kind)}
        ${goalInputHtml('id="goalFormValue"', form.kind === 'weight' ? 'Goal weight' : 'Reps in a day', form.kind === 'weight' ? Units.weightUnitLabel() : 'reps', form.value, 'Goal')}
        ${form.error ? `<p class="setup-error" role="alert">${escapeHtml(form.error)}</p>` : ''}
        <div class="setup-actions-row"><button type="button" class="btn btn-primary" id="goalFormAdd">Add goal</button><button type="button" class="btn btn-ghost" id="goalFormCancel">Cancel</button></div>
      </div>` : `<button type="button" class="btn btn-secondary btn-block" id="setupGoalAdd">${uiIcon('plus')} Add your own goal</button>`) : ''}`;

    wireSetupGoalRows(renderSetupStepLifting);
    wireSetupProfile(renderSetupStepLifting);
    byId('setupGoalsFold').addEventListener('click', () => { captureSetupStep(); a.goalsOpen = !open; renderSetupStepLifting(); });
    document.querySelectorAll('#setupContent [data-lift-level] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.experience = b.dataset.choice;
      Object.values(a.liftGoals).forEach((g) => { g.tier = EXPERIENCE_TIER[a.experience]; });
      renderSetupStepLifting();
    }));
    document.querySelectorAll('#setupContent [data-rate-sets] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.rateSets = b.dataset.choice; renderSetupStepLifting();
    }));
    document.querySelectorAll('#setupContent [data-lift-days] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.workoutDays = b.dataset.choice; renderSetupStepLifting();
    }));
    document.querySelectorAll('#setupContent [data-custom-remove]').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.customGoals = a.customGoals.filter((c) => c.id !== b.dataset.customRemove); renderSetupStepLifting();
    }));
    const add = document.getElementById('setupGoalAdd');
    if (add) add.addEventListener('click', () => { captureSetupStep(); a.goalForm = { name: '', kind: 'weight', value: '', error: '' }; renderSetupStepLifting(); document.getElementById('goalFormName').focus(); });
    document.querySelectorAll('#setupContent [data-goal-kind] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.goalForm.kind = b.dataset.choice; renderSetupStepLifting();
    }));
    const cancel = document.getElementById('goalFormCancel');
    if (cancel) cancel.addEventListener('click', () => { a.goalForm = null; renderSetupStepLifting(); });
    const addBtn = document.getElementById('goalFormAdd');
    if (addBtn) addBtn.addEventListener('click', () => {
      captureSetupStep();
      const f = a.goalForm; const name = f.name.trim(); const n = parseFloat(f.value);
      if (!name) { f.error = 'Give the goal a name.'; renderSetupStepLifting(); return; }
      if (!(n > 0)) { f.error = 'Enter a goal above zero.'; renderSetupStepLifting(); return; }
      a.customGoals.push({ id: genId('goal'), name, kind: f.kind, text: String(f.value) });
      a.goalForm = null; renderSetupStepLifting();
    });
  }

  // Shown only when the Interests step turned Cardio on.
  function renderSetupStepCardio() {
    const a = setupAnswers;
    const rowFor = (def) => {
      const g = a.cardioGoals[def.id];
      const on = !!(g && g.on);
      const mv = setupMv(def);
      const typical = `${fmtDistance(typicalDistMi(def))} · ${fmtPaceFor(mv, typicalPaceMi(def))}`;
      const paceOk = paceGoalOffered(mv);
      let panel = '';
      if (on) {
        const d = cardioDefaults(def);
        panel = `<div class="pick-panel">
          ${paceOk ? setupSegHtml(`data-cardio-type="${def.id}"`, `${mv.name} goal type`, [['distance', 'Distance'], ['pace', 'Pace'], ['both', 'Both']], g.type) : ''}
          ${g.type !== 'pace' || !paceOk ? goalInputHtml(`data-cardio-dist="${def.id}"`, 'Distance goal', Units.distanceUnitLabel(), g.dist == null ? d.dist : g.dist, `${mv.name} distance goal`) : ''}
          ${g.type !== 'distance' && paceOk ? `<div class="field"><span class="field-label">Pace goal (min:sec per ${Units.distanceUnitLabel()})</span>
            <div class="input-pair">
              <div class="input-unit"><input type="number" step="1" min="0" inputmode="numeric" data-cardio-min="${def.id}" value="${escapeHtml(g.min == null ? d.min : g.min)}" aria-label="${mv.name} pace minutes" /><span class="u">min</span></div>
              <div class="input-unit"><input type="number" step="1" min="0" max="59" inputmode="numeric" data-cardio-sec="${def.id}" value="${escapeHtml(g.sec == null ? d.sec : g.sec)}" aria-label="${mv.name} pace seconds" /><span class="u">sec</span></div>
            </div></div>` : ''}
        </div>`;
      }
      const v = on ? setupCardioValues(def, g) : null;
      const goalText = v ? [v.distanceGoal != null && fmtDistance(v.distanceGoal), v.paceGoal != null && fmtPaceFor(mv, v.paceGoal)].filter(Boolean).join(' · ') : '';
      return pickRowHtml(`data-cardio-pick="${def.id}"`, mv.icon, mv.name, on ? `Goal ${escapeHtml(goalText)}` : `Typical ${typical}`, on) + panel;
    };
    const others = CATALOG.movements.filter((m) => m.kind === 'cardio' && !SETUP_CARDIO.some((d) => d.mv === m.id)).map((m) => m.name);
    document.getElementById('setupContent').innerHTML = `
      ${a.coach ? `<div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('standing', true)}<span class="lbl">About you</span></span></div>
        ${setupProfileHtml(['age', 'sex'])}
        <div class="why">${uiIconInfo()}<span>For your running level against runners of your age and sex.</span></div>
      </div>` : ''}
      <div class="card pick-wrap">${SETUP_CARDIO.map(rowFor).join('')}</div>
      <div class="note-box">${uiIconInfo()}<span>${others.length ? `${others.join(', ').replace(/, ([^,]*)$/, ' and $1')} are in your library too, ready to log without a goal. ` : ''}${setupCardioGoalCount() ? `${setupCardioGoalCount()} goal${setupCardioGoalCount() === 1 ? '' : 's'} will show on Home.` : 'Nothing is ticked, so no cardio goals are set.'}</span></div>`;
    document.querySelectorAll('#setupContent [data-cardio-pick]').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep();
      const id = b.dataset.cardioPick;
      if (a.cardioGoals[id] && a.cardioGoals[id].on) a.cardioGoals[id].on = false; else a.cardioGoals[id] = Object.assign(newCardioGoal(), a.cardioGoals[id] || {}, { on: true });
      renderSetupStepCardio();
    }));
    document.querySelectorAll('#setupContent [data-cardio-type] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.cardioGoals[b.parentElement.dataset.cardioType].type = b.dataset.choice; renderSetupStepCardio();
    }));
    wireSetupProfile(renderSetupStepCardio);
  }

  // Shown when Water is on. Mirrors Food: a guide from height and weight, or a number of your own.
  function setupWaterGuide() {
    const w = parseFloat(setupAnswers.weight); const h = heightCmFromSetup();
    if (!(w > 0) || !h) return null;
    return S.waterTarget(Units.displayToLb(w), h, setupAnswers.waterActivity);
  }
  // Water in the chosen volume unit, with liters alongside for US units.
  function fmtWaterParts(ml) {
    return { main: `${round(Units.mlToDisplay(ml), 0).toLocaleString()} ${Units.volumeUnitLabel()}`, alt: state.settings.volumeUnit === 'mL' ? '' : `${round(ml / 1000, 1)} L` };
  }
  function fmtWaterAmount(ml) { const p = fmtWaterParts(ml); return p.alt ? `${p.main} · ${p.alt}` : p.main; }
  function setupWaterMl() {
    const a = setupAnswers;
    if (a.waterMode === 'none') return null;
    const guide = a.waterMode === 'calc' ? setupWaterGuide() : null;
    const base = guide ? guide.ml : S.DEFAULT_WATER_GOAL_ML;
    const dflt = String(round(Units.mlToDisplay(base), 0));
    if (a.waterText == null || a.waterText === dflt) return base;
    // In My own, an empty box means no daily goal: Home then shows the amount without a target.
    if (a.waterMode === 'manual' && a.waterText.trim() === '') return null;
    const n = parseFloat(a.waterText);
    return n > 0 ? Units.displayToMl(n) : base;
  }
  // The cup the Home + button adds: a glass, the bottle, or one typed in.
  function setupCupMl() {
    const a = setupAnswers;
    if (a.waterCup === 'bottle') return 500;
    if (a.waterCup === 'other') { const n = parseFloat(a.waterCupText); return n > 0 ? Units.displayToMl(n) : null; }
    return state.settings.volumeUnit === 'flOz' ? Units.displayToMl(8) : 240;
  }
  function renderSetupStepWater() {
    const a = setupAnswers;
    if (!a.coach && a.waterMode === 'calc') a.waterMode = 'manual';
    const guide = a.waterMode === 'calc' ? setupWaterGuide() : null;
    const base = guide ? guide.ml : S.DEFAULT_WATER_GOAL_ML;
    const text = a.waterText == null ? String(round(Units.mlToDisplay(base), 0)) : a.waterText;
    const levels = Object.entries(S.WATER_ACTIVITY);
    const modes = (a.coach ? [['calc', 'Coach']] : []).concat([['manual', 'My own'], ['none', 'No goal']]);
    document.getElementById('setupContent').innerHTML = `
      <div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('target', true)}<span class="lbl">Daily goal</span></span></div>
        <div class="segmented segmented-fill" id="setupWaterModeSeg" role="radiogroup" aria-label="Water goal">
          ${modes.map(([m, l]) => `<button type="button" role="radio" data-mode="${m}" aria-checked="${a.waterMode === m}">${l}</button>`).join('')}
        </div>
        ${a.waterMode === 'calc' ? `
          ${setupProfileHtml(['weight', 'height'])}
          <div class="segmented segmented-fill" id="setupWaterActivitySeg" role="radiogroup" aria-label="Activity level">
            ${levels.map(([k, l]) => `<button type="button" role="radio" data-level="${k}" aria-checked="${a.waterActivity === k}">${l.label}</button>`).join('')}
          </div>
          ${guide ? `<div class="setup-big"><b>${escapeHtml(fmtWaterParts(guide.ml).main)}</b><span class="muted-text">${fmtWaterParts(guide.ml).alt ? `(${fmtWaterParts(guide.ml).alt}) ` : ''}a day</span></div>
            <div class="why">${uiIconInfo()}<span>From your body size (${guide.bsa} m²) plus ${S.WATER_ACTIVITY[a.waterActivity].addMl ? `${S.WATER_ACTIVITY[a.waterActivity].addMl} mL for activity` : 'nothing extra for activity'}. ${escapeHtml(S.WATER_ACTIVITY[a.waterActivity].hint)}</span></div>`
            : `<div class="why">${uiIconInfo()}<span>The guide needs your weight and height. Until then it starts at ${escapeHtml(fmtWaterAmount(S.DEFAULT_WATER_GOAL_ML))}.</span></div>`}
          ${goalInputHtml('id="setupWaterGoal"', guide ? 'Your goal (adjust if you like)' : 'Daily goal', Units.volumeUnitLabel(), text, 'Daily water goal')}`
        : a.waterMode === 'manual' ? `
          ${goalInputHtml('id="setupWaterGoal"', 'Daily goal', Units.volumeUnitLabel(), text, 'Daily water goal')}
          <div class="why">${uiIconInfo()}<span>Starts at ${escapeHtml(fmtWaterAmount(S.DEFAULT_WATER_GOAL_ML))}, a common rule of thumb. Clear the box for no daily goal.</span></div>`
        : `<div class="why">${uiIconInfo()}<span>Home shows how much you drank, with no target.</span></div>`}
      </div>
      <div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('droplet', true)}<span class="lbl">Your usual cup</span></span></div>
        ${setupSegHtml('data-water-cup', 'Usual cup', [['glass', 'Glass'], ['bottle', 'Bottle'], ['other', 'Other']], a.waterCup)}
        ${a.waterCup === 'other' ? goalInputHtml('id="setupCupAmount"', 'Cup size', Units.volumeUnitLabel(), a.waterCupText, 'Cup size') : ''}
        <div class="why">${uiIconInfo()}<span>${a.waterCup === 'other' ? '' : `${a.waterCup === 'bottle' ? 'A bottle' : 'A glass'} is ${escapeHtml(fmtVolume(setupCupMl()))}. `}The + on the Water tile adds it in one tap.</span></div>
      </div>`;
    document.querySelectorAll('#setupWaterModeSeg button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.waterMode = b.dataset.mode; a.waterText = null; renderSetupStepWater();
    }));
    document.querySelectorAll('#setupWaterActivitySeg button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.waterActivity = b.dataset.level; a.waterText = null; renderSetupStepWater();
    }));
    document.querySelectorAll('#setupContent [data-water-cup] button').forEach((b) => b.addEventListener('click', () => {
      captureSetupStep(); a.waterCup = b.dataset.choice; renderSetupStepWater();
    }));
    wireSetupProfile(() => { a.waterText = null; renderSetupStepWater(); });
  }

  function setupCalcPreview() {
    const w = parseFloat(setupAnswers.weight); const age = parseInt(setupAnswers.age, 10);
    const h = heightCmFromSetup(); const sex = setupAnswers.sex;
    if (!(w > 0) || !(age > 0) || !h || !sex) return null;
    return nutritionTargetsFor(Units.displayToLb(w), h, age, sex, state.settings.nutritionCalc.activityLevel, setupAnswers.calorieGoal);
  }

  function renderSetupStepFood() {
    const a = setupAnswers;
    if (!a.coach && a.calorieMode === 'calc') a.calorieMode = 'manual';
    const m = a.calorieMode;
    if (!a.macros) a.macros = { protein: macroGoalInfo('protein').enabled, carbs: macroGoalInfo('carbs').enabled, fat: macroGoalInfo('fat').enabled, sugar: false, sodium: false, caffeine: false };
    const starters = CATALOG.foods.filter((f) => f.tier === 'starter');
    const preview = m === 'calc' ? setupCalcPreview() : null;
    document.getElementById('setupContent').innerHTML = `
      ${starters.length ? `<div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('apple', true)}<span class="lbl">Save common foods</span></span>${switchHtml('id="setupCommonFoods"', 'Save common foods', a.commonFoods)}</div>
        <span class="muted-text">${starters.length} everyday foods ready to tap. One tap logs a typical serving.</span>
        <div class="mini-chips">${starters.slice(0, 8).map((f) => `<span>${escapeHtml(f.name.split(',')[0])}</span>`).join('')}<span>+${starters.length - 8} more</span></div>
        <div class="note-box">${uiIconInfo()}<span>Typical values for one serving, all editable. Brand and restaurant items are not included. Turn this off to start with an empty list.</span></div>
      </div>` : ''}
      <div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('flame', true)}<span class="lbl">Daily calorie target</span></span></div>
        <div class="segmented segmented-fill" id="setupCalorieSeg" role="radiogroup" aria-label="Calorie target">
          ${a.coach ? `<button type="button" role="radio" data-mode="calc" aria-checked="${m === 'calc'}">Coach</button>` : ''}
          <button type="button" role="radio" data-mode="manual" aria-checked="${m === 'manual'}">Manual</button>
          <button type="button" role="radio" data-mode="none" aria-checked="${m === 'none'}">No target</button>
        </div>
        ${m === 'calc' ? `
          <div class="segmented segmented-fill" id="setupCalGoalSeg" role="radiogroup" aria-label="Goal">
            ${[['lose', 'Lose'], ['maintain', 'Maintain'], ['gain', 'Gain']].map(([v, l]) => `<button type="button" role="radio" data-goal="${v}" aria-checked="${a.calorieGoal === v}">${l}</button>`).join('')}
          </div>
          ${preview && !preview.missing ? `<div class="setup-big"><b>${preview.calories.toLocaleString()}</b><span class="muted-text">cal a day</span></div>
            <div class="muted-text">About ${preview.protein} g protein a day.</div>
            <div class="note-box">${uiIconInfo()}<span>Estimated from your height, weight, age and sex, with a moderate activity level. A starting point you can change any time.</span></div>`
            : `${setupProfileHtml(['weight', 'height', 'age', 'sex'])}<div class="why">${uiIconInfo()}<span>The estimate needs your weight, height, age and sex. They stay on this phone.</span></div>`}` : ''}
        ${m === 'manual' ? `<label class="field"><span class="field-label">Daily calories</span>
          <input type="number" step="any" min="0" id="setupCalories" value="${escapeHtml(a.calorieManual)}" placeholder="e.g. 2300" /></label>` : ''}
        ${m === 'none' ? '<div class="note-box">' + uiIconInfo() + '<span>Home shows your daily total. See the full breakdown in Charts.</span></div>' : ''}
      </div>
      <div class="card pad setup-card">
        <div class="setup-card-head"><span class="setup-card-title">${itemIconHtml('utensils', true)}<span class="lbl">Nutrients to track</span></span></div>
        <div class="chip-picker" id="setupMacroChips" role="group" aria-label="Nutrients to track">
          <button type="button" class="pick-chip is-on is-fixed" disabled>${CHECK_ICON_SVG}Calories</button>
          ${['protein', 'carbs', 'fat', 'sugar', 'sodium', 'caffeine'].map((k) => `<button type="button" class="pick-chip${a.macros[k] ? ' is-on' : ''}" data-macro="${k}" aria-pressed="${!!a.macros[k]}">${a.macros[k] ? CHECK_ICON_SVG : ''}${MACRO_LABELS[k]}</button>`).join('')}
        </div>
      </div>`;
    const cf = document.getElementById('setupCommonFoods');
    if (cf) cf.addEventListener('click', () => { a.commonFoods = !isOn(cf); cf.setAttribute('aria-checked', String(a.commonFoods)); });
    document.querySelectorAll('#setupCalorieSeg [data-mode]').forEach((btn) => btn.addEventListener('click', () => {
      captureSetupStep(); a.calorieMode = btn.dataset.mode; renderSetupStepFood();
    }));
    document.querySelectorAll('#setupCalGoalSeg [data-goal]').forEach((btn) => btn.addEventListener('click', () => { a.calorieGoal = btn.dataset.goal; renderSetupStepFood(); }));
    document.querySelectorAll('#setupMacroChips [data-macro]').forEach((btn) => btn.addEventListener('click', () => {
      captureSetupStep(); a.macros[btn.dataset.macro] = !a.macros[btn.dataset.macro]; renderSetupStepFood();
    }));
    wireSetupProfile(renderSetupStepFood);
  }

  // Text and number inputs are read here, just before the card changes (toggles write to
  // setupAnswers immediately). The personal fields are read wherever a card shows them.
  function captureSetupStep() {
    const key = currentSetupKey();
    const a = setupAnswers;
    const val = (id) => { const el = byId('setupContent').querySelector('#' + id); return el ? el.value : null; };
    [['setupHeightCm', 'heightCm'], ['setupHeightFt', 'heightFt'], ['setupHeightIn', 'heightIn'], ['setupWeight', 'weight'], ['setupAge', 'age'], ['setupWeightGoal', 'weightGoalValue']]
      .forEach(([id, k]) => { const v = val(id); if (v != null) a[k] = v; });
    document.querySelectorAll('#setupContent [data-goal-input]').forEach((el) => {
      const g = a.liftGoals[el.dataset.goalInput]; if (g) g.text = el.value;
    });
    if (key === 'lifting') {
      document.querySelectorAll('#setupContent [data-custom-input]').forEach((el) => {
        const c = a.customGoals.find((x) => x.id === el.dataset.customInput); if (c) c.text = el.value;
      });
      const f = a.goalForm;
      if (f) {
        const nameEl = document.getElementById('goalFormName'); if (nameEl) f.name = nameEl.value;
        const valEl = document.getElementById('goalFormValue'); if (valEl) f.value = valEl.value;
      }
    } else if (key === 'cardio') {
      ['dist', 'min', 'sec'].forEach((k) => document.querySelectorAll(`#setupContent [data-cardio-${k}]`).forEach((el) => {
        const g = a.cardioGoals[el.dataset[`cardio${k[0].toUpperCase()}${k.slice(1)}`]]; if (g) g[k] = el.value;
      }));
    } else if (key === 'water') {
      const w = val('setupWaterGoal'); if (w != null) a.waterText = w;
      const c = val('setupCupAmount'); if (c != null) a.waterCupText = c;
    } else if (key === 'habits') {
      const f = a.habitForm;
      const nameEl = document.getElementById('habitFormName');
      if (f && nameEl) f.name = nameEl.value;
    } else if (key === 'food') {
      const cal = val('setupCalories'); if (cal != null) a.calorieManual = cal;
    }
  }

  // A goal or habit typed into an open "Add your own" form but never confirmed is added when the
  // person moves on, so Continue never throws it away.
  function commitOpenSetupForms() {
    const a = setupAnswers;
    if (a.goalForm && a.goalForm.name.trim() && parseFloat(a.goalForm.value) > 0) {
      a.customGoals.push({ id: genId('goal'), name: a.goalForm.name.trim(), kind: a.goalForm.kind, text: String(a.goalForm.value) });
    }
    if (a.habitForm && a.habitForm.name.trim()) a.customHabits.push({ id: genId('habit'), name: a.habitForm.name.trim(), repeat: a.habitForm.repeat });
    a.goalForm = null; a.habitForm = null;
  }

  // Same bounds as Settings > Profile, so a typo is pointed out instead of silently dropped.
  function setupAboutError() {
    const a = setupAnswers;
    const typedHeight = state.settings.lengthUnit === 'cm' ? parseFloat(a.heightCm) > 0 : (parseFloat(a.heightFt) || 0) + (parseFloat(a.heightIn) || 0) > 0;
    const badHeight = typedHeight && heightCmFromSetup() == null;
    const age = parseInt(a.age, 10);
    const badAge = !Number.isNaN(age) && (age < MIN_AGE || age > MAX_AGE);
    if (badHeight && badAge) return 'Height and age look out of range. Check them, or leave them empty.';
    if (badHeight) return 'Height looks out of range. Check it, or leave it empty.';
    if (badAge) return `Age must be between ${MIN_AGE} and ${MAX_AGE}, or leave it empty.`;
    return null;
  }

  function goSetupNext() {
    captureSetupStep();
    commitOpenSetupForms();
    if (setupStepIndex === 0 && !Object.values(setupAnswers.interests).some(Boolean)) { warn('Pick at least one thing to track.'); return; }
    const err = setupAboutError();
    if (err) { warn(err); return; }
    const seq = setupStepSequence();
    if (setupStepIndex === seq.length - 1) { finishSetup(); return; }
    setupStepIndex++;
    setupAnswers.profileEdit = null;
    renderSetupStep();
  }
  function skipSetupStep() { goSetupNext(); }
  function goSetupBack() {
    captureSetupStep();
    setupStepIndex--;
    setupAnswers.profileEdit = null;
    renderSetupStep();
  }

  function heightCmFromSetup() {
    if (state.settings.lengthUnit === 'cm') {
      const cmVal = parseFloat(setupAnswers.heightCm);
      return (!Number.isNaN(cmVal) && cmVal >= MIN_HEIGHT_CM && cmVal <= MAX_HEIGHT_CM) ? cmVal : null;
    }
    const totalIn = (parseFloat(setupAnswers.heightFt) || 0) * 12 + (parseFloat(setupAnswers.heightIn) || 0);
    if (totalIn <= 0) return null;
    const cm = Units.displayToCm(totalIn);
    return (cm >= MIN_HEIGHT_CM && cm <= MAX_HEIGHT_CM) ? cm : null;
  }

  // The personal answers in storage units. Values carried across a unit switch keep their exact
  // stored number (see setSetupUnitSystem).
  function setupProfileValues(a) {
    const heightCm = `${a.heightCm}|${a.heightFt}|${a.heightIn}` === a.heightShown && a.heightCanon != null ? a.heightCanon : heightCmFromSetup();
    const raw = parseFloat(a.weight);
    const weightLb = a.weight === a.weightShown && a.weightCanon != null ? a.weightCanon : raw > 0 ? Units.displayToLb(raw) : null;
    const age = parseInt(a.age, 10);
    return { heightCm, weightLb, sex: a.sex || null, age: age >= MIN_AGE && age <= MAX_AGE ? age : null };
  }

  // Builds the real starting `state` from the wizard answers, like a tailored defaultData(). Runs
  // once, right before the first save. Each picked area is applied by its own card's rules.
  function finishSetup() {
    needsSetup = false; // the wizard is done; cross-window sync (wireLiveSync) may now apply
    const a = setupAnswers; const i = a.interests;
    const P = setupProfileValues(a);
    state.profile.age = P.age;
    state.profile.heightCm = P.heightCm;
    state.profile.sex = P.sex;
    state.exercises = [];
    state.entries = [];
    // Every tracker starts put away; Body's card brings back the ones picked.
    state.trackers = defaultTrackers().map((t) => ({ ...t, archived: true }));
    // Seeded even if Body is off: BMI and strength standards read the weight wherever it is.
    // fromSetup: a starting point, not a check-in, so it does not start a streak.
    state.measurements = P.weightLb != null ? [{ id: genId('meas'), trackerId: BODY_WEIGHT_TRACKER_ID, date: todayISO(), value: P.weightLb, note: null, fromSetup: true }] : [];
    // Water off is the "zero cups" shape the cup UI already treats as off.
    state.water = { goalMl: null, cups: [] };
    state.waterEntries = [];
    state.settings.catalogPacksSeen = [];
    AREAS.forEach((x) => { state.settings[x.setting] = false; });
    state.settings.coach = a.coach;
    // Just log keeps RPE as an optional field, off until it is switched on in Settings.
    if (!a.coach) state.settings.showRpe = false;
    const picked = AREAS.filter((x) => i[x.interest]);
    picked.forEach((x) => applySetupArea(x.key, a));
    state.settings.areasSetUp = Object.fromEntries(picked.map((x) => [x.key, true]));
    state.settings.gettingStartedFrom = todayISO();
    // On failure stay on the wizard: save() has said why and the answers are still in setupAnswers.
    if (!save()) return;
    keepStorage();
    showAppChrome();
    switchTab('dashboard');
    renderAll();
    toast('All set. Start with the first steps on Home.');
  }

  // One area's card applied to `state`. During setup the state is empty; `adding` is an area
  // turned on later, so the user's own copy of a lift gets the goal rather than a second one.
  function applySetupArea(key, a, adding = false) {
    const now = new Date().toISOString();
    const P = setupProfileValues(a);
    const set = state.settings;
    const linkedTo = (mv) => ({ catalogId: mv.id, group: mv.group, ...(mv.defaultEquipment && { equipment: mv.defaultEquipment }), ...(ITEM_ICONS[mv.icon] && { icon: mv.icon }) });
    const own = (mv) => (adding ? variantRecord(mv.id, mv.defaultEquipment || null) || null : null);
    const pack = (id) => { if (!set.catalogPacksSeen.includes(id)) set.catalogPacksSeen.push(id); };
    const wanted = (g) => g && g.on && (a.coach || setupTyped(g));
    if (key === 'lifting') {
      SETUP_LIFTS.filter(isWeightGoal).forEach((def) => {
        const g = a.liftGoals[def.id]; if (!wanted(g)) return;
        const mv = setupMv(def);
        const usingStandard = a.coach && def.lift && g.mode === 'standard' && P.weightLb && P.sex;
        const goal = { goal: usingStandard ? computeStandardGoal(def.lift, g.tier, P.weightLb, P.sex) : setupLiftValue(def, g), goalMode: usingStandard ? 'standard' : 'fixed', goalTier: usingStandard ? g.tier : null };
        const mine = own(mv) || (adding ? state.exercises.find((e) => e.id === `ex_${def.lift}`) : null);
        if (mine) { Object.assign(mine, goal, { section: 'goal', archived: false }); return; }
        state.exercises.push({
          id: adding ? genId('ex') : `ex_${def.lift}`, name: mv.name, kind: 'weight', bodyRegion: guessBodyRegion(mv.name), section: 'goal',
          ...goal, liftType: def.lift, archived: false, createdAt: now, ...linkedTo(mv),
        });
      });
      a.customGoals.forEach((c) => {
        const goal = setupCustomValue(c); if (goal == null) return;
        state.exercises.push(c.kind === 'weight'
          ? { id: genId('ex'), name: c.name, kind: 'weight', bodyRegion: guessBodyRegion(c.name), section: 'goal', goal, liftType: null, goalMode: 'fixed', goalTier: null, archived: false, createdAt: now }
          : { id: genId('ex'), name: c.name, kind: 'reps', section: 'daily', goal, goalMode: 'fixed', goalTier: null, archived: false, createdAt: now });
        // A daily total lives in Routine, so Routine comes on with it.
        if (c.kind !== 'weight') set.trackHabits = true;
      });
      set.trackWorkout = true;
      set.weekTarget = Number(a.workoutDays);
      set.workoutGoalWeekly = true;
      set.simpleLiftForm = a.coach && setupRate(a) === 'feel';
      set.simpleLiftFormKeep = true;
      CATALOG.packs.filter((pk) => pk.id !== 'running').forEach((pk) => pack(pk.id));
    } else if (key === 'cardio') {
      SETUP_CARDIO.forEach((def) => {
        const g = a.cardioGoals[def.id]; if (!g || !g.on) return;
        const mv = setupMv(def);
        const v = setupCardioValues(def, g);
        const mine = own(mv);
        if (mine) { Object.assign(mine, { section: 'goal', distanceGoal: v.distanceGoal, paceGoal: v.paceGoal, archived: false }); return; }
        state.exercises.push({ id: genId('ex'), name: mv.name, kind: 'cardio', section: 'goal', distanceGoal: v.distanceGoal, paceGoal: v.paceGoal, goal: null, goalMode: 'fixed', goalTier: null, archived: false, createdAt: now, ...linkedTo(mv) });
      });
      set.trackCardio = true;
      pack('running');
    } else if (key === 'body') {
      const tracker = (id) => {
        let t = state.trackers.find((x) => x.id === id);
        if (!t) { t = defaultTrackers().find((x) => x.id === id); state.trackers.push(t); }
        return t;
      };
      if (a.trackWeight) tracker(BODY_WEIGHT_TRACKER_ID).archived = false;
      if (a.trackSleep) tracker(SLEEP_TRACKER_ID).archived = false;
      set.bodyParts = !!a.bodyParts;
      set.bodyLabs = !!a.bodyLabs;
      const target = parseFloat(a.weightGoalValue);
      if (a.trackWeight && target > 0) {
        const w = tracker(BODY_WEIGHT_TRACKER_ID);
        const from = P.weightLb != null ? P.weightLb : currentBodyWeightLb();
        w.goal = Units.displayToLb(target);
        if (from != null) { w.direction = w.goal < from ? 'down' : 'up'; w.baseline = from; }
      }
      set.trackMeasurements = true;
    } else if (key === 'water') {
      const w = state.water;
      if (!w.cups.length) {
        w.cups = defaultWater().cups;
        // An 8 fl oz glass for US units, not 240 mL shown as 8.1 fl oz.
        if (set.volumeUnit === 'flOz') w.cups[0].amountMl = Units.displayToMl(8);
      }
      if (a.waterCup === 'bottle') {
        const b = w.cups.find((c) => c.id === 'cup_bottle');
        if (b) w.cups = [b, ...w.cups.filter((c) => c !== b)];
      } else if (a.waterCup === 'other' && setupCupMl() != null) {
        w.cups.unshift({ id: genId('cup'), name: 'My cup', amountMl: setupCupMl() });
      }
      const ml = setupWaterMl();
      w.goalMl = ml == null ? null : Math.round(ml);
      const guide = a.coach && a.waterMode === 'calc' ? setupWaterGuide() : null;
      set.waterGuide = !!guide && (a.waterText == null || a.waterText === String(round(Units.mlToDisplay(guide.ml), 0)));
      set.trackWater = true;
    } else if (key === 'food') {
      const macros = () => { if (a.macros) Object.keys(a.macros).forEach((k) => { if (set.macroGoals[k]) set.macroGoals[k].enabled = !!a.macros[k]; }); };
      macros();
      if (a.commonFoods) CATALOG.foods.filter((f) => f.tier === 'starter').forEach(addCatalogFood);
      const cal = set.macroGoals.calories;
      if (a.calorieMode === 'manual' && parseFloat(a.calorieManual) > 0) {
        cal.enabled = true; cal.goal = Math.round(parseFloat(a.calorieManual));
      } else if (a.calorieMode === 'calc' && a.coach) {
        set.nutritionCalc.enabled = true;
        set.nutritionCalc.goal = a.calorieGoal;
        applyNutritionCalcTargets(set.nutritionCalc.activityLevel, set.nutritionCalc.goal); // only applies once the profile has what it needs
      }
      macros();
      set.trackFood = true;
    } else if (key === 'habits') {
      CATALOG.habits.filter((h) => a.habits[h.id]).forEach(addCatalogHabit);
      a.customHabits.forEach((c) => state.exercises.push({
        id: genId('ex'), name: c.name, kind: 'habit', section: 'daily', group: 'other', goal: 1, repeat: c.repeat,
        goalMode: 'fixed', goalTier: null, archived: false, createdAt: now,
      }));
      SETUP_LIFTS.filter((d) => !isWeightGoal(d)).forEach((def) => {
        const g = a.liftGoals[def.id]; if (!wanted(g)) return;
        const mv = setupMv(def);
        const goal = setupLiftValue(def, g);
        const mine = adding ? state.exercises.find((e) => e.catalogId === mv.id && !e.archived) : null;
        // A copy already logged as a lift keeps its history there; an unused one becomes the target.
        if (mine && (isDailyEx(mine) || entriesFor(mine.id).length)) { if (isDailyEx(mine)) mine.goal = goal; return; }
        if (mine) { Object.assign(mine, { section: 'daily', goal }); return; }
        state.exercises.push({
          id: genId('ex'), name: mv.name, kind: 'reps', section: 'daily', goal, goalMode: 'fixed', goalTier: null,
          archived: false, createdAt: now, ...(mv.unit && { unit: mv.unit }), ...linkedTo(mv),
        });
      });
      set.trackHabits = true;
    }
  }

  // Personal answers given on a card for an area added later: kept in the profile, and a new
  // weight saved as today's weigh-in (a starting point when Body is off).
  function applySetupProfile(a, weighIn) {
    const P = setupProfileValues(a);
    if (P.age != null) state.profile.age = P.age;
    if (P.heightCm != null) state.profile.heightCm = P.heightCm;
    if (P.sex) state.profile.sex = P.sex;
    const now = currentBodyWeightLb();
    if (P.weightLb != null && (now == null || Math.abs(now - P.weightLb) > 0.05)) {
      state.measurements.push({ id: genId('meas'), trackerId: BODY_WEIGHT_TRACKER_ID, date: todayISO(), value: P.weightLb, note: null, ...(!weighIn && { fromSetup: true }) });
    }
  }

  /* Adding an area later
     Turning an area on opens its setup card in a sheet, filled with what the app already knows,
     and nothing changes until "Turn on". An area answered before, or holding entries, comes back
     without questions. */
  function areaEntryCount(key) {
    const lifts = (cardio) => state.entries.filter((e) => { const ex = exerciseById(e.exerciseId); return ex && !isDailyEx(ex) && (ex.kind === 'cardio') === cardio; }).length;
    return {
      lifting: () => lifts(false), cardio: () => lifts(true), habits: () => state.entries.filter(isDailyEntry).length,
      body: () => state.measurements.filter((m) => !m.fromSetup).length + labRows().length,
      water: () => state.waterEntries.length, food: () => state.food.entries.length,
    }[key]();
  }
  function turnAreaOn(key) {
    if ((state.settings.areasSetUp || {})[key] || areaEntryCount(key)) openAreaReturnSheet(key);
    else openAreaSheet(key);
  }
  function turnAreaOff(key) {
    const area = areaByKey(key);
    state.settings[area.setting] = false;
    if (!save()) { state.settings[area.setting] = true; return; }
    renderAll();
    const n = areaEntryCount(key);
    toast(`${area.name} is hidden.${n ? ` Your ${plural(n, 'entry')} ${n === 1 ? 'is' : 'are'} kept.` : ''}`);
  }
  // Answers filled from the app, for a card shown after setup.
  function answersFromState() {
    const a = newSetupAnswers();
    const s = state.settings;
    a.coach = s.coach !== false;
    AREAS.forEach((x) => { a.interests[x.interest] = !!s[x.setting]; });
    const w = currentBodyWeightLb();
    if (w != null) { a.weight = String(round(Units.lbToDisplay(w), 1)); a.weightCanon = w; a.weightShown = a.weight; a.askedOn.weight = 'profile'; }
    const h = state.profile.heightCm;
    if (h) {
      if (s.lengthUnit === 'cm') a.heightCm = String(Math.round(h));
      else { const totalIn = Math.round(Units.cmToDisplay(h)); a.heightFt = String(Math.floor(totalIn / 12)); a.heightIn = String(totalIn % 12); }
      a.heightCanon = h; a.heightShown = `${a.heightCm}|${a.heightFt}|${a.heightIn}`; a.askedOn.height = 'profile';
    }
    if (state.profile.age) { a.age = String(state.profile.age); a.askedOn.age = 'profile'; }
    if (state.profile.sex) { a.sex = state.profile.sex; a.askedOn.sex = 'profile'; }
    a.experience = s.simpleLiftForm ? 'new' : 'some';
    a.rateSets = s.showRpe && s.simpleLiftForm ? 'feel' : 'rpe';
    a.workoutDays = String(Math.min(5, Math.max(2, Number(s.weekTarget) || 3)));
    return a;
  }
  // The card renderers draw into #setupContent; outside the wizard it is borrowed into the sheet.
  function setupContentHost() {
    let el = byId('setupContent');
    if (!el) { el = document.createElement('div'); el.id = 'setupContent'; }
    return el;
  }
  const AREA_PLACES = {
    lifting: 'its own section on Home, the exercise list in Log and pages in Charts',
    cardio: 'a place on Home, the activities in Log and pages in Charts',
    body: 'a tile on Home, a tab in Log and a page in Charts',
    water: 'a tile on Home with a one-tap cup, a tab in Log and a page in Charts',
    food: 'a card on Home, a tab in Log and a page in Charts',
    habits: 'a checklist on Home, a tab in Log and a page in Charts',
  };
  function openAreaSheet(key) {
    const area = areaByKey(key);
    setupAnswers = answersFromState();
    setupAnswers.interests[area.interest] = true;
    setupCardKey = key;
    openModal(`<div class="modal-title-row"><h2>Add ${area.name}</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="sheet-lead"><span class="setup-hero" aria-hidden="true">${areaIcon(key)}</span><p>${area.name} gets ${AREA_PLACES[key]}. ${escapeHtml(SETUP_STEP_LEADS[key]())}</p></div>
      <div class="area-card" id="areaCardHost"></div>
      <div class="area-actions"><button type="button" class="btn btn-primary btn-block" id="areaTurnOn">Turn on ${area.name}</button>
        <button type="button" class="btn btn-ghost btn-block" data-action="close-modal">Not now</button></div>`, { tall: true });
    byId('areaCardHost').append(setupContentHost());
    afterModalClose = () => { setupCardKey = null; };
    renderSetupCard(key);
    byId('areaTurnOn').addEventListener('click', () => {
      captureSetupStep();
      commitOpenSetupForms();
      const err = setupAboutError();
      if (err) { warn(err); return; }
      const before = JSON.stringify(state);
      applySetupProfile(setupAnswers, key === 'body');
      applySetupArea(key, setupAnswers, true);
      recomputeStandardGoals();
      state.settings.areasSetUp = { ...(state.settings.areasSetUp || {}), [key]: true };
      state.settings.areaAdded = { key, from: todayISO(), done: false };
      if (!save()) { state = JSON.parse(before); return; }
      closeModal();
      renderAll();
      toast(`${area.name} is on. Its first steps are on Home.`);
    });
  }
  function openAreaReturnSheet(key) {
    const area = areaByKey(key);
    const n = areaEntryCount(key);
    openModal(`<div class="modal-title-row"><h2>Turn ${area.name} back on?</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <p class="muted-text">${n ? `Your ${plural(n, 'entry')} ${n === 1 ? 'is' : 'are'} still here, with the goals and settings you had.` : 'It comes back with the answers you gave before.'}</p>
      <div class="area-actions"><button type="button" class="btn btn-primary btn-block" id="areaBackOn">Turn on ${area.name}</button>
        <button type="button" class="btn btn-secondary btn-block" id="areaRedo">Set it up again</button></div>`);
    byId('areaBackOn').addEventListener('click', () => {
      state.settings[area.setting] = true;
      // Body with every tracker put away brings Weight back, so its Log form has somewhere to save.
      if (key === 'body' && !activeTrackers().length) {
        const weight = state.trackers.find((t) => t.id === BODY_WEIGHT_TRACKER_ID) || state.trackers.find((t) => t.kind === 'weight');
        if (weight) weight.archived = false;
      }
      if (key === 'water' && !state.water.cups.length) state.water.cups = defaultWater().cups;
      if (!save()) { state.settings[area.setting] = false; return; }
      closeModal();
      renderAll();
      toast(`${area.name} is back.`);
    });
    byId('areaRedo').addEventListener('click', () => openAreaSheet(key));
  }

  // Coach turned on later asks only for what its suggestions need and the profile lacks.
  function coachNeeds() {
    const s = state.settings;
    const p = state.profile;
    const needs = new Set();
    if (s.trackWorkout) ['weight', 'sex'].forEach((k) => needs.add(k));
    if (cardioTracked()) ['age', 'sex'].forEach((k) => needs.add(k));
    if (s.trackMeasurements) needs.add('height');
    if (s.trackWater) ['weight', 'height'].forEach((k) => needs.add(k));
    if (s.trackFood) ['weight', 'height', 'age', 'sex'].forEach((k) => needs.add(k));
    const have = { weight: currentBodyWeightLb() != null, height: !!p.heightCm, age: !!p.age, sex: !!p.sex };
    return ['weight', 'height', 'age', 'sex'].filter((k) => needs.has(k) && !have[k]);
  }
  function openCoachSheet(needs) {
    setupAnswers = answersFromState();
    setupCardKey = 'coach';
    openModal(`<div class="modal-title-row"><h2>Coach is on</h2><button class="modal-close" data-action="close-modal" aria-label="Close">${CLOSE_ICON_SVG}</button></div>
      <div class="sheet-lead">${coachMarkHtml('lg')}<p>A few answers let Coach fit its suggestions to you. All optional, and they stay on this phone.</p></div>
      <div class="area-card card pad setup-card" id="areaCardHost"></div>
      <div class="area-actions"><button type="button" class="btn btn-primary btn-block" id="coachSave">Save</button>
        <button type="button" class="btn btn-ghost btn-block" data-action="close-modal">Not now</button></div>`);
    const host = setupContentHost();
    byId('areaCardHost').append(host);
    afterModalClose = () => { setupCardKey = null; };
    const paint = () => { host.innerHTML = setupProfileHtml(needs); wireSetupProfile(paint); };
    paint();
    byId('coachSave').addEventListener('click', () => {
      captureSetupStep();
      const err = setupAboutError();
      if (err) { warn(err); return; }
      applySetupProfile(setupAnswers, false);
      recomputeStandardGoals();
      if (!save()) return;
      closeModal();
      renderAll();
    });
  }

  // Show only the `.view` whose data-view matches `tab`, highlight its bottom tab
  // and re-render it. Settings has no tab button (it opens from the header gear),
  // so no tab is highlighted for it.
  function switchTab(tab) {
    if (tab !== 'log') dropLogPage();
    navOnSwitchTab(tab);
    if (tab !== 'log') pruneTrials(null);
    const shown = document.querySelector('.view:not([hidden])');
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== tab; });
    if (!shown || shown.dataset.view !== tab) markEntering(document.querySelector(`.view[data-view="${tab}"]`));
    document.querySelectorAll('.tab').forEach((t) => {
      if (t.dataset.tab === tab) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
    // The window scrolls, not the views, so reset it: each tab should open at its
    // top, not wherever the previous tab was scrolled.
    window.scrollTo(0, 0);
    if (tab === 'dashboard') renderHome();
    if (tab === 'progress') renderProgress();
    if (tab === 'log') renderLogView();
    if (tab === 'history') renderHistory();
    if (tab === 'manage') renderManage();
    if (tab === 'settings') renderSettings();
    updateSessionUI();
  }

  // Settings opens from the header gear, not a tab, so remember the active tab to
  // return to on close.
  let lastTabBeforeSettings = 'dashboard';
  // Sync the Profile height and age inputs on entry only: doing it in the general
  // re-render would overwrite a value typed but not saved (see renderSettings()).
  // Height is also resynced when the length unit changes, since the fields change.
  // What the height fields showed when filled, so saving without touching them keeps the
  // exact stored height instead of the rounded display value.
  let profileHeightShown = null;
  const profileHeightKey = () => (state.settings.lengthUnit === 'cm'
    ? document.getElementById('profileHeightCm').value
    : `${document.getElementById('profileHeightFt').value}|${document.getElementById('profileHeightIn').value}`);
  function syncProfileHeightInputs() {
    if (state.settings.lengthUnit === 'cm') {
      document.getElementById('profileHeightCm').value = state.profile.heightCm ? round(state.profile.heightCm, 1) : '';
    } else {
      const { ft, inch } = state.profile.heightCm ? cmToFtIn(state.profile.heightCm) : { ft: '', inch: '' };
      document.getElementById('profileHeightFt').value = ft;
      document.getElementById('profileHeightIn').value = inch;
    }
    profileHeightShown = profileHeightKey();
    document.getElementById('profileAge').value = state.profile.age != null ? state.profile.age : '';
  }

  function openSettings() {
    // The header gear sits outside <main>, so it can be pressed while Settings is
    // already open. Re-capturing then would find no active tab and reset the return
    // tab to 'dashboard', so skip it.
    if (!document.getElementById('view-settings').hidden) return;
    const activeTab = document.querySelector('.tab[aria-current="page"]');
    lastTabBeforeSettings = activeTab ? activeTab.dataset.tab : 'dashboard';
    switchTab('settings');
    syncProfileHeightInputs();
  }
  function closeSettings() {
    switchTab(lastTabBeforeSettings);
  }

  // Redraw everything, after changes that can affect several screens (import,
  // unit change, adding or archiving items). Cheap at this data size.
  function renderAll() {
    applyTheme();
    paintMilestoneButton();
    renderActiveStack();
    renderDashboard();
    renderLogView();
    renderHistory();
    renderManage();
    renderSettings();
  }

  /* Milestones
     js/milestones.js works every path out from the plain log built here, after each save;
     js/milestone-views.js draws the page, the exercise fold and the after-workout sheet.
     Only the steps already seen (and backup days) are stored. Bodyweight exercises that
     share a name (Push-ups in Routine and in a workout) count as one. */
  const MILESTONE_STD = { 'shoulder-press': 'ohp' };
  const WORKOUT_CATS = ['lifts', 'bodyweight', 'cardio', 'days'];
  let milestoneGroup = new Map();

  function repFamily(ex) {
    const n = normName(ex.name);
    if (/\b(pull|chin) ?ups?\b/.test(n)) return 'pull';
    if (/\bpush ?ups?\b/.test(n)) return 'push';
    if (/\bdips?\b/.test(n)) return 'dip';
    return 'other';
  }
  function cardioSport(ex) {
    if (isRunning(ex)) return 'run';
    const n = normName(ex.name);
    if (/bike|cycl|ride|spin/.test(n)) return 'ride';
    if (/walk|hike/.test(n)) return 'walk';
    if (/swim/.test(n)) return 'swim';
    if (/\brow/.test(n)) return 'row';
    return 'other';
  }

  function milestoneLog() {
    const s = state.settings;
    const today = todayISO();
    const sex = state.profile.sex;
    const bw = currentBodyWeightLb();
    const levelsOn = shown('showStrengthLevel') && sex && bw;
    const workSets = (en) => (en.sets || []).filter((st) => !st.warmup && st.reps > 0);
    const byDate = (a, b) => a.date.localeCompare(b.date);
    const log = {
      today, kg: s.weightUnit === 'kg', km: s.distanceUnit === 'km', litres: s.volumeUnit !== 'flOz',
      lifts: [], reps: [], holds: [], cardio: [], habits: [], targets: [], routines: [],
      workoutDays: [], firsts: [], areaDays: [], weekTarget: workoutWeeks().goal,
    };
    const reps = new Map();
    milestoneGroup = new Map();
    const dated = state.entries.filter((en) => en.date <= today).sort(byDate);
    const entriesOf = new Map();
    dated.forEach((en) => entriesOf.set(en.exerciseId, [...(entriesOf.get(en.exerciseId) || []), en]));

    const names = new Map();
    state.exercises.forEach((ex) => names.set(normName(ex.name), (names.get(normName(ex.name)) || 0) + 1));
    const label = (ex) => (names.get(normName(ex.name)) > 1 ? exerciseLabel(ex) : ex.name);
    state.exercises.forEach((ex) => {
      const list = entriesOf.get(ex.id) || [];
      if (!F.exerciseTracked(s, ex) || !list.length) return;
      const daily = isDailyEx(ex);
      if (ex.kind === 'weight') {
        const key = exStandardKey(ex);
        const cuts = levelsOn && key && S.strengthThresholds(key, sex, bw);
        log.lifts.push({
          id: ex.id, name: label(ex), barbell: ex.equipment === 'barbell', std: MILESTONE_STD[key] || key,
          cuts: cuts && cuts.length === 5 ? cuts : null, goal: ex.goal > 0 ? ex.goal : null,
          sets: list.flatMap((en) => workSets(en).filter((st) => st.weight > 0).map((st) => ({ date: en.date, w: st.weight, r: st.reps, e1rm: S.estimateOneRM(st.weight, st.reps)?.value || null }))),
        });
      } else if (ex.kind === 'reps' && isTimed(ex)) {
        const sets = list.flatMap((en) => workSets(en).filter((st) => !st.addedWeight).map((st) => ({ date: en.date, sec: st.reps })));
        if (sets.length) log.holds.push({ id: ex.id, name: label(ex), goal: !daily && ex.goal > 0 ? ex.goal : null, sets });
      } else if (ex.kind === 'reps') {
        const sets = list.flatMap((en) => workSets(en).filter((st) => !st.addedWeight).map((st) => ({ date: en.date, r: st.reps })));
        const name = normName(ex.name);
        const group = reps.get(name) || { id: ex.id, name: ex.name, daily, family: repFamily(ex), cuts: null, goal: null, sets: [] };
        if (group.daily && !daily) Object.assign(group, { id: ex.id, name: ex.name, daily: false });
        const key = exStandardKey(ex);
        const cuts = levelsOn && key && S.strengthThresholds(key, sex, bw);
        if (cuts && cuts.length === 5) group.cuts = cuts;
        if (!daily && ex.goal > 0) group.goal = ex.goal;
        group.sets.push(...sets);
        reps.set(name, group);
        milestoneGroup.set(ex.id, name);
        if (daily && ex.goal > 0) {
          const days = new Map();
          sets.forEach((st) => days.set(st.date, (days.get(st.date) || 0) + st.r));
          log.targets.push({ id: ex.id, name: ex.name, target: ex.goal, days: [...days].map(([date, value]) => ({ date, value })) });
        }
      } else if (ex.kind === 'cardio') {
        const run = isRunning(ex) && shown('showPaceLevel') && sex;
        log.cardio.push({
          id: ex.id, name: label(ex), sport: cardioSport(ex), distanceGoal: ex.distanceGoal || null, paceGoal: ex.paceGoal || null,
          sessions: list.map((en) => {
            const lvl = run ? S.runLevel(sex, state.profile.age, en.distance, en.duration) : null;
            return { date: en.date, mi: en.distance || 0, sec: en.duration || 0, tier: lvl ? lvl.tier - 1 : null };
          }),
        });
      } else if (ex.kind === 'habit') {
        if (isRoutine(ex)) log.routines.push({ id: ex.id, name: ex.name, dates: list.map((en) => en.date) });
        else {
          const per = new Map();
          list.forEach((en) => per.set(en.date, (per.get(en.date) || 0) + 1));
          log.habits.push({ id: ex.id, name: ex.name, dates: [...per].filter(([, n]) => n >= (ex.goal || 1)).map(([d]) => d) });
        }
      }
      if (!daily && list.length) {
        log.firsts.push({ id: ex.id, date: list[0].date });
        const areas = [...new Set(exerciseMuscles(ex).primary.map((m) => MUSCLE_AREA[m]).filter(Boolean))];
        list.forEach((en) => {
          log.workoutDays.push(en.date);
          if (areas.length && (ex.kind === 'cardio' || workSets(en).length)) log.areaDays.push({ date: en.date, areas });
        });
      }
    });
    reps.forEach((group, name) => {
      group.sets.sort(byDate);
      if (group.sets.length) log.reps.push(group);
      state.exercises.forEach((ex) => { if (milestoneGroup.get(ex.id) === name) milestoneGroup.set(ex.id, group.id); });
    });

    const body = domainTracked('measurements');
    const weight = state.trackers.find((t) => t.id === BODY_WEIGHT_TRACKER_ID && !t.archived);
    const readings = weight ? measurementsFor(weight.id).filter((m) => m.date <= today).sort(byDate) : [];
    log.weighins = body && weight ? readings.filter((m) => !m.fromSetup).map((m) => ({ date: m.date, lb: m.value })) : null;
    const start = weight && (weight.baseline > 0 ? weight.baseline : readings.length ? readings[0].value : null);
    log.weightGoal = body && start && weight.goal > 0 && Math.abs(start - weight.goal) >= 2 ? { start, goal: weight.goal } : null;
    const others = activeTrackers().filter((t) => t.kind === 'metric' && t.id !== BODY_WEIGHT_TRACKER_ID).map((t) => t.id);
    log.measureDates = body ? state.measurements.filter((m) => others.includes(m.trackerId) && !m.fromSetup && m.date <= today).map((m) => m.date) : null;
    const sleep = body && activeTrackers().find((t) => t.kind === 'sleep');
    log.sleep = sleep ? measurementsFor(sleep.id).filter((m) => m.date <= today).map((m) => ({ date: m.date, hours: m.value })) : null;
    log.water = domainTracked('water') ? state.waterEntries.filter((w) => w.date <= today).map((w) => ({ date: w.date, ml: w.amountMl })) : null;
    log.waterGoal = state.water.goalMl;
    log.food = domainTracked('food') ? state.food.entries.filter((f) => f.date <= today).map((f) => ({ date: f.date, protein: f.protein || 0 })) : null;
    const protein = s.macroGoals && s.macroGoals.protein;
    log.proteinGoal = protein && protein.enabled && protein.goal > 0 ? protein.goal : null;
    log.activity = [...activityDays()].filter((d) => d <= today);
    log.backups = [...(s.backupDays || []), s.lastBackupAt].filter(Boolean);
    const made = state.exercises.map((ex) => ex.createdAt).filter(Boolean).sort()[0];
    log.firstDate = made ? localDateISO(new Date(made)) : log.activity.slice().sort()[0] || null;
    return log;
  }

  function milestoneResults() {
    if (!state || !state.settings.milestones) return [];
    if (!milestoneCache) milestoneCache = window.FitMilestones.evaluate(milestoneLog());
    return milestoneCache;
  }
  function milestoneExerciseId(ex) {
    milestoneResults();
    return milestoneGroup.get(ex.id) || ex.id;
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

  // After a save: anything newly earned is announced once. While other lifts are still open
  // it waits for the last one; quiet paths only show on the page.
  function watchMilestones() {
    if (!state || needsSetup || needsRecovery) return;
    if (!state.settings.milestones) { knownEarned = null; heldMilestones = []; paintMilestoneButton(); return; }
    const earned = earnedSteps();
    paintMilestoneButton(earned);
    if (!knownEarned) {
      knownEarned = earned;
      if (state.settings.milestonesSeen == null) {
        state.settings.milestonesSeen = [...earned.keys()];
        if (save() && earned.size) toast(`Found ${plural(earned.size, 'milestone')} in your history.`, { kind: 'award', label: 'See', run: () => msUI.show('hub') });
      }
      return;
    }
    const fresh = [...earned].filter(([k]) => !knownEarned.has(k)).map(([, x]) => x).filter((x) => x.r.path.loud !== 'quiet');
    knownEarned = earned;
    const after = state.settings.milestoneAfterSave;
    if (after === 'off') { heldMilestones = []; return; }
    if ((state.pendingLifts || []).length) { heldMilestones.push(...fresh); return; }
    const all = [...heldMilestones.filter((x) => earned.has(x.s.key)), ...fresh];
    heldMilestones = [];
    if (!all.length) return;
    const note = byId('toast');
    const saved = !note.hidden && note.classList.contains('is-done') ? note.querySelector('.toast-text').textContent : '';
    const workout = all.some((x) => x.r.path.loud === 'sheet' && WORKOUT_CATS.includes(x.r.path.cat));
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
    seen: seenMilestones,
    markSeen: (keys) => {
      const seen = seenMilestones();
      if (keys.every((k) => seen.has(k)) && seen.size === keys.length) return;
      state.settings.milestonesSeen = keys;
      if (save()) paintMilestoneButton();
    },
    notify: toast,
    icons: { close: CLOSE_ICON_SVG, back: BACK_CHEVRON_ICON_SVG, chev: CHEVRON_RIGHT_SVG, check: STATIC_ICONS.tick, target: itemIconSvg('target') },
  });

  const labUI = window.FitLabViews({
    read: labRows,
    write: writeLabs,
    today: todayISO,
    esc: escapeHtml,
    open: openModal,
    close: closeModal,
    closeIcon: CLOSE_ICON_SVG,
    arrow: CHEVRON_RIGHT_SVG,
    icon: itemIconHtml,
    notify: toast,
    download: downloadJson,
    tracker: () => openTrackerForm(null),
    charts: () => goCharts('measurements', '#bodyLabs'),
  });
  function wireEvents() {
    arrangeLists();
    wireBmiBars();
    wireGoalReads();
    buildSettings();
    byId('multiMeasure').onclick = () => openBatch();
    byId('logTrackerSearch').addEventListener('input', renderLogTrackerList);
    wireSessions();
    document.getElementById('setupNextBtn').addEventListener('click', goSetupNext);
    document.getElementById('setupBackBtn').addEventListener('click', goSetupBack);
    document.getElementById('setupSkipBtn').addEventListener('click', skipSetupStep);

    document.getElementById('tabbar').addEventListener('click', (ev) => {
      const btn = ev.target.closest('.tab');
      if (btn) switchTab(btn.dataset.tab);
    });

    const liftSettings = document.getElementById('liftSettingsBtn');
    liftSettings.disabled = !Progression;
    liftSettings.addEventListener('click', openLiftSettings);
    document.getElementById('openSettingsBtn').addEventListener('click', openSettings);
    document.querySelectorAll('[data-action="close-settings"]').forEach((btn) => btn.addEventListener('click', closeSettings));

    document.getElementById('dismissSetupReviewBtn').addEventListener('click', dismissSetupReviewPrompt);
    document.getElementById('openSetupReviewBtn').addEventListener('click', openSetupReviewModal);

    document.getElementById('logExercise').addEventListener('change', (ev) => {
      if (ev.target.value === '__add_new__') {
        openExerciseForm(null);
        ev.target.value = '';
        return;
      }
      const id = ev.target.value;
      if (!roomForActive(id, () => { ev.target.value = id; ev.target.dispatchEvent(new Event('change')); })) { ev.target.value = byId('logDynamicFields').dataset.exercise || ''; return; }
      if (focusedSets(exerciseById(id))) seenActive(id);
      logEx.pickerOpen = false;
      logWorkoutBorrowed = isDailyEx(exerciseById(ev.target.value));
      showLogFields(document.getElementById('logDynamicFields'), exerciseById(ev.target.value));
      syncLogWorkoutUI();
      renderRecentEntries();
    });
    wireLogExercisePicker();
    document.getElementById('streakCard').addEventListener('click', streakDetails);
    document.getElementById('homeNoticeAction').addEventListener('click', () => homeNotice && homeNotice.run());
    document.getElementById('homeNoticeLater').addEventListener('click', () => homeNotice && homeNotice.later());
    document.getElementById('recentHistoryBtn').addEventListener('click', () => switchTab('history'));
    wireManageExercises();
    wireManageDaily();
    wireFoodLog();
    wireManageFood();
    document.getElementById('logForm').addEventListener('submit', handleLogSubmit);
    document.getElementById('logDate').addEventListener('change', () => {
      const ex = exerciseById(document.getElementById('logExercise').value);
      refreshLiftTip(ex);
    });

    // Reuses renderLogMeasurementForm() for the label and the quality field.
    document.getElementById('logTracker').addEventListener('change', () => { renderLogMeasurementForm(); renderRecentEntries(); });
    document.getElementById('logMeasurementForm').addEventListener('submit', handleLogMeasurementSubmit);
    wireLogMeasurementForm();
    wireChipPicker(document.getElementById('logSleepQuality'));

    document.getElementById('logWaterCustomAddBtn').addEventListener('click', () => {
      const raw = parseFloat(document.getElementById('logWaterCustomAmount').value);
      if (Number.isNaN(raw) || raw <= 0) { warn('Enter an amount greater than zero.'); return; }
      logWaterAmount(Units.displayToMl(raw), null);
      document.getElementById('logWaterCustomAmount').value = '';
    });

    document.getElementById('logFoodForm').addEventListener('submit', handleLogFoodSubmit);

    document.getElementById('historyFilter').addEventListener('change', renderHistory);
    byId('manageAreasBtn').onclick = () => { openSettings(); showSettingsPage('areas'); };
    document.addEventListener('change', (ev) => { if (ev.target.matches && ev.target.matches('[data-range-menu]')) onRangeChange(ev.target.value); });
    wireGestures();
    wireSelectPicker();
    watchSheetGrowth();
    wireRangeMenus();
    // The X empties a search field and lists everything again; a tap anywhere else in the
    // field puts the cursor in it. Holding focus on the input keeps the keyboard up.
    document.addEventListener('mousedown', (ev) => { if (ev.target.closest && ev.target.closest('.search-clear')) ev.preventDefault(); });
    document.addEventListener('click', (ev) => {
      const box = ev.target.closest && ev.target.closest('.search');
      if (!box) return;
      const input = box.querySelector('input');
      if (ev.target.closest('.search-clear')) {
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (ev.target !== input) input.focus();
    });
    // Tapping a muscle on the body map names it and its sets under the figure.
    document.addEventListener('click', (ev) => {
      const shape = ev.target.closest && ev.target.closest('.mm [data-muscle]');
      if (!shape) return;
      const wrap = shape.closest('.mm-wrap');
      wrap.querySelectorAll('.is-picked').forEach((p) => p.classList.remove('is-picked'));
      wrap.querySelectorAll(`[data-muscle="${shape.dataset.muscle}"]`).forEach((p) => p.classList.add('is-picked'));
      const pick = wrap.querySelector('.mm-pick');
      const [name, ...rest] = shape.querySelector('title').textContent.split(': ');
      pick.innerHTML = `<b>${escapeHtml(name)}</b> · ${escapeHtml(rest.join(': ').replace(/^recovering, /, '').replace(/ this week$/, ''))}`;
    });
    document.getElementById('logLightSwitch').addEventListener('click', (ev) => ev.currentTarget.setAttribute('aria-checked', String(!isOn(ev.currentTarget))));
    document.getElementById('view-manage').addEventListener('click', (ev) => {
      if (ev.target.closest('button, a, input, select')) return;
      const row = ev.target.closest('.entry-row.is-manage');
      if (row && row.dataset.exerciseId) openExerciseDetail(row.dataset.exerciseId);
      else if (row && row.dataset.trackerId) openTrackerDetail(row.dataset.trackerId);
    });
    // historyCategorySegmented's buttons are wired by renderHistoryCategorySegmented()
    // on each rebuild; manageCategorySegmented does the same via setManageCategory().
    function moveCalendar(amount) {
      if (calendarExpanded) {
        calendarMonth.setMonth(calendarMonth.getMonth() + amount);
        calendarAnchor = localDateISO(calendarMonth);
      } else {
        calendarAnchor = addDays(calendarAnchor, amount * 7);
        calendarMonth = new Date(calendarAnchor + 'T12:00:00');
        calendarMonth.setDate(1);
        if (historySelectedDate) historySelectedDate = calendarAnchor;
      }
      renderHistory();
    }
    document.getElementById('calPrevBtn').onclick = () => moveCalendar(-1);
    document.getElementById('calNextBtn').onclick = () => moveCalendar(1);
    document.getElementById('historyMode').onclick = () => {
      calendarExpanded = !calendarExpanded;
      if (calendarExpanded) {
        calendarMonth = new Date(calendarAnchor + 'T12:00:00');
        calendarMonth.setDate(1);
      } else if (historySelectedDate) calendarAnchor = historySelectedDate;
      renderHistoryCalendar();
    };
    document.getElementById('historyAll').onclick = () => {
      historySelectedDate = historySelectedDate ? null : todayISO();
      if (historySelectedDate) {
        calendarAnchor = historySelectedDate;
        calendarMonth = new Date(calendarAnchor + 'T12:00:00');
        calendarMonth.setDate(1);
      }
      renderHistory();
    };
    document.getElementById('weekFold').ontoggle = renderHistoryWeek;

    // manageCategorySegmented's buttons are wired inline by
    // setManageCategory() itself, same as historyCategorySegmented above.
    document.querySelectorAll('[data-action="add-exercise"]').forEach((btn) => btn.addEventListener('click', () => openExerciseForm(null)));
    document.querySelectorAll('[data-action="add-tracker"]').forEach((btn) => btn.addEventListener('click', () => labUI.entry()));
    document.querySelectorAll('[data-action="add-cup"]').forEach((btn) => btn.addEventListener('click', () => openCupForm(null)));
    document.getElementById('homeFoodPencil').addEventListener('click', () => openManageCategory('food'));
    document.getElementById('goalsOpenBtn').addEventListener('click', () => switchTab('progress'));
    document.querySelectorAll('[data-action="open-catalog"]').forEach((btn) => btn.addEventListener('click', () => openCatalogSheet(btn.dataset.catTabOpen)));
    document.querySelectorAll('[data-action="add-saved-food"]').forEach((btn) => btn.addEventListener('click', () => openSavedFoodForm(null)));

    // Macro toggle and goal rows are wired by delegation in renderFoodManagePanel(),
    // not here, because MACRO_KEYS can grow.
    document.getElementById('saveWaterGoalBtn').addEventListener('click', () => {
      const raw = parseFloat(document.getElementById('waterGoalInput').value);
      const blank = document.getElementById('waterGoalInput').value.trim() === '';
      if (!blank && !(raw > 0)) { warn('Enter a goal above zero, or clear the field to remove it.'); return; }
      const goalMl = blank ? null : fieldCanon(document.getElementById('waterGoalInput'), Units.displayToMl);
      if (goalMl != null && tooBigWater(goalMl)) { warn(WATER_TOO_BIG); return; }
      state.water.goalMl = goalMl;
      state.settings.waterGuide = false;
      if (!save()) return;
      toast(blank ? 'Water goal removed' : 'Water goal saved');
      renderManage();
      renderDashboard();
    });

    // Turning a domain off hides it from Log/History/Goals without touching logged data.
    Object.entries(settingSwitches).forEach(([id, key]) => {
      document.getElementById(id).addEventListener('click', () => {
        const area = AREAS.find((x) => x.setting === key);
        if (area) { if (state.settings[key]) turnAreaOff(area.key); else turnAreaOn(area.key); return; }
        state.settings[key] = !state.settings[key];
        if (!save()) return;
        renderAll();
        if (key === 'coach' && state.settings.coach && coachNeeds().length) openCoachSheet(coachNeeds());
      });
    });

    byId('milestoneAfter').addEventListener('click', (e) => {
      const b = e.target.closest('[data-after]');
      if (!b || b.dataset.after === state.settings.milestoneAfterSave) return;
      state.settings.milestoneAfterSave = b.dataset.after;
      if (save()) renderAll();
    });
    byId('openMilestonesBtn').addEventListener('click', () => {
      if (byId('toast').classList.contains('is-award')) hideNote(noteSeq);
      msUI.show('hub');
    });

    byId('rateSets').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rate]');
      if (!b || b.dataset.rate === rateSets()) return;
      setRateSets(b.dataset.rate);
      if (save()) renderAll();
    });

    Object.entries(homeSwitches).forEach(([id, key]) => {
      document.getElementById(id).addEventListener('click', () => {
        state.settings.homeSections = Object.assign({}, HOME_SECTION_DEFAULTS, state.settings.homeSections, { [key]: !homeSectionOn(key) });
        if (!save()) return;
        renderAll();
      });
    });

    // Nutrition calculator: its settings only drive the live preview. The target
    // numbers are written into macroGoals only by "Apply to daily goals"
    // (applyNutritionCalcTargets()).
    document.getElementById('calorieModeSegmented').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-calorie-mode]');
      if (!b) return;
      setCalorieMode(b.dataset.calorieMode);
      if (!save()) return;
      renderManage();
      renderDashboard();
    });
    document.getElementById('nutritionActivityLevel').addEventListener('change', (ev) => {
      state.settings.nutritionCalc.activityLevel = ev.target.value;
      if (!save()) return;
      renderManage();
    });
    document.getElementById('nutritionGoalSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.settings.nutritionCalc.goal = btn.dataset.goalChoice;
      if (!save()) return;
      renderManage();
    });
    document.getElementById('applyNutritionCalcBtn').addEventListener('click', () => {
      const calc = state.settings.nutritionCalc;
      const applied = applyNutritionCalcTargets(calc.activityLevel, calc.goal);
      if (!applied) { warn('Set your height, age, sex, and a logged body weight first.'); return; }
      if (!save()) return;
      toast('Calorie and protein goals applied');
      renderManage();
      renderDashboard();
    });

    document.getElementById('themeSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.settings.theme = btn.dataset.themeChoice;
      if (!save()) return;
      applyTheme(); renderSettings();
    });
    document.getElementById('weightUnitSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.settings.weightUnit = btn.dataset.unitChoice;
      if (!save()) return;
      renderAll();
    });
    document.getElementById('distanceUnitSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.settings.distanceUnit = btn.dataset.unitChoice;
      if (!save()) return;
      renderAll();
    });
    document.getElementById('lengthUnitSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.settings.lengthUnit = btn.dataset.unitChoice;
      if (!save()) return;
      renderAll();
      syncProfileHeightInputs(); // a unit switch changes which fields show, so this one must resync
    });
    document.getElementById('volumeUnitSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.settings.volumeUnit = btn.dataset.unitChoice;
      if (!save()) return;
      renderAll();
    });

    const profilePanels = { height: 'profilePanelHeight', age: 'profilePanelAge', sex: 'profilePanelSex' };
    const closeProfilePanels = () => {
      Object.values(profilePanels).forEach((id) => { document.getElementById(id).hidden = true; });
      document.querySelectorAll('[data-profile-row]').forEach((r) => r.setAttribute('aria-expanded', 'false'));
      document.getElementById('profileSaveRow').hidden = true;
    };
    document.getElementById('profileList').addEventListener('click', (ev) => {
      const row = ev.target.closest('[data-profile-row]'); if (!row) return;
      const key = row.dataset.profileRow;
      const panel = document.getElementById(profilePanels[key]);
      const opening = panel.hidden;
      closeProfilePanels();
      if (opening) {
        panel.hidden = false;
        row.setAttribute('aria-expanded', 'true');
        document.getElementById('profileSaveRow').hidden = key === 'sex';
      }
    });
    document.getElementById('profileSexSegmented').addEventListener('click', (ev) => {
      const btn = ev.target.closest('button'); if (!btn) return;
      state.profile.sex = btn.dataset.sexChoice || null;
      recomputeStandardGoals();
      if (!save()) return;
      renderAll();
    });
    document.getElementById('saveProfileBtn').addEventListener('click', () => {
      let heightCm = null;
      let heightOutOfRange = false;
      if (state.settings.lengthUnit === 'cm') {
        const raw = parseFloat(document.getElementById('profileHeightCm').value);
        if (!Number.isNaN(raw) && raw > 0) {
          if (raw >= MIN_HEIGHT_CM && raw <= MAX_HEIGHT_CM) heightCm = raw;
          else heightOutOfRange = true;
        }
      } else {
        const ft = parseFloat(document.getElementById('profileHeightFt').value) || 0;
        const inch = parseFloat(document.getElementById('profileHeightIn').value) || 0;
        const totalIn = ft * 12 + inch;
        if (totalIn > 0) {
          const cm = Units.displayToCm(totalIn);
          if (cm >= MIN_HEIGHT_CM && cm <= MAX_HEIGHT_CM) heightCm = cm;
          else heightOutOfRange = true;
        }
      }
      const rawAge = parseInt(document.getElementById('profileAge').value, 10);
      let ageOutOfRange = false;
      let age = null;
      if (!Number.isNaN(rawAge)) {
        if (rawAge >= MIN_AGE && rawAge <= MAX_AGE) age = rawAge;
        else ageOutOfRange = true;
      }
      // Reject the whole save rather than silently clearing an out-of-range height or age.
      if (heightOutOfRange || ageOutOfRange) {
        const what = heightOutOfRange && ageOutOfRange ? 'Height and age' : heightOutOfRange ? 'Height' : 'Age';
        warn(`${what} looks out of range. Check the value before saving.`);
        return;
      }
      if (profileHeightKey() !== profileHeightShown) state.profile.heightCm = heightCm;
      state.profile.age = age;
      if (!save()) return;
      profileHeightShown = profileHeightKey();
      toast('Profile saved');
      closeProfilePanels();
      // renderAll() refreshes the calculator preview in Manage > Food. Do not
      // re-apply into macroGoals here: only "Apply to daily goals" does that, so a
      // Profile edit never overwrites goals.
      renderAll();
    });

    document.getElementById('aboutNumbersBtn').addEventListener('click', openReferencesModal);
    document.getElementById('exportBtn').addEventListener('click', exportBackup);
    document.getElementById('eraseAllBtn').addEventListener('click', eraseAllData);
    let importFromSetup = false;
    document.getElementById('importBtn').addEventListener('click', () => { importFromSetup = false; document.getElementById('importFile').click(); });
    document.getElementById('setupRestoreBtn').addEventListener('click', () => { importFromSetup = true; document.getElementById('importFile').click(); });
    document.getElementById('importFile').addEventListener('change', (ev) => {
      const file = ev.target.files[0];
      if (file) importBackup(file, importFromSetup && needsSetup);
      ev.target.value = '';
    });

    document.getElementById('modalBackdrop').addEventListener('click', closeModal);
    document.body.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-action="close-modal"]')) closeModal();
    });

    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (state.settings.theme === 'system') applyTheme();
      });
    }
  }

  /* Data recovery screen
     Shown instead of the app when load() could not read an existing saved payload. It offers an
     explicit choice instead of discarding data that may be salvageable. */

  function showRecoveryScreen() {
    hideAppChrome();
    switchTab('recover');
    document.getElementById('recoverExportBtn').addEventListener('click', () => {
      downloadJson(`fit-log-recovery-${todayISO()}.json`, rawCorrupt || '');
      toast('Recovery file downloaded');
    });
    document.getElementById('recoverResetBtn').addEventListener('click', () => {
      confirmDialog(
        'Permanently delete this data?',
        "This clears the data Fit Log couldn't read and starts fresh. Export a recovery file first if you haven't already. This can't be undone.",
        'Delete and start fresh',
        () => {
          try { localStorage.removeItem(BEFORE_UPGRADE_KEY); localStorage.removeItem(STORAGE_KEY); } catch (e) { warn('Could not erase: your browser blocked access to storage.'); return; }
          location.reload();
        },
        { danger: true }
      );
    });
  }

  function init() {
    // Tag the initial history entry and push a guard entry above it, so a Back press
    // on a fresh Dashboard has something to pop and the "press back again to exit"
    // warning can run (see "Back-button / swipe-back step navigation").
    history.replaceState({ nav: 'base' }, '');
    history.pushState({ nav: 'exit-guard' }, '');
    hydrateStaticIcons();
    // Catalog and tidy rows are divs with role=button/checkbox; give them the keys a button has.
    document.addEventListener('keydown', (ev) => {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('.cat-row[role]')) { ev.preventDefault(); ev.target.click(); }
      // A lone amount field outside a form: Enter presses the button next to it.
      if (ev.key === 'Enter' && ev.target.dataset && ev.target.dataset.enterClicks) {
        const btn = document.getElementById(ev.target.dataset.enterClicks);
        if (btn) { ev.preventDefault(); btn.click(); }
      }
    });
    // Bare buttons outside a <form> default to type=submit; make that explicit.
    document.querySelectorAll('button:not([type])').forEach((b) => { if (!b.closest('form')) b.type = 'button'; });
    load();
    let waiting = null;
    if (state) { restoreSessions(); waiting = restoreDrafts(); }
    // wireEvents() only attaches listeners and reads no state, so it is safe in
    // recovery mode; the recovery screen's confirm dialog needs it.
    wireEvents();
    if (needsRecovery) { showRecoveryScreen(); registerServiceWorker(); return; }
    applyTheme();
    document.getElementById('logDate').value = todayISO();
    document.getElementById('logMeasurementDate').value = todayISO();
    window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); installPrompt = ev; if (!needsSetup) renderHome(); });
    if (needsSetup) startSetupWizard();
    else { renderAll(); if (waiting) resumeDraft(waiting); markEntering(document.querySelector('.view:not([hidden])')); keepStorage(); watchMilestones(); }
    wireLiveSync();
    registerServiceWorker();
    setTimeout(loadMoreArt, 400);
  }

  // Drawings for the rarer movements come in a second file once the app is showing, so
  // opening it stays quick; the service worker keeps both for offline use.
  function loadMoreArt() {
    if (!window.FitExerciseArt) return;
    const s = document.createElement('script');
    s.src = 'js/exercise-art-more.js';
    // Only lists and pictures are redrawn: a form being filled in keeps what was typed.
    s.onload = () => {
      if (needsSetup) return;
      renderHome();
      renderHistory();
      renderExerciseManageList();
      if (!byId('logExercisePicker').hidden) renderLogExercisePicker();
      const ex = exerciseById(byId('logExercise').value);
      if (ex && !byId('logForm').hidden) renderLiftPicture(ex);
    };
    document.body.append(s);
  }

  /* Staying current: other tabs and midnight
     1. Two tabs (or a tab and the installed app) share one localStorage key. Each keeps its
        own in-memory copy and rewrites the whole key on every save, so the later save would
        silently erase the other tab's changes. The `storage` event tells this tab when
        another one saved; it adopts that data instead of overwriting it.
     2. A tab left open past midnight keeps showing yesterday as "today". When the date
        changes, any date the user hasn't deliberately moved is advanced. */
  function wireLiveSync() {
    window.addEventListener('storage', (ev) => {
      if (ev.key !== STORAGE_KEY && ev.key !== null) return;
      // Another tab erased everything: reload so this one doesn't write its old data back.
      if (!ev.newValue) { location.reload(); return; }
      if (needsRecovery || needsSetup) return;
      let incoming;
      try {
        const parsed = JSON.parse(ev.newValue);
        if (typeof parsed.version === 'number' && parsed.version > SCHEMA_VERSION) dataIsNewer = true;
        incoming = upgradeData(parsed);
      } catch (e) { return; }
      const active = document.getElementById('logDynamicFields');
      knownEarned = null;
      milestoneCache = null;
      const before = state.pendingLifts || [];
      const after = incoming.pendingLifts || [];
      state = incoming;
      // Replace only the affected drafts, including a plan finished in another window.
      for (const id of new Set([...before, ...after].map(p => p?.exerciseId).filter(Boolean))) {
        if (JSON.stringify(before.find(p => p?.exerciseId === id)) === JSON.stringify(after.find(p => p?.exerciseId === id))) continue;
        if (active.dataset.exercise === id) {
          active.dataset.exercise = '';
          byId('logNote').value = '';
          byId('logDate').value = todayISO();
        }
        dropDraft(id);
        restoreSessions(id);
      }
      // Open sheets hold references into the old state, so close them rather than let a save
      // write stale objects back.
      if (!modalRoot().hidden) closeModal();
      renderAll();
      if (dataIsNewer) warnNewerData(); else toast('Updated from another window.', { kind: 'info' });
    });

    let lastSeenDay = todayISO();
    const checkNewDay = () => {
      const today = todayISO();
      if (today === lastSeenDay || needsRecovery || needsSetup) return;
      const wasMonth = calendarMonth.getFullYear() === Number(lastSeenDay.slice(0, 4)) && calendarMonth.getMonth() + 1 === Number(lastSeenDay.slice(5, 7));
      ['logDate', 'logMeasurementDate', 'logFoodDate', 'savedFoodDate'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.disabled && el.value === lastSeenDay) el.value = today;
      });
      if (historySelectedDate === lastSeenDay) calendarAnchor = historySelectedDate = today;
      if (wasMonth) { calendarMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 1); }
      lastSeenDay = today;
      renderAll();
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNewDay(); });
    window.addEventListener('pageshow', checkNewDay);
    setInterval(checkNewDay, 60000);
  }

  // Registers the service worker, checks for updates when the app returns to the
  // foreground, and offers a reload once one installs (never reloads by itself).
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        const offerReload = () => toast('A new version of Fit Log is ready.', { label: 'Reload', run: () => window.location.reload(), kind: 'update', stay: true });
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) offerReload();
          });
        });
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch((e) => console.warn('Service worker registration failed', e));
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
