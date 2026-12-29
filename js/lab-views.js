'use strict';
/* Laboratory views belong to Body. Observations never enter workout goals,
   daily streaks, automatic targets or the public app shell. */
window.FitLabViews = function ({ read, write, today, esc, open, close, closeIcon, arrow, icon, notify, download, charts, tracker }) {
  const L = window.FitLabs;
  const $ = (id) => document.getElementById(id);
  const labIcon =
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3l6 6M16 4 4.5 15.5a3 3 0 1 0 4.2 4.2L20 8M10 10l6 2"/></svg>';
  const date = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const unique = (a) => [...new Set(a)];
  const qty = (n, s) => n + ' ' + s + (n === 1 ? '' : 's');
  const header = (t) =>
    `<div class="modal-title-row"><h2>${esc(t)}</h2><button class="modal-close" data-action="close-modal">${closeIcon}</button></div>`;
  const badge = (r) => (L.status(r) ? `<span class="lab-badge${L.flagged(r) ? ' lab-alert' : ''}">${L.status(r)}</span>` : '');
  const dates = (rows) =>
    unique(rows.map((r) => r.date))
      .sort()
      .reverse();
  const summary = (rows) => qty(L.group(rows).length, 'marker') + ' · ' + qty(dates(rows).length, 'date');
  const info = (r) =>
    [r.time, r.lab, r.method, r.fasting === true ? 'Fasting' : r.fasting === false ? 'Nonfasting' : '']
      .filter(Boolean)
      .map(esc)
      .join(' · ');
  function reset() {
    view.mode = 'all';
    view.open.clear();
  }
  // Opens Bloodwork; a date opens that blood draw.
  function visit(filter = '') {
    sheet(/^\d{4}-\d\d-\d\d$/.test(filter) ? { mode: 'draw', day: filter } : { mode: 'all' });
  }
  // Bloodwork: one full-screen sheet. The list shows each marker once, flagged ones first, in
  // panels that open on a tap; "By draw" shows one collection as tables with the change since
  // the previous result. Tapping a marker opens its page: value, the lab's range as one bar,
  // the history with each value written on it, and every reading with Edit.
  const PANEL_ORDER = ['Lipids', 'Liver', 'Glucose', 'Kidney', 'Chemistry', 'Proteins', 'Hormones', 'Thyroid', 'CBC',
    'Differential · percent', 'Differential · absolute', 'Urinalysis', 'Screening'];
  const panelRank = (p) => (PANEL_ORDER.includes(p) ? PANEL_ORDER.indexOf(p) : PANEL_ORDER.length);
  const tone = (r) => (L.flagged(r) ? 'out' : L.range(r.reference) && L.number(r.result) !== null ? 'in' : 'none');
  const pill = (r) => `<span class="lab-pill is-${tone(r)}">${tone(r) === 'out' ? esc(L.status(r)) : tone(r) === 'in' ? 'In range' : 'No range'}</span>`;
  const shortDate = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' });
  const numbers = (g) => g.filter((r) => L.number(r.result) !== null);
  // The lab's range shaded on a bar scaled to the range and every result, the latest as a dot.
  function bar(g, w = 320, h = 40) {
    const r = g[0], rg = L.range(r.reference), v = L.number(r.result);
    if (v === null) return '';
    const lims = rg ? [rg.min, rg.max].filter((n) => Number.isFinite(n)) : [];
    const vals = numbers(g).map((x) => L.number(x.result));
    let lo = Math.min(...vals, ...lims), hi = Math.max(...vals, ...lims);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.35;
    lo = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
    hi += pad;
    const x = (n) => 6 + ((n - lo) / (hi - lo)) * (w - 12);
    const a = rg && Number.isFinite(rg.min) ? x(rg.min) : 6, b = rg && Number.isFinite(rg.max) ? x(rg.max) : w - 6;
    let s = `<svg class="lab-bar" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">`;
    s += rg ? `<rect class="lab-z-out" x="6" y="10" width="${w - 12}" height="8" rx="4"/><rect class="lab-z-in" x="${a}" y="10" width="${Math.max(0, b - a)}" height="8"/>`
      : `<rect class="lab-z-none" x="6" y="10" width="${w - 12}" height="8" rx="4"/>`;
    lims.forEach((n) => { s += `<text x="${x(n)}" y="34" text-anchor="middle">${n}</text>`; });
    return s + `<circle class="lab-dot is-${tone(r)}" cx="${x(v)}" cy="14" r="6.5"/></svg>`;
  }
  // Results evenly spaced oldest to newest; with `labels`, each value and date is written on it.
  function trend(g, w, h, labels) {
    const pts = numbers(g).slice().reverse();
    if (pts.length < 2) return labels ? `<p class="lab-note">One result so far, ${date(g[0].date)}.</p>` : '<span class="lab-first">first</span>';
    const vals = pts.map((r) => L.number(r.result)), lo = Math.min(...vals), hi = Math.max(...vals);
    const side = labels ? 26 : 4, top = labels ? 20 : 4, bottom = labels ? 20 : 4;
    const X = (i) => side + (i / (pts.length - 1)) * (w - 2 * side);
    const Y = (v) => top + (hi === lo ? 0.5 : 1 - (v - lo) / (hi - lo)) * (h - top - bottom);
    let s = `<svg class="lab-trend" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline class="lab-line" points="${pts.map((r, i) => `${X(i)},${Y(vals[i])}`).join(' ')}"/>`;
    pts.forEach((r, i) => {
      s += `<circle class="lab-pt is-${tone(r)}" cx="${X(i)}" cy="${Y(vals[i])}" r="${labels ? 3.5 : 2.5}"/>`;
      if (labels) s += `<text class="lab-v" x="${X(i)}" y="${Y(vals[i]) - 8}" text-anchor="middle">${esc(r.result)}</text><text x="${X(i)}" y="${h - 3}" text-anchor="middle">${shortDate(r.date)}</text>`;
    });
    return s + '</svg>';
  }
  const row = (g, i) => {
    const r = g[0];
    return `<button type="button" class="lab-row" data-mk="${i}">
      <span class="lab-row-name"><b>${esc(r.marker)}</b><small>${date(r.date)}${r.reference ? ' · ' + esc(r.reference) : ''}</small></span>
      <span class="lab-row-trend">${numbers(g).length ? trend(g, 64, 26, false) : ''}</span>
      <span class="lab-row-end"><span class="lab-row-value"><b class="is-${tone(r)}">${esc(r.result)}</b>${r.unit ? ` <small>${esc(r.unit)}</small>` : ''}</span>${pill(r)}</span>
    </button>`;
  };
  const view = { mode: 'all', panel: '', day: '', marker: '', open: new Set() };
  let returnTo = null;
  function sheet(next = {}) {
    // A new choice of chip keeps the chip row where it was scrolled to.
    const was = $('modalSheet')?.querySelector('.lab-chips')?.scrollLeft || 0;
    Object.assign(view, next);
    const rows = read();
    if (!rows.length) return start();
    const groups = L.group(rows).sort((a, b) => a[0].marker.localeCompare(b[0].marker));
    if (view.mode === 'marker') {
      const g = groups.find((x) => L.series(x[0]) === view.marker);
      if (g) return markerPage(g);
      view.mode = 'all';
    }
    const days = dates(rows);
    const flagged = groups.filter((g) => L.flagged(g[0]));
    const panels = unique(groups.map((g) => g[0].panel)).sort((a, b) => panelRank(a) - panelRank(b) || a.localeCompare(b));
    const chip = (attrs, label, on) => `<button type="button" class="f-chip${on ? ' is-on' : ''}" aria-pressed="${on}" ${attrs}>${esc(label)}</button>`;
    const chips = chip('data-v="all"', 'All', view.mode === 'all') + (flagged.length ? chip('data-v="flag"', `Outside range · ${flagged.length}`, view.mode === 'flag') : '')
      + chip('data-v="draw"', 'By draw', view.mode === 'draw') + panels.map((p) => chip(`data-p="${esc(p)}"`, p, view.mode === 'panel' && view.panel === p)).join('');
    const folds = {};
    const rowsHtml = (gs) => `<div class="lab-rows">${gs.map((g) => row(g, groups.indexOf(g))).join('')}</div>`;
    const list = (title, gs, foldKey) => {
      if (foldKey) folds[foldKey] = gs;
      const open = !foldKey || view.open.has(foldKey);
      const out = gs.filter((g) => L.flagged(g[0])).length;
      return `<section class="lab-sec">${foldKey ? `<button type="button" class="lab-sec-head" data-fold="${esc(foldKey)}" aria-expanded="${open}"><span>${esc(title)}</span><span class="lab-sec-n">${out ? `<span class="lab-pill is-out">${out} outside</span>` : ''}${qty(gs.length, 'marker')}${arrow}</span></button>`
        : `<h3 class="lab-sec-title">${esc(title)}</h3>`}
        ${open ? rowsHtml(gs) : ''}</section>`;
    };
    let body = '';
    if (view.mode === 'draw') {
      const day = days.includes(view.day) ? view.day : days[0];
      view.day = day;
      const ofDay = groups.filter((g) => g.some((r) => r.date === day));
      const table = (p) => {
        const gs = ofDay.filter((g) => g[0].panel === p);
        if (!gs.length) return '';
        return `<section class="lab-sec"><h3 class="lab-sec-title">${esc(p)}</h3><div class="lab-table-wrap"><table class="lab-table"><tr><th>Marker</th><th>Result</th><th>Range</th><th>Before</th></tr>${gs.map((g) => {
          const r = g.find((x) => x.date === day), prev = g.find((x) => x.date < day);
          const d = prev && L.number(prev.result) !== null && L.number(r.result) !== null ? Math.round((L.number(r.result) - L.number(prev.result)) * 100) / 100 : null;
          return `<tr data-mk="${groups.indexOf(g)}"><td>${esc(r.marker)}</td><td><b class="is-${tone(r)}">${esc(r.result)}</b></td><td>${esc(r.reference)}</td><td>${prev ? esc(prev.result) : '·'}${d ? `<small>${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</small>` : ''}</td></tr>`;
        }).join('')}</table></div></section>`;
      };
      body = `<div class="f-chips lab-days">${days.map((d) => chip(`data-day="${d}"`, date(d), d === day)).join('')}</div>` + panels.map(table).join('');
    } else if (view.mode === 'flag') body = list('Outside range', flagged);
    else if (view.mode === 'panel') body = list(view.panel, groups.filter((g) => g[0].panel === view.panel));
    else {
      body = (flagged.length ? list('Outside range', flagged) : '') + panels.map((p) => list(p, groups.filter((g) => g[0].panel === p), p)).join('');
      if (panels.length > 1) body = `<div class="lab-folds"><button type="button" class="link-btn" data-folds></button></div>` + body;
    }
    open(`${header('Bloodwork')}
      <p class="lab-sub">Latest draw ${date(days[0])} · ${qty(groups.length, 'marker')}${flagged.length ? ` · <b>${flagged.length} outside range</b>` : ''}</p>
      <div class="f-scroll"><div class="f-chips lab-chips">${chips}</div></div>
      <div class="lab-sheet">${body}</div>
      <button type="button" class="btn btn-secondary btn-block" data-add>Add results</button>`, { tall: true });
    const root = $('modalSheet') || document;
    const chipRow = root.querySelector('.lab-chips');
    chipRow.scrollLeft = was;
    chipRow.querySelector('.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // Panels open and close where they are, so the sheet never jumps back to the top.
    const allBtn = root.querySelector('[data-folds]');
    const paintAll = () => { if (allBtn) allBtn.textContent = panels.every((p) => view.open.has(p)) ? 'Collapse all' : 'Expand all'; };
    const setFold = (head, on) => {
      const k = head.dataset.fold;
      if (on) view.open.add(k); else view.open.delete(k);
      head.setAttribute('aria-expanded', String(on));
      const sec = head.closest('.lab-sec');
      sec.querySelector('.lab-rows')?.remove();
      if (on) sec.insertAdjacentHTML('beforeend', rowsHtml(folds[k]));
    };
    paintAll();
    chipRow.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.v) sheet({ mode: b.dataset.v });
      else if (b.dataset.p) sheet({ mode: 'panel', panel: b.dataset.p });
    };
    root.querySelector('.lab-sheet').onclick = (e) => {
      const fold = e.target.closest('[data-fold]');
      if (fold) { setFold(fold, !view.open.has(fold.dataset.fold)); return paintAll(); }
      if (e.target.closest('[data-folds]')) {
        const on = !panels.every((p) => view.open.has(p));
        root.querySelectorAll('.lab-sheet [data-fold]').forEach((h) => setFold(h, on));
        return paintAll();
      }
      const day = e.target.closest('[data-day]');
      if (day) return sheet({ day: day.dataset.day });
      const mk = e.target.closest('[data-mk]');
      if (mk) sheet({ mode: 'marker', marker: L.series(groups[+mk.dataset.mk][0]), from: view.mode });
    };
    root.querySelector('[data-add]').onclick = () => { returnTo = () => sheet(); choose(); };
  }
  function markerPage(g) {
    const r = g[0];
    open(`<div class="modal-title-row"><button type="button" class="modal-back-link" data-back>‹ Bloodwork</button><button class="modal-close" data-action="close-modal">${closeIcon}</button></div>
      <p class="lab-sub">${esc(r.panel)}</p><h2 class="lab-title">${esc(r.marker)}</h2>
      <div class="card lab-card"><div class="lab-big"><b class="is-${tone(r)}">${esc(r.result)}</b>${r.unit ? `<span>${esc(r.unit)}</span>` : ''}${pill(r)}</div>
        <p class="lab-sub">${date(r.date)}${r.reference ? ` · Lab reference <b>${esc(r.reference)}</b>` : ' · No reference range reported'}</p>${bar(g)}</div>
      ${numbers(g).length ? `<div class="card lab-card"><h3 class="lab-sec-title">History</h3>${trend(g, 320, 120, true)}</div>` : ''}
      <div class="card lab-card"><h3 class="lab-sec-title">Results</h3>${g.map((x, i) => `<div class="lab-reading">
        <span>${date(x.date)}<small>${info(x) || ''}</small>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span>
        <span><b class="is-${tone(x)}">${esc(x.result)}</b>${x.unit ? ` <small>${esc(x.unit)}</small>` : ''}</span>
        <button type="button" class="link-btn" data-edit="${i}">Edit</button></div>`).join('')}
        <button type="button" class="btn btn-secondary btn-block" data-new>+ Log a result</button></div>`, { tall: true });
    const root = $('modalSheet') || document;
    root.querySelector('[data-back]').onclick = () => sheet({ mode: view.from || 'all' });
    root.querySelector('[data-new]').onclick = () => { returnTo = () => sheet(); edit(r, false); };
    root.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => { returnTo = () => sheet(); edit(g[+b.dataset.edit], true); }));
  }
  // Charts > Body: a short card that opens the sheet, with anything outside its range listed.
  function render(root) {
    const rows = read();
    if (!root || !rows.length) return;
    const groups = L.group(rows);
    const flagged = groups.filter((g) => L.flagged(g[0]));
    root.innerHTML = `<div class="card card-list lab-card-home">
      <button type="button" class="pref-link" data-open-labs><span class="setting-icon">${labIcon}</span><span>Lab results<small>${summary(rows)} · Last ${date(dates(rows)[0])}</small></span>${arrow}</button>
      ${flagged.length ? `<div class="lab-rows">${flagged.slice(0, 3).map((g) => row(g, groups.indexOf(g))).join('')}</div>` : ''}</div>`;
    root.querySelector('[data-open-labs]').onclick = () => sheet({ mode: 'all' });
    root.querySelectorAll('[data-mk]').forEach((b) => (b.onclick = () => sheet({ mode: 'marker', marker: L.series(groups[+b.dataset.mk][0]), from: 'all' })));
  }
  // Add tracker: lab markers are offered only to someone who already keeps lab results.
  function entry() {
    if (!read().length) return tracker();
    open(
      header('Add tracker') +
        `<div class="card card-list">
      <button id="ordinaryTracker" class="pref-link">${icon('ruler')}<span>Body measurement<small>Weight, waist, sleep or a custom value</small></span>${arrow}</button>
      <button id="newLab" class="pref-link">${icon('droplets')}<span>Lab marker<small>Result, units and reference range</small></span>${arrow}</button></div>`,
    );
    $('ordinaryTracker').onclick = tracker;
    $('newLab').onclick = () => edit();
  }
  function choose() {
    const groups = L.group(read()).sort((a, b) => a[0].marker.localeCompare(b[0].marker));
    if (!groups.length) return edit();
    open(
      header('Log a lab result') +
        `<input type="search" placeholder="Find a marker" aria-label="Find a marker" id="labFind">
      <div class="btn-row"><button type="button" class="btn btn-secondary" id="addMarker">New marker</button></div><div class="card card-list" id="labChoices"></div>`,
    );
    function update() {
      const q = $('labFind').value.trim().toLowerCase();
      $('labChoices').innerHTML =
        groups
          .map(([r], i) =>
            (r.marker + ' ' + r.panel).toLowerCase().includes(q)
              ? `<button class="pref-link" data-pick-lab="${i}"><span class="setting-icon">${labIcon}</span><span>${esc(r.marker)}<small>${esc([r.panel, r.unit].filter(Boolean).join(' · '))}</small></span>${arrow}</button>`
              : '',
          )
          .join('') || '<p class="lab-empty">No matching marker.</p>';
      $('labChoices')
        .querySelectorAll('button')
        .forEach((b) => (b.onclick = () => edit(groups[+b.dataset.pickLab][0])));
    }
    $('labFind').oninput = update;
    $('addMarker').onclick = () => edit();
    update();
  }
  function edit(seed = null, editing = false) {
    const prior = read(),
      r = editing ? seed : { panel: seed?.panel, marker: seed?.marker, unit: seed?.unit, date: today() };
    const f = (k, label, hint = '', type = 'text', required = false) =>
      `<label class="field"><span class="field-label">${label}</span><input name="${k}" type="${type}" maxlength="${L.fields[k]}" value="${esc(r[k] || '')}" placeholder="${hint}" ${required ? 'required' : ''} ${type === 'date' ? 'max="' + today() + '"' : ''} ${k === 'panel' ? 'list="labPanelList"' : ''}></label>`;
    open(
      header(editing ? 'Edit lab result' : seed ? 'Log lab result' : 'New lab marker') +
        `<form class="form-card" id="labForm">
      ${
        seed && !editing
          ? `<h3>${esc(seed.marker)} · ${esc(seed.unit || seed.panel)}</h3>`
          : f('marker', 'Marker', 'e.g. Ferritin', 'text', true) +
            f('panel', 'Panel', 'e.g. Iron studies', 'text', true) +
            '<datalist id="labPanelList">' +
            unique(read().map((v) => v.panel))
              .map((p) => '<option value="' + esc(p) + '"></option>')
              .join('') +
            '</datalist>'
      }
      <div class="lab-pair">${f('date', 'Collected', '', 'date', true)}${f('time', 'Time', '', 'time')}</div>
      <div class="lab-pair">${f('result', 'Result', 'Number or text', 'text', true)}${seed && !editing ? '' : f('unit', 'Unit', 'ng/mL')}</div>
      ${f('reference', 'Reference from this report', '12–150, <100, ≥60 or text')}
      <p class="field-hint">Leave blank if no range was reported. Use the exact units shown on the report.</p>
      <label class="field"><span class="field-label">Report flag</span><select name="flag">${['', 'High', 'Low', 'Flagged'].map((v) => `<option value="${v}" ${r.flag === v ? 'selected' : ''}>${v || 'Use numeric range if available'}</option>`).join('')}</select></label>
      ${f('lab', 'Laboratory')}
      <details class="compact-fold"><summary>Method and notes ${arrow}</summary>
      <div class="form-card">${f('method', 'Method')}
      <label class="field">Fasting<select name="fasting"><option value="">Unknown</option><option value="yes" ${r.fasting === true ? 'selected' : ''}>Yes</option><option value="no" ${r.fasting === false ? 'selected' : ''}>No</option></select></label>
      <label class="field">Note<textarea name="note" maxlength="400">${esc(r.note || '')}</textarea></label></div></details>
      <div class="lab-error" role="alert"></div><button class="btn btn-primary" type="submit">Save result</button>
      ${editing ? '<button type="button" id="deleteLab" class="btn-text-danger">Delete result</button>' : ''}</form>`,
    );
    const form = $('labForm');
    form.oninput = () => (form.dataset.dirty = '1');
    const error = (msg) => {
      form.querySelector('.lab-error').textContent = msg;
    };
    function commit(rows, newRow) {
      if (read() !== prior) return error('Data changed in another view. Reopen this result.');
      if (!write(rows)) return error('Could not save. Your previous results are unchanged.');
      delete form.dataset.dirty;
      close();
      const back = returnTo;
      returnTo = null;
      if (back) {
        if (newRow) Object.assign(view, { mode: 'marker', marker: L.series(newRow) });
        back();
      } else {
        reset();
        charts();
      }
      notify(newRow ? 'Result saved' : 'Result deleted');
    }
    if (editing)
      $('deleteLab').onclick = () => {
        if (confirm('Delete this ' + seed.marker + ' result from ' + date(seed.date) + '?')) commit(prior.filter((a) => a !== seed));
      };
    form.onsubmit = (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      if (!fields.fasting) delete fields.fasting;
      else fields.fasting = fields.fasting === 'yes';
      if (seed && !editing) Object.assign(fields, { marker: seed.marker, panel: seed.panel, unit: seed.unit });
      try {
        const others = editing ? prior.filter((x) => x !== seed) : prior;
        const next = L.stage({ format: L.format, results: [fields] }, others, today());
        if (next.skipped.length) return error('A result already exists for this collection. Edit it or enter distinct specimen times.');
        const row = next.additions[0];
        commit([...others, row], row);
      } catch (err) {
        error(err.message);
      }
    };
  }
  function manage(el) {
    const rows = read();
    el.hidden = !rows.length;
    if (!rows.length) {
      el.replaceChildren();
      return;
    }
    el.innerHTML = `<button class="pref-link" data-view-labs><span class="setting-icon">${labIcon}</span><span>Lab results<small>${summary(rows)}</small></span>${arrow}</button>
      <div class="lab-buttons"><button class="link-btn" data-log>+ Log result</button><button class="link-btn" data-export>Export labs</button></div>`;
    el.querySelector('[data-view-labs]').onclick = () => visit();
    el.querySelector('[data-log]').onclick = () => choose();
    el.querySelector('[data-export]').onclick = () =>
      download('fitlog-labs-' + today() + '.json', JSON.stringify({ format: L.format, results: rows }, null, 2));
  }
  function history(el, day) {
    const days = dates(read()).filter((d) => !day || d === day);
    if (!days.length) return;
    el.insertAdjacentHTML(
      'afterbegin',
      `<details class="lab-history" ${day ? 'open' : ''}><summary>Lab results · ${qty(days.length, 'collection date')} ${arrow}</summary>
      ${days.map((d) => `<button class="pref-link" data-lab-day="${d}"><span class="setting-icon">${labIcon}</span><span>${date(d)}<small>${qty(read().filter((v) => v.date === d).length, 'result')}</small></span>${arrow}</button>`).join('')}</details>`,
    );
    el.querySelectorAll('[data-lab-day]').forEach((b) => (b.onclick = () => visit(b.dataset.labDay)));
  }
  // A new marker, its name filled in when it came from a search or a tracker name.
  function start(name = '') {
    edit();
    if (name) $('labForm').elements.marker.value = name;
  }
  return { render, manage, entry, choose, start, visit, reset, history };
};
