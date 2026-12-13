/* The planner that opens out of a card: Past, Now, Ahead.
   The card lifts out of the wallet and becomes the panel's header (a FLIP animation); swipe the
   header down or tap the chevron to put it back. Charts follow the Health page's style. */
import { chart, key, shares, stats, ranged } from './charts.js?v=4.0.0';
import { money, signed, short, pct, esc, monthName, monthYear, dateShort, weekday, signedInt, MONTHS } from './format.js?v=4.0.0';
import { CAT, scoreBand, addMonths, AHEAD } from './model.js?v=4.0.0';
import { I } from './icons.js?v=4.0.0';
import { face, creditCards, tipsYtd } from './cards.js?v=4.0.0';

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const mean = a => (a.length ? sum(a) / a.length : 0);
const clamp01 = v => Math.max(0, Math.min(1, v || 0));
const r2 = v => Math.round(v * 100) / 100;

let state = null;

/* ---------------- open / close ---------------- */
export function isOpen() { return !!state; }

export function openPanel(card, fromEl, M, { onClose } = {}) {
  if (state) return;
  const root = document.getElementById('panel');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.innerHTML = `
    <div class="panel-bg"></div>
    <div class="panel-sheet" role="dialog" aria-modal="true" aria-label="${esc(card.title)}">
      <div class="panel-inner">
        <div class="p-head">
          <button class="p-btn" data-close type="button" aria-label="Close">${I.down}</button>
          <div class="p-title">${esc(card.title)}</div>
          <span class="p-btn ghost" aria-hidden="true"></span>
        </div>
        <div class="hero-slot"><div class="wcard whero t-${card.theme}">${face(card, M)}<i class="sheen"></i></div></div>
        <div class="p-content">
          <div class="seg" role="tablist">
            <button role="tab" aria-selected="false" data-tab="0">Past</button>
            <button class="on" role="tab" aria-selected="true" data-tab="1">Now</button>
            <button role="tab" aria-selected="false" data-tab="2">Ahead</button>
            <i class="seg-ind"></i>
          </div>
          <div class="pages"><div class="track"></div></div>
        </div>
      </div>
    </div>`;
  root.hidden = false;
  document.documentElement.classList.add('lock');

  const pages = buildPages(card, M);
  const track = root.querySelector('.track');
  pages.forEach(p => track.append(p));
  const hero = root.querySelector('.whero');
  const slot = root.querySelector('.hero-slot');
  slot.style.setProperty('--hh', (slot.clientWidth / 1.586).toFixed(1) + 'px');

  state = { root, card, fromEl, hero, pages, tab: 1, onClose, reduce };
  setTab(1, true);

  // FLIP: from the card in the wallet to the header slot
  const r0 = fromEl.getBoundingClientRect(), r1 = hero.getBoundingClientRect();
  fromEl.style.visibility = 'hidden';
  const sx = r0.width / r1.width;
  hero.animate([
    { transform: `translate(${r0.left - r1.left}px,${r0.top - r1.top}px) scale(${sx})`, borderRadius: '18px' },
    { transform: 'none', borderRadius: '20px' },
  ], { duration: reduce ? 1 : 620, easing: 'cubic-bezier(.2,.9,.22,1)' });
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('open')));

  root.querySelector('[data-close]').onclick = () => closePanel();
  root.querySelector('.seg').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) setTab(+b.dataset.tab); };
  root.querySelector('.p-content').addEventListener('click', e => {
    const t = e.target.closest('[data-go-tab]');
    if (t) setTab(+t.dataset.goTab);
  });
  dragToClose(root);
  state.keyH = e => { if (e.key === 'Escape') closePanel(); };
  document.addEventListener('keydown', state.keyH);
  new ResizeObserver(() => fitHeight()).observe(track);
  // a folded list opening changes only its own page's height
  root.addEventListener('toggle', () => fitHeight(), true);
}

function setTab(i, first = false) {
  const { root, pages } = state;
  state.tab = i;
  root.querySelectorAll('.seg [data-tab]').forEach(b => {
    const on = +b.dataset.tab === i;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
  });
  root.querySelector('.seg-ind').style.transform = `translateX(${i * 100}%)`;
  root.querySelector('.track').style.transform = `translateX(${-i * 100}%)`;
  pages.forEach((p, j) => {
    p.setAttribute('aria-hidden', j !== i);
    p.inert = j !== i;
    if (j === i) { p.classList.remove('play'); void p.offsetWidth; p.classList.add('play'); }
  });
  fitHeight();
  if (!first) {
    const sheet = root.querySelector('.panel-sheet'), seg = root.querySelector('.seg');
    const top = seg.offsetTop - 8;
    if (sheet.scrollTop > top) sheet.scrollTo({ top, behavior: state.reduce ? 'auto' : 'smooth' });
  }
}
function fitHeight() {
  if (!state) return;
  const p = state.pages[state.tab];
  state.root.querySelector('.pages').style.height = p.offsetHeight + 'px';
}

export function closePanel(instant = false) {
  if (!state || state.closing) return;
  const s = state;
  s.closing = true;
  const { root, hero, fromEl } = s;
  root.classList.remove('open');
  const done = () => {
    fromEl.style.visibility = '';
    root.hidden = true;
    root.innerHTML = '';
    root.classList.remove('open');
    document.documentElement.classList.remove('lock');
    document.removeEventListener('keydown', s.keyH);
    state = null;
    s.onClose?.();
  };
  if (instant || s.reduce || !fromEl.isConnected) return done();
  const r1 = hero.getBoundingClientRect(), r0 = fromEl.getBoundingClientRect();
  const sx = r0.width / r1.width;
  const cur = hero.style.transform && hero.style.transform !== 'none' ? hero.style.transform : 'translate(0,0)';
  hero.animate([
    { transform: cur },
    { transform: `translate(${r0.left - r1.left}px,${r0.top - r1.top}px) scale(${sx})`, borderRadius: '18px' },
  ], { duration: 520, easing: 'cubic-bezier(.3,.8,.25,1)', fill: 'forwards' }).finished.then(done);
}

/* swipe the card header down to put it away */
function dragToClose(root) {
  const sheet = root.querySelector('.panel-sheet');
  const grab = root.querySelector('.hero-slot');
  const head = root.querySelector('.p-head');
  const inner = root.querySelector('.panel-inner');
  [grab, head].forEach(zone => zone.addEventListener('pointerdown', e => {
    if (sheet.scrollTop > 2 || !state || e.target.closest('button')) return;   // a button keeps its own tap
    const sy = e.clientY;
    let dy = 0;
    try { zone.setPointerCapture(e.pointerId); } catch {}
    const move = ev => {
      dy = Math.max(0, ev.clientY - sy);
      inner.style.transition = 'none';
      inner.style.transform = `translateY(${dy * 0.85}px)`;
      root.querySelector('.panel-bg').style.opacity = String(1 - Math.min(0.6, dy / 500));
    };
    const end = () => {
      zone.removeEventListener('pointermove', move);
      zone.removeEventListener('pointerup', end);
      zone.removeEventListener('pointercancel', end);
      inner.style.transition = '';
      root.querySelector('.panel-bg').style.opacity = '';
      if (dy > 110) {
        const hero = state.hero;
        hero.style.transform = `translateY(${dy * 0.85}px)`;
        inner.style.transform = '';
        closePanel();
      } else inner.style.transform = '';
    };
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }));
}

/* ---------------- building blocks ---------------- */
function builder() {
  const nodes = [];
  return {
    slot(node) { nodes.push(node); return `<div data-slot="${nodes.length - 1}"></div>`; },
    page(html) {
      const el = document.createElement('section');
      el.className = 'page';
      el.innerHTML = html;
      el.querySelectorAll('[data-slot]').forEach(s => s.replaceWith(nodes[+s.dataset.slot]));
      return el;
    },
  };
}
/* a Health-style card: eyebrow, big number, label, trend line, then whatever goes under it */
function hc({ cat, icon, eyebrow, big, unit, label, tline, tone, body = '' }) {
  return `<div class="hc" style="--hc:${CAT[cat]}">
    <span class="hc-eyebrow"><i>${I[icon] || ''}</i>${esc(eyebrow)}</span>
    <div class="hc-big"><b>${big}</b>${unit ? `<span>${esc(unit)}</span>` : ''}</div>
    ${label ? `<div class="hc-biglbl">${esc(label)}</div>` : ''}
    ${tline ? `<span class="hc-tline t-${tone || 'flat'}">${esc(tline)}</span>` : ''}
    ${body}
  </div>`;
}
function goalCard(g) {
  return `<div class="goal" style="--hc:${CAT[g.cat]}">
    <div class="goal-top"><span class="hc-eyebrow"><i>${I[g.icon] || I.flag}</i>${esc(g.name)}</span>
      <span class="status s-${g.state}">${I[g.state] || I.info}${esc(g.word)}</span></div>
    <div class="hc-big sm"><b>${esc(g.big)}</b><span>${esc(g.unit || '')}</span></div>
    ${g.label ? `<div class="hc-biglbl">${esc(g.label)}</div>` : ''}
    <div class="g-track"><i style="--p:${clamp01(g.progress).toFixed(3)}"></i></div>
    ${g.note ? `<p class="g-note">${esc(g.note)}</p>` : ''}
  </div>`;
}
function rows(items) {
  return `<div class="rows">${items.map(r => `
    <div class="r">
      ${r.icon ? `<span class="r-ic" style="--hc:${r.color || 'var(--muted)'}">${r.icon}</span>` : ''}
      <span class="r-t"><b>${esc(r.t)}${r.tag ? `<em class="tag">${esc(r.tag)}</em>` : ''}</b>${r.s ? `<span>${esc(r.s)}</span>` : ''}</span>
      <span class="r-v"><b>${esc(r.v)}</b>${r.vs ? `<small>${esc(r.vs)}</small>` : ''}</span>
    </div>`).join('')}</div>`;
}
const sec = (title, body, sub = '') => `<div class="sec"><div class="sec-t">${esc(title)}</div>${sub ? `<div class="sec-s">${esc(sub)}</div>` : ''}${body}</div>`;
/* a folded list: the title and total show, the rows open on a tap */
const fold = (title, total, body) => `<details class="dl"><summary><b>${esc(title)}</b><span>${esc(total)}</span><i>${I.chev}</i></summary>${body}</details>`;
const note = t => `<p class="p-note">${esc(t)}</p>`;
const trendLine = (v, unit = '', fmt = money) => (v == null ? '' : `${v >= 0 ? '▲' : '▼'} ${fmt(Math.abs(v))}${unit}`);
/* month labels: "Mar" inside one year, "Mar 25" when a chart spans years */
const wide = list => list.length > 1 && list[0].date.getFullYear() !== list[list.length - 1].date.getFullYear();
const mlab = (d, w) => MONTHS[d.getMonth()] + (w ? ' ' + String(d.getFullYear()).slice(2) : '');
const PAST = [['6M', 6], ['1Y', 12], ['2Y', 24], ['All', Infinity]];
const NEXT = [['3M', 3], ['6M', 6], ['1Y', 12]];
const best = (list, f) => list.reduce((a, x) => (a == null || f(x) > f(a) ? x : a), null);
const worst = (list, f) => list.reduce((a, x) => (a == null || f(x) < f(a) ? x : a), null);

/* ---------------- pages per card: Past · Now · Ahead ---------------- */
function buildPages(card, M) {
  const b = builder();
  const fn = { flow: savings, income: incomeTips, pay: incomeTips, bills, score, credit, accounts, creditAll }[card.kind];
  return fn(card, M, b).map(h => b.page(h));
}

/* ---- combined cards: one card, several planners stacked under small headings ---- */
const comboH = (t, color) => `<div class="combo-h" style="--hc:${color}"><i></i>${esc(t)}</div>`;
function stackPages(parts) {
  const out = ['', '', ''], list = parts.filter(Boolean);
  list.forEach(([title, color, pages]) => pages.forEach((h, i) => { out[i] += (list.length > 1 ? comboH(title, color) : '') + h; }));
  return out;
}
function savings(card, M, b) {
  return stackPages([
    ['Save plan', CAT.flow, flow(card, M, b)],
    M.accounts && ['Accounts', CAT.cash, accounts(card, M, b)],
  ]);
}
function incomeTips(card, M, b) {
  const pages = income(card, M, b);
  pages[1] += tipsBlock(M);
  return pages;
}
function tipsBlock(M) {
  const ytd = tipsYtd(M), th = M.ytd.takeHome, SH = M.shifts;
  const monthsIn = Math.max(1, M.months.filter(m => !m.future && m.total > 0).length);
  const list = [
    { icon: I.bill, color: CAT.income, t: 'Tips this year', s: th ? `${pct(ytd / th)} of your take-home` : '', v: money(ytd) },
    { icon: I.pay, color: CAT.income, t: 'A typical month', s: `Across ${monthsIn} months`, v: money(ytd / monthsIn), vs: '/ month' },
    ...M.jobs.map(j => {
      const t = sum((j.actual || []).filter(s => s.date.getFullYear() === M.year).map(s => s.tips));
      return t > 0 ? { icon: I.income, color: CAT.income, t: j.name, s: j.role || '', v: money(t) } : null;
    }).filter(Boolean),
  ];
  if (SH?.totals?.n) {
    const T = SH.totals, top = best(SH.byDay || [], d => d.tips);
    list.push({ icon: I.trend, color: CAT.flow, t: 'Per shift', s: `${T.n} shifts · ${pct(T.tipPct, 1)} of what you sold`, v: money(T.tips / T.n) });
    if (top) list.push({ icon: I.calendar || I.pay, color: CAT.flow, t: `Best night: ${top.day}`, s: `${top.n} shifts`, v: money(top.tips), vs: 'a shift' });
  }
  return `<div class="block"><h2>Tips</h2>${rows(list)}</div>`;
}
function creditAll(card, M, b) {
  const cc = creditCards(M);
  const live = M.cards.filter(c => c.current), bal = sum(live.map(c => c.current.balance)), lim = sum(live.map(c => c.current.limit));
  const sum0 = cc.length > 1 ? `<div class="block"><h2>Every card</h2>${rows(cc.map(x => {
    const c = x.card, cur = c.current;
    return { icon: I.credit, color: CAT.credit, t: c.name, s: cur ? `${pct(cur.util, cur.util > 0 && cur.util < 0.01 ? 2 : 1)} used of ${money(cur.limit)}` : 'New card', v: money(cur ? cur.balance : 0, true) };
  }))}${lim ? note(`All together: ${money(bal, true)} of ${money(lim)}, ${pct(bal / lim, 1)} used.`) : ''}</div>` : '';
  const out = stackPages([
    M.fico.last && ['Credit score', CAT.score, score(card, M, b)],
    ...cc.map(x => [x.title, CAT.credit, credit(x, M, b)]),
  ]);
  out[1] = sum0 + out[1];
  return out;
}

/* ---- The save plan (home and Monthly Flow) ---- */
export function savePlan(M, { home = false } = {}) {
  const S = M.save;
  if (!S) return '';
  const tag = home ? 'button' : 'div', attrs = home ? ' type="button" data-open="flow"' : '';
  const ok = S.safe > 0;
  let h = `<div class="block"><h2>Your save plan</h2>
    <${tag} class="hc${home ? ' hc-btn' : ''}" style="--hc:${CAT.flow}"${attrs}>
      <span class="hc-eyebrow"><i>${I.flow}</i>Save every month</span>
      <div class="hc-big"><b>${ok ? money(S.safe) : money(0)}</b><span>${ok ? 'at least' : 'right now'}</span></div>
      <span class="hc-tline t-${ok ? 'up' : 'down'}">${ok
        ? `${money(S.more)} in a typical month${S.kept != null ? ` · you really kept ${money(S.kept)} a month lately` : ''}`
        : `A low month doesn't cover bills and spending: ${money(-S.safe)} short`}</span>
      <div class="sp-math">
        <div><span>Lowest month in, last ${S.months} (${esc(S.lowMonth.label)})</span><b>${money(S.low)}</b></div>
        <div><span>Bills</span><b>−${money(S.bills)}</b></div>
        <div><span>Card spending beyond bills</span><b>−${money(S.spend)}</b></div>
        <div class="sp-eq"><span>Safe to save</span><b>${signed(S.safe)}</b></div>
      </div>
    </${tag}></div>`;
  if (S.rate > 0) {
    const r = Math.round(S.rate * 100) + '%';
    h += `<div class="block"><h2>${home ? 'This month’s moves' : 'The rule'}</h2>` + rows([
      { icon: I.pay, color: CAT.flow, t: `Move ${r} of every paycheck`, s: `The day it lands, before you spend${S.cashAvg ? `, and ${r} of cash you deposit` : ''}` },
      ...S.moves.slice(0, home ? 2 : 4).map(p => ({ icon: I.calendar || I.pay, color: CAT.income, t: `${weekday(p.date)}, ${dateShort(p.date)}`, s: `${p.job}${p.listed ? '' : ' · estimated'} · ${money(p.takeHome)} in`, v: `Move ${money(p.move)}` })),
      { icon: I.trend, color: CAT.flow, t: `Sweep what's above ${money(S.low)}`, s: 'On the last day of each month, move whatever came in above your lowest month' },
    ]) + `</div>`;
  }
  if (home) return h;
  const next = [];
  if (S.ef) next.push(S.ef.left > 0
    ? { icon: I.shield || I.good, color: CAT.cash || CAT.flow, t: `Emergency fund: ${S.ef.months.toFixed(1)} of 6 months`, s: `Six months of bills and spending is ${money(S.ef.target)}${S.ef.monthsToGo ? ` · about ${S.ef.monthsToGo} months at a typical month` : ''}. Tips swing, so 6 beats 3.`, v: money(S.ef.left), vs: 'to go' }
    : { icon: I.good, color: CAT.flow, t: 'Emergency fund: 6 months covered', s: `${money(S.ef.have)} in checking, savings and your certificate`, v: 'Done' });
  if (S.loan) next.push({ icon: I.car || I.flag, color: CAT.bills, t: `${S.ef && S.ef.left > 0 ? 'Then: ' : ''}extra on the car loan`, s: `It charges ${pct(S.loan.apr, 2)}${S.certRate ? `; your certificate earns ${pct(S.certRate, 2)}` : ''}.${S.loan.extra100 ? ` $100 more a month saves ${money(S.loan.extra100.saved)} and ends it ${S.loan.extra100.sooner} months sooner.` : ''}`, v: pct(S.loan.apr, 2), vs: 'APR' });
  const streak = Math.max(0, ...M.cards.map(c => c.streak || 0));
  if (M.cards.length) next.push({ icon: I.credit || I.good, color: CAT.credit, t: 'Keep paying cards in full', s: `${streak} months in a row. A balance carried costs more interest than any saving earns.`, v: streak ? 'On track' : 'Start' });
  if (next.length) h += `<div class="block"><h2>Where it goes, in order</h2>${rows(next)}</div>`;
  if (S.cardAvg != null) {
    const up = S.spend3 != null && S.spend3 > S.spend + 25;
    h += `<div class="block"><h2>Biggest lever</h2>` + rows([{ icon: I.card || I.bills, color: CAT.bills, t: 'Card spending beyond bills',
      s: `${up ? `${money(S.spend3)} a month the last 3 months, up from ${money(S.spend)}. ` : ''}Every $100 less a month is $1,200 more saved a year.`, v: money(S.spend), vs: '/ month' }]) + `</div>`;
  }
  return h;
}

/* ---- Monthly Flow ---- */
function flow(card, M, b) {
  const target = M.save?.safe > 0 ? M.save.safe : M.saveMonthly, O = M.outlook, K = M.kept, T = M.thisMonth;
  const spendM = M.save?.spend || 0;
  const full = M.months.filter(m => !m.future && !m.partial && m.total > 0);
  const leftOf = m => r2(m.total - M.billsMonthly);

  /* past: what the plan said next to what really landed in your accounts */
  let past;
  if (K?.ratio != null) {
    const pc = chart({
      kind: 'pair', color: CAT.flow, goal: { v: target }, label: 'Plan and kept, by month',
      cols: K.months.map(x => ({ label: MONTHS[x.date.getMonth()], a: x.change, b: x.plan, x })),
      read: c => `${monthYear(c.x.date)} · plan ${signed(c.b)} · accounts ${signed(c.a)}`,
    });
    past = hc({
      cat: 'flow', icon: 'flow', eyebrow: `What you kept · ${M.year}`, big: signed(K.actual), unit: 'in your accounts',
      label: `Your plan (take-home minus bills) said ${signed(K.plan)}.`,
      tline: `You kept ${pct(Math.max(0, K.ratio))} of the plan`, tone: K.ratio >= 0.9 ? 'up' : 'down',
      body: b.slot(pc) + key([['sq2', 'Plan'], ['sq', 'Kept'], ['goal', M.save ? 'Save plan' : 'Savings goal']]),
    }) + stats([
      { l: 'Best month', v: signed(K.best.change), s: monthYear(K.best.date) },
      { l: 'Toughest month', v: signed(K.worst.change), s: monthYear(K.worst.date) },
      { l: 'Beat the plan', v: `${K.beat}<em> of ${K.months.length}</em>`, s: 'months' },
      { l: 'Kept a month', v: signed(K.actual / K.months.length), s: 'on average' },
    ]) + note('Kept is the change in checking, savings and your certificate. Money moved to an account Wallet can’t see shows up as a swing.');
  } else {
    const cols = full.map(m => ({ label: m.label, v: leftOf(m), m }));
    const hi = best(cols, c => c.v), lo = worst(cols, c => c.v);
    past = hc({
      cat: 'flow', icon: 'flow', eyebrow: `Left over · ${M.year}`, big: signed(sum(cols.map(c => c.v))), unit: 'after bills',
      label: `Take-home minus today’s bills, ${cols.length} full months`,
      body: b.slot(chart({ kind: 'bar', color: CAT.flow, goal: { v: target }, label: 'Left over each month', cols, read: c => `${c.label} · took home ${money(c.m.total)} → ${signed(c.v)}` }))
        + key([['sq', 'Left over'], ['goal', 'Savings goal']]),
    }) + (cols.length ? stats([
      { l: 'Best month', v: signed(hi.v), s: hi.label },
      { l: 'Toughest month', v: signed(lo.v), s: lo.label },
      { l: 'Beat the goal', v: `${cols.filter(c => c.v >= target).length}<em> of ${cols.length}</em>`, s: 'months' },
      { l: 'Average', v: signed(mean(cols.map(c => c.v))), s: 'a month' },
    ]) : '');
  }

  /* now: this month, the plan, the goal */
  let now = M.save ? savePlan(M) : hc({
    cat: 'flow', icon: 'flow', eyebrow: 'Left over', big: signed(M.left.mid), unit: 'a Mid month', label: `${money(M.sc.mid)} in, ${money(M.billsMonthly)} in bills`,
  });
  now += M.goals.filter(g => (!M.save && g.id === 'save') || g.id.startsWith('sheet-')).map(goalCard).join('');

  /* ahead: month by month, 3 months to a year */
  const OM = O.months.slice(1), tail = full.slice(-3).map(m => ({ label: m.label, v: leftOf(m) - spendM }));
  const fc = ranged(OM, part => chart({
    kind: 'range', color: CAT.flow, goal: { v: target }, split: tail.length, label: 'What you can save ahead',
    cols: [...tail, ...part.map(x => ({ label: MONTHS[x.m], v: x.left - spendM, lo: x.leftLo - spendM, hi: x.leftHi - spendM, proj: true, x }))],
    read: c => (c.proj ? `${monthYear(c.x.date)} · about ${signed(c.v)} to save (${signed(c.lo)} to ${signed(c.hi)})${c.x.extra.some(Boolean) ? ' · extra payday' : ''}` : `${c.label} · ${signed(c.v)} after bills and spending`),
  }), { opts: NEXT, start: '3M', ahead: true });
  const n3 = O.ahead.slice(1), tot = sum(n3.map(x => x.left - spendM)), y = OM[OM.length - 1], yTot = y ? y.cum - spendM * O.months.length : null;
  let ahead = hc({
    cat: 'flow', icon: 'trend', eyebrow: `Next ${n3.length} months`, big: signed(tot), unit: 'to save',
    label: `Your pay rhythm, minus bills${spendM ? ` and ${money(spendM)} a month of card spending` : ''}`,
    tline: tot >= target * n3.length ? `Covers ${n3.length} months of the plan (${money(target * n3.length)})` : `${money(target * n3.length - tot)} short of the plan`, tone: tot >= target * n3.length ? 'up' : 'down',
    body: b.slot(fc) + key([['dot', 'Actual'], ['proj', 'Expected'], ['rng', 'Likely range'], ['goal', 'Save plan']]),
  }) + stats([
    ...n3.map(x => ({ l: monthYear(x.date), v: signed(x.left - spendM), s: `${money(x.income)} in${x.extra.some(Boolean) ? ' · extra payday' : ''}` })),
    ...(y ? [{ l: `Through ${monthYear(y.date)}`, v: signed(yTot), s: 'if spending stays where it is' }] : []),
  ]);
  return [past, now, ahead];
}

/* ---- Income ---- */
function income(card, M, b) {
  const O = M.outlook, T = M.thisMonth, full = M.full;
  const cashK = M.ytd.cash > 0 ? ' + cash deposits' : '';
  const jobKey = M.jobs.length > 1 ? [['sq', M.jobs[0].name], ['sq2', M.jobs.slice(1).map(j => j.name).join(' + ') + cashK]] : [['sq', (M.jobs[0]?.name || 'Take-home') + cashK]];
  const byJob = (by, counts, cash) => (M.jobs.length > 1 || cash ? ' · ' + [...M.jobs.map((j, i) => `${j.name} ${money(by[i])}${counts ? ` (${counts[i]} paydays)` : ''}`), ...(cash ? [`cash deposits ${money(cash)}`] : [])].join(', ') : '');

  /* past: this year month by month, then year by year */
  const stack = chart({
    kind: 'stack', color: CAT.income, label: 'Take-home by month',
    cols: full.map(m => ({ label: m.label, a: m.byJob[0] || 0, b: sum(m.byJob.slice(1)) + (m.cash || 0), m })),
    read: c => `${c.label} · ${money(c.m.total)}${byJob(c.m.byJob, null, c.m.cash)}`,
  });
  const top = best(full, m => m.total), perHour = M.ytd.hours ? (M.ytd.paystubs - M.ytd.earlier + M.ytd.earlierTax) / M.ytd.hours : null; // listed checks only
  let past = hc({
    cat: 'income', icon: 'income', eyebrow: `Take-home · ${M.year}`, big: money(M.ytd.takeHome), unit: 'so far',
    label: M.ytd.cash > 0 ? `${money(M.ytd.paystubs)} on paystubs + ${money(M.ytd.cash)} in cash deposits no paystub shows` : `About ${money(M.avgMonth)} a month lately`,
    tline: M.trend != null ? `${trendLine(M.trend)} a month vs the 6 months before` : '', tone: M.trend >= 0 ? 'up' : 'down',
    body: b.slot(stack) + key(jobKey),
  }) + stats([
    { l: 'Gross', v: money(M.ytd.gross), s: `${M.ytd.checks} paychecks` },
    { l: 'Taxes', v: money(M.ytd.tax), s: M.ytd.gross ? pct(M.ytd.tax / M.ytd.gross) + ' of gross' : '' },
    { l: 'Hours', v: Math.round(M.ytd.hours).toLocaleString('en-US'), s: perHour ? `${money(perHour, true)}/hr take-home` : '' },
    { l: 'Best month', v: top ? money(top.total) : '–', s: top?.label || '' },
  ]);
  if (M.yearly.length > 1) {
    const Y = M.yearly, first = Y[0].year, lastY = Y[Y.length - 1], est = Y.some(y => y.estimate);
    const what = y => (y.source === 'W-2' ? `gross, ${y.what || 'W-2'}` : y.source === 'paystubs' ? 'gross, paystubs (every job)' : `deposited from work, bank statements${y.months < 12 ? ` (${y.months} months)` : ''}`);
    past += hc({
      cat: 'income', icon: 'trend', eyebrow: 'Year by year', big: money(lastY.v), unit: `in ${lastY.year}`,
      label: est ? 'Gross from W-2s and paystubs; years without one use what your bank shows came in from work' : `W-2s before ${lastY.year}, paystubs for ${lastY.year}`,
      body: b.slot(chart({
        kind: 'bar', color: CAT.income, label: 'Pay by year', hint: 'Tap a year',
        cols: Array.from({ length: lastY.year - first + 1 }, (_, i) => { const yr = first + i, y = Y.find(x => x.year === yr); return { label: String(yr), v: y ? y.v : null, y, yr, proj: y?.estimate }; }),
        read: c => (c.y ? `${c.yr} · ${money(c.y.v, true)} ${what(c.y)}${c.y.gross != null && c.y.deposited != null ? ` · ${money(c.y.deposited)} deposited` : ''}` : `${c.yr} · no W-2 or bank data`),
      })) + (est ? key([['sq', 'Gross (W-2 or paystubs)'], ['proj', 'Deposited from work (bank)']]) : ''),
    });
  }
  past += sec('By job', rows(M.jobs.map(j => {
    const a = j.actual.filter(s => s.date.getFullYear() === M.year), hrs = sum(a.map(s => (s.hours || 0) + (s.otHours || 0))), listed = sum(a.map(s => s.takeHome));
    const th = listed + (j.earlier?.takeHome || 0);
    return { icon: I.income, color: CAT.income, t: j.name, s: `${j.role}${j.rate ? ` · ${money(j.rate, true)}/hr` : ''}${hrs ? ` · ${money(listed / hrs, true)}/hr take-home` : ''}`, v: money(th), vs: hrs ? `${Math.round(hrs).toLocaleString('en-US')} hrs` : '' };
  })));

  /* now: this month, the next paydays, what a month really looks like per job */
  let now = T ? hc({
    cat: 'income', icon: 'income', eyebrow: `${monthName(T.date.getMonth())} so far`, big: money(T.sofar), unit: 'take-home',
    label: `About ${money(T.income)} expected by the end of the month`,
    body: `<div class="tm-bar"><i style="--p:${clamp01(T.income ? T.sofar / T.income : 0).toFixed(3)}"></i></div>`,
  }) : '';
  now += sec('Next paydays', rows(M.paydays.slice(0, 4).map(p => ({
    icon: I.pay, color: CAT.income, t: `${weekday(p.date)}, ${dateShort(p.date)}`, s: p.job + (p.listed ? '' : ' · estimated'),
    v: (p.listed ? '' : '≈ ') + money(p.amount, p.listed), vs: p.tips >= 1 ? `+ ${money(p.tips)} tips` : '',
  }))));
  if (M.lmh?.length) {
    now += sec('Your real Low · Mid · High', rows(M.lmh.map(x => ({
      icon: I.pay, color: CAT.income, t: x.job, s: `Low ${money(x.month.low)} · High ${money(x.month.high)}${x.sheet?.mid != null ? ` · sheet Mid ${money(x.sheet.mid)}` : ''}`,
      v: money(x.month.mid), vs: 'Mid month',
    }))), `From each job’s last ${Math.max(...M.lmh.map(x => x.periods))} pay periods, ${M.lmh[0].usual} paydays a month`);
  }
  const last3 = full.slice(-3), act = mean(last3.map(m => m.total));
  if (M.sc.mid && last3.length) now += goalCard({
    cat: 'income', icon: 'income', name: 'Reach your Mid month', big: money(act), unit: 'last 3 months',
    label: `Mid month is ${money(M.sc.mid)}`, progress: act / M.sc.mid,
    state: act >= M.sc.mid ? 'good' : act >= M.sc.mid * 0.9 ? 'mid' : 'bad', word: act >= M.sc.mid ? 'Hitting it' : act >= M.sc.mid * 0.9 ? 'Close' : 'Below',
    note: act >= M.sc.mid ? `${money(act - M.sc.mid)} a month above plan.` : `${money(M.sc.mid - act)} a month under plan.`,
  });

  /* ahead */
  const OM = O.months.slice(1), tail = full.slice(-3).map(m => ({ label: m.label, v: m.total }));
  const fc = ranged(OM, part => chart({
    kind: 'range', color: CAT.income, label: 'Income ahead', goal: M.sc.mid ? { v: M.sc.mid } : null, split: tail.length,
    cols: [...tail, ...part.map(x => ({ label: MONTHS[x.m], v: x.income, lo: x.lo, hi: x.hi, proj: true, x }))],
    read: c => (c.proj ? `${monthYear(c.x.date)} · about ${money(c.v)} (${money(c.lo)} – ${money(c.hi)}) · ${M.jobs.map((j, i) => `${c.x.counts[i]} ${j.name}`).join(' + ')} paydays` : `${c.label} · took home ${money(c.v)}`),
  }), { opts: NEXT, start: '3M', ahead: true });
  const n3 = O.ahead.slice(1), tot = sum(n3.map(x => x.income));
  const ahead = hc({
    cat: 'income', icon: 'trend', eyebrow: `Next ${n3.length} months`, big: money(tot), unit: 'take-home',
    label: 'Paydays in each month × what a pay period usually brings home',
    tline: M.sc.mid ? (tot >= M.sc.mid * n3.length ? 'At or above your Mid month' : `${money(M.sc.mid * n3.length - tot)} under your Mid months`) : '', tone: tot >= M.sc.mid * n3.length ? 'up' : 'down',
    body: b.slot(fc) + key([['dot', 'Actual'], ['proj', 'Expected'], ['rng', 'Likely range'], ['goal', 'Mid month']]),
  }) + stats([
    ...n3.map(x => ({ l: monthYear(x.date), v: money(x.income), s: M.jobs.map((j, i) => `${x.counts[i]}× ${j.name}`).join(' · ') })),
    ...(O.perHour ? [{ l: 'Per extra hour', v: money(O.perHour, true), s: 'take-home' }] : []),
  ]);
  return [past, now, ahead];
}

/* ---- Bills ---- */
function bills(card, M, b) {
  const groups = M.bills.groups, cur = groups;
  const items = cur.flatMap(g => g.items), ratio = M.sc.mid ? M.billsMonthly / M.sc.mid : null;

  /* past: what really went on your cards, every month you have */
  const S = M.spend;
  let past;
  if (S) {
    const node = ranged(S.list, part => chart({
      kind: 'bar', color: CAT.bills, label: 'Card spending by month',
      cols: part.map(x => ({ label: mlab(x.date, wide(part)), v: x.total, x })),
      read: c => `${monthYear(c.x.date)} statements · ${money(c.v)}${Object.keys(c.x.by).length > 1 ? ': ' + Object.entries(c.x.by).map(([k, v]) => `${k.replace(/\s+credit$/i, '')} ${money(v)}`).join(', ') : ''}`,
    }), { opts: PAST, start: '1Y' });
    const d = S.avgPrev12 != null ? S.avg12 - S.avgPrev12 : null;
    past = hc({
      cat: 'bills', icon: 'card', eyebrow: 'Spent on your cards', big: money(S.avg12), unit: '/ month',
      label: 'Last 12 statement months, every card (card-paid bills included)',
      tline: d != null ? `${trendLine(d)} a month vs the year before` : '', tone: d <= 0 ? 'up' : 'down',
      body: b.slot(node) + key([['sq', 'Purchases on statements']]),
    }) + stats([
      ...S.years.slice(-2).map(y => ({ l: String(y.year), v: money(y.total), s: `${money(y.total / y.months)}/mo · ${y.months} months` })),
      { l: 'Biggest month', v: money(S.max.total), s: monthYear(S.max.date) },
      { l: 'Interest paid', v: money(S.interestAll, true), s: Object.entries(S.interest).map(([y, v]) => `${y}: ${money(v, true)}`).join(' · ') || 'never' },
    ]);
  } else past = note('Card statements in your sheet fill in what you spent each month.');

  /* now: the bills, folded by group */
  let now = hc({
    cat: 'bills', icon: 'bills', eyebrow: 'Bills', big: money(M.billsMonthly), unit: '/ month',
    label: `${items.length} bills · ${money(M.billsMonthly * 12)} a year`,
    tline: ratio != null ? `${pct(ratio)} of a Mid month’s take-home` : '', tone: ratio <= 0.5 ? 'up' : 'down',
  }) + [...cur].sort((a, z) => z.total - a.total).map(g => fold(g.name, money(g.total, true), rows(g.items.map(i => ({
    t: i.name, tag: i.estimate ? 'estimate' : '', s: i.card || '', v: money(i.amount, true),
  })))) ).join('');
  now += goalCard({
    cat: 'bills', icon: 'bills', name: 'Bills under half of take-home', big: ratio != null ? pct(ratio) : '–', unit: 'of a Mid month',
    label: `${money(M.billsMonthly)} of ${money(M.sc.mid)}`, progress: ratio != null ? 1 - Math.max(0, ratio - 0.5) / 0.5 : 0,
    state: ratio <= 0.5 ? 'good' : ratio <= 0.6 ? 'mid' : 'bad', word: ratio <= 0.5 ? 'On track' : ratio <= 0.6 ? 'A bit high' : 'High',
    note: ratio <= 0.5 ? `${money(M.sc.mid * 0.5 - M.billsMonthly)} of room under 50%.` : `${money(M.billsMonthly - M.sc.mid * 0.5)} over 50%.`,
  });
  const est = groups.flatMap(gr => gr.items.filter(i => i.estimate).map(i => ({ ...i, group: gr.name })));
  if (est.length) now += sec('Estimates to confirm', rows(est.map(i => ({ t: i.name, s: i.group, v: money(i.amount, true) }))), 'Marked ^ in your sheet');

  /* ahead: the next year of bills */
  const P = M.proj;
  let ahead = hc({
    cat: 'bills', icon: 'trend', eyebrow: 'Next 12 months', big: money(M.billsMonthly * 12), unit: 'in bills',
    label: 'Today’s bills, every month',
    body: b.slot(chart({
      kind: 'stack', color: CAT.bills, label: 'Bills over the next 12 months',
      cols: P.map((p, i) => ({ label: p.label, b: M.billsMonthly * (i + 1), a: 0, date: p.date })),
      read: c => `By ${monthYear(c.date)} · ${money(c.b)} in bills`,
    })) + key([['sq2', 'Bills']]),
  });
  return [past, now, ahead];
}

/* ---- Credit score ---- */
function score(card, M, b) {
  const f = M.fico, last = f.last, first = f.actual[0];
  const past = hc({
    cat: 'score', icon: 'score', eyebrow: 'Credit score', big: signedInt(last.score - first.score), unit: `since ${monthName(first.m)}`,
    label: `From ${first.score} to ${last.score}`,
    body: b.slot(chart({
      kind: 'line', color: CAT.score, band: [740, 799], label: 'Credit score by month', minPad: 6, fmt: v => String(Math.round(v)),
      cols: f.actual.map(x => ({ label: monthName(x.m), v: x.score, d: x.delta })),
      read: c => `${c.label} · ${c.v}${c.d != null ? ` (${signedInt(c.d)})` : ''} · ${scoreBand(c.v)}`,
    })) + key([['dot', 'Score'], ['band', 'Very good (740–799)']]),
  }) + stats([
    { l: 'Highest', v: String(f.best.score), s: monthName(f.best.m) },
    { l: 'Lowest', v: String(f.worst.score), s: monthName(f.worst.m) },
  ]);
  const now = hc({
    cat: 'score', icon: 'score', eyebrow: 'Credit score', big: String(last.score), unit: scoreBand(last.score),
    label: `FICO Score 8 · ${monthName(last.m)}`,
    tline: f.delta != null ? `${f.delta >= 0 ? '▲' : '▼'} ${Math.abs(f.delta)} since last month` : '', tone: f.delta >= 0 ? 'up' : 'down',
  }) + M.goals.filter(x => x.id === 'fico' || x.id === 'util').map(goalCard).join('')
    + sec('What moves it most', rows([
      { icon: I.card, color: CAT.credit, t: 'Utilization', s: 'Under 10% when statements close', v: pct(M.util.value ?? 0, 1) },
      { icon: I.good, color: CAT.flow, t: 'Paid in full', s: 'Your longest current streak', v: `${Math.max(0, ...M.cards.map(c => c.streak))} mo` },
      { icon: I.info, color: CAT.score, t: 'New accounts', s: 'A new card dips it briefly', v: String(M.cards.filter(c => c.isNew).length) },
    ]));
  const nx = f.forecast[0];
  const ahead = hc({
    cat: 'score', icon: 'trend', eyebrow: 'Where it’s heading', big: `${Math.round(nx.low)}–${Math.round(nx.high)}`, unit: monthName(nx.m),
    label: nx.fromSheet ? 'Next month, from your sheet' : 'Next month, from your recent trend',
    tline: `${f.slope >= 0 ? '▲' : '▼'} ${Math.abs(f.slope).toFixed(1)} points a month lately`, tone: f.slope >= 0 ? 'up' : 'down',
    body: b.slot(chart({
      kind: 'range', color: CAT.score, band: [740, 799], minPad: 6, fmt: v => String(Math.round(v)), label: 'Score forecast', split: Math.min(6, f.actual.length),
      cols: [...f.actual.slice(-6).map(x => ({ label: monthName(x.m), v: x.score })), ...f.forecast.map(x => ({ label: monthName(x.m), v: Math.round(x.score), lo: x.low, hi: x.high, proj: true, sheet: x.fromSheet }))],
      read: c => (c.proj ? `${c.label} · likely ${c.lo}–${c.hi}${c.sheet ? ' (your sheet)' : ''}` : `${c.label} · ${c.v}`),
    })) + key([['dot', 'Actual'], ['rng', 'Likely range'], ['band', 'Very good']]),
  }) + note('The range widens the further out it goes. Paying cards before statements close moves it fastest.');
  return [past, now, ahead];
}

/* ---- Accounts: checking, savings, the certificate and the car loan (history sheet) ---- */
function accounts(card, M, b) {
  const A = M.accounts, L = A.loan, last = A.last, ef = M.billsMonthly * 6;

  /* past: every month since the first statement, year by year, the loan */
  const node = ranged(A.series, part => chart({
    kind: 'stack', color: CAT.cash, label: 'Cash by month', goal: ef ? { v: ef } : null,
    cols: part.map(m => ({ label: mlab(m.date, wide(part)), a: Math.max(0, m.savings + m.cert), b: Math.max(0, m.checking), m })),
    read: c => `${monthYear(c.m.date)} · ${money(c.m.total)}: checking ${money(c.m.checking)}, savings ${money(c.m.savings)}${c.m.cert ? `, certificate ${money(c.m.cert)}` : ''}`,
  }), { opts: PAST, start: '1Y' });
  let past = hc({
    cat: 'cash', icon: 'save', eyebrow: `Since ${monthYear(A.series[0].date)}`, big: money(A.cash), unit: 'now',
    label: `Highest ${money(best(A.series, m => m.total).total)} · ${A.series.length} months of statements`,
    tline: A.change12 != null ? `${trendLine(A.change12)} over 12 months` : '', tone: (A.change12 || 0) >= 0 ? 'up' : 'down',
    body: b.slot(node) + key([['sq', 'Savings & certificate'], ['sq2', 'Checking'], ['goal', '6 months of bills']]),
  }) + sec('Year by year', rows([...A.years].reverse().map(y => ({
    t: String(y.year), s: `Low ${money(y.low)} · High ${money(y.high)}`, v: money(y.end), vs: `${signed(y.change)} over the year`,
  }))), 'Balance on each year’s last statement');
  if (L) {
    past += hc({
      cat: 'cash', icon: 'flag', eyebrow: L.name, big: money(L.paid), unit: 'paid off',
      label: `${money(L.original)} borrowed · ${money(L.interestYear)} interest in ${L.asOf.getFullYear()}`,
      body: b.slot(chart({
        kind: 'line', color: CAT.cash, label: 'Car loan balance',
        cols: L.history.map(h => ({ label: mlab(h.date, wide(L.history)), v: h.balance, d: h.date })),
        read: c => `${monthYear(c.d)} · ${money(c.v, true)} left`,
      })),
    });
  }

  /* now */
  let now = hc({
    cat: 'cash', icon: 'save', eyebrow: 'Cash on hand', big: money(A.cash), unit: `${monthName(last.date.getMonth())} ${last.date.getDate()}`,
    label: `Checking, savings${A.certBal ? ' and your certificate' : ''}, last statement`,
    tline: A.months != null ? `${A.months.toFixed(1)} months of bills` : '', tone: A.months >= 6 ? 'up' : 'down',
  }) + stats([
    { l: 'Checking', v: money(A.checking), s: last.label },
    { l: 'Savings', v: money(A.savings), s: last.label },
    { l: 'Certificate', v: A.cert ? money(A.cert.balance) : '–', s: A.cert ? `${A.cert.rate ? pct(A.cert.rate, 2) + ' · ' : ''}until ${A.cert.matures ? `${dateShort(A.cert.matures)} ${A.cert.matures.getFullYear()}` : '–'}` : 'none open' },
    { l: 'Car loan', v: L ? money(L.balance) : '–', s: L ? `${money(L.payment, true)} a month` : 'none' },
  ]) + M.goals.filter(g => g.id === 'emergency' || g.id === 'loan').map(goalCard).join('');

  /* ahead: cash from your plan, scaled by what you've really kept, then the loan */
  const tail = A.series.slice(-4).map(m => ({ label: MONTHS[m.date.getMonth()], v: m.total, d: m.date }));
  const fc = ranged(A.future, part => chart({
    kind: 'range', color: CAT.cash, label: 'Cash ahead', split: tail.length, goal: ef ? { v: ef } : null,
    cols: [...tail, ...part.map(x => ({ label: x.label, v: x.total, lo: x.lo, hi: x.hi, proj: true, d: x.date, x }))],
    read: c => (c.proj ? `${monthYear(c.d)} · about ${money(c.v)} (${money(c.lo)} – ${money(c.hi)})` : `${monthYear(c.d)} · ${money(c.v)}`),
  }), { opts: NEXT, start: '3M', ahead: true });
  const end = A.ahead[A.ahead.length - 1] || A.future[0];
  let ahead = end ? hc({
    cat: 'cash', icon: 'trend', eyebrow: 'Cash ahead', big: money(end.total), unit: `by ${monthYear(end.date)}`,
    label: A.ratio != null ? `Your plan for each month × the ${pct(A.ratio)} of it you’ve really kept this year` : `At your 12-month pace of ${signed(A.pace)} a month`,
    tline: `${money(end.lo)} to ${money(end.hi)}`, tone: 'flat',
    body: b.slot(fc) + key([['dot', 'Actual'], ['proj', 'Expected'], ['rng', 'Likely range'], ['goal', '6 months of bills']]),
  }) : '';
  if (L?.payoff) {
    const pts = L.payoff.pts.filter((p, i, a) => p.date.getMonth() === 11 || i === a.length - 1);
    ahead += hc({
      cat: 'cash', icon: 'flag', eyebrow: 'Car loan payoff', big: monthYear(L.payoff.end), unit: `${L.payoff.months} payments`,
      label: `About ${money(L.payoff.interest)} more interest at ${money(L.payment, true)} a month`,
      body: b.slot(chart({
        kind: 'line', color: CAT.cash, zero: true, label: 'Car loan payoff', hint: 'Tap a year',
        cols: [{ label: `’${String(L.asOf.getFullYear()).slice(2)}`, v: L.balance, d: L.asOf }, ...pts.map(p => ({ label: `’${String(p.date.getFullYear()).slice(2)}`, v: p.balance, proj: true, d: p.date }))],
        read: c => `${monthYear(c.d)} · ${money(c.v)} left`,
      })) + key([['dot', 'Now'], ['proj', 'Expected']]),
    }) + sec('Pay a little extra', rows(L.extra.map(x => ({
      icon: I.flag, color: CAT.cash, t: `+${money(x.extra)} a month`, s: `Done ${monthYear(x.end)}`, v: `${x.sooner} mo sooner`, vs: `saves ${money(x.saved)}`,
    }))), 'Estimated at a fixed monthly rate');
  }
  if (A.cert?.matures) ahead += note(`Your certificate (${money(A.cert.balance)}) unlocks ${dateShort(A.cert.matures)}, ${A.cert.matures.getFullYear()}.`);
  return [past, now, ahead];
}

/* a planned row that looks copied from another card's */
const copiedNote = c => (c.copied ? note(`Its ${c.copied.label} row in your sheet repeats ${c.copied.copiedFrom}'s (${money(c.copied.purchases)} spent, ${money(c.copied.payments)} paid), so Wallet leaves it out. Put this card's own plan in that row.`) : '');

/* ---- a credit card ---- */
function credit(card, M, b) {
  const c = card.card, cur = c.current, goal = c.goalUtil ?? 0.1;
  const goalTxt = goal > 0 ? `under ${pct(goal, goal < 0.1 ? 2 : 0)}` : '$0';
  if (c.isNew) {
    return [
      note('No statements yet. They show up here once the first one is in your sheet.'),
      hc({ cat: 'credit', icon: 'credit', eyebrow: c.name, big: money(cur?.limit), unit: 'limit', label: 'New card · no statements yet' }),
      hc({ cat: 'credit', icon: 'trend', eyebrow: 'First statement', big: c.next ? money(c.next.balance, true) : '–', unit: 'balance', label: c.next ? `Planned: ${money(c.next.purchases)} spent, ${money(c.next.payments)} paid` : c.copied ? 'No plan of its own yet' : 'Nothing planned in your sheet yet' })
        + copiedNote(c),
    ];
  }
  /* past: every statement you have */
  const node = ranged(c.all, part => chart({
    kind: 'bar', color: CAT.credit, label: 'Purchases by statement', hint: 'Tap a statement',
    cols: part.map(s => ({ label: mlab(s.date, wide(part)), v: s.purchases, s })),
    read: k => `${dateShort(k.s.date)} ${k.s.date.getFullYear()} · bought ${money(k.s.purchases, true)}, paid ${money(k.s.payments, true)}, balance ${money(k.s.balance, true)}${k.s.interest ? `, interest ${money(k.s.interest, true)}` : ''}`,
  }), { opts: PAST, start: '1Y' });
  const intYears = Object.entries(c.interestByYear || {}).filter(([, v]) => v > 0);
  const past = hc({
    cat: 'credit', icon: 'credit', eyebrow: `Since ${monthYear(c.since)}`, big: money(c.avg12), unit: '/ month',
    label: `Average purchases, last ${Math.min(12, c.all.length)} statements`,
    body: b.slot(node) + key([['sq', 'Purchases']]),
  }) + stats([
    { l: 'Statements', v: String(c.all.length), s: `since ${monthYear(c.since)}` },
    { l: 'Biggest', v: money(c.maxStatement.purchases), s: monthYear(c.maxStatement.date) },
    { l: 'Paid in full', v: `${c.streak}<em> in a row</em>`, s: c.all.length > 1 ? `${c.paidOff} of ${c.all.length - 1} paid off` : 'first statement' },
    { l: 'Interest paid', v: money(sum(intYears.map(([, v]) => v)), true), s: intYears.map(([y, v]) => `${y}: ${money(v, true)}`).join(' · ') || 'never' },
  ]);
  /* now */
  const recent = c.all.slice(-6);
  const tone = cur.util <= Math.max(goal, 0.0001) + 0.0001 ? 'up' : cur.util <= 0.3 ? 'flat' : 'down';
  const now = hc({
    cat: 'credit', icon: 'credit', eyebrow: `${dateShort(cur.date)} statement`, big: money(cur.balance, true), unit: 'balance',
    label: `${money(cur.available)} available of ${money(cur.limit)}${cur.availNote ? ' (worked out, check your sheet)' : ''}`,
    tline: `${pct(cur.util, cur.util > 0 && cur.util < 0.01 ? 2 : 1)} used · goal ${goalTxt}`, tone,
    body: b.slot(chart({
      kind: 'line', color: CAT.credit, band: [0, goal || 0.001], zero: true, fmt: v => pct(v, v && v < 0.1 ? 1 : 0), label: 'Utilization', hint: 'Tap a statement',
      cols: recent.map(s => ({ label: mlab(s.date, wide(recent)), v: s.util, s })),
      read: k => `${dateShort(k.s.date)} · ${pct(k.v, 2)} used (${money(k.s.balance, true)} of ${money(k.s.limit)})`,
    })) + key(goal > 0 ? [['dot', 'Used'], ['band', 'Goal zone']] : [['dot', 'Used']]),
  }) + stats([
    { l: 'Limit', v: money(cur.limit), s: c.limitUps.length ? `raised ${monthYear(c.limitUps[c.limitUps.length - 1].date)}` : '' },
    { l: 'Paid in full', v: `${c.streak}<em> mo</em>`, s: 'in a row' },
  ]);
  /* ahead: the next statements, planned in your sheet or estimated */
  const tail = c.all.slice(-4), n = c.ahead[0];
  const ahead = hc({
    cat: 'credit', icon: 'trend', eyebrow: 'Next statement', big: n ? money(n.balance, true) : '–', unit: 'balance',
    label: n ? `${monthYear(n.date)} · ${n.estimate ? 'estimated from your last 3' : 'planned in your sheet'}` : '',
    tline: n ? `${money(n.purchases)} spent · ${money(n.payments)} paid` : '', tone: 'flat',
    body: b.slot(chart({
      kind: 'bar', color: CAT.credit, label: 'Statements ahead', split: tail.length, hint: 'Tap a statement',
      cols: [...tail.map(s => ({ label: MONTHS[s.date.getMonth()], v: s.purchases, s })), ...c.ahead.map(s => ({ label: MONTHS[s.date.getMonth()], v: s.purchases, s, proj: true }))],
      read: k => `${monthYear(k.s.date)}${k.proj ? (k.s.estimate ? ` (estimate${k.s.lastYear != null ? `; a year earlier ${money(k.s.lastYear)}` : ''})` : ' (planned)') : ''} · ${money(k.s.purchases, true)} spent, balance ${money(k.s.balance, true)}`,
    })) + key([['sq', 'Purchases'], ['proj', 'Planned or estimated']]),
  }) + (n ? stats([
    { l: 'Expected use', v: pct(cur.limit ? (n.balance || 0) / cur.limit : 0, 2), s: `goal ${goalTxt}` },
    { l: 'Score effect', v: (n.balance || 0) <= cur.limit * 0.1 ? 'Helps' : 'Drags', s: (n.balance || 0) <= cur.limit * 0.1 ? 'under 10% used' : 'over 10% used' },
  ]) : '');
  return [past, now, ahead + copiedNote(c)];
}

export { hc, rows, sec, fold, note };
