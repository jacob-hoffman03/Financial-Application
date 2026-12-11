import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { demoSheets } from '../js/demo.js';
import { parsePlanner, parseFico, tipValue, moneyIn, num } from '../js/parse.js';
import { build } from '../js/model.js';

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
    sheets: raw.sheets.map(s => ({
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
