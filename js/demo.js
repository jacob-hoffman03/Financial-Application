/* Demo data: a made-up planner laid out exactly like the real spreadsheet (Bills, Statements,
   Paystubs), so the app shows something before a sheet is connected and the parser is tested on
   the same shapes it reads in real life. Every name and number here is invented. Built around
   today's date so the demo never goes stale. */
import { MONTHS } from './format.js?v=2.0.0';

const fm = n => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const m2 = n => Math.round(n * 100) / 100;
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function demoSheets(today = new Date()) {
  const R = rng(20260);
  const between = (a, b) => a + (b - a) * R();
  const Y = today.getFullYear();
  const season = m => 0.9 + 0.16 * Math.sin(((m - 3) / 12) * 2 * Math.PI); // busier in summer

  /* ---------------- Paystubs ---------------- */
  const pay = [];
  const jobs = [
    { name: 'Harbor House', role: 'Server', rate: 16.5, ot: 24.75, start: new Date(Y, 0, 9), server: true },
    { name: 'Copper Kettle', role: 'Line Cook', rate: 19, ot: 28.5, start: new Date(Y, 0, 2), server: false },
  ];
  const recent = {};
  for (const j of jobs) {
    pay.push([`${j.name} (${j.role}) Jan-Dec ${Y}`, `Period\n( ${Y} )`, 'Time', 'Hourly Pay', 'Pay', 'Cumulation', 'Tax\n( 1 Allowances )', `${j.name} (${j.role}) Jan-Dec ${Y}`]);
    pay.push(['Gross', 'Net']);
    pay.push(['Day', 'Date', `H ($${j.rate}/hr)`, `OT ($${j.ot}/hr)`, 'Total', 'Tips', 'Total', 'Tips', 'Gross', 'Net', 'Tax', 'Fed Inc', 'Soc Sec', 'Medic', 'CA State', 'CA SDI', 'Total']);
    let cg = 0, cn = 0, ct = 0, lastMonth = -1, upcoming = 0;
    recent[j.name] = [];
    for (let d = new Date(j.start); upcoming < 2; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 14)) {
      if (d.getFullYear() > Y) break;
      const future = d > today;
      if (future) upcoming++;
      const s = season(d.getMonth());
      const hours = m2(between(26, 39) * s);
      const otH = j.server ? 0 : m2(between(0, 5));
      const hp = m2(hours * j.rate), op = m2(otH * j.ot);
      const tips = j.server ? m2(between(980, 1480) * s) : m2(between(240, 560) * s);
      const gross = m2(hp + op + tips);
      const fed = m2(gross * 0.082), ss = m2(gross * 0.062), med = m2(gross * 0.0145), st = m2(gross * 0.024), sdi = m2(gross * 0.011);
      const tax = m2(fed + ss + med + st + sdi);
      const check = m2(gross - tax - tips);           // tips are paid out nightly; the check is wages after tax
      const keptEach = m2(tips / 6);                  // a server's sheet shows tips per shift (3 a week)
      const kept = tips;
      if (!future) { cg = m2(cg + gross); cn = m2(cn + check); ct = m2(ct + tax); recent[j.name].push({ m: d.getMonth(), take: check + kept }); }
      const mon = d.getMonth() !== lastMonth ? MONTHS[d.getMonth()] : null;
      lastMonth = d.getMonth();
      const row = [];
      if (mon) row.push(mon);
      row.push('F', `${d.getMonth() + 1}/${d.getDate()}`, hours.toFixed(2), fm(hp));
      if (!j.server) row.push(String(otH), fm(op));
      row.push(fm(gross));
      if (j.server) row.push(fm(tips));
      row.push(fm(check), j.server ? `3x ${fm(keptEach)}` : fm(tips));
      if (!future) row.push(fm(cg), fm(cn), fm(ct));
      row.push(fm(fed), fm(ss), fm(med), fm(st), fm(sdi), fm(tax));
      if (mon) row.push(mon);
      pay.push(row);
    }
    j.ytd = { gross: cg, net: m2(cg - ct) };
  }

  /* ---------------- Bills ---------------- */
  const bill = (name, amt, card, est = false) => [name, fm(amt) + (est ? '^' : ''), fm(amt * 6) + (est ? '^' : ''), fm(amt * 12) + (est ? '^' : ''), ...(card ? [card] : [])];
  const groups = [
    { name: 'Car', items: [['Car Loan', 412.5, 'Summit Auto Loan'], ['Car Insurance', 168.2, 'Summit Credit'], ['Gas', 210, 'Nova Card', true]] },
    { name: 'House', future: true, items: [['1BR Apartment', 1750, 'Summit Debit', true], ['Renters Insurance', 18, 'Summit Credit'], ['Utilities', 130, 'Summit Credit']] },
    { name: 'Lifestyle', items: [['Phone', 85, 'Summit Credit'], ['Gym', 29.99, null], ['Music', 10.99, null], ['Food', 520, 'Nova Card', true]] },
  ];
  const bills = [['Title ( c/40/30/30 )', 'Amount (1/m)', '(6/m)', '(12/m)', 'Card']];
  let net = 0;
  groups.forEach((g, gi) => {
    g.items.forEach((it, i) => {
      const r = bill(it[0], it[1], it[2], it[3]);
      if (i === 0) r.unshift(g.name);
      if (i === 0 && gi === 0) r.unshift('Bills (/m)');
      bills.push(r);
    });
    const tot = m2(g.items.reduce((s, it) => s + it[1], 0));
    if (!g.future) net = m2(net + tot);
    bills.push([`Total (${g.name})${g.future ? ' Future Use' : ''}`, fm(tot) + '/m', fm(tot * 12) + ' (12/m)']);
  });
  bills.push(['Net Bills', fm(net) + ' (1/m)', fm(net * 12) + ' (12/m)']);
  bills.push(['Cumulation (L/M/H)', 'Amount (1/m)', 'Check (1/m)']);
  let mid = 0;
  for (const j of jobs) {
    const r = recent[j.name].slice(-12);
    const per = {};
    r.forEach(x => { per[x.m] = (per[x.m] || 0) + x.take; });
    const vals = Object.values(per).slice(-6);
    const avg = vals.reduce((s, v) => s + v, 0) / Math.max(1, vals.length);
    const lv = { low: Math.round(avg * 0.82 / 10) * 10, mid: Math.round(avg * 0.95 / 10) * 10, high: Math.round(avg * 1.1 / 10) * 10 };
    mid += lv.mid;
    bills.push([j.name, 'Low', fm(lv.low), fm(lv.low * 0.42)]);
    bills.push(['Mid', fm(lv.mid), fm(lv.mid * 0.42)]);
    bills.push(['High', fm(lv.high), fm(lv.high * 0.42)]);
  }
  bills.push(['Net Monthly (Mid)', fm(mid) + '^ (1/m)', fm(mid * 12 / 52) + '^ (1/w)', fm(mid * 12) + '^ (12/m)']);
  bills.push(['GROSS', 'NET\n( After Tax )', 'SAVE\n( 30% Net )']);
  const allNet = m2(jobs.reduce((s, j) => s + j.ytd.net, 0));
  jobs.forEach((j, i) => bills.push([j.name, fm(j.ytd.gross), fm(j.ytd.net), ...(i === 0 ? [fm(allNet * 0.3)] : [])]));
  bills.push(['Overall', fm(m2(jobs.reduce((s, j) => s + j.ytd.gross, 0))), fm(allNet)]);
  const surplus = m2(mid - net);
  bills.push([fm(surplus * 12) + '^ (12/m)', `Save ${fm(surplus)}^ (1/m)`]);

  /* ---------------- Statements ---------------- */
  const st = [];
  const now = today.getMonth();
  const cards = [
    { name: 'Summit Credit', goal: 1, limit: m => (m >= 8 ? 3000 : 1500), from: 0, spend: [260, 820], carry: [0, 0.06] },
    { name: 'Nova Card', goal: 0, limit: () => 3000, from: 3, spend: [900, 2300], carry: [0, 0.32] },
    { name: 'Atlas Card', goal: 0, limit: () => 2000, from: Math.min(11, now), spend: [0, 0], carry: [0, 0] },
  ];
  let score = 731;
  const fico = [];
  for (let m = 0; m < 12; m++) { score = Math.max(300, Math.min(850, Math.round(score + between(-11, 15)))); fico.push(score); }
  for (const c of cards) {
    st.push([`${c.name} Statement`, `Period\n( ${Y} )`, `${c.name} (G/${c.goal.toFixed(2)}%)`, `${c.name} Statement`]);
    st.push(['Limit', 'Purchases (-)', 'Payments (+)', 'Statement\n( balance )', 'Available\n( credit )', 'Utilization (%)', 'FICO\n( Score 8 )']);
    let prevScore = null, prevBal = 0;
    for (let m = 0; m < 12; m++) {
      if (m < c.from || m > now) { st.push([MONTHS[m]]); continue; }
      const lim = c.limit(m);
      if (m === now) {
        const p = m2(between(c.spend[0], c.spend[1]) * 0.5);
        const lo = fico[now - 1] ?? fico[0];
        st.push([MONTHS[m], fm(lim), fm(p), fm(m2(p + prevBal)), fm(0), fm(lim), '0.00%', `${lo + 2}-${lo + 8}`]);
        continue;
      }
      const day = 6 + (c.name.length % 3);
      const purch = m2(between(c.spend[0], c.spend[1]));
      const bal = Math.min(m2(lim * between(c.carry[0], c.carry[1])), m2(prevBal + purch));
      between(-15, 15);                                 // (keeps the dice in step with earlier versions)
      const paid = m2(prevBal + purch - bal);           // last balance + purchases − payments = this balance
      prevBal = bal;
      const delta = prevScore == null ? 0 : fico[m] - prevScore;
      prevScore = fico[m];
      st.push([`${MONTHS[m]} ${String(day).padStart(2, '0')}`, fm(lim), fm(purch), fm(paid), fm(bal), fm(lim - bal), (bal / lim * 100).toFixed(2) + '%', `${fico[m]} (${m + 1}/28) ${delta >= 0 ? '+' : ''}${delta}`]);
    }
  }

  /* ---------------- Shift Review: the server job, three shifts a week ---------------- */
  const S2 = rng(4071), sb = (a, b) => a + (b - a) * S2();   // its own dice, so the tabs above never change
  const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const pace = m => (season(m) > 1.01 ? 'HEAVY' : season(m) < 0.84 ? 'SLOW' : 'MODERATE');
  const sj = jobs[0], HEAD = ['', '', 'Day', 'Date', 'Beer', 'Food', 'Liquor', 'NA Beverage', 'Wine', 'Net', 'Net Tax', 'Gross', 'Non-cash Tips', 'Total', 'Voids', 'Removals', 'Discounts', 'Employee'];
  const sh = [['Leak 4% Hold', '', '', `${sj.name} (${sj.role}) Jan-Dec ${Y}`], HEAD];
  const tot = { n: 0, net: 0, alc: 0, tips: 0, leak: 0, gross: 0 };
  let block = [], bm = -1, bl = 0, bg = 0;
  const flush = () => {
    if (!block.length) return;
    block[0][0] = pace(bm);
    block[0][1] = `${LONG[bm]} ${bg ? (bl / bg * 100).toFixed(1) : '0.0'}%`;
    sh.push(...block);
    block = []; bl = 0; bg = 0;
  };
  for (let d = new Date(sj.start); d <= today && d.getFullYear() === Y; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const wd = d.getDay();
    if (wd !== 2 && wd !== 4 && wd !== 6) continue;
    if (d.getMonth() !== bm) { flush(); bm = d.getMonth(); }
    const date = `${d.getMonth() + 1}/${d.getDate()}`, day = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa'][wd];
    if (S2() < 0.04) { block.push(['', '', day, date, 'MISSED', ...Array(13).fill('')]); continue; }
    const k = season(d.getMonth()) * (wd === 6 ? 1.18 : 1);
    const food = m2(sb(880, 1320) * k), beer = m2(sb(40, 110) * k), liq = m2(sb(130, 300) * k), na = m2(sb(50, 110) * k), wine = m2(sb(70, 210) * k);
    const net = m2(food + beer + liq + na + wine), tax = m2(net * 0.0775), gross = m2(net + tax);
    const tips = m2(net * sb(0.17, 0.215)), voids = m2(gross * sb(0.004, 0.03)), rem = m2(gross * sb(0.008, 0.045)), disc = m2(gross * sb(0, 0.02));
    block.push(['', '', day, date, fm(beer), fm(food), fm(liq), fm(na), fm(wine), fm(net), fm(tax), fm(gross), fm(tips), fm(m2(gross + tips)), fm(voids), fm(rem), fm(disc), fm(m2(sb(0, 14)))]);
    tot.n++; tot.net = m2(tot.net + net); tot.alc = m2(tot.alc + beer + liq + wine); tot.tips = m2(tot.tips + tips); tot.leak = m2(tot.leak + voids + rem); tot.gross = m2(tot.gross + gross);
    bl += voids + rem; bg += gross;
  }
  flush();
  sh.push(HEAD, ['Total', String(tot.n), fm(tot.net), fm(tot.alc), fm(tot.tips), `${(tot.tips / (tot.net || 1) * 100).toFixed(2)}%`, fm(tot.leak), `${(tot.leak / (tot.gross || 1) * 100).toFixed(2)}%`, fm(m2(tot.net / (tot.n || 1))), fm(m2(tot.tips / (tot.n || 1)))]);

  return {
    title: 'Demo Planner',
    demo: true,
    sheets: [
      { name: 'Bills', values: bills },
      { name: 'Statements', values: st },
      { name: 'Paystubs', values: pay },
      { name: 'Shift Review', values: sh },
    ],
  };
}
