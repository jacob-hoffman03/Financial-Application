/* The three screens behind the tab bar, next to the wallet:
   the year (everything in your sheets, added up and checked), next year month by month, and
   what happens if a job goes away. Each returns one element. */
import { chart, key, stats, shares } from './charts.js?v=4.0.0';
import { money, signed, signedInt, pct, esc, monthYear, dateShort, int, MONTHS } from './format.js?v=4.0.0';
import { CAT } from './model.js?v=4.0.0';
import { I } from './icons.js?v=4.0.0';
import { hc, rows, sec, fold, note } from './panel.js?v=4.0.0';

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const r2 = v => Math.round(v * 100) / 100;
const m2 = v => money(v, true);

function builder() {
  const nodes = [];
  return {
    slot(node) { nodes.push(node); return `<div data-slot="${nodes.length - 1}"></div>`; },
    el(html) {
      const el = document.createElement('div');
      el.className = 'wl-view wl';
      el.innerHTML = html;
      el.querySelectorAll('[data-slot]').forEach(s => s.replaceWith(nodes[+s.dataset.slot]));
      return el;
    },
  };
}
const head = (title, sub) => `<div class="vhead"><h2>${esc(title)}</h2><span>${esc(sub)}</span></div>`;
const group = (title, body) => (body ? `<div class="block"><h2>${esc(title)}</h2>${body}</div>` : '');
/* the sums behind a number: label and amount per line, the last one the result */
const math = lines => `<div class="sp-math">${lines.filter(Boolean).map(([l, v, eq]) => `<div${eq ? ' class="sp-eq"' : ''}><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
/* a small table: the first column is the label, the rest are right-aligned numbers */
function tbl(cols, body, foot) {
  const row = (c, cls = '') => `<div class="tb-r ${cls}">${c.map(x => `<span>${x}</span>`).join('')}</div>`;
  return `<div class="tbl" style="--cols:.74fr repeat(${cols.length - 1},1fr)"><div class="tb-r tb-h">${cols.map(h => `<span>${esc(h)}</span>`).join('')}</div>${body.map(r => row(r)).join('')}${foot ? row(foot, 'tb-f') : ''}</div>`;
}
const tone = v => `<i class="${v >= 0 ? 'pos' : 'neg'}">${signed(v)}</i>`;
const span = (a, b) => `${MONTHS[a.getMonth()]}–${MONTHS[b.getMonth()]}`;
/* a note typed into the sheet, minus the bookkeeping words */
const plain = s => String(s || '').replace(/\bother_in\b/g, 'other deposits').replace(/\s+in extracted text/g, '').replace(/^./, c => c.toUpperCase());

/* ---------------- the year: everything, added up ---------------- */
export function yearView(M) {
  const b = builder(), L = M.ledger, W = M.worth, SH = M.shifts, C = M.checks, y = M.year;
  let h = head(String(y), 'Everything in your sheets, added up and checked');

  /* the headline, then the accounts identity */
  h += hc({
    cat: 'income', icon: 'income', eyebrow: `${y} take-home`, big: money(M.ytd.takeHome), unit: 'so far',
    label: `${money(M.ytd.gross)} gross − ${money(M.ytd.tax)} taxes${M.ytd.cash > 0 ? ` + ${money(M.ytd.cash)} cash deposits no paystub shows` : ''}`,
    tline: L ? `You kept ${money(L.change)} of it (${pct(L.earned ? L.change / L.earned : 0)}), ${span(L.from, L.to)}` : '', tone: L && L.change >= 0 ? 'up' : 'down',
  });
  if (W) h += stats([
    { l: 'Cash', v: money(W.cash), s: `statement of ${dateShort(W.asOf)}` },
    { l: 'Owed', v: money(W.loan + W.owed), s: `car loan ${money(W.loan)}${W.owed ? ` · cards ${money(W.owed)}` : ''}` },
    { l: 'Net worth', v: signed(W.net), s: 'cash − what you owe (the car isn’t counted)' },
    { l: 'Kept a month', v: L ? signed(L.change / L.months.length) : '–', s: L ? `${L.months.length} months of statements` : '' },
  ]);
  if (L) {
    const pair = chart({
      kind: 'pair', color: CAT.cash, label: 'Money in and out by month',
      cols: L.months.map(x => ({ label: x.label, a: x.out, b: x.in, x })),
      read: c => `${c.label} · in ${money(c.x.in)} · out ${money(c.x.out)}${c.x.toCert > 0 ? ` · ${money(c.x.toCert)} to certificate` : ''} · cash ${signed(c.x.change)}`,
    });
    h += group('Where every dollar went', hc({
      cat: 'cash', icon: 'save', eyebrow: `Your accounts · ${dateShort(new Date(y, L.months[0].m, 1))} to ${dateShort(L.to)}`, big: money(L.end), unit: 'cash now',
      label: 'Checking, savings and your certificate, from the bank statements',
      body: math([
        L.start != null && [`Cash on ${dateShort(L.months[0].m === 0 ? new Date(y, 0, 1) : new Date(y, L.months[0].m, 1))}`, m2(L.start)],
        ['+ Pay deposited', m2(L.payroll)],
        ['+ Cash and checks deposited', m2(L.cash)],
        ['+ Other deposits', m2(L.other)],
        ['− Money out', m2(L.out)],
        L.certDiv > 0 && ['+ Certificate dividends', m2(L.certDiv)],
        [`= Cash on ${dateShort(L.to)}`, m2(L.end), true],
      ]) + b.slot(pair) + key([['sq2', 'In'], ['sq', 'Out']]),
    }) + note(`Transfers between your own accounts${L.toCert > 0 ? ` and the ${money(L.toCert)} moved into your certificate` : ''} aren’t counted as in or out. Paystubs and cash say you earned ${money(L.earned)} in these months; ${money(L.work)} of pay and cash reached the bank.`)
      + (L.flags.length ? sec('Deposits worth a second look', rows(L.flags.map(f => ({
        icon: f.unexplained ? I.mid : I.info, color: f.unexplained ? 'var(--mid-ink)' : CAT.cash, t: `${f.label} · ${m2(f.amount)}`, s: `${f.account} · ${plain(f.note)}`,
      }))), L.unexplained > 0 ? `${money(L.unexplained)} came in with no description. If that was your own money coming back from an account Wallet can’t see, the same amount of “money out” was a transfer too, not spending.` : 'Large deposits that aren’t pay, cash or a transfer between your accounts') : '')
      + fold('Every month', `${L.months.length} months`, tbl(['Month', 'In', 'Out', 'Kept', 'Cash'],
        L.months.map(x => [x.label, money(x.in), money(x.out), tone(x.change), money(x.end)]),
        ['Total', money(L.in), money(L.out), tone(L.change), money(L.end)]))
      + sec('Two ways to measure a month’s spending', rows([
        { icon: I.bills, color: CAT.bills, t: 'Bills + card spending', s: 'Your Bills tab plus card statements, last 6 months', v: money(M.save ? M.save.ef?.need ?? M.save.bills + M.save.spend : M.billsMonthly), vs: '/ month' },
        { icon: I.flow, color: CAT.flow, t: 'Earned − kept', s: 'Take-home minus what your accounts grew, last 6 months', v: money(L.spentByIncome6), vs: '/ month' },
        { icon: I.save, color: CAT.cash, t: 'Left the bank', s: `Every withdrawal, transfers out included${L.unexplained > 0 ? ' (see the deposits above)' : ''}`, v: money(L.outAvg6), vs: '/ month' },
      ]), 'The first two should agree; the plan uses the first'));
  }

  /* income: every job, every tax */
  const T = M.taxes, taxRows = [['Federal income', T.fed], ['Social Security', T.ss], ['Medicare', T.med], ['State income', T.state], ['State disability (SDI)', T.sdi]].filter(x => x[1] > 0);
  const listedTax = sum(taxRows.map(x => x[1]));
  let inc = hc({
    cat: 'income', icon: 'income', eyebrow: 'From your paystubs', big: money(M.ytd.paystubs), unit: 'after tax',
    label: `${M.ytd.checks} paychecks · ${int(M.ytd.hours)} hours`,
    body: math([
      ['Gross (wages + tips)', m2(M.ytd.gross)],
      ...taxRows.map(([l, v]) => [`− ${l}`, m2(v)]),
      M.ytd.earlierTax > 0 && ['− Taxes before the first listed paycheck', m2(M.ytd.earlierTax)],
      ['= After tax', m2(M.ytd.paystubs), true],
      M.ytd.cash > 0 && ['+ Cash deposits no paystub shows', m2(M.ytd.cash)],
      M.ytd.cash > 0 && ['= Take-home', m2(M.ytd.takeHome), true],
    ]),
  });
  inc += M.jobs.map(j => {
    const a = j.actual.filter(s => s.date.getFullYear() === y), e = j.earlier;
    const gross = sum(a.map(s => s.gross)) + (e?.gross || 0), tax = sum(a.map(s => s.tax)) + (e?.tax || 0), th = sum(a.map(s => s.takeHome)) + (e?.takeHome || 0);
    const hrs = sum(a.map(s => (s.hours || 0) + (s.otHours || 0))), ot = sum(a.map(s => s.otHours || 0)), tips = sum(a.map(s => s.tips)), checks = sum(a.map(s => s.check || 0));
    const l = M.lmh?.find(x => x.job === j.name);
    return fold(j.name, money(th), rows([
      { t: 'Gross', s: `${a.length} paychecks${e ? ` + ${m2(e.gross)} from before the first row` : ''}`, v: m2(gross) },
      { t: 'Tips', s: `${pct(gross ? tips / gross : 0)} of gross${a.some(s => s.grossTips != null) ? ' · paid out on top of the check' : ' · cash, kept each shift'}`, v: m2(tips) },
      { t: 'Taxes', s: `${pct(gross ? tax / gross : 0, 1)} of gross`, v: '−' + m2(tax) },
      { t: 'Net checks', s: 'What the paychecks themselves paid', v: m2(checks) },
      { t: 'Take-home', s: 'Checks + tips', v: m2(th) },
      { t: 'Hours', s: `${j.rate ? `${m2(j.rate)}/hr` : ''}${ot ? ` · ${r2(ot)} overtime at ${m2(j.otRate)}` : ''}`, v: int(hrs), vs: hrs ? `${m2((th - (e?.takeHome || 0)) / hrs)}/hr take-home` : '' },
      ...(l ? [{ t: 'A real Mid month', s: `Low ${money(l.month.low)} · High ${money(l.month.high)}${l.sheet?.mid != null ? ` · your sheet’s Mid is ${money(l.sheet.mid)}` : ''}`, v: money(l.month.mid) }] : []),
    ]));
  }).join('');
  if (listedTax > 0) inc += note(`Taxes withheld so far: ${m2(M.ytd.tax)}, ${pct(M.ytd.gross ? M.ytd.tax / M.ytd.gross : 0, 1)} of gross.`);
  h += group('Income', inc);

  /* the shift log */
  if (SH) {
    const worked = SH.byMonth.filter(x => x.n > 0), t = SH.totals, d10 = SH.prev10 != null ? SH.last10 - SH.prev10 : null;
    let s = hc({
      cat: 'income', icon: 'pay', eyebrow: `${SH.job} · ${t.n} shifts`, big: money(t.avgTips), unit: 'tips a shift',
      label: `${money(t.net)} in sales · ${pct(t.tipPct, 1)} tipped · ${money(t.avgNet)} sold a shift`,
      tline: SH.keptShare ? `About ${pct(SH.keptShare)} reaches your paystub after tip-out: ${money(t.avgTips * SH.keptShare)} a shift` : '', tone: 'flat',
      body: b.slot(chart({
        kind: 'bar', color: CAT.income, label: 'Tips per shift by month',
        cols: worked.map(x => ({ label: x.label, v: x.perShift, x })),
        read: c => `${c.label} · ${c.x.n} shifts${c.x.missed ? `, ${c.x.missed} missed` : ''} · ${money(c.v)} a shift · ${pct(c.x.tipPct, 1)} tipped${c.x.season ? ` · ${c.x.season.toLowerCase()}` : ''}`,
      })) + key([['sq', 'Tips on your sales, per shift']]),
    }) + stats([
      { l: 'Best shift', v: money(SH.best.tips), s: `${dateShort(SH.best.date)} · ${money(SH.best.net)} sold` },
      { l: 'Last 10 shifts', v: money(SH.last10), s: d10 != null ? `${d10 >= 0 ? '▲' : '▼'} ${money(Math.abs(d10))} vs the 10 before` : 'a shift' },
      { l: 'Missed shifts', v: String(t.missed), s: `≈ ${money(t.missed * t.avgTips * (SH.keptShare || 1))} in tips` },
      { l: 'Tips on your sales', v: money(t.tips), s: `${pct(t.tipPct, 2)} of ${money(t.net)}` },
    ]);
    if (SH.hold != null && SH.cur) {
      const c = SH.cur, lk = x => x.leak ?? x.calcLeak;
      s += hc({
        cat: 'bills', icon: 'bill', eyebrow: 'Voids + removals', big: pct(c.leakNow, 1), unit: `of sales in ${c.label}`,
        label: `Your hold is ${pct(SH.hold)} · ${pct(t.leak, 1)} across the year (${money(t.leakAmt)})`,
        tline: c.over ? `${((c.leakNow - SH.hold) * 100).toFixed(1)} points over your hold, ${c.n} shifts in` : 'Under your hold', tone: c.over ? 'down' : 'up',
        body: b.slot(chart({
          kind: 'line', color: CAT.bills, band: [0, SH.hold], zero: true, fmt: v => pct(v, 0), label: 'Voids and removals by month',
          cols: worked.map(x => ({ label: x.label, v: x.label === c.label ? c.leakNow : lk(x), x })),
          read: k => `${k.label} · ${pct(k.v, 1)}${k.x.note ? ` · ${k.x.note}` : ''}`,
        })) + key([['dot', 'Share of sales'], ['band', `Under ${pct(SH.hold)}`]]),
      });
      if (SH.notes.length) s += sec('Notes in your sheet', rows(SH.notes.map(n => ({ icon: I.info, color: CAT.bills, t: n.label, s: n.note }))));
    }
    s += fold('By weekday', `${SH.byDay.length} days`, rows(SH.byDay.map(d => ({ t: d.day, s: `${d.n} shift${d.n === 1 ? '' : 's'} · ${money(d.net)} sold`, v: money(d.tips), vs: 'tips a shift' }))))
      + fold('What you sold', money(t.net), shares(SH.cats.map(c => ({ label: c.name, value: c.total })), money))
      + fold('Every month', `${worked.length} months`, tbl(['Month', 'Shifts', 'Sales', 'Tips', 'V+R'],
        worked.map(x => [x.label, `${x.n}`, money(x.net), money(x.tips), pct(x.leak ?? x.calcLeak, 1)]), ['Total', String(t.n), money(t.net), money(t.tips), pct(t.leak, 1)]));
    h += group('Shift log', s);
  }

  /* debt, credit, accounts */
  if (W) {
    const A = M.accounts, Ln = A.loan, f = M.fico.last;
    const debt = [];
    if (Ln) debt.push({ icon: I.flag, color: CAT.cash, t: Ln.name, s: `${pct(Ln.apr, 2)} APR · ${m2(Ln.payment)} a month · ${m2(Ln.interestYear)} interest in ${Ln.asOf.getFullYear()} · done ${monthYear(Ln.payoff?.end || Ln.asOf)}`, v: money(Ln.balance), vs: `of ${money(Ln.original)}` });
    for (const c of W.cards) debt.push({
      icon: I.card, color: CAT.credit, t: c.name,
      s: [c.apr != null && `${c.apr}% APR`, `paid in full ${c.streak} in a row`, c.due && c.due >= M.today && c.minDue != null && `${m2(c.minDue)} minimum due ${dateShort(c.due)}`, c.interest > 0 && `${m2(c.interest)} interest ever`].filter(Boolean).join(' · '),
      v: m2(c.balance), vs: `of ${money(c.limit)}`,
    });
    for (const c of M.cards.filter(x => x.isNew)) debt.push({ icon: I.card, color: CAT.credit, t: c.name, s: 'New · no statements yet', v: '–', vs: c.current?.limit ? `of ${money(c.current.limit)}` : '' });
    if (f) debt.push({ icon: I.score, color: CAT.score, t: 'Credit score', s: `FICO Score 8 · ${pct(M.util.value ?? 0, 1)} of your limits used`, v: String(f.score), vs: M.fico.delta != null ? `${signedInt(M.fico.delta)} last month` : '' });
    const acct = [
      { icon: I.pay, color: CAT.cash, t: 'Checking', s: 'Last statement', v: m2(W.checking) },
      { icon: I.save, color: CAT.cash, t: 'Savings', s: 'Last statement', v: m2(W.savings) },
    ];
    if (A.cert) acct.push({ icon: I.shield, color: CAT.cash, t: A.cert.name || 'Certificate', s: `${A.cert.rate ? pct(A.cert.rate, 2) + ' · ' : ''}${A.cert.matures ? `unlocks ${dateShort(A.cert.matures)}, ${A.cert.matures.getFullYear()}` : ''} · ${m2(A.cert.dividends)} earned this year`, v: m2(A.cert.balance) });
    if (L) acct.push({ icon: I.info, color: CAT.bills, t: 'Fees and dividends', s: `${y}, from the statements`, v: `−${m2(L.fees)}`, vs: `+${m2(L.dividends)} earned` });
    h += group('What you owe', rows(debt)) + group('What you have', rows(acct));
  }

  /* the checks */
  if (C?.total) {
    const whole = c => c.app === 'all match' || / match$/.test(c.app);
    const item = c => ({
      icon: c.ok ? I.good : I.bad, color: c.ok ? 'var(--good-ink)' : 'var(--mid-ink)', t: c.label,
      s: c.ok ? (whole(c) ? 'Every row adds up' : `Your sheet says ${c.sheet}${c.note ? ` · ${c.note}` : ''}`)
        : whole(c) ? c.note || `${c.app} of ${c.sheet}` : `Your sheet says ${c.sheet}; the rows add up to ${c.app}${c.note ? ` (${c.note})` : ''}`,
      v: c.ok ? (whole(c) ? c.sheet : c.app) : '',
    });
    let s = hc({
      cat: 'flow', icon: 'good', eyebrow: 'Sheet check', big: `${C.ok}<span class="of"> of ${C.total}</span>`, unit: 'totals match',
      label: 'Wallet adds up your rows itself, then compares with the totals your sheets print',
      tline: C.issues.length ? `${C.issues.length} to look at in your sheet` : 'Everything adds up', tone: C.issues.length ? 'down' : 'up',
    });
    if (C.issues.length) s += sec('To fix in your sheet', rows(C.issues.map(c => ({ ...item(c), t: `${c.tab} · ${c.label}` }))));
    s += C.tabs.map(tab => { const list = C.list.filter(c => c.tab === tab), ok = list.filter(c => c.ok).length; return fold(tab, `${ok} of ${list.length}`, rows(list.map(item))); }).join('');
    s += fold('What Wallet reads', `${C.rows.length} tabs`, rows([
      ...C.rows.map(r => ({ t: r.tab, s: r.what, v: int(r.n) })),
      ...C.left.map(x => ({ t: x.what, s: x.why, v: m2(x.amount) })),
    ]));
    h += group('Checked against your sheets', s);
  }
  return b.el(h);
}

/* ---------------- next year, month by month ---------------- */
export function nextView(M) {
  const b = builder(), N = M.next, S = M.save, W = M.worth;
  if (!N) return b.el(head('Next year', 'Month by month') + note('Add paystubs to your sheet and next year’s plan shows up here.'));
  let h = head(String(N.year), 'Your plan for next year, from this year’s real numbers');
  const lo = N.save - N.sd, hi = N.save + N.sd;
  h += hc({
    cat: 'flow', icon: 'trend', eyebrow: `${N.year} plan`, big: money(N.save), unit: 'to save',
    label: `${money(N.income)} in − ${money(N.bills)} bills − ${money(N.spend)} spending`,
    tline: `Likely ${money(lo)} to ${money(hi)}${N.floor != null && N.floor > 0 ? ` · at least ${money(N.floor)} if every month ran like your lowest` : ''}`, tone: N.save >= 0 ? 'up' : 'down',
    body: b.slot(chart({
      kind: 'range', color: CAT.flow, label: `What you can save each month of ${N.year}`, goal: S?.safe > 0 ? { v: S.safe } : null,
      cols: N.months.map(x => ({ label: x.label, v: x.save, lo: x.lo, hi: x.hi, proj: true, x })),
      read: c => `${c.label} · ${money(c.x.income)} in → save ${signed(c.v)}${c.x.extra.some(Boolean) ? ' · 3 paydays' : ''}${c.x.factor < 0.99 ? ` · ${c.x.season.toLowerCase()} month` : ''}`,
    })) + key([['proj', 'Expected'], ['rng', 'Likely range'], ...(S?.safe > 0 ? [['goal', 'Your monthly floor']] : [])]),
  });
  h += stats([
    { l: 'Take-home', v: money(N.income), s: `${signed(N.income - N.thisYear)} vs ${M.year}` },
    { l: 'Saved a month', v: money(N.save / 12), s: `best ${N.best.label}, tightest ${N.worst.label}` },
    ...(N.endCash != null ? [{ l: `Cash by Dec ${N.year}`, v: money(N.endCash), s: `from about ${money(N.startCash)} on Jan 1` }] : []),
    ...(N.worthEnd != null && W ? [{ l: 'Net worth', v: signed(N.worthEnd), s: `from ${signed(W.net)} today` }] : []),
  ]);

  /* dates that matter */
  const ev = [];
  for (const e of N.events) if (e.kind === 'cert') ev.push({ icon: I.shield, color: CAT.cash, t: `${dateShort(e.date)}: your certificate unlocks`, s: `About ${money(e.value)}${e.rate ? `, earning ${pct(e.rate, 2)} now` : ''}. Compare rates before it renews.`, v: money(e.value) });
  if (N.ef) ev.push(N.ef.done
    ? { icon: I.good, color: CAT.flow, t: 'Emergency fund already full', s: `Six months of bills and spending is ${money(N.ef.target)}`, v: 'Done' }
    : N.ef.hit ? { icon: I.shield, color: CAT.flow, t: `${monthYear(N.ef.hit)}: emergency fund full`, s: `Cash reaches six months of bills and spending (${money(N.ef.target)}). After that, extra goes to the car loan.`, v: MONTHS[N.ef.hit.getMonth()] }
      : { icon: I.shield, color: CAT.flow, t: 'Emergency fund still filling', s: `${money(N.ef.endShort)} short of ${money(N.ef.target)} by December`, v: money(N.ef.endShort) });
  if (N.loan) ev.push({ icon: I.flag, color: CAT.cash, t: `Dec ${N.year}: car loan at ${money(N.loan.end)}`, s: `${money(N.loan.principal)} paid down, ${money(N.loan.interest)} of interest · done ${monthYear(N.loan.payoff)}`, v: money(N.loan.end) });
  if (N.extras.length) {
    const R = M.outlook.rhythm, by = new Map();
    let extra = 0;
    for (const x of N.extras) for (const j of x.jobs) { by.set(j, [...(by.get(j) || []), x.label]); extra += R[M.jobs.findIndex(k => k.name === j)]?.mean || 0; }
    ev.push({ icon: I.pay, color: CAT.income, t: `${N.extras.length} months with 3 paydays`, s: `${[...by].map(([j, ms]) => `${ms.join(', ')} from ${j}`).join(' · ')}. Bank the extra one.`, v: `+${money(extra)}`, vs: 'extra' });
  }
  const slow = N.months.filter(x => x.factor < 0.99);
  if (slow.length) ev.push({ icon: I.info, color: CAT.bills, t: `${slow.map(x => x.label).join(', ')}: planned lighter`, s: `Your shift log marks them slow; a slow month this year ran ${pct(1 - slow[0].factor)} under your usual tips a shift`, v: `−${pct(1 - slow[0].factor)}` });
  h += group('Dates that matter', rows(ev));

  /* the table */
  h += group('Month by month', `<div class="sec">${tbl(['Month', 'In', 'Out', 'Save', 'Cash'],
    N.months.map(x => [x.label + (x.extra.some(Boolean) ? '<em class="dotm">•</em>' : ''), money(x.income), money(x.bills + x.spend), tone(x.save), x.cash != null ? money(x.cash) : '–']),
    ['Total', money(N.income), money(N.bills + N.spend), tone(N.save), N.endCash != null ? money(N.endCash) : '–'])}</div>`
    + note(`• a month with 3 paydays. Out is ${money(N.bills / 12)} of bills plus ${money(N.spend / 12)} of card spending beyond bills.`));

  /* the rule and where it comes from */
  const R = M.outlook.rhythm;
  h += group('Where it comes from', rows([
    ...N.byJob.map((j, ji) => ({ icon: I.income, color: CAT.income, t: j.name, s: `${j.paydays} paydays × about ${money(R[ji]?.mean)} take-home`, v: money(j.total) })),
    ...(N.cashIn > 0 ? [{ icon: I.pay, color: CAT.income, t: 'Cash deposits', s: `${money(M.cashAvg)} a month, your recent average`, v: money(N.cashIn) }] : []),
  ]) + (N.rate > 0 ? note(`Keep the rule: move ${Math.round(N.rate * 100)}% of every paycheck the day it lands, and sweep what’s above ${money(S.low)} at month end. Bills, spending and pay per shift are held at today’s level: a raise, a new bill or a move changes this.`) : ''));
  return b.el(h);
}

/* ---------------- what if a job goes away ---------------- */
export function whatifView(M, pick) {
  const b = builder(), W = M.whatif, SH = M.shifts;
  if (!W) return b.el(head('What if', 'Losing a job') + note('Add paystubs to your sheet to see what losing a job would mean.'));
  const s = W.list.find(x => x.id === pick) || [...W.list].sort((a, z) => z.lostIncome - a.lostIncome).find(x => x.lost.length === 1) || W.list[0];
  const idx = W.list.indexOf(s), B = W.base, short = s.gap > 0;
  let h = head('What if', 'What happens if a job goes away, and what to do');
  if (W.list.length > 1) h += `<div class="seg-cap">If you lose</div><div class="seg sc" style="--n:${W.list.length}" role="tablist">${W.list.map((x, i) => `<button type="button" role="tab" data-sc="${esc(x.id)}" class="${x === s ? 'on' : ''}" aria-selected="${x === s}" aria-label="${esc(x.title)}">${esc(x.lost.length > 1 ? (x.lost.length === 2 ? 'Both' : 'All') : x.lost[0])}</button>`).join('')}<i class="seg-ind" style="transform:translateX(${idx * 100}%)"></i></div>`;

  const ui = s.ui, uiOn = ui && ui.weekly > 0;
  h += hc({
    cat: short ? 'score' : 'flow', icon: short ? 'bad' : 'good', eyebrow: s.title, big: money(Math.abs(s.gap)), unit: short ? 'short a month' : 'still left a month',
    label: `${money(s.lostIncome)} a month stops coming in · ${money(s.income)} still does`,
    tline: short ? (W.cash != null ? `Your ${money(W.cash)} lasts about ${s.runway.toFixed(1)} months${uiOn && s.outUI ? `, about ${s.outUI - 1} with unemployment` : uiOn ? ', over a year with unemployment' : ''}` : '') : 'Bills and spending stay covered', tone: short ? 'down' : 'up',
    body: math([
      [s.keep.length ? s.keep.join(' + ') : 'Paychecks', m2(s.pay)],
      B.cash > 0 && ['+ Cash deposits', m2(s.cashKeep)],
      ['− Bills', m2(B.bills)],
      B.spend > 0 && ['− Spending beyond bills', m2(B.spend)],
      ['= Each month', signed(-s.gap, true), true],
      uiOn && [`+ Unemployment, about ${money(ui.weekly)} a week`, m2(ui.monthly)],
      uiOn && [`= For the first ${ui.months} months`, signed(-s.gapUI, true), true],
    ]) + (short && W.cash != null ? b.slot(chart({
      kind: 'line', color: CAT.score, zero: true, label: 'Cash over the next 12 months',
      cols: [{ label: 'Now', v: W.cash, now: true }, ...s.path.map(p => ({ label: p.label, v: Math.max(0, uiOn ? p.withUI : p.cash), proj: true, p }))],
      read: c => (c.now ? `Today · ${money(c.v)}` : `${monthYear(c.p.date)} · ${c.v > 0 ? `${money(c.v)} left` : 'cash is gone'}${uiOn && c.p.k <= ui.months ? ' · unemployment still paying' : ''}`),
    })) + key([['dot', 'Now'], ['proj', uiOn ? 'Cash, with unemployment' : 'Cash, at today’s spending']]) : ''),
  });

  if (short) {
    const fix = [];
    if (ui) fix.push(uiOn
      ? { icon: I.shield, color: CAT.flow, t: `Unemployment: about ${money(ui.weekly)} a week`, s: `${ui.state} pays up to ${money(ui.wba)} a week for ${ui.weeks} weeks${s.keep.length ? `; your ${s.keep.join(' and ')} pay takes ${money(ui.wba - ui.weekly)} off` : ''}. File the first week.`, v: `+${money(ui.monthly)}`, vs: '/ month' }
      : { icon: I.info, color: CAT.bills, t: 'Unemployment: likely nothing', s: `What you’d still earn (about ${money(ui.keptWeekly)} a week) is over ${ui.state}’s limit for a partial benefit`, v: '$0' });
    fix.push(s.room >= 0
      ? { icon: I.bills, color: CAT.bills, t: `Hold spending beyond bills to ${money(s.room)}`, s: `It’s ${money(B.spend)} a month now. At ${money(s.room)} you break even without touching savings.`, v: `−${money(s.cut)}`, vs: '/ month' }
      : { icon: I.bills, color: CAT.bills, t: 'Cutting spending isn’t enough alone', s: `With nothing beyond bills you’re still ${money(-s.room)} short a month: bills are ${money(B.bills)}, income ${money(s.income)}`, v: `−${money(s.cut)}`, vs: 'helps' });
    if (s.hours) fix.push({ icon: I.pay, color: CAT.income, t: `${s.hours.week} more hours a week at ${s.hours.job}`, s: `Covers the whole gap at ${m2(s.hours.perHour)} an hour take-home`, v: `+${s.hours.week} hrs` });
    if (W.liquid != null) fix.push({
      icon: I.save, color: CAT.cash, t: `${money(W.liquid)} you can reach today`,
      s: W.locked > 0 && W.unlock ? `${money(W.locked)} more is in the certificate until ${dateShort(W.unlock)}, ${W.unlock.getFullYear()}.${s.liquidOut ? ` Checking and savings run out about ${Math.max(1, Math.round((s.liquidOut.until - s.liquidOut.months) * 4.345))} weeks before that; breaking it early costs some dividends.` : ''}` : 'Checking and savings',
      v: money(W.cash), vs: 'in all',
    });
    h += group('What closes the gap', rows(fix));
    h += group('The first week', rows([
      ...(ui ? [{ icon: I.flag, color: CAT.flow, t: `File with ${ui.agency} right away`, s: 'Benefits start from the week you file, not the week you lost the job' }] : []),
      { icon: I.flow, color: CAT.flow, t: 'Pause the paycheck transfers', s: `The ${Math.round((M.save?.rate || 0) * 100)}% you move to savings stays in checking until income is back` },
      { icon: I.card, color: CAT.credit, t: 'Bills and card minimums first', s: 'On-time payments protect your score; a carried balance costs far more than savings earn' },
      ...(M.accounts?.loan ? [{ icon: I.info, color: CAT.cash, t: 'Call the car lender before you miss one', s: `${m2(M.accounts.loan.payment)} a month is your biggest bill; lenders can defer a payment if you ask first` }] : []),
    ]));
  } else {
    h += group('What changes', rows([
      { icon: I.flow, color: CAT.flow, t: `You’d still save about ${money(s.saveLeft)} a month`, s: `Down from ${money(B.save)} today`, v: `−${money(B.save - s.saveLeft)}`, vs: '/ month' },
      ...(ui ? [{ icon: I.info, color: CAT.bills, t: uiOn ? `Unemployment: about ${money(ui.weekly)} a week` : 'Unemployment: likely nothing', s: uiOn ? `Up to ${ui.weeks} weeks` : `What you’d still earn (about ${money(ui.keptWeekly)} a week) is over ${ui.state}’s limit for a partial benefit`, v: uiOn ? `+${money(ui.monthly)}` : '$0' }] : []),
    ]));
  }

  /* your own early-warning number, when the job has a shift log */
  if (SH && SH.hold != null && SH.cur && s.lost.includes(SH.job)) {
    h += group('Your early warning', rows([{
      icon: SH.cur.over ? I.mid : I.good, color: SH.cur.over ? 'var(--mid-ink)' : 'var(--good-ink)', t: `Voids + removals: ${pct(SH.cur.leakNow, 1)} in ${SH.cur.label}`,
      s: `Your hold at ${SH.job} is ${pct(SH.hold)}. Over it in ${SH.overMonths} of ${SH.monthsWorked} months${SH.notes.length ? `; your sheet notes ${SH.notes.map(n => `${n.label}: ${n.note}`).join(', ')}` : ''}.`,
      v: SH.cur.over ? 'Over' : 'Under',
    }]));
  }
  h += group('Today, for comparison', rows(B.perJob.map(j => ({ icon: I.income, color: CAT.income, t: j.name, s: `${m2(j.perHour)} an hour take-home on recent checks`, v: money(j.month), vs: '/ month' }))
    .concat(B.cash > 0 ? [{ icon: I.pay, color: CAT.income, t: 'Cash deposits', s: 'Recent average; assumed to shrink with the tips you’d lose', v: money(B.cash), vs: '/ month' }] : [])
    .concat([{ icon: I.flow, color: CAT.flow, t: 'Left after bills and spending', s: `${money(B.income)} in − ${money(B.need)} out`, v: signed(B.save), vs: '/ month' }])));
  if (ui) h += note(`Unemployment is an estimate from ${ui.state}’s formula: your highest-paid quarter (${money(ui.highQ)}) ÷ 26, capped at ${money(W.rule.max)} a week, less most of what you still earn. It applies when you lose a job through no fault of your own, and it’s taxable.`);
  return b.el(h);
}
