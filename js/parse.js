/* Reads the planner spreadsheet into Wallet’s model.

   Input is what the Apps Script bridge sends: { title, sheets: [{ name, values }] }, where
   values is the sheet's getDisplayValues(): one array of strings per row, '' wherever a cell
   is blank or hidden under a merge. Every row is compacted to its non-blank cells first, so
   the parser follows the order of the values rather than column letters, and keeps working
   when columns are added, merged or moved.

   Sheets are found by name (Bills, Statements, Paystubs, optional Goals), falling back to
   what's in them. Nothing here knows any employer, bank or card by name. */

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{1,2}))?$/i;
const DATE_RE = /^(\d{1,2})\/(\d{1,2})$/;
const LEVEL_RE = /^(low|mid|high)$/i;

const sum = a => a.reduce((s, v) => s + (v || 0), 0);
const r2 = v => Math.round(v * 100) / 100;

/* "$1,234.56", "-$5", "($5.00)", "9.40%", "$250.00^", "$985.13/m", "$3,570.00^ (1/m)", "±$500" */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v == null) return null;
  let s = String(v).trim();
  if (!s) return null;
  s = s.replace(/\^/g, '').replace(/\s*\(\d+\/[mw]\)\s*$/i, '').replace(/\/[mw]$/i, '').trim();
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  s = s.replace(/^[±+]/, '');
  if (s[0] === '-' || s[0] === '−') { neg = !neg; s = s.slice(1); }
  if (s[0] === '$') s = s.slice(1).trim();
  if (s[0] === '-' || s[0] === '−') { neg = !neg; s = s.slice(1); }
  let pct = false;
  if (s.endsWith('%')) { pct = true; s = s.slice(0, -1).trim(); }
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^\.\d+$/.test(s)) return null;
  let n = parseFloat(s.replace(/,/g, ''));
  if (pct) n /= 100;
  return neg ? -n : n;
}
/* the first dollar amount inside some text: "Save $1,766.92^ (1/m)" -> 1766.92 */
export function moneyIn(s) {
  const m = String(s ?? '').match(/\(\s?-?\$\s?[\d,]+(?:\.\d+)?\s?\)|-?\$\s?[\d,]+(?:\.\d+)?/);
  return m ? num(m[0].replace(/\s/g, '')) : null;
}
const isMoney = c => typeof c === 'string' && c.includes('$') && num(c) != null;
const isEst = c => typeof c === 'string' && c.includes('^');
const clean = s => String(s).replace(/\^/g, '').replace(/\s+/g, ' ').trim();
export function compact(row) {
  return (row || []).map(c => (c == null ? '' : String(c).trim())).filter(c => c !== '');
}

export function parsePlanner(input, { today = new Date() } = {}) {
  const sheets = (input?.sheets || []).map(s => ({
    name: String(s.name || ''),
    rows: (s.values || []).map(compact).filter(r => r.length),
  }));
  // "History" tabs (years of past statements and paystubs) are read separately, never as this year's planner
  const main = sheets.filter(s => !/histor/i.test(s.name));
  const byName = re => main.find(s => re.test(s.name));
  const byRows = test => main.find(s => s.rows.some(test));
  const billsS = byName(/bill/i) || byRows(r => /^net bills/i.test(r[0]));
  const stS = byName(/statement/i) || byRows(r => r.some(c => /\S\s+statement$/i.test(c)));
  const payS = byName(/pay ?stub|paycheck|payroll/i) || byRows(r => r.some(c => /^H\s*\(\$/i.test(c)));
  const goalS = byName(/^goals?\b|\bgoals?$/i);
  // the shift log (a server's sales, tips and voids per shift) is read by column, so it gets the raw grid
  const isShiftHead = r => (r || []).some(c => /^date$/i.test(String(c).trim())) && (r || []).some(c => /tips/i.test(String(c))) && (r || []).some(c => /^voids?$/i.test(String(c).trim()));
  const shiftS = (input?.sheets || []).find(s => !/histor/i.test(String(s.name || '')) && (s.values || []).slice(0, 6).some(isShiftHead));
  return {
    shifts: shiftS ? parseShifts(shiftS.values) : null,
    title: String(input?.title || '').replace(/^[^\p{L}\p{N}]+/u, '').trim() || 'Planner',
    bills: billsS ? parseBills(billsS.rows) : parseBills([]),
    cards: stS ? parseStatements(stS.rows, today) : [],
    jobs: payS ? parsePaystubs(payS.rows, today) : [],
    goals: goalS ? parseGoals(goalS.rows) : [],
    history: parseHistory((input?.sheets || []).filter(s => /histor/i.test(String(s.name || '')))),
  };
}

/* ---------- History: years of past statements and paystubs (a second sheet, tabs named "History …").
   Each tab is recognised by its header row, and columns are read by header name, so their order
   doesn't matter. Values are as the sheet shows them ("1,386.16", "2026-06-30" or "6/30/2026"). ---------- */
export function histDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
  return null;
}
export function parseHistory(sheets) {
  const out = { cards: [], bank: [], other: [], stubs: [], summary: [], deposits: [] };
  for (const sh of sheets) {
    const rows = (sh.values || []).map(r => r.map(c => String(c ?? '').trim()));
    const hi = rows.findIndex(r => r.filter(Boolean).length >= 3);
    if (hi < 0) continue;
    const H = rows[hi].map(h => h.toLowerCase());
    const has = (...names) => names.every(n => H.includes(n));
    const ix = n => H.indexOf(n);
    const recs = rows.slice(hi + 1).filter(r => r.some(Boolean)).map(r => {
      const o = {};
      H.forEach((h, i) => { if (h) o[h] = r[i] ?? ''; });
      return o;
    });
    const n = v => num(v);
    if (has('month ending', 'payroll')) {
      // money coming in, per account per month, split by where it came from
      for (const r of recs) {
        const date = histDate(r['month ending']);
        if (!date) continue;
        out.deposits.push({
          date, account: r.account || '', total: n(r['deposits in']) || 0, payroll: n(r.payroll) || 0,
          cash: n(r['cash & checks']) || 0, own: n(r['from your own accounts']) || 0, family: n(r['from family / joint owner']) || 0, other: n(r['other in']) || 0,
          out: n(r.withdrawals) || 0, share: r.share || '', check: (r['balance check'] || '').toLowerCase(), notes: r.notes || '',
        });
      }
    } else if (has('card', 'statement closes')) {
      for (const r of recs) {
        const date = histDate(r['statement closes']);
        if (!date || !r.card) continue;
        const limit = n(r['credit limit']), bal = n(r['balance incl. installments']) ?? n(r['statement balance']);
        out.cards.push({
          card: r.card, date, limit, prev: n(r['previous balance']),
          purchases: r2((n(r.purchases) || 0) + (n(r['installment plans bought']) || 0)),
          payments: n(r['payments & credits']), interest: n(r.interest) || 0, fees: n(r.fees) || 0,
          balance: bal, util: n(r.utilization) ?? (limit && bal != null ? bal / limit : null), apr: n(r['apr %']),
          statement: n(r['statement balance']), minDue: n(r['minimum due']), due: histDate(r['due date']), notes: r.notes || '',
        });
      }
    } else if (has('month ending', 'type', 'ending balance')) {
      for (const r of recs) {
        const date = histDate(r['month ending']);
        if (!date) continue;
        out.bank.push({ date, type: r.type.toLowerCase(), name: r['account (as printed)'] || '', id: r['share / last 4'] || '', begin: n(r['beginning balance']), end: n(r['ending balance']), dividends: n(r.dividends) || 0, fees: n(r.fees) || 0, notes: r.notes || '' });
      }
    } else if (has('month ending', 'ending balance')) {
      for (const r of recs) {
        const date = histDate(r['month ending']);
        if (!date) continue;
        const name = r['account (as printed)'] || '';
        const notes = r.notes || '';
        const mat = notes.match(/matures\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i), rate = notes.match(/(?:dividend rate|APY earned)\s+([\d.]+)%/i), orig = notes.match(/new loan balance\s+([\d,.]+)/i);
        out.other.push({
          date, name, id: r.id || '', kind: /loan/i.test(name) ? 'loan' : /cert|cd\b/i.test(name) ? 'cert' : 'other',
          begin: n(r['beginning balance']), payment: n(r.payments), interest: n(r.interest) || 0, end: n(r['ending balance']), apr: n(r['apr %']), dividends: n(r.dividends) || 0,
          matures: mat ? histDate(mat[1]) : null, rate: rate ? +rate[1] / 100 : null, original: orig ? num(orig[1]) : null,
        });
      }
    } else if (has('job', 'pay date')) {
      for (const r of recs) {
        const date = histDate(r['pay date']);
        if (!date || !r.job) continue;
        out.stubs.push({
          job: r.job, date, hours: (n(r['regular hrs']) || 0) + (n(r['ot hrs']) || 0), tips: n(r.tips) || 0, gross: n(r.gross), taxes: n(r['total taxes']), net: n(r['net check']), ytdGross: n(r['ytd gross']),
          parts: { fed: n(r.federal) || 0, ss: n(r['social security']) || 0, med: n(r.medicare) || 0, state: n(r.state) || 0, sdi: n(r.sdi) || 0 },
        });
      }
    } else if (has('section', 'year', 'what', 'amount')) {
      for (const r of recs) if (r.section && /^\d{4}$/.test(r.year)) out.summary.push({ section: r.section, year: +r.year, what: r.what, amount: n(r.amount), notes: r.notes || '' });
    }
  }
  for (const k of ['cards', 'bank', 'other', 'stubs', 'deposits']) out[k].sort((a, b) => a.date - b.date);
  out.has = out.cards.length + out.bank.length + out.other.length + out.stubs.length + out.deposits.length > 0;
  return out;
}

/* ---------- Bills: groups of monthly bills, income scenarios, and the year summary ---------- */
export function parseBills(rows) {
  const out = {
    groups: [], monthly: null, yearly: null, scenarios: {}, netMonthly: null,
    jobsYtd: [], overall: null, saveRate: null, saveTarget: null, surplusYear: null, surplusMonth: null,
  };
  let g = null, mode = 'bills', job = null;
  for (const r of rows) {
    const a = r[0];
    if (mode === 'bills') {
      if (/^title\b/i.test(a)) continue;
      if (/^net bills/i.test(a)) { out.monthly = num(r[1]); out.yearly = num(r[2]); mode = 'after'; continue; }
      if (/^total\b/i.test(a)) {
        if (g) { g.total = num(r[1]); if (/future/i.test(a)) g.future = true; }
        continue;
      }
      const mi = r.findIndex(isMoney);
      if (mi < 1) continue;
      const labels = r.slice(0, mi);
      if (labels.length >= 2 || !g) {
        g = { name: clean(labels.length >= 2 ? labels[labels.length - 2] : 'Bills'), items: [], total: null, future: false };
        out.groups.push(g);
      }
      const amts = [];
      let k = mi;
      while (k < r.length && isMoney(r[k]) && amts.length < 3) amts.push(r[k++]);
      const name = labels[labels.length - 1];
      // a merged Card cell only reports its value on the first row it covers, so a blank card
      // means "same card as the bill above" within a group
      const prev = g.items[g.items.length - 1];
      const card = k < r.length && !isMoney(r[k]) ? clean(r[k]) : prev ? prev.card : null;
      g.items.push({
        name: clean(name),
        amount: num(amts[0]),
        estimate: isEst(amts[0]) || isEst(name),
        card,
      });
      continue;
    }
    if (/^cumulation/i.test(a)) { mode = 'scen'; continue; }
    if (/^net monthly/i.test(a)) { out.netMonthly = num(r[1]); mode = 'after'; continue; }
    if (/^gross$/i.test(a)) {
      mode = 'summary';
      const s = r.find(c => /save/i.test(c)), p = s && s.match(/(\d+(?:\.\d+)?)\s*%/);
      if (p) out.saveRate = +p[1] / 100;
      continue;
    }
    if (mode === 'scen') {
      let i = 0;
      if (!LEVEL_RE.test(r[0]) && LEVEL_RE.test(r[1] || '')) { job = clean(r[0]); i = 1; }
      if (job && LEVEL_RE.test(r[i] || '')) {
        (out.scenarios[job] ||= {})[r[i].toLowerCase()] = { amount: num(r[i + 1]), check: num(r[i + 2]) };
      }
      continue;
    }
    if (mode === 'summary') {
      if (isMoney(a)) {
        out.surplusYear = num(a);
        const s = r.find(c => /save/i.test(c));
        if (s) out.surplusMonth = moneyIn(s);
        continue;
      }
      if (r.length >= 3 && isMoney(r[1])) {
        const row = { name: clean(a), gross: num(r[1]), net: num(r[2]) };
        if (r[3] && isMoney(r[3])) out.saveTarget = num(r[3]);
        if (/^(overall|total)/i.test(a)) out.overall = row; else out.jobsYtd.push(row);
      }
    }
  }
  for (const grp of out.groups) if (grp.total == null) grp.total = r2(sum(grp.items.map(i => i.amount)));
  if (out.monthly == null) out.monthly = r2(sum(out.groups.filter(x => !x.future).map(x => x.total)));
  out.futureMonthly = r2(sum(out.groups.filter(x => x.future).map(x => x.total)));
  return out;
}

/* ---------- Statements: one block per card, one row per statement ---------- */
export function parseStatements(rows, today = new Date()) {
  const cards = [];
  let c = null, year = today.getFullYear();
  for (const r of rows) {
    const title = r.find(x => /\S\s+statement$/i.test(x));
    if (title && !MONTH_RE.test(r[0])) {
      const y = r.map(x => x.match(/\(\s*(\d{4})\s*\)/)).find(Boolean);
      if (y) year = +y[1];
      const goal = r.map(x => x.match(/\(\s*G\s*\/\s*([\d.]+)\s*%\s*\)/i)).find(Boolean);
      c = { name: clean(title.replace(/\s+statement$/i, '')), year, goalUtil: goal ? +goal[1] / 100 : null, statements: [] };
      cards.push(c);
      continue;
    }
    if (!c) continue;
    const m = r[0].match(MONTH_RE);
    if (!m || r.length < 5) continue;
    const month = MON.indexOf(m[1].toLowerCase());
    const day = m[2] ? +m[2] : null;
    const limit = num(r[1]), purchases = num(r[2]), payments = num(r[3]), balance = num(r[4]);
    if (limit == null && balance == null) continue;
    const date = new Date(c.year, month, day || 28);
    // use the sheet's own Available and Utilization; work them out only when a cell is blank or impossible
    const calcAvail = limit != null && balance != null ? Math.max(0, r2(limit - balance)) : null;
    const sheetAvail = num(r[5]), sheetUtil = num(r[6]);
    const availOk = sheetAvail != null && (limit == null || sheetAvail <= limit + 0.005);
    c.statements.push({
      label: clean(r[0]), month, day, date, limit, purchases, payments, balance,
      available: availOk ? sheetAvail : calcAvail,
      availNote: sheetAvail != null && !availOk ? `Your sheet says ${sheetAvail} available, more than the ${limit} limit` : null,
      util: sheetUtil != null ? sheetUtil : limit > 0 && balance != null ? balance / limit : null,
      fico: parseFico(r[7]),
      projected: !day || date > today,
    });
  }
  return cards;
}
export function parseFico(s) {
  if (!s) return null;
  const t = String(s);
  let m = t.match(/^(\d{3})\s*[-–]\s*(\d{3})/);
  if (m) return { score: (+m[1] + +m[2]) / 2, low: +m[1], high: +m[2], range: true, delta: null };
  m = t.match(/^(\d{3})(?:\s*\((\d{1,2})\/(\d{1,2})\))?(?:\s*([+-]\d+))?/);
  if (!m) return null;
  return { score: +m[1], low: +m[1], high: +m[1], range: false, asOf: m[2] ? { m: +m[2] - 1, d: +m[3] } : null, delta: m[4] != null ? +m[4] : null };
}

/* ---------- Paystubs: one block per job, one row per paycheck ---------- */
export function parsePaystubs(rows, today = new Date()) {
  const jobs = [];
  let j = null;
  for (const r of rows) {
    const di = r.findIndex(x => DATE_RE.test(x));
    if (di < 0) {
      const head = r.map(x => x.match(/^(.+?)\s*\(([^)]+)\)\s*(?:[A-Za-z]{3,9}\s*[-–]\s*[A-Za-z]{3,9}\s*)?(\d{4})$/)).find(Boolean);
      if (head) {
        j = { name: clean(head[1]), role: clean(head[2]), year: +head[3], rate: null, otRate: null, stubs: [] };
        jobs.push(j);
        continue;
      }
      if (!j) continue;
      for (const x of r) {
        let mm = x.match(/^H\s*\(\$\s*([\d.]+)\s*\/\s*hr\)/i);
        if (mm) j.rate = +mm[1];
        mm = x.match(/^OT\s*\(\$\s*([\d.]+)\s*\/\s*hr\)/i);
        if (mm) j.otRate = +mm[1];
        mm = x.match(/^([A-Z]{2})\s+(?:State|SDI)$/);
        if (mm) j.state = mm[1];
      }
      continue;
    }
    if (!j) continue;
    const stub = readStub(r.slice(di + 1), j.year, r[di], today);
    if (stub) {
      const note = r.slice(di + 1).find(x => /^[A-Za-z][A-Za-z ]{2,}$/.test(x) && !MONTH_RE.test(x));
      if (note) stub.note = clean(note);
      j.stubs.push(stub);
    }
  }
  for (const job of jobs) job.stubs.sort((a, b) => a.date - b.date);
  return jobs.filter(x => x.stubs.length);
}

/* A paycheck row, after its date:
     hours, $pay, [OT hours, $OT pay], $GROSS, [$gross tips], $check, tips ($ or "3x $236.30"),
     [$cumulative gross, net, tax], $fed, $soc sec, $medicare, $state, $SDI, $total tax, [month label]
   The gross is the first dollar amount that follows another dollar amount; every $ cell before it
   that follows an hours count is pay. */
function readStub(cells, year, dateCell, today) {
  const [mm, dd] = dateCell.split('/').map(Number);
  const date = new Date(year, mm - 1, dd);
  let hours = null, otHours = null, gross = null, gi = -1, prev = '';
  const pays = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (isMoney(c)) {
      if (prev === 'n') pays.push(num(c));
      else if (prev === '$') { gross = num(c); gi = i; break; }
      prev = '$';
    } else if (num(c) != null && !c.includes('%')) {
      if (hours == null) hours = num(c); else otHours = num(c);
      prev = 'n';
    } else prev = 't';
  }
  if (gross == null) return null;

  const rest = cells.slice(gi + 1);
  while (rest.length && !isMoney(rest[rest.length - 1])) rest.pop();
  let end = rest.length, tax = 0, taxes = null;
  const last6 = rest.slice(-6);
  if (last6.length === 6 && last6.every(isMoney)) {
    const t = last6.map(num);
    tax = t[5]; end -= 6;
    if (Math.abs(t[0] + t[1] + t[2] + t[3] + t[4] - t[5]) < 0.06) taxes = { fed: t[0], ss: t[1], med: t[2], state: t[3], sdi: t[4] };
  } else if (rest.length) { tax = num(rest[rest.length - 1]); end -= 1; }

  let mid = rest.slice(0, end), cum = null;
  if (mid.length >= 3 && mid.slice(-3).every(isMoney)) {
    const [cg, cn, ct] = mid.slice(-3).map(num);
    if (cg >= gross - 0.005) { cum = { gross: cg, net: cn, tax: ct }; mid = mid.slice(0, -3); }
  }
  let grossTips = null, check = null, kept = null;
  if (mid.length >= 3) { grossTips = num(mid[0]); check = num(mid[1]); kept = tipValue(mid[2]); }
  else if (mid.length === 2) { check = num(mid[0]); kept = tipValue(mid[1]); }
  else if (mid.length === 1) check = num(mid[0]);
  // Tips are paid on top of the check. When the stub has its own gross-tips column, that is what
  // was paid out (taxes on them come out of the check), and the cell after the check is a
  // per-shift figure ("3x $236.30" = three shifts a week), not the period's tips.
  if (grossTips != null) kept = grossTips;

  const pay = r2(sum(pays));
  return {
    date, hours, otHours, pay, gross,
    tips: r2(Math.max(0, gross - pay)), grossTips,
    tax: r2(tax), taxes, afterTax: r2(gross - tax),
    check, kept,
    takeHome: check != null ? r2(check + (kept || 0)) : r2(gross - tax),
    cum,
    projected: !cum && date > today,
  };
}
/* tips kept: "$608.00", or "3x $236.30" (three of them) */
export function tipValue(s) {
  if (s == null) return null;
  if (isMoney(s)) return num(s);
  const m = String(s).match(/(\d+(?:\.\d+)?)\s*[x×]\s*\$?\s*([\d,]+(?:\.\d+)?)/i);
  return m ? r2(+m[1] * num(m[2])) : num(s);
}

/* ---------- Shift log (optional sheet): one row per shift for a tipped job ----------
   Title row: "Job (Role) Jan-Dec 2026", and "Leak 4% Hold" (the share of sales voided or removed
   you aim to stay under). Header row: Day, Date, a column per kind of item sold, then Net, Net Tax,
   Gross, Non-cash Tips, Total, Voids, Removals, Discounts, Employee. A cell left of Day names the
   month ("May 9.0%" plus any note on the next line); the cell before it is how busy that month runs
   ("SLOW", "VERY HEAVY"). Under the shifts, a summary block ends in a "Total" row. */
const LONG_MON = /^(january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
export function parseShifts(values) {
  const rows = (values || []).map(r => (r || []).map(c => String(c ?? '').trim()));
  const hi = rows.findIndex(r => r.some(c => /^date$/i.test(c)) && r.some(c => /tips/i.test(c)) && r.some(c => /^voids?$/i.test(c)));
  if (hi < 0) return null;
  const H = rows[hi].map(h => h.toLowerCase());
  const col = (...names) => { for (const x of names) { const i = H.indexOf(x); if (i >= 0) return i; } return -1; };
  const iDate = col('date'), iDay = col('day'), iNet = col('net'), iTax = col('net tax', 'tax'), iGross = col('gross');
  const iTips = H.findIndex(h => /tips/.test(h)), iVoid = col('voids', 'void'), iRem = col('removals'), iDisc = col('discounts'), iEmp = col('employee');
  if (iDate < 0 || iNet < 0 || iTips < 0) return null;
  const cats = [];
  for (let i = iDate + 1; i < iNet; i++) if (H[i]) cats.push({ i, name: rows[hi][i] });
  const top = rows.slice(0, hi + 1).flat().map(x => x.replace(/\s+/g, ' '));
  const head = top.map(x => x.match(/^(.+?)\s*\(([^)]+)\)\s*(?:[A-Za-z]{3,9}\s*[-–]\s*[A-Za-z]{3,9}\s*)?(\d{4})$/)).find(Boolean);
  const hold = top.map(x => x.match(/(\d+(?:\.\d+)?)\s*%\s*hold/i)).find(Boolean);
  const year = head ? +head[3] : new Date().getFullYear();
  const out = { job: head ? clean(head[1]) : '', role: head ? clean(head[2]) : '', year, hold: hold ? +hold[1] / 100 : null, cats: cats.map(c => c.name), months: [], shifts: [], sheetTotal: null };
  let end = rows.length;
  for (let k = hi + 1; k < rows.length; k++) {
    const r = rows[k];
    if (/^date$/i.test(r[iDate] || '')) { end = k; break; } // the header repeats under the last shift
    const lead = r.slice(0, Math.max(0, iDay >= 0 ? iDay : iDate));
    const mi = lead.findIndex(c => LONG_MON.test(c));
    if (mi >= 0) {
      const [first, ...rest] = lead[mi].split(/\n/), leak = first.match(/(\d+(?:\.\d+)?)\s*%/);
      const season = lead.slice(0, mi).reverse().find(c => c && /^[A-Z][A-Z ]+$/.test(c)) || '';
      out.months.push({ m: MON.indexOf(first.slice(0, 3).toLowerCase()), season, leak: leak ? +leak[1] / 100 : null, note: rest.join(' ').replace(/\s+/g, ' ').trim() });
    }
    const dm = (r[iDate] || '').match(/(\d{1,2})\/(\d{1,2})/);
    if (!dm) continue;
    const g = i => (i >= 0 ? num(r[i]) || 0 : 0);
    const net = g(iNet);
    out.shifts.push({
      date: new Date(year, +dm[1] - 1, +dm[2]), m: +dm[1] - 1, day: iDay >= 0 ? r[iDay] : '',
      worked: net > 0, missed: r.some(c => /^missed$/i.test(c)), cut: /cut/i.test(r[iDate]),
      net, tax: g(iTax), gross: g(iGross) || r2(net + g(iTax)), tips: g(iTips), voids: g(iVoid), removals: g(iRem), discounts: g(iDisc), employee: g(iEmp),
      cats: cats.map(c => num(r[c.i]) || 0),
    });
  }
  // the sheet's own grand total, to check Wallet's sums against
  for (const r of rows.slice(end)) {
    const c = compact(r);
    if (!/^total/i.test(c[0] || '')) continue;
    const v = c.slice(1).map(num);
    if (v.length >= 6) out.sheetTotal = { shifts: v[0], net: v[1], alcohol: v[2], tips: v[3], tipPct: v[4], leak: v[5], leakPct: v[6] ?? null, avgNet: v[7] ?? null, avgTips: v[8] ?? null };
  }
  return out.shifts.length ? out : null;
}

/* ---------- Goals (optional sheet): Goal | Target | Saved | Target date ---------- */
export function parseGoals(rows) {
  const out = [];
  for (const r of rows) {
    const t = r.findIndex(isMoney);
    if (t < 1) continue;
    const target = num(r[t]);
    const saved = isMoney(r[t + 1]) ? num(r[t + 1]) : 0;
    const dueCell = r.slice(t + 1).find(x => /^\d{1,2}\/\d{1,2}\/\d{2,4}$|^[A-Za-z]{3,9}\s+\d{4}$/.test(x));
    out.push({ name: clean(r[0]), target, saved, due: dueCell ? parseDue(dueCell) : null });
  }
  return out;
}
function parseDue(s) {
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
  m = s.match(/^([A-Za-z]{3})[a-z]*\s+(\d{4})$/);
  if (m && MON.includes(m[1].toLowerCase())) return new Date(+m[2], MON.indexOf(m[1].toLowerCase()), 1);
  return null;
}
