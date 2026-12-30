/* Milestones on screen: the page behind the top bar medal, one medal's page, the Milestones
   fold on an exercise page, and the sheets or quick note that say something new was earned.
   Colour only ever means earned: next and not-yet medals are outlines. */
window.FitMilestoneViews = function ({ results, esc, open, sheet, icon, exIcon, openExercise, openEntry, seen, markSeen, markShown, onClose, pins, togglePin, notify, rarity, more, art, icons }) {
  const M = window.FitMilestones;
  const SECTION = Object.fromEntries(M.SECTIONS.map((c) => [c.id, c]));
  const openCards = new Set();
  let backTo = null;

  // A step's medal: the area's shape; bronze, silver or gold by how far up its ladder (the top
  // is gold, goals always are); for a rank, the crest of that level.
  const areaOf = (r) => (/^(goal|weightgoal)/.test(r.path.key) ? 'goals' : r.path.section);
  function medal(r, s, state, size) {
    if (r.path.rankPath) return art.rankMedal(areaOf(r), s.step.v, state, size);
    const metal = areaOf(r) === 'goals' ? 'gold' : ['gold', 'silver'][r.status.length - 1 - r.status.indexOf(s)] || 'bronze';
    return art.medal(areaOf(r), s.step.label, state, metal, size);
  }
  const stateOf = (r, s) => (s.hit ? 'earned' : s === r.next && r.best ? 'next' : 'locked');
  const dots = (r) => `<span class="ms-dots">${r.status.map((s) => `<i class="${s.hit ? 'e' : s === r.next ? 'n' : ''}"></i>`).join('')}</span>`;
  const meter = (pct) => `<div class="meter"><div class="meter-fill" style="--fill:${Math.max(0, Math.min(100, pct))}%"></div></div>`;
  const top = (r) => r.earned[r.earned.length - 1];
  const pathMedal = (r, size) => (r.earned.length ? medal(r, top(r), 'earned', size) : medal(r, r.status[0], r.best ? 'next' : 'locked', size));
  const notStarted = (r) => r.path.start && !r.best && !r.earned.length;
  const rareCard = (r, s) => {
    const text = rarity(r, s);
    return text ? `<div class="card ms-rare">${art.crest(r.path.rankPath ? s.step.v : 5, 30)}<p>${esc(text)}</p></div>` : '';
  };
  const groupIcon = (r) => (r.path.ex && exIcon(r.path.ex)) || `<span class="item-icon">${icon(SECTION[r.path.section].icon)}</span>`;
  const title = (r) => (r.path.sub ? `<span class="title-stack">${esc(r.path.group)}<small>${esc(r.path.sub)}</small></span>` : esc(r.path.group));
  const stepOf = (r, s) => `step:${r.status.indexOf(s)}:${r.path.key}`;
  const order = (x) => x.r.path.rank * 10 + x.r.status.indexOf(x.s);
  // A medal's name, with the exercise when the name doesn't already say it.
  const named = (r, s) => (r.path.rankPath ? `${s.step.title} rank · ${r.path.group}` : r.path.ex && !s.step.title.toLowerCase().includes(r.path.group.split(/[ ,]/)[0].toLowerCase()) ? `${s.step.title} · ${r.path.group}` : s.step.title);
  const head = (heading, back, backLabel) => `${back ? `<button type="button" class="modal-back-link" data-ms="${esc(back)}">${icons.back}${esc(backLabel)}</button>` : ''}
    <div class="modal-title-row"><h2>${heading}</h2><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">${icons.close}</button></div>`;

  // Earned steps, newest first; a day that earned several on one exercise shows once.
  function recent(list) {
    const out = [];
    list.flatMap((r) => r.earned.map((s) => ({ r, s })))
      .sort((a, b) => b.s.date.localeCompare(a.s.date) || order(b) - order(a))
      .forEach((x) => {
        const same = out.find((y) => y.s.date === x.s.date && y.r.path.group === x.r.path.group);
        if (same) same.more += 1;
        else out.push({ ...x, more: 0 });
      });
    return out;
  }

  function hub() {
    const all = results();
    const fresh = seen();
    if (!all.length) {
      open(`${head('Milestones')}<div class="card ms-rule"><p>Medals mark the big moments: plates on the bar, your first pull-up, a first 5K, a goal you set. Log a workout and they show up here.</p></div>`, { tall: true });
      return;
    }
    const last = recent(all);
    const earned = all.reduce((n, r) => n + r.earned.length, 0);
    const pinned = pins().map((k) => all.find((r) => r.path.key === k)).filter(Boolean);
    const seenNext = new Set();
    const close = all.filter((r) => r.next && r.best && r.pct > 0).sort((a, b) => b.pct - a.pct)
      .filter((r) => !seenNext.has(`${r.path.group}|${r.next.step.label}`) && seenNext.add(`${r.path.group}|${r.next.step.label}`)).slice(0, 6);
    const near = close[0];
    open(`${head('Milestones')}
      <div class="card ms-summary">${last.length ? medal(last[0].r, last[0].s, 'earned', 64) : near ? medal(near, near.next, 'next', 64) : art.medal('strength', '?', 'next', 'gold', 64)}
        <div class="grow"><span class="big">${earned ? `${earned} ${earned === 1 ? 'medal' : 'medals'}` : 'No medals yet'}</span>
        ${last.length ? `<span class="sub">Latest: ${esc(named(last[0].r, last[0].s))}, ${esc(M.fmtDay(last[0].s.date))}</span>` : ''}
        ${near ? `<span class="sub">Closest: ${esc(named(near, near.next))}, ${near.pct}% there</span>` : ''}</div></div>
      ${pinned.length ? `<div class="section-head"><h2>Pinned</h2></div><div class="card card-list">${pinned.map((r) => {
        const s = r.next || top(r);
        return `<button type="button" class="entry-row ms-pin" data-ms="${esc(stepOf(r, s))}">${pathMedal(r, 36)}<span class="grow"><b>${esc(r.next ? r.next.step.title : top(r).step.title)}</b>
          <small>${esc(r.path.group)} · ${r.next ? (r.best ? `${r.pct}% there` : 'Not started') : `earned ${esc(M.fmtDay(top(r).date))}`}</small>${r.next && r.pct ? meter(r.pct) : ''}</span>${icons.chev}</button>`;
      }).join('')}</div>` : ''}
      ${close.length ? `<div class="section-head"><h2>Almost there</h2></div>
      <div class="ms-strip">${close.map((r) => `<button type="button" class="ms-tile" data-ms="${esc(stepOf(r, r.next))}">${medal(r, r.next, 'next', 52)}${dots(r)}<b>${esc(r.next.step.title)}</b><small>${esc(r.path.group)} · ${r.pct}%</small></button>`).join('')}</div>` : ''}
      ${last.length ? `<div class="section-head"><h2>Recently earned</h2></div>
      <div class="ms-shelf">${last.slice(0, 6).map((x) => `<button type="button" class="cell" data-ms="${esc(stepOf(x.r, x.s))}">${fresh.has(x.s.key) ? '' : '<span class="ms-tag">New</span>'}${medal(x.r, x.s, 'earned', 52)}<b>${esc(x.r.path.rankPath ? `${x.s.step.title} rank` : x.s.step.title)}</b><small>${x.r.path.ex ? `${esc(x.r.path.group)} · ` : ''}${esc(M.fmtDay(x.s.date))}${x.more ? ` · +${x.more}` : ''}</small></button>`).join('')}</div>` : ''}
      ${M.SECTIONS.filter((c) => all.some((r) => r.path.section === c.id)).map((c) => cards(all.filter((r) => r.path.section === c.id), c)).join('')}`, { tall: true });
    sheet().querySelectorAll('details.ms-card').forEach((d) => d.addEventListener('toggle', () => (d.open ? openCards.add(d.dataset.card) : openCards.delete(d.dataset.card))));
    markSeen(all.flatMap((r) => r.earned.map((s) => s.key)));
  }

  // One card per exercise (or theme): its rank first when it has one, then its medals path by
  // path. A path not started yet shows its first step in grey and what to log.
  const LEVELS = ['Untrained', 'Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
  const rankHead = (r) => {
    const { level, pct, gap } = r.path.now;
    return `<span class="grow ms-rank-head"><span class="ms-rank-top">${title(r)}<span class="ms-level rank-${level}">${level ? LEVELS[level] : 'Not ranked yet'}</span></span>
      <span class="ms-rank-bar"><i class="rank-${level}" style="--fill:${Math.max(4, Math.min(100, Math.round(pct)))}%"></i></span>
      <small>${gap ? `${esc(gap)} to ${LEVELS[level + 1]}` : 'Top level'}</small></span>`;
  };
  function cards(list, section) {
    const groups = [...new Set(list.map((r) => r.path.group))];
    const extra = more(section.id);
    return `<div class="section-head"><h2>${esc(section.name)}</h2></div>
      <div class="ms-cards">${groups.map((g) => {
        const paths = list.filter((r) => r.path.group === g).sort((a, b) => !!b.path.rankPath - !!a.path.rankPath);
        const ranked = paths.find((r) => r.path.rankPath);
        const id = `${section.id}|${g}`;
        if (paths.every(notStarted)) {
          return `<details class="card ms-card is-new" data-card="${esc(id)}"${openCards.has(id) ? ' open' : ''}>
            <summary>${medal(paths[0], paths[0].status[0], 'locked', 36)}<span class="grow">${title(paths[0])}<small>${esc(paths[0].path.start)}</small></span><span class="ms-count">Not started</span>${icons.chev}</summary>
            ${paths.map((r) => `<div class="ms-path"><div class="ms-line"><b>${esc(r.path.name)}</b><span></span></div>
              <div class="ms-row-medals">${r.status.map((s) => `<button type="button" class="ms-step" data-ms="${esc(stepOf(r, s))}">${medal(r, s, 'locked', 44)}<small>${esc(s.step.title)}</small></button>`).join('')}</div></div>`).join('')}
          </details>`;
        }
        const got = paths.reduce((n, r) => n + r.earned.length, 0);
        const total = paths.reduce((n, r) => n + r.status.length, 0);
        return `<details class="card ms-card" data-card="${esc(id)}"${openCards.has(id) ? ' open' : ''}>
          <summary>${ranked ? art.crest(ranked.path.now.level, 36) : groupIcon(paths[0])}${ranked ? rankHead(ranked) : `<span class="grow">${title(paths[0])}</span>`}<span class="ms-count">${got} of ${total}</span>${icons.chev}</summary>
          ${paths.map((r) => `<div class="ms-path"><div class="ms-line"><b>${esc(r.path.name)}</b><span>${r.next ? (r.pct && (r.best || r.path.rankPath) && !r.path.noPct ? `${r.pct}% to the next` : '') : 'All earned'}</span></div>
            <div class="ms-row-medals">${r.status.map((s) => `<button type="button" class="ms-step" data-ms="${esc(stepOf(r, s))}">${medal(r, s, stateOf(r, s), 44)}<small>${esc(s.step.title)}</small></button>`).join('')}</div>
            ${r.next && r.best && r.pct && !r.path.noPct && !r.path.rankPath ? meter(r.pct) : ''}</div>`).join('')}
        </details>`;
      }).join('')}
      ${extra.length ? `<details class="card ms-card ms-more"><summary><span class="grow">More to try<small>${esc(extra.slice(0, 3).join(', '))}${extra.length > 3 ? ` and ${extra.length - 3} more` : ''}</small></span><span class="ms-count">${extra.length}</span>${icons.chev}</summary>
        <p class="ms-more-list">${esc(extra.join(', '))}. Each has its own medals once you log it.</p></details>` : ''}</div>`;
  }

  // One medal: when and how it was earned, or what it takes.
  function step(i, key) {
    const r = results().find((x) => x.path.key === key);
    const s = r && r.status[i];
    if (!s) return hub();
    const back = backTo && backTo.key === key ? backTo : { view: 'hub', label: 'Milestones' };
    const rows = [];
    if (s.hit) {
      rows.push(['Earned', M.fmtDay(s.date)]);
      if (s.detail) rows.push([r.path.parts ? 'Last one in' : 'With', s.detail]);
    } else if (r.path.parts) {
      r.path.parts.forEach((p) => rows.push([`${p.name} ${p.need}`, p.done ? `Done · ${p.best}` : p.best]));
    } else if (r.path.rankPath) {
      rows.push(['Now', r.path.now.level ? LEVELS[r.path.now.level] : 'Not ranked yet']);
      if (s === r.next && r.path.now.gap && r.path.now.level === s.step.v - 1) rows.push(['To go', r.path.now.gap]);
    } else if (r.best) {
      rows.push(['Your best', r.best.detail || r.path.fmt(r.best.value)]);
      if (!r.path.noPct) {
        const gap = r.path.lower ? r.best.value - s.step.v : s.step.v - r.best.value;
        if (gap > 0) rows.push(['To go', r.path.fmt(gap).replace(/^\+/, '')]);
      }
    }
    const pinnedNow = pins().includes(r.path.key);
    open(`${head(title(r), back.view, back.label)}
      <div class="ms-hero">${medal(r, s, stateOf(r, s), 96)}<span class="ms-kicker${s.hit ? ' is-gold' : ''}">${esc(r.path.name)}</span><h3${r.path.rankPath ? ` class="rank-${s.step.v}"` : ''}>${esc(s.step.title)}</h3>
        <p>${s.hit ? 'Earned' : s === r.next ? 'Next up' : notStarted(r) ? esc(r.path.start) : 'Not earned yet'}</p></div>
      ${rareCard(r, s)}
      ${s.hit ? '' : `<div class="card ms-rule"><h3>How to earn it</h3><p>${esc(r.path.rule)}</p></div>`}
      ${rows.length ? `<div class="card card-list">${rows.map(([k, v]) => `<div class="entry-row rec-row"><div class="entry-row-main"><div class="entry-row-title">${esc(k)}</div></div><div class="rec-value">${esc(v)}</div></div>`).join('')}
        ${!s.hit && s === r.next && r.pct && !r.path.noPct && !r.path.rankPath ? `<div class="ms-meter-row">${meter(r.pct)}<small>${r.pct}% of the way from the last step</small></div>` : ''}</div>` : ''}
      ${s.hit && s.entry ? `<button type="button" class="btn btn-secondary btn-block" data-ms-entry="${esc(s.entry)}">Open the workout</button>` : ''}
      ${r.status.length > 1 ? `<div class="card ms-ladder"><div class="ms-row-medals">${r.status.map((x) => `<button type="button" class="ms-step${x === s ? ' is-here' : ''}" data-ms="${esc(stepOf(r, x))}">${medal(r, x, stateOf(r, x), 40)}<small>${esc(x.step.title)}</small></button>`).join('')}</div></div>` : ''}
      <button type="button" class="btn btn-ghost btn-block" data-ms-pin="${esc(r.path.key)}">${pinnedNow ? 'Unpin' : 'Pin to the top of Milestones'}</button>`, { tall: true });
  }

  function show(view) {
    const [what, ...rest] = view.split(':');
    if (what === 'exercise') { backTo = null; openExercise(rest.join(':')); return; }
    if (what === 'step') step(Number(rest[0]), rest.slice(1).join(':'));
    else { backTo = null; hub(); }
    sheet().scrollTop = 0;
  }
  sheet().addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-ms], [data-ms-entry], [data-ms-pin], [data-ms-next]');
    if (!el || !sheet().contains(el)) return;
    if (el.dataset.msEntry) { backTo = null; openEntry(el.dataset.msEntry); return; }
    if (el.dataset.msPin) { togglePin(el.dataset.msPin); el.textContent = pins().includes(el.dataset.msPin) ? 'Unpin' : 'Pin to the top of Milestones'; return; }
    if (el.dataset.msNext) { celebrate(Number(el.dataset.msNext)); return; }
    show(el.dataset.ms);
  });

  // The fold on an exercise page: each of its paths with its medal and dots.
  function fold(exId) {
    const list = results().filter((r) => r.path.exs.includes(exId));
    if (!list.length) return null;
    const got = list.reduce((n, r) => n + r.earned.length, 0);
    const total = list.reduce((n, r) => n + r.status.length, 0);
    return {
      summary: `${got} of ${total}`,
      html: `<div class="ms-rows">${list.map((r) => `<button type="button" class="ms-row" data-ms-step="${esc(stepOf(r, r.next || top(r)))}">${pathMedal(r, 36)}<span class="grow"><b>${esc(r.path.name)}</b>
        <small>${r.path.rankPath ? `${r.path.now.level ? LEVELS[r.path.now.level] : 'Not ranked'} now · ` : ''}${r.next ? `Next: ${esc(r.next.step.title)}${r.pct && (r.best || r.path.rankPath) && !r.path.noPct ? ` · ${r.pct}%` : ''}` : 'All earned'}</small></span>${dots(r)}</button>`).join('')}</div>`,
      wire(root, label) {
        root.querySelectorAll('[data-ms-step]').forEach((b) => b.addEventListener('click', () => {
          const [, i, ...key] = b.dataset.msStep.split(':');
          backTo = { key: key.join(':'), view: `exercise:${exId}`, label };
          step(Number(i), key.join(':'));
          sheet().scrollTop = 0;
        }));
      },
    };
  }

  // A rank reached twice over (Novice and Intermediate from the same workout or a backlog)
  // shows only the highest; the lower ones count as seen with it.
  function collapse(list) {
    const best = new Map();
    list.filter((x) => x.r.path.rankPath).forEach((x) => {
      const b = best.get(x.r.path.key);
      if (!b || x.s.step.v > b.s.step.v) best.set(x.r.path.key, x);
    });
    return list.filter((x) => !x.r.path.rankPath || best.get(x.r.path.key) === x)
      .map((x) => ({ ...x, keys: x.r.path.rankPath ? list.filter((y) => y.r.path.key === x.r.path.key).map((y) => y.s.key) : [x.s.key] }));
  }

  // One sheet per medal, smallest first, the biggest last. A medal is marked seen when its
  // sheet is closed or moved past, never just by opening.
  let queue = [];
  let savedLine = '';
  function celebrate(n) {
    if (n > 0) markShown(queue[n - 1].keys);
    const x = queue[n];
    const r = x.r;
    const more = n < queue.length - 1;
    open(`<div class="ms-moment">
      ${n === 0 && savedLine ? `<p class="ms-saved">${esc(savedLine)}</p>` : ''}
      <div class="ms-hero">${medal(r, x.s, 'earned', 112)}<span class="ms-kicker is-gold">${r.path.rankPath ? 'New rank' : 'Milestone'}${queue.length > 1 ? ` ${n + 1} of ${queue.length}` : ''}</span>
        <h2${r.path.rankPath ? ` class="rank-${x.s.step.v}"` : ''}>${esc(x.s.step.title)}</h2><p>${esc(r.path.group)}${x.s.detail ? ` · ${esc(x.s.detail)}` : ''}</p></div>
      ${rareCard(r, x.s)}
      ${r.next ? `<div class="card ms-next"><div class="ms-line"><b>Next: ${esc(r.next.step.title)}</b><span>${r.pct && !r.path.noPct ? `${r.pct}% there` : ''}</span></div>${r.pct && !r.path.noPct ? meter(r.pct) : ''}</div>` : ''}
      <div class="ms-foot"><button type="button" class="btn btn-secondary" data-ms="hub">All milestones</button>
        ${more ? `<button type="button" class="btn btn-primary" data-ms-next="${n + 1}">Next</button>` : '<button type="button" class="btn btn-primary" data-action="close-modal">Done</button>'}</div>
    </div>`);
    onClose(() => markShown(x.keys));
    sheet().scrollTop = 0;
  }
  function moment(fresh, saved) {
    queue = collapse(fresh).sort((a, b) => order(a) - order(b));
    savedLine = saved;
    celebrate(0);
  }
  function note(fresh, saved) {
    const list = collapse(fresh).sort((a, b) => order(b) - order(a));
    const text = list.length === 1 ? `Milestone: ${named(list[0].r, list[0].s)}` : `${list.length} milestones: ${named(list[0].r, list[0].s)} and more`;
    notify(saved ? `${saved} ${text}.` : text, {
      kind: 'award', label: 'See',
      run: () => {
        markShown(list.flatMap((x) => x.keys));
        show(list.length === 1 ? stepOf(list[0].r, list[0].s) : 'hub');
      },
    });
  }

  return { show, fold, moment, note };
};
