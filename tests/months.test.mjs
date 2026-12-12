import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlanner } from '../js/parse.js';
import { buildAll } from '../js/plan.js';
import { demoSheets } from '../js/demo.js';
import { walletCards } from '../js/cards.js';
import { monthRecords, insights, saveGoal } from '../js/months.js';
import { monthsCsv } from '../js/screens.js';

const today = new Date(2026, 11, 12);
const M = buildAll(parsePlanner(demoSheets(today), { today }), today);
const R = monthRecords(M, today);

test('the wallet is one Gross & Net card, then each credit card', () => {
  const c = walletCards(M);
  assert.equal(c[0].title, 'Gross & Net');
  assert.deepEqual(c.slice(1).map(x => x.kind), M.cards.map(() => 'credit'));
});

test('only finished months are scored; the running month waits', () => {
  assert.equal(R.list.length, 12);
  assert.equal(R.list[11].status, 'current');
  assert.equal(R.list[11].score, undefined);
  assert.ok(R.list.slice(0, 11).every(r => r.status === 'done'));
  assert.equal(R.last.m, 10);
});

test('saved is take-home minus bills and card spending without bank statements', () => {
  const r = R.last;
  assert.equal(r.source, 'estimate');
  assert.ok(Math.abs(r.saved - (r.income - r.bills - r.spend)) < 0.02);
  assert.equal(r.goal, saveGoal(M));
  assert.equal(r.score, Math.max(0, Math.min(100, Math.round((r.saved / r.goal) * 100))));
  assert.equal(r.medalCount, Object.values(r.medals).filter(Boolean).length);
});

test('a January view of last year scores all twelve months', () => {
  const R2 = monthRecords(M, new Date(2027, 0, 3));
  assert.equal(R2.list.filter(r => r.status === 'done').length, 11 + (M.months[11].total > 0 ? 1 : 0));
});

test('gain or lose compares with the month before and says what to improve', () => {
  const X = insights(R, R.last);
  assert.equal(X.delta, Math.round((R.last.saved - R.last.prev.saved) * 100) / 100);
  assert.ok(X.fix.length >= 1);
  assert.equal(insights(R, R.list[11]), null);
});

test('monthly scores export as CSV, one row per finished month', () => {
  const csv = monthsCsv(R).split('\n');
  assert.equal(csv.length, R.done.length + 1);
  assert.match(csv[11], /^2026-11,/);
});
