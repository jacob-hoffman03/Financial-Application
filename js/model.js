/* Turns the parsed planner into what the screens show: monthly flow, scenarios, forecasts,
   goals and the short predictions on the home screen. Pure functions; no DOM. */
import { MONTHS, money, signed, pct, monthName, monthYear, signedInt } from './format.js';

/* one color per category, the way the Health page colors heart, activity and sleep */
export const CAT = {
  flow: '#2ecc8f',
  income: '#3b82f6',
  bills: '#e8912a',
  score: '#e0245e',
  credit: '#8b6cf6',
};

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const mean = a => (a.length ? sum(a) / a.length : 0);
const std = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) ** 2)) / (a.length - 1)); };
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r2 = v => Math.round(v * 100) / 100;
export const addMonths = (d, k) => new Date(d.getFullYear(), d.getMonth() + k, 1);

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
  const cards = p.cards.map(c => creditCard(c));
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
  };
  M.goals = buildGoals(M);
  M.insights = buildInsights(M);
  return M;
}

function commonYear(jobs) {
  const c = {};
  jobs.forEach(j => j.stubs.forEach(s => { const y = s.date.getFullYear(); c[y] = (c[y] || 0) + 1; }));
  const ys = Object.keys(c);
  return ys.length ? +ys.sort((a, b) => c[b] - c[a])[0] : null;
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

function creditCard(c) {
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
  return {
    ...c, actual: act, current, next, streak, limitUps,
    avgPurchases: mean(recent.map(s => s.purchases || 0)),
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
  const ef = bills * 6, efMonths = left.mid > 0 ? ef / left.mid : Infinity;
  g.push({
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
