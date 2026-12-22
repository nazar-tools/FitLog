/* Additive Body imports share one validation path with manual multi-tracker entry.
   Trackers retain their v98 ids, measurements and canonical units. Never replace a backup. */
(function (root) {
  'use strict';
  const presets = [
    'Waist',
    'Chest',
    'Biceps · L',
    'Biceps · R',
    'Hips',
    'Thigh · L',
    'Thigh · R',
    'Neck',
    'Shoulders',
    'Calf · L',
    'Calf · R',
    'Forearm · L',
    'Forearm · R',
  ];
  const key = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();
  function stage(rows, state, { id, validDate, check, kgPerLb }) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 20000) throw Error('Choose 1 to 20,000 measurements.');
    const trackers = [...state.trackers];
    const byName = new Map(),
      byId = new Map();
    function indexTracker(t) {
      const name = key(t.name);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(t);
      byId.set(t.id, t);
    }
    trackers.forEach(indexTracker);
    const dates = new Map(state.measurements.map((m) => [m.trackerId + '|' + m.date, m.value]));
    const additions = [],
      skipped = [];
    for (const [index, r] of rows.entries()) {
      function reject(message) {
        throw Error('Row ' + (index + 1) + ' · ' + message);
      }
      if (!r || typeof r.tracker !== 'string' || !r.tracker.trim() || r.tracker.length > 60) reject('Enter a tracker name.');
      if (!validDate(r.date)) reject('Check the date.');
      if (!Number.isFinite(r.value) || typeof r.unit !== 'string') reject('Check the number and unit.');
      if (r.note != null && (typeof r.note !== 'string' || r.note.length > 200)) reject('Use a note up to 200 characters.');
      if (r.trackerId != null && (typeof r.trackerId !== 'string' || !r.trackerId)) reject('Check the tracker ID.');
      const matches = r.trackerId ? [byId.get(r.trackerId)] : byName.get(key(r.tracker)) || [];
      if (matches.length > 1) reject('More than one tracker matches ' + r.tracker + '. Specify its trackerId.');
      let t = matches[0];
      if (!t) {
        if (r.trackerId || !['in', 'cm'].includes(r.unit)) reject('Create ' + r.tracker + ' in Manage → Body first.');
        t = {
          id: id('trk'),
          name: r.tracker.trim(),
          kind: 'metric',
          unitKind: 'length',
          goal: null,
          baseline: null,
          direction: null,
          archived: false,
          showOnDashboard: false,
          createdAt: new Date().toISOString(),
        };
        trackers.push(t);
        indexTracker(t);
      }
      if (t.archived || key(t.name) !== key(r.tracker)) reject('Check the tracker name or restore it first.');
      const choices = {
        weight: ['lb', 'kg'],
        length: ['cm', 'in'],
        percent: ['%'],
        hours: ['hr'],
        count: [t.unitLabel || ''],
        rating: ['/' + (t.ratingMax || 5)],
      };
      if (!choices[t.unitKind]?.includes(r.unit)) reject('Unit does not match ' + t.name + '.');
      const value =
        t.unitKind === 'length' && r.unit === 'in'
          ? r.value * 2.54
          : t.unitKind === 'weight' && r.unit === 'kg'
            ? r.value / kgPerLb
            : r.value;
      const error = check(t, value);
      if (error || !Number.isFinite(value)) reject(error || 'Invalid measurement.');
      const dateKey = t.id + '|' + r.date;
      if (dates.has(dateKey)) {
        skipped.push({ name: t.name, date: r.date, reason: dates.get(dateKey) === value ? 'Duplicate' : 'Date already used' });
        continue;
      }
      dates.set(dateKey, value);
      additions.push({ id: id('meas'), trackerId: t.id, date: r.date, value, note: r.note?.trim() || null });
    }
    return { trackers, additions, skipped };
  }
  const api = { stage, presets, key };
  if (typeof module !== 'undefined') module.exports = api;
  else root.FitBody = api;
})(typeof window === 'undefined' ? globalThis : window);
