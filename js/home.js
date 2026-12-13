/* Home: the Fuel app's Diary, for money. Months instead of days, and the month on screen is a
   finished one: what you saved against your goal, scored, with the medals you earned.
   The markup is the Diary's (progcard, weekstrip, dial, dpair, macro tiles, folding log sections),
   so the Fuel stylesheet draws it the same way. */
import { money, signed, short, pct, esc, MONTHS } from './format.js?v=4.0.0';
import { MEDALS, scoreWord, insights, monthFull } from './months.js?v=4.0.0';
import { scoreBand } from './model.js?v=4.0.0';
import { uiSq, uiSqs, uiCap, uiSub, uiFacts, uiTabs, medalArt, verdict, CLR, IC } from './ui.js?v=4.0.0';

const clamp01 = v => Math.max(0, Math.min(1, v || 0));
const r1 = v => Math.round(v * 10) / 10;
const pc = f => { const p = Math.round(f * 100); return f < 1 && p >= 100 ? 99 : p; };

/* ---------------- the medals and the three month scores ---------------- */
const RAR = { goal: 'rare', covered: 'uncommon', lean: 'common' };
export function medalProgress(M, r) {
  const usual = M.save?.spend;
  return {
    goal: r.goal > 0 ? r.saved / r.goal : r.saved > 0 ? 1 : 0,
    covered: r.out > 0 ? r.income / r.out : 1,
    lean: r.spend > 0 ? (usual != null ? (usual * 1.02) / r.spend : (r.income * 0.3) / r.spend) : 1,
  };
}
export function medalsHTML(M, r) {
  const done = r.status === 'done', P = done ? medalProgress(M, r) : null;
  return MEDALS.map(m => {
    const on = done && r.medals[m.id];
    return `<button class="medal r-${RAR[m.id]}${on ? ' on' : ''}" type="button" data-medal="${m.id}" aria-label="${esc(m.name)}: ${esc(m.what)}${on ? ', earned' : done ? `, ${pc(clamp01(P[m.id]))}% of the way` : ''}">${medalArt(m.icon, RAR[m.id], on, P ? P[m.id] : 0)}</button>`;
  }).join('');
}
/* Pay, Spending and Kept, 0–100, for the inner circle of the dial */
export function monthScores(M, R, r) {
  if (r.status !== 'done') return null;
  const A = R.avg, usual = M.save?.spend ?? A?.spend ?? 0;
  const pay = A?.income > 0 ? Math.round(clamp01(r.income / A.income) * 100) : 100;
  const spend = r.spend <= usual || r.spend <= 0 ? 100 : Math.round(clamp01(usual / r.spend) * 100);
  const need = A?.income > 0 && r.goal > 0 ? r.goal / A.income : 0;
  const rate = r.income > 0 ? r.saved / r.income : 0;
  const kept = need > 0 ? Math.round(clamp01(rate / need) * 100) : rate > 0 ? 100 : 0;
  return { pay, spend, kept, usual, need, rate };
}

/* ---------------- the hero ---------------- */
function stripHTML(R, sel, page) {
  return R.list.slice(page * 6, page * 6 + 6).map(x => {
    const done = x.status === 'done';
    const ring = `<svg class="wring" viewBox="0 0 36 36" aria-hidden="true"><circle class="wr-trk" cx="18" cy="18" r="15.5"/>`
      + (done && x.score > 0 ? `<circle class="wr-fill" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${x.score} 100" style="stroke:${x.m === sel ? verdict(x.score / 100) : '#fff'}"/>` : '')
      + (x.status === 'current' ? `<circle class="wr-fut" cx="18" cy="18" r="15.5"/>` : '') + `</svg>`;
    const inner = done ? x.score : x.status === 'empty' ? '–' : '';
    const lbl = `${x.name}${done ? `, score ${x.score}, ${x.medalCount} of 3 medals` : x.status === 'current' ? ', still running' : x.status === 'future' ? ', not here yet' : ', no data'}`;
    return `<button class="wday${x.m === sel ? ' sel' : ''}${x.status === 'current' ? ' istoday' : ''}" type="button" data-month="${x.m}" ${x.status === 'future' ? 'disabled' : ''} aria-label="${esc(lbl)}">`
      + `<span class="wd">${x.label}</span><span class="wn${String(inner).length > 2 ? ' w3' : ''}">${ring}${inner}</span></button>`;
  }).join('');
}

/* the scores' sparkline on the Progress button, or the chart icon */
function sparkHTML(R) {
  const pts = R.done.slice(-6);
  if (pts.length < 2) return '<path class="sp-ico" d="M4 15 L14 7 L22 11 L36 3"/><path class="sp-ico" d="M29 3 H36 V10"/>';
  const X = i => 2 + (i / (pts.length - 1)) * 34, Y = v => 15 - (v / 100) * 12;
  const d = 'M' + pts.map((p, i) => `${X(i).toFixed(1)},${Y(p.score).toFixed(1)}`).join('L');
  const l = pts.length - 1;
  return `<path class="sp-area" d="${d}L${X(l).toFixed(1)},18L2,18Z"/><path class="sp-line" d="${d}"/><circle class="sp-end" cx="${X(l).toFixed(1)}" cy="${Y(pts[l].score).toFixed(1)}" r="2.4"/>`;
}

/* the dial: two full circles, drawn on the Fuel app's own paths (pathLength 100, so a dash is a percent).
   Over the top: the outer arc fills to your goal, then "ahead" lays over it in green.
   Under the bottom: Pay, Spending and Kept on the inner circle; the share of your goal on the outer. */
function dialHTML(M, R, r) {
  const done = r.status === 'done', S = monthScores(M, R, r);
  const f = done ? Math.max(0, r.pct) : 0;
  const gFrac = Math.min(1, f), aFrac = Math.min(1, Math.max(0, f - 1) / 0.5);
  const dash = (x, cls, id, d) => `<path class="dfill ${cls}${x > 0 ? '' : ' dnone'}"${id ? ` id="${id}"` : ''} d="${d}" pathLength="100" stroke-dasharray="${(x * 100).toFixed(2)} 100"/>`;
  const TOP = 'M37.28 143.00A124.5 124.5 0 0 1 282.72 143.00';
  const zoneCol = done ? verdict(Math.min(1, f)) : '#9a9aa6';
  const arc = (id, d, hit, lbl, key, v, label) => `<g class="darc" id="${id}" data-score="${key}" role="button" tabindex="0" aria-label="${esc(label)}">
      <path class="dtrack" d="${d}"/>${dash(v == null ? 0 : v / 100, '', '', d).replace('class="dfill ', `style="stroke:${v == null ? '#fff' : verdict(v / 100)}" class="dfill `)}
      <text class="dlbl" text-anchor="middle"><textPath href="#${lbl}" startOffset="50%"><tspan class="dk">${key === 'spend' ? 'SPEND' : key.toUpperCase()} </tspan><tspan class="dv">${v == null ? '–' : v}</tspan></textPath></text>
      <path class="dhit" d="${hit}"/></g>`;
  const ctitle = done ? 'Saved' : r.status === 'current' ? 'In progress' : r.status === 'future' ? 'Not yet' : 'No data';
  const big = done ? money(r.saved) : '–';
  const sub = done ? `of ${money(r.goal)} goal` : r.status === 'current' ? `Scored on ${MONTHS[(r.m + 1) % 12]} 1` : r.status === 'future' ? 'Not here yet' : 'No paystubs this month';
  const vs = done && r.delta != null ? `${signed(r.delta)} vs ${r.prev.label}` : '';
  return `<div class="prog-main dial" id="dial">
    <div class="ring"><div class="center" id="ringCenter" role="button" tabindex="0" aria-label="${esc(`${ctitle} ${big} ${sub}. What the dial shows`)}">
      <span class="ctitle">${ctitle}</span><b class="${big.length > 7 ? 'long' : ''}">${big}</b>
      <span class="flagkc">${esc(sub)}</span><span class="flagsur${done && r.delta >= 0 ? ' on' : ''}">${esc(vs)}</span>
    </div></div>
    <svg class="dialarcs" viewBox="0 0 320 330" role="group" aria-label="Saved against your goal, this month's scores and the share of your goal">
      <defs>
        <linearGradient id="zoneGrad" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="300" y2="0"><stop offset="0" stop-color="${done ? verdict(Math.min(1, f) * 0.55) : '#9a9aa6'}"/><stop offset="1" stop-color="${zoneCol}"/></linearGradient>
        <path id="ringMaintL" d="M22.80 114.07A146 146 0 0 1 297.20 114.07"/>
        <path id="tiredWheelHL" d="M33.76 177.85A127 127 0 0 0 92.87 271.80"/>
        <path id="bloatWheelHL" d="M104.50 278.23A127 127 0 0 0 215.50 278.23"/>
        <path id="adhWheelHL" d="M227.13 271.80A127 127 0 0 0 286.24 177.85"/>
        <path id="statusPillL" d="M20.57 244.50A161 161 0 0 0 299.43 244.50"/>
      </defs>
      <g class="darc dtop" id="calArcs" role="button" tabindex="0" aria-label="${esc(done ? `Goal ${pc(gFrac)}%${f > 1 ? `, ahead ${pc(aFrac)}%` : ''}` : 'Your monthly goal')}">
        <path class="dtrack dout" d="${TOP}"/>
        ${dash(gFrac, 'dout', 'ringMaint', TOP)}
        ${dash(aFrac, 'dout dover', 'ringSurp', TOP).replace('class="dfill', `style="stroke:${CLR.good}" class="dfill`)}
        <text class="dlbl" text-anchor="middle"><textPath href="#ringMaintL" startOffset="50%"><tspan class="dk">GOAL </tspan><tspan class="dv">${done ? pc(gFrac) + '%' : '–'}</tspan><tspan class="dk">  ·  AHEAD </tspan><tspan class="dv">${done ? (f > 1 ? pc(aFrac) + '%' : '0%') : '–'}</tspan></textPath></text>
        <path class="dhit dhit-top" d="${TOP}"/>
      </g>
      ${arc('tiredWheelH', 'M50.66 176.00A110 110 0 0 0 101.85 257.37', 'M46.68 176.44A114 114 0 0 0 99.74 260.77', 'tiredWheelHL', 'pay', S?.pay, `Pay score ${S ? S.pay : 'not scored'}`)}
      ${arc('bloatWheelH', 'M111.93 262.94A110 110 0 0 0 208.07 262.94', 'M110.18 266.54A114 114 0 0 0 209.82 266.54', 'bloatWheelHL', 'spend', S?.spend, `Spending score ${S ? S.spend : 'not scored'}`)}
      ${arc('adhWheelH', 'M218.15 257.37A110 110 0 0 0 269.34 176.00', 'M220.26 260.77A114 114 0 0 0 273.32 176.44', 'adhWheelHL', 'kept', S?.kept, `Kept score ${S ? S.kept : 'not scored'}`)}
      <g class="darc dzone" id="statusPill" role="button" tabindex="0" aria-label="${esc(done ? `${r.score}% of goal, ${scoreWord(r.score)}` : 'Not scored yet')}">
        <path class="dtrack dzout" d="M21.81 179.00A139 139 0 0 0 298.19 179.00"/>
        ${dash(done ? Math.min(1, f) : 0, 'dzout', 'spFill', 'M21.81 179.00A139 139 0 0 0 298.19 179.00').replace('pathLength', 'stroke="url(#zoneGrad)" pathLength')}
        <text class="dlbl" text-anchor="middle"><textPath href="#statusPillL" startOffset="50%">${done
          ? `<tspan class="dv">${r.score}%</tspan><tspan class="dk"> OF GOAL · </tspan><tspan class="dk dz">${esc(scoreWord(r.score).toUpperCase())}</tspan>`
          : `<tspan class="dk dz">${r.status === 'current' ? 'SCORED WHEN THE MONTH ENDS' : r.status === 'future' ? 'NOT HERE YET' : 'NO DATA FOR THIS MONTH'}</tspan>`}</textPath></text>
        <path class="dhit" d="M12.86 179.97A148 148 0 0 0 307.14 179.97"/>
      </g>
    </svg>
  </div>`;
}

/* ---------------- Gain or lose, Money flow: two drop-down tiles under the dial ---------------- */
function gainParts(R, r) {
  const X = insights(R, r);
  if (!X) return { head: 'Gain or lose', amt: '', dir: '', state: '', body: uiCap(r.status === 'current' ? `${r.name} is still running. It's scored on ${MONTHS[(r.m + 1) % 12]} 1, once it's over.` : 'Nothing to compare for this month.') };
  const head = X.delta == null ? 'Saved' : `vs ${r.prev.label}`;
  const amt = X.delta == null ? money(r.saved) : signed(X.delta);
  const A = R.avg;
  const body = uiCap(X.delta == null ? `What you saved in ${r.name} against your ${money(r.goal)} goal. Next month is compared with this one.` : `What you saved in ${r.name} against ${r.prev.name}, what changed, and what to work on next.`)
    + uiSqs([
      uiSq(r.label, money(r.saved), clamp01(r.pct) * 100, `${r.score}% of your ${money(r.goal)} goal`),
      r.prev ? uiSq(r.prev.label, money(r.prev.saved), clamp01(r.prev.pct) * 100, `${r.prev.score}% of goal`) : null,
      A ? uiSq('Average month', money(A.saved), null, X.vsAvg != null ? `${r.label} was ${signed(X.vsAvg)} against it` : '', { tone: '' }) : null,
    ])
    + (X.why.length ? uiSub('What changed') + uiFacts(X.why.map(w => ({ t: w.t, s: w.s }))) : '')
    + uiSub('What to improve') + uiFacts(X.fix.map(w => ({ t: w.t, s: w.s })), 'woahead');
  return { head, amt, dir: X.delta == null ? '' : X.gained ? 'gain' : 'lose', state: X.delta == null ? `${money(r.saved)} saved` : `${signed(X.delta)} against ${r.prev.name}`, body };
}
function flowParts(R, r) {
  if (r.status !== 'done') return { amt: '', state: '', body: uiCap(`${r.name} isn't finished yet. Money flow shows once it's over.`) };
  const tot = r.income || 1, seg = (v, c, l) => `<i style="flex:${Math.max(0, v) / tot};background:${c}" title="${esc(l)}"></i>`;
  const kept = r.income > 0 ? r.saved / r.income : 0;
  const body = uiCap(`Where ${r.name}'s take-home went.`)
    + `<div class="flow-bar" aria-hidden="true">${seg(r.bills, 'var(--c-bills)', 'Bills')}${seg(r.spend, 'var(--c-spend)', 'Card spending')}${seg(Math.max(0, r.saved), 'var(--c-save)', 'Saved')}</div>`
    + `<div class="flow-key"><span><i style="background:var(--c-bills)"></i>Bills ${pct(r.bills / tot)}</span><span><i style="background:var(--c-spend)"></i>Spending ${pct(r.spend / tot)}</span><span><i style="background:var(--c-save)"></i>Saved ${pct(Math.max(0, r.saved) / tot)}</span></div>`
    + `<div class="sp-math">
      <div><span>Take-home${r.tips ? ` (incl. ${money(r.tips)} tips)` : ''}</span><b>${money(r.income)}</b></div>
      <div><span>Bills</span><b>−${money(r.bills)}</b></div>
      <div><span>Card spending beyond bills${r.spendEstimated ? ' (estimated)' : ''}</span><b>−${money(r.spend)}</b></div>
      ${r.source === 'accounts' ? `<div><span>Cash, transfers and the rest</span><b>${signed(r.saved - (r.income - r.out))}</b></div>` : ''}
      <div class="sp-eq"><span>Saved${r.source === 'accounts' ? ' (your accounts)' : ''}</span><b>${signed(r.saved)}</b></div>
    </div>`;
  return { amt: `kept ${pct(Math.max(0, kept))}`, state: `${money(Math.max(0, r.saved))} of ${money(r.income)} kept`, body };
}

/* ---------------- the dashboards: the Diary's log sections, each folded around a graph ---------------- */
export function bars(list, { sel, line, color, fmt = short, lineLabel = '' }) {
  const W = 320, H = 132, top = 20, base = 106, bw = 16, gap = (W - 12 * bw) / 12;
  const vals = list.map(x => x.v).filter(v => v != null);
  const hi = Math.max(1, ...vals.map(Math.abs), line || 0);
  const y = v => base - ((base - top) * Math.max(0, v)) / hi;
  let h = `<svg class="mini" viewBox="0 0 ${W} ${H}" style="--hc:${color}" aria-hidden="true">`;
  list.forEach((x, i) => {
    const xx = r1(gap / 2 + i * (bw + gap));
    if (x.v == null) h += `<rect x="${xx}" y="${base - 3}" width="${bw}" height="3" rx="1.5" class="mb-none"/>`;
    else {
      const hh = Math.max(3, base - y(x.v));
      h += `<rect x="${xx}" y="${r1(base - hh)}" width="${bw}" height="${r1(hh)}" rx="4" class="mb${i === sel ? ' sel' : ''}${x.v < 0 ? ' below' : ''}"/>`;
      if (i === sel) h += `<text x="${r1(xx + bw / 2)}" y="${r1(base - hh - 6)}" class="mb-v" text-anchor="${i > 9 ? 'end' : i < 2 ? 'start' : 'middle'}">${esc(fmt(x.v))}</text>`;
    }
    h += `<text x="${r1(xx + bw / 2)}" y="${H - 6}" class="mb-l${i === sel ? ' sel' : ''}" text-anchor="middle">${MONTHS[i][0]}</text>`;
  });
  if (line) h += `<line x1="0" x2="${W}" y1="${r1(y(line))}" y2="${r1(y(line))}" class="mb-line"/><text x="2" y="${r1(y(line)) - 5}" class="mb-ll">${esc(lineLabel)}</text>`;
  return h + '</svg>';
}
export function lineChart(points, { color, sel }) {
  const W = 320, H = 120, top = 18, base = 96;
  const vs = points.filter(p => p.v != null).map(p => p.v);
  if (!vs.length) return '';
  const lo = Math.min(...vs) - 8, hi = Math.max(...vs) + 4, step = W / 12;
  const xy = (p, i) => [r1(step / 2 + i * step), r1(base - ((base - top) * (p.v - lo)) / (hi - lo || 1))];
  const pts = points.map((p, i) => (p.v == null ? null : xy(p, i))).filter(Boolean);
  let h = `<svg class="mini" viewBox="0 0 ${W} ${H}" style="--hc:${color}" aria-hidden="true"><polyline points="${pts.map(p => p.join(',')).join(' ')}" class="ml"/>`;
  points.forEach((p, i) => {
    const x = r1(step / 2 + i * step);
    if (p.v != null) { const [, y] = xy(p, i); h += `<circle cx="${x}" cy="${y}" r="${i === sel ? 4.5 : 3}" class="md${i === sel ? ' sel' : ''}"/>${i === sel ? `<text x="${x}" y="${y - 9}" class="mb-v" text-anchor="middle">${p.v}</text>` : ''}`; }
    h += `<text x="${x}" y="${H - 5}" class="mb-l${i === sel ? ' sel' : ''}" text-anchor="middle">${MONTHS[i][0]}</text>`;
  });
  return h + '</svg>';
}

const SECS = [
  { k: 'save', name: 'Savings', icon: 'save', tint: 'rgba(34,181,115,.2)', open: 'flow' },
  { k: 'income', name: 'Income', icon: 'pay', tint: 'rgba(47,127,246,.18)', open: 'pay' },
  { k: 'tips', name: 'Tips', icon: 'tips', tint: 'rgba(18,184,207,.2)', open: 'pay' },
  { k: 'spend', name: 'Spending', icon: 'spend', tint: 'rgba(224,69,123,.17)', open: 'bills' },
  { k: 'bills', name: 'Bills', icon: 'bills', tint: 'rgba(232,145,42,.2)', open: 'bills' },
  { k: 'credit', name: 'Credit', icon: 'credit', tint: 'rgba(139,108,246,.18)', open: 'credit' },
  { k: 'year', name: '', icon: 'year', tint: 'rgba(120,120,128,.16)', open: '' },
];
function secHTML(s, val, body, folded) {
  return `<div class="msec canfold${folded ? ' folded' : ''}" data-sec="${s.k}"><div class="mrow noborder">`
    + `<span class="mico" style="background:${s.tint}">${IC[s.icon].replace('stroke="currentColor"', 'stroke="#111114"')}</span>`
    + `<span class="mname mname-${s.k}" role="button" tabindex="0" aria-expanded="${!folded}"><span class="mlbl">${esc(s.name)}</span><svg class="mfold" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
    + `<span class="mkcal">${esc(val)}</span>`
    + (s.open ? `<button class="madd" type="button" data-open="${s.open}" aria-label="Open the ${esc(s.name)} planner">›</button>` : '')
    + `</div><div class="mbody"><div class="dbb">${body}</div></div></div>`;
}
function dashboards(M, R, r, sel, folds) {
  const done = r.status === 'done', A = R.avg, S = M.save;
  const series = f => R.list.map(x => ({ v: x.status === 'done' ? f(x) : null }));
  const foot = (...a) => `<div class="dbb-foot">${a.filter(Boolean).map(([l, v]) => `<span>${l} <b>${v}</b></span>`).join('')}</div>`;
  const F = k => folds[k] !== 0;   // folded unless you opened it
  const groups = M.bills.groups.filter(g => !g.future).sort((a, b) => b.total - a.total);
  const fico = M.fico.list.length;

  const card1 = secHTML(SECS[0], done ? money(r.saved) : '–',
      bars(series(x => x.saved), { sel, line: R.goal, color: 'var(--c-save)', lineLabel: `goal ${money(R.goal)}` })
      + foot(['Saved this year', money(R.ytdSaved)], ['Average score', R.avgScore ?? '–']), F('save'))
    + secHTML(SECS[1], done ? money(r.income) : '–',
      bars(series(x => x.income), { sel, line: A?.income, color: 'var(--c-pay)', lineLabel: 'average' })
      + foot(['Take-home this year', money(M.ytd.takeHome)], ['Gross', money(M.ytd.gross)]), F('income'))
    + secHTML(SECS[2], done ? money(r.tips) : '–',
      bars(series(x => x.tips), { sel, line: A?.tips, color: 'var(--c-tips)', lineLabel: 'average' })
      + foot([`${r.label} tips`, done ? money(r.tips) : '–'], ['Average month', A ? money(A.tips) : '–']), F('tips'));
  const card2 = secHTML(SECS[3], done ? money(r.spend) : '–',
      bars(series(x => x.spend), { sel, line: S?.spend, color: 'var(--c-spend)', lineLabel: 'usual' })
      + foot(['On cards, beyond bills', done && r.spendEstimated ? 'estimated' : ''], ['Usual', S ? money(S.spend) : '–']), F('spend'))
    + secHTML(SECS[4], money(M.billsMonthly),
      `<div class="db-rows">${groups.map(g => `<div><span>${esc(g.name)}</span><b>${money(g.total)}</b></div>`).join('')}<div class="tot"><span>Every month</span><b>${money(M.billsMonthly)}</b></div></div>`, F('bills'));
  const card3 = (fico ? secHTML(SECS[5], M.fico.last ? String(M.fico.last.score) : '–',
      lineChart(MONTHS.map((_, i) => { const x = M.fico.actual.find(f => f.m === i && f.year === M.year); return { v: x ? x.score : null }; }), { color: 'var(--c-credit)', sel })
      + foot([M.fico.last ? esc(scoreBand(M.fico.last.score)) : '', ''], ['Cards used', M.util?.limit ? pct(M.util.value, 1) : '–']), F('credit')) : '')
    + secHTML({ ...SECS[6], name: `${M.year} in review` }, money(M.ytd.takeHome), '<div data-lazy="year"><p class="wocap">Loading…</p></div>', F('year'));
  return `<div class="mealcards" id="meals"><div class="card mealcard">${card1}</div><div class="card mealcard">${card2}</div><div class="card mealcard">${card3}</div></div>`;
}

/* ---------------- the whole page ---------------- */
export function homeHTML(M, R, o) {
  const { sel, page, name, banner, folds, panels, foot } = o;
  const r = R.list[sel], done = r.status === 'done', A = R.avg;
  const initial = (name || 'Y').trim().charAt(0).toUpperCase() || '•';
  const G = gainParts(R, r), FL = flowParts(R, r);
  const tile = (label, v, ref, p, color) => `<div class="mcard"><div class="mlabel">${esc(label)}</div><div class="mval"><i>${v}</i>${ref ? `<small>${ref}</small>` : ''}</div><div class="mbar"><i style="width:${(clamp01(p) * 100).toFixed(1)}%;background:${color}"></i></div></div>`;

  return `<button class="dsum nosign" id="dSum" type="button" aria-hidden="true" tabindex="-1">
      <span class="ds-day">${esc(r.label)} ${r.year}</span>
      <span class="ds-k"><b>${done ? money(r.saved) : '–'}</b> saved</span>
      <span class="ds-k"><b>${done ? r.score : '–'}</b> score</span>
      <span class="ds-mac">${done ? MEDALS.map(m => `<span style="color:${r.medals[m.id] ? CLR.good : 'var(--muted)'}">${r.medals[m.id] ? '●' : '○'}</span>`).join('') : ''}</span>
    </button>
    <div class="topbar"></div>
    <div class="card progcard">
      <div class="pstrip">
        <button class="pavatar" type="button" data-go="profile" aria-label="Profile"><span>${esc(initial)}</span></button>
        <div class="pmeta"><div class="pname">${esc(name || 'You')}</div><div class="psub">${esc(r.label)} medals · ${done ? r.medalCount : 0} of 3</div></div>
        <div class="medals" id="pMedals">${medalsHTML(M, r)}</div>
      </div>
      <div class="prog-top"><span class="prog-head"><span class="prog-label">Monthly Savings</span><span class="prog-date">${esc(r.name)} ${r.year}</span></span>
        <button type="button" class="dprog" data-go="progress" aria-label="Open Progress"><svg class="dprog-spark" viewBox="0 0 40 18" aria-hidden="true">${sparkHTML(R)}</svg><span class="dprog-l">Progress</span><span class="dprog-chev" aria-hidden="true">›</span></button></div>
      <div class="wknavrow pweek">
        <button class="wknav" type="button" data-page="${page - 1}" ${page === 0 ? 'disabled' : ''} aria-label="January to June">‹</button>
        <div class="weekstrip" id="weekStrip">${stripHTML(R, sel, page)}</div>
        <button class="wknav" type="button" data-page="${page + 1}" ${page === 1 ? 'disabled' : ''} aria-label="July to December">›</button>
      </div>
      ${dialHTML(M, R, r)}
    </div>
    <div class="dpair" id="diaryPair">
      <div class="card dcard wout nosign${panels.gain ? ' open' : ''}" id="wOutlook"${G.dir ? ` data-dir="${G.dir === 'gain' ? 'gain' : 'lose'}"` : ''}>
        <div class="whead dhead" data-d="gain" role="button" tabindex="0" aria-expanded="${!!panels.gain}" aria-label="${esc(`${G.head} ${G.amt}`)}, details"><span class="dh-l" style="display:flex;align-items:center;gap:8px"><span class="sicon sm">${IC.scale}</span><b>${esc(G.head)}</b><small class="wo-amt" aria-hidden="true">${esc(G.amt)}</small></span><span class="dh-r" style="display:flex;align-items:center;gap:8px"><span class="chev2 dchev">›</span></span></div>
        <div class="ddetail"><div class="pad wo-state">${esc(G.state)}</div><div class="pad">${G.body}</div></div>
      </div>
      <div class="card dcard${panels.flow ? ' open' : ''}" id="energyCard">
        <div class="whead dhead" data-d="flow" role="button" tabindex="0" aria-expanded="${!!panels.flow}" aria-label="${esc(`Money flow, ${FL.amt}`)}, details"><span class="dh-l" style="display:flex;align-items:center;gap:8px"><span class="sicon sm">${IC.bolt}</span><b>Money flow</b></span><span class="dh-r" style="display:flex;align-items:center;gap:8px"><span class="chev2 dchev">›</span></span></div>
        <div class="ddetail"><div class="pad wo-state">${esc(FL.state)}</div><div class="pad">${FL.body}</div></div>
      </div>
    </div>
    ${banner}
    <div class="macro3 macro4">
      ${tile('Income', done ? short(r.income) : '–', A ? `avg ${short(A.income)}` : '', done && A ? r.income / A.income : 0, 'var(--c-pay)')}
      ${tile('Bills', done ? short(r.bills) : '–', done ? `of ${short(r.income)} pay` : '', done && r.income ? r.bills / r.income : 0, 'var(--c-bills)')}
      ${tile('Spending', done ? short(r.spend) : '–', M.save ? `usual ${short(M.save.spend)}` : '', done && M.save?.spend ? r.spend / M.save.spend : 0, 'var(--c-spend)')}
      ${tile('Tips', done ? short(r.tips) : '–', A ? `avg ${short(A.tips)}` : '', done && A?.tips ? r.tips / A.tips : 0, 'var(--c-tips)')}
    </div>
    ${dashboards(M, R, r, sel, folds)}
    <div class="ver">${foot}</div>`;
}

/* ---------------- the sheets the dial and medals open ---------------- */
export function medalSheet(M, R, sel) {
  const r = R.list[sel];
  if (r.status !== 'done') return uiCap(`${r.name}'s medals are handed out once the month is over.`);
  const P = medalProgress(M, r), usual = M.save?.spend;
  const line = {
    goal: `Saved ${money(r.saved)} of your ${money(r.goal)} goal`,
    covered: `${money(r.income)} came in, ${money(r.out)} went to bills and card spending`,
    lean: usual != null ? `${money(r.spend)} on cards beyond bills, usual ${money(usual)}` : `${money(r.spend)} on cards, under 30% of pay counts`,
  };
  return uiCap(`Three medals a month, handed out once it's over. ${r.name}: ${r.medalCount} of 3.`)
    + `<div class="mdl-row">${MEDALS.map(m => `<div class="mdl"><span class="mt-art">${medalArt(m.icon, RAR[m.id], r.medals[m.id], P[m.id])}</span><b>${esc(m.name)}</b><small>${r.medals[m.id] ? 'Earned ✓' : `${pc(clamp01(P[m.id]))}% of the way`}</small></div>`).join('')}</div>`
    + uiFacts(MEDALS.map(m => ({ t: `${m.name}: ${m.what}`, s: line[m.id] })));
}
export function scoresSheet(M, R, sel, cur = 'pay') {
  const r = R.list[sel], S = monthScores(M, R, r), A = R.avg;
  if (!S) return uiCap(`${r.name} is scored once it's over.`);
  const tabs = [
    { k: 'pay', label: 'Pay', val: S.pay, tone: S.pay >= 75 ? 'hi' : S.pay >= 50 ? 'mid' : 'lo', sub: 'vs average',
      body: uiCap(`Take-home against your average month. 100 means an average month or better.`)
        + uiSqs([uiSq(r.label, money(r.income), S.pay, r.tips ? `incl. ${money(r.tips)} tips` : ''), uiSq('Average month', money(A.income), null, `${R.done.length} finished months`, { tone: '' })]) },
    { k: 'spend', label: 'Spending', val: S.spend, tone: S.spend >= 75 ? 'hi' : S.spend >= 50 ? 'mid' : 'lo', sub: 'vs usual',
      body: uiCap(`Card spending beyond bills against your usual. At or under it scores 100; it drops as you go over.`)
        + uiSqs([uiSq(r.label, money(r.spend), S.spend, r.spendEstimated ? 'estimated, no statement' : 'on your cards'), uiSq('Usual', money(S.usual), null, 'your recent months', { tone: '' })]) },
    { k: 'kept', label: 'Kept', val: S.kept, tone: S.kept >= 75 ? 'hi' : S.kept >= 50 ? 'mid' : 'lo', sub: 'of pay',
      body: uiCap(`The share of take-home you kept, against the share your goal needs. 100 means you kept enough of every dollar to reach the goal.`)
        + uiSqs([uiSq('Kept', pct(Math.max(0, S.rate)), S.kept, `${money(r.saved)} of ${money(r.income)}`), uiSq('Goal needs', pct(S.need), null, `${money(r.goal)} of an average month`, { tone: '' })]) },
  ];
  return uiTabs(tabs, cur);
}
export function dialSheet(M, R, sel) {
  const r = R.list[sel];
  return uiCap('The dial reads one finished month. Live balances are spread over too many accounts to trust mid-month, so a month counts once it ends.')
    + uiFacts([
      { t: 'Over the top: your goal', s: `The arc fills as you save toward your ${money(R.goal)} monthly goal. Past it, green "ahead" fills over it, full at 150%.` },
      { t: 'Under the bottom, inside: three scores', s: 'Pay (take-home vs your average), Spending (card spending vs usual) and Kept (the share of pay you kept vs what the goal needs). Tap one for the numbers.' },
      { t: 'Under the bottom, outside: the score', s: 'Saved ÷ goal, up to 100, coloured red to green: Missed, Behind, Partway, Close, Goal hit.' },
      { t: 'Saved', s: r.status === 'done' && r.source === 'accounts' ? 'The change in your accounts, from your bank statements.' : 'Take-home minus bills minus card spending beyond bills. Link the history sheet in Profile for what your accounts really kept.' },
    ]);
}
