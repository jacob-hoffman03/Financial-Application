// The pages are built as HTML strings, so they can be checked without a browser.
// styles.css is the Fuel app's stylesheet and many of its rules hang on ids and on direct children,
// so these tests pin the ids and the order it needs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlanner } from '../js/parse.js';
import { buildAll } from '../js/plan.js';
import { demoSheets } from '../js/demo.js';
import { monthRecords } from '../js/months.js';
import { homeHTML, monthScores, medalProgress, medalSheet, scoresSheet, dialSheet } from '../js/home.js';
import { progressHTML, scoreInfo } from '../js/progress.js';
import { profileHTML, settingsHTML, connectHTML } from '../js/profile.js';

const today = new Date(2026, 11, 12);
const M = buildAll(parsePlanner(demoSheets(today), { today }), today);
const R = monthRecords(M, today);
const last = R.done[R.done.length - 1];
const home = sel => homeHTML(M, R, { sel, page: sel >= 6 ? 1 : 0, name: 'Sam', banner: '', folds: {}, panels: {}, foot: 'Wallet' });

test('Home is built in the order the Fuel layout styles', () => {
  const h = home(last.m);
  const order = ['id="dSum"', 'class="topbar"', 'progcard', 'id="diaryPair"', 'macro3 macro4', 'id="meals"', 'class="ver"'];
  let at = -1;
  for (const k of order) {
    const i = h.indexOf(k);
    assert.ok(i > at, `${k} comes after the one before it`);
    at = i;
  }
  for (const id of ['pMedals', 'wOutlook', 'energyCard', 'ringCenter', 'calArcs', 'statusPill']) assert.ok(h.includes(`id="${id}"`), id);
});

test('the month strip shows six months, the running one is not scored, the future ones are off', () => {
  const h = home(last.m);
  assert.equal((h.match(/class="wday/g) || []).length, 6);
  const cur = R.list.find(x => x.status === 'current');
  if (cur) assert.match(h, new RegExp(`data-month="${cur.m}"[^>]*>`));
  for (const x of R.list.filter(x => x.status === 'future' && Math.floor(x.m / 6) === Math.floor(last.m / 6))) {
    assert.match(h, new RegExp(`data-month="${x.m}" disabled`));
  }
});

test('every month renders, finished or not', () => {
  for (const x of R.list) {
    const h = home(x.m);
    assert.ok(h.length > 1000, x.name);
    assert.ok(!/undefined|NaN/.test(h.replace(/data-[a-z-]+="[^"]*"/g, '')), `${x.name} has no undefined or NaN`);
  }
});

test('the dial scores stay between 0 and 100', () => {
  for (const r of R.done) {
    const s = monthScores(M, R, r);
    for (const k of ['pay', 'spend', 'kept']) assert.ok(s[k] >= 0 && s[k] <= 100, `${r.name} ${k} ${s[k]}`);
  }
  assert.equal(monthScores(M, R, R.list.find(x => x.status !== 'done')), null);
});

test('an earned medal is at or past the end of its ring', () => {
  for (const r of R.done) {
    const P = medalProgress(M, r);
    for (const k of ['goal', 'covered', 'lean']) if (r.medals[k]) assert.ok(P[k] >= 0.999, `${r.name} ${k}`);
  }
});

test('the sheets and the other pages build', () => {
  for (const html of [medalSheet(M, R, last.m), scoresSheet(M, R, last.m), dialSheet(M, R, last.m), scoreInfo(R)]) assert.ok(html.length > 100);
  const p = progressHTML(M, R, last.m);
  for (const id of ['progOverview', 'wtHero']) assert.ok(p.includes(`id="${id}"`), id);
  assert.equal((p.match(/class="mrow noborder pm-row"/g) || []).length, R.done.length);
  const pf = profileHTML(M, R, { name: '', source: 'demo', hist: false, busy: false, version: '4.0.0' });
  assert.ok(pf.includes('id="profPanels"'));
  assert.ok(settingsHTML({ name: '', theme: '#5b5bf0', look: 'light', source: 'demo', conf: false, version: '4.0.0' }).includes('data-look="dark"'));
  assert.ok(connectHTML({ conf: null, source: 'demo' }).includes('id="fGo"'));
});

test('names are escaped', () => {
  const h = homeHTML(M, R, { sel: last.m, page: 1, name: '<b>x</b>', banner: '', folds: {}, panels: {}, foot: '' });
  assert.ok(!h.includes('<b>x</b>'));
});
