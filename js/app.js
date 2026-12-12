/* Stack: boot, the home screen, settings. */
import { parsePlanner } from './parse.js?v=2.0.0';
import { CAT, scoreBand } from './model.js?v=2.0.0';
import { buildAll } from './plan.js?v=2.0.0';
import { yearView, nextView, whatifView } from './views.js?v=2.0.0';
import { demoSheets } from './demo.js?v=2.0.0';
import { Deck } from './deck.js?v=2.0.0';
import { walletCards, face } from './cards.js?v=2.0.0';
import { openPanel, isOpen, savePlan } from './panel.js?v=2.0.0';
import { spark } from './charts.js?v=2.0.0';
import { money, signed, esc, ago, longToday, signedInt, monthYear } from './format.js?v=2.0.0';
import { I } from './icons.js?v=2.0.0';
import * as sync from './sync.js?v=2.0.0';

const $ = s => document.querySelector(s);
const VERSION = '2.0.0';
const state = { M: null, cards: [], source: 'demo', syncedAt: null, title: '', busy: false, error: '', histError: '', tab: 'now', scenario: null };

const deck = new Deck($('#deck'), {
  onOpen: (card, el) => openPanel(card, el, state.M, { onClose: applyPending }),
  onChange: (frontIdx, order) => paintDots(frontIdx),
});

/* ---------------- data ---------------- */
function load(raw, source, syncedAt) {
  const today = new Date();
  let p;
  try { p = parsePlanner(raw, { today }); } catch (e) { console.error(e); toast('Couldn’t read that sheet’s layout.'); return false; }
  if (!p.jobs.length && !p.cards.length && !p.bills.groups.length) {
    toast('That sheet doesn’t look like the planner: no Bills, Statements or Paystubs tabs found.');
    return false;
  }
  // a sync that lands while a card is open waits until it closes, instead of yanking it shut
  if (isOpen()) { state.pending = { raw, source, syncedAt }; return true; }
  state.pending = null;
  state.M = buildAll(p, today);
  state.source = source;
  state.syncedAt = syncedAt;
  state.title = p.title;
  render();
  return true;
}

function applyPending() {
  const q = state.pending;
  if (q) { state.pending = null; setTimeout(() => load(q.raw, q.source, q.syncedAt), 60); }
}

async function refresh({ manual = false } = {}) {
  const conf = sync.getConf();
  if (!conf) { if (manual) openSettings(); return; }
  if (state.busy) return;
  state.busy = true;
  paintSync();
  try {
    const raw = await sync.pullAll(conf);
    const at = sync.setCache(raw);
    state.error = '';
    state.histError = raw.historyError || '';
    if (load(raw, 'sheet', at) && manual) toast(raw.historyError ? `Synced the planner. History: ${raw.historyError}` : `Synced with ${state.title}${raw.historyTitle ? ' and your history' : ''}`);
  } catch (e) {
    state.error = e.message;
    if (manual || state.source !== 'sheet') toast(e.message);
  } finally {
    state.busy = false;
    paintSync();
  }
}

/* ---------------- home ---------------- */
function render() {
  const M = state.M;
  state.cards = walletCards(M);
  deck.set(state.cards, c => face(c, M));
  paintDots(deck.order[0]);
  $('#home').innerHTML = homeHTML(M);
  if (!$('#libWrap').hidden) { closeLibrary(); }
  paintTabs();
  if (state.tab !== 'now') paintView();
  paintSync();
}

/* ---------------- sections: the wallet, this year, next year, what if ---------------- */
function tabs() {
  const M = state.M, y = M ? M.year : new Date().getFullYear(), n = M?.next ? M.next.year : y + 1;
  return [['now', 'Now', I.home], ['year', String(y), I.sheet], ['next', String(n), I.trend], ['whatif', 'What if', I.shield]];
}
function paintTabs() {
  $('#tabbar').innerHTML = tabs().map(([id, label, icon]) => `<button type="button" data-tab="${id}" class="${state.tab === id ? 'on' : ''}" aria-current="${state.tab === id ? 'page' : 'false'}">${icon}<span>${esc(label)}</span></button>`).join('');
}
function paintView() {
  const M = state.M, v = $('#view');
  const el = state.tab === 'year' ? yearView(M) : state.tab === 'next' ? nextView(M) : whatifView(M, state.scenario);
  el.insertAdjacentHTML('beforeend', footHTML());
  v.replaceChildren(el);
}
function setTab(id) {
  if (!state.M) return;
  state.tab = id;
  $('#tabNow').hidden = id !== 'now';
  $('#view').hidden = id === 'now';
  paintTabs();
  if (id !== 'now') paintView(); else $('#view').replaceChildren();
  window.scrollTo(0, 0);
}
const footHTML = () => `<p class="foot">${state.source === 'sheet' ? `${esc(state.title)} · synced ${ago(state.syncedAt)}` : 'Demo data · every name and number is made up'} · Stack ${VERSION}</p>`;

function paintDots(front) {
  const box = $('#dots');
  if (!state.cards.length) return;
  const sig = state.cards.map(c => c.title).join('\n');
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = state.cards.map((c, i) => `<button type="button" role="tab" data-ci="${i}" aria-label="${esc(c.title)}"></button>`).join('');
  }
  [...box.children].forEach((b, i) => { b.classList.toggle('on', i === front); b.setAttribute('aria-selected', i === front); });
}

function tile({ cat, name, val, unit, line, tone = 'flat', sp, open }) {
  return `<button class="tile" style="--hc:${CAT[cat]}" data-open="${open}" type="button">
    <span class="tl-name">${esc(name)}<i>›</i></span>
    <span class="tl-val"><b>${val}</b><span>${esc(unit)}</span></span>
    <span class="tl-line t-${tone}">${esc(line)}</span>${sp}</button>`;
}

function homeHTML(M) {
  const shown = M.months.filter(m => !m.future);
  const lefts = shown.map(m => (m.total > 0 ? m.total - M.billsMonthly : null));
  let h = '';
  if (state.source === 'demo') {
    h += `<button class="connect" type="button" data-settings>
      <span class="cn-ic">${I.sheet}</span>
      <span class="cn-t">${bannerText()}</span>
      <span class="cn-go">${I.chev}</span></button>`;
  }
  h += `<div class="tiles">`
    + tile({ cat: 'income', name: 'Take-home', val: money(M.avgMonth), unit: '/mo', line: M.trend != null ? `${M.trend >= 0 ? '▲' : '▼'} ${money(Math.abs(M.trend))} vs before` : 'last 6 months', tone: M.trend >= 0 ? 'up' : 'down', sp: spark(shown.map(m => m.total || null), { bars: true }), open: 'income' })
    + tile({ cat: 'bills', name: 'Bills', val: money(M.billsMonthly), unit: '/mo', line: M.save ? `${Math.round((M.billsMonthly / M.save.typical) * 100)}% of a typical month` : M.sc.mid ? `${Math.round((M.billsMonthly / M.sc.mid) * 100)}% of a Mid month` : '', sp: spark(M.bills.groups.filter(g => !g.future).flatMap(g => g.items.map(i => i.amount)).sort((a, b) => b - a), { bars: true }), open: 'bills' })
    + (M.accounts
      ? tile({ cat: 'cash', name: 'Cash', val: money(M.accounts.cash), unit: '', line: M.accounts.months != null ? `${M.accounts.months.toFixed(1)} months of bills` : monthYear(M.accounts.asOf), tone: M.accounts.months >= 6 ? 'up' : 'down', sp: spark(M.accounts.series.slice(-12).map(m => m.total)), open: 'accounts' })
      : M.save ? tile({ cat: 'bills', name: 'Spending', val: money(M.save.spend), unit: '/mo', line: 'on cards, beyond bills', sp: spark((M.spend?.list || []).slice(-12).map(x => x.total), { bars: true }), open: 'bills' })
      : tile({ cat: 'flow', name: 'Left over', val: signed(M.left.mid), unit: '/mo', line: `${signed(M.left.mid * 12)} a year`, tone: M.left.mid >= 0 ? 'up' : 'down', sp: spark(lefts, { bars: true }), open: 'flow' }))
    + (M.fico.last ? tile({ cat: 'score', name: 'Credit score', val: String(M.fico.last.score), unit: scoreBand(M.fico.last.score), line: `${signedInt(M.fico.delta)} last month`, tone: M.fico.delta >= 0 ? 'up' : 'down', sp: spark(M.fico.actual.map(x => x.score)), open: 'score' }) : '')
    + `</div>`;

  // the save plan: one number, the rule that gets there, where the money goes
  h += savePlan(M, { home: true });
  // where the rest lives
  const N = M.next, W = M.whatif, C = M.checks, worst = W ? [...W.list].filter(x => x.lost.length === 1).sort((a, z) => z.gap - a.gap)[0] : null;
  const go = (tab, icon, color, t, s, v) => `<button class="r r-btn" type="button" data-tab="${tab}"><span class="r-ic" style="--hc:${color}">${icon}</span>
    <span class="r-t"><b>${esc(t)}</b><span>${esc(s)}</span></span><span class="r-v"><b>${esc(v)}</b></span></button>`;
  h += `<div class="block"><h2>The bigger picture</h2><div class="rows">`
    + go('year', I.sheet, CAT.cash, `${M.year}, added up`, M.ledger ? `Kept ${money(M.ledger.change)} · ${C.ok} of ${C.total} sheet totals match` : `${money(M.ytd.takeHome)} take-home so far`, M.worth ? signed(M.worth.net) : money(M.ytd.takeHome))
    + (N ? go('next', I.trend, CAT.flow, `Plan for ${N.year}`, `${money(N.income)} in · save about ${money(N.save / 12)} a month`, money(N.save)) : '')
    + (worst ? go('whatif', I.shield, worst.gap > 0 ? CAT.score : CAT.flow, `If you lose ${worst.lost[0]}`, worst.gap > 0 ? (worst.runway != null ? `Cash lasts about ${worst.runway.toFixed(1)} months` : 'Bills and spending aren’t covered') : 'Bills and spending stay covered', worst.gap > 0 ? `−${money(worst.gap)}/mo` : `+${money(-worst.gap)}/mo`) : '')
    + `</div></div>`;
  h += footHTML();
  return h;
}

function openById(id) { openIndex(state.cards.findIndex(c => c.id === id)); }
function openIndex(ci) {
  if (ci < 0 || !state.cards[ci]) return;
  const p = deck.order.indexOf(ci);
  const go = () => openPanel(state.cards[ci], deck.els[ci], state.M, { onClose: applyPending });
  if (p === 0) return go();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  deck.bringToFront(p).then(go);
}

/* ---------------- library: every card in the wallet, two to a row; tap one to open it ---------------- */
const LIB_W = 340; // cards are drawn at this width, then scaled to fit a grid cell
function openLibrary() {
  const wrap = $('#libWrap'), M = state.M;
  if (!M) return;
  wrap.innerHTML = `<div class="lib-bg" data-lib-close></div>
    <div class="lib" role="dialog" aria-modal="true" aria-label="Library">
      <div class="lib-head"><div><h2>Library</h2><span>${state.cards.length} cards · tap one to open it</span></div>
        <button class="p-btn" data-lib-close type="button" aria-label="Close">${I.close}</button></div>
      <div class="lib-grid">${state.cards.map((c, i) => `
        <button class="lib-item" type="button" data-ci="${i}" style="--i:${i}" aria-label="Open ${esc(c.title)}">
          <div class="card lib-card t-${c.theme}" aria-hidden="true">${face(c, M)}<i class="sheen"></i></div>
        </button>`).join('')}</div>
    </div>`;
  wrap.hidden = false;
  document.documentElement.classList.add('lock');
  const fit = () => { const it = wrap.querySelector('.lib-item'); if (it) wrap.style.setProperty('--k', (it.clientWidth / LIB_W).toFixed(4)); };
  fit();
  state.libFit = fit;
  window.addEventListener('resize', fit);
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  wrap.onclick = e => {
    if (e.target.closest('[data-lib-close]')) return closeLibrary();
    const it = e.target.closest('[data-ci]');
    if (it) { const ci = +it.dataset.ci; closeLibrary(); setTimeout(() => openIndex(ci), 160); }
  };
  state.libKey = e => { if (e.key === 'Escape') closeLibrary(); };
  document.addEventListener('keydown', state.libKey);
  wrap.querySelector('.lib-item')?.focus({ preventScroll: true });
}
function closeLibrary() {
  const wrap = $('#libWrap');
  if (wrap.hidden) return;
  wrap.classList.remove('open');
  window.removeEventListener('resize', state.libFit);
  document.removeEventListener('keydown', state.libKey);
  setTimeout(() => { wrap.hidden = true; wrap.innerHTML = ''; if (!isOpen()) document.documentElement.classList.remove('lock'); }, 260);
}

/* the demo banner says what's going on: not connected, loading for the first time, or failed */
function bannerText() {
  const conf = sync.getConf();
  if (conf && state.busy) return '<b>Loading your sheet…</b><span>Google can take a few seconds. Demo numbers show until then.</span>';
  if (conf && state.error) return `<b>Couldn’t load your sheet</b><span>${esc(state.error)}</span>`;
  return '<b>You’re looking at demo data</b><span>Connect your Google Sheet planner to see your own numbers.</span>';
}

function paintSync() {
  const cn = document.querySelector('.connect .cn-t');
  if (cn) cn.innerHTML = bannerText();
  const dot = $('#syncDot'), btn = $('#syncBtn');
  dot.className = 'dot ' + (state.busy ? 'busy' : state.error && state.source !== 'sheet' ? 'err' : state.source === 'sheet' ? (state.error ? 'warn' : 'ok') : 'demo');
  btn.classList.toggle('spin', state.busy);
  btn.setAttribute('aria-label', state.source === 'sheet' ? `Sync now. Last synced ${ago(state.syncedAt)}` : 'Connect your Google Sheet');
}

/* ---------------- settings ---------------- */
function openSettings() {
  const wrap = $('#sheetWrap');
  const conf = sync.getConf();
  wrap.innerHTML = `<div class="sheet-scrim" data-dismiss></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Google Sheet">
      <div class="grab"></div>
      <div class="st-head"><h3>Google Sheet</h3><button class="p-btn" data-dismiss type="button" aria-label="Close">${I.close}</button></div>
      <p class="st-status">${state.source === 'sheet'
        ? `${I.good}<span>Connected to <b>${esc(state.title)}</b> · synced ${ago(state.syncedAt)}</span>`
        : `${I.info}<span>Showing demo data. Connect your planner to see your own.</span>`}</p>
      ${state.error ? `<p class="st-err">${I.bad}<span>${esc(state.error)}</span></p>` : ''}
      <label class="field"><span>Web app URL</span><input id="fUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(conf?.url || '')}"></label>
      <label class="field"><span>Key</span><input id="fKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="The KEY you set in the script" value="${esc(conf?.key || '')}"></label>
      <div class="st-sec">History sheet <em>optional</em></div>
      <p class="st-fine">Past statements and paystubs (a second sheet with “History” tabs and its own bridge script). Stack uses them for longer trends, your accounts and the car loan. Use the same bridge script, with <code>SHEET_ID</code> set to that sheet’s ID.</p>
      ${state.histError ? `<p class="st-err">${I.bad}<span>${esc(state.histError)}</span></p>` : state.M?.history?.has ? `<p class="st-status">${I.good}<span>History: ${esc(state.M.history.summaryText)}</span></p>` : ''}
      <label class="field"><span>History web app URL</span><input id="fUrl2" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(conf?.url2 || '')}"></label>
      <label class="field"><span>History key</span><input id="fKey2" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="The KEY in the history sheet’s script" value="${esc(conf?.key2 || '')}"></label>
      <button class="btn" id="fGo" type="button">${conf ? 'Save & sync' : 'Connect'}</button>
      ${conf ? `<button class="btn ghost" id="fOff" type="button">Disconnect & show demo</button>` : ''}
      <div class="st-sec">How to connect</div>
      <ol class="steps">
        <li>On a computer, open your planner in Google Sheets → <b>Extensions → Apps Script</b>.</li>
        <li>Replace the code with Stack’s bridge script <button class="link" id="fCopy" type="button">${I.copy}Copy script</button> and change <code>KEY</code> to a passphrase only you know.</li>
        <li><b>Deploy → New deployment → Web app</b>. Execute as <b>Me</b>, who has access <b>Anyone</b>. Deploy and allow access.</li>
        <li>Copy the <b>Web app URL</b> (ends in <code>/exec</code>) and paste it here with your key.</li>
      </ol>
      <p class="st-fine">The script only reads your sheet. Your link, key and numbers stay on this phone. They’re never part of the app’s code or its GitHub repository. Edit the sheet any time; Stack picks up changes when you open it or tap sync.</p>
    </div>`;
  wrap.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  const close = () => { wrap.classList.remove('open'); setTimeout(() => { wrap.hidden = true; wrap.innerHTML = ''; }, 380); };
  wrap.querySelectorAll('[data-dismiss]').forEach(b => (b.onclick = close));
  $('#fGo').onclick = async () => {
    const url = $('#fUrl').value.trim(), key = $('#fKey').value;
    const url2 = $('#fUrl2').value.trim(), key2 = $('#fKey2').value;
    const bad = sync.checkUrl(url);
    if (bad) return toast(bad);
    if (!key) return toast('Enter the KEY you set in the Apps Script.');
    if (url2 && sync.checkUrl(url2)) return toast('History: ' + sync.checkUrl(url2));
    if (url2 && !key2) return toast('Enter the key for the history sheet too.');
    const btn = $('#fGo');
    btn.disabled = true; btn.textContent = 'Connecting…';
    try {
      const raw = await sync.pullAll({ url, key, url2, key2 });
      sync.setConf({ url, key, url2, key2 });
      const at = sync.setCache(raw);
      state.error = '';
      state.histError = raw.historyError || '';
      if (load(raw, 'sheet', at)) { close(); toast(raw.historyError ? `Connected to the planner. History: ${raw.historyError}` : `Connected to ${state.title}${raw.historyTitle ? ' and your history' : ''}`); }
    } catch (e) {
      toast(e.message);
    } finally { btn.disabled = false; btn.textContent = sync.getConf() ? 'Save & sync' : 'Connect'; }
  };
  const off = $('#fOff');
  if (off) off.onclick = () => { sync.clearConf(); state.error = ''; load(demoSheets(new Date()), 'demo', null); close(); toast('Disconnected. Your sheet wasn’t changed.'); };
  // fetch first, so the copy happens right on the tap (iOS only allows clipboard writes then)
  let script = '';
  fetch('apps-script/Code.gs', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(t => (script = t)).catch(() => {});
  $('#fCopy').onclick = () => {
    if (!script) return toast('Couldn’t load the script. Open apps-script/Code.gs in the GitHub repo instead.');
    navigator.clipboard.writeText(script).then(() => toast('Bridge script copied'), () => toast('Couldn’t copy. Open apps-script/Code.gs in the GitHub repo instead.'));
  };
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------------- wiring ---------------- */
$('#today').textContent = longToday();
$('#syncBtn').innerHTML = I.sync + '<i class="dot" id="syncDot"></i>';
$('#setBtn').innerHTML = I.gear;
$('#libBtn').insertAdjacentHTML('afterbegin', I.library);
$('#syncBtn').onclick = () => (sync.getConf() ? refresh({ manual: true }) : openSettings());
$('#setBtn').onclick = openSettings;
$('#libBtn').onclick = () => openLibrary();
$('#dots').onclick = e => { const b = e.target.closest('[data-ci]'); if (b) deck.goTo(+b.dataset.ci); };
$('#tabbar').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); };
$('#view').addEventListener('click', e => {
  const sc = e.target.closest('[data-sc]');
  if (sc) { state.scenario = sc.dataset.sc; const y = window.scrollY; paintView(); window.scrollTo(0, y); }
});
$('#home').addEventListener('click', e => {
  if (e.target.closest('[data-settings]')) return openSettings();
  const tb = e.target.closest('[data-tab]');
  if (tb) return setTab(tb.dataset.tab);
  const more = e.target.closest('[data-more]');
  if (more) {
    const box = more.previousElementSibling, open = box.hidden;
    box.hidden = !open;
    more.textContent = open ? 'Show less' : `Show ${box.children.length} more`;
    return;
  }
  const o = e.target.closest('[data-open]');
  if (o) openById(o.dataset.open);
});
const hint = $('#hint');
if (localStorage.getItem('stack.hinted')) hint.remove();
else $('#deck').addEventListener('pointerdown', () => { localStorage.setItem('stack.hinted', '1'); hint.classList.add('gone'); }, { once: true });

const conf = sync.getConf(), cache = sync.getCache();
if (cache) state.histError = cache.raw.historyError || '';
if (conf && cache && load(cache.raw, 'sheet', cache.at)) refresh();
else { load(demoSheets(new Date()), 'demo', null); if (conf) refresh(); }

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sync.getConf() && Date.now() - (state.syncedAt || 0) > 5 * 60e3) refresh();
});
