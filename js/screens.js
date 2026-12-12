/* Wallet's screens: Home (last month's savings, scored), the sheets it opens (Progress, Gain or
   lose, Money flow), the wallet library and Profile. Each returns HTML. */
import { money, signed, pct, esc, short, MONTHS } from './format.js?v=3.0.0';
import { CAT, scoreBand } from './model.js?v=3.0.0';
import { I } from './icons.js?v=3.0.0';
import { MEDALS, scoreWord, insights } from './months.js?v=3.0.0';

const clamp01 = v => Math.max(0, Math.min(1, v || 0));
const r1 = v => Math.round(v * 10) / 10;

/* ---------------- geometry ---------------- */
const CX = 160, CY = 160;
const pt = (r, a) => { const t = (a * Math.PI) / 180; return [r1(CX + r * Math.sin(t)), r1(CY - r * Math.cos(t))]; };
function arc(r, a0, a1, ccw = false) {
  const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1);
  return `M${x0} ${y0}A${r} ${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} ${ccw ? 0 : 1} ${x1} ${y1}`;
}
const A0 = -125, SWEEP = 250, MAXP = 1.5, GOAL_A = A0 + SWEEP / MAXP;

/* the big gauge: saved against the goal (the goal sits two thirds round, so a month can run
   ahead of it), three medal segments inside, and the score along the bottom */
function gauge(r) {
  const done = r.status === 'done';
  const p = done ? Math.max(0, Math.min(MAXP, r.pct)) : 0;
  const fillTo = A0 + (SWEEP * p) / MAXP;
  const segs = [[-100, -40], [-30, 30], [40, 100]];
  const medals = done ? MEDALS.map(m => r.medals[m.id]) : [false, false, false];
  const [gx0, gy0] = pt(124, GOAL_A), [gx1, gy1] = pt(136, GOAL_A);
  const bottom = done ? `${r.score}% OF GOAL · ${scoreWord(r.score).toUpperCase()}` : r.status === 'current' ? 'SCORED WHEN THE MONTH ENDS' : r.status === 'future' ? 'NOT YET' : 'NO DATA FOR THIS MONTH';
  return `<svg class="gauge-svg" viewBox="0 0 320 320" aria-hidden="true">
    <defs>
      <path id="gTop" d="${arc(140, A0, -A0)}"/>
      <path id="gBot" d="${arc(146, 232, 128, true)}"/>
    </defs>
    <path d="${arc(112, A0, -A0)}" class="g-track"/>
    ${p > 0.004 ? `<path d="${arc(112, A0, Math.max(A0 + 1, fillTo))}" class="g-fill${p >= 1 ? ' hit' : ''}"/>` : ''}
    <line x1="${gx0}" y1="${gy0}" x2="${gx1}" y2="${gy1}" class="g-tick"/>
    ${segs.map(([a, b], i) => `<path d="${arc(84, a, b)}" class="g-seg${medals[i] ? ' on' : ''}"/>`).join('')}
    <text class="g-lbl"><textPath href="#gTop" startOffset="28%" text-anchor="middle">SHORT —</textPath></text>
    <text class="g-lbl"><textPath href="#gTop" startOffset="${((GOAL_A - A0) / SWEEP * 100).toFixed(1)}%" text-anchor="middle">GOAL</textPath></text>
    <text class="g-lbl"><textPath href="#gTop" startOffset="88%" text-anchor="middle">— AHEAD</textPath></text>
    <text class="g-lbl g-bot"><textPath href="#gBot" startOffset="50%" text-anchor="middle">${esc(bottom)}</textPath></text>
  </svg>`;
}

/* small charts for the dashboards: one bar per month, the chosen month solid */
function bars(list, { sel, line, color, fmt = money, lineLabel = '' }) {
  const W = 320, H = 150, top = 22, base = 122, bw = 18, gap = (W - 12 * bw) / 12;
  const vals = list.map(x => (x.v == null ? null : x.v));
  const hi = Math.max(1, ...vals.filter(v => v != null).map(Math.abs), line || 0);
  const y = v => base - ((base - top) * Math.max(0, v)) / hi;
  let h = `<svg class="mini" viewBox="0 0 ${W} ${H}" style="--hc:${color}" aria-hidden="true">`;
  list.forEach((x, i) => {
    const xx = r1(gap / 2 + i * (bw + gap));
    if (x.v == null) { h += `<rect x="${xx}" y="${base - 3}" width="${bw}" height="3" rx="1.5" class="mb-none"/>`; }
    else {
      const yy = y(x.v), hh = Math.max(3, base - yy);
      h += `<rect x="${xx}" y="${r1(base - hh)}" width="${bw}" height="${r1(hh)}" rx="5" class="mb${i === sel ? ' sel' : ''}${x.v < 0 ? ' neg' : ''}"/>`;
      if (i === sel) h += `<text x="${r1(xx + bw / 2)}" y="${r1(base - hh - 7)}" class="mb-v" text-anchor="${i > 9 ? 'end' : i < 2 ? 'start' : 'middle'}">${esc(fmt(x.v))}</text>`;
    }
    h += `<text x="${r1(xx + bw / 2)}" y="${H - 8}" class="mb-l${i === sel ? ' sel' : ''}" text-anchor="middle">${MONTHS[i][0]}</text>`;
  });
  if (line) h += `<line x1="0" x2="${W}" y1="${r1(y(line))}" y2="${r1(y(line))}" class="mb-line"/><text x="2" y="${r1(y(line)) - 5}" class="mb-ll">${esc(lineLabel)}</text>`;
  return h + `</svg>`;
}
function line(points, { color, sel }) {
  const W = 320, H = 130, top = 20, base = 104;
  const vs = points.filter(p => p.v != null).map(p => p.v);
  if (!vs.length) return '';
  const lo = Math.min(...vs) - 8, hi = Math.max(...vs) + 4, step = W / 12;
  const xy = (p, i) => [r1(step / 2 + i * step), r1(base - ((base - top) * (p.v - lo)) / (hi - lo || 1))];
  const pts = points.map((p, i) => (p.v == null ? null : xy(p, i))).filter(Boolean);
  let h = `<svg class="mini" viewBox="0 0 ${W} ${H}" style="--hc:${color}" aria-hidden="true"><polyline points="${pts.map(p => p.join(',')).join(' ')}" class="ml"/>`;
  points.forEach((p, i) => {
    const [x] = xy({ v: lo }, i);
    if (p.v != null) { const [, y] = xy(p, i); h += `<circle cx="${x}" cy="${y}" r="${i === sel ? 5 : 3}" class="md${i === sel ? ' sel' : ''}"/>${i === sel ? `<text x="${x}" y="${y - 10}" class="mb-v" text-anchor="middle">${p.v}</text>` : ''}`; }
    h += `<text x="${x}" y="${H - 6}" class="mb-l${i === sel ? ' sel' : ''}" text-anchor="middle">${MONTHS[i][0]}</text>`;
  });
  return h + `</svg>`;
}

/* ---------------- home ---------------- */
export function homeHTML(M, R, { sel, page, name, banner = '' }) {
  const r = R.list[sel], done = r.status === 'done';
  const medalsOn = done ? r.medalCount : 0;
  const initial = (name || 'Y').trim()[0].toUpperCase();
  const strip = R.list.slice(page * 6, page * 6 + 6).map(x => {
    const inner = x.status === 'done' ? x.score : x.status === 'current' ? '' : x.status === 'future' ? x.m + 1 : '–';
    return `<button type="button" class="ms ms-${x.status}${x.m === sel ? ' on' : ''}${x.status === 'done' && x.medalCount === 3 ? ' gold' : ''}" data-month="${x.m}" aria-label="${esc(x.name)}${x.status === 'done' ? `, score ${x.score}` : ''}">
      <span>${x.label}</span><b>${inner}</b></button>`;
  }).join('');

  let h = `<section class="mhero">
    <div class="hero-top">
      <div class="avatar sm">${esc(initial)}</div>
      <div class="hero-id"><b>${esc(name || 'You')}</b><span>${r.label} medals · ${medalsOn} of 3</span></div>
      <div class="medals">${MEDALS.map(m => `<span class="medal${done && r.medals[m.id] ? ' on' : ''}" title="${esc(m.what)}">${I[m.icon]}</span>`).join('')}</div>
    </div>
    <div class="hero-row">
      <div><h1>Monthly Savings</h1><span>${esc(r.name)} ${r.year}</span></div>
      <button class="prog-btn" type="button" data-sheet="progress">${I.trend}Progress<i>›</i></button>
    </div>
    <div class="mstrip">
      <button type="button" class="ms-arrow" data-page="${page - 1}" ${page === 0 ? 'disabled' : ''} aria-label="Earlier months">‹</button>
      <div class="ms-row">${strip}</div>
      <button type="button" class="ms-arrow" data-page="${page + 1}" ${page === 1 ? 'disabled' : ''} aria-label="Later months">›</button>
    </div>
    <div class="gauge">${gauge(r)}
      <div class="g-c">
        <span>${done ? 'Saved' : r.status === 'current' ? 'In progress' : 'Saved'}</span>
        <b>${done ? money(r.saved) : '—'}</b>
        <em>${done ? `of ${money(r.goal)} goal` : r.status === 'current' ? `Check back on ${MONTHS[(r.m + 1) % 12]} 1` : r.status === 'future' ? 'Not here yet' : 'No paystubs this month'}</em>
      </div>
    </div>
  </section>`;

  h += `<div class="duo">
    <button type="button" class="duo-b" data-sheet="gain"><span style="--hc:${CAT.flow}">${I.scale}</span><b>Gain or lose</b><i>›</i></button>
    <button type="button" class="duo-b" data-sheet="flow"><span style="--hc:${CAT.bills}">${I.bolt}</span><b>Money flow</b><i>›</i></button>
  </div>`;
  h += banner;

  const A = R.avg;
  const tile = (label, v, ref, p, color) => `<div class="mt" style="--hc:${color}"><span>${esc(label)}</span><b>${v}</b><em>${ref ? `/ ${ref}` : '&nbsp;'}</em><i class="mt-bar"><i style="--p:${clamp01(p).toFixed(3)}"></i></i></div>`;
  h += `<div class="mts">`
    + tile('Income', done ? short(r.income) : '–', A ? short(A.income) : '', done && A ? r.income / A.income : 0, CAT.income)
    + tile('Bills', done ? short(r.bills) : '–', done ? short(r.income) : '', done && r.income ? r.bills / r.income : 0, CAT.bills)
    + tile('Spending', done ? short(r.spend) : '–', M.save ? short(M.save.spend) : '', done && M.save?.spend ? r.spend / M.save.spend : 0, CAT.score)
    + tile('Tips', done ? short(r.tips) : '–', A ? short(A.tips) : '', done && A?.tips ? r.tips / A.tips : 0, CAT.cash)
    + `</div>`;

  /* collapsed dashboards, a graph inside each */
  const series = f => R.list.map(x => ({ v: x.status === 'done' ? f(x) : null }));
  const dash = (id, icon, color, title, val, body, open = false) => `<details class="db" data-db="${id}"${open ? ' open' : ''}>
    <summary><span class="db-ic" style="--hc:${color}">${icon}</span><b style="color:${color}">${esc(title)}</b><em>${esc(val)}</em><i class="db-ch">${I.chev}</i></summary>
    <div class="db-body">${body}</div></details>`;
  const S = M.save;
  const groups = M.bills.groups.filter(g => !g.future).sort((a, b) => b.total - a.total);
  h += `<div class="dbs">`
    + dash('save', I.save, CAT.flow, 'Savings', done ? money(r.saved) : '–',
      bars(series(x => x.saved), { sel, line: R.goal, color: CAT.flow, lineLabel: `goal ${money(R.goal)}` })
      + `<div class="db-foot"><span>Saved this year <b>${money(R.ytdSaved)}</b></span><span>Average score <b>${R.avgScore ?? '–'}</b></span></div>`
      + `<button class="db-link" type="button" data-open="flow">Open the save plan card ›</button>`)
    + dash('income', I.income, CAT.income, 'Income', done ? money(r.income) : '–',
      bars(series(x => x.income), { sel, line: A?.income, color: CAT.income, lineLabel: 'average' })
      + `<div class="db-foot"><span>${esc(r.label)} tips <b>${done ? money(r.tips) : '–'}</b></span><span>Take-home ${M.year} <b>${money(M.ytd.takeHome)}</b></span></div>`
      + `<button class="db-link" type="button" data-open="pay">Open Gross &amp; Net ›</button>`)
    + dash('spend', I.card, CAT.score, 'Spending', done ? money(r.spend) : '–',
      bars(series(x => x.spend), { sel, line: S?.spend, color: CAT.score, lineLabel: 'usual' })
      + `<div class="db-foot"><span>On cards, beyond bills${done && r.spendEstimated ? ' (estimated)' : ''}</span></div>`)
    + dash('bills', I.bills, CAT.bills, 'Bills', money(M.billsMonthly),
      `<div class="db-rows">${groups.map(g => `<div><span>${esc(g.name)}</span><b>${money(g.total)}</b></div>`).join('')}<div class="tot"><span>Every month</span><b>${money(M.billsMonthly)}</b></div></div>`
      + `<button class="db-link" type="button" data-open="bills">Open the bills card ›</button>`)
    + (M.fico.list.length ? dash('credit', I.score, CAT.credit, 'Credit', M.fico.last ? String(M.fico.last.score) : '–',
      line(MONTHS.map((_, i) => { const f = M.fico.actual.find(x => x.m === i && x.year === M.year); return { v: f ? f.score : null }; }), { color: CAT.credit, sel })
      + `<div class="db-foot"><span>${M.fico.last ? esc(scoreBand(M.fico.last.score)) : ''}</span><span>Cards used <b>${M.util?.limit ? pct(M.util.value, 1) : '–'}</b></span></div>`
      + `<button class="db-link" type="button" data-open="credit">Open credit ›</button>`) : '')
    + dash('year', I.sheet, CAT.cash, `${M.year} in review`, money(M.ytd.takeHome), '<div data-lazy="year"><p class="p-note">Loading…</p></div>')
    + `</div>`;
  return h;
}

/* ---------------- the sheets Home opens ---------------- */
const sheetHead = (title, sub) => `<div class="grab"></div><div class="st-head"><div><h3>${esc(title)}</h3>${sub ? `<span class="st-sub">${esc(sub)}</span>` : ''}</div><button class="p-btn" data-dismiss type="button" aria-label="Close">${I.close}</button></div>`;
const row = (icon, color, t, s, v) => `<div class="r"><span class="r-ic" style="--hc:${color}">${icon}</span><span class="r-t"><b>${esc(t)}</b>${s ? `<span>${esc(s)}</span>` : ''}</span>${v ? `<span class="r-v"><b>${esc(v)}</b></span>` : ''}</div>`;

export function progressSheet(M, R) {
  const done = R.done;
  return sheetHead('Progress', `${M.year} · every finished month`)
    + `<div class="ps-top"><div><b>${R.avgScore ?? '–'}</b><span>average score</span></div><div><b>${money(R.ytdSaved)}</b><span>saved so far</span></div><div><b>${done.filter(x => x.medals.goal).length}<em>/${done.length}</em></b><span>goals hit</span></div></div>`
    + bars(R.list.map(x => ({ v: x.status === 'done' ? x.score : null })), { sel: R.last ? R.last.m : -1, line: 100, color: 'var(--acc)', fmt: v => String(v), lineLabel: 'goal' })
    + `<div class="rows">${done.slice().reverse().map(x => row(MEDALS.map(m => (x.medals[m.id] ? '●' : '○')).join(''), x.score >= 100 ? CAT.flow : 'var(--acc)', `${x.name}`, `${money(x.saved)} saved · ${x.medalCount} of 3 medals${x.source === 'estimate' ? ' · estimated' : ''}`, `${x.score}`)).join('')}</div>`
    + `<p class="p-note">The score is what you saved against your ${money(R.goal)} monthly goal, up to 100. ${R.done.some(x => x.source === 'accounts') ? 'Months with bank statements use what your accounts really kept.' : 'Saved is estimated as take-home minus bills and card spending. Add the history sheet with your bank statements for the real number.'}</p>`;
}

export function gainSheet(R, sel) {
  const r = R.list[sel], X = insights(R, r);
  if (!X) return sheetHead('Gain or lose', r.name) + `<p class="p-note">${r.status === 'current' ? `${r.name} is still running. It's scored on ${MONTHS[(r.m + 1) % 12]} 1, once the month is over.` : 'Nothing to compare for this month.'}</p>`;
  const head = X.delta == null ? `${money(r.saved)} saved` : `${X.gained ? 'Gained' : 'Lost'} ${money(Math.abs(X.delta))}`;
  return sheetHead('Gain or lose', `${r.name} against ${r.prev ? r.prev.name : 'your goal'}`)
    + `<div class="gl-big ${X.gained === false ? 'down' : 'up'}"><b>${head}</b><span>${X.delta == null ? `goal ${money(r.goal)}` : `${money(r.saved)} saved in ${r.label}, ${money(r.prev.saved)} in ${r.prev.label}`}${X.vsAvg != null ? ` · ${signed(X.vsAvg)} against your average month` : ''}</span></div>`
    + (X.why.length ? `<div class="st-sec">What changed</div><div class="rows">${X.why.map(w => row(w.up ? I.trend : I.down, w.up ? CAT.flow : CAT.score, w.t, w.s)).join('')}</div>` : '')
    + `<div class="st-sec">What to improve</div><div class="rows">${X.fix.map(f => row(I.flag, 'var(--acc)', f.t, f.s)).join('')}</div>`;
}

export function flowSheet(R, sel) {
  const r = R.list[sel];
  if (r.status !== 'done') return sheetHead('Money flow', r.name) + `<p class="p-note">${r.name} isn't finished yet. Money flow shows once it's over.</p>`;
  const tot = r.income || 1, seg = (v, c) => `<i style="flex:${Math.max(0, v) / tot};background:${c}"></i>`;
  return sheetHead('Money flow', `${r.name} ${r.year}`)
    + `<div class="flow-bar">${seg(r.bills, CAT.bills)}${seg(r.spend, CAT.score)}${seg(Math.max(0, r.saved), CAT.flow)}</div>`
    + `<div class="sp-math">
      <div><span>Take-home${r.tips ? ` (incl. ${money(r.tips)} tips)` : ''}</span><b>${money(r.income)}</b></div>
      <div><span>Bills</span><b>−${money(r.bills)}</b></div>
      <div><span>Card spending beyond bills${r.spendEstimated ? ' (estimated)' : ''}</span><b>−${money(r.spend)}</b></div>
      ${r.source === 'accounts' ? `<div><span>Other spending, cash and transfers</span><b>${signed(r.saved - (r.income - r.out))}</b></div>` : ''}
      <div class="sp-eq" style="--hc:${CAT.flow}"><span>Saved${r.source === 'accounts' ? ' (your accounts)' : ''}</span><b>${signed(r.saved)}</b></div>
    </div>`
    + `<p class="p-note">${pct(r.bills / tot)} went to bills, ${pct(r.spend / tot)} to card spending and ${pct(Math.max(0, r.saved) / tot)} was saved.</p>`;
}

/* ---------------- the wallet library: one Gross & Net card, the credit cards under it ---------------- */
export function libraryHTML(cards, face, M) {
  const [pay, ...credit] = cards;
  const score = M.fico.last;
  return `<div class="lib-bg" data-lib-close></div>
    <div class="lib" role="dialog" aria-modal="true" aria-label="Wallet">
      <div class="lib-head"><div><h2>Wallet</h2><span>${score ? `Credit score ${score.score} · ${esc(scoreBand(score.score))}` : 'Tap a card to open it'}</span></div>
        <button class="p-btn" data-lib-close type="button" aria-label="Close">${I.close}</button></div>
      ${pay ? `<button class="lib-item big" type="button" data-ci="0" style="--i:0" aria-label="Open ${esc(pay.title)}">
        <div class="card lib-card t-${pay.theme}" aria-hidden="true">${face(pay)}<i class="sheen"></i></div></button>` : ''}
      ${credit.length ? `<div class="lib-sec">Credit cards</div><div class="lib-grid">${credit.map((c, i) => `
        <button class="lib-item" type="button" data-ci="${i + 1}" style="--i:${i + 1}" aria-label="Open ${esc(c.title)}">
          <div class="card lib-card t-${c.theme}" aria-hidden="true">${face(c)}<i class="sheen"></i></div></button>`).join('')}</div>` : ''}
    </div>`;
}

/* ---------------- profile: themes, linked data, exports ---------------- */
export const ACCENTS = [['violet', '#5b5cf0'], ['green', '#1fb978'], ['blue', '#2f7cf6'], ['orange', '#f0892a'], ['pink', '#e0457b']];
export function profileHTML(M, R, { source, title, syncedAgo, version, mode, accent, hist, histError, busy }) {
  const name = source === 'sheet' ? title : 'You';
  const seg = (items, cur, attr) => `<div class="seg sc" role="radiogroup" style="--n:${items.length}">${items.map(([id, l]) => `<button type="button" role="radio" ${attr}="${id}" class="${id === cur ? 'on' : ''}" aria-checked="${id === cur}">${esc(l)}</button>`).join('')}<i class="seg-ind" style="transform:translateX(${items.findIndex(x => x[0] === cur) * 100}%)"></i></div>`;
  const nav = (attr, icon, color, t, s, right = I.chev) => `<button class="r r-btn" type="button" ${attr}><span class="r-ic" style="--hc:${color}">${icon}</span><span class="r-t"><b>${esc(t)}</b>${s ? `<span>${esc(s)}</span>` : ''}</span><span class="r-v r-go">${right}</span></button>`;
  return `<div class="prof-head"><div class="avatar">${esc(name.trim()[0].toUpperCase())}</div>
      <div><h2>${esc(name)}</h2><span>${source === 'sheet' ? `Synced ${esc(syncedAgo)}` : 'Demo data · every number is made up'}${R.avgScore != null ? ` · average score ${R.avgScore}` : ''}</span></div></div>

    <div class="block"><h2>Appearance</h2><div class="rows pad">
      <div class="set-l">Mode</div>${seg([['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']], mode, 'data-mode')}
      <div class="set-l">Theme</div><div class="swatches">${ACCENTS.map(([id, c]) => `<button type="button" class="sw${id === accent ? ' on' : ''}" data-accent="${id}" style="--c:${c}" aria-label="${id}" aria-pressed="${id === accent}"></button>`).join('')}</div>
    </div></div>

    <div class="block"><h2>Linked data</h2><div class="rows">
      ${nav('data-settings', I.sheet, CAT.cash, 'Google Sheet planner', source === 'sheet' ? `Connected to ${title} · synced ${syncedAgo}` : 'Not connected · showing demo data')}
      ${nav('data-settings', I.link, CAT.income, 'History sheet', histError ? histError : hist ? 'Connected · bank statements and past years' : 'Optional · adds bank statements, so saved is the real number')}
      ${source === 'sheet' ? nav('data-sync', I.sync, CAT.flow, busy ? 'Syncing…' : 'Sync now', 'Wallet also syncs whenever you open it', '') : ''}
      <div class="r"><span class="r-ic" style="--hc:${M.checks.ok === M.checks.total ? CAT.flow : CAT.bills}">${M.checks.ok === M.checks.total ? I.good : I.mid}</span><span class="r-t"><b>Sheet check</b><span>${M.checks.ok} of ${M.checks.total} of your sheet’s totals match</span></span></div>
    </div></div>

    <div class="block"><h2>Exports</h2><div class="rows">
      ${nav('data-export="months"', I.copy, 'var(--acc)', 'Monthly scores (CSV)', `${R.done.length} finished months: in, out, saved, score, medals`, I.down)}
      ${nav('data-export="sheet"', I.copy, 'var(--acc)', 'Everything Wallet read (JSON)', 'The raw copy of your sheet stored on this phone', I.down)}
    </div></div>

    <div class="block"><h2>About</h2><div class="rows">
      <div class="r"><span class="r-ic" style="--hc:var(--muted)">${I.shield}</span><span class="r-t"><b>Privacy</b><span>Your link, key and numbers stay on this phone. The script only reads your sheet.</span></span></div>
    </div></div>
    <p class="foot">Wallet ${esc(version)}</p>`;
}

export function monthsCsv(R) {
  return ['month,take_home,tips,bills,card_spending,saved,saved_from,goal,score,medal_goal,medal_covered,medal_lean',
    ...R.done.map(r => [`${r.year}-${String(r.m + 1).padStart(2, '0')}`, r.income, r.tips, r.bills, r.spend, r.saved, r.source, Math.round(r.goal * 100) / 100, r.score, +r.medals.goal, +r.medals.covered, +r.medals.lean].join(','))].join('\n');
}
