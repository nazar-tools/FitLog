/* First-run setup and adding an area later, loaded after app.js and sharing its top level.

   The wizard
   Shown once, only when there is no saved data (see load()). It builds a starting state like
   defaultData(), tailored to the answers; anything skipped can be added later in Manage or
   Settings. */
'use strict';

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

// The step list is computed from the Interests answers (setupStepSequence()),
// so `setupStepIndex` indexes whatever that sequence currently is. Turning an
// interest off removes its step.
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
  // Goal boxes already edited are carried across in pounds; untouched ones follow the new unit.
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
