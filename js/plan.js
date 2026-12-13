/* The whole picture, on top of the built model:
   - the year's ledger: every dollar in and out of your accounts, month by month (bank statements)
   - the shift log: sales, tips and voids per shift for a tipped job
   - next year, month by month
   - what happens if a job goes away
   - checks: Wallet's numbers next to the totals your sheets print themselves
   Pure functions; no DOM. */
import { MONTHS, money, pct } from './format.js?v=4.0.1';
import { build, payPlan } from './model.js?v=4.0.1';

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const mean = a => (a.length ? sum(a) / a.length : 0);
const r2 = v => Math.round(v * 100) / 100;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const first = s => String(s || '').toLowerCase().split(/\s+/)[0];

/* Unemployment insurance, by the state on your paystubs' tax columns. Weekly benefit = your
   highest-paid quarter ÷ `div`, between `min` and `max`, for up to `weeks` weeks. If you still
   work, the first `free(wages)` of a week's wages isn't counted and the rest comes off the benefit. */
export const UI_RULES = {
  CA: { name: 'California', agency: 'EDD', min: 40, max: 450, div: 26, weeks: 26, free: w => Math.max(25, w * 0.25) },
};

export function buildAll(p, today = new Date()) {
  const M = build(p, today);
  M.shifts = buildShifts(M, p.shifts);
  M.ledger = buildLedger(M);
  M.worth = buildWorth(M);
  M.next = buildNextYear(M);
  M.whatif = buildWhatIf(M);
  M.checks = buildChecks(M, p);
  return M;
}

/* ---------- the shift log ---------- */
const SEASONS = ['VERY SLOW', 'SLOW', 'MODERATE', 'HEAVY', 'VERY HEAVY'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function buildShifts(M, sh) {
  if (!sh) return null;
  const w = sh.shifts.filter(s => s.worked);
  if (!w.length) return null;
  const leakOf = a => { const g = sum(a.map(s => s.gross)); return g ? sum(a.map(s => s.voids + s.removals)) / g : null; };
  const tipOf = a => { const n = sum(a.map(s => s.net)); return n ? sum(a.map(s => s.tips)) / n : null; };
  const byMonth = sh.months.map(mm => {
    const all = sh.shifts.filter(s => s.m === mm.m), a = all.filter(s => s.worked);
    return {
      ...mm, label: MONTHS[mm.m], scheduled: all.length, n: a.length, missed: all.filter(s => s.missed).length,
      net: r2(sum(a.map(s => s.net))), tips: r2(sum(a.map(s => s.tips))), perShift: a.length ? r2(mean(a.map(s => s.tips))) : null,
      tipPct: tipOf(a), calcLeak: leakOf(a),
    };
  });
  const byDay = DAYS.map((day, d) => { const a = w.filter(s => s.date.getDay() === d); return { day, n: a.length, tips: r2(mean(a.map(s => s.tips))), net: r2(mean(a.map(s => s.net))) }; }).filter(x => x.n);
  const alc = sh.cats.map((c, i) => (/beer|liquor|wine|spirit|alcohol|cocktail/i.test(c) && !/^n\/?a\b|non/i.test(c) ? i : -1)).filter(i => i >= 0);
  const cats = sh.cats.map((name, i) => ({ name, total: r2(sum(w.map(s => s.cats[i]))) })).filter(c => c.total > 0).sort((a, b) => b.total - a.total);
  const totals = {
    n: w.length, net: r2(sum(w.map(s => s.net))), gross: r2(sum(w.map(s => s.gross))), tips: r2(sum(w.map(s => s.tips))),
    leakAmt: r2(sum(w.map(s => s.voids + s.removals))), tipPct: tipOf(w), leak: leakOf(w),
    avgNet: r2(mean(w.map(s => s.net))), avgTips: r2(mean(w.map(s => s.tips))),
    alcohol: r2(sum(w.map(s => sum(alc.map(i => s.cats[i]))))), missed: sh.shifts.filter(s => s.missed).length,
  };
  // which job it belongs to, and how much of the tips on your sales reaches your paystub (after tip-out)
  const ji = M.jobs.findIndex(j => same(j.name, sh.job));
  let keptShare = null;
  if (ji >= 0) {
    const a = M.jobs[ji].actual.filter(s => s.grossTips != null);
    if (a.length) {
      const cut = new Date(+a[a.length - 1].date - 5 * 864e5), st = sum(w.filter(s => s.date <= cut).map(s => s.tips));
      const r = st ? sum(a.map(s => s.grossTips)) / st : null;
      if (r && r > 0.2 && r < 1.05) keptShare = r;
    }
  }
  // how busy each kind of month really ran: tips per shift, against your usual, once you were trained
  const valid = byMonth.filter(x => x.n > 0).slice(2).filter(x => x.n >= 8);
  const base = valid.length >= 3 ? mean(valid.map(x => x.perShift)) : null;
  const seen = {};
  if (base) for (const x of valid) if (x.season) (seen[x.season] ||= []).push(x.perShift / base);
  const fOf = s => {
    if (!base || !s) return 1;
    let k = s;
    if (!seen[k]) {
      const i = SEASONS.indexOf(s), known = SEASONS.map((n, j) => [j, n]).filter(([, n]) => seen[n]);
      if (i < 0 || !known.length) return 1;
      k = known.sort((a, b) => Math.abs(a[0] - i) - Math.abs(b[0] - i))[0][1];
    }
    return clamp(mean(seen[k]), 0.8, 1.15);
  };
  const seasonOf = m => byMonth.find(x => x.m === m)?.season || '';
  const cur = [...byMonth].reverse().find(x => x.n > 0) || null;
  const l10 = w.slice(-10), p10 = w.slice(-20, -10);
  return {
    job: sh.job, role: sh.role, year: sh.year, hold: sh.hold, ji, byMonth, byDay, cats, totals, sheetTotal: sh.sheetTotal, keptShare,
    best: w.reduce((a, s) => (s.tips > a.tips ? s : a)), last10: r2(mean(l10.map(s => s.tips))), prev10: p10.length >= 5 ? r2(mean(p10.map(s => s.tips))) : null,
    cur: cur ? { ...cur, leakNow: cur.calcLeak, over: sh.hold != null && cur.calcLeak != null && cur.calcLeak > sh.hold } : null,
    overMonths: sh.hold != null ? byMonth.filter(x => x.n > 0 && (x.leak ?? x.calcLeak) > sh.hold).length : 0, monthsWorked: byMonth.filter(x => x.n > 0).length,
    notes: byMonth.filter(x => x.note).map(x => ({ label: x.label, note: x.note })),
    seasonOf, factor: m => fOf(seasonOf(m)), measured: s => !!seen[s], base,
  };
}

/* ---------- the ledger: money in and out of your accounts, from the bank statements ----------
   in  = pay deposited + cash & checks + other deposits (transfers between your own accounts left out)
   out = withdrawals − transfers between your own accounts − money moved into a certificate
   and for every month:  cash before + in − out + certificate dividends = cash after */
function buildLedger(M) {
  const H = M.history, A = M.accounts, y = M.year;
  const dep = (H.deposits || []).filter(d => d.date.getFullYear() === y);
  if (!dep.length || !A) return null;
  const at = key => A.series.find(s => s.key === key);
  const months = [];
  for (let m = 0; m < 12; m++) {
    const rs = dep.filter(d => d.date.getMonth() === m);
    if (!rs.length) continue;
    const key = y * 12 + m, cur = at(key), prev = at(key - 1);
    const s = k => r2(sum(rs.map(d => d[k])));
    const payroll = s('payroll'), cash = s('cash'), other = r2(s('family') + s('other'));
    const certDiv = r2(sum(H.other.filter(r => r.kind === 'cert' && r.date.getFullYear() === y && r.date.getMonth() === m).map(r => r.dividends)));
    const toCert = r2((cur ? cur.cert : 0) - (prev ? prev.cert : 0) - certDiv);
    const out = r2(s('out') - s('own') - toCert);
    const change = cur && prev ? r2(cur.total - prev.total) : null;
    months.push({
      m, key, label: MONTHS[m], date: new Date(y, m + 1, 0), payroll, cash, work: r2(payroll + cash), other, in: r2(payroll + cash + other),
      out, toCert, certDiv, change, end: cur ? cur.total : null, earned: M.months[m]?.total || 0,
      ok: change != null ? Math.abs(payroll + cash + other - out + certDiv - change) < 1 : null,
    });
  }
  if (!months.length) return null;
  const t = k => r2(sum(months.map(x => x[k])));
  const firstM = months[0], lastM = months[months.length - 1], startRow = at(firstM.key - 1);
  // deposits worth a second look: large, and not pay, cash or a transfer between your own accounts
  const flags = [];
  for (const d of dep) {
    if (d.other < 1000) continue;
    const clause = d.notes.split(';').map(x => x.trim()).filter(x => /other_in/i.test(x)).join('; ').replace(/other_in\s*(=|is)\s*/gi, '').replace(/\s+/g, ' ');
    const un = [...d.notes.matchAll(/([\d,]+(?:\.\d+)?)\s+credit with no description/gi)].map(x => +x[1].replace(/,/g, ''));
    flags.push({ date: d.date, label: MONTHS[d.date.getMonth()], account: d.account, amount: d.other, note: clause, unexplained: r2(sum(un)) });
  }
  const yr = r => r.date.getFullYear() === y;
  const L = {
    year: y, months, from: firstM.date, to: lastM.date, start: startRow ? startRow.total : null, end: lastM.end,
    payroll: t('payroll'), cash: t('cash'), work: t('work'), other: t('other'), in: t('in'), out: t('out'), toCert: t('toCert'), certDiv: t('certDiv'),
    change: r2(sum(months.map(x => x.change || 0))), earned: t('earned'), flags, unexplained: r2(sum(flags.map(f => f.unexplained))),
    okMonths: months.filter(x => x.ok).length, checked: months.filter(x => x.ok != null).length,
    fees: r2(sum(H.bank.filter(yr).map(r => r.fees))), dividends: r2(sum(H.bank.filter(yr).map(r => r.dividends)) + sum(H.other.filter(r => r.kind === 'cert' && yr(r)).map(r => r.dividends))),
  };
  // two independent reads of a month's spending: what left the bank, and what you earned minus what you kept
  const r6 = months.slice(-6);
  L.outAvg6 = r2(mean(r6.map(x => x.out)));
  L.spentByIncome6 = r2(mean(r6.map(x => x.earned - (x.change || 0))));
  L.keptAvg6 = r2(mean(r6.map(x => x.change || 0)));
  L.bankVsEarned = r2(L.work - L.earned);
  return L;
}

/* ---------- what you own minus what you owe ---------- */
function buildWorth(M) {
  const A = M.accounts;
  if (!A) return null;
  const cards = M.cards.filter(c => !c.isNew && c.current).map(c => {
    const h = [...M.history.cards].reverse().find(x => first(x.card) === first(c.name));
    return { name: c.name, balance: c.current.balance || 0, limit: c.current.limit, date: c.current.date, apr: h?.apr ?? null, minDue: h?.minDue ?? null, due: h?.due ?? null, streak: c.streak, interest: c.interestPaid };
  });
  const owed = r2(sum(cards.map(c => c.balance))), loan = A.loan ? A.loan.balance : 0;
  return { cash: A.cash, checking: A.checking, savings: A.savings, cert: A.certBal, loan, cards, owed, net: r2(A.cash - loan - owed), asOf: A.asOf };
}

/* ---------- next year, month by month ----------
   Every payday that falls in each month × what a pay period brings home lately (a tipped job with
   a shift log is nudged by how busy that kind of month really ran), plus your usual cash deposits,
   minus bills and your usual spending. Cash starts from your last statement. */
function buildNextYear(M) {
  const O = M.outlook, S = M.save, A = M.accounts;
  if (!M.jobs.length || !O) return null;
  const R = O.rhythm, Y = M.today.getFullYear() > M.year ? M.today.getFullYear() : M.year + 1;
  const pays = payPlan(M.jobs, R, M.today, new Date(Y, 0, 1), new Date(Y + 1, 0, 1));
  if (!pays.length) return null;
  const bills = M.billsMonthly, spend = S?.spend || 0, SH = M.shifts;
  const tipShare = M.jobs.map(j => { const a = j.actual.slice(-6), th = sum(a.map(s => s.takeHome)); return th ? clamp(sum(a.map(s => s.grossTips ?? s.kept ?? 0)) / th, 0, 1) : 0; });
  const fac = (ji, m) => (SH && SH.ji === ji ? 1 + tipShare[ji] * (SH.factor(m) - 1) : 1);
  // cash on Jan 1: the last statement, then each month until then at income − bills − spending
  let cash = A ? A.cash : null;
  const incomeAt = key => {
    const o = O.months.find(x => x.year * 12 + x.m === key);
    if (o) return o.income;
    const yy = Math.floor(key / 12), mm = key % 12;
    return yy === M.year && M.months[mm]?.total > 0 ? M.months[mm].total : M.avgMonth;
  };
  if (A) for (let key = A.last.key + 1; key < Y * 12; key++) cash += incomeAt(key) - bills - spend;
  const startCash = cash != null ? r2(cash) : null;
  const pts = A?.loan?.payoff?.pts || [];
  const loanAt = (yy, mm) => { const p = pts.find(x => x.date.getFullYear() === yy && x.date.getMonth() === mm); return p ? p.balance : pts.length && new Date(yy, mm + 1, 0) > pts[pts.length - 1].date ? 0 : null; };
  const months = [];
  let varSum = 0;
  for (let m = 0; m < 12; m++) {
    const inM = pays.filter(p => p.date.getMonth() === m);
    const byJob = M.jobs.map((_, ji) => r2(sum(inM.filter(p => p.ji === ji).map(p => p.v * (p.listed ? 1 : fac(ji, m))))));
    const counts = M.jobs.map((_, ji) => inM.filter(p => p.ji === ji).length);
    const sd = Math.sqrt(sum(inM.map(p => p.sd ** 2)));
    const income = r2(sum(byJob) + M.cashAvg), save = r2(income - bills - spend);
    if (cash != null) cash += save;
    varSum += sd ** 2;
    months.push({
      m, label: MONTHS[m], date: new Date(Y, m + 1, 0), byJob, counts, cashIn: M.cashAvg, income, bills, spend, save,
      lo: r2(save - sd), hi: r2(save + sd), cash: cash != null ? r2(cash) : null, loan: loanAt(Y, m),
      extra: counts.map((c, ji) => !!R[ji] && c > R[ji].usual), season: SH ? SH.seasonOf(m) : '', factor: SH ? SH.factor(m) : 1,
    });
  }
  const t = k => r2(sum(months.map(x => x[k])));
  const N = {
    year: Y, months, income: t('income'), bills: r2(bills * 12), spend: r2(spend * 12), save: t('save'), sd: r2(Math.sqrt(varSum)),
    byJob: M.jobs.map((j, ji) => ({ name: j.name, total: r2(sum(months.map(x => x.byJob[ji]))), paydays: sum(months.map(x => x.counts[ji])) })),
    cashIn: r2(M.cashAvg * 12), startCash, endCash: months[11].cash, floor: S ? r2(S.safe * 12) : null, rate: S?.rate || 0,
    best: months.reduce((a, x) => (x.save > a.save ? x : a)), worst: months.reduce((a, x) => (x.save < a.save ? x : a)),
    extras: months.filter(x => x.extra.some(Boolean)).map(x => ({ label: x.label, jobs: M.jobs.filter((_, ji) => x.extra[ji]).map(j => j.name) })),
    events: [], seasonal: !!(SH && SH.base), seasonJob: SH && SH.ji >= 0 ? SH.job : null,
  };
  // this year, for scale: what's in so far plus what the rest of the year should bring
  const rest = O.months.filter(x => x.year === M.year);
  N.thisYear = M.today.getFullYear() === M.year ? r2(M.ytd.takeHome - (rest[0]?.sofar || 0) + sum(rest.map(x => x.income))) : M.ytd.takeHome;
  // the certificate unlocking
  const C = A?.cert;
  if (C?.matures && C.matures.getFullYear() === Y) {
    const days = Math.max(0, (C.matures - A.asOf) / 864e5), value = r2(C.balance * (1 + (C.rate || 0) * days / 365));
    N.events.push({ kind: 'cert', date: C.matures, m: C.matures.getMonth(), value, rate: C.rate, name: C.name });
  }
  // the emergency fund filling up, and the loan
  if (S?.ef && startCash != null) {
    const hit = startCash >= S.ef.target ? null : months.find(x => x.cash >= S.ef.target);
    N.ef = { target: S.ef.target, start: startCash, done: startCash >= S.ef.target, hit: hit ? hit.date : null, endShort: r2(Math.max(0, S.ef.target - months[11].cash)) };
  }
  if (A?.loan?.payoff) {
    const L = A.loan, b0 = loanAt(Y - 1, 11) ?? L.balance, b1 = months[11].loan;
    if (b1 != null) N.loan = { start: b0, end: b1, principal: r2(b0 - b1), interest: r2(Math.max(0, L.payment * 12 - (b0 - b1))), payment: L.payment, payoff: L.payoff.end, name: L.name };
  }
  if (M.worth && N.endCash != null) N.worthEnd = r2(N.endCash - (N.loan ? N.loan.end : M.worth.loan) - M.worth.owed);
  return N;
}

/* ---------- what if a job goes away ----------
   For each job (and all of them): what still comes in, what unemployment would likely add, how
   short a month runs at today's spending and at bills only, and how long your cash lasts. */
function buildWhatIf(M) {
  const O = M.outlook, S = M.save, A = M.accounts;
  if (!M.jobs.length || !O) return null;
  const R = O.rhythm, jobs = M.jobs.map((j, ji) => ({ j, ji, r: R[ji] })).filter(x => x.r);
  if (!jobs.length) return null;
  const per = ji => r2(R[ji].mean * 30.4375 / R[ji].every);                 // a typical month's take-home from that job
  const tips = ji => sum(M.jobs[ji].actual.filter(s => s.date.getFullYear() === M.year).map(s => s.grossTips ?? s.kept ?? 0));
  const grossWk = ji => { const a = M.jobs[ji].actual.slice(-6); return a.length ? mean(a.map(s => s.gross)) / (R[ji].every / 7) : 0; };
  const allTips = sum(jobs.map(x => tips(x.ji)));
  const bills = M.billsMonthly, spend = S?.spend || 0, need = r2(bills + spend);
  const baseIncome = r2(sum(jobs.map(x => per(x.ji))) + M.cashAvg);
  // unemployment: the highest-paid finished quarter, every job together
  const state = M.jobs.map(j => j.state).find(Boolean), rule = UI_RULES[state] || null;
  const qNow = M.today.getFullYear() * 4 + Math.floor(M.today.getMonth() / 3), q = new Map();
  M.jobs.forEach(j => j.actual.forEach(s => { const k = s.date.getFullYear() * 4 + Math.floor(s.date.getMonth() / 3); if (k < qNow) q.set(k, (q.get(k) || 0) + s.gross); }));
  const highQ = q.size ? Math.max(...q.values()) : 0;
  const wba = rule && highQ > 0 ? clamp(Math.round(highQ / rule.div), rule.min, rule.max) : null;
  const liquid = A ? r2(A.checking + A.savings) : null, locked = A ? A.certBal || 0 : 0, unlock = A?.cert?.matures || null;

  const make = (lost, title) => {
    const keep = jobs.filter(x => !lost.includes(x.ji));
    const lostTips = sum(lost.map(tips));
    const cashKeep = !keep.length ? 0 : r2(M.cashAvg * (allTips > 0 ? 1 - lostTips / allTips : 1));
    const pay = r2(sum(keep.map(x => per(x.ji)))), income = r2(pay + cashKeep);
    const wk = sum(keep.map(x => grossWk(x.ji)));
    let ui = null;
    if (wba != null) {
      const weekly = Math.max(0, Math.round(wk > 0 ? wba - Math.max(0, wk - rule.free(wk)) : wba));
      ui = { wba, weekly, monthly: r2(weekly * 52 / 12), weeks: rule.weeks, months: Math.round(rule.weeks / 4.345), state: rule.name, agency: rule.agency, keptWeekly: r2(wk), highQ: r2(highQ) };
    }
    const gap = r2(need - income), bare = r2(bills - income);
    // twelve months of cash: the gap comes out each month, unemployment helps while it lasts
    const path = [];
    let c = A ? A.cash : 0, out = null, outUI = null, cu = c;
    for (let k = 1; k <= 12; k++) {
      c -= gap; cu -= gap - (ui && k <= ui.months ? ui.monthly : 0);
      const d = new Date(M.today.getFullYear(), M.today.getMonth() + k + 1, 0);
      if (out == null && c < 0) out = k;
      if (outUI == null && cu < 0) outUI = k;
      path.push({ k, date: d, label: MONTHS[d.getMonth()], cash: r2(c), withUI: r2(cu) });
    }
    // can the cash you can reach today carry you until the certificate unlocks?
    let liquidOut = null;
    if (gap > 0 && liquid != null && locked > 0 && unlock) {
      const mo = liquid / Math.max(1, gap - (ui ? ui.monthly : 0)), until = (unlock - M.today) / 864e5 / 30.4375;
      if (gap - (ui ? ui.monthly : 0) > 0 && mo < until) liquidOut = { months: mo, until };
    }
    const bestKeep = keep.length ? keep.reduce((a, x) => ((x.r.perHour || 0) > (a.r.perHour || 0) ? x : a)) : null;
    const room = r2(income - bills);            // what's left for everything beyond bills
    return {
      id: lost.join('-'), title, lost: lost.map(ji => M.jobs[ji].name), keep: keep.map(x => M.jobs[x.ji].name),
      income, pay, cashKeep, lostIncome: r2(baseIncome - income), ui, gap, gapUI: ui ? r2(gap - ui.monthly) : gap, bare,
      runway: gap > 0 && A ? A.cash / gap : null, out, outUI, path, liquidOut,
      hours: gap > 0 && bestKeep?.r.perHour ? { job: M.jobs[bestKeep.ji].name, perHour: bestKeep.r.perHour, week: Math.ceil(gap / bestKeep.r.perHour / 4.345) } : null,
      room, cut: gap > 0 ? r2(Math.min(spend, gap)) : 0, covered: room >= 0, saveLeft: gap < 0 ? r2(-gap) : 0,
    };
  };
  const list = jobs.map(x => make([x.ji], `Lose ${x.j.name}`));
  if (jobs.length > 1) list.push(make(jobs.map(x => x.ji), jobs.length === 2 ? 'Lose both' : 'Lose every job'));
  return { list, base: { income: baseIncome, need, bills, spend, save: r2(baseIncome - need), perJob: jobs.map(x => ({ name: x.j.name, month: per(x.ji), perHour: x.r.perHour })), cash: M.cashAvg }, liquid, locked, unlock, cash: A ? A.cash : null, state, rule };
}

/* ---------- checks: the totals your sheets print, next to Wallet's own sums ---------- */
function buildChecks(M, p) {
  const C = [], H = M.history, B = p.bills, m2 = v => money(v, true);
  const add = (tab, label, sheet, app, { tol = 0.011, fmt = m2, note = '' } = {}) => {
    if (sheet == null || app == null || Number.isNaN(sheet) || Number.isNaN(app)) return;
    C.push({ tab, label, sheet: fmt(sheet), app: fmt(app), ok: Math.abs(sheet - app) <= tol, note });
  };
  const count = (tab, label, okN, total, bad = '') => { if (total) C.push({ tab, label, sheet: `${total} rows`, app: okN === total ? 'all match' : `${okN} match`, ok: okN === total, note: bad }); };

  /* Bills */
  for (const g of B.groups) add('Bills', `${g.name} total${g.future ? ' (Future Use, left out of the app)' : ''}`, g.total, r2(sum(g.items.map(i => i.amount))));
  const cur = B.groups.filter(g => !g.future);
  add('Bills', 'Net bills a month', B.monthly, r2(sum(cur.flatMap(g => g.items.map(i => i.amount)))));
  if (B.monthly != null) add('Bills', 'Net bills a year', B.yearly, r2(B.monthly * 12));
  const mids = Object.values(B.scenarios || {}).map(s => s.mid?.amount).filter(v => v != null);
  if (mids.length) add('Bills', 'Net monthly (Mid) = each job’s Mid', B.netMonthly, r2(sum(mids)));
  if (B.netMonthly != null && B.monthly != null) {
    add('Bills', 'Save a month = Mid − bills', B.surplusMonth, r2(B.netMonthly - B.monthly));
    add('Bills', 'Save a year', B.surplusYear, r2((B.netMonthly - B.monthly) * 12));
  }
  if (B.overall && B.saveRate && B.saveTarget != null) add('Bills', `Save ${Math.round(B.saveRate * 100)}% of net`, B.saveTarget, r2(B.overall.net * B.saveRate));

  /* Paystubs, against the year summary on the Bills tab */
  for (const j of M.jobs) {
    const a = j.actual.filter(s => s.date.getFullYear() === M.year), row = B.jobsYtd.find(r => same(r.name, j.name));
    if (row) {
      add('Paystubs', `${j.name} gross`, row.gross, r2(sum(a.map(s => s.gross)) + (j.earlier?.gross || 0)));
      add('Paystubs', `${j.name} net (after tax)`, row.net, r2(sum(a.map(s => s.takeHome)) + (j.earlier?.takeHome || 0)));
    }
    const lastCum = [...a].reverse().find(s => s.cum);
    if (lastCum) add('Paystubs', `${j.name} running gross on its last row`, lastCum.cum.gross, r2(sum(a.filter(s => s.date <= lastCum.date).map(s => s.gross)) + (j.earlier?.gross || 0)));
    const all = j.stubs;
    count('Paystubs', `${j.name}: gross − taxes = check + tips`, all.filter(s => Math.abs(s.afterTax - s.takeHome) <= 0.011).length, all.length);
    const six = all.filter(s => s.taxes);
    count('Paystubs', `${j.name}: the five taxes add up to the total`, six.length, all.length);
    // the same paychecks in the history sheet
    const hs = H.stubs.filter(s => same(s.job, j.name) && s.date.getFullYear() === M.year);
    if (hs.length) {
      const hit = hs.filter(h => a.some(s => +s.date === +h.date && Math.abs(s.gross - h.gross) <= 0.011 && Math.abs(s.tax - (h.taxes || 0)) <= 0.011)).length;
      count('Paystubs', `${j.name}: planner rows = history sheet rows`, hit, hs.length);
    }
  }
  if (B.overall) { add('Paystubs', 'Overall gross', B.overall.gross, M.ytd.gross); add('Paystubs', 'Overall net', B.overall.net, M.ytd.paystubs); }

  /* Statements */
  for (const c of p.cards) {
    const rows = c.statements.filter(s => s.limit != null && s.balance != null);
    if (!rows.length) continue;
    const bad = [];
    let okN = 0;
    rows.forEach((s, i) => {
      const issues = [];
      if (s.availNote) issues.push(`available is more than the ${money(s.limit)} limit`);
      else if (s.available != null && Math.abs(s.limit - s.balance - s.available) > 1.01) issues.push(`available should be ${m2(s.limit - s.balance)}`);
      if (s.util != null && s.limit > 0 && Math.abs(s.balance / s.limit - s.util) > 0.0006) issues.push(`utilization should be ${pct(s.balance / s.limit, 2)}`);
      const prev = i > 0 ? rows[i - 1] : null;
      if (prev && c.statements.indexOf(prev) === c.statements.indexOf(s) - 1 && s.purchases != null && s.payments != null) {
        const exp = r2(prev.balance + s.purchases - s.payments);
        if (Math.abs(exp - s.balance) > 0.011) issues.push(`${m2(prev.balance)} + ${m2(s.purchases)} spent − ${m2(s.payments)} paid = ${m2(exp)}, not ${m2(s.balance)}`);
      }
      if (s.copiedFrom) issues.push(`same numbers as ${c.name === s.copiedFrom ? 'another row' : s.copiedFrom}’s row`);
      if (issues.length) bad.push(`${s.label}${s.projected ? ' (planned)' : ''}: ${issues.join('; ')}`); else okN++;
    });
    count('Statements', `${c.name}: balance, available and utilization add up`, okN, rows.length, bad.slice(0, 2).join(' · ') + (bad.length > 2 ? ` · and ${bad.length - 2} more rows` : ''));
    // the same statements in the history sheet
    const hist = H.cards.filter(h => first(h.card) === first(c.name));
    const pairs = c.statements.filter(s => !s.projected && s.balance != null).map(s => [s, hist.find(h => h.date.getFullYear() === s.date.getFullYear() && h.date.getMonth() === s.date.getMonth())]).filter(x => x[1]);
    if (pairs.length) {
      const off = pairs.filter(([s, h]) => Math.abs((s.purchases || 0) - (h.purchases || 0)) > 0.011 || Math.abs((s.payments || 0) - (h.payments || 0)) > 0.011 || Math.abs((s.balance || 0) - (h.balance || 0)) > 0.011);
      count('Statements', `${c.name}: planner rows = history sheet rows`, pairs.length - off.length, pairs.length, off.map(([s]) => s.label).join(', '));
    }
  }

  /* Shift log */
  const SH = M.shifts;
  if (SH) {
    const T = SH.sheetTotal, tab = 'Shift log';
    if (T) {
      add(tab, 'Shifts logged', T.shifts, SH.totals.n, { fmt: v => String(v), tol: 0 });
      add(tab, 'Net sales', T.net, SH.totals.net);
      add(tab, 'Tips on your sales', T.tips, SH.totals.tips);
      add(tab, 'Voids + removals', T.leak, SH.totals.leakAmt, { tol: 1 });
      add(tab, 'Alcohol sales', T.alcohol, SH.totals.alcohol);
      add(tab, 'Tip rate', T.tipPct, SH.totals.tipPct, { fmt: v => pct(v, 2), tol: 0.00006 });
      if (T.leakPct != null) add(tab, 'Voids + removals, share of sales', T.leakPct, SH.totals.leak, { fmt: v => pct(v, 2), tol: 0.00006 });
    }
    for (const x of SH.byMonth) if (x.leak != null && x.calcLeak != null) add(tab, `${x.label} voids + removals`, x.leak, x.calcLeak, { fmt: v => pct(v, 1), tol: 0.00055, note: `${x.n} shifts logged` });
  }

  /* History sheet */
  if (H.deposits.length) count('Bank', 'Deposits and withdrawals explain each balance', H.deposits.filter(d => d.check === 'ok').length, H.deposits.filter(d => d.check).length);
  if (M.ledger) count('Bank', `${M.ledger.year}: cash before + in − out = cash after`, M.ledger.okMonths, M.ledger.checked);
  const loans = H.other.filter(r => r.kind === 'loan' && r.begin > 0 && r.payment);
  if (loans.length) count('Bank', 'Loan: balance + interest − payment = new balance', loans.filter(r => Math.abs(r.begin + r.interest - r.payment - r.end) <= 0.011).length, loans.length);
  for (const r of H.summary || []) {
    const mm = r.what.match(/^(.+?):\s*(.+)$/);
    if (!mm || r.amount == null) continue;
    const [, who, what] = mm;
    if (/^paystubs$/i.test(r.section)) {
      const hs = H.stubs.filter(s => same(s.job, who) && s.date.getFullYear() === r.year);
      if (!hs.length) continue;
      const v = /^gross/i.test(what) ? sum(hs.map(s => s.gross)) : /^tips/i.test(what) ? sum(hs.map(s => s.tips)) : /^taxes/i.test(what) ? sum(hs.map(s => s.taxes)) : /^net/i.test(what) ? sum(hs.map(s => s.net)) : /^hours/i.test(what) ? sum(hs.map(s => s.hours)) : /^paychecks/i.test(what) ? hs.length : null;
      if (v != null) add('Summary', `${r.year} ${who}: ${what.replace(/\s*\(.*\)/, '')}`, r.amount, r2(v), /paychecks|hours/i.test(what) ? { fmt: v2 => String(r2(v2)) } : {});
    } else if (/^credit cards$/i.test(r.section)) {
      const hc = H.cards.filter(s => same(s.card, who) && s.date.getFullYear() === r.year);
      if (!hc.length) continue;
      const v = /^purchases/i.test(what) ? sum(hc.map(s => s.purchases)) : /^payments/i.test(what) ? sum(hc.map(s => s.payments)) : /^interest/i.test(what) ? sum(hc.map(s => s.interest)) : /^statements/i.test(what) ? hc.length : null;
      if (v != null) add('Summary', `${r.year} ${who}: ${what}`, r.amount, r2(v), /statements/i.test(what) ? { fmt: v2 => String(v2) } : {});
    }
  }

  const tabs = [...new Set(C.map(c => c.tab))];
  const rows = [
    M.jobs.length && { tab: 'Paystubs', n: sum(M.jobs.map(j => j.stubs.length)), what: `paychecks, ${M.jobs.length} jobs` },
    p.cards.length && { tab: 'Statements', n: sum(p.cards.map(c => c.statements.length)), what: `statement rows, ${p.cards.length} cards` },
    B.groups.length && { tab: 'Bills', n: sum(B.groups.map(g => g.items.length)), what: `bills in ${B.groups.length} groups` },
    p.shifts && { tab: 'Shift log', n: p.shifts.shifts.length, what: `scheduled shifts, ${p.shifts.shifts.filter(s => s.worked).length} worked` },
    H.bank.length && { tab: 'History · Bank accounts', n: H.bank.length, what: 'account-months' },
    H.deposits.length && { tab: 'History · Deposits', n: H.deposits.length, what: 'account-months of money in and out' },
    H.cards.length && { tab: 'History · Credit cards', n: H.cards.length, what: 'statements' },
    H.other.length && { tab: 'History · Loans & certificates', n: H.other.length, what: 'monthly rows' },
    H.stubs.length && { tab: 'History · Paystubs', n: H.stubs.length, what: 'paychecks' },
    (H.summary || []).length && { tab: 'History · Summary', n: H.summary.length, what: 'yearly totals' },
  ].filter(Boolean);
  const left = B.groups.filter(g => g.future).map(g => ({ what: `${g.name} group (Future Use)`, why: 'left out, as you asked', amount: g.total }));
  return { list: C, tabs, ok: C.filter(c => c.ok).length, total: C.length, issues: C.filter(c => !c.ok), rows, left };
}
