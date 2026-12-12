import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlanner } from '../js/parse.js';
import { buildAll } from '../js/plan.js';
import { demoSheets } from '../js/demo.js';
import { walletCards, tipsYtd } from '../js/cards.js';
import { hudNumbers, saveTarget, demoLog, logCsv, isoDay } from '../js/hud.js';

const today = new Date(2026, 11, 12);
const M = buildAll(parsePlanner(demoSheets(today), { today }), today);

test('the wallet holds four combined cards', () => {
  assert.deepEqual(walletCards(M).map(c => c.title), ['Savings', 'Income & Tips', 'Bills & Spending', 'Credit']);
});

test('tips this year add up every paycheck’s tips', () => {
  const t = tipsYtd(M);
  assert.ok(t > 0 && t < M.ytd.takeHome);
});

test('the rings count logged saves, tips and spending in this month only', () => {
  const log = [
    { id: 'a', kind: 'save', amount: 200, date: '2026-12-05' },
    { id: 'b', kind: 'save', amount: 999, date: '2026-11-05' },
    { id: 'c', kind: 'tip', amount: 60, date: '2026-12-10' },
    { id: 'd', kind: 'spend', amount: 45.5, date: '2026-12-11' },
  ];
  const H = hudNumbers(M, log, today);
  assert.equal(H.target, saveTarget(M));
  assert.equal(H.saved, 200);
  assert.equal(H.left, Math.max(0, H.target - 200));
  assert.equal(H.loggedTips, 60);
  assert.equal(H.spent, 45.5);
  assert.equal(H.savedYear, 1199);
  assert.equal(H.streak, H.target <= 999 * 1.02 ? 1 : 0);
});

test('demo entries fill the rings without touching storage', () => {
  const H = hudNumbers(M, demoLog(M, today), today);
  assert.ok(H.saved > 0 && H.spent > 0 && H.loggedTips > 0);
});

test('the log exports as CSV', () => {
  const csv = logCsv([{ kind: 'tip', amount: 12.5, note: 'a "big" night', date: isoDay(today) }]);
  assert.equal(csv, 'date,type,amount,note\n2026-12-12,Tips,12.50,"a ""big"" night"');
});
