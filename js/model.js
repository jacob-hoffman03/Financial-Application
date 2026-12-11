/* Turns the parsed planner into what the screens show: monthly flow, scenarios, forecasts,
   goals and the short predictions on the home screen. Pure functions; no DOM. */
import { MONTHS, money, signed, pct, monthName, monthYear, signedInt } from './format.js';
const dateShortY = d => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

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

  /* ---- income by month (pay date), per job ---- */
  const months = MONTHS.map((label, m) => {
    const stubs = jobs.map(j => j.actual.filter(s => s.date.getFullYear() === year && s.date.getMonth() === m));
    const byJob = stubs.map(ss => r2(sum(ss.map(s => s.takeHome))));
    const all = stubs.flat();
    return {
      m, label, byJob, total: r2(sum(byJob)),
      checks: all.map(s => s.takeHome),
      hours: r2(sum(all.map(s => (s.hours || 0) + (s.otHours || 0)))),
      partial: m === thisMonth,
      future: m > thisMonth,
    };
  });
  const full = months.filter(x => x.total > 0 && !x.partial && !x.future);
  const recent6 = full.slice(-6), prev6 = full.slice(-12, -6);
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
  const futureGroups = p.bills.groups.filter(g => g.future);
  const future = p.bills.futureMonthly || 0;
  const left = { low: sc.low - bills, mid: sc.mid - bills, high: sc.high - bills };
  const withFuture = { low: left.low - future, mid: left.mid - future, high: left.high - future };

  /* ---- savings projection: what you'd set aside over the next 12 months ---- */
  const proj = Array.from({ length: 12 }, (_, i) => {
    const k = i + 1, d = addMonths(today, k);
    return { date: d, label: MONTHS[d.getMonth()], low: left.low * k, mid: left.mid * k, high: left.high * k, move: withFuture.mid * k };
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
  ytd.other = r2(Math.max(0, ytd.gross - ytd.tax - ytd.takeHome));
  // The sheet's running total can start above the first listed paycheck (pay from before the
  // rows begin). Count that too, so the year's gross matches the sheet.
  ytd.earlier = 0; ytd.earlierTax = 0;
  for (const j of jobs) {
    const a = j.actual.filter(s => s.date.getFullYear() === year), last = [...a].reverse().find(s => s.cum);
    if (!last) continue;
    const extra = last.cum.gross - sum(a.map(s => s.gross));
    if (extra > 1) {
      ytd.earlier += extra;
      const tx = (last.cum.tax || 0) - sum(a.map(s => s.tax));
      if (tx > 0 && tx < extra) ytd.earlierTax += tx;
    }
  }
  ytd.earlier = r2(ytd.earlier); ytd.earlierTax = r2(ytd.earlierTax);
  ytd.gross = r2(ytd.gross + ytd.earlier); ytd.tax = r2(ytd.tax + ytd.earlierTax);
  const taxes = { fed: 0, ss: 0, med: 0, state: 0, sdi: 0 };
  allActual.forEach(s => { if (s.taxes) for (const k in taxes) taxes[k] += s.taxes[k]; });

  const paydays = forecastPaydays(jobs, today);
  const H = p.history || { has: false, cards: [], bank: [], other: [], stubs: [], summary: [] };
  const cards = p.cards.map(c => creditCard(c, AHEAD, cardPast(c, H)));
  const fico = ficoSeries(p.cards, today);
  const live = cards.filter(c => c.current && !c.current.projected);
  const util = {
    balance: sum(live.map(c => c.current.balance)),
    limit: sum(live.map(c => c.current.limit)),
  };
  util.value = util.limit ? util.balance / util.limit : null;

  const M = {
    title: p.title, today, year, thisMonth, jobs, months, full, avgMonth,
    trend: recent6.length && prev6.length ? avgMonth - mean(prev6.map(x => x.total)) : null,
    sc, bills: p.bills, billsMonthly: bills, future, futureGroups, left, withFuture, proj,
    ytd, taxes, paydays, cards, fico, util,
    saveRate: p.bills.saveRate || 0.3,
    saveTarget: p.bills.saveTarget,
    sheetGoals: p.goals || [],
    history: H,
  };
  M.accounts = buildAccounts(H, bills);
  M.yearly = yearlyIncome(H, ytd, year);
  if (H.has) H.summaryText = (H.bank.length ? `since ${monthYear(H.bank[0].date)}, ` : '') + [H.cards.length && `${H.cards.length} card statements`, H.bank.length && `${new Set(H.bank.map(r => r.date.getFullYear() * 12 + r.date.getMonth())).size} months of bank statements`, H.stubs.length && `${H.stubs.length} paystubs`].filter(Boolean).join(', ');
  M.saveMonthly = M.saveTarget ? M.saveTarget / 12 : sc.mid * M.saveRate;
  M.outlook = buildOutlook(M);
  M.lmh = actualLMH(M);
  M.goals = buildGoals(M);
  M.focus = buildFocus(M);
  M.insights = buildInsights(M);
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
  const ahead = Array.from({ length: AHEAD }, (_, i) => {
    const k = i + 1, d = new Date(last.date.getFullYear(), last.date.getMonth() + k + 1, 0);
    return { date: d, label: MONTHS[d.getMonth()], total: r2(last.total + pace * k), lo: r2(last.total + pace * k - sd * Math.sqrt(k)), hi: r2(last.total + pace * k + sd * Math.sqrt(k)) };
  });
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
    pace, pace6: mean(c6), sd, ahead, change12: yearAgo ? r2(last.total - yearAgo.total) : null,
    months: bills > 0 ? last.total / bills : null, cert, loan,
  };
}
/* gross pay by year: W-2 totals from the history summary, plus this year from the paystubs */
function yearlyIncome(H, ytd, year) {
  const out = new Map();
  for (const r of H.summary || []) {
    if (/w-?2/i.test(r.section) && r.amount) out.set(r.year, { year: r.year, gross: r2((out.get(r.year)?.gross || 0) + r.amount), source: 'W-2', what: r.what });
  }
  if (ytd.gross) out.set(year, { year, gross: ytd.gross, source: 'paystubs' });
  return [...out.values()].sort((a, b) => a.year - b.year);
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
function buildOutlook(M) {
  const { jobs, today, billsMonthly: bills } = M;
  const R = jobs.map(rhythm);
  const start = addMonths(today, 0), end = addMonths(today, 13);
  const pays = [];
  jobs.forEach((j, ji) => {
    const r = R[ji];
    if (!r) return;
    j.stubs.filter(s => s.projected && s.date >= start && s.date < end).forEach(s => pays.push({ ji, date: s.date, v: s.takeHome, sd: 0, listed: true }));
    let d = new Date(j.stubs[j.stubs.length - 1].date);
    for (let g = 0; g < 120; g++) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + r.every);
      if (d >= end) break;
      if (d > today) pays.push({ ji, date: d, v: r.mean, sd: r.sd, listed: false });
    }
  });
  const months = [];
  let cum = 0, cumVar = 0;
  for (let k = 0; k <= 12; k++) {
    const d = addMonths(today, k), y = d.getFullYear(), m = d.getMonth();
    const inM = pays.filter(p => p.date.getFullYear() === y && p.date.getMonth() === m);
    const done = jobs.map(j => j.actual.filter(s => s.date.getFullYear() === y && s.date.getMonth() === m));
    const byJob = jobs.map((_, ji) => r2(sum(done[ji].map(s => s.takeHome)) + sum(inM.filter(p => p.ji === ji).map(p => p.v))));
    const counts = jobs.map((_, ji) => done[ji].length + inM.filter(p => p.ji === ji).length);
    const income = r2(sum(byJob)), sd = Math.sqrt(sum(inM.map(p => p.sd ** 2)));
    const left = r2(income - bills);
    cum += left; cumVar += sd ** 2;
    months.push({
      k, date: d, year: y, m, label: MONTHS[m], current: k === 0,
      sofar: k === 0 ? r2(sum(done.flat().map(s => s.takeHome))) : 0,
      income, lo: r2(Math.max(0, income - sd)), hi: r2(income + sd), byJob, counts,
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
    const items = j.stubs.filter(s => s.date > today).map(s => ({ job: j.name, date: s.date, amount: chk(s), tips: tip(s), takeHome: s.takeHome, lo: chk(s), hi: chk(s), listed: true, counted: !s.projected }));
    let d = new Date(j.stubs[j.stubs.length - 1].date);
    let guard = 0;
    while (items.length < 3 && guard++ < 60) {
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + every);
      if (d > today) items.push({ job: j.name, date: d, amount: amt, tips: tipAvg, takeHome: thAvg, lo: Math.max(0, amt - sd), hi: amt + sd, listed: false });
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
  const next = c.statements.find(s => s.projected) || null;
  let streak = 0;
  for (let i = act.length - 1; i >= 0; i--) {
    const s = act[i];
    if (s.balance <= Math.max(10, (s.limit || 0) * 0.01) || (s.payments || 0) >= (s.purchases || 0) - 0.5) streak++;
    else break;
  }
  const limitUps = [];
  for (let i = 1; i < c.statements.length; i++) {
    if ((c.statements[i].limit || 0) > (c.statements[i - 1].limit || 0)) limitUps.push(c.statements[i]);
  }
  const recent = act.slice(-3);
  const avgPurchases = mean(recent.map(s => s.purchases || 0));
  // the next statements: the ones planned in your sheet, then estimates from your last three
  const plan = c.statements.filter(s => s.projected).map(s => ({ ...s, planned: true }));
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
  const allPast = [...past, ...act];
  return {
    ...c, actual: act, current, next, streak, limitUps, avgPurchases, past,
    since: allPast[0]?.date || null, interestPaid: r2(sum(past.map(s => s.interest || 0))),
    interestByYear: past.reduce((o, s) => { const y = s.date.getFullYear(); o[y] = r2((o[y] || 0) + (s.interest || 0)); return o; }, {}),
    ahead: [...plan, ...est].slice(0, Math.max(ahead, plan.length)),
    isNew: act.length === 0,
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
    name: `Save ${Math.round(rate * 100)}% of take-home`,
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
  if (future > 0) {
    const name = M.futureGroups.map(x => x.name).join(' & ');
    const w = M.withFuture;
    const lv = w.low >= 0 ? 'low' : w.mid >= 0 ? 'mid' : w.high >= 0 ? 'high' : null;
    g.push({
      id: 'move', cat: 'bills', icon: 'home',
      name: `${name} plan`, big: money(bills + future), unit: 'bills / month',
      label: `${money(future)} a month on top of today's bills`,
      progress: sc.mid > 0 ? clamp(sc.mid / (bills + future), 0, 1) : 0,
      state: lv === 'low' || lv === 'mid' ? 'good' : lv === 'high' ? 'mid' : 'bad',
      word: lv === 'low' ? 'Fits any month' : lv === 'mid' ? 'Fits a Mid month' : lv === 'high' ? 'High months only' : 'Not yet',
      note: lv === 'mid' || lv === 'low'
        ? `You'd keep ${signed(w.mid)} a month at Mid.`
        : `At Mid you'd be ${signed(w.mid)} a month${lv === 'high' ? `; a High month leaves ${signed(w.high)}` : ''}. You'd need ${money(-w.mid)} more a month.`,
    });
  }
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

/* ---------- what to focus on over the next few months ---------- */
function buildFocus(M) {
  const O = M.outlook, F = [], next = O.ahead.slice(1), save = M.saveMonthly;
  if (!next.length || !M.jobs.length) return F;
  const last = next[next.length - 1].label;

  // 1. the savings goal, month by month
  if (save > 0) {
    const short = next.filter(x => x.left < save);
    F.push({
      cat: 'flow', icon: 'save', tone: short.length ? 'mid' : 'good',
      title: `Put ${money(save)} aside each month`, target: money(save), when: 'Monthly',
      text: `Expected after bills: ${next.map(x => `${x.label} ${signed(x.left)}`).join(' · ')}. `
        + (short.length ? `${short.map(x => x.label).join(' & ')} ${short.length === 1 ? 'comes' : 'come'} up short, so bank extra in the others.` : `Each one covers it, with at least ${money(Math.min(...next.map(x => x.left)) - save)} spare.`),
      open: 'flow',
    });
  }
  // 2. months with an extra payday
  const extras = [];
  O.months.slice(1).forEach(x => M.jobs.forEach((j, ji) => { if (x.extra[ji]) extras.push({ x, j, ji }); }));
  const soon = extras.filter(e => e.x.k <= AHEAD);
  if (soon.length) {
    const e = soon[0], r = O.rhythm[e.ji];
    F.push({
      cat: 'income', icon: 'pay', tone: 'good',
      title: `${e.x.label} has a ${ordinal(e.x.counts[e.ji])} ${e.j.name} payday`, target: '≈ ' + money(r.mean), when: e.x.label,
      text: `Most months have ${r.usual}. Banking the extra ≈ ${money(r.mean)} puts you ahead without changing anything else.`
        + (soon.length > 1 ? ` Also: ${soon.slice(1).map(o => `${o.x.label} (${o.j.name})`).join(', ')}.` : ''),
      open: 'income',
    });
  } else if (extras.length) {
    const e = extras[0];
    F.push({ cat: 'income', icon: 'pay', tone: 'info', title: `Next extra payday: ${monthYear(e.x.date)}`, target: '≈ ' + money(O.rhythm[e.ji].mean), when: e.x.label, text: `${e.j.name} pays ${e.x.counts[e.ji]} times that month. Plan to bank it.`, open: 'income' });
  }
  // 3. income vs your Mid month
  if (M.sc.mid) {
    const low = [...next].sort((a, b) => a.income - b.income)[0];
    if (low.income < M.sc.mid && O.perHour) {
      const hrs = Math.ceil((M.sc.mid - low.income) / O.perHour);
      F.push({
        cat: 'income', icon: 'income', tone: 'mid', title: `${low.label}: about ${hrs} more hours reaches your Mid month`, target: `+${hrs} hrs`, when: low.label,
        text: `Expected ${money(low.income)} against your Mid month of ${money(M.sc.mid)}, at ${money(O.perHour, true)}/hr take-home.`, open: 'income',
      });
    } else {
      F.push({
        cat: 'income', icon: 'income', tone: 'good', title: `On pace for your Mid month through ${last}`, target: money(M.sc.mid), when: `Through ${last}`,
        text: `Expected ${next.map(x => `${x.label} ${money(x.income)}`).join(' · ')}.`, open: 'income',
      });
    }
  }
  // 4. card balances when statements close
  const open = M.cards.filter(c => c.current);
  const lim = sum(open.map(c => (c.ahead[0]?.limit ?? c.current.limit) || 0));
  if (lim > 0) {
    const cap = lim * 0.1, nxt = open.map(c => c.ahead[0]).filter(Boolean), nb = sum(nxt.map(s => s.balance || 0));
    const per = open.filter(c => !c.isNew).map(c => {
      const g = c.goalUtil ?? 0.1, l = c.ahead[0]?.limit ?? c.current.limit;
      return `${c.name.replace(/\s+credit$/i, '')} ${g > 0 ? `under ${money(l * g, l * g < 100)}` : '$0'}`;
    });
    F.push({
      cat: 'credit', icon: 'card', tone: nb <= cap ? 'good' : 'mid',
      title: `Keep statement balances under ${money(cap)} in total`, target: money(cap), when: 'Each close',
      text: `That's 10% of your ${money(lim)} in limits. Your goals: ${per.join(', ')}. Next statements ${nxt.some(s => s.planned) ? 'planned' : 'expected'} at ${money(nb)} (${pct(nb / lim, 1)}).`,
      open: 'score',
    });
  }
  // 5. the credit score
  if (M.fico.last) {
    const f = M.fico, endKey = next[next.length - 1].year * 12 + next[next.length - 1].m;
    const at = f.forecast.filter(x => x.key <= endKey).pop() || f.forecast[0];
    if (at) {
      const to800 = 800 - f.last.score;
      F.push({
        cat: 'score', icon: 'score', tone: 'info',
        title: `Credit score: ${Math.round(at.low)}\u2060–\u2060${Math.round(at.high)} by ${monthName(at.m)}`, target: String(Math.round(at.high)), when: monthName(at.m),
        text: to800 > 0 ? `${to800} points from 800 (Exceptional). Low balances when statements close and paying in full move it most.` : 'Already Exceptional. Keep balances low to hold it.',
        open: 'score',
      });
    }
  }
  // 6. cash on hand and the car loan, from the history sheet
  const A = M.accounts;
  if (A) {
    const ef = M.billsMonthly * 6, end = A.ahead[A.ahead.length - 1];
    F.push({
      cat: 'cash', icon: 'shield', tone: A.cash >= ef ? 'good' : 'mid',
      title: A.cash >= ef ? `Cash covers ${A.months.toFixed(1)} months of bills` : `Build cash to ${money(ef)}`, target: money(A.cash), when: `As of ${MONTHS[A.asOf.getMonth()]}`,
      text: `${A.cert ? `${money(A.cert.balance)} of it is in a certificate${A.cert.matures ? ` until ${dateShortY(A.cert.matures)}` : ''}. ` : ''}At your 12-month pace (${signed(A.pace)} a month) you’d be near ${money(end.total)} by ${end.label}.`,
      open: 'accounts',
    });
    if (A.loan?.payoff) {
      const L = A.loan, x = L.extra[1];
      F.push({
        cat: 'cash', icon: 'flag', tone: 'info',
        title: `Car loan: done ${monthYear(L.payoff.end)} at ${money(L.payment, true)}`, target: x ? `+${money(x.extra)}/mo` : money(L.balance), when: x ? `${x.sooner} mo sooner` : 'Balance',
        text: `${money(L.balance)} left at ${pct(L.apr, 2)}, about ${money(L.payoff.interest)} interest to go.${x ? ` Adding ${money(x.extra)} a month saves ${money(x.saved)} and finishes ${monthYear(x.end)}.` : ''}`,
        open: 'accounts',
      });
    }
  }
  // 7. a future plan (e.g. moving) tried against the coming months
  if (M.future > 0) {
    const name = M.futureGroups.map(x => x.name).join(' & '), fits = next.filter(x => x.left - M.future >= 0);
    F.push({
      cat: 'bills', icon: 'home', tone: fits.length === next.length ? 'good' : fits.length ? 'mid' : 'bad',
      title: `${name} plan: ${fits.length} of the next ${next.length} months cover it`, target: money(M.future), when: `Through ${last}`,
      text: `It adds ${money(M.future)} a month. After it: ${next.map(x => `${x.label} ${signed(x.left - M.future)}`).join(' · ')}. Setting that amount aside now is a test run.`,
      open: 'bills',
    });
  }
  return F;
}

/* ---------- home-screen predictions ---------- */
function buildInsights(M) {
  const out = [];
  const L = M.left;
  out.push({
    cat: 'flow', icon: 'trend', tone: L.mid >= 0 ? 'good' : 'bad',
    title: L.mid >= 0 ? `${money(L.mid * 12)} set aside in 12 months` : `${money(-L.mid)} a month short`,
    text: `At your Mid month of ${money(M.sc.mid)}. Low ${signed(L.low * 12)} · High ${signed(L.high * 12)}.`,
    open: 'flow',
  });
  if (M.future > 0) {
    const w = M.withFuture, name = M.futureGroups.map(x => x.name).join(' & ');
    out.push({
      cat: 'bills', icon: 'home', tone: w.mid >= 0 ? 'good' : w.high >= 0 ? 'mid' : 'bad',
      title: w.mid >= 0 ? `The ${name} plan fits a Mid month` : `The ${name} plan needs ${money(-w.mid)} more a month`,
      text: `Bills would be ${money(M.billsMonthly + M.future)} a month. ${w.mid >= 0 ? `You'd keep ${signed(w.mid)}.` : w.high >= 0 ? `A High month covers it (${signed(w.high)}).` : `Even a High month leaves ${signed(w.high)}.`}`,
      open: 'bills',
    });
  }
  if (M.fico.last) {
    const f = M.fico.forecast[0];
    out.push({
      cat: 'score', icon: 'score', tone: 'info',
      title: `Credit score heading to ${f.fromSheet || f.low !== f.high ? `${Math.round(f.low)}\u2060–\u2060${Math.round(f.high)}` : Math.round(f.score)}`,
      text: `${M.fico.last.score} now (${signedInt(M.fico.delta)} last month) · ${scoreBand(M.fico.last.score)}.`,
      open: 'score',
    });
  }
  // this month so far, plus the checks still coming before it ends
  const cur = M.months.find(x => x.partial);
  if (cur && M.billsMonthly > 0) {
    const ahead = M.paydays.filter(p => !p.counted && p.date.getFullYear() === M.today.getFullYear() && p.date.getMonth() === cur.m && p.date >= M.today);
    const coming = ahead.reduce((t, p) => t + p.takeHome, 0), end = cur.total + coming - M.billsMonthly;
    out.push({
      cat: 'income', icon: 'pay', tone: end >= 0 ? 'good' : 'bad',
      title: `${MONTHS[cur.m]} should end ${end >= 0 ? `${signed(end)} after bills` : `${money(-end)} short of bills`}`,
      text: `${money(cur.total)} in your sheet so far${ahead.length ? ` + ${money(coming)} from ${ahead.length} more paycheck${ahead.length === 1 ? '' : 's'} and tips` : ''} − ${money(M.billsMonthly)} bills.`,
      open: 'income',
    });
  }
  const items = M.bills.groups.filter(g => !g.future).flatMap(g => g.items).filter(i => i.amount > 0);
  const big = [...items].sort((a, b) => b.amount - a.amount)[0];
  if (big && M.billsMonthly > 0) {
    out.push({
      cat: 'bills', icon: 'bill', tone: 'info',
      title: `${big.name} is ${pct(big.amount / M.billsMonthly)} of your bills`,
      text: `${money(big.amount, true)} a month${big.card ? ' on ' + big.card : ''}.`,
      open: 'bills',
    });
  }
  return out;
}
