/* Milestones on screen: the page behind the top bar medal (overview, an area, one path as a
   road, how to earn a step), the Milestones fold on an exercise page, and the sheet or quick
   note that tells you when something new is earned. Gold only ever means earned. */
window.FitMilestoneViews = function ({ results, esc, open, sheet, icon, exIcon, openExercise, seen, markSeen, notify, icons }) {

  const M = window.FitMilestones;
  const CAT = Object.fromEntries(M.CATS.map((c) => [c.id, c]));
  const PRIORITY = ['plates', 'goal', 'level', 'bodyweight', 'bigthree', 'set', 'distance', 'hold', 'days', 'weeks', 'weightgoal'];
  let backTo = null;

  // The hanging medal: a V of ribbon above a struck disc with the step written on it.
  function medal(label, state, size) {
    const s = state === 'earned' ? 'e' : state === 'next' ? 'n' : 'l';
    const text = String(label);
    const fs = text.length <= 2 ? 15 : text.length <= 3 ? 13 : text.length <= 4 ? 11.5 : 10;
    return `<svg class="ms-medal is-${s}" width="${size}" height="${Math.round((size * 68) / 64)}" viewBox="0 0 64 68" aria-hidden="true">
      <path class="rib" d="M14 0H25L35 22L29 25Z"/><path class="rib rib-back" d="M50 0H39L29 22L35 25Z"/>
      <circle class="face" cx="32" cy="43" r="23"/><circle class="rim" cx="32" cy="43" r="18.5"/>
      <text x="32" y="43.5" font-size="${fs}">${esc(text)}</text></svg>`;
  }
  const dots = (r) => `<span class="ms-dots">${r.status.slice(0, 10).map((s) => `<i class="${s.hit ? 'e' : s === r.next ? 'n' : ''}"></i>`).join('')}</span>`;
  const meter = (pct, gold) => `<div class="meter${gold ? ' is-gold' : ''}"><div class="meter-fill" style="--fill:${Math.max(0, Math.min(100, pct))}%"></div></div>`;
  const kind = (r) => r.path.key.split(/[:@]/)[0];
  const top = (r) => r.earned[r.earned.length - 1];
  const pathMedal = (r, size) => (r.earned.length ? medal(top(r).step.label, 'earned', size) : medal(r.status[0].step.label, r.best ? 'next' : 'locked', size));
  const count = (list) => ({ earned: list.reduce((n, r) => n + r.earned.length, 0), steps: list.reduce((n, r) => n + r.status.length, 0) });
  const share = (c) => (c.steps ? Math.round((c.earned / c.steps) * 100) : 0);
  const groupIcon = (r) => (r.path.ex && exIcon(r.path.ex)) || `<span class="item-icon">${icon(CAT[r.path.cat].icon)}</span>`;
  const ring = (pct) => {
    const C = 2 * Math.PI * 26;
    return `<svg class="ms-ring" width="76" height="76" viewBox="0 0 64 64" aria-hidden="true"><circle class="trk" cx="32" cy="32" r="26"/>
      <circle class="arc" cx="32" cy="32" r="26" stroke-dasharray="${((C * pct) / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/>
      <text x="32" y="33">${pct}%</text></svg>`;
  };
  const head = (title, back, backLabel) => `${back ? `<button type="button" class="modal-back-link" data-ms="${esc(back)}">${icons.back}${esc(backLabel)}</button>` : ''}
    <div class="modal-title-row"><h2>${esc(title)}</h2><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">${icons.close}</button></div>`;

  // Earned steps, newest first; a day that earned several on one exercise shows once, with the
  // others counted.
  function recent(list) {
    const steps = list.flatMap((r) => r.earned.map((s) => ({ r, s })))
      .sort((a, b) => b.s.date.localeCompare(a.s.date) || rank(a) - rank(b));
    const out = [];
    steps.forEach((x) => {
      const same = x.r.path.ex && out.find((y) => y.s.date === x.s.date && y.r.path.ex === x.r.path.ex);
      if (same) same.more.push(x);
      else out.push({ ...x, more: [] });
    });
    return out;
  }
  function rank(x) {
    const i = PRIORITY.indexOf(kind(x.r));
    return (x.r.path.loud === 'sheet' ? 0 : x.r.path.loud === 'list' ? 100 : 200) + (i < 0 ? 50 : i);
  }

  function hub() {
    const all = results();
    const c = count(all);
    const fresh = seen();
    if (!all.length) {
      open(`${head('Milestones')}<div class="card ms-rule"><p>Log a workout, a habit or your water and your first milestones show up here.</p></div>`, { tall: true });
      return;
    }
    const last = recent(all);
    const targets = new Set();
    const close = all.filter((r) => r.next && r.best && r.pct > 0).sort((a, b) => b.pct - a.pct || rank({ r: a }) - rank({ r: b }))
      .filter((r) => !targets.has(`${r.path.group}|${r.next.step.label}`) && targets.add(`${r.path.group}|${r.next.step.label}`)).slice(0, 8);
    const cats = M.CATS.filter((cat) => all.some((r) => r.path.cat === cat.id));
    open(`${head('Milestones')}
      <div class="card ms-summary">${ring(share(c))}<div class="grow"><span class="big">${c.earned} earned</span>
        <span class="sub">of ${c.steps} steps in ${all.length} paths</span>
        ${last.length ? `<span class="sub">Latest: ${esc(last[0].s.step.title)}${last[0].r.path.ex ? ` · ${esc(last[0].r.path.group)}` : ''}, ${esc(M.fmtDay(last[0].s.date))}</span>` : ''}</div></div>
      ${close.length ? `<div class="section-head"><h2>Almost there</h2></div>
      <div class="ms-strip">${close.map((r) => `<button type="button" class="ms-tile" data-ms="how:${r.status.indexOf(r.next)}:${esc(r.path.key)}">${medal(r.next.step.label, 'next', 52)}${dots(r)}<b>${esc(r.next.step.title)}</b><small>${esc(r.path.group)} · ${r.pct}%</small></button>`).join('')}</div>` : ''}
      ${last.length ? `<div class="section-head"><h2>Recently earned</h2></div>
      <div class="ms-shelf">${last.slice(0, 6).map((x) => `<button type="button" class="cell" data-ms="path:${esc(x.r.path.key)}">${fresh.has(x.s.key) ? '' : '<span class="ms-tag">New</span>'}${medal(x.s.step.label, 'earned', 52)}${dots(x.r)}<b>${esc(x.s.step.title)}</b><small>${esc(x.r.path.group)} · ${esc(M.fmtDay(x.s.date))}${x.more.length ? ` · +${x.more.length}` : ''}</small></button>`).join('')}</div>` : ''}
      <div class="section-head"><h2>Areas</h2></div>
      <div class="card card-list">${cats.map((cat) => {
        const list = all.filter((r) => r.path.cat === cat.id);
        const n = count(list);
        const near = list.filter((r) => r.next).sort((a, b) => b.pct - a.pct)[0];
        return `<button type="button" class="entry-row ms-area" data-ms="area:${cat.id}"><span class="item-icon">${icon(cat.icon)}</span><span class="grow">
          <span class="top"><b>${esc(cat.name)}</b><span>${n.earned} of ${n.steps}</span></span>${meter(share(n), true)}
          <small>${near ? `Next: ${esc(near.next.step.title)}${near.path.ex ? ` · ${esc(near.path.group)}` : ''}` : 'Every step earned'}</small></span>${icons.chev}</button>`;
      }).join('')}</div>`, { tall: true });
    markSeen(all.flatMap((r) => r.earned.map((s) => s.key)));
  }

  function area(id) {
    const list = results().filter((r) => r.path.cat === id);
    const c = count(list);
    const groups = [...new Set(list.map((r) => r.path.group))];
    open(`${head(CAT[id].name, 'hub', 'Milestones')}
      <p class="ms-lede">${c.earned} of ${c.steps} steps earned · ${share(c)}%</p>
      ${groups.map((g) => {
        const paths = list.filter((r) => r.path.group === g);
        const n = count(paths);
        return `<section class="ms-group"><div class="ms-group-head">${groupIcon(paths[0])}<div class="grow"><div class="ms-line"><b>${esc(g)}</b><span>${n.earned} of ${n.steps}</span></div>${meter(share(n), true)}</div></div>
          <div class="ms-shelf">${paths.map((r) => `<button type="button" class="cell" data-ms="path:${esc(r.path.key)}">${pathMedal(r, 52)}${dots(r)}<b>${esc(r.path.name)}</b><small>${r.earned.length} of ${r.status.length}</small></button>`).join('')}</div></section>`;
      }).join('')}`, { tall: true });
  }

  function road(key) {
    const r = results().find((x) => x.path.key === key);
    if (!r) return hub();
    const back = backTo && backTo.key === key ? backTo : { view: `area:${r.path.cat}`, label: CAT[r.path.cat].name };
    const last = top(r);
    open(`${head(`${r.path.name} · ${r.path.group}`, back.view, back.label)}
      <div class="ms-hero">${pathMedal(r, 96)}${dots(r)}<h3>${esc(last ? last.step.title : 'Not started yet')}</h3>
        <p>${r.earned.length} of ${r.status.length}${r.next ? ` · next ${esc(r.next.step.title)}` : ' · every step earned'}</p></div>
      <div class="card ms-road">${r.status.map((s, i) => {
        if (s.hit) return `<div class="ms-stop is-earned"><span class="ms-node">${icons.check}</span><div><b>${esc(s.step.title)}</b><small>${esc(M.fmtDay(s.date))}${s.detail ? ` · ${esc(s.detail)}` : ''}</small></div></div>`;
        const isNext = s === r.next;
        return `<button type="button" class="ms-stop is-${isNext ? 'next' : 'later'}" data-ms="how:${i}:${esc(r.path.key)}"><span class="ms-node">${isNext ? icons.target : ''}</span><div><b>${esc(s.step.title)}</b>
          <small>${isNext && r.best ? `Best ${esc(r.path.fmt(r.best.value))}${r.pct ? ` · ${r.pct}%` : ''} · ` : ''}How to earn it ›</small>${isNext && r.pct ? meter(r.pct) : ''}</div></button>`;
      }).join('')}</div>
      <div class="card ms-rule"><h3>What counts</h3><p>${esc(r.path.rule)}</p></div>`, { tall: true });
  }

  function how(i, key) {
    const r = results().find((x) => x.path.key === key);
    const s = r && r.status[i];
    if (!s) return hub();
    const isNext = s === r.next;
    const rows = [];
    if (r.path.parts) {
      r.path.parts.forEach((p, n) => rows.push([p ? p.name : ['Bench', 'Squat', 'Deadlift'][n], p ? p.detail : 'Not logged yet']));
      const sum = r.path.parts.reduce((t, p) => t + (p ? p.value : 0), 0);
      rows.push(['Combined', r.path.fmt(sum)]);
      if (sum < s.step.v) {
        rows.push(['To go', r.path.fmt(s.step.v - sum)]);
        rows.push(['One way there', `${r.path.fmt(Math.ceil((s.step.v - sum) / 3 / 5) * 5)} more on each lift`]);
      }
    } else if (r.best) {
      const val = r.path.fmt(r.best.value);
      const detail = r.best.detail || '';
      rows.push(['Your best', detail.startsWith(val) ? detail : detail ? `${val} · ${detail}` : val]);
      if (!r.path.noPct && typeof s.step.v === 'number') {
        const gap = r.path.lower ? r.best.value - s.step.v : s.step.v - r.best.value;
        if (gap > 0) rows.push(['To go', r.path.fmt(gap).replace(/^\+/, '')]);
      }
    }
    open(`${head(r.path.group, `path:${r.path.key}`, r.path.name)}
      <div class="ms-hero">${medal(s.step.label, isNext && r.best ? 'next' : 'locked', 96)}${dots(r)}<span class="ms-kicker">${isNext ? 'Next up' : 'Not earned yet'}</span><h3>${esc(s.step.title)}</h3></div>
      <div class="card ms-rule"><h3>How to earn it</h3><p>${esc(r.path.rule)}</p></div>
      ${rows.length ? `<div class="card card-list">${rows.map(([k, v]) => `<div class="entry-row rec-row"><div class="entry-row-main"><div class="entry-row-title">${esc(k)}</div></div><div class="rec-value">${esc(v)}</div></div>`).join('')}
        ${isNext && r.pct ? `<div class="ms-meter-row">${meter(r.pct)}<small>${r.pct}% of the way from the last step</small></div>` : ''}</div>` : ''}
      <button type="button" class="btn btn-secondary btn-block" data-ms="path:${esc(r.path.key)}">Back to ${esc(r.path.name)}</button>`, { tall: true });
  }

  function show(view) {
    const [what, ...rest] = view.split(':');
    if (what === 'exercise') { backTo = null; openExercise(rest.join(':')); return; }
    if (what === 'area') area(rest[0]);
    else if (what === 'path') road(rest.join(':'));
    else if (what === 'how') how(Number(rest[0]), rest.slice(1).join(':'));
    else { backTo = null; hub(); }
    sheet().scrollTop = 0;
  }
  sheet().addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-ms]');
    if (el && sheet().contains(el)) show(el.dataset.ms);
  });

  // The fold on an exercise page: each of its paths with its medal and dots.
  function fold(exId, ids) {
    const list = results().filter((r) => ids.includes(r.path.ex));
    if (!list.length) return null;
    const c = count(list);
    return {
      summary: `${c.earned} of ${c.steps}`,
      html: `<div class="ms-rows">${list.map((r) => `<button type="button" class="ms-row" data-ms-path="${esc(r.path.key)}">${pathMedal(r, 36)}<span class="grow"><b>${esc(r.path.name)}</b>
        <small>${r.next ? `Next: ${esc(r.next.step.title)}${r.pct ? ` · ${r.pct}%` : ''}` : 'Every step earned'}</small></span>${dots(r)}</button>`).join('')}</div>`,
      wire(root, label) {
        root.querySelectorAll('[data-ms-path]').forEach((b) => b.addEventListener('click', () => {
          backTo = { key: b.dataset.msPath, view: `exercise:${exId}`, label };
          road(b.dataset.msPath);
          sheet().scrollTop = 0;
        }));
      },
    };
  }

  // What a save just earned, loudest first, and the line that names it.
  function lead(fresh) {
    return fresh.slice().sort((a, b) => rank(a) - rank(b) || a.r.status.indexOf(a.s) - b.r.status.indexOf(b.s));
  }
  function moment(fresh, saved) {
    const list = lead(fresh);
    const first = list[0];
    const also = list.slice(1);
    const r = first.r;
    open(`<div class="ms-moment">
      ${saved ? `<p class="ms-saved">${esc(saved)}</p>` : ''}
      <div class="ms-hero">${medal(first.s.step.label, 'earned', 112)}<span class="ms-kicker is-gold">${list.length > 1 ? `${list.length} milestones` : 'Milestone'}</span>
        <h2>${esc(first.s.step.title)}</h2><p>${esc(r.path.group)}${first.s.detail ? ` · ${esc(first.s.detail)}` : ''}</p></div>
      ${also.length ? `<div class="section-head"><h2>Also earned</h2></div><div class="card card-list">${also.map((x) => `<div class="entry-row ms-also">${medal(x.s.step.label, 'earned', 36)}<div class="entry-row-main"><div class="entry-row-title">${esc(x.s.step.title)}</div><div class="entry-row-sub">${esc(x.r.path.group)} · ${esc(x.r.path.name)}</div></div></div>`).join('')}</div>` : ''}
      ${r.next ? `<div class="card ms-next"><div class="ms-line"><b>Next: ${esc(r.next.step.title)}</b><span>${r.best ? esc(r.path.fmt(r.best.value)) : ''}</span></div>${meter(r.pct)}</div>` : ''}
      <div class="btn-row"><button type="button" class="btn btn-secondary" data-ms="hub">All milestones</button><button type="button" class="btn btn-primary" data-action="close-modal">Done</button></div>
    </div>`);
  }
  function note(fresh, saved) {
    const list = lead(fresh);
    const text = list.length === 1 ? `Milestone: ${list[0].s.step.title}${list[0].r.path.ex ? ` · ${list[0].r.path.group}` : ''}` : `${list.length} milestones: ${list[0].s.step.title} and more`;
    notify(saved ? `${saved} ${text}.` : text, { kind: 'award', label: 'See', run: () => (list.length === 1 ? show(`path:${list[0].r.path.key}`) : show('hub')) });
  }

  return { show, fold, moment, note, medal };
};
