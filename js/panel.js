/* The planner that opens out of a card: Overview, Goals, Forecast.
   The card lifts out of the wallet and becomes the panel's header (a FLIP animation); swipe the
   header down or tap the chevron to put it back. Charts follow the Health page's style. */
import { chart, key, shares, stats } from './charts.js';
import { money, signed, short, pct, esc, monthName, monthYear, dateShort, weekday, signedInt, MONTHS } from './format.js';
import { CAT, scoreBand, addMonths, AHEAD } from './model.js';
import { I } from './icons.js';
import { face } from './cards.js';

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const mean = a => (a.length ? sum(a) / a.length : 0);
const clamp01 = v => Math.max(0, Math.min(1, v || 0));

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
        <div class="hero-slot"><div class="card hero t-${card.theme}">${face(card, M)}<i class="sheen"></i></div></div>
        <div class="p-content">
          <div class="seg" role="tablist">
            <button class="on" role="tab" aria-selected="true" data-tab="0">Overview</button>
            <button role="tab" aria-selected="false" data-tab="1">Goals</button>
            <button role="tab" aria-selected="false" data-tab="2">Forecast</button>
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
  const hero = root.querySelector('.hero');
  const slot = root.querySelector('.hero-slot');
  slot.style.setProperty('--hh', (slot.clientWidth / 1.586).toFixed(1) + 'px');

  state = { root, card, fromEl, hero, pages, tab: 0, onClose, reduce };
  setTab(0, true);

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
    if (sheet.scrollTop > 2 || !state) return;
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
const note = t => `<p class="p-note">${esc(t)}</p>`;
const trendLine = (v, unit = '', fmt = money) => (v == null ? '' : `${v >= 0 ? '▲' : '▼'} ${fmt(Math.abs(v))}${unit}`);

/* ---------------- pages per card ---------------- */
function buildPages(card, M) {
  const b = builder();
  const fn = { flow, income, bills, score, credit, accounts }[card.kind];
  const [o, g, f] = fn(card, M, b);
  return [b.page(o), b.page(g), b.page(f)];
}

/* ---- Monthly Flow ---- */
function flow(card, M, b) {
  const target = M.saveTarget ? M.saveTarget / 12 : M.sc.mid * M.saveRate;
  const O = M.outlook;
  const past = M.months.filter(m => !m.future && !m.partial).map(m => ({ label: m.label, total: m.total, v: m.total > 0 ? Math.round(m.total - M.billsMonthly) : null }));
  const aheadCols = O.ahead.map(x => ({ label: x.label, total: x.income, v: Math.round(x.left), proj: true, x }));
  const cols = [...past, ...aheadCols];
  const full = past.filter(c => c.v != null);
  const best = full.reduce((a, c) => (!a || c.v > a.v ? c : a), null);
  const worst = full.reduce((a, c) => (!a || c.v < a.v ? c : a), null);
  const ahead = full.filter(c => c.v >= target).length;
  const flowChart = chart({
    kind: 'bar', cols, color: CAT.flow, goal: { v: target }, label: 'Left over each month', split: past.length,
    read: c => (c.v == null ? `${c.label} · no paychecks yet`
      : c.proj ? `${c.label} · expect ${money(c.total)}${c.x.current ? ` (${money(c.x.sofar)} so far)` : ''} − bills ${money(M.billsMonthly)} → ${signed(c.v)}`
      : `${c.label} · took home ${money(c.total)}, bills ${money(M.billsMonthly)} → ${signed(c.v)}`),
  });
  const groups = M.bills.groups.filter(g => !g.future).sort((a, z) => z.total - a.total);
  const where = shares([
    ...groups.map(g => ({ label: g.name, value: g.total, color: CAT.bills, sub: g.items.map(i => i.name).join(' · ') })),
    { label: 'Left over', value: Math.max(0, M.left.mid), color: CAT.flow },
  ], v => money(v));

  const overview = hc({
    cat: 'flow', icon: 'flow', eyebrow: 'Monthly flow', big: signed(M.left.mid), unit: '/ month',
    label: `Left over at your Mid month of ${money(M.sc.mid)}`,
    tline: `${money(M.sc.mid)} in · ${money(M.billsMonthly)} out`,
    body: b.slot(flowChart) + key([['sq', 'Left over after bills'], ['proj', 'Expected'], ['goal', `${Math.round(M.saveRate * 100)}% savings goal`]]),
  }) + stats([
    { l: 'Best month', v: best ? signed(best.v) : '–', s: best?.label || '' },
    { l: 'Toughest month', v: worst ? signed(worst.v) : '–', s: worst?.label || '' },
    { l: 'Average', v: full.length ? signed(mean(full.map(c => c.v))) : '–', s: `${full.length} full months` },
    { l: 'Beat the goal', v: `${ahead}<em> of ${full.length}</em>`, s: `months over ${money(target)}` },
  ]) + hc({ cat: 'flow', icon: 'bills', eyebrow: 'Where a Mid month goes', big: money(M.sc.mid), unit: 'take-home', body: where });

  const goals = M.goals.filter(g => ['save', 'emergency', 'move'].includes(g.id) || g.id.startsWith('sheet-')).map(goalCard).join('')
    + (M.sheetGoals.length ? '' : note('Add a "Goals" tab to your sheet (Goal · Target · Saved · Date) and your own goals show up here too.'));

  const P = M.proj, OM = O.months.slice(1);
  const monthly = chart({
    kind: 'range', color: CAT.flow, label: 'Left over, month by month', goal: { v: target }, split: Math.min(6, full.length),
    cols: [...full.slice(-6).map(c => ({ label: c.label, v: c.v })), ...OM.map(x => ({ label: x.label, v: x.left, lo: x.leftLo, hi: x.leftHi, proj: true, x }))],
    read: c => (c.proj ? `${monthYear(c.x.date)} · expect ${signed(c.v)} after bills (${signed(c.lo)} to ${signed(c.hi)}) · ${c.x.counts.reduce((a, z) => a + z, 0)} paydays${c.x.extra.some(Boolean) ? ', one extra' : ''}` : `${c.label} · ${signed(c.v)} after bills`),
  });
  const ahead3 = O.ahead.slice(1), extraM = OM.filter(x => x.extra.some(Boolean));
  let forecast = hc({
    cat: 'flow', icon: 'trend', eyebrow: `Next ${AHEAD} months`, big: signed(sum(ahead3.map(x => x.left))), unit: 'after bills',
    label: `From your pay rhythm: ${M.jobs.map((j, i) => O.rhythm[i] ? `${j.name} every ${O.rhythm[i].every} days (≈ ${money(O.rhythm[i].mean)})` : '').filter(Boolean).join(', ')}`,
    tline: `Goal ${money(target * AHEAD)} saved by ${ahead3[ahead3.length - 1]?.label || ''}`, tone: sum(ahead3.map(x => x.left)) >= target * AHEAD ? 'up' : 'down',
    body: b.slot(monthly) + key([['dot', 'Actual'], ['proj', 'Expected'], ['rng', 'Likely range'], ['goal', 'Savings goal']]),
  }) + stats([
    ...ahead3.map(x => ({ l: monthYear(x.date), v: signed(x.left), s: `${money(x.income)} in${x.extra.some(Boolean) ? ' · extra payday' : ''}` })),
    { l: 'Extra-payday months', v: String(extraM.length), s: extraM.map(x => x.label).join(', ') || 'none in 12 months' },
  ]);
  const projChart = chart({
    kind: 'range', color: CAT.flow, label: 'Savings forecast',
    cols: OM.map(x => ({ label: x.label, v: x.cum, lo: x.cumLo, hi: x.cumHi, proj: true, date: x.date })),
    read: c => `By the end of ${monthYear(c.date)} · ${money(c.v)} set aside (${money(c.lo)} – ${money(c.hi)})`,
  });
  forecast += hc({
    cat: 'flow', icon: 'save', eyebrow: 'Next 12 months', big: money(OM[OM.length - 1].cum), unit: 'set aside at this pace',
    label: `Counting the rest of ${O.ahead[0].label}. Your sheet’s Mid plan says ${money(M.left.mid * 12)} a year.`,
    tline: `Goal ${money(target * 12)} a year`, tone: OM[OM.length - 1].cum >= target * 12 ? 'up' : 'down',
    body: b.slot(projChart) + key([['proj', 'Expected'], ['rng', 'Likely range']]),
  });
  if (M.future > 0) {
    const w = M.withFuture, name = M.futureGroups.map(g => g.name).join(' & ');
    const mv = chart({
      kind: 'range', color: CAT.bills, zero: true, label: 'With the plan',
      cols: P.map((p, i) => ({ label: p.label, v: w.mid * (i + 1), lo: w.low * (i + 1), hi: w.high * (i + 1) })),
      read: (c, i) => `By ${monthYear(P[i].date)} · ${signed(c.v)} at Mid (Low ${signed(c.lo)} – High ${signed(c.hi)})`,
    });
    forecast += hc({
      cat: 'bills', icon: 'home', eyebrow: `With the ${name} plan`, big: signed(w.mid), unit: '/ month',
      label: `Bills would be ${money(M.billsMonthly + M.future)} a month`, tline: w.mid >= 0 ? 'Fits a Mid month' : w.high >= 0 ? 'Only a High month covers it' : "Doesn't fit yet",
      tone: w.mid >= 0 ? 'up' : 'down', body: b.slot(mv) + key([['rng', 'Low to High month'], ['dot', 'Mid month']]),
    });
  }
  forecast += sec('Scenarios', rows(['low', 'mid', 'high'].map(k => ({
    t: k[0].toUpperCase() + k.slice(1) + ' month', s: `${money(M.sc[k])} take-home`,
    v: signed(M.left[k]), vs: M.future > 0 ? `${signed(M.withFuture[k])} with plan` : `${signed(M.left[k] * 12)} a year`,
  }))), M.sc.fromSheet ? 'From the Low / Mid / High rows in your sheet' : 'From your last six months of paychecks');
  return [overview, goals, forecast];
}

/* ---- Income ---- */
function income(card, M, b) {
  const shown = M.months.filter(m => !m.future);
  const j0 = M.jobs[0], others = M.jobs.slice(1);
  const O = M.outlook, pastM = shown.filter(m => !m.partial);
  const stack = chart({
    kind: 'stack', color: CAT.income, label: 'Take-home by month', split: pastM.length,
    cols: [...pastM.map(m => ({ label: m.label, a: m.byJob[0] || 0, b: sum(m.byJob.slice(1)), total: m.total, by: m.byJob })),
      ...O.ahead.map(x => ({ label: x.label, a: x.byJob[0] || 0, b: sum(x.byJob.slice(1)), total: x.income, by: x.byJob, proj: true, x }))],
    read: c => `${c.label}${c.proj ? ` · expect ${money(c.total)}${c.x.current ? ` (${money(c.x.sofar)} so far)` : ''}` : ` · ${money(c.total)}`}` + (M.jobs.length > 1 ? ' — ' + M.jobs.map((j, i) => `${j.name} ${money(c.by[i])}${c.proj ? ` (${c.x.counts[i]} paydays)` : ''}`).join(', ') : ''),
  });
  const checkCols = shown.map(m => ({ label: m.label, v: m.checks.length ? mean(m.checks) : null, lo: m.checks.length ? Math.min(...m.checks) : null, hi: m.checks.length ? Math.max(...m.checks) : null, n: m.checks.length, proj: m.partial }));
  const recentChecks = M.jobs.flatMap(j => j.actual.slice(-6).map(s => s.takeHome));
  const range = chart({
    kind: 'range', color: CAT.income, label: 'Paychecks',
    cols: checkCols, read: c => (c.v == null ? `${c.label} · no paychecks` : `${c.label} · average ${money(c.v)}, range ${money(c.lo)}–${money(c.hi)} · ${c.n} paycheck${c.n === 1 ? '' : 's'}`),
  });
  const perHour = M.ytd.hours ? M.ytd.takeHome / M.ytd.hours : null;
  const t = M.taxes;
  const gross = shares([
    { label: 'Take-home', value: M.ytd.takeHome, color: CAT.income, sub: 'Checks plus the tips you kept' },
    { label: 'Federal tax', value: t.fed, color: '#7d8590' },
    { label: 'Social Security', value: t.ss, color: '#7d8590' },
    { label: 'Medicare', value: t.med, color: '#7d8590' },
    { label: 'State tax', value: t.state, color: '#7d8590' },
    { label: 'State disability (SDI)', value: t.sdi, color: '#7d8590' },
    ...(M.ytd.other > 1 ? [{ label: 'Tip-out & other', value: M.ytd.other, color: '#5a5f68', sub: 'Gross tips you didn’t keep', muted: true }] : []),
    ...(M.ytd.earlier > 1 ? [{ label: 'Before the first listed check', value: M.ytd.earlier, color: '#5a5f68', sub: 'In your sheet’s running total', muted: true }] : []),
  ].filter(r => r.value > 0), v => money(v));
  const jobs = rows(M.jobs.map(j => {
    const a = j.actual.filter(s => s.date.getFullYear() === M.year);
    const hrs = sum(a.map(s => (s.hours || 0) + (s.otHours || 0)));
    return {
      icon: I.income, color: CAT.income, t: j.name,
      s: `${j.role}${j.rate ? ` · ${money(j.rate, true)}/hr` : ''}${j.otRate ? ` (OT ${money(j.otRate, true)})` : ''}${hrs ? ` · ${money(sum(a.map(s => s.takeHome)) / hrs, true)}/hr take-home` : ''}`,
      v: money(sum(a.map(s => s.takeHome))), vs: hrs ? `${Math.round(hrs).toLocaleString('en-US')} hrs` : '',
    };
  }));
  const overview = hc({
    cat: 'income', icon: 'income', eyebrow: 'Income', big: money(M.avgMonth), unit: '/ month',
    label: 'Average take-home · last 6 full months',
    tline: M.trend != null ? `${trendLine(M.trend)} vs the 6 months before` : '', tone: M.trend >= 0 ? 'up' : 'down',
    body: b.slot(stack) + key(M.jobs.length > 1 ? [['sq', j0.name], ['sq2', others.map(j => j.name).join(' + ')], ['proj', 'Expected']] : [['sq', j0.name], ['proj', 'Expected']]),
  }) + stats([
    { l: 'Gross this year', v: money(M.ytd.gross), s: `${M.ytd.checks} paychecks` },
    { l: 'Taxes', v: money(M.ytd.tax), s: M.ytd.gross ? pct(M.ytd.tax / M.ytd.gross) + ' of gross' : '' },
    { l: 'Take-home', v: money(M.ytd.takeHome), s: 'checks + tips kept' },
    { l: 'Hours worked', v: Math.round(M.ytd.hours).toLocaleString('en-US'), s: perHour ? `${money(perHour, true)}/hr take-home` : '' },
  ]) + hc({
    cat: 'income', icon: 'pay', eyebrow: 'Per pay period', big: money(mean(recentChecks)), unit: 'check + tips',
    label: 'What each pay period brings home (the check plus tips you kept), with each month’s lowest and highest',
    body: b.slot(range) + key([['rng', 'Month’s lowest to highest'], ['dot', 'Average pay period']]),
  }) + hc({ cat: 'income', icon: 'bill', eyebrow: 'Where your gross goes', big: money(M.ytd.gross), unit: 'this year', body: gross })
    + sec('Jobs', jobs)
    + (M.yearly.length > 1 ? hc({
      cat: 'income', icon: 'trend', eyebrow: 'Year by year', big: money(M.yearly[M.yearly.length - 1].gross), unit: `gross in ${M.yearly[M.yearly.length - 1].year}`,
      label: M.yearly.map(y => `${y.year}: ${y.source === 'W-2' ? (y.what || 'W-2') : 'paystubs, all jobs'}`).join(' · '),
      body: b.slot(chart({
        kind: 'bar', color: CAT.income, label: 'Gross pay by year',
        cols: Array.from({ length: M.yearly[M.yearly.length - 1].year - M.yearly[0].year + 1 }, (_, i) => {
          const yr = M.yearly[0].year + i, y = M.yearly.find(x => x.year === yr);
          return { label: String(yr), v: y ? y.gross : null, y, yr };
        }),
        read: c => (c.y ? `${c.yr} · ${money(c.y.gross, true)} gross (${c.y.source === 'W-2' ? c.y.what || 'W-2' : 'this year’s paystubs, all jobs'})` : `${c.yr} · no W-2 in your Drive`),
      })),
    }) : '');

  /* goals: the Mid month you plan around, overall and per job */
  const last3 = M.full.slice(-3);
  const g = [];
  const act = mean(last3.map(m => m.total));
  g.push({
    cat: 'income', icon: 'income', name: 'Reach your Mid month', big: money(act), unit: 'last 3 months',
    label: `Mid month is ${money(M.sc.mid)}`, progress: M.sc.mid ? act / M.sc.mid : 0,
    state: act >= M.sc.mid ? 'good' : act >= M.sc.mid * 0.9 ? 'mid' : 'bad', word: act >= M.sc.mid ? 'Hitting it' : act >= M.sc.mid * 0.9 ? 'Close' : 'Below',
    note: act >= M.sc.mid ? `${money(act - M.sc.mid)} a month above plan.` : `${money(M.sc.mid - act)} a month under plan.`,
  });
  M.jobs.forEach((j, i) => {
    const sc = M.bills.scenarios?.[Object.keys(M.bills.scenarios || {}).find(k => k.toLowerCase() === j.name.toLowerCase())];
    if (!sc?.mid?.amount) return;
    const a = mean(last3.map(m => m.byJob[i]));
    g.push({
      cat: 'income', icon: 'pay', name: `${j.name}: Mid month`, big: money(a), unit: 'last 3 months',
      label: `Low ${money(sc.low?.amount)} · Mid ${money(sc.mid.amount)} · High ${money(sc.high?.amount)}`,
      progress: a / sc.mid.amount, state: a >= sc.mid.amount ? 'good' : a >= (sc.low?.amount || 0) ? 'mid' : 'bad',
      word: a >= (sc.high?.amount || Infinity) ? 'Above High' : a >= sc.mid.amount ? 'At Mid+' : a >= (sc.low?.amount || 0) ? 'Between Low & Mid' : 'Below Low',
      note: '',
    });
  });
  const lmh = (M.lmh || []).map(x => {
    const since = new Date(x.since), sh = x.sheet;
    const row = k => ({ l: k[0].toUpperCase() + k.slice(1) + ' month', v: money(x.month[k]), s: `${money(x.per[k])} a pay period${sh?.[k] != null ? ` · sheet ${money(sh[k])}` : ''}` });
    const off = sh?.mid ? x.month.mid / sh.mid - 1 : null;
    return hc({
      cat: 'income', icon: 'pay', eyebrow: `${x.job}: your actual Low / Mid / High`, big: money(x.month.mid), unit: 'Mid month',
      label: `From your last ${x.periods} pay periods (since ${dateShort(since)}), a month with ${x.usual} paydays. Low is a slower month, High a busier one.`,
      tline: off == null ? '' : Math.abs(off) < 0.05 ? 'Matches the Mid in your sheet' : `${off > 0 ? '▲' : '▼'} ${money(Math.abs(x.month.mid - sh.mid))} vs the Mid in your sheet`, tone: off == null || Math.abs(off) < 0.05 ? 'flat' : off > 0 ? 'up' : 'down',
    }) + stats([row('low'), row('mid'), row('high'), { l: 'Whole year', v: money(x.yearMid * x.usual), s: Math.abs(x.shift) >= 0.15 ? `${x.shift < 0 ? 'down' : 'up'} ${pct(Math.abs(x.shift))} lately` : 'steady all year' }]);
  }).join('');
  const goals = g.map(goalCard).join('') + lmh
    + (M.lmh?.length ? note('Quartiles of your recent paychecks (checks + tips kept): Low = lower quarter, Mid = middle, High = upper quarter. Months with a 3rd payday land above High.') : '');

  /* forecast: last 6 months as dots, the next 12 as Low–High capsules */
  const past = M.full.slice(-6).map(m => ({ label: m.label, v: m.total }));
  const fut = O.months.slice(1).map(x => ({ label: x.label, v: x.income, lo: x.lo, hi: x.hi, proj: true, date: x.date, x }));
  const fc = chart({
    kind: 'range', color: CAT.income, label: 'Income forecast', cols: [...past, ...fut], goal: M.sc.mid ? { v: M.sc.mid } : null, split: past.length,
    read: c => (c.proj ? `${monthYear(c.date)} · expect ${money(c.v)} (${money(c.lo)} – ${money(c.hi)}) · ${M.jobs.map((j, i) => `${c.x.counts[i]} ${j.name}`).join(' + ')} paydays` : `${c.label} · took home ${money(c.v)}`),
  });
  const yr = O.months.slice(1);
  const pays = rows(M.paydays.slice(0, 6).map(p => ({
    icon: I.pay, color: CAT.income, t: `${weekday(p.date)}, ${dateShort(p.date)}`, s: p.job + (p.listed ? ' · in your sheet' : ' · estimated'),
    v: (p.listed ? '' : '≈ ') + money(p.amount, p.listed), vs: [p.listed ? '' : `${money(p.lo)}–${money(p.hi)}`, p.tips >= 1 ? `+ ${money(p.tips)} tips` : ''].filter(Boolean).join(' · '),
  })));
  const forecast = hc({
    cat: 'income', icon: 'trend', eyebrow: 'Next 12 months', big: money(sum(yr.map(x => x.income))), unit: 'take-home',
    label: 'Expected from your pay rhythm: paydays in each month × your usual pay period', tline: `Your sheet’s Mid plan: ${short(M.sc.mid * 12)}`, tone: sum(yr.map(x => x.income)) >= M.sc.mid * 12 ? 'up' : 'down',
    body: b.slot(fc) + key([['dot', 'Actual'], ['proj', 'Expected'], ['rng', 'Likely range'], ['goal', 'Mid month']]),
  }) + stats(O.ahead.slice(1).map(x => ({ l: monthYear(x.date), v: money(x.income), s: M.jobs.map((j, i) => `${x.counts[i]}× ${j.name}`).join(' · ') })).concat(O.perHour ? [{ l: 'Per extra hour', v: money(O.perHour, true), s: 'take-home, last 6 checks' }] : []))
    + sec('Next paydays', pays);
  return [overview, goals, forecast];
}

/* ---- Bills ---- */
function bills(card, M, b) {
  const groups = M.bills.groups;
  const now = groups.filter(g => !g.future), fut = groups.filter(g => g.future);
  const items = now.flatMap(g => g.items);
  const byCard = {};
  items.forEach(i => { const k = i.card || 'Not set'; byCard[k] = (byCard[k] || 0) + (i.amount || 0); });
  const ratio = M.sc.mid ? M.billsMonthly / M.sc.mid : null;
  const list = now.map(g => sec(`${g.name} · ${money(g.total, true)}`, rows(g.items.map(i => ({
    t: i.name, tag: i.estimate ? 'estimate' : '', s: i.card || '', v: money(i.amount, true), vs: `${money(i.amount * 12)} a year`,
  }))))).join('');
  const overview = hc({
    cat: 'bills', icon: 'bills', eyebrow: 'Bills', big: money(M.billsMonthly), unit: '/ month',
    label: `${items.length} bills · ${money(M.billsMonthly * 12)} a year`,
    tline: ratio != null ? `${pct(ratio)} of a Mid month’s take-home` : '', tone: ratio <= 0.5 ? 'up' : 'down',
    body: shares(now.sort((a, z) => z.total - a.total).map(g => ({ label: g.name, value: g.total, color: CAT.bills, sub: g.items.map(i => i.name).join(' · ') })), v => money(v)),
  }) + list + hc({
    cat: 'bills', icon: 'card', eyebrow: 'Paid with', big: String(Object.keys(byCard).filter(k => k !== 'Not set').length), unit: Object.keys(byCard).filter(k => k !== 'Not set').length === 1 ? 'card or account' : 'cards & accounts',
    body: shares(Object.entries(byCard).sort((a, z) => z[1] - a[1]).map(([k, v]) => ({ label: k, value: v, color: CAT.credit, muted: k === 'Not set' })), v => money(v)),
  });

  const g = [{
    cat: 'bills', icon: 'bills', name: 'Bills under half of take-home', big: ratio != null ? pct(ratio) : '–', unit: 'of a Mid month',
    label: `${money(M.billsMonthly)} of ${money(M.sc.mid)}`, progress: ratio != null ? 1 - Math.max(0, ratio - 0.5) / 0.5 : 0,
    state: ratio <= 0.5 ? 'good' : ratio <= 0.6 ? 'mid' : 'bad', word: ratio <= 0.5 ? 'On track' : ratio <= 0.6 ? 'A bit high' : 'High',
    note: ratio <= 0.5 ? `${money(M.sc.mid * 0.5 - M.billsMonthly)} of room under 50%.` : `${money(M.billsMonthly - M.sc.mid * 0.5)} over 50%.`,
  }];
  const goalsMove = M.goals.filter(x => x.id === 'move');
  const est = groups.flatMap(gr => gr.items.filter(i => i.estimate).map(i => ({ ...i, group: gr.name, future: gr.future })));
  const goals = [...g, ...goalsMove].map(goalCard).join('')
    + (est.length ? sec('Estimates to confirm', rows(est.map(i => ({ t: i.name, s: `${i.group}${i.future ? ' (future)' : ''} · marked ^ in your sheet`, v: money(i.amount, true) }))), 'Swap these for real amounts when the bills come in') : '');

  /* forecast: the next 12 months, today's bills plus the future plan on top */
  const P = M.proj;
  const cum = chart({
    kind: 'stack', color: CAT.bills, label: 'Bills over the next 12 months',
    cols: P.map((p, i) => ({ label: p.label, b: M.billsMonthly * (i + 1), a: M.future * (i + 1), date: p.date, k: i + 1 })),
    read: c => `By ${monthYear(c.date)} · ${money(c.b)} in today’s bills${M.future ? ` + ${money(c.a)} for the plan` : ''}`,
  });
  const forecast = hc({
    cat: 'bills', icon: 'trend', eyebrow: 'Next 12 months', big: money((M.billsMonthly + M.future) * 12), unit: M.future ? 'with the plan' : 'in bills',
    label: M.future ? `${money(M.billsMonthly * 12)} today + ${money(M.future * 12)} for ${fut.map(x => x.name).join(' & ')}` : '',
    body: b.slot(cum) + key(M.future ? [['sq2', 'Today’s bills'], ['sq', fut.map(x => x.name).join(' & ') + ' plan']] : [['sq2', 'Bills']]),
  }) + stats([
    { l: '6 months', v: money(M.billsMonthly * 6), s: 'today’s bills' },
    { l: '12 months', v: money(M.billsMonthly * 12), s: 'today’s bills' },
    { l: 'With the plan', v: money((M.billsMonthly + M.future) * 12), s: M.future ? 'a year' : 'no future bills' },
    { l: 'Plan fits', v: M.future ? (M.withFuture.mid >= 0 ? 'Mid' : M.withFuture.high >= 0 ? 'High' : 'Not yet') : '–', s: M.future ? `${signed(M.withFuture.mid)} at Mid` : '' },
  ]) + fut.map(gr => sec(`${gr.name} plan · ${money(gr.total, true)}/mo`, rows(gr.items.map(i => ({ t: i.name, tag: i.estimate ? 'estimate' : '', s: i.card || '', v: money(i.amount, true) }))), 'Marked “Future Use” in your sheet')).join('');
  return [overview, goals, forecast];
}

/* ---- Credit score ---- */
function score(card, M, b) {
  const f = M.fico, last = f.last;
  const pts = [...f.actual.map(x => ({ label: monthName(x.m), v: x.score, d: x.delta, m: x.m })), ...f.forecast.slice(0, AHEAD + 1).map(x => ({ label: monthName(x.m), v: Math.round(x.score), lo: Math.round(x.low), hi: Math.round(x.high), proj: true, m: x.m, sheet: x.fromSheet }))];
  const line = chart({
    kind: 'line', color: CAT.score, band: [740, 799], label: 'Credit score by month', minPad: 6, fmt: v => String(Math.round(v)), cols: pts, split: f.actual.length,
    read: c => (c.proj ? `${c.label} · expected ${c.lo}–${c.hi}${c.sheet ? ' (your sheet)' : ''}` : `${c.label} · ${c.v}${c.d != null ? ` (${signedInt(c.d)})` : ''} · ${scoreBand(c.v)}`),
  });
  const first = f.actual[0];
  const overview = hc({
    cat: 'score', icon: 'score', eyebrow: 'Credit score', big: String(last.score), unit: scoreBand(last.score),
    label: `FICO Score 8 · ${monthName(last.m)}${last.asOf ? ' ' + last.asOf.d : ''}`,
    tline: f.delta != null ? `${f.delta >= 0 ? '▲' : '▼'} ${Math.abs(f.delta)} since last month` : '', tone: f.delta >= 0 ? 'up' : 'down',
    body: b.slot(line) + key([['dot', 'Score'], ['band', 'Very good (740–799)'], ['proj', 'Expected']]),
  }) + stats([
    { l: 'Highest', v: String(f.best.score), s: monthName(f.best.m) },
    { l: 'Lowest', v: String(f.worst.score), s: monthName(f.worst.m) },
    { l: 'Change this year', v: signedInt(last.score - first.score), s: `since ${monthName(first.m)}` },
    { l: 'Cards used', v: `${pct(M.util.value ?? 0, 1)}`, s: 'of your total limit' },
  ]) + note('Scores come from the FICO column on your statements; the same score shows on each card.');
  const goals = M.goals.filter(x => x.id === 'fico' || x.id === 'util').map(goalCard).join('')
    + sec('What moves it most', rows([
      { icon: I.card, color: CAT.credit, t: 'Utilization', s: 'Keep balances under 10% when statements close', v: pct(M.util.value ?? 0, 1) },
      { icon: I.good, color: CAT.flow, t: 'Pay on time, in full', s: 'Your longest streak', v: `${Math.max(0, ...M.cards.map(c => c.streak))} mo` },
      { icon: I.info, color: CAT.score, t: 'New accounts', s: 'A new card dips the score briefly', v: String(M.cards.filter(c => c.isNew).length) },
    ]));
  const past = f.actual.slice(-6).map(x => ({ label: monthName(x.m), v: x.score }));
  const fut = f.forecast.map(x => ({ label: monthName(x.m), v: Math.round(x.score), lo: x.low, hi: x.high, proj: true, sheet: x.fromSheet }));
  const nx = f.forecast[0];
  const fc = chart({
    kind: 'range', color: CAT.score, band: [740, 799], minPad: 6, fmt: v => String(Math.round(v)), label: 'Score forecast', cols: [...past, ...fut],
    read: c => (c.proj ? `${c.label} · expected ${c.lo}–${c.hi}${c.sheet ? ' (your sheet)' : ''}` : `${c.label} · ${c.v}`),
  });
  const forecast = hc({
    cat: 'score', icon: 'trend', eyebrow: 'Where it’s heading', big: `${Math.round(nx.low)}–${Math.round(nx.high)}`, unit: monthName(nx.m),
    label: nx.fromSheet ? 'Expected next, from your sheet' : 'Expected next, from your recent trend',
    tline: `Trend ${f.slope >= 0 ? '▲' : '▼'} ${Math.abs(f.slope).toFixed(1)} points a month, flattening out`, tone: f.slope >= 0 ? 'up' : 'down',
    body: b.slot(fc) + key([['dot', 'Actual'], ['rng', 'Likely range'], ['band', 'Very good']]),
  }) + note('The range widens the further out it goes. Paying cards before the statement closes is the quickest way to move it.');
  return [overview, goals, forecast];
}

/* ---- Accounts: cash in checking, savings and certificates, and the car loan (from the history sheet) ---- */
function accounts(card, M, b) {
  const A = M.accounts, L = A.loan, last = A.last, ef = M.billsMonthly * 6;
  const recent = A.series.slice(-24);
  const stack = chart({
    kind: 'stack', color: CAT.cash, label: 'Cash by month', goal: ef ? { v: ef } : null,
    cols: recent.map(m => ({ label: m.label, a: Math.max(0, m.savings + m.cert), b: Math.max(0, m.checking), m })),
    read: c => `${monthYear(c.m.date)} · ${money(c.m.total)}: checking ${money(c.m.checking)}, savings ${money(c.m.savings)}${c.m.cert ? `, certificate ${money(c.m.cert)}` : ''}`,
  });
  const all = chart({
    kind: 'line', color: CAT.cash, zero: true, label: 'Cash since the first statement',
    // a few dollars overdrawn doesn't need a −$5k axis; the readout still shows the real number
    cols: A.series.map(m => ({ label: m.label, v: Math.max(0, m.total), m })),
    read: c => `${monthYear(c.m.date)} · ${money(c.m.total)}`,
  });
  let overview = hc({
    cat: 'cash', icon: 'save', eyebrow: 'Cash on hand', big: money(A.cash), unit: `${monthName(last.date.getMonth())} ${last.date.getDate()}`,
    label: `Checking, savings${A.certBal ? ' and your certificate' : ''}, from your last statement. ${A.months != null ? `${A.months.toFixed(1)} months of bills.` : ''}`,
    tline: A.change12 != null ? `${trendLine(A.change12)} over 12 months` : '', tone: (A.change12 || 0) >= 0 ? 'up' : 'down',
    body: b.slot(stack) + key([['sq', 'Savings & certificate'], ['sq2', 'Checking'], ['goal', '6 months of bills']]),
  }) + stats([
    { l: 'Checking', v: money(A.checking), s: last.label },
    { l: 'Savings', v: money(A.savings), s: last.label },
    { l: 'Certificate', v: A.cert ? money(A.cert.balance) : '–', s: A.cert ? `${A.cert.rate ? pct(A.cert.rate, 2) + ' · ' : ''}until ${A.cert.matures ? dateShort(A.cert.matures) + ' ' + A.cert.matures.getFullYear() : '–'}` : 'none open' },
    { l: '12-month pace', v: signed(A.pace), s: 'a month, on average' },
  ]) + hc({ cat: 'cash', icon: 'trend', eyebrow: `Since ${monthYear(A.series[0].date)}`, big: money(Math.max(...A.series.map(m => m.total))), unit: 'highest', body: b.slot(all) });
  if (L) {
    const lc = chart({
      kind: 'line', color: CAT.cash, label: 'Car loan balance',
      cols: L.history.map(h => ({ label: MONTHS[h.date.getMonth()], v: h.balance, d: h.date })),
      read: c => `${monthYear(c.d)} · ${money(c.v, true)} left`,
    });
    overview += hc({
      cat: 'cash', icon: 'flag', eyebrow: L.name, big: money(L.balance, true), unit: 'left',
      label: `${pct(L.apr, 2)} APR · ${money(L.payment, true)} a month · ${money(L.paid)} paid of ${money(L.original)}`,
      tline: `${money(L.interestYear)} interest in ${L.asOf.getFullYear()}`, tone: 'flat', body: b.slot(lc),
    });
  }
  const goals = M.goals.filter(g => g.id === 'emergency' || g.id === 'loan').map(goalCard).join('')
    + (A.cert ? note(`Your certificate (${money(A.cert.balance)}) is locked until ${A.cert.matures ? dateShort(A.cert.matures) + ', ' + A.cert.matures.getFullYear() : 'it matures'}${A.cert.rate ? ` at ${pct(A.cert.rate, 2)}` : ''}. It counts toward the cushion, but it isn’t spendable until then.`) : '');

  const pastC = A.series.slice(-6).map(m => ({ label: MONTHS[m.date.getMonth()], v: m.total, d: m.date }));
  const fc = chart({
    kind: 'range', color: CAT.cash, label: 'Cash forecast', split: pastC.length, goal: ef ? { v: ef } : null,
    cols: [...pastC, ...A.ahead.map(x => ({ label: x.label, v: x.total, lo: Math.max(0, x.lo), hi: x.hi, proj: true, d: x.date }))],
    read: c => (c.proj ? `${monthYear(c.d)} · about ${money(c.v)} (${money(c.lo)} – ${money(c.hi)})` : `${monthYear(c.d)} · ${money(c.v)}`),
  });
  const end = A.ahead[A.ahead.length - 1];
  let forecast = hc({
    cat: 'cash', icon: 'trend', eyebrow: `Next ${A.ahead.length} months`, big: money(end.total), unit: `by ${end.label}`,
    label: `At your 12-month pace of ${signed(A.pace)} a month. Months swing a lot (transfers, big buys), so the range is wide.`,
    tline: `Last 6 months: ${signed(A.pace6)} a month`, tone: A.pace6 >= 0 ? 'up' : 'down',
    body: b.slot(fc) + key([['dot', 'Actual'], ['proj', 'Expected'], ['rng', 'Likely range'], ['goal', '6 months of bills']]),
  });
  if (L?.payoff) {
    const pts = L.payoff.pts.filter((p, i, a) => p.date.getMonth() === 11 || i === a.length - 1);
    const pc = chart({
      kind: 'line', color: CAT.cash, zero: true, label: 'Car loan payoff',
      cols: [{ label: `’${String(L.asOf.getFullYear()).slice(2)}`, v: L.balance, d: L.asOf }, ...pts.map(p => ({ label: `’${String(p.date.getFullYear()).slice(2)}`, v: p.balance, proj: true, d: p.date }))],
      read: c => `${monthYear(c.d)} · ${money(c.v)} left${c.proj ? ' (at the regular payment)' : ''}`,
    });
    forecast += hc({
      cat: 'cash', icon: 'flag', eyebrow: 'Car loan payoff', big: monthYear(L.payoff.end), unit: `${L.payoff.months} payments`,
      label: `About ${money(L.payoff.interest)} more interest at ${money(L.payment, true)} a month`, body: b.slot(pc) + key([['dot', 'Now'], ['proj', 'Expected']]),
    }) + sec('Pay a little extra', rows(L.extra.map(x => ({
      icon: I.flag, color: CAT.cash, t: `+${money(x.extra)} a month`, s: `Done ${monthYear(x.end)}`, v: `${x.sooner} mo sooner`, vs: `saves ${money(x.saved)}`,
    }))), 'Estimated with a fixed monthly rate; your lender’s daily interest can shift it a little');
  }
  return [overview, goals, forecast];
}

/* ---- a credit card ---- */
function credit(card, M, b) {
  const c = card.card, cur = c.current, goal = c.goalUtil ?? 0.1;
  const all = [...c.past.slice(-Math.max(0, 15 - c.actual.length)), ...c.actual, ...c.ahead];
  let overview;
  if (c.isNew) {
    overview = hc({
      cat: 'credit', icon: 'credit', eyebrow: c.name, big: money(cur?.limit), unit: 'limit',
      label: 'New card · no statements yet', tline: c.next ? `First statement planned: ${money(c.next.purchases)} spent, ${money(c.next.payments)} paid` : '',
    }) + note('Charts fill in after the first statement lands in your sheet.');
  } else {
    const bars = chart({
      kind: 'bar', color: CAT.credit, label: 'Purchases by statement', split: all.length - c.ahead.length,
      cols: all.map(s => ({ label: s.history ? s.label : MONTHS[s.month], v: s.purchases, s, proj: s.projected })),
      read: k => `${k.s.label}${k.s.estimate ? ` (estimate${k.s.lastYear != null ? `; a year earlier ${money(k.s.lastYear)}` : ''})` : k.proj ? ' (planned)' : ''} · bought ${money(k.s.purchases, true)}, paid ${money(k.s.payments, true)}, balance ${money(k.s.balance, true)}`,
    });
    const utilC = chart({
      kind: 'line', color: CAT.credit, band: [0, goal || 0.001], zero: true, fmt: v => pct(v, v && v < 0.1 ? 1 : 0), label: 'Utilization', split: all.length - c.ahead.length,
      cols: all.map(s => ({ label: s.history ? s.label : MONTHS[s.month], v: s.util, s, proj: s.projected })),
      read: k => `${k.s.label}${k.s.estimate ? ' (estimate)' : k.proj ? ' (planned)' : ''} · ${pct(k.v, 2)} used (${money(k.s.balance, true)} of ${money(k.s.limit)})`,
    });
    const tone = cur.util <= Math.max(goal, 0.0001) + 0.0001 ? 'up' : cur.util <= 0.3 ? 'flat' : 'down';
    overview = hc({
      cat: 'credit', icon: 'credit', eyebrow: c.name, big: money(cur.balance, true), unit: 'balance',
      label: `${cur.label} statement`, tline: `${pct(cur.util, cur.util > 0 && cur.util < 0.01 ? 2 : 1)} used of ${money(cur.limit)}`, tone,
      body: b.slot(bars) + key([['sq', 'Purchases'], ['proj', 'Planned or estimated']]),
    }) + stats([
      { l: 'Limit', v: money(cur.limit), s: c.limitUps.length ? `raised in ${MONTHS[c.limitUps[c.limitUps.length - 1].month]}` : '' },
      { l: 'Available', v: money(cur.available), s: cur.availNote ? 'worked out: check your sheet' : 'after the statement' },
      { l: 'Paid in full', v: `${c.streak}<em> mo</em>`, s: 'in a row' },
      { l: 'Spending', v: money(c.avgPurchases), s: 'a month, last 3' },
      ...(c.past.length ? [
        { l: 'Since', v: monthYear(c.since), s: `${c.past.length + c.actual.length} statements` },
        { l: 'Interest paid', v: money(c.interestPaid, true), s: Object.entries(c.interestByYear).filter(([, v]) => v > 0).map(([y, v]) => `${y}: ${money(v, true)}`).join(' · ') || 'none, ever' },
      ] : []),
    ]) + hc({
      cat: 'credit', icon: 'score', eyebrow: 'Utilization', big: pct(cur.util, 2), unit: 'used',
      label: goal > 0 ? `Goal: under ${pct(goal, goal < 0.1 ? 2 : 0)} (from your sheet)` : 'Goal: pay it to $0 each statement',
      body: b.slot(utilC) + key(goal > 0 ? [['dot', 'Used'], ['band', 'Goal zone']] : [['dot', 'Used']]),
    });
  }
  const g = [];
  if (cur) {
    g.push({
      cat: 'credit', icon: 'card', name: goal > 0 ? `Stay under ${pct(goal, goal < 0.1 ? 2 : 0)} used` : 'Pay it to $0 each statement', big: pct(cur.util ?? 0, 2), unit: 'used now',
      label: `${money(cur.balance, true)} of ${money(cur.limit)}`, progress: goal > 0 ? 1 - Math.min(1, Math.max(0, (cur.util - goal) / 0.3)) : cur.util === 0 ? 1 : 1 - Math.min(1, cur.util / 0.3),
      state: cur.util <= goal + 0.0001 ? 'good' : cur.util <= 0.3 ? 'mid' : 'bad', word: cur.util <= goal + 0.0001 ? 'On goal' : cur.util <= 0.3 ? 'Above goal' : 'High',
      note: cur.util <= goal + 0.0001 ? 'Right where you want it when the statement closes.' : `Pay ${money(Math.max(0, cur.balance - cur.limit * goal), true)} before the statement closes to hit it.`,
    });
  }
  if (!c.isNew) {
    g.push({
      cat: 'credit', icon: 'good', name: 'Pay in full every month', big: `${c.streak}`, unit: `month${c.streak === 1 ? '' : 's'} in a row`,
      label: `Of ${c.actual.length} statements`, progress: c.actual.length ? c.streak / c.actual.length : 0,
      state: c.streak >= 3 ? 'good' : c.streak >= 1 ? 'mid' : 'bad', word: c.streak >= 3 ? 'Streak' : c.streak >= 1 ? 'Started' : 'Not yet', note: '',
    });
  }
  const goals = g.map(goalCard).join('');
  const nxt = c.next;
  const est = nxt ? null : { purchases: c.avgPurchases, payments: c.avgPurchases, balance: cur?.balance || 0 };
  const n = nxt || est;
  const forecast = hc({
    cat: 'credit', icon: 'trend', eyebrow: 'Next statement', big: money(n.balance, true), unit: 'balance',
    label: nxt ? `${MONTHS[nxt.month]} · planned in your sheet` : 'Estimated from your last 3 statements',
    tline: `${money(n.purchases)} spent · ${money(n.payments)} paid`, tone: 'flat',
  }) + stats([
    { l: 'Expected use', v: pct(cur?.limit ? (n.balance || 0) / cur.limit : 0, 2), s: goal > 0 ? `goal under ${pct(goal, goal < 0.1 ? 2 : 0)}` : 'goal: $0 balance' },
    { l: 'Available', v: money(Math.max(0, (cur?.limit || 0) - (n.balance || 0))), s: 'after it closes' },
    { l: 'Score effect', v: (n.balance || 0) <= (cur?.limit || 0) * 0.1 ? 'Helps' : 'Drags', s: (n.balance || 0) <= (cur?.limit || 0) * 0.1 ? 'under 10% used' : 'over 10% used' },
    { l: 'Next year', v: money((c.avgPurchases || n.purchases || 0) * 12), s: c.avgPurchases ? 'of spending at this pace' : 'if every month looks like this one' },
  ]);
  return [overview, goals, forecast];
}
