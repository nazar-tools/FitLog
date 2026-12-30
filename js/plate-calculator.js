/* The plate calculator, loaded after app.js and sharing its top level.
   Barbell lifts get a plates button beside each set's weight. The sheet draws one side of a
   standard bar (45 lb or 20 kg, following the weight unit), adds plates in pairs, and can work
   back from a typed total. Use fills that set's weight. It is a <dialog>, so it opens above the
   Edit entry sheet as well as the Log form without replacing either. */
'use strict';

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
