/* Month by month, finished months only. Live numbers are too scattered across accounts to trust
   mid-month, so a month counts once it's over: what came in, what went out, what you kept, and a
   score against the save goal. Pure functions; no DOM. */
import { MONTHS, money, signed } from './format.js?v=4.0.0';

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const mean = a => (a.length ? sum(a) / a.length : 0);
const r2 = v => Math.round(v * 100) / 100;
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthFull = m => FULL[((m % 12) + 12) % 12];

/* the monthly save goal: your sheet's own savings goal, else the plan's safe-to-save amount */
export function saveGoal(M) { return M.saveMonthly > 0 ? M.saveMonthly : M.save && M.save.safe > 0 ? M.save.safe : 0; }

export const MEDALS = [
  { id: 'goal', name: 'Goal', icon: 'flag', what: 'Saved the monthly goal' },
  { id: 'covered', name: 'Covered', icon: 'shield', what: 'Pay covered bills and spending' },
  { id: 'lean', name: 'Lean', icon: 'card', what: 'Card spending at or under your usual' },
];

/* every month of the sheet's year: done (finished, with data), current (still running) or future */
export function monthRecords(M, today = new Date()) {
  const y = M.year, goal = saveGoal(M), bills = M.billsMonthly || 0;
  const cardBills = M.save?.cardBills || 0, usualSpend = M.save ? M.save.spend : null;
  const spendBy = new Map((M.spend?.list || []).map(x => [x.key, x.total]));
  const keptBy = new Map((M.kept?.series || []).map(x => [x.key, x.change]));
  const tipsBy = Array(12).fill(0);
  for (const j of M.jobs) for (const s of j.actual || []) if (s.date.getFullYear() === y) tipsBy[s.date.getMonth()] += s.tips || 0;
  const curKey = today.getFullYear() * 12 + today.getMonth();

  const out = M.months.map((mo, m) => {
    const key = y * 12 + m;
    const status = key < curKey ? (mo.total > 0 ? 'done' : 'empty') : key === curKey ? 'current' : 'future';
    const r = { m, key, year: y, label: MONTHS[m], name: monthFull(m), status, goal };
    if (status !== 'done') return r;
    const cardTotal = spendBy.get(key);
    r.income = r2(mo.total);
    r.tips = r2(tipsBy[m]);
    r.bills = r2(bills);
    r.spend = cardTotal != null ? r2(Math.max(0, cardTotal - cardBills)) : usualSpend != null ? r2(usualSpend) : 0;
    r.spendEstimated = cardTotal == null;
    r.out = r2(r.bills + r.spend);
    const kept = keptBy.get(key);
    // what you saved: the change in your accounts when the history sheet has it, else in − out
    r.saved = kept != null ? r2(kept) : r2(r.income - r.out);
    r.source = kept != null ? 'accounts' : 'estimate';
    r.pct = goal > 0 ? r.saved / goal : r.saved > 0 ? 1 : 0;
    r.score = Math.max(0, Math.min(100, Math.round(r.pct * 100)));
    r.medals = {
      goal: goal > 0 ? r.saved >= goal : r.saved > 0,
      covered: r.income >= r.out,
      lean: usualSpend == null ? r.spend <= r.income * 0.3 : r.spend <= usualSpend * 1.02,
    };
    r.medalCount = Object.values(r.medals).filter(Boolean).length;
    return r;
  });

  const done = out.filter(r => r.status === 'done');
  const avg = done.length ? { income: mean(done.map(r => r.income)), spend: mean(done.map(r => r.spend)), saved: mean(done.map(r => r.saved)), tips: mean(done.map(r => r.tips)) } : null;
  done.forEach((r, i) => {
    r.prev = done[i - 1] || null;
    r.delta = r.prev ? r2(r.saved - r.prev.saved) : null;
  });
  return { list: out, done, avg, goal, last: done[done.length - 1] || null, year: y, ytdSaved: r2(sum(done.map(r => r.saved))), avgScore: done.length ? Math.round(mean(done.map(r => r.score))) : null };
}

export function scoreWord(s) {
  if (s == null) return '';
  if (s >= 100) return 'Goal hit';
  if (s >= 75) return 'Close';
  if (s >= 40) return 'Partway';
  if (s > 0) return 'Behind';
  return 'Missed';
}

/* gained or lost against the month before, why, and what to work on */
export function insights(R, r) {
  if (!r || r.status !== 'done') return null;
  const A = R.avg, P = r.prev;
  const why = [], fix = [];
  if (P) {
    const di = r2(r.income - P.income), ds = r2(r.spend - P.spend), dt = r2(r.tips - P.tips);
    if (Math.abs(di) >= 25) why.push({ up: di > 0, t: `Pay ${di > 0 ? 'up' : 'down'} ${money(Math.abs(di))}`, s: `${money(r.income)} in ${r.label}, ${money(P.income)} in ${P.label}${Math.abs(dt) >= 25 ? ` · tips ${signed(dt)}` : ''}` });
    if (Math.abs(ds) >= 25) why.push({ up: ds < 0, t: `Card spending ${ds > 0 ? 'up' : 'down'} ${money(Math.abs(ds))}`, s: `${money(r.spend)} beyond bills, ${money(P.spend)} the month before` });
  }
  if (A) {
    if (r.spend > A.spend + 25) fix.push({ t: `Bring spending back to ${money(A.spend)}`, s: `${r.label} ran ${money(r.spend - A.spend)} over your average month. That's ${money((r.spend - A.spend) * 12)} a year.` });
    if (r.income < A.income - 50) fix.push({ t: 'Pick up a shift in slow months', s: `Pay was ${money(A.income - r.income)} under your average. One more shift closes part of it.` });
  }
  if (r.saved < r.goal) fix.push({ t: `Move ${money(r.goal / 2)} each payday`, s: `Two paydays of ${money(r.goal / 2)} reach the ${money(r.goal)} goal before you can spend it.` });
  if (!fix.length) fix.push({ t: 'Keep the same plan', s: `${r.label} beat the goal by ${money(r.saved - r.goal)}. Sweep the extra into savings.` });
  return {
    gained: r.delta == null ? null : r.delta >= 0,
    delta: r.delta,
    vsAvg: A ? r2(r.saved - A.saved) : null,
    why, fix,
  };
}

/* every finished month as CSV, for the Profile export */
export function monthsCsv(R) {
  return ['month,take_home,tips,bills,card_spending,saved,saved_from,goal,score,medal_goal,medal_covered,medal_lean',
    ...R.done.map(r => [`${r.year}-${String(r.m + 1).padStart(2, '0')}`, r.income, r.tips, r.bills, r.spend, r.saved, r.source, Math.round(r.goal * 100) / 100, r.score, +r.medals.goal, +r.medals.covered, +r.medals.lean].join(','))].join('\n');
}
