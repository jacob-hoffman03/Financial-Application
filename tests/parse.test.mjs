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
      close(s.util, s.balance / s.limit, 1e-6);
    }
  }

  assert.deepEqual(p.jobs.map(j => j.name), ['Harbor House', 'Copper Kettle']);
  for (const j of p.jobs) {
    assert.ok(j.rate > 0 && j.otRate > j.rate);
    for (const s of j.stubs) {
      close(s.takeHome, s.check + (s.kept || 0));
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
    assert.ok(Array.isArray(M.insights));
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
  assert.ok(M.insights.length > 0);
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
