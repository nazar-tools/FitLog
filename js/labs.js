/* Body laboratory observations. Preserve reported strings and specimen-specific
   reference intervals. No numeric conversion of censored or text results. */
(function (root) {
  'use strict';
  const format = 'fitlog.body.labs.v1';
  const fields = {
    marker: 90,
    panel: 60,
    unit: 30,
    date: 10,
    time: 5,
    result: 100,
    reference: 100,
    lab: 80,
    source: 180,
    method: 80,
    note: 400,
    flag: 10,
  };
  const normalize = (s) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  // Unit case is significant. Never silently combine measurements in different units.
  const series = (r) => JSON.stringify([normalize(r.panel), normalize(r.marker), r.unit]);
  const stamp = (r) => r.date + 'T' + (r.time || '');
  const number = (s) => (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s) && Number.isFinite(+s) && Math.abs(+s) < 1e15 ? +s : null);
  function range(ref) {
    const s = (ref || '').trim().replace(/−/g, '-').replace(/<=/g, '≤').replace(/>=/g, '≥');
    const m = s.match(/^([<>≤≥])\s*(.+)$/);
    if (m) {
      const v = number(m[2]);
      if (v === null) return null;
      return '<≤'.includes(m[1]) ? { max: v, strictMax: m[1] === '<' } : { min: v, strictMin: m[1] === '>' };
    }
    const pair = s.match(/^([+-]?[\d.]+)\s*(?:–|-|to)\s*([+-]?[\d.]+)$/i);
    if (!pair) return null;
    const min = number(pair[1]),
      max = number(pair[2]);
    return min === null || max === null || min > max ? null : { min, max };
  }
  function status(row) {
    if (row.flag) return row.flag;
    const n = number(row.result),
      b = range(row.reference);
    if (n === null || !b) return '';
    if (n < b.min || (b.strictMin && n === b.min)) return 'Low';
    if (n > b.max || (b.strictMax && n === b.max)) return 'High';
    return 'In range';
  }
  function flagged(r) {
    return ['High', 'Low', 'Flagged'].includes(status(r));
  }
  function clean(input, today) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a lab result.');
    const row = {};
    for (const key of Object.keys(input)) {
      if (!Object.hasOwn(fields, key) && key !== 'fasting') throw Error('Unknown lab field.');
    }
    for (const [key, max] of Object.entries(fields)) {
      let v = input[key];
      if (key === 'result' && Number.isFinite(v)) v = String(v);
      if (v === undefined) v = '';
      if (typeof v !== 'string' || v.length > max || /[\x00-\x08\x0b-\x1f]/.test(v))
        throw Error('Check ' + key + ' (up to ' + max + ' characters).');
      row[key] = v.trim();
    }
    if (!row.marker || !row.panel || !row.result) throw Error('Enter a panel, marker and result.');
    if (
      !/^\d{4}-\d\d-\d\d$/.test(row.date) ||
      row.date < '1900-01-01' ||
      (today && row.date > today) ||
      !Number.isFinite(Date.parse(row.date)) ||
      new Date(row.date).toISOString().slice(0, 10) !== row.date
    )
      throw Error('Check the collection date.');
    if (row.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time)) throw Error('Use a 24-hour collection time.');
    if (!['', 'High', 'Low', 'Flagged'].includes(row.flag)) throw Error('Check the laboratory flag.');
    if (input.fasting !== undefined) {
      if (typeof input.fasting !== 'boolean') throw Error('Invalid fasting indicator.');
      row.fasting = input.fasting;
    }
    if (row.reference && /^[+\-.\d<>≤≥–−\s]+$/.test(row.reference) && !range(row.reference))
      throw Error('Check the interval or leave the reference blank.');
    if (/^[+\-.\d<>≤≥–−\s]+$/.test(row.result) && number(row.result.replace(/^(?:[<>]=?|[≤≥])\s*/, '')) === null)
      throw Error('Check the result.');
    return row;
  }
  function stage(doc, prior = [], today) {
    if (!doc || doc.format !== format || !Array.isArray(doc.results) || !doc.results.length)
      throw Error('Choose a FitLog Body lab file with at least one result.');
    if (doc.results.length > 10000) throw Error('Import up to 10,000 results at a time.');
    const additions = [],
      skipped = [],
      seen = new Map();
    function check(row) {
      const key = series(row) + row.date;
      if (!seen.has(key)) seen.set(key, new Map());
      const day = seen.get(key);
      const old = day.get(row.time || '') || day.get('') || (!row.time && day.values().next().value);
      if (!old) day.set(row.time || '', row);
      return old;
    }
    prior.forEach(check);
    doc.results.forEach((raw, i) => {
      let row;
      try {
        row = clean(raw, today);
      } catch (e) {
        throw Error('Result ' + (i + 1) + ' · ' + e.message);
      }
      const old = check(row);
      if (old) skipped.push({ row, old, conflict: JSON.stringify(clean(old)) !== JSON.stringify(row) });
      else additions.push(row);
    });
    if (prior.length + additions.length > 10000) throw Error('This would exceed 10,000 stored lab results.');
    return { additions, skipped };
  }
  function group(rows) {
    const map = new Map();
    rows.forEach((r) => {
      const key = series(r);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    return [...map.values()].map((a) => a.sort((x, y) => stamp(y).localeCompare(stamp(x))));
  }
  // Common blood test markers, so someone who has never logged one can still find the form by
  // searching for what is on their report. Other names follow the main one.
  const markers = [
    ['Total cholesterol', 'cholesterol'], ['LDL cholesterol', 'ldl'], ['HDL cholesterol', 'hdl'], ['Triglycerides'], ['Apolipoprotein B', 'apob'],
    ['Lipoprotein(a)', 'lp(a)'], ['Glucose', 'blood sugar'], ['Hemoglobin A1c', 'a1c', 'hba1c'], ['Insulin'], ['Ferritin'], ['Iron'],
    ['Vitamin D', '25-oh'], ['Vitamin B12', 'b12'], ['Folate'], ['TSH', 'thyroid'], ['Free T4'], ['Free T3'], ['Testosterone'],
    ['Free testosterone'], ['Estradiol'], ['Cortisol'], ['ALT'], ['AST'], ['Alkaline phosphatase', 'alp'], ['Bilirubin'], ['Albumin'],
    ['Creatinine'], ['eGFR'], ['BUN', 'urea'], ['Sodium'], ['Potassium'], ['Calcium'], ['Magnesium'], ['Hemoglobin'], ['Hematocrit'],
    ['White blood cells', 'wbc'], ['Platelets'], ['C-reactive protein', 'crp', 'hs-crp'], ['Uric acid'], ['PSA'],
  ];
  const labWords = ['lab', 'labs', 'lab result', 'blood', 'bloodwork', 'blood work', 'blood test', 'marker'];
  // Whether a search is looking for lab results in general.
  const wants = (q) => q.length >= 3 && labWords.some((w) => w.startsWith(q) || q.startsWith(w));
  // Markers whose name or other name starts a word with the search, best first.
  function matches(q) {
    if (q.length < 3) return [];
    const hit = (n) => n.toLowerCase().split(/[\s(]+/).some((w) => w.startsWith(q)) || n.toLowerCase().startsWith(q);
    return markers.filter((m) => m.some(hit)).map((m) => m[0]);
  }
  // The marker a tracker name names exactly, if any.
  const markerNamed = (name) => (markers.find((m) => m.some((n) => normalize(n) === normalize(name))) || [])[0] || null;
  const api = { format, fields, series, stamp, number, range, status, flagged, clean, stage, group, markers, wants, matches, markerNamed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitLabs = api;
})(typeof window !== 'undefined' ? window : globalThis);
