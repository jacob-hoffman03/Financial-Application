/* Turns the parsed planner into what the screens show: monthly flow, scenarios, forecasts,
   goals and the short predictions on the home screen. Pure functions; no DOM. */
import { MONTHS, money, signed, pct, monthName, monthYear, signedInt } from './format.js?v=2.0.0';

/* one color per category, the way the Health page colors heart, activity and sleep */
export const CAT = {
  flow: '#2ecc8f',
  income: '#3b82f6',
  bills: '#e8912a',
  score: '#e0245e',
  credit: '#8b6cf6',
  cash: '#22b8cf',
};

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const mean = a => (a.length ? sum(a) / a.length : 0);
const std = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const quant = (a, f) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * f, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r2 = v => Math.round(v * 100) / 100;
export const addMonths = (d, k) => new Date(d.getFullYear(), d.getMonth() + k, 1);
/* how many months ahead the charts look, past this one */
export const AHEAD = 3;
const ordinal = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

export function scoreBand(s) {
  if (s == null) return '';
  if (s >= 800) return 'Exceptional';
  if (s >= 740) return 'Very good';
  if (s >= 670) return 'Good';
  if (s >= 580) return 'Fair';
  return 'Poor';
}

export function build(p, today = new Date()) {
  const jobs = p.jobs.map(j => ({
    ...j,
    actual: j.stubs.filter(s => !s.projected),
  }));
  const year = commonYear(jobs) ?? today.getFullYear();
  const thisMonth = today.getFullYear() === year ? today.getMonth() : today.getFullYear() > year ? 12 : -1;
  // A job's running total can start above its first listed paycheck (pay from before the rows
  // begin, like a Jan 2 check). That is this year's money too: it lands in the first listed month.
  for (const j of jobs) {
    j.earlier = null;
    const a = j.actual.filter(s => s.date.getFullYear() === year), last = [...a].reverse().find(s => s.cum);
    if (!last) continue;
    const extra = last.cum.gross - sum(a.map(s => s.gross));
    if (extra > 1) {
      const tx = (last.cum.tax || 0) - sum(a.map(s => s.tax)), t = tx > 0 && tx < extra ? tx : 0;
      j.earlier = { gross: r2(extra), tax: r2(t), takeHome: r2(extra - t), m: a[0].date.getMonth() };
    }
  }

  /* ---- cash deposits beyond your paystubs (bank statements): each month's cash & check
     deposits, less the tips paid outside the check by jobs whose stub has no gross-tips column
     (those tips arrive as cash). What's left is cash income no paystub shows, like cash tips. ---- */
  const cashByM = new Map();
  const dep = (p.history?.deposits || []).filter(d => d.date.getFullYear() === year);
  for (let m = 0; m < 12; m++) {
    const inM = dep.filter(d => d.date.getMonth() === m);
    if (!inM.length) continue;
    const cashTips = sum(jobs.flatMap(j => j.actual.filter(s => s.date.getFullYear() === year && s.date.getMonth() === m && s.grossTips == null).map(s => s.kept || 0)));
    cashByM.set(m, r2(Math.max(0, sum(inM.map(d => d.cash)) - cashTips)));
  }
  const cashMonths = [...cashByM.entries()].filter(([m]) => m < thisMonth).slice(-6).map(e => e[1]);
  const cashAvg = cashMonths.length >= 3 ? r2(mean(cashMonths)) : 0;

  /* ---- income by month (pay date), per job, plus that cash ---- */
  const months = MONTHS.map((label, m) => {
    const stubs = jobs.map(j => j.actual.filter(s => s.date.getFullYear() === year && s.date.getMonth() === m));
    const byJob = stubs.map((ss, ji) => r2(sum(ss.map(s => s.takeHome)) + (jobs[ji].earlier?.m === m ? jobs[ji].earlier.takeHome : 0)));
    const all = stubs.flat();
    const cash = cashByM.get(m) || 0;
    return {
      m, label, byJob, cash, total: r2(sum(byJob) + cash),
      checks: all.map(s => s.takeHome),
      hours: r2(sum(all.map(s => (s.hours || 0) + (s.otHours || 0)))),
      partial: m === thisMonth,
      future: m > thisMonth,
    };
  });
  const full = months.filter(x => x.total > 0 && !x.partial && !x.future);
  const H = p.history || { has: false, cards: [], bank: [], other: [], stubs: [], summary: [], deposits: [] };
  H.deposits = H.deposits || [];
  /* The last complete months, across the year line: this planner's full months, and before them
     last year's months from the history sheet's paystubs (plus that year's cash deposits). A new
     year's planner then starts from last year's rhythm instead of from nothing. */
  const cashJobs = new Set(jobs.filter(j => j.stubs.length && j.stubs.every(s => s.grossTips == null)).map(j => j.name.toLowerCase()));
  const prior = new Map();
  for (const s of H.stubs || []) {
    if (s.date.getFullYear() >= year || s.gross == null) continue;
    const k = s.date.getFullYear() * 12 + s.date.getMonth(), e = prior.get(k) || { key: k, date: new Date(s.date.getFullYear(), s.date.getMonth() + 1, 0), stubs: 0, cashTips: 0 };
    e.stubs += s.gross - (s.taxes || 0);
    if (cashJobs.has(s.job.toLowerCase())) e.cashTips += s.tips || 0;
    prior.set(k, e);
  }
  for (const e of prior.values()) {
    const dc = sum(H.deposits.filter(d => d.date.getFullYear() * 12 + d.date.getMonth() === e.key).map(d => d.cash));
    e.cash = r2(Math.max(0, dc - e.cashTips)); e.total = r2(e.stubs + e.cash);
  }
  const rolling = [
    ...[...prior.values()].sort((a, b) => a.key - b.key).map(e => ({ key: e.key, date: e.date, total: e.total, label: `${MONTHS[e.date.getMonth()]} ${e.date.getFullYear()}`, prior: true })),
    ...full.map(x => ({ key: year * 12 + x.m, date: new Date(year, x.m + 1, 0), total: x.total, label: x.label, m: x.m })),
  ];
  const recent6 = rolling.slice(-6), prev6 = rolling.slice(-12, -6);
  const avgMonth = mean(recent6.map(x => x.total));

  /* ---- scenarios: the sheet's Low / Mid / High month, else your last six months ---- */
  const sc = { low: 0, mid: 0, high: 0 };
  let fromSheet = false;
  for (const lv of Object.values(p.bills.scenarios || {})) {
    for (const k of ['low', 'mid', 'high']) if (lv[k]?.amount != null) { sc[k] += lv[k].amount; fromSheet = true; }
  }
  if (!fromSheet) {
    const t = recent6.map(x => x.total), s = std(t);
    sc.mid = avgMonth; sc.low = Math.max(0, avgMonth - s); sc.high = avgMonth + s;
  }
  if (p.bills.netMonthly != null) sc.mid = p.bills.netMonthly;
  sc.fromSheet = fromSheet;

  const bills = p.bills.monthly || 0;
  // "Future Use" groups in the sheet (like a move) are left out of the app on purpose
  const billGroups = { ...p.bills, groups: p.bills.groups.filter(g => !g.future) };
  const left = { low: sc.low - bills, mid: sc.mid - bills, high: sc.high - bills };

  /* ---- savings projection: what you'd set aside over the next 12 months ---- */
  const proj = Array.from({ length: 12 }, (_, i) => {
    const k = i + 1, d = addMonths(today, k);
    return { date: d, label: MONTHS[d.getMonth()], low: left.low * k, mid: left.mid * k, high: left.high * k };
  });

  /* ---- year to date, from the paychecks themselves ---- */
  const allActual = jobs.flatMap(j => j.actual.filter(s => s.date.getFullYear() === year));
  const ytd = {
    gross: r2(sum(allActual.map(s => s.gross))),
    tax: r2(sum(allActual.map(s => s.tax))),
    takeHome: r2(sum(allActual.map(s => s.takeHome))),
    hours: r2(sum(allActual.map(s => (s.hours || 0) + (s.otHours || 0)))),
    checks: allActual.length,
  };
  // pay from before the first listed row (see above): count it, so the year matches the sheet
  ytd.earlier = r2(sum(jobs.map(j => j.earlier?.gross || 0)));
  ytd.earlierTax = r2(sum(jobs.map(j => j.earlier?.tax || 0)));
  ytd.gross = r2(ytd.gross + ytd.earlier); ytd.tax = r2(ytd.tax + ytd.earlierTax);
  ytd.takeHome = r2(ytd.takeHome + ytd.earlier - ytd.earlierTax);
  ytd.paystubs = ytd.takeHome;   // matches the sheet's NET column
  ytd.cash = r2(sum([...cashByM.values()]));
  ytd.takeHome = r2(ytd.paystubs + ytd.cash);
  ytd.other = r2(Math.max(0, ytd.gross - ytd.tax - ytd.takeHome));
  const taxes = { fed: 0, ss: 0, med: 0, state: 0, sdi: 0 };
  allActual.forEach(s => { if (s.taxes) for (const k in taxes) taxes[k] += s.taxes[k]; });

  const paydays = forecastPaydays(jobs, today);
  // A planned row that repeats another card's planned row for the same month (same spending and
  // the same payment) was most likely copied by mistake: keep the card's limit, skip the plan.
  p.cards.forEach((c, ci) => c.statements.forEach(s => {
    if (!s.projected || !(s.purchases > 0 || s.payments > 0)) return;
    const twin = p.cards.slice(0, ci).find(o => o.statements.some(t => t.projected && t.month === s.month && t.purchases === s.purchases && t.payments === s.payments));
    if (twin) s.copiedFrom = twin.name;
  }));
  const cards = p.cards.map(c => creditCard(c, AHEAD, cardPast(c, H)));
  const fico = ficoSeries(p.cards, today);
  const live = cards.filter(c => c.current && !c.current.projected);
  const util = {
    balance: sum(live.map(c => c.current.balance)),
    limit: sum(live.map(c => c.current.limit)),
  };
  util.value = util.limit ? util.balance / util.limit : null;

  const M = {
    title: p.title, today, year, thisMonth, jobs, months, full, rolling, avgMonth, cashAvg, cashByM,
    trend: recent6.length && prev6.length ? avgMonth - mean(prev6.map(x => x.total)) : null,
    sc, bills: billGroups, billsMonthly: bills, left, proj,
    ytd, taxes, paydays, cards, fico, util,
    saveRate: p.bills.saveRate || 0.3,
    saveTarget: p.bills.saveTarget,
    sheetGoals: p.goals || [],
    history: H,
  };
  M.yearly = yearlyIncome(H, ytd, year);
  M.saveMonthly = M.saveTarget ? M.saveTarget / 12 : sc.mid * M.saveRate;
  M.outlook = buildOutlook(M);
  M.accounts = buildAccounts(H, bills);
  M.kept = buildKept(M);
  cashAhead(M);
  M.spend = buildSpend(cards);
  M.thisMonth = buildThisMonth(M);
  if (H.has) H.summaryText = (H.bank.length ? `since ${monthYear(H.bank[0].date)}, ` : '') + [H.cards.length && `${H.cards.length} card statements`, H.bank.length && `${new Set(H.bank.map(r => r.date.getFullYear() * 12 + r.date.getMonth())).size} months of bank statements`, H.stubs.length && `${H.stubs.length} paystubs`].filter(Boolean).join(', ');
  M.lmh = actualLMH(M);
  M.save = buildSave(M);
  M.goals = buildGoals(M);
  M.focus = buildFocus(M);
  return M;
}

function commonYear(jobs) {
  const c = {};
  jobs.forEach(j => j.stubs.forEach(s => { const y = s.date.getFullYear(); c[y] = (c[y] || 0) + 1; }));
  const ys = Object.keys(c);
  return ys.length ? +ys.sort((a, b) => c[b] - c[a])[0] : null;
}

/* ---------- accounts from the history sheet: cash by month, the certificate, the car loan ---------- */
export function amortize(balance, apr, payment, extra = 0, from = new Date()) {
  const r = (apr || 0) / 12, pts = [];
  let b = balance, n = 0, interest = 0;
  if (!(payment + extra > b * r)) return null; // never pays off
  while (b > 0.005 && n < 600) {
    const i = b * r;
    interest += i;
    b = Math.max(0, b + i - payment - extra);
    n++;
    pts.push({ date: new Date(from.getFullYear(), from.getMonth() + n + 1, 0), balance: r2(b) });
  }
  return { months: n, interest: r2(interest), end: pts[pts.length - 1]?.date || from, pts };
}
function buildAccounts(H, bills) {
  if (!H.bank.length && !H.other.length) return null;
  const by = new Map();
  const slot = d => {
    const k = d.getFullYear() * 12 + d.getMonth();
    if (!by.has(k)) by.set(k, { key: k, date: new Date(d.getFullYear(), d.getMonth() + 1, 0), checking: 0, savings: 0, cert: 0 });
    return by.get(k);
  };
  H.bank.forEach(r => { slot(r.date)[r.type === 'checking' ? 'checking' : 'savings'] += r.end || 0; });
  H.other.filter(r => r.kind === 'cert').forEach(r => { slot(r.date).cert += r.end || 0; });
  const series = [...by.values()].sort((a, b) => a.key - b.key).map(m => ({
    ...m, checking: r2(m.checking), savings: r2(m.savings), cert: r2(m.cert), total: r2(m.checking + m.savings + m.cert),
    label: `${MONTHS[m.date.getMonth()]} ${String(m.date.getFullYear()).slice(2)}`,
  }));
  if (!series.length) return null;
  const last = series[series.length - 1];
  const ch = series.slice(1).map((m, i) => m.total - series[i].total);
  const c12 = ch.slice(-12), c6 = ch.slice(-6);
  const pace = mean(c12), sd = std(c12);
  // year by year: the balance on each year's last statement, and how much it changed over the year
  const years = [];
  for (const m of series) {
    const y = m.date.getFullYear(), cur = years[years.length - 1];
    if (!cur || cur.year !== y) years.push({ year: y, start: years.length ? years[years.length - 1].end : m.total, end: m.total, endDate: m.date, high: m.total, low: m.total });
    else { cur.end = m.total; cur.endDate = m.date; cur.high = Math.max(cur.high, m.total); cur.low = Math.min(cur.low, m.total); }
  }
  years.forEach(y => { y.change = r2(y.end - y.start); });
  const yearAgo = series.find(m => m.key === last.key - 12);
  // the certificate
  const certs = H.other.filter(r => r.kind === 'cert'), cl = certs[certs.length - 1];
  const cert = cl && cl.date.getTime() === H.other.filter(r => r.kind === 'cert').reduce((a, r) => (r.date > a ? r.date : a), cl.date).getTime()
    ? { balance: cl.end, rate: cl.rate, matures: cl.matures, name: cl.name, dividends: r2(sum(certs.filter(r => r.date.getFullYear() === cl.date.getFullYear()).map(r => r.dividends))) } : null;
  // the car loan
  let loan = null;
  const lr = H.other.filter(r => r.kind === 'loan');
  if (lr.length) {
    const L = lr[lr.length - 1], pays = lr.map(r => r.payment).filter(Boolean);
    const payment = pays.length ? median(pays) : null, apr = (L.apr || lr.find(r => r.apr)?.apr || 0) / 100;
    const original = lr.find(r => r.original)?.original || Math.max(...lr.map(r => r.begin || 0));
    const base = payment ? amortize(L.end, apr, payment, 0, L.date) : null;
    const extra = payment ? [50, 100, 200].map(x => {
      const a = amortize(L.end, apr, payment, x, L.date);
      return a && base ? { extra: x, months: a.months, sooner: base.months - a.months, saved: r2(base.interest - a.interest), end: a.end } : null;
    }).filter(Boolean) : [];
    loan = {
      name: L.name.replace(/\s*\(.*\)\s*$/, ''), balance: L.end, apr, payment, original, asOf: L.date,
      paid: r2(original - L.end), interestYear: r2(sum(lr.filter(r => r.date.getFullYear() === L.date.getFullYear()).map(r => r.interest))),
      history: lr.map(r => ({ date: r.date, balance: r.end })), payoff: base, extra,
    };
  }
  return {
    series, last, asOf: last.date, cash: last.total, checking: last.checking, savings: last.savings, certBal: last.cert,
    pace, pace6: mean(c6), sd, years, ahead: [], future: [], change12: yearAgo ? r2(last.total - yearAgo.total) : null,
    months: bills > 0 ? last.total / bills : null, cert, loan,
  };
}
/* The save plan: how much you can save every month, from what really happened.
   - Income: budget on your lowest month of the last six (the usual rule for tips and shift pay);
     a typical month (the median) shows what a normal month adds on top.
   - Spending beyond bills: what went on your credit cards each month (last 6 complete statement
     months), less the bills your sheet says those cards pay. Debit and cash spending isn't in
     any statement, so the plan is checked against what your accounts really kept.
   - The rule: move the same share of every paycheck the day it lands (that share is the lowest
     month's savings ÷ its income), then sweep what's left above the lowest month at month end. */
function buildSave(M) {
  const recent = M.rolling.slice(-6);
  if (recent.length < 3) return null;
  const totals = recent.map(m => m.total), low = Math.min(...totals), typical = median(totals);
  const lowMonth = recent.find(m => m.total === low);
  const bills = M.billsMonthly;
  const items = M.bills.groups.flatMap(g => g.items);
  const cardBills = r2(sum(items.filter(i => /credit/i.test(i.card || '')).map(i => i.amount)));
  const sp = M.spend ? M.spend.list.slice(-6) : [];
  const cardAvg = sp.length >= 3 ? mean(sp.map(x => x.total)) : null;
  const spend = cardAvg != null ? r2(Math.max(0, cardAvg - cardBills)) : 0;
  const sp3 = M.spend ? M.spend.list.slice(-3) : [];
  const spend3 = sp3.length === 3 ? r2(Math.max(0, mean(sp3.map(x => x.total)) - cardBills)) : null;
  const safe = r2(low - bills - spend), more = r2(typical - bills - spend);
  const rate = safe > 0 ? Math.floor((safe / low) * 100) / 100 : 0;
  // what your accounts really kept, same months
  const K = M.kept, kk = K ? K.months.filter(x => recent.some(m => m.key === x.key)) : [];
  const kept = kk.length >= 3 ? r2(mean(kk.map(x => x.change))) : null;
  // the next paydays and what to move from each
  const moves = M.paydays.slice(0, 4).map(p => ({ ...p, move: Math.round((p.takeHome || p.amount || 0) * rate) }));
  // where the money goes next: an emergency fund sized for swinging pay, then the costliest debt
  const need = r2(bills + spend), A = M.accounts;
  const ef = A ? { have: A.cash, need, months: need > 0 ? A.cash / need : null, target: r2(need * 6), left: r2(Math.max(0, need * 6 - A.cash)) } : null;
  if (ef) ef.monthsToGo = more > 0 ? Math.ceil(ef.left / more) : null;
  const loan = A?.loan ? { apr: A.loan.apr, balance: A.loan.balance, extra100: A.loan.extra.find(x => x.extra === 100) || null } : null;
  const certRate = A?.cert?.rate ?? null;
  return {
    months: recent.length, low, lowMonth, typical, bills, cardBills, cardAvg: cardAvg != null ? r2(cardAvg) : null, spend, spend3,
    safe, more, rate, kept, moves, ef, loan, certRate, cashAvg: M.cashAvg,
  };
}

/* What you actually kept: each month's change in your accounts, next to what the plan said
   (that month's take-home minus today's bills). Over the months that have both, the share of the
   plan you really kept calibrates the cash forecast. */
function buildKept(M) {
  const A = M.accounts;
  if (!A) return null;
  const series = [];
  for (let i = 1; i < A.series.length; i++) {
    const m = A.series[i], p = A.series[i - 1];
    if (m.key - p.key === 1) series.push({ key: m.key, date: m.date, change: r2(m.total - p.total), total: m.total });
  }
  const inc = new Map(M.rolling.map(x => [x.key, x]));
  for (const x of series) { const m = inc.get(x.key); if (m) { x.plan = r2(m.total - M.billsMonthly); x.income = m.total; } }
  const both = series.filter(x => x.plan != null);
  const out = { series, months: both, plan: null, actual: null, ratio: null, spread: null };
  if (both.length >= 3) {
    out.plan = r2(sum(both.map(x => x.plan)));
    out.actual = r2(sum(both.map(x => x.change)));
    out.ratio = out.plan > 0 ? out.actual / out.plan : null;
    const res = both.map(x => x.change - x.plan * clamp(out.ratio ?? 1, 0, 1.5));
    out.spread = (quant(res, 0.75) - quant(res, 0.25)) / 2;
    out.best = both.reduce((a, x) => (x.change > a.change ? x : a));
    out.worst = both.reduce((a, x) => (x.change < a.change ? x : a));
    out.beat = both.filter(x => x.change >= x.plan).length;
  }
  return out;
}
/* cash at the end of each coming month: the plan for that month (expected take-home − bills)
   times the share of the plan you've really kept, or your 12-month pace without paystubs */
function cashAhead(M) {
  const A = M.accounts, K = M.kept, O = M.outlook;
  if (!A) return;
  const ratio = K?.ratio != null && K.ratio > 0 ? clamp(K.ratio, 0, 1.5) : null;
  const spread = ratio != null ? K.spread : A.sd;
  const endKey = (O.months.length ? O.months[O.months.length - 1].year * 12 + O.months[O.months.length - 1].m : A.last.key + 12);
  const aheadKey = O.ahead.length ? O.ahead[O.ahead.length - 1].year * 12 + O.ahead[O.ahead.length - 1].m : A.last.key + AHEAD;
  let tot = A.cash, k = 0;
  for (let key = A.last.key + 1; key <= endKey; key++) {
    const y = Math.floor(key / 12), m = key % 12;
    const o = O.months.find(x => x.year === y && x.m === m);
    const done = y === M.year ? M.months[m] : null;
    const plan = o ? o.left : done && done.total > 0 && !done.future ? done.total - M.billsMonthly : null;
    const step = ratio != null && plan != null ? plan * ratio : A.pace;
    tot += step; k++;
    const w = (spread || 0) * Math.sqrt(k), d = new Date(y, m + 1, 0);
    A.future.push({ key, date: d, label: MONTHS[m], total: r2(tot), lo: r2(Math.max(0, tot - w)), hi: r2(tot + w), step: r2(step), plan, calibrated: ratio != null && plan != null });
  }
  A.ahead = A.future.filter(x => x.key <= aheadKey);
  if (!A.ahead.length) A.ahead = A.future.slice(0, AHEAD);
  A.ratio = ratio;
}
/* what went on your cards each month (statement purchases, every card, every year you have) */
function buildSpend(cards) {
  const by = new Map(), mk = d => d.getFullYear() * 12 + d.getMonth();
  // Count a month only once every card still in use has closed its statement for it: a card that
  // closes on the 8th shouldn't make December look cheap before the month-end card has closed.
  const lasts = cards.map(c => c.all.filter(s => s.date && s.purchases != null)).filter(a => a.length).map(a => mk(a[a.length - 1].date));
  const through = lasts.length ? Math.min(...lasts.filter(k => k >= Math.max(...lasts) - 2)) : Infinity;
  for (const c of cards) for (const s of c.all) {
    if (!s.date || s.purchases == null) continue;
    const key = mk(s.date);
    if (key > through) continue;
    const e = by.get(key) || { key, date: new Date(s.date.getFullYear(), s.date.getMonth() + 1, 0), total: 0, by: {} };
    e.total = r2(e.total + s.purchases);
    e.by[c.name] = r2((e.by[c.name] || 0) + s.purchases);
    by.set(key, e);
  }
  const list = [...by.values()].sort((a, b) => a.key - b.key);
  if (!list.length) return null;
  const last = list[list.length - 1];
  const win = (from, to) => list.filter(x => x.key > last.key - from && x.key <= last.key - to);
  const l12 = win(12, 0), p12 = win(24, 12);
  const years = [];
  for (const x of list) {
    const y = x.date.getFullYear(), cur = years[years.length - 1];
    if (!cur || cur.year !== y) years.push({ year: y, total: x.total, months: 1 });
    else { cur.total = r2(cur.total + x.total); cur.months++; }
  }
  const interest = {};
  cards.forEach(c => c.all.forEach(s => { if (s.interest > 0) { const y = s.date.getFullYear(); interest[y] = r2((interest[y] || 0) + s.interest); } }));
  return {
    list, last, years, interest, interestAll: r2(sum(Object.values(interest))),
    avg12: l12.length ? mean(l12.map(x => x.total)) : null, avgPrev12: p12.length >= 6 ? mean(p12.map(x => x.total)) : null,
    max: list.reduce((a, x) => (x.total > a.total ? x : a)),
  };
}
/* this month so far, and where it should land */
function buildThisMonth(M) {
  const o = M.outlook.months[0];
  if (!o || !M.jobs.length) return null;
  return { label: o.label, date: o.date, sofar: o.sofar, income: o.income, left: o.left, lo: o.leftLo, hi: o.leftHi, bills: M.billsMonthly, coming: r2(o.income - o.sofar), paydays: o.planned + o.estimated };
}

/* Pay by year. Gross from W-2s (history summary) and this year's paystubs; and, from the bank
   statements, what came in from work (payroll plus cash and check deposits). A year with no W-2
   still gets a number from the bank: take-home deposited, which runs below gross. */
function yearlyIncome(H, ytd, year) {
  const out = new Map();
  const at = y => { if (!out.has(y)) out.set(y, { year: y, gross: null, source: null, what: '', deposited: null, months: 0, own: 0 }); return out.get(y); };
  for (const r of H.summary || []) {
    if (/w-?2/i.test(r.section) && r.amount) { const e = at(r.year); e.gross = r2((e.gross || 0) + r.amount); e.source = 'W-2'; e.what = r.what; }
  }
  if (ytd.gross) { const e = at(year); e.gross = ytd.gross; e.source = 'paystubs'; e.what = ''; }
  const seen = new Map();
  for (const d of H.deposits || []) {
    const e = at(d.date.getFullYear());
    e.deposited = r2((e.deposited || 0) + d.payroll + d.cash);
    e.own = r2(e.own + d.own);
    seen.set(e.year, (seen.get(e.year) || new Set()).add(d.date.getMonth()));
  }
  for (const [y, s] of seen) out.get(y).months = s.size;
  return [...out.values()].map(e => ({ ...e, v: e.gross ?? e.deposited, estimate: e.gross == null && e.deposited != null })).filter(e => e.v != null).sort((a, b) => a.year - b.year);
}

/* a job's pay rhythm: days between paydays and what one pay period brings home (check + tips kept) */
function rhythm(j) {
  const act = j.actual.slice(-6);
  if (!act.length) return null;
  const gaps = [];
  for (let i = 1; i < j.stubs.length; i++) {
    const g = (j.stubs[i].date - j.stubs[i - 1].date) / 864e5;
    if (g >= 6) gaps.push(g);
  }
  const every = Math.round(median(gaps.slice(-6))) || 14;
  const th = act.map(s => s.takeHome);
  const hrs = sum(act.map(s => (s.hours || 0) + (s.otHours || 0)));
  return { every, mean: mean(th), sd: std(th), usual: Math.floor(28 / every), perHour: hrs ? sum(th) / hrs : null };
}

/* This month and the next 12, built from each job's pay rhythm: every payday that falls in the
   month (the rows already planned in your sheet first, then the same rhythm going forward) times
   what a pay period usually brings home. The range is the usual swing between pay periods. */
/* every payday from `start` up to `end`: the rows already planned in the sheet, then the same rhythm */
export function payPlan(jobs, R, today, start, end) {
  const pays = [];
  jobs.forEach((j, ji) => {
    const r = R[ji];
    if (!r) return;
    j.stubs.filter(s => s.projected && s.date >= start && s.date < end).forEach(s => pays.push({ ji, date: s.date, v: s.takeHome, sd: 0, listed: true }));
    let d = new Date(j.stubs[j.stubs.length - 1].date);
    for (let g = 0; g < 400; g++) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + r.every);
      if (d >= end) break;
      if (d > today && d >= start) pays.push({ ji, date: d, v: r.mean, sd: r.sd, listed: false });
    }
  });
  return pays;
}
function buildOutlook(M) {
  const { jobs, today, billsMonthly: bills } = M;
  const R = jobs.map(rhythm);
  const start = addMonths(today, 0), end = addMonths(today, 13);
  const pays = payPlan(jobs, R, today, start, end);
  const months = [];
  let cum = 0, cumVar = 0;
  for (let k = 0; k <= 12; k++) {
    const d = addMonths(today, k), y = d.getFullYear(), m = d.getMonth();
    const inM = pays.filter(p => p.date.getFullYear() === y && p.date.getMonth() === m);
    const done = jobs.map(j => j.actual.filter(s => s.date.getFullYear() === y && s.date.getMonth() === m));
    const byJob = jobs.map((_, ji) => r2(sum(done[ji].map(s => s.takeHome)) + sum(inM.filter(p => p.ji === ji).map(p => p.v))));
    const counts = jobs.map((_, ji) => done[ji].length + inM.filter(p => p.ji === ji).length);
    const cash = y === M.year && M.cashByM.has(m) ? M.cashByM.get(m) : M.cashAvg;
    const income = r2(sum(byJob) + cash), sd = Math.sqrt(sum(inM.map(p => p.sd ** 2)));
    const left = r2(income - bills);
    cum += left; cumVar += sd ** 2;
    months.push({
      k, date: d, year: y, m, label: MONTHS[m], current: k === 0,
      sofar: k === 0 ? r2(sum(done.flat().map(s => s.takeHome))) : 0,
      income, lo: r2(Math.max(0, income - sd)), hi: r2(income + sd), byJob, cash, counts,
      extra: counts.map((c, ji) => !!R[ji] && c > R[ji].usual),
      planned: inM.filter(p => p.listed).length, estimated: inM.filter(p => !p.listed).length,
      left, leftLo: r2(income - sd - bills), leftHi: r2(income + sd - bills),
      cum: r2(cum), cumLo: r2(cum - Math.sqrt(cumVar)), cumHi: r2(cum + Math.sqrt(cumVar)),
    });
  }
  const recent = jobs.flatMap(j => j.actual.slice(-6));
  const hrs = sum(recent.map(s => (s.hours || 0) + (s.otHours || 0)));
  return { months, ahead: months.slice(0, AHEAD + 1), rhythm: R, perHour: hrs ? sum(recent.map(s => s.takeHome)) / hrs : null };
}

/* Your actual Low / Mid / High per job, from this year's paystubs: the last 12 pay periods
   (rows paid the same day count as one), lower quartile / median / upper quartile. A month is
   the usual number of paydays (2 for every-other-week) times that. */
function actualLMH(M) {
  const keys = Object.keys(M.bills.scenarios || {});
  return M.jobs.map((j, ji) => {
    const by = new Map();
    for (const s of j.actual) if (s.date.getFullYear() === M.year) by.set(+s.date, (by.get(+s.date) || 0) + (s.takeHome || 0));
    const all = [...by.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
    if (all.length < 4) return null;
    const recent = all.slice(-12), usual = M.outlook.rhythm[ji]?.usual || 2;
    const per = { low: r2(quant(recent, 0.25)), mid: r2(quant(recent, 0.5)), high: r2(quant(recent, 0.75)) };
    const yearMid = quant(all, 0.5);
    const sc = M.bills.scenarios?.[keys.find(k => k.toLowerCase() === j.name.toLowerCase())];
    return {
      job: j.name, ji, periods: recent.length, total: all.length, usual, per,
      month: { low: r2(per.low * usual), mid: r2(per.mid * usual), high: r2(per.high * usual) },
      since: [...by.keys()].sort((a, b) => a - b).slice(-12)[0], yearMid: r2(yearMid), shift: yearMid ? per.mid / yearMid - 1 : 0,
      sheet: sc ? { low: sc.low?.amount ?? null, mid: sc.mid?.amount ?? null, high: sc.high?.amount ?? null } : null,
    };
  }).filter(Boolean);
}

/* the next few paydays per job: the ones already in the sheet, then estimates on the same rhythm */
function forecastPaydays(jobs, today) {
  const out = [];
  for (const j of jobs) {
    const act = j.actual.slice(-6);
    if (!act.length) continue;
    // payday = the check that lands that day; tips kept were already in hand at each shift
    const chk = s => (s.check != null ? s.check : s.takeHome), tip = s => Math.max(0, (s.takeHome || 0) - chk(s));
    const vals = act.map(chk), amt = mean(vals), sd = std(vals), tipAvg = mean(act.map(tip)), thAvg = mean(act.map(s => s.takeHome));
    const gaps = [];
    for (let i = 1; i < j.stubs.length; i++) {
      const g = (j.stubs[i].date - j.stubs[i - 1].date) / 864e5;
      if (g >= 6) gaps.push(g);
    }
    const every = Math.round(median(gaps.slice(-6))) || 14;
    const day0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const items = j.stubs.filter(s => s.date >= day0 && (s.projected || s.date > day0)).map(s => ({ job: j.name, date: s.date, amount: chk(s), tips: tip(s), takeHome: s.takeHome, lo: chk(s), hi: chk(s), listed: true, counted: !s.projected }));
    let d = new Date(j.stubs[j.stubs.length - 1].date);
    let guard = 0;
    while (items.length < 3 && guard++ < 60) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + every);
      if (d >= day0) items.push({ job: j.name, date: d, amount: amt, tips: tipAvg, takeHome: thAvg, lo: Math.max(0, amt - sd), hi: amt + sd, listed: false });
    }
    out.push(...items);
  }
  return out.sort((a, b) => a.date - b.date);
}

/* statements from the history sheet for this card, before the planner's own rows begin */
function cardPast(c, H) {
  if (!H.cards.length) return [];
  const word = c.name.toLowerCase().split(/\s+/)[0];
  const first = c.statements.find(s => s.date)?.date;
  return H.cards
    .filter(h => h.card.toLowerCase().split(/\s+/)[0] === word && (!first || h.date < new Date(first.getFullYear(), first.getMonth(), first.getDate() - 5)))
    .map(h => ({ label: `${MONTHS[h.date.getMonth()]} ${String(h.date.getFullYear()).slice(2)}`, month: h.date.getMonth(), day: h.date.getDate(), date: h.date, limit: h.limit, purchases: h.purchases, payments: h.payments, balance: h.balance, util: h.util, interest: h.interest, history: true }));
}

function creditCard(c, ahead = 3, past = []) {
  const act = c.statements.filter(s => !s.projected && s.limit != null);
  const current = act[act.length - 1] || c.statements[c.statements.length - 1] || null;
  const next = c.statements.find(s => s.projected && !s.copiedFrom) || null;
  const copied = c.statements.find(s => s.copiedFrom) || null;
  const all = [...past, ...act];
  let streak = 0;
  for (let i = all.length - 1; i >= 0; i--) {
    // paid in full = the previous statement's balance was paid off during this cycle, with no interest
    const s = all[i], prev = all[i - 1];
    const full = !(s.interest > 0) && (prev
      ? (s.payments || 0) >= (prev.balance || 0) - 0.5
      : s.balance <= Math.max(10, (s.limit || 0) * 0.01) || (s.payments || 0) >= (s.purchases || 0) - 0.5);
    if (full) streak++;
    else break;
  }
  // every cycle that shows whether the statement before it was paid off (the latest isn't due yet)
  let paidOff = 0;
  for (let i = 1; i < all.length; i++) if (!(all[i].interest > 0) && (all[i].payments || 0) >= (all[i - 1].balance || 0) - 0.5) paidOff++;
  const limitUps = [];
  for (let i = 1; i < c.statements.length; i++) {
    if ((c.statements[i].limit || 0) > (c.statements[i - 1].limit || 0)) limitUps.push(c.statements[i]);
  }
  const recent = act.slice(-3);
  const avgPurchases = mean(recent.map(s => s.purchases || 0));
  // the next statements: the ones planned in your sheet, then estimates from your last three
  const plan = c.statements.filter(s => s.projected && !s.copiedFrom).map(s => ({ ...s, planned: true }));
  const est = [];
  if (act.length) {
    const lastS = plan[plan.length - 1] || current;
    const bal = streak >= 2 ? lastS.balance || 0 : mean(recent.map(s => s.balance || 0));
    const every = [...past, ...act];
    for (let k = 1; plan.length + est.length < ahead; k++) {
      const d = new Date(lastS.date.getFullYear(), lastS.month + k, lastS.day || 28), lim = lastS.limit ?? current.limit;
      // the same statement a year earlier is shown for context only: card habits shift (a new card
      // takes over spending), so the estimate stays on the last three statements
      const ly = every.find(s => s.date && s.date.getFullYear() === d.getFullYear() - 1 && s.date.getMonth() === d.getMonth());
      const p = avgPurchases;
      est.push({ label: MONTHS[d.getMonth()], month: d.getMonth(), date: d, limit: lim, purchases: r2(p), payments: r2(p + (lastS.balance || 0) - bal), balance: r2(bal), util: lim ? bal / lim : 0, projected: true, estimate: true, lastYear: ly ? ly.purchases : null });
    }
  }
  const l12 = all.slice(-12);
  return {
    ...c, actual: act, current, next, streak, paidOff, limitUps, avgPurchases, past, all,
    avg12: l12.length ? mean(l12.map(s => s.purchases || 0)) : 0,
    maxStatement: all.length ? all.reduce((a, s) => ((s.purchases || 0) > (a.purchases || 0) ? s : a)) : null,
    since: all[0]?.date || null, interestPaid: r2(sum(past.map(s => s.interest || 0))),
    interestByYear: past.reduce((o, s) => { const y = s.date.getFullYear(); o[y] = r2((o[y] || 0) + (s.interest || 0)); return o; }, {}),
    ahead: [...plan, ...est].slice(0, Math.max(ahead, plan.length)),
    isNew: act.length === 0, copied,
  };
}

/* the credit score by month (the same score shows on every card's statement), and where it's heading */
function ficoSeries(cards, today) {
  const by = new Map();
  for (const c of cards) for (const s of c.statements) {
    if (!s.fico) continue;
    const key = s.date.getFullYear() * 12 + s.month;
    const cur = by.get(key);
    const pt = { key, m: s.month, year: s.date.getFullYear(), ...s.fico, projected: s.projected || s.fico.range };
    if (!cur || (cur.projected && !pt.projected)) by.set(key, pt);
  }
  const list = [...by.values()].sort((a, b) => a.key - b.key);
  const actual = list.filter(x => !x.projected);
  const last = actual[actual.length - 1] || null;
  if (!last) return { list, actual, last: null, forecast: [], delta: null, best: null, worst: null };
  const t = actual.slice(-6);
  let slope = 0;
  if (t.length >= 2) {
    const xs = t.map(x => x.key), ys = t.map(x => x.score), mx = mean(xs), my = mean(ys);
    slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / (sum(xs.map(x => (x - mx) ** 2)) || 1);
  }
  slope = clamp(slope, -6, 6);
  const wobble = clamp(std(t.map(x => x.score)) * 0.35, 3, 12);
  const forecast = [];
  let s = last.score;
  for (let k = 1; k <= 6; k++) {
    const key = last.key + k, sheet = list.find(x => x.key === key && x.range);
    s = clamp(s + slope * Math.pow(0.7, k - 1), 300, 850);
    if (sheet) { s = sheet.score; forecast.push({ key, m: key % 12, score: sheet.score, low: sheet.low, high: sheet.high, fromSheet: true }); continue; }
    const w = wobble + k * 1.5;
    forecast.push({ key, m: key % 12, score: s, low: clamp(Math.round(s - w), 300, 850), high: clamp(Math.round(s + w), 300, 850), fromSheet: false });
  }
  const prev = actual[actual.length - 2];
  return {
    list, actual, last, slope, forecast,
    delta: last.delta ?? (prev ? last.score - prev.score : null),
    best: actual.reduce((a, b) => (b.score > a.score ? b : a), actual[0]),
    worst: actual.reduce((a, b) => (b.score < a.score ? b : a), actual[0]),
  };
}

/* ---------- goals ---------- */
function buildGoals(M) {
  const g = [];
  const { left, sc, billsMonthly: bills, future, today } = M;
  const rate = M.saveRate;
  const target = M.saveTarget ? M.saveTarget / 12 : sc.mid * rate;
  g.push({
    id: 'save', cat: 'flow', icon: 'save',
    name: M.saveTarget ? `Save ${money(M.saveTarget)} a year` : `Save ${Math.round(rate * 100)}% of take-home`,
    big: money(left.mid), unit: '/ month', label: `Goal ${money(target)} a month`,
    progress: target > 0 ? left.mid / target : 0,
    state: left.mid >= target ? 'good' : left.mid >= target * 0.8 ? 'mid' : 'bad',
    word: left.mid >= target ? 'On track' : left.mid >= target * 0.8 ? 'Close' : 'Behind',
    note: left.mid >= target
      ? `${money(left.mid - target)} a month ahead at your Mid month. Low month: ${signed(left.low - target)}.`
      : `${money(target - left.mid)} a month short at your Mid month.`,
  });
  const ef = bills * 6, A = M.accounts;
  if (A) {
    const need = Math.max(0, ef - A.cash), mo = need > 0 && M.saveMonthly > 0 ? Math.ceil(need / M.saveMonthly) : 0;
    g.push({
      id: 'emergency', cat: 'cash', icon: 'shield',
      name: 'Emergency fund', big: money(A.cash), unit: `of ${money(ef)}`,
      label: `Cash across checking, savings${A.certBal ? ' and your certificate' : ''} · ${A.months.toFixed(1)} months of bills`,
      progress: ef ? clamp(A.cash / ef, 0, 1) : 0,
      state: A.cash >= ef ? 'good' : A.cash >= ef / 2 ? 'mid' : 'bad', word: A.cash >= ef ? 'Covered' : `${Math.round((A.cash / ef) * 100)}%`,
      note: A.cash >= ef ? `Six months of bills is ${money(ef)}; you’re ${money(A.cash - ef)} past it (statement of ${monthYear(A.asOf)}).` : `${money(need)} to go: about ${mo} months at ${money(M.saveMonthly)} a month.`,
    });
  }
  const efMonths = left.mid > 0 ? ef / left.mid : Infinity;
  if (!A) g.push({
    id: 'emergency', cat: 'flow', icon: 'shield',
    name: 'Emergency fund', big: money(ef), unit: '6 months of bills',
    label: isFinite(efMonths) ? `Reached in about ${Math.ceil(efMonths)} months` : 'Needs money left over each month',
    eta: isFinite(efMonths) ? addMonths(today, Math.ceil(efMonths)) : null,
    progress: isFinite(efMonths) ? clamp(6 / efMonths, 0, 1) : 0,
    state: isFinite(efMonths) ? (efMonths <= 12 ? 'good' : 'mid') : 'bad',
    word: isFinite(efMonths) ? (efMonths <= 12 ? 'Within a year' : 'Over a year') : 'Not yet',
    note: isFinite(efMonths) ? `Putting ${money(left.mid)} aside a month gets you there by ${monthYear(addMonths(today, Math.ceil(efMonths)))}.` : 'Bills take your whole Mid month right now.',
  });
  if (M.accounts?.loan?.payoff) {
    const L = M.accounts.loan;
    g.push({
      id: 'loan', cat: 'cash', icon: 'flag', name: `Pay off the ${L.name.replace(/\s*loan$/i, '')}`,
      big: money(L.balance), unit: 'left', label: `Paid ${money(L.paid)} of ${money(L.original)} · ${pct(L.apr, 2)} APR`,
      progress: L.original ? L.paid / L.original : 0, state: 'info', word: `Done ${monthYear(L.payoff.end)}`,
      note: L.extra[1] ? `${money(L.extra[1].extra)} more a month pays it off ${L.extra[1].sooner} months sooner and saves ${money(L.extra[1].saved)} in interest.` : '',
    });
  }
  if (M.util.value != null) {
    const goal = 0.1;
    g.push({
      id: 'util', cat: 'credit', icon: 'card',
      name: 'Keep cards under 10% used', big: pct(M.util.value, 1), unit: 'used now',
      label: `${money(M.util.balance)} of ${money(M.util.limit)} across ${M.cards.filter(c => !c.isNew).length} cards`,
      progress: clamp(1 - M.util.value / 0.3, 0, 1),
      state: M.util.value <= goal ? 'good' : M.util.value <= 0.3 ? 'mid' : 'bad',
      word: M.util.value <= goal ? 'On track' : M.util.value <= 0.3 ? 'Okay' : 'High',
      note: 'Under 10% is where scores do best; over 30% starts to pull them down.',
    });
  }
  if (M.fico.last) {
    const f = M.fico, hit = f.forecast.find(x => x.score >= 800);
    g.push({
      id: 'fico', cat: 'score', icon: 'score',
      name: 'Reach an 800 score', big: String(f.last.score), unit: scoreBand(f.last.score),
      label: hit ? `Trend reaches 800 around ${monthName(hit.m)}` : f.last.score >= 800 ? 'Already there' : 'Further out than 6 months on this trend',
      progress: clamp((f.last.score - 300) / 500, 0, 1),
      state: f.last.score >= 800 ? 'good' : hit ? 'mid' : 'info',
      word: f.last.score >= 800 ? 'Done' : hit ? 'In sight' : 'Building',
      note: `${800 - f.last.score > 0 ? 800 - f.last.score + ' points to go. ' : ''}Low utilization and on-time payments move it most.`,
    });
  }
  for (const s of M.sheetGoals) {
    const need = Math.max(0, s.target - s.saved), mo = left.mid > 0 ? need / left.mid : Infinity;
    g.push({
      id: 'sheet-' + s.name, cat: 'flow', icon: 'flag', name: s.name,
      big: money(s.saved), unit: `of ${money(s.target)}`,
      label: s.due ? `By ${monthYear(s.due)}` : isFinite(mo) ? `About ${Math.ceil(mo)} months at your Mid month` : '',
      progress: s.target ? s.saved / s.target : 0,
      state: s.saved >= s.target ? 'good' : 'info', word: s.saved >= s.target ? 'Done' : `${Math.round((s.saved / s.target) * 100)}%`,
      note: need > 0 ? `${money(need)} to go.` : 'Reached.',
    });
  }
  return g;
}

/* ---------- what to focus on over the next few months (short: a title, a target, one line) ---------- */
function buildFocus(M) {
  const O = M.outlook, F = [], next = O.ahead.slice(1), save = M.saveMonthly;
  if (!next.length || !M.jobs.length) return F;
  const last = next[next.length - 1].label;

  // the savings goal, month by month
  if (save > 0) {
    const short = next.filter(x => x.left < save);
    F.push({
      cat: 'flow', icon: 'save', tone: short.length ? 'mid' : 'good',
      title: `Set aside ${money(save)} a month`, target: money(save), when: 'Monthly',
      text: short.length ? `${short.map(x => x.label).join(' & ')} ${short.length === 1 ? 'looks' : 'look'} short; bank extra in the other months.` : `Each of the next ${next.length} months should cover it.`,
      open: 'flow',
    });
  }
  // what you really kept vs the plan (history)
  const K = M.kept;
  if (K?.ratio != null) {
    F.push({
      cat: 'flow', icon: 'trend', tone: K.ratio >= 0.9 ? 'good' : 'mid',
      title: `You kept ${pct(clamp(K.ratio, 0, 9))} of your plan this year`, target: signed(K.actual), when: `${K.months.length} months`,
      text: `Plan said ${signed(K.plan)} after bills; your accounts grew ${signed(K.actual)}.`,
      open: 'flow',
    });
  }
  // a month with an extra payday
  const extras = [];
  O.months.slice(1).forEach(x => M.jobs.forEach((j, ji) => { if (x.extra[ji]) extras.push({ x, j, ji }); }));
  if (extras.length) {
    const e = extras[0], r = O.rhythm[e.ji];
    F.push({
      cat: 'income', icon: 'pay', tone: e.x.k <= AHEAD ? 'good' : 'info',
      title: `${monthYear(e.x.date)}: a ${ordinal(e.x.counts[e.ji])} ${e.j.name} payday`, target: '≈ ' + money(r.mean), when: e.x.label,
      text: `Most months have ${r.usual}. Bank the extra one.`, open: 'income',
    });
  }
  // income vs your Mid month
  if (M.sc.mid && O.perHour) {
    const low = [...next].sort((a, b) => a.income - b.income)[0];
    if (low.income < M.sc.mid) {
      const hrs = Math.ceil((M.sc.mid - low.income) / O.perHour);
      F.push({
        cat: 'income', icon: 'income', tone: 'mid', title: `${low.label}: about ${hrs} more hours to reach your Mid month`, target: `+${hrs} hrs`, when: low.label,
        text: `Expected ${money(low.income)} vs ${money(M.sc.mid)}, at ${money(O.perHour, true)}/hr take-home.`, open: 'income',
      });
    }
  }
  // cash and the car loan (history)
  const A = M.accounts;
  if (A?.ahead.length) {
    const ef = M.billsMonthly * 6, end = A.ahead[A.ahead.length - 1];
    F.push({
      cat: 'cash', icon: 'shield', tone: A.cash >= ef ? 'good' : 'mid',
      title: `Cash near ${money(end.total)} by ${monthYear(end.date)}`, target: money(A.cash), when: `Now`,
      text: A.cash >= ef ? `Covers ${A.months.toFixed(1)} months of bills today.` : `${money(ef - A.cash)} short of 6 months of bills.`,
      open: 'accounts',
    });
    if (A.loan?.payoff) {
      const L = A.loan, x = L.extra[1];
      F.push({
        cat: 'cash', icon: 'flag', tone: 'info',
        title: `Car loan paid off ${monthYear(L.payoff.end)}`, target: x ? `+${money(x.extra)}/mo` : money(L.balance), when: x ? `${x.sooner} mo sooner` : 'Balance',
        text: x ? `Paying ${money(x.extra)} extra saves ${money(x.saved)} in interest.` : `${money(L.balance)} left.`, open: 'accounts',
      });
    }
  }
  // card balances when statements close
  const open = M.cards.filter(c => c.current);
  const lim = sum(open.map(c => (c.ahead[0]?.limit ?? c.current.limit) || 0));
  if (lim > 0) {
    const cap = lim * 0.1, nb = sum(open.map(c => c.ahead[0]?.balance || 0));
    F.push({
      cat: 'credit', icon: 'card', tone: nb <= cap ? 'good' : 'mid',
      title: `Keep statement balances under ${money(cap)}`, target: money(cap), when: 'Each close',
      text: `10% of your ${money(lim)} in limits. Next statements: about ${money(nb)}.`, open: 'score',
    });
  }
  // the credit score
  if (M.fico.last) {
    const f = M.fico, endKey = next[next.length - 1].year * 12 + next[next.length - 1].m;
    const at = f.forecast.filter(x => x.key <= endKey).pop() || f.forecast[0];
    if (at) F.push({
      cat: 'score', icon: 'score', tone: 'info',
      title: `Credit score ${Math.round(at.low)}⁠–⁠${Math.round(at.high)} by ${monthName(at.m)}`, target: String(Math.round(at.high)), when: monthName(at.m),
      text: 800 - f.last.score > 0 ? `${800 - f.last.score} points from 800.` : 'Already Exceptional.', open: 'score',
    });
  }
  return F;
}
