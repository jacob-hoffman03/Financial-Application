/* Wallet: boot, the five places (Home · wallet · Plan · Profile), settings. */
import { parsePlanner } from './parse.js?v=3.0.0';
import { buildAll } from './plan.js?v=3.0.0';
import { nextView, whatifView, yearView } from './views.js?v=3.0.0';
import { demoSheets } from './demo.js?v=3.0.0';
import { walletCards, moreCards, face } from './cards.js?v=3.0.0';
import { openPanel, isOpen, savePlan } from './panel.js?v=3.0.0';
import { monthRecords } from './months.js?v=3.0.0';
import { homeHTML, progressSheet, gainSheet, flowSheet, libraryHTML, profileHTML, monthsCsv, ACCENTS } from './screens.js?v=3.0.0';
import { esc, ago, longToday } from './format.js?v=3.0.0';
import { I } from './icons.js?v=3.0.0';
import * as sync from './sync.js?v=3.0.0';

const $ = s => document.querySelector(s);
const VERSION = '3.0.0';
const K_LOOK = 'stack.look';
const state = { M: null, R: null, cards: [], source: 'demo', syncedAt: null, title: '', busy: false, error: '', histError: '', tab: 'home', plan: 'save', scenario: null, sel: null, page: 0 };

/* ---------------- look: light / dark / auto, and an accent ---------------- */
function getLook() { try { return { mode: 'auto', accent: 'violet', ...JSON.parse(localStorage.getItem(K_LOOK) || '{}') }; } catch { return { mode: 'auto', accent: 'violet' }; } }
function applyLook() {
  const L = getLook(), root = document.documentElement;
  const dark = L.mode === 'dark' || (L.mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  const c = (ACCENTS.find(a => a[0] === L.accent) || ACCENTS[0])[1];
  root.style.setProperty('--acc', c);
  document.querySelector('meta[name="theme-color"]').content = c;
}
function setLook(patch) { localStorage.setItem(K_LOOK, JSON.stringify({ ...getLook(), ...patch })); applyLook(); if (state.tab === 'profile') paintProfile(); }
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyLook);
applyLook();

/* ---------------- data ---------------- */
function load(raw, source, syncedAt) {
  const today = new Date();
  let p;
  try { p = parsePlanner(raw, { today }); } catch (e) { console.error(e); toast('Couldn’t read that sheet’s layout.'); return false; }
  if (!p.jobs.length && !p.cards.length && !p.bills.groups.length) {
    toast('That sheet doesn’t look like the planner: no Bills, Statements or Paystubs tabs found.');
    return false;
  }
  if (isOpen()) { state.pending = { raw, source, syncedAt }; return true; }
  state.pending = null;
  state.M = buildAll(p, today);
  state.R = monthRecords(state.M, today);
  state.source = source;
  state.syncedAt = syncedAt;
  state.title = p.title;
  // start on the last finished month
  if (state.sel == null || !state.R.list[state.sel]) state.sel = state.R.last ? state.R.last.m : Math.min(11, today.getMonth());
  state.page = state.sel >= 6 ? 1 : 0;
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

/* ---------------- render ---------------- */
function render() {
  state.cards = walletCards(state.M);
  paintHome();
  if (!$('#libWrap').hidden) closeLibrary();
  paintBar();
  if (state.tab === 'plan') paintView();
  if (state.tab === 'profile') paintProfile();
  paintSync();
}
const displayName = () => (state.source === 'sheet' ? state.title : 'You');
function paintHome() {
  const banner = state.source === 'demo' ? `<button class="connect" type="button" data-settings>
      <span class="cn-ic">${I.sheet}</span><span class="cn-t">${bannerText()}</span><span class="cn-go">${I.chev}</span></button>` : '';
  const open = [...document.querySelectorAll('#tabHome details[open]')].map(d => d.dataset.db);
  $('#tabHome').innerHTML = homeHTML(state.M, state.R, { sel: state.sel, page: state.page, name: displayName(), banner }) + footHTML();
  open.forEach(id => { const d = $(`#tabHome details[data-db="${id}"]`); if (d) d.open = true; });
  mountLazy();
}
function mountLazy() {
  const d = $('#tabHome details[data-db="year"]');
  if (!d) return;
  const fill = () => { const box = d.querySelector('[data-lazy="year"]'); if (d.open && box && !box.dataset.done) { box.dataset.done = '1'; const el = yearView(state.M); el.querySelector('.vhead')?.remove(); box.replaceChildren(el); } };
  d.addEventListener('toggle', fill);
  fill();
}
function paintProfile() {
  const L = getLook();
  $('#tabProfile').innerHTML = profileHTML(state.M, state.R, { source: state.source, title: state.title, syncedAgo: ago(state.syncedAt), version: VERSION, mode: L.mode, accent: L.accent, hist: !!state.M?.history?.has, histError: state.histError, busy: state.busy });
}
const footHTML = () => `<p class="foot">${state.source === 'sheet' ? `${esc(state.title)} · synced ${ago(state.syncedAt)}` : 'Demo data · every name and number is made up'} · Wallet ${VERSION}</p>`;

/* ---------------- the bar: Home on the left, the wallet in the middle with Plan under it, Profile on the right ---------------- */
function paintBar() {
  const side = (id, label, icon) => `<button type="button" class="fb${state.tab === id ? ' on' : ''}" data-tab="${id}" aria-current="${state.tab === id ? 'page' : 'false'}">
    <span class="fb-b">${icon}</span><span class="fb-l">${esc(label)}</span></button>`;
  $('#tabbar').innerHTML = `<svg class="fwave" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40V22C60 22 110 22 140 14C165 7 180 2 200 2s35 5 60 12c30 8 80 8 140 8v18z"/></svg>`
    + side('home', 'Home', I.book)
    + `<div class="fmid"><button type="button" class="fm-w" data-wallet aria-label="Open your wallet">${I.wallet}</button>
       <button type="button" class="fm-p${state.tab === 'plan' ? ' on' : ''}" data-tab="plan" aria-current="${state.tab === 'plan' ? 'page' : 'false'}">${I.plan}<span>Plan</span></button></div>`
    + side('profile', 'Profile', I.user);
}

/* ---------------- Plan: what's ahead ---------------- */
function planTabs() {
  const M = state.M, n = M?.next ? M.next.year : new Date().getFullYear() + 1;
  return [['save', 'Save plan'], ['ahead', 'Ahead'], ['next', String(n)], ['whatif', 'What if']].filter(([id]) => (id !== 'save' || M.save) && (id !== 'next' || M.next));
}
function aheadHTML(M) {
  const O = M.outlook, spend = M.save?.spend || 0, rows = O.months.slice(1, 7);
  const hi = Math.max(1, ...rows.map(x => x.leftHi - spend));
  return `<div class="vhead"><h2>Next months</h2><span>Your pay rhythm, minus bills${spend ? ' and usual card spending' : ''}</span></div>
    <div class="rows">${rows.map(x => {
      const v = x.left - spend, lo = x.leftLo - spend, h = x.leftHi - spend;
      return `<div class="r"><span class="r-t"><b>${esc(x.label)} ${x.year}</b><span>${esc(`${Math.round(x.income).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })} in${x.extra?.some(Boolean) ? ' · extra payday' : ''}`)}</span>
        <i class="ahead-bar"><i style="left:${Math.max(0, lo / hi) * 100}%;width:${Math.max(2, ((h - Math.max(0, lo)) / hi) * 100)}%"></i><b style="left:${Math.max(0, Math.min(1, v / hi)) * 100}%"></b></i></span>
        <span class="r-v"><b>${v >= 0 ? '+' : '−'}$${Math.abs(Math.round(v)).toLocaleString('en-US')}</b><small>to save</small></span></div>`;
    }).join('')}</div><p class="p-note">The bar is the likely range; the dot is what's expected.</p>`;
}
function paintView() {
  const M = state.M, v = $('#view'), pt = planTabs();
  if (!pt.some(([id]) => id === state.plan)) state.plan = pt[0][0];
  const i = pt.findIndex(([id]) => id === state.plan);
  let el;
  if (state.plan === 'save' || state.plan === 'ahead') {
    el = document.createElement('div');
    el.className = 'view';
    el.innerHTML = state.plan === 'save' ? `<div class="vhead"><h2>Save plan</h2><span>How much you can save every month, and how</span></div>` + savePlan(M) : aheadHTML(M);
  } else el = state.plan === 'next' ? nextView(M) : whatifView(M, state.scenario);
  el.insertAdjacentHTML('afterbegin', `<div class="seg sc plan-seg" role="tablist" style="--n:${pt.length}">${pt.map(([id, l]) => `<button type="button" role="tab" data-plan="${id}" class="${id === state.plan ? 'on' : ''}" aria-selected="${id === state.plan}">${esc(l)}</button>`).join('')}<i class="seg-ind" style="transform:translateX(${i * 100}%)"></i></div>`);
  el.insertAdjacentHTML('beforeend', footHTML());
  v.replaceChildren(el);
}
function setTab(id) {
  if (!state.M) return;
  state.tab = id;
  $('#tabHome').hidden = id !== 'home';
  $('#view').hidden = id !== 'plan';
  $('#tabProfile').hidden = id !== 'profile';
  $('#top').hidden = id === 'home';
  $('#pageTitle').textContent = id === 'plan' ? 'Plan' : 'Profile';
  paintBar();
  if (id === 'plan') paintView(); else $('#view').replaceChildren();
  if (id === 'profile') paintProfile();
  window.scrollTo(0, 0);
}

/* ---------------- sheets: Progress, Gain or lose, Money flow ---------------- */
function openSheet(html) {
  const wrap = $('#sheetWrap');
  wrap.innerHTML = `<div class="sheet-scrim" data-dismiss></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  wrap.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  const close = () => { wrap.classList.remove('open'); setTimeout(() => { wrap.hidden = true; wrap.innerHTML = ''; }, 380); };
  wrap.querySelectorAll('[data-dismiss]').forEach(b => (b.onclick = close));
  return close;
}

/* ---------------- the wallet library ---------------- */
const LIB_W = 340;
function openLibrary() {
  const wrap = $('#libWrap'), M = state.M;
  if (!M) return;
  wrap.innerHTML = libraryHTML(state.cards, c => face(c, M), M);
  wrap.hidden = false;
  document.documentElement.classList.add('lock');
  const fit = () => wrap.querySelectorAll('.lib-item').forEach(it => it.style.setProperty('--k', (it.clientWidth / LIB_W).toFixed(4)));
  fit();
  state.libFit = fit;
  window.addEventListener('resize', fit);
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  wrap.onclick = e => {
    if (e.target.closest('[data-lib-close]')) return closeLibrary();
    const it = e.target.closest('[data-ci]');
    if (it) { const c = state.cards[+it.dataset.ci]; openPanel(c, it.querySelector('.card'), M, { onClose: () => { document.documentElement.classList.add('lock'); applyPending(); } }); }
  };
  state.libKey = e => { if (e.key === 'Escape' && !isOpen()) closeLibrary(); };
  document.addEventListener('keydown', state.libKey);
}
function closeLibrary() {
  const wrap = $('#libWrap');
  if (wrap.hidden) return;
  wrap.classList.remove('open');
  window.removeEventListener('resize', state.libFit);
  document.removeEventListener('keydown', state.libKey);
  setTimeout(() => { wrap.hidden = true; wrap.innerHTML = ''; if (!isOpen()) document.documentElement.classList.remove('lock'); }, 260);
}
/* a dashboard's "Open …" link: the planner opens out of the link itself */
function openMore(id, el) {
  const c = moreCards(state.M).find(x => x.id === id);
  if (c) openPanel(c, el, state.M, { onClose: applyPending });
}

function paintSync() {
  const cn = document.querySelector('.connect .cn-t');
  if (cn) cn.innerHTML = bannerText();
  const dot = $('#syncDot'), btn = $('#syncBtn');
  if (!dot) return;
  dot.className = 'dot ' + (state.busy ? 'busy' : state.error && state.source !== 'sheet' ? 'err' : state.source === 'sheet' ? (state.error ? 'warn' : 'ok') : 'demo');
  btn.classList.toggle('spin', state.busy);
  btn.setAttribute('aria-label', state.source === 'sheet' ? `Sync now. Last synced ${ago(state.syncedAt)}` : 'Connect your Google Sheet');
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* the demo banner says what's going on: not connected, loading for the first time, or failed */
function bannerText() {
  const conf = sync.getConf();
  if (conf && state.busy) return '<b>Loading your sheet…</b><span>Google can take a few seconds. Demo numbers show until then.</span>';
  if (conf && state.error) return `<b>Couldn’t load your sheet</b><span>${esc(state.error)}</span>`;
  return '<b>You’re looking at demo data</b><span>Connect your Google Sheet planner to see your own numbers.</span>';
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
      <p class="st-fine">Past statements and paystubs (a second sheet with “History” tabs and its own bridge script). Wallet uses them for longer trends, what you really saved each month, your accounts and the car loan. Use the same bridge script, with <code>SHEET_ID</code> set to that sheet’s ID.</p>
      ${state.histError ? `<p class="st-err">${I.bad}<span>${esc(state.histError)}</span></p>` : state.M?.history?.has ? `<p class="st-status">${I.good}<span>History: ${esc(state.M.history.summaryText)}</span></p>` : ''}
      <label class="field"><span>History web app URL</span><input id="fUrl2" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(conf?.url2 || '')}"></label>
      <label class="field"><span>History key</span><input id="fKey2" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="The KEY in the history sheet’s script" value="${esc(conf?.key2 || '')}"></label>
      <button class="btn" id="fGo" type="button">${conf ? 'Save & sync' : 'Connect'}</button>
      ${conf ? `<button class="btn ghost" id="fOff" type="button">Disconnect & show demo</button>` : ''}
      <div class="st-sec">How to connect</div>
      <ol class="steps">
        <li>On a computer, open your planner in Google Sheets → <b>Extensions → Apps Script</b>.</li>
        <li>Replace the code with Wallet’s bridge script <button class="link" id="fCopy" type="button">${I.copy}Copy script</button> and change <code>KEY</code> to a passphrase only you know.</li>
        <li><b>Deploy → New deployment → Web app</b>. Execute as <b>Me</b>, who has access <b>Anyone</b>. Deploy and allow access.</li>
        <li>Copy the <b>Web app URL</b> (ends in <code>/exec</code>) and paste it here with your key.</li>
      </ol>
      <p class="st-fine">The script only reads your sheet. Your link, key and numbers stay on this phone. They’re never part of the app’s code or its GitHub repository. Edit the sheet any time; Wallet picks up changes when you open it or tap sync.</p>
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
$('#syncBtn').onclick = () => (sync.getConf() ? refresh({ manual: true }) : openSettings());
$('#tabbar').onclick = e => {
  if (e.target.closest('[data-wallet]')) return openLibrary();
  const b = e.target.closest('[data-tab]');
  if (b) setTab(b.dataset.tab);
};
$('#view').addEventListener('click', e => {
  const pb = e.target.closest('[data-plan]');
  if (pb) { state.plan = pb.dataset.plan; paintView(); window.scrollTo(0, 0); return; }
  const sc = e.target.closest('[data-sc]');
  if (sc) { state.scenario = sc.dataset.sc; const y = window.scrollY; paintView(); window.scrollTo(0, y); }
});
$('#tabHome').addEventListener('click', e => {
  if (e.target.closest('[data-settings]')) return openSettings();
  const m = e.target.closest('[data-month]');
  if (m) { state.sel = +m.dataset.month; return paintHome(); }
  const pg = e.target.closest('[data-page]');
  if (pg && !pg.disabled) { state.page = +pg.dataset.page; return paintHome(); }
  const sh = e.target.closest('[data-sheet]');
  if (sh) return openSheet(sh.dataset.sheet === 'progress' ? progressSheet(state.M, state.R) : sh.dataset.sheet === 'gain' ? gainSheet(state.R, state.sel) : flowSheet(state.R, state.sel));
  const o = e.target.closest('[data-open]');
  if (o) openMore(o.dataset.open, o);
});
$('#tabProfile').addEventListener('click', e => {
  if (e.target.closest('[data-settings]')) return openSettings();
  if (e.target.closest('[data-sync]')) return refresh({ manual: true }).then(() => state.tab === 'profile' && paintProfile());
  const md = e.target.closest('[data-mode]');
  if (md) return setLook({ mode: md.dataset.mode });
  const ac = e.target.closest('[data-accent]');
  if (ac) return setLook({ accent: ac.dataset.accent });
  const ex = e.target.closest('[data-export]');
  if (ex) {
    if (ex.dataset.export === 'months') return download(`wallet-months-${state.M.year}.csv`, monthsCsv(state.R), 'text/csv');
    const cache = sync.getCache();
    return download('wallet-sheet.json', JSON.stringify(cache ? cache.raw : demoSheets(new Date()), null, 1), 'application/json');
  }
});

const conf = sync.getConf(), cache = sync.getCache();
if (cache) state.histError = cache.raw.historyError || '';
if (conf && cache && load(cache.raw, 'sheet', cache.at)) refresh();
else { load(demoSheets(new Date()), 'demo', null); if (conf) refresh(); }

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sync.getConf() && Date.now() - (state.syncedAt || 0) > 5 * 60e3) refresh();
});
