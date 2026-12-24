'use strict';
/* Laboratory views belong to Body. Observations never enter workout goals,
   daily streaks, automatic targets or the public app shell. */
window.FitLabViews = function ({ read, write, today, esc, open, close, closeIcon, arrow, icon, notify, download, charts, batch, tracker }) {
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
  const numeric = (g) => g[0].panel !== 'Urinalysis' && g[0].panel !== 'Screening';
  const value = (r) => esc(r.result) + (r.unit ? ' <small>' + esc(r.unit) + '</small>' : '');
  const info = (r) =>
    [r.time, r.lab, r.method, r.fasting === true ? 'Fasting' : r.fasting === false ? 'Nonfasting' : '']
      .filter(Boolean)
      .map(esc)
      .join(' · ');
  const sortSeries = (a, b) => Number(L.flagged(b[0])) - Number(L.flagged(a[0])) || a[0].marker.localeCompare(b[0].marker);
  const state = { panels: new Set(), expanded: new Set(), filter: '', q: '', collapsed: true };
  function reset() {
    state.panels.clear();
    state.expanded.clear();
    state.collapsed = false;
    state.filter = '';
    state.q = '';
  }
  function visit(filter = '') {
    reset();
    state.filter = filter;
    charts();
  }
  function sourceRow(r) {
    return `<div class="lab-provenance">${info(r) ? '<span>' + info(r) + '</span>' : ''}
      ${r.source ? '<span>' + esc(r.source) + '</span>' : ''}
      ${r.note ? '<span>' + esc(r.note) + '</span>' : ''}
      ${r.flag ? '<span>Flag on report · ' + esc(r.flag) + '</span>' : ''}</div>`;
  }
  // Each collection owns one column and its own interval. Adjacent blood draws
  // can be one day or several months apart. Avoid fitting an implied time slope.
  function plot(list, mini = false) {
    if (!numeric(list)) return '';
    const rows = list.slice(0, mini ? 10 : 12).reverse();
    const vals = rows.map((r) => L.number(r.result));
    const numbers = vals.filter((n) => n !== null);
    if (numbers.length < 2) return '';
    const refs = rows.map((r) => L.range(r.reference));
    const bounds = refs.flatMap((r) => (r ? [r.min, r.max].filter(Number.isFinite) : []));
    const min = Math.min(...numbers),
      max = Math.max(...numbers);
    const spread = max - min || Math.max(0.01, Math.abs(max) * 0.12);
    const nearby = mini ? [] : bounds.filter((n) => n >= min - 1.7 * spread && n <= max + 1.7 * spread);
    const low = Math.min(min, ...nearby),
      high = Math.max(max, ...nearby);
    const pad = Math.max(spread, high - low) * 0.21;
    const floor = low >= 0 && high > 0 ? Math.max(0, low - pad) : low - pad,
      ceil = high + pad;
    const width = mini ? 74 : 320,
      x0 = mini ? 5 : 49,
      x1 = mini ? 69 : 312,
      y0 = mini ? 4 : 15,
      y1 = mini ? 29 : 136;
    const pitch = (x1 - x0) / (rows.length - (mini ? 1 : 0));
    const x = (i) => x0 + pitch * (i + (mini ? 0 : 0.5));
    const y = (n) => y1 - ((Math.min(ceil, Math.max(floor, n)) - floor) / (ceil - floor)) * (y1 - y0);
    const fmt = (n) => String(+n.toPrecision(4));
    let svg = '';
    if (!mini) {
      for (const v of [high, low]) {
        if (v === low && high === low) continue;
        svg += `<line class="lab-grid" x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}"/><text x="43" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
      }
      rows.forEach((r, i) => {
        const b = refs[i],
          left = x(i) - pitch * 0.49;
        if (b) {
          const top = y(b.max ?? ceil),
            base = y(b.min ?? floor);
          if (base > top) svg += `<rect class="lab-band" x="${left}" width="${pitch * 0.98}" y="${top}" height="${base - top}"/>`;
          for (const level of [b.min, b.max])
            if (level >= floor && level <= ceil) {
              svg += `<line class="lab-bound" x1="${left}" x2="${left + pitch * 0.98}" y1="${y(level)}" y2="${y(level)}"/>`;
            }
        }
        const label = Number(r.date.slice(5, 7)) + '/' + Number(r.date.slice(-2)) + '/' + r.date.slice(2, 4);
        if (rows.length <= 5 || i === 0 || i === rows.length - 1 || i === Math.floor(rows.length / 2))
          svg += `<text x="${rows.length > 5 ? (i === 0 ? x0 : i === rows.length - 1 ? x1 : x(i)) : x(i)}" y="156" text-anchor="${rows.length > 5 && i === 0 ? 'start' : rows.length > 5 && i === rows.length - 1 ? 'end' : 'middle'}">${label}</text>`;
      });
    }
    vals.forEach((v, i) => {
      if (v === null || !i || vals[i - 1] === null) return;
      const a = rows[i - 1],
        b = rows[i];
      if (a.method !== b.method && (a.method || b.method)) return;
      svg += `<line x1="${x(i - 1)}" x2="${x(i)}" y1="${y(vals[i - 1])}" y2="${y(v)}" class="lab-line${a.lab !== b.lab ? ' lab-change' : ''}"/>`;
    });
    vals.forEach((v, i) => {
      if (v === null) return;
      const r = rows[i];
      svg += `<circle class="lab-pt${L.flagged(r) ? ' lab-out' : ''}" cx="${x(i)}" cy="${y(v)}" r="${mini ? 3 : 5}"><title>${date(r.date)} · ${valuePlain(r)}</title></circle>`;
      if (!mini && rows.length <= 5 && r.result.length < 8)
        svg += `<text class="lab-point-text" text-anchor="middle" x="${x(i)}" y="${y(v) - 10}">${esc(r.result)}</text>`;
    });
    return `<svg class="${mini ? 'lab-spark' : 'lab-trend'}" viewBox="0 0 ${width} ${mini ? 33 : 165}" ${mini ? 'aria-hidden="true"' : 'role="img" aria-label="Results by collection, numeric values listed below"'}>${svg}</svg>`;
  }
  const valuePlain = (r) => esc([r.result, r.unit].filter(Boolean).join(' '));
  function compare(g) {
    if (!numeric(g) || g.length < 2) return '';
    const a = L.number(g[0].result),
      b = L.number(g[1].result);
    if (a === null || b === null) return '';
    if (g[0].method !== g[1].method && (g[0].method || g[1].method)) return 'Method changed';
    const d = +(a - b).toPrecision(5);
    return d === 0 ? 'Unchanged' : (d > 0 ? '+' : '') + d + ' vs previous';
  }
  // A single numeric draw can be located against the printed interval
  // without connecting it to a fictitious earlier measurement.
  function singleRange(g) {
    const r = g[0],
      v = L.number(r.result),
      b = L.range(r.reference);
    if (!numeric(g) || v === null || !b) return '';
    const values = [v, b.min, b.max].filter(Number.isFinite);
    const lo = Math.min(...values),
      hi = Math.max(...values),
      span = hi - lo || Math.abs(v) * 0.2 || 1;
    const x = (n) => 46 + (228 * (n - lo + span * 0.22)) / (hi - lo + span * 0.44);
    const left = b.min === undefined ? 12 : x(b.min),
      right = b.max === undefined ? 308 : x(b.max);
    return `<svg class="lab-trend" viewBox="0 0 320 77" role="img" aria-label="Result ${valuePlain(r)}. Reference ${esc(r.reference)}.">
      <rect x="12" y="30" width="296" height="11" rx="5.5" fill="var(--surface-2)"/>
      <rect class="lab-band" x="${left}" y="30" width="${right - left}" height="11"/>
      ${unique([b.min, b.max].filter(Number.isFinite))
        .map(
          (n) =>
            `<line class="lab-bound" x1="${x(n)}" x2="${x(n)}" y1="26" y2="46"/><text x="${x(n)}" y="62" text-anchor="middle">${n}</text>`,
        )
        .join('')}
      <circle class="lab-pt${L.flagged(r) ? ' lab-out' : ''}" cx="${x(v)}" cy="35.5" r="7"/>
      <text class="lab-point-text" x="${x(v)}" y="18" text-anchor="middle">${esc(r.result)}</text></svg>`;
  }
  function resultDetail(g) {
    const r = g[0],
      svg = plot(g);
    const notes = [];
    if (svg) {
      notes.push((g.length > 12 ? 'Last 12 collections' : 'Collections') + ' equally spaced');
      if (unique(g.map((v) => v.lab)).length > 1) notes.push('dashes mark a lab change');
      if (unique(g.map((v) => v.method || '')).length > 1) notes.push('different methods are unconnected');
      if (g.some((v) => L.number(v.result) === null)) notes.push('limits and text stay in the table');
    }
    const ref = r.reference ? esc(r.reference) : 'Not supplied';
    return `<div class="lab-details">
      <div class="lab-range"><span>Reference · ${date(r.date)}</span><b>${ref}</b></div>
      ${svg ? svg + '<div class="lab-key">' + (g.some((v) => L.range(v.reference)) ? '<span>Reference by draw</span>' : '') + (g.some(L.flagged) ? '<span>Flagged</span>' : '') + '</div><p class="lab-caption">' + notes.join(' · ') + '</p>' : numeric(g) && L.number(r.result) !== null ? singleRange(g) + '<p class="lab-caption">A trend appears after two numeric results.</p>' : ''}
      <div class="lab-columns"><span>Collected</span><span>Result</span><span>Reference</span></div>
      ${g
        .map(
          (v, i) => `<details class="lab-reading" ${i === 0 ? 'open' : ''}><summary>
        <span>${date(v.date)}</span><span>${esc(v.result)}${badge(v)}</span><span>${esc(v.reference || '—')}</span>${arrow}</summary>
        ${sourceRow(v)}<button type="button" class="link-btn" data-lab-edit="${i}">Edit reading</button></details>`,
        )
        .join('')}
      <button type="button" class="btn btn-secondary btn-block" data-lab-new>+ Log result</button></div>`;
  }
  // Where the latest result sits in its printed reference range, as a short bar under the
  // marker, so most results read without opening them.
  function rangeBar(g) {
    const r = g[0],
      v = L.number(r.result),
      b = L.range(r.reference);
    if (!numeric(g) || v === null || !b) return '';
    const values = [v, b.min, b.max].filter(Number.isFinite);
    const lo = Math.min(...values),
      hi = Math.max(...values),
      span = hi - lo || Math.abs(v) * 0.2 || 1;
    const at = (n) => Math.round((1000 * (n - lo + span * 0.25)) / (hi - lo + span * 0.5)) / 10;
    const left = Number.isFinite(b.min) ? at(b.min) : 0,
      right = Number.isFinite(b.max) ? at(b.max) : 100;
    const label = (n, pos) => (Number.isFinite(n) ? `<span style="left:${pos}%">${n}</span>` : '');
    return `<span class="lab-rbar" aria-hidden="true"><span class="lab-rbar-ok" style="left:${left}%;width:${right - left}%"></span><span class="lab-rbar-dot${L.flagged(r) ? ' is-out' : ''}" style="left:${at(v)}%"></span></span>
      <span class="lab-rbar-labels" aria-hidden="true">${label(b.min, left)}${label(b.max, right)}</span>`;
  }
  function marker(g, i) {
    const r = g[0],
      change = compare(g);
    return `<details class="lab-marker" data-series="${i}"><summary>
      <span><b>${esc(r.marker)}</b><small>${date(r.date)}${change ? ' · ' + change : g.length > 1 ? ' · ' + qty(g.length, 'result') : ''}</small></span>
      <span class="lab-end"><b>${value(r)}</b>${badge(r)}</span>${arrow}
      ${rangeBar(g) ? `<span class="lab-delta">${rangeBar(g)}</span>` : ''}
      </summary></details>`;
  }
  function wireMarkers(root, groups) {
    root.querySelectorAll('[data-series]').forEach((el) => {
      const g = groups[Number(el.dataset.series)],
        key = L.series(g[0]);
      function expand() {
        if (el.querySelector('.lab-details')) return;
        el.insertAdjacentHTML('beforeend', resultDetail(g));
        el.querySelector('[data-lab-new]').onclick = () => edit(g[0], false);
        el.querySelectorAll('[data-lab-edit]').forEach((b) => (b.onclick = () => edit(g[+b.dataset.labEdit], true)));
      }
      if (state.expanded.has(key)) {
        expand();
        el.open = true;
      }
      el.ontoggle = () => {
        if (!el.isConnected) return;
        if (el.open) {
          state.expanded.add(key);
          expand();
        } else state.expanded.delete(key);
      };
    });
  }
  function render(root) {
    const rows = read();
    if (!root || !rows.length) return;
    const groups = L.group(rows),
      days = dates(rows);
    const flags = groups.filter((g) => L.flagged(g[0])).length;
    if (state.filter && state.filter !== 'flag' && !days.includes(state.filter)) state.filter = '';
    root.innerHTML = `<details class="card card-list lab-wrap" ${state.collapsed ? '' : 'open'}>
      <summary class="pref-link"><span class="setting-icon">${labIcon}</span><span>Lab results<small>${summary(rows)} · Last ${date(days[0])}</small></span>${arrow}</summary>
      <div class="lab-controls">
        <input type="search" aria-label="Find lab markers" placeholder="Find a marker or panel" id="labQuery" value="${esc(state.q)}">
        <div class="lab-select"><select id="labFilter" aria-label="Show results"><option value="">All dates</option>
        <option value="flag">Flagged only (${flags})</option>${days.map((d) => `<option value="${d}">${date(d)}</option>`).join('')}</select>
        <button type="button" class="btn btn-secondary" data-log>Add results</button></div>
      </div><div id="labGroups"></div></details>`;
    const filter = $('labFilter'),
      search = $('labQuery');
    root.firstElementChild.ontoggle = (e) => {
      if (root.isConnected) state.collapsed = !e.target.open;
    };
    filter.value = state.filter;
    function paint() {
      const view = $('labGroups'),
        byPanel = new Map(),
        single = days.includes(state.filter);
      const visible = L.group(single ? rows.filter((r) => r.date === state.filter) : rows)
        .filter((g) => {
          const r = g[0];
          return (
            (state.filter !== 'flag' || L.flagged(r)) && (r.marker + ' ' + r.panel).toLowerCase().includes(state.q.trim().toLowerCase())
          );
        })
        .sort(sortSeries);
      visible.forEach((g, i) => {
        const p = g[0].panel;
        if (!byPanel.has(p)) byPanel.set(p, []);
        byPanel.get(p).push(i);
      });
      const preferred = [
        'Lipids',
        'Liver',
        'Glucose',
        'Kidney',
        'Chemistry',
        'Proteins',
        'Hormones',
        'Thyroid',
        'CBC',
        'Differential · percent',
        'Differential · absolute',
        'Urinalysis',
        'Screening',
      ];
      const order = (name) => (preferred.includes(name) ? preferred.indexOf(name) : preferred.length);
      const flagged = (idx) => idx.filter((i) => L.flagged(visible[i][0])).length;
      const panels = [...byPanel].sort(([a, aa], [b, bb]) => flagged(bb) - flagged(aa) || order(a) - order(b) || a.localeCompare(b));
      // Flagged results come first, each with its range bar; the panels below hold everything.
      const out = state.filter || state.q.trim() ? [] : visible.map((g, i) => i).filter((i) => L.flagged(visible[i][0]));
      view.innerHTML =
        (out.length
          ? `<div class="lab-flagged"><h3>Needs a look · ${out.length}</h3>${out.map((i) => marker(visible[i], i)).join('')}</div>`
          : '') +
        panels
          .map(([p, idx], j) => {
            const marked = flagged(idx);
            const expanded = state.panels.has(p) || state.q.trim() || state.filter === 'flag';
            return `<details class="lab-panel" data-panel="${j}" ${expanded ? 'open' : ''}><summary>
          <span>${esc(p)}<small>${qty(idx.length, 'marker')}</small></span>
          ${marked ? `<span class="lab-badge lab-alert">${marked} flagged</span>` : '<span></span>'}${arrow}</summary>
          ${idx.map((i) => marker(visible[i], i)).join('')}</details>`;
          })
          .join('') || '<p class="lab-empty">No matching results. Try another filter.</p>';
      view.querySelectorAll('[data-panel]').forEach((el) => {
        el.ontoggle = () => {
          if (!el.isConnected || state.q.trim() || state.filter === 'flag') return;
          const key = panels[+el.dataset.panel][0];
          if (el.open) state.panels.add(key);
          else state.panels.delete(key);
        };
      });
      wireMarkers(view, visible);
    }
    root.querySelector('[data-log]').onclick = () => choose();
    filter.onchange = () => {
      state.filter = filter.value;
      paint();
    };
    search.oninput = () => {
      state.q = search.value;
      paint();
    };
    paint();
  }
  function entry() {
    open(
      header('Add tracker') +
        `<div class="card card-list">
      <button id="ordinaryTracker" class="pref-link">${icon('ruler')}<span>Body measurement<small>Weight, waist, sleep or a custom value</small></span>${arrow}</button>
      <button id="newLab" class="pref-link">${icon('droplets')}<span>Lab marker<small>Result, units and reference range</small></span>${arrow}</button>
      <button id="fileLab" class="pref-link">${icon('scale')}<span>Import Body data<small>Measurements or a lab results file</small></span>${arrow}</button></div>`,
    );
    $('ordinaryTracker').onclick = tracker;
    $('newLab').onclick = () => edit();
    $('fileLab').onclick = () => batch(true);
  }
  function choose() {
    const groups = L.group(read()).sort((a, b) => a[0].marker.localeCompare(b[0].marker));
    if (!groups.length) return edit();
    open(
      header('Log a lab result') +
        `<input type="search" placeholder="Find a marker" aria-label="Find a marker" id="labFind">
      <div class="btn-row"><button type="button" class="btn btn-secondary" id="addMarker">New marker</button><button type="button" class="btn btn-secondary" id="importLabs">Import a report</button></div><div class="card card-list" id="labChoices"></div>`,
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
    $('importLabs').onclick = () => {
      close();
      batch(true);
    };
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
      <details class="compact-fold"><summary>Method, source and notes ${arrow}</summary>
      <div class="form-card">${f('method', 'Method') + f('source', 'Report name')}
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
      reset();
      if (newRow) {
        state.panels.add(newRow.panel);
        state.expanded.add(L.series(newRow));
      }
      charts();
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
  function preview(next) {
    const { additions, skipped } = next;
    const conflicts = skipped.filter((s) => s.conflict).length;
    const details = (arr) => arr.map((r) => `<li>${esc(r.marker)} · ${value(r)} · ${esc(r.reference || 'No range')}</li>`).join('');
    return `<div class="lab-preview"><b>${qty(additions.length, 'result')} to add</b>
      ${additions.length ? '<p>' + summary(additions) + '</p>' : ''}
      <p>${skipped.length} skipped · ${conflicts} conflicting. Existing readings stay unchanged.</p>
      <p class="field-hint">Results stay in this browser and are included in full backups. Keep exported files private.</p>
      ${skipped.length ? '<details class="compact-fold"><summary>Skipped readings ' + arrow + '</summary><ul>' + skipped.map((s) => '<li>' + esc(s.row.marker) + ' · ' + date(s.row.date) + ' · ' + (s.conflict ? 'Conflict, kept ' + valuePlain(s.old) + ' instead of ' + valuePlain(s.row) : 'Duplicate') + '</li>').join('') + '</ul></details>' : ''}
      ${dates(additions)
        .map((d) => {
          const day = additions.filter((r) => r.date === d);
          return `<details class="compact-fold"><summary>${date(d)} · ${qty(day.length, 'result')} ${arrow}</summary><ul>${details(day)}</ul></details>`;
        })
        .join('')}
      </div>`;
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
  return { render, manage, entry, preview, choose, visit, reset, history };
};
