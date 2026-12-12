/* The HUD: the savings home (rings and panels, the way a calorie tracker shows a day), the profile,
   and the + button's log of what you saved, earned in tips and spent. The log lives only on this
   phone (localStorage), next to the sheet's cached copy. */
import { money, signed, pct, esc, dateShort, weekday, monthYear, MONTHS, int } from './format.js?v=2.1.0';
import { CAT, scoreBand } from './model.js?v=2.1.0';
import { I } from './icons.js?v=2.1.0';
import { tipsYtd } from './cards.js?v=2.1.0';

const K_LOG = 'stack.log';
const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const clamp01 = v => Math.max(0, Math.min(1, v || 0));
export const KINDS = {
  save: { label: 'Saved', verb: 'Moved to savings', color: CAT.flow, icon: 'save' },
  tip: { label: 'Tips', verb: 'Tips', color: CAT.income, icon: 'bill' },
  spend: { label: 'Spent', verb: 'Spent', color: CAT.bills, icon: 'card' },
};

/* ---------------- the log ---------------- */
export function getLog() {
  try { const a = JSON.parse(localStorage.getItem(K_LOG) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function setLog(a) { localStorage.setItem(K_LOG, JSON.stringify(a)); }
export function addEntry({ kind, amount, note = '', date }) {
  const a = getLog();
  a.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, amount: Math.round(amount * 100) / 100, note: String(note).slice(0, 80), date });
  setLog(a);
}
export function removeEntry(id) { setLog(getLog().filter(e => e.id !== id)); }
export function clearLog() { localStorage.removeItem(K_LOG); }
export function logCsv(list) {
  const q = v => `"${String(v).replace(/"/g, '""')}"`;
  return ['date,type,amount,note', ...list.map(e => [e.date, KINDS[e.kind]?.label || e.kind, e.amount.toFixed(2), q(e.note || '')].join(','))].join('\n');
}
const dayOf = e => new Date(e.date + 'T12:00:00');
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* made-up entries so the demo's rings aren't empty: a save on each payday-ish date, a few cash tips
   and some spending. Never written to storage. */
export function demoLog(M, today = new Date()) {
  const out = [], target = saveTarget(M);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let m = 0; m <= today.getMonth(); m++) {
    const days = m === today.getMonth() ? today.getDate() : new Date(today.getFullYear(), m + 1, 0).getDate();
    const share = m === today.getMonth() ? 0.55 : 0.75 + rnd() * 0.5;
    [5, 19].filter(d => d <= days).forEach(d => out.push({ id: `d${m}-${d}`, kind: 'save', amount: Math.round(target * share / 2), note: 'Payday move', date: isoDay(new Date(today.getFullYear(), m, d)) }));
    if (m === today.getMonth()) {
      for (let d = 1; d <= days; d += 3) out.push({ id: `t${d}`, kind: 'tip', amount: Math.round(40 + rnd() * 60), note: 'Cash tips', date: isoDay(new Date(today.getFullYear(), m, d)) });
      for (let d = 2; d <= days; d += 2) out.push({ id: `s${d}`, kind: 'spend', amount: Math.round(15 + rnd() * 70), note: ['Groceries', 'Gas', 'Coffee', 'Dinner'][d % 4], date: isoDay(new Date(today.getFullYear(), m, d)) });
    }
  }
  return out;
}

/* ---------------- numbers behind the HUD ---------------- */
export function saveTarget(M) { return M.save && M.save.safe > 0 ? M.save.safe : Math.max(0, M.saveMonthly || 0); }

export function hudNumbers(M, log, today = new Date()) {
  const y = today.getFullYear(), mo = today.getMonth();
  const inMonth = e => { const d = dayOf(e); return d.getFullYear() === y && d.getMonth() === mo; };
  const inYear = e => dayOf(e).getFullYear() === y;
  const tot = (kind, f) => sum(log.filter(e => e.kind === kind && f(e)).map(e => e.amount));
  const target = saveTarget(M), S = M.save, T = M.thisMonth;
  const saved = tot('save', inMonth), savedYear = M.kept ? M.kept.actual : tot('save', inYear);
  const spent = tot('spend', inMonth), budget = S ? S.spend : 0;
  // tips: what this month's paychecks paid out, plus cash tips you logged
  const stubTips = sum(M.jobs.flatMap(j => (j.actual || []).filter(s => s.date.getFullYear() === y && s.date.getMonth() === mo).map(s => s.tips)));
  const loggedTips = tot('tip', inMonth);
  const monthsIn = Math.max(1, M.months.filter(m => !m.future && m.total > 0).length);
  const tipsTypical = tipsYtd(M) / monthsIn;
  // streak: whole months in a row, ending last month, where logged saves reached the target
  let streak = 0;
  for (let k = 1; k <= 24 && target > 0; k++) {
    const d = new Date(y, mo - k, 1);
    const s = tot('save', e => { const x = dayOf(e); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth(); });
    if (s >= target * 0.98) streak++; else break;
  }
  const ef = S?.ef || null;
  return {
    target, saved, left: Math.max(0, target - saved), savedYear, yearTarget: target * 12,
    spent, budget, stubTips, loggedTips, tips: stubTips + loggedTips, tipsTypical,
    paid: T?.sofar || 0, expected: T?.income || 0, paydays: T?.paydays || 0,
    ef, streak, next: S?.moves?.[0] || null, rate: S?.rate || 0,
    daysLeft: new Date(y, mo + 1, 0).getDate() - today.getDate(),
  };
}

/* ---------------- rings ---------------- */
function rings(list, size = 212) {
  const sw = 15, gap = 4, c = size / 2;
  const circles = list.map((r, i) => {
    const rad = c - sw / 2 - i * (sw + gap), len = 2 * Math.PI * rad, p = clamp01(r.p);
    return `<circle cx="${c}" cy="${c}" r="${rad.toFixed(2)}" stroke="${r.color}" stroke-opacity=".18" stroke-width="${sw}" fill="none"/>
      <circle class="ring-arc" cx="${c}" cy="${c}" r="${rad.toFixed(2)}" stroke="${r.color}" stroke-width="${sw}" fill="none" stroke-linecap="round"
        stroke-dasharray="${len.toFixed(2)}" style="--len:${len.toFixed(2)};--off:${(len * (1 - p)).toFixed(2)};--d:${i * 90}ms" stroke-dashoffset="${(len * (1 - p)).toFixed(2)}"
        transform="rotate(-90 ${c} ${c})"/>`;
  }).join('');
  return `<svg class="rings" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">${circles}</svg>`;
}
const bar = (p, color) => `<div class="pn-bar" style="--hc:${color}"><i style="--p:${clamp01(p).toFixed(3)}"></i></div>`;
function panel({ color, icon, label, val, of, p, sub }) {
  return `<div class="pn" style="--hc:${color}">
    <span class="pn-l"><i>${I[icon] || ''}</i>${esc(label)}</span>
    <span class="pn-v"><b>${val}</b>${of ? `<span>${esc(of)}</span>` : ''}</span>
    ${p != null ? bar(p, color) : ''}
    ${sub ? `<span class="pn-s">${esc(sub)}</span>` : ''}
  </div>`;
}
function entryRow(e, del = false) {
  const k = KINDS[e.kind] || KINDS.save, d = dayOf(e);
  return `<div class="r">
    <span class="r-ic" style="--hc:${k.color}">${I[k.icon] || ''}</span>
    <span class="r-t"><b>${esc(e.note || k.verb)}</b><span>${esc(k.label)} · ${weekday(d)}, ${dateShort(d)}</span></span>
    <span class="r-v"><b>${e.kind === 'spend' ? '−' : '+'}${money(e.amount, true)}</b></span>
    ${del ? `<button class="r-del" type="button" data-del="${esc(e.id)}" aria-label="Delete">${I.close}</button>` : ''}
  </div>`;
}

/* ---------------- home: savings only ---------------- */
export function homeHTML(M, log, { demo = false, banner = '' } = {}) {
  const today = new Date(), H = hudNumbers(M, log, today);
  const third = H.ef
    ? { key: 'Emergency fund', color: CAT.income, p: H.ef.have / H.ef.target, val: money(H.ef.have), of: `of ${money(H.ef.target)}` }
    : { key: 'Spending', color: CAT.bills, p: H.budget ? H.spent / H.budget : 0, val: money(H.spent), of: H.budget ? `of ${money(H.budget)}` : 'this month' };
  const R = [
    { key: 'This month', color: CAT.flow, p: H.target ? H.saved / H.target : 0, val: money(H.saved), of: `of ${money(H.target)}` },
    { key: String(today.getFullYear()), color: CAT.cash, p: H.yearTarget ? H.savedYear / H.yearTarget : 0, val: money(H.savedYear), of: `of ${money(H.yearTarget)}` },
    third,
  ];
  let h = banner;
  h += `<section class="hud" aria-label="Savings this month">
    <div class="hud-top"><span class="hc-eyebrow"><i>${I.save}</i>Savings · ${MONTHS[today.getMonth()]}</span>
      ${H.streak ? `<span class="streak">${I.flag}${H.streak}-month streak</span>` : `<span class="hud-days">${H.daysLeft} days left</span>`}</div>
    <div class="hud-body">
      <div class="ring-box">${rings(R)}
        <div class="ring-c"><b>${money(H.left)}</b><span>${H.left > 0 ? 'left to save' : 'goal reached'}</span></div>
      </div>
      <div class="ring-key">${R.map(r => `<div class="rk" style="--hc:${r.color}"><i></i><span>${esc(r.key)}</span><b>${r.val}</b><small>${esc(r.of)}</small></div>`).join('')}</div>
    </div>
    <div class="hud-eq"><span><b>${money(H.target)}</b>Goal</span><i>−</i><span><b>${money(H.saved)}</b>Saved</span><i>=</i><span><b>${money(H.left)}</b>Left</span></div>
  </section>`;

  h += `<div class="pns">`
    + panel({ color: CAT.income, icon: 'pay', label: 'Paid this month', val: money(H.paid), of: H.expected ? `of ${money(H.expected)}` : '', p: H.expected ? H.paid / H.expected : null, sub: `${H.paydays} payday${H.paydays === 1 ? '' : 's'} this month` })
    + panel({ color: CAT.income, icon: 'bill', label: 'Tips this month', val: money(H.tips), of: H.tipsTypical ? `of ~${money(H.tipsTypical)}` : '', p: H.tipsTypical ? H.tips / H.tipsTypical : null, sub: H.loggedTips ? `${money(H.loggedTips)} cash you logged` : 'Log cash tips with +' })
    + panel({ color: CAT.bills, icon: 'card', label: 'Spending', val: money(H.spent), of: H.budget ? `of ${money(H.budget)}` : '', p: H.budget ? H.spent / H.budget : null, sub: H.budget ? (H.spent > H.budget ? `${money(H.spent - H.budget)} over` : `${money(H.budget - H.spent)} room left`) : 'Log purchases with +' })
    + (H.next
      ? panel({ color: CAT.flow, icon: 'flow', label: 'Next move', val: money(H.next.move), of: '', sub: `${weekday(H.next.date)}, ${dateShort(H.next.date)} · ${H.next.job}` })
      : panel({ color: CAT.flow, icon: 'flow', label: 'Save rate', val: H.rate ? Math.round(H.rate * 100) + '%' : '–', of: 'of each paycheck', sub: 'Move it the day pay lands' }))
    + `</div>`;

  const moves = H.rate > 0 ? M.save.moves.filter(p => p.date.getFullYear() === today.getFullYear() && p.date.getMonth() === today.getMonth()) : [];
  if (H.rate > 0) {
    const r = Math.round(H.rate * 100) + '%';
    h += `<div class="block"><h2>Moves this month</h2><div class="rows">${(moves.length ? moves : M.save.moves.slice(0, 1)).map(p => `<div class="r">
      <span class="r-ic" style="--hc:${CAT.flow}">${I.pay}</span>
      <span class="r-t"><b>${weekday(p.date)}, ${dateShort(p.date)}</b><span>${esc(p.job)} · ${money(p.takeHome)} in${p.listed ? '' : ' · estimated'}</span></span>
      <span class="r-v"><b>${money(p.move)}</b><small>${r}</small></span></div>`).join('')}
      <button class="r r-btn" type="button" data-tab="plan"><span class="r-ic" style="--hc:${CAT.flow}">${I.trend}</span>
        <span class="r-t"><b>See the full save plan</b><span>Safe to save, where it goes, the biggest lever</span></span><span class="r-v r-go">${I.chev}</span></button>
    </div></div>`;
  }

  const recent = [...log].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 4);
  h += `<div class="block"><h2>Recent</h2>${recent.length
    ? `<div class="rows">${recent.map(e => entryRow(e)).join('')}</div>${demo ? '<p class="p-note">Demo entries. Tap + to log your own.</p>' : ''}`
    : `<button class="empty" type="button" data-add><span>${I.plus}</span><b>Log what you save</b><small>Tap + after you move money, bring home cash tips or spend.</small></button>`}</div>`;
  return h;
}

/* ---------------- profile ---------------- */
export function profileHTML(M, log, { source, title, syncedAgo, version, demo = false }) {
  const f = M.fico.last, W = M.worth, A = M.accounts, SH = M.shifts, C = M.checks;
  const tips = tipsYtd(M), hrs = M.ytd.hours, perHour = hrs ? M.ytd.takeHome / hrs : null;
  const name = source === 'sheet' ? title : 'Demo profile';
  const initials = String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'S';
  const stat = (l, v, s, color) => `<div class="ps" style="--hc:${color}"><span>${esc(l)}</span><b>${v}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`;
  let h = `<div class="prof-head"><div class="avatar">${esc(initials)}</div>
    <div><h2>${esc(name)}</h2><span>${source === 'sheet' ? `Synced ${esc(syncedAgo)}` : 'Every name and number is made up'}</span></div></div>`;
  h += `<div class="pstats">`
    + (f ? stat('Credit score', String(f.score), scoreBand(f.score), CAT.score) : '')
    + (W ? stat('Net worth', signed(W.net), 'cash − what you owe', CAT.cash) : A ? stat('Cash', money(A.cash), A.months != null ? `${A.months.toFixed(1)} months of bills` : '', CAT.cash) : stat('Save a month', money(saveTarget(M)), 'safe to save', CAT.flow))
    + stat(`Take-home ${M.year}`, money(M.ytd.takeHome), `${money(M.ytd.gross)} gross`, CAT.income)
    + stat('Per hour', perHour ? money(perHour, true) : '–', `${int(hrs)} hours worked`, CAT.income)
    + stat('Tips', money(tips), M.ytd.takeHome ? `${pct(tips / M.ytd.takeHome)} of take-home` : '', CAT.income)
    + stat('Taxes withheld', money(M.ytd.tax), M.ytd.gross ? `${pct(M.ytd.tax / M.ytd.gross, 1)} of gross` : '', CAT.bills)
    + `</div>`;

  if (M.jobs.length) h += `<div class="block"><h2>Jobs</h2><div class="rows">${M.jobs.map(j => {
    const a = (j.actual || []).filter(s => s.date.getFullYear() === M.year), th = sum(a.map(s => s.takeHome)), jt = sum(a.map(s => s.tips));
    return `<div class="r"><span class="r-ic" style="--hc:${CAT.income}">${I.income}</span>
      <span class="r-t"><b>${esc(j.name)}</b><span>${esc(j.role || '')}${j.rate ? ` · ${money(j.rate, true)}/hr` : ''}${jt ? ` · ${money(jt)} tips` : ''}</span></span>
      <span class="r-v"><b>${money(th)}</b><small>${a.length} checks</small></span></div>`;
  }).join('')}</div></div>`;

  if (SH?.totals?.n) {
    const T = SH.totals, top = [...(SH.byDay || [])].sort((a, b) => b.tips - a.tips)[0];
    h += `<div class="block"><h2>Shifts</h2><div class="rows">
      <div class="r"><span class="r-ic" style="--hc:${CAT.flow}">${I.trend}</span><span class="r-t"><b>Tips per shift</b><span>${T.n} shifts at ${esc(SH.job)} · ${pct(T.tipPct, 1)} of sales</span></span><span class="r-v"><b>${money(T.tips / T.n)}</b></span></div>
      ${top ? `<div class="r"><span class="r-ic" style="--hc:${CAT.flow}">${I.pay}</span><span class="r-t"><b>Best night: ${esc(top.day)}</b><span>${top.n} shifts on record</span></span><span class="r-v"><b>${money(top.tips)}</b><small>a shift</small></span></div>` : ''}
      ${SH.best ? `<div class="r"><span class="r-ic" style="--hc:${CAT.flow}">${I.flag}</span><span class="r-t"><b>Best shift</b><span>${dateShort(SH.best.date)}</span></span><span class="r-v"><b>${money(SH.best.tips)}</b></span></div>` : ''}
    </div></div>`;
  }

  const mine = [...log].sort((a, b) => (a.date < b.date ? 1 : -1));
  h += `<div class="block"><h2>Your log</h2>${mine.length
    ? `<div class="rows">${mine.slice(0, 8).map(e => entryRow(e, !demo)).join('')}</div>
      ${demo ? '<p class="p-note">Demo entries. Your own replace them once you add one.</p>' : `<div class="prof-btns"><button class="btn ghost" type="button" data-export>${I.copy}Export CSV</button>
      <button class="btn ghost danger" type="button" data-clear>Clear log</button></div>`}`
    : `<p class="p-note">Nothing logged yet. Tap + to log a save, cash tips or spending.</p>`}</div>`;

  h += `<div class="block"><h2>Settings</h2><div class="rows">
    <button class="r r-btn" type="button" data-settings><span class="r-ic" style="--hc:${CAT.cash}">${I.sheet}</span>
      <span class="r-t"><b>Google Sheet</b><span>${source === 'sheet' ? `Connected to ${esc(title)}` : 'Not connected · showing demo data'}</span></span><span class="r-v r-go">${I.chev}</span></button>
    <div class="r"><span class="r-ic" style="--hc:${C.ok === C.total ? CAT.flow : CAT.bills}">${C.ok === C.total ? I.good : I.mid}</span>
      <span class="r-t"><b>Sheet check</b><span>${C.ok} of ${C.total} of your sheet’s totals match</span></span></div>
    <div class="r"><span class="r-ic" style="--hc:var(--muted)">${I.shield}</span>
      <span class="r-t"><b>Privacy</b><span>Your link, key, numbers and log stay on this phone.</span></span></div>
  </div></div>`;
  h += `<p class="foot">Stack ${esc(version)}</p>`;
  return h;
}

/* ---------------- the + sheet ---------------- */
export function addSheetHTML(kind = 'save') {
  const ks = Object.entries(KINDS), i = ks.findIndex(([k]) => k === kind);
  return `<div class="sheet-scrim" data-dismiss></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Add">
      <div class="grab"></div>
      <div class="st-head"><h3>Add</h3><button class="p-btn" data-dismiss type="button" aria-label="Close">${I.close}</button></div>
      <div class="seg sc add-seg" role="tablist" style="--n:${ks.length}">${ks.map(([k, v]) => `<button type="button" role="tab" data-kind="${k}" class="${k === kind ? 'on' : ''}" aria-selected="${k === kind}">${esc(v.label)}</button>`).join('')}
        <i class="seg-ind" style="transform:translateX(${i * 100}%)"></i></div>
      <label class="field amt"><span>Amount</span><input id="aAmt" type="text" inputmode="decimal" autocomplete="off" placeholder="$0.00"></label>
      <label class="field"><span>Note</span><input id="aNote" type="text" maxlength="80" autocomplete="off" placeholder="${kind === 'save' ? 'Payday move' : kind === 'tip' ? 'Friday dinner shift' : 'Groceries'}"></label>
      <label class="field"><span>Date</span><input id="aDate" type="date" value="${isoDay()}" max="${isoDay()}"></label>
      <button class="btn" id="aGo" type="button">Add</button>
    </div>`;
}
