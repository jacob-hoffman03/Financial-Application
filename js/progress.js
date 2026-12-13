/* Progress: the Fuel app's Progress page, for the year's savings. The accent hero is its weight
   gauge (a liquid fill toward this year's goal, a ring segment per month), then every finished
   month: scores as bars, and the list with its medals. */
import { money, signed, short, pct, esc, MONTHS } from './format.js?v=4.0.1';
import { MEDALS, scoreWord } from './months.js?v=4.0.1';
import { bars } from './home.js?v=4.0.1';
import { uiCap, uiFacts, verdict, IC } from './ui.js?v=4.0.1';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function progressHTML(M, R, sel) {
  const done = R.done, n = done.length;
  const target = R.goal * n, ytd = R.ytdSaved;
  const lvl = target > 0 ? Math.round(clamp((ytd / target) * 100, 0, 100)) : ytd > 0 ? 100 : 0;
  const hits = done.filter(x => x.medals.goal).length;
  const st = !n ? 'none' : ytd >= target ? 'reached' : R.avgScore >= 85 ? 'good' : R.avgScore >= 60 ? 'warn' : 'bad';
  const chip = { none: 'No months yet', reached: 'Ahead of goal', good: 'On pace', warn: 'A little behind', bad: 'Behind' }[st];
  const gap = target - ytd;
  const best = done.slice().sort((a, b) => b.saved - a.saved)[0];
  const top = lvl >= 100 ? -14 : 100 - lvl;

  /* one ring segment per month: lit when its goal was hit */
  const C = 2 * Math.PI * 47, seg = C / 12, g = 3.2;
  const ring = R.list.map((x, i) => {
    const cls = x.status === 'done' ? (x.medals.goal ? 'on' : '') : x.status === 'current' ? 'today' : x.status === 'future' ? 'future' : '';
    return `<circle class="${cls}" cx="50" cy="50" r="47" stroke-dasharray="${(seg - g).toFixed(2)} ${(C - seg + g).toFixed(2)}" stroke-dashoffset="${(-(i * seg + g / 2)).toFixed(2)}"/>`;
  }).join('');

  /* the side sparkline: saved each finished month */
  let spark = '';
  if (n >= 2) {
    const vs = done.map(x => x.saved), mn = Math.min(0, ...vs), mx = Math.max(...vs, R.goal);
    const X = i => 3 + (i / (n - 1)) * 144, Y = v => 30 - ((v - mn) / (mx - mn || 1)) * 26;
    spark = done.map((x, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.saved).toFixed(1)}" r="1.6" class="sp-dot"/>`).join('')
      + `<path class="sp-line" d="M${done.map((x, i) => `${X(i).toFixed(1)},${Y(x.saved).toFixed(1)}`).join('L')}"/>`
      + `<circle cx="${X(n - 1).toFixed(1)}" cy="${Y(done[n - 1].saved).toFixed(1)}" r="3" class="sp-end"/>`;
  }
  const note = !n ? 'Your first month is scored once it ends.' : gap <= 0 ? `${money(-gap)} ahead of your goal so far` : `${money(gap)} behind your goal so far`;
  const tile = (id, em, b, s, t) => `<div class="wt-tile" id="${id}" data-t="${t}"><em>${em}</em><b class="nosign">${b}</b><span>${s}</span></div>`;

  const hero = `<div class="punit" data-pid="body">
    <div class="card bodycard">
      <div class="cardttl"><span class="sicon sm">${IC.save}</span><b>Savings</b><span class="pill nosign">${R.year}</span></div>
      <div class="bodyhero wt2 nosign" id="wtHero" data-st="${st === 'none' ? 'warn' : st}">
        <div class="wt2-top">
          <button class="wtcircle wtgauge" type="button" data-info="score" aria-label="${esc(`${money(ytd)} saved this year, ${lvl}% of the goal so far. How the score works`)}">
            <svg class="wtweek" viewBox="0 0 100 100" aria-hidden="true">${ring}</svg>
            <span class="wtliquid" aria-hidden="true"><i class="wtwave w1" style="top:${top}%"></i><i class="wtwave w2" style="top:${top}%"></i></span>
            <span class="wtc-line"><span class="wtc-num">${esc(short(ytd))}</span></span>
            <span class="wtc-date">saved in ${R.year}</span>
            <span class="wtc-pct">${n ? `${lvl}% of goal` : ''}</span>
          </button>
          <div class="wt2-side">
            <span class="wtchip"><i></i><span>${chip}</span></span>
            <span class="wt2-big"><b>${money(Math.abs(gap))}</b><small>${gap > 0 ? 'to goal' : 'ahead'}</small></span>
            <span class="wt2-eta">${n ? `${hits} of ${n} months hit the goal` : 'No finished months yet'}</span>
            <svg class="wtspark" viewBox="0 0 150 34" aria-hidden="true"${spark ? '' : ' style="display:none"'}>${spark}</svg>
          </div>
        </div>
        <div class="wtrack">
          <div class="wtrack-ends"><span><em>Start</em> <b>$0</b> <i>Jan</i></span><span><em>Goal</em> <b>${esc(short(target))}</b> <i>${n ? `${n} month${n === 1 ? '' : 's'}` : ''}</i></span></div>
          <div class="wtrack-bar">
            <i class="wtrack-fill" style="width:${lvl}%"></i>
            ${[25, 50, 75].map(p => `<i class="wtrack-ms${lvl >= p ? ' on' : ''}" style="left:${p}%"></i>`).join('')}
            <i class="wtrack-pin" style="left:${lvl}%"></i>
          </div>
          <div class="wtrack-note" data-t="${gap <= 0 ? 'good' : st === 'bad' ? 'warn' : ''}">${esc(note)}</div>
        </div>
        <div class="wt-tiles">
          ${tile('wtTileNet', 'Avg score', R.avgScore ?? '–', 'out of 100', R.avgScore == null ? '' : R.avgScore >= 85 ? 'good' : R.avgScore >= 60 ? 'warn' : 'bad')}
          ${tile('wtTileRate', 'Goals hit', `${hits}/${n}`, 'months', !n ? '' : hits / n >= 0.66 ? 'good' : hits / n >= 0.4 ? 'warn' : 'bad')}
          ${tile('wtTileWi', 'Best', best ? esc(short(best.saved)) : '–', best ? best.name : '', best ? 'good' : '')}
        </div>
      </div>
    </div>
  </div>`;

  const chart = `<div class="punit" data-pid="scores">
    <div class="pgsec"><span>Scores</span><em>${R.year} · every finished month</em></div>
    <div class="card pg-chart">${bars(R.list.map(x => ({ v: x.status === 'done' ? x.score : null })), { sel, line: 100, color: 'var(--acc)', fmt: v => String(v), lineLabel: 'goal' })}</div>
  </div>`;

  const rows = done.slice().reverse().map(x => {
    const dots = MEDALS.map(m => `<i class="${x.medals[m.id] ? 'on' : ''}"></i>`).join('');
    return `<button class="mrow noborder pm-row" type="button" data-month="${x.m}" aria-label="${esc(`${x.name}: ${money(x.saved)} saved, score ${x.score}, ${x.medalCount} of 3 medals`)}">
      <span class="mico pm-dots" style="background:${x.score >= 100 ? 'rgba(34,181,115,.18)' : 'rgba(var(--acc-rgb),.14)'}">${dots}</span>
      <span class="pm-t"><b>${esc(x.name)}</b><small>${signed(x.saved)} saved · ${x.medalCount} of 3 medals${x.source === 'estimate' ? ' · estimated' : ''}</small></span>
      <span class="pm-v" style="color:${verdict(x.score / 100)}">${x.score}</span><span class="chev2">›</span></button>`;
  }).join('');
  const list = `<div class="punit" data-pid="months">
    <div class="pgsec"><span>Months</span><em>tap one to open it on Home</em></div>
    <div class="card mealcard pm-list">${rows || `<p class="wocap" style="padding:14px 0">Your first month is scored once it ends.</p>`}</div>
  </div>`;

  return `<div id="progOverview">${hero}${chart}${list}</div>`;
}

export function scoreInfo(R) {
  return uiCap(`Each finished month gets a score out of 100: what you saved against your ${money(R.goal)} monthly goal.`)
    + uiFacts([
      { t: 'Saved', s: R.done.some(x => x.source === 'accounts') ? 'Months with bank statements use what your accounts really kept. The others are take-home minus bills and card spending.' : 'Take-home minus bills minus card spending beyond bills. Link the history sheet in Profile for what your accounts really kept.' },
      { t: 'The goal', s: 'Your sheet’s own savings goal, or the save plan’s safe amount when the sheet has none.' },
      { t: 'Medals', s: 'Goal (saved the goal), Covered (pay covered bills and spending) and Lean (card spending at or under your usual).' },
      { t: 'Words', s: `100 ${scoreWord(100)}, 75+ ${scoreWord(80)}, 40+ ${scoreWord(50)}, above 0 ${scoreWord(10)}, 0 ${scoreWord(0)}.` },
    ]);
}
