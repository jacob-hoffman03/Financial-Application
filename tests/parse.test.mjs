import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { demoSheets } from '../js/demo.js';
import { parsePlanner, parseShifts, parseFico, tipValue, moneyIn, num } from '../js/parse.js';
import { build } from '../js/model.js';
import { buildAll, UI_RULES } from '../js/plan.js';

const TODAY = new Date(2026, 11, 10);
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('cell readers', () => {
  close(moneyIn('$1,234.50'), 1234.5);
  close(moneyIn('-$1,234.50'), -1234.5);
  close(moneyIn('($42.00)'), -42);
  assert.equal(moneyIn('Total'), null);
  close(num('18.30%'), 0.183, 1e-9);
  close(tipValue('3x $236.30'), 708.9);
  close(tipValue('$608.00'), 608);
  assert.deepEqual(
    { s: parseFico('766 (1/31) +0').score, d: parseFico('766 (1/31) +0').delta },
    { s: 766, d: 0 },
  );
  const r = parseFico('785-790');
  assert.equal(r.range, true);
  assert.equal(r.low, 785);
  assert.equal(r.high, 790);
});

test('demo planner parses into bills, cards and jobs', () => {
  const p = parsePlanner(demoSheets(TODAY), { today: TODAY });
  assert.deepEqual(p.bills.groups.map(g => g.name), ['Car', 'House', 'Lifestyle']);
  assert.equal(p.bills.groups.find(g => g.name === 'House').future, true);
  assert.ok(p.bills.monthly > 0);
  // the Net Bills figure is the sum of the groups in use today
  const live = p.bills.groups.filter(g => !g.future).flatMap(g => g.items).reduce((s, i) => s + i.amount, 0);
  close(p.bills.monthly, live, 0.05);

  assert.equal(p.cards.length, 3);
  for (const c of p.cards) {
    assert.ok(c.statements.length >= 1 && c.statements.length <= 12);
    for (const s of c.statements) {
      close(s.available, s.limit - s.balance);
      close(s.util, s.balance / s.limit, 1e-4); // the sheet rounds to 2 decimals of a percent
    }
  }

  assert.deepEqual(p.jobs.map(j => j.name), ['Harbor House', 'Copper Kettle']);
  for (const j of p.jobs) {
    assert.ok(j.rate > 0 && j.otRate > j.rate);
    for (const s of j.stubs) {
      close(s.takeHome, s.check + (s.kept || 0));
      close(s.takeHome, s.afterTax, 0.02);   // check + tips paid = gross − tax
      assert.ok(s.taxes, 'tax breakdown found');
      close(Object.values(s.taxes).reduce((a, b) => a + b, 0), s.tax, 0.06);
      assert.equal(s.projected, s.date > TODAY);
    }
  }
});

test('merged / blank cells do not change the result', () => {
  const raw = demoSheets(TODAY);
  let k = 0;
  const holey = {
    ...raw,
    // (the shift log is a plain grid read by column, like a bank export, so it stays as it is)
    sheets: raw.sheets.map(s => (/shift/i.test(s.name) ? s : {
      ...s,
      values: s.values.flatMap(row => {
        const r = [];
        for (const c of row) { if (k++ % 3 === 0) r.push(''); r.push(c); if (k % 5 === 0) r.push('', ''); }
        return k % 7 === 0 ? [r, ['', '', '']] : [r];
      }),
    })),
  };
  const a = parsePlanner(raw, { today: TODAY });
  const b = parsePlanner(holey, { today: TODAY });
  assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)));
});

test('sheet order and extra tabs do not matter', () => {
  const raw = demoSheets(TODAY);
  const shuffled = { ...raw, sheets: [{ name: 'Notes', values: [['hello']] }, ...raw.sheets.slice().reverse()] };
  assert.deepEqual(
    JSON.parse(JSON.stringify(parsePlanner(shuffled, { today: TODAY }))),
    JSON.parse(JSON.stringify(parsePlanner(raw, { today: TODAY }))),
  );
});

test('an empty or unrelated sheet still builds a model', () => {
  for (const input of [{}, { sheets: [] }, { sheets: [{ name: 'Sheet1', values: [['a', 'b'], ['1', '2']] }] }]) {
    const M = build(parsePlanner(input, { today: TODAY }), TODAY);
    assert.ok(Array.isArray(M.goals));
    assert.equal(M.thisMonth, null);
  }
});

test('model: scenarios, forecast, paydays and goals', () => {
  const M = build(parsePlanner(demoSheets(TODAY), { today: TODAY }), TODAY);
  assert.ok(M.sc.low <= M.sc.mid && M.sc.mid <= M.sc.high);
  close(M.left.mid, M.sc.mid - M.billsMonthly);
  assert.equal(M.proj.length, 12);
  assert.ok(M.proj.at(-1).high >= M.proj.at(-1).low);
  assert.ok(M.paydays.length >= 2);
  assert.ok(M.paydays.every(p => p.date >= new Date(2026, 11, 10)));
  assert.ok(M.paydays.every((p, i, a) => i === 0 || a[i - 1].date <= p.date));
  assert.equal(M.fico.forecast.length, 6);
  assert.ok(M.fico.forecast.every(f => f.score >= 300 && f.score <= 850));
  assert.ok(M.util.value >= 0 && M.util.value < 1);
  for (const id of ['save', 'emergency', 'util', 'fico']) assert.ok(M.goals.some(g => g.id === id), id);
  for (const g of M.goals) assert.ok(Number.isFinite(g.progress) && g.progress >= 0, `${g.id} progress ${g.progress}`);
  assert.ok(M.focus.length > 0);
});

// Optional: run against a private export of your own sheet, kept outside the repo.
//   STACK_FIXTURE=/path/to/planner.json npm test
const FIX = process.env.STACK_FIXTURE;
test('private fixture (STACK_FIXTURE)', { skip: !FIX || !existsSync(FIX) }, () => {
  const raw = JSON.parse(readFileSync(FIX, 'utf8'));
  const p = parsePlanner(raw, { today: TODAY });
  assert.ok(p.bills.monthly > 0, 'found Net Bills');
  assert.ok(p.cards.length > 0, 'found statements');
  assert.ok(p.jobs.length > 0, 'found paystubs');
  const M = build(p, TODAY);
  assert.ok(M.goals.length >= 4);
  for (const g of M.goals) assert.ok(Number.isFinite(g.progress), g.id);
});

test('sheet title loses leading stars and spaces', () => {
  assert.equal(parsePlanner({ title: '★ 026 Planner ', sheets: [] }).title, '026 Planner');
  assert.equal(parsePlanner({ sheets: [] }).title, 'Planner');
});

test('a merged Card cell covers the bills under it', () => {
  const p = parsePlanner({ sheets: [{ name: 'Bills', values: [
    ['Bills (/m)', 'Fun', 'Phone', '$50.00', '$600.00', 'Blue Card'],
    ['', '', 'Gym', '$30.00', '$360.00', ''],
    ['', '', 'Music', '$10.00', '$120.00', ''],
    ['', 'Total (Fun)', '$90.00/m'],
    ['Net Bills', '$90.00', '$1,080.00'],
  ] }] });
  assert.deepEqual(p.bills.groups[0].items.map(i => i.card), ['Blue Card', 'Blue Card', 'Blue Card']);
});

test('year-to-date gross includes pay before the first listed check', () => {
  const raw = demoSheets(TODAY);
  const M0 = build(parsePlanner(raw, { today: TODAY }), TODAY);
  const p = parsePlanner(raw, { today: TODAY });
  const j = p.jobs[0], add = 500;
  for (const s of j.stubs) if (s.cum) s.cum = { ...s.cum, gross: s.cum.gross + add, tax: s.cum.tax + 50 };
  const M = build(p, TODAY);
  close(M.ytd.earlier, add);
  close(M.ytd.gross, M0.ytd.gross + add);
  close(M.ytd.tax, M0.ytd.tax + 50);
});

test('outlook: this month plus 12, payday counts, focus targets and actual Low/Mid/High', () => {
  const M = build(parsePlanner(demoSheets(TODAY), { today: TODAY }), TODAY);
  const O = M.outlook;
  assert.equal(O.months.length, 13);
  assert.equal(O.ahead.length, 4);
  for (const x of O.months) {
    assert.ok(x.lo <= x.income + 0.01 && x.income <= x.hi + 0.01);
    close(x.left, x.income - M.billsMonthly);
    assert.ok(x.counts.every(c => c >= 1 && c <= 3), 'biweekly jobs pay 1 to 3 times a month');
  }
  close(O.months[12].cum, O.months.reduce((t, x) => t + x.left, 0));
  assert.ok(M.focus.length >= 3 && M.focus.every(f => f.title && f.target && f.open));
  for (const x of M.lmh) assert.ok(x.per.low <= x.per.mid && x.per.mid <= x.per.high && x.month.mid === Math.round(x.per.mid * x.usual * 100) / 100);
  for (const c of M.cards.filter(c => !c.isNew)) assert.ok(c.ahead.length >= 3 && c.ahead.every(s => s.projected));
});

test('statements keep the sheet’s own Available and Utilization', () => {
  const p = parsePlanner({ sheets: [{ name: 'Statements', values: [
    ['Blue Credit Statement', 'Period ( 2026 )', 'Blue Credit (G/1%)'],
    ['Limit', 'Purchases (-)', 'Payments (+)', 'Statement', 'Available', 'Utilization (%)', 'FICO'],
    ['Jan 08', '$1,000.00', '$100.00', '$50.00', '$93.58', '$906.00', '9.40%', '700'],
    ['Feb 08', '$1,000.00', '$100.00', '$50.00', '$50.00', '$2,000.00', '5.00%', '700'],
  ] }] }, { today: TODAY });
  const [a, b] = p.cards[0].statements;
  assert.equal(a.available, 906); close(a.util, 0.094);
  assert.equal(b.available, 950); close(b.util, 0.05); assert.ok(b.availNote);
});

test('History tabs never replace the planner’s own tabs', () => {
  const raw = demoSheets(TODAY);
  const base = parsePlanner(raw, { today: TODAY });
  const withHist = parsePlanner({ ...raw, sheets: [
    { name: 'History · Card statements', values: [['source_file', 'account_type'], ['x', 'credit_card']] },
    { name: 'History · Paystubs', values: [['source_file', 'job'], ['x', 'Somewhere']] },
    ...raw.sheets] }, { today: TODAY });
  assert.equal(withHist.cards.length, base.cards.length);
  assert.equal(withHist.jobs.length, base.jobs.length);
});

test('History sheet: tabs read by header, cash by month, loan payoff, earlier card statements', () => {
  const raw = demoSheets(TODAY);
  const hist = [
    { name: 'History · Bank accounts', values: [
      ['Month ending', 'Type', 'Account (as printed)', 'Share / last 4', 'Beginning balance', 'Ending balance', 'Change', 'Dividends', 'Fees', 'Notes', 'Source file'],
      ['2026-09-30', 'Checking', 'Checking', '70', '100.00', '1,000.00', '', '', '', '', ''],
      ['2026-09-30', 'Savings', 'Savings', '01', '0.00', '500.00', '', '0.10', '', '', ''],
      ['10/31/2026', 'Checking', 'Checking', '70', '1,000.00', '1,200.00', '', '', '', '', ''],
      ['10/31/2026', 'Savings', 'Savings', '01', '500.00', '600.00', '', '', '', '', ''],
      ['', '', '', '', '', '', '', '', '', '', ''],
    ] },
    { name: 'History · Loans & certificates', values: [
      ['Month ending', 'Account (as printed)', 'ID', 'Beginning balance', 'Payments', 'Interest', 'Ending balance', 'APR %', 'Dividends', 'Notes', 'Source file'],
      ['2026-10-31', 'Car Loan', '01', '10,000.00', '500.00', '50.00', '9,550.00', '6.00', '', 'new loan balance 12000.00', ''],
      ['2026-10-31', '6-Month Cert', '40', '1,000.00', '', '', '1,003.00', '', '3.00', 'dividend rate 3.600%; matures 02/20/27', ''],
    ] },
    { name: 'History · Credit cards', values: [
      ['Card', 'Statement closes', 'Credit limit', 'Previous balance', 'Purchases', 'Installment plans bought', 'Payments & credits', 'Interest', 'Fees', 'Statement balance', 'Balance incl. installments', 'Utilization'],
      ['Blue Credit', '2025-06-08', '1,000.00', '0.00', '300.00', '', '0.00', '12.50', '', '312.50', '', ''],
    ] },
  ];
  const p = parsePlanner({ ...raw, sheets: [...raw.sheets, ...hist] }, { today: TODAY });
  assert.equal(p.history.bank.length, 4);
  assert.equal(p.history.other[1].matures.getMonth(), 1);
  close(p.history.other[1].rate, 0.036, 1e-6);
  const M = build(p, TODAY);
  const A = M.accounts;
  close(A.cash, 1200 + 600 + 1003); close(A.checking, 1200); close(A.certBal, 1003);
  assert.equal(A.series.length, 2); close(A.pace, 2803 - 1500);
  // the forecast runs from the month after the last statement through the outlook's months
  assert.equal(A.future[0].key, 2026 * 12 + 10);
  const endA = A.ahead[A.ahead.length - 1], endO = M.outlook.ahead[M.outlook.ahead.length - 1];
  assert.equal(endA.key, endO.year * 12 + endO.m);
  assert.ok(A.future.every(x => x.lo <= x.total && x.total <= x.hi));
  assert.ok(M.thisMonth && M.thisMonth.income >= M.thisMonth.sofar);
  const L = A.loan;
  close(L.balance, 9550); close(L.original, 12000); close(L.paid, 2450); assert.equal(L.payment, 500);
  assert.ok(L.payoff.months >= 20 && L.payoff.months <= 21, String(L.payoff.months));
  assert.ok(L.extra.every(x => x.sooner > 0 && x.saved > 0));
  assert.ok(M.goals.some(g => g.id === 'emergency' && g.big === '$2,803'));
  assert.ok(M.focus.some(f => f.open === 'accounts'));
  const blue = M.cards.find(c => /^blue/i.test(c.name));
  if (blue) { assert.equal(blue.past.length, 1); close(blue.interestPaid, 12.5); }
});

test('no history sheet: no Accounts card, emergency goal from left-over pace', () => {
  const M = build(parsePlanner(demoSheets(TODAY), { today: TODAY }), TODAY);
  assert.equal(M.accounts, null);
  assert.equal(M.history.has, false);
  assert.ok(M.goals.some(g => g.id === 'emergency'));
});

test('deposits tab: years without a W-2 use what came in from work', () => {
  const raw = demoSheets(TODAY);
  const H = (cols, rows) => [cols, ...rows];
  const p = parsePlanner({ ...raw, sheets: [...raw.sheets,
    { name: 'History · Summary', values: H(['Section', 'Year', 'What', 'Amount', 'Notes'], [['W-2 wages', '2024', 'Some job W-2', '20,000.00', '']]) },
    { name: 'History · Deposits', values: H(['Month ending', 'Account', 'Share', 'Deposits in', 'Payroll', 'Cash & checks', 'From your own accounts', 'From family / joint owner', 'Other in', 'Withdrawals', 'Balance check', 'Notes'], [
      ['2024-03-31', 'Checking', '70', '1,500.00', '1,200.00', '100.00', '200.00', '', '', '1,400.00', 'ok', ''],
      ['2025-01-31', 'Checking', '70', '1,000.00', '700.00', '50.00', '250.00', '', '', '900.00', 'ok', ''],
      ['2025-02-28', 'Checking', '70', '900.00', '800.00', '', '', '100.00', '', '850.00', 'ok', ''],
    ]) },
  ] }, { today: TODAY });
  assert.equal(p.history.deposits.length, 3);
  const M = build(p, TODAY);
  const y24 = M.yearly.find(y => y.year === 2024), y25 = M.yearly.find(y => y.year === 2025);
  assert.equal(y24.v, 20000); assert.equal(y24.estimate, false); close(y24.deposited, 1300);
  close(y25.v, 1550); assert.equal(y25.estimate, true); assert.equal(y25.months, 2);
});

test('save plan: lowest month minus bills and card spending, as a share of each paycheck', () => {
  const p = parsePlanner(demoSheets(TODAY), { today: TODAY });
  const M = build(p, TODAY), S = M.save;
  assert.ok(S, 'demo has enough months');
  const recent = M.full.slice(-6).map(m => m.total);
  close(S.low, Math.min(...recent));
  close(S.safe, S.low - S.bills - S.spend);
  assert.ok(S.more >= S.safe);
  if (S.safe > 0) { assert.ok(S.rate > 0 && S.rate <= S.safe / S.low + 1e-9); S.moves.forEach(m => close(m.move, Math.round(m.takeHome * S.rate), 1)); }
});

/* ---------- 2.0: the shift log, the ledger, next year, what if, and the sheet checks ---------- */
const sumOf = a => a.reduce((t, v) => t + v, 0);

test('shift log: read by column, totals match the sheet’s own Total row', () => {
  const raw = demoSheets(TODAY), tab = raw.sheets.find(s => /shift/i.test(s.name));
  const sh = parseShifts(tab.values);
  assert.equal(sh.job, 'Harbor House'); assert.equal(sh.role, 'Server'); assert.equal(sh.year, 2026); close(sh.hold, 0.04, 1e-9);
  assert.equal(sh.months.length, 12);
  assert.ok(sh.months.every(m => m.season && m.leak != null));
  const worked = sh.shifts.filter(x => x.worked);
  assert.equal(worked.length, sh.sheetTotal.shifts);
  close(sumOf(worked.map(x => x.net)), sh.sheetTotal.net, 0.02);
  close(sumOf(worked.map(x => x.tips)), sh.sheetTotal.tips, 0.02);
  assert.ok(sh.shifts.some(x => x.missed && !x.worked));
  // a blank category cell is a zero, not a shifted row
  const one = worked[0], i = one.cats.findIndex(v => v > 0);
  assert.ok(i >= 0 && close(sumOf(one.cats), one.net, 0.02) === undefined);
  assert.equal(parseShifts([['nothing', 'here']]), null);

  const M = buildAll(parsePlanner(raw, { today: TODAY }), TODAY), S = M.shifts;
  assert.equal(S.ji, 0);
  assert.equal(S.totals.n, sh.sheetTotal.shifts);
  assert.equal(sumOf(S.byMonth.map(x => x.n)), S.totals.n);
  assert.equal(sumOf(S.byDay.map(x => x.n)), S.totals.n);
  assert.ok(S.keptShare > 0.2 && S.keptShare < 1.05, String(S.keptShare));
  assert.ok([0, 5, 11].every(m => S.factor(m) >= 0.8 && S.factor(m) <= 1.15));
  assert.ok(S.factor(0) < S.factor(6), 'a slow month is planned lighter than a heavy one');
  assert.equal(S.cur.over, S.cur.leakNow > S.hold);
});

test('sheet check: every demo total matches, and a wrong total is caught', () => {
  const raw = demoSheets(TODAY);
  const C = buildAll(parsePlanner(raw, { today: TODAY }), TODAY).checks;
  assert.ok(C.total >= 30, String(C.total));
  assert.equal(C.ok, C.total, C.issues.map(c => `${c.tab} · ${c.label}: ${c.sheet} vs ${c.app} ${c.note || ''}`).join('\n'));
  for (const tab of ['Bills', 'Paystubs', 'Statements', 'Shift log']) assert.ok(C.tabs.includes(tab), tab);
  assert.ok(C.left.some(x => /house/i.test(x.what)), 'the House group is listed as left out');
  // break the shift log’s tips total by $100
  const bad = { ...raw, sheets: raw.sheets.map(s => (!/shift/i.test(s.name) ? s : {
    ...s, values: s.values.map(r => (r[0] === 'Total' ? r.map((c, i) => (i === 4 ? '$' + (num(c) + 100).toFixed(2) : c)) : r)),
  })) };
  const C2 = buildAll(parsePlanner(bad, { today: TODAY }), TODAY).checks;
  assert.ok(C2.issues.some(c => c.tab === 'Shift log' && /tips/i.test(c.label)));
  assert.ok(C2.ok < C2.total);
});

test('next year: twelve months that add up, extra paydays, and the year rolls over', () => {
  const p = parsePlanner(demoSheets(TODAY), { today: TODAY });
  const M = buildAll(p, TODAY), N = M.next;
  assert.equal(N.year, 2027); assert.equal(N.months.length, 12);
  close(sumOf(N.months.map(x => x.income)), N.income, 0.1);
  close(sumOf(N.months.map(x => x.save)), N.save, 0.1);
  close(N.income - N.bills - N.spend, N.save, 0.1);
  close(N.bills, M.billsMonthly * 12, 0.1);
  assert.ok(N.months.every(x => x.lo <= x.save && x.save <= x.hi));
  // paid every 14 days: 26 or 27 paydays a year, and the months with a third one are flagged
  assert.ok(N.byJob.every(j => j.paydays === 26 || j.paydays === 27));
  assert.ok(N.extras.length >= 2);
  for (const x of N.extras) assert.ok(N.months.find(m => m.label === x.label).counts.some(c => c === 3));
  assert.ok(N.months[N.best.m ?? 0] && N.best.save >= N.worst.save);
  // the same sheet opened in January: still a full model, planning the year you are in
  const later = new Date(2027, 0, 20);
  const M2 = buildAll(parsePlanner(demoSheets(TODAY), { today: later }), later);
  assert.equal(M2.next.year, 2027);
  assert.ok(M2.save && Number.isFinite(M2.save.safe));
  assert.ok(M2.rolling.length >= 6);
  assert.ok(M2.whatif.list.length === 3);
});

test('what if: each job and both, unemployment by the state’s formula', () => {
  const p = parsePlanner(demoSheets(TODAY), { today: TODAY });
  const M = buildAll(p, TODAY), W = M.whatif, B = W.base;
  assert.equal(W.list.length, 3);
  close(B.income - B.need, B.save, 0.02);
  close(sumOf(B.perJob.map(j => j.month)) + B.cash, B.income, 0.02);
  for (const s of W.list) {
    close(s.income + s.lostIncome, B.income, 0.02);
    close(B.need - s.income, s.gap, 0.02);
    assert.ok(s.ui.weekly >= 0 && s.ui.weekly <= UI_RULES.CA.max);
    close(s.gap - s.ui.monthly, s.gapUI, 0.02);
    assert.equal(s.path.length, 12);
  }
  const both = W.list.find(s => s.lost.length === 2);
  assert.equal(both.income, 0); close(both.gap, B.need, 0.02);
  assert.equal(both.ui.weekly, both.ui.wba);          // nothing earned, so the whole benefit
  assert.equal(both.hours, null);
  // California: highest quarter ÷ 26, $40 to $450; the first $25 or 25% of part-time wages isn’t counted
  const R = UI_RULES.CA;
  assert.equal(R.free(80), 25); assert.equal(R.free(400), 100); assert.equal(R.max, 450); assert.equal(R.div, 26);
  const one = W.list.find(s => s.lost.length === 1 && s.ui.keptWeekly > 0);
  assert.equal(one.ui.weekly, Math.max(0, Math.round(one.ui.wba - (one.ui.keptWeekly - R.free(one.ui.keptWeekly)))));
});

test('ledger: cash before + in − out + dividends = cash after; net worth; runway', () => {
  const raw = demoSheets(TODAY);
  const hist = [
    { name: 'History · Bank accounts', values: [
      ['Month ending', 'Type', 'Account (as printed)', 'Share / last 4', 'Beginning balance', 'Ending balance', 'Change', 'Dividends', 'Fees', 'Notes', 'Source file'],
      ['2026-09-30', 'Checking', 'Checking', '70', '100.00', '1,000.00', '', '', '', '', ''],
      ['2026-09-30', 'Savings', 'Savings', '01', '0.00', '500.00', '', '0.10', '', '', ''],
      ['2026-10-31', 'Checking', 'Checking', '70', '1,000.00', '1,200.00', '', '', '11.00', '', ''],
      ['2026-10-31', 'Savings', 'Savings', '01', '500.00', '600.00', '', '0.25', '', '', ''],
    ] },
    { name: 'History · Loans & certificates', values: [
      ['Month ending', 'Account (as printed)', 'ID', 'Beginning balance', 'Payments', 'Interest', 'Ending balance', 'APR %', 'Dividends', 'Notes', 'Source file'],
      ['2026-10-31', 'Car Loan', '01', '10,000.00', '500.00', '50.00', '9,550.00', '6.00', '', 'new loan balance 12000.00', ''],
      ['2026-10-31', '6-Month Cert', '40', '1,000.00', '', '', '1,003.00', '', '3.00', 'dividend rate 3.600%; matures 02/20/27', ''],
    ] },
    { name: 'History · Deposits', values: [
      ['Month ending', 'Account', 'Share', 'Deposits in', 'Payroll', 'Cash & checks', 'From your own accounts', 'From family / joint owner', 'Other in', 'Withdrawals', 'Balance check', 'Notes'],
      // checking: 2,300 in from work; 2,100 out, of which 100 went to savings and 1,000 into the certificate
      ['2026-10-31', 'Checking', '70', '2,300.00', '2,000.00', '300.00', '', '', '', '2,100.00', 'ok', ''],
      // savings: 100 from checking, and 1,500 that came in unlabelled and left again
      ['2026-10-31', 'Savings', '01', '1,600.00', '', '', '100.00', '', '1,500.00', '1,500.00', 'ok', 'other_in = 1500.00 credit with no description in extracted text'],
    ] },
  ];
  const M = buildAll(parsePlanner({ ...raw, sheets: [...raw.sheets, ...hist] }, { today: TODAY }), TODAY);
  const L = M.ledger, x = L.months[0];
  assert.equal(L.months.length, 1); assert.equal(x.label, 'Oct');
  close(L.start, 1500); close(L.end, 2803);
  close(x.in, 3800); close(x.toCert, 1000); close(x.out, 2500); close(x.certDiv, 3); close(x.change, 1303);
  close(L.start + L.in - L.out + L.certDiv, L.end);
  assert.equal(x.ok, true); assert.equal(L.okMonths, 1);
  assert.equal(L.flags.length, 1); close(L.unexplained, 1500);
  close(L.fees, 11); close(L.dividends, 3.35);
  assert.ok(M.checks.list.some(c => c.tab === 'Bank' && /cash before/i.test(c.label) && c.ok));

  const W = M.worth;
  close(W.cash, 2803); close(W.loan, 9550); close(W.net, W.cash - W.loan - W.owed);
  // next year starts from the bank, and the certificate’s date shows up
  const N = M.next;
  assert.ok(N.startCash != null); close(N.endCash - N.startCash, N.save, 0.1);
  assert.ok(N.events.some(e => e.kind === 'cert' && e.date.getFullYear() === 2027 && e.date.getMonth() === 1));
  assert.ok(N.loan && N.loan.end < N.loan.start);
  // losing everything: all the cash, but only checking and savings are reachable today
  const WI = M.whatif, both = WI.list.find(s => s.lost.length === 2);
  close(WI.cash, 2803); close(WI.liquid, 1800); close(WI.locked, 1003);
  close(both.runway, WI.cash / both.gap, 0.01);
  assert.ok(both.path[11].cash < both.path[0].cash);
});
