/* Wallet: the Fuel app's shell around your money. Boot, sync, the four places (Home · the wallet ·
   Plan · Profile), and the bar. Pages scroll inside #app like Fuel's, so the bar never detaches. */
import { parsePlanner } from './parse.js?v=4.0.0';
import { buildAll } from './plan.js?v=4.0.0';
import { yearView } from './views.js?v=4.0.0';
import { demoSheets } from './demo.js?v=4.0.0';
import { walletCards, moreCards, face } from './cards.js?v=4.0.0';
import { openPanel, isOpen } from './panel.js?v=4.0.0';
import { monthRecords } from './months.js?v=4.0.0';
import { scoreBand } from './model.js?v=4.0.0';
import { homeHTML, medalSheet, scoresSheet, dialSheet } from './home.js?v=4.0.0';
import { progressHTML, scoreInfo } from './progress.js?v=4.0.0';
import { planEl } from './planview.js?v=4.0.0';
import { profileHTML, settingsHTML, connectHTML, goalInfo, checkInfo } from './profile.js?v=4.0.0';
import { $, openSheet, closeSheet, openInfo, toast, applyTheme, themeColor, setThemeColor, verdict } from './ui.js?v=4.0.0';
import { esc, ago, money } from './format.js?v=4.0.0';
import * as sync from './sync.js?v=4.0.0';

const VERSION = '4.0.0';
const K_NAME = 'wallet.name', K_FOLD = 'wallet.fold', K_PANELS = 'wallet.panels';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const state = {
  M: null, R: null, cards: [], source: 'demo', syncedAt: null, title: '', busy: false, error: '', histError: '',
  view: 'diary', back: 'diary', sel: null, page: 0, plan: 'save', scenario: null,
  folds: store.get(K_FOLD, {}), panels: store.get(K_PANELS, {}),
};
const name = () => store.get(K_NAME, '') || 'You';

/* ---------------- look: your theme colour, and Light / Dark / Auto (js/theme.js) ---------------- */
applyTheme();
window.walletLook?.onChange(() => { applyTheme(); render(); });

/* ---------------- data ---------------- */
function load(raw, source, syncedAt) {
  const today = new Date();
  let p;
  try { p = parsePlanner(raw, { today }); } catch (e) { console.error(e); toast('Couldn’t read that sheet’s layout.'); return false; }
  if (!p.jobs.length && !p.cards.length && !p.bills.groups.length) {
    toast('That sheet doesn’t look like the planner: no Bills, Statements or Paystubs tabs.');
    return false;
  }
  if (isOpen()) { state.pending = { raw, source, syncedAt }; return true; }
  state.pending = null;
  state.M = buildAll(p, today);
  state.R = monthRecords(state.M, today);
  state.source = source;
  state.syncedAt = syncedAt;
  state.title = p.title;
  /* Home opens on the last finished month */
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
  if (!conf) { if (manual) openConnect(); return; }
  if (state.busy) return;
  state.busy = true;
  paintBusy();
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
    paintBusy();
  }
}

/* ---------------- painting ---------------- */
function render() {
  if (!state.M) return;
  state.cards = walletCards(state.M);
  paintHome();
  if (state.view === 'progress') paintProgress();
  if (state.view === 'foods') paintPlan();
  if (state.view === 'profile') paintProfile();
  if (state.view === 'settings') paintSettings();
  paintDock();
  if ($('libSheet').classList.contains('open')) paintLibrary();
  paintStatusBand();
}
const footText = () => (state.source === 'sheet' ? `${esc(state.title)} · synced ${ago(state.syncedAt)}` : 'Demo data · every name and number is made up') + ` · Wallet ${VERSION}`;
function bannerHTML() {
  if (state.source === 'sheet' && !state.error) return '';
  const conf = sync.getConf();
  const [t, s] = conf && state.busy ? ['Loading your sheet…', 'Google can take a few seconds. Demo numbers show until then.']
    : conf && state.error ? ['Couldn’t load your sheet', state.error]
    : ['You’re looking at demo data', 'Connect your Google Sheet planner to see your own numbers.'];
  return `<div class="nudge show wl-nudge" role="button" tabindex="0" data-connect><span class="nico">${'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M4 9h16M4 14.5h16M10 3.5v17"/></svg>'}</span><span class="ntxt">${esc(t)}<small>${esc(s)}</small></span><span class="chev2">›</span></div>`;
}
function paintHome() {
  const v = $('view-diary'), y = v.scrollTop;
  v.innerHTML = homeHTML(state.M, state.R, { sel: state.sel, page: state.page, name: name(), banner: bannerHTML(), folds: state.folds, panels: state.panels, foot: footText() });
  v.scrollTop = y;
  mountYear();
  watchDial();
}
/* the year in review is the heaviest dashboard: built the first time it opens */
function mountYear() {
  const sec = $('view-diary').querySelector('.msec[data-sec="year"]');
  if (!sec || sec.classList.contains('folded')) return;
  const box = sec.querySelector('[data-lazy="year"]');
  if (!box || box.dataset.done) return;
  box.dataset.done = '1';
  const el = yearView(state.M);
  el.querySelector('.vhead')?.remove();
  box.replaceChildren(el);
}
/* once the dial scrolls away, the slim bar slides in at the top (the Fuel app's Diary summary) */
let dialObs = null;
function watchDial() {
  const view = $('view-diary'), dial = $('dial'), bar = $('dSum');
  dialObs?.disconnect();
  if (!dial || !bar || typeof IntersectionObserver !== 'function') return;
  dialObs = new IntersectionObserver(es => {
    const show = !es[es.length - 1].isIntersecting && view.classList.contains('active') && view.scrollTop > 40;
    bar.classList.toggle('show', show);
    bar.setAttribute('aria-hidden', show ? 'false' : 'true');
    bar.tabIndex = show ? 0 : -1;
    paintStatusBand();
  }, { root: view, threshold: 0, rootMargin: '-56px 0px 0px 0px' });
  dialObs.observe(dial);
}
function paintProgress() {
  const v = $('view-progress');
  v.querySelector('#progOverview')?.remove();
  v.insertAdjacentHTML('beforeend', progressHTML(state.M, state.R, state.sel));
}
function paintPlan() {
  const { tabs, el, tab } = planEl(state.M, state.plan, state.scenario);
  state.plan = tab;
  el.insertAdjacentHTML('beforeend', `<div class="ver">${footText()}</div>`);
  $('planBody').replaceChildren(tabs, el);
}
function paintProfile() {
  $('view-profile').innerHTML = profileHTML(state.M, state.R, { name: store.get(K_NAME, ''), source: state.source, title: state.title, syncedAgo: ago(state.syncedAt), hist: !!state.M?.history?.has, histError: state.histError, busy: state.busy, version: VERSION });
}
function paintSettings() {
  const focus = document.activeElement?.id === 'sName';
  $('setBody').innerHTML = settingsHTML({ name: store.get(K_NAME, ''), theme: themeColor(), look: window.walletLook?.get() || 'light', source: state.source, conf: !!sync.getConf(), version: VERSION });
  if (focus) $('sName').focus();
}
function paintBusy() {
  if (state.view === 'profile') paintProfile();
  const n = document.querySelector('.wl-nudge');
  if (n || (state.source !== 'sheet')) paintHome();
}

/* ---------------- the bar ---------------- */
function paintDock() {
  /* Home's circle is a ring of the last finished month's score */
  const last = state.R?.last, ring = $('dockRing');
  if (ring) {
    const p = last ? last.score : 0;
    ring.setAttribute('stroke-dasharray', `${p} 100`);
    ring.style.stroke = last ? verdict(p / 100) : '';
    const wrap = ring.closest('.dock-ring');
    wrap.toggleAttribute('data-full', p >= 100);
    wrap.toggleAttribute('data-empty', p < 0.5);
    ring.closest('button').setAttribute('aria-label', last ? `Home, ${last.name} scored ${last.score}` : 'Home');
  }
  const lit = state.view === 'progress' ? 'diary' : state.view === 'settings' ? state.back : state.view;
  document.querySelectorAll('.tabbar .tab').forEach(t => {
    t.classList.toggle('active', t.dataset.v === lit);
    t.setAttribute('aria-current', t.dataset.v === lit ? 'page' : 'false');
  });
  paintDockBg();
}
/* the bar's top edge: flat under the wallet button and Plan, easing down behind the two small circles
   (the Fuel app's dockBgPath), measured from the real buttons so it fits every phone */
const DOCK_DIP = 14;
let dockKey = '';
function paintDockBg() {
  const nav = document.querySelector('.tabbar.dock'), svg = nav?.querySelector('.dock-bg');
  if (!svg) return;
  const fab = $('tabFab'), mini = nav.querySelector('.dock-mini .mini-circ'), ctr = nav.querySelector('.dock-center');
  const nr = nav.getBoundingClientRect(), W = nr.width, H = nr.height;
  if (!(W > 0) || !fab || !mini || !ctr) return;
  const fr = fab.getBoundingClientRect(), mr = mini.getBoundingClientRect();
  const cx = fr.left + fr.width / 2 - nr.left, a = ctr.getBoundingClientRect().width / 2 + 2;
  const b = Math.max(a + 24, cx - (mr.left + mr.width / 2 - nr.left));
  const key = [W, H, cx, a, b].map(Math.round).join();
  if (key === dockKey) return;
  dockKey = key;
  const n = v => Math.round(v * 100) / 100, k = (b - a) / 2, S = DOCK_DIP;
  const top = `M0 ${S}L${n(cx - b)} ${S}C${n(cx - b + k)} ${S} ${n(cx - a - k)} 0 ${n(cx - a)} 0L${n(cx + a)} 0C${n(cx + a + k)} 0 ${n(cx + b - k)} ${S} ${n(cx + b)} ${S}L${n(W)} ${S}`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.querySelector('.db-fill').setAttribute('d', top + `L${n(W)} ${n(H)}L0 ${n(H)}Z`);
  svg.querySelector('.db-edge').setAttribute('d', top);
}
/* the clock's strip: clear while a page's accent panel is under it, solid once it scrolls away */
function paintStatusBand() {
  const heroes = '.progcard, .bodycard, .pfhero, #profPanels > .punit[data-pid="goals"]:first-child';
  const band = $('sbBand'), v = document.querySelector('.view.active');
  if (!band) return;
  const sat = band.getBoundingClientRect().height, sum = $('dSum');
  const clear = !!v && !(v.id === 'view-diary' && sum?.classList.contains('show'))
    && [...v.querySelectorAll(heroes)].some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.top <= 6 && r.bottom >= sat; });
  document.body.classList.toggle('sb-solid', !clear);
}

/* ---------------- navigation ---------------- */
function showView(v) {
  if (!state.M) return;
  if (v === 'settings' && state.view !== 'settings') state.back = ['profile', 'diary', 'foods'].includes(state.view) ? state.view : 'profile';
  state.view = v;
  document.querySelectorAll('#app > .view').forEach(x => x.classList.toggle('active', x.id === 'view-' + v));
  if (v === 'progress') paintProgress();
  if (v === 'foods') paintPlan();
  if (v === 'profile') paintProfile();
  if (v === 'settings') paintSettings();
  const av = document.querySelector('.view.active');
  if (av) av.scrollTop = 0;
  paintDock();
  paintStatusBand();
}

/* ---------------- the wallet: the middle button pulls up your cards ---------------- */
const LIB_W = 340;
function paintLibrary() {
  const M = state.M, [pay, ...credit] = state.cards, score = M.fico.last;
  const item = (c, i, big) => `<button class="lib-item${big ? ' big' : ''}" type="button" data-ci="${i}" style="--i:${i}" aria-label="Open ${esc(c.title)}"><div class="wcard lib-card t-${c.theme}" aria-hidden="true">${face(c, M)}<i class="sheen"></i></div></button>`;
  $('libBody').innerHTML = `<p class="lib-sub">${score ? `Credit score ${score.score} · ${esc(scoreBand(score.score))}` : 'Tap a card to open its planner'}</p>`
    + (pay ? item(pay, 0, true) : '')
    + (credit.length ? `<div class="pfsec">Credit cards</div><div class="lib-grid">${credit.map((c, i) => item(c, i + 1)).join('')}</div>` : '');
  requestAnimationFrame(fitLibrary);
}
function fitLibrary() { document.querySelectorAll('#libBody .lib-item').forEach(it => it.style.setProperty('--k', (it.clientWidth / LIB_W).toFixed(4))); }
function openLibrary() {
  if (!state.M) return;
  openSheet('libSheet');
  paintLibrary();
}
$('libBody').addEventListener('click', e => {
  const it = e.target.closest('[data-ci]');
  if (!it) return;
  const c = state.cards[+it.dataset.ci];
  openPanel(c, it.querySelector('.wcard'), state.M, { onClose: applyPending });
});
window.addEventListener('resize', () => { if ($('libSheet').classList.contains('open')) fitLibrary(); });
/* a dashboard's › opens its planner out of the button itself */
function openMore(id, el) {
  const c = moreCards(state.M).find(x => x.id === id);
  if (c) openPanel(c, el, state.M, { onClose: applyPending });
}

/* ---------------- the Google Sheet ---------------- */
function openConnect() {
  const conf = sync.getConf();
  $('connectBody').innerHTML = connectHTML({ conf, source: state.source, title: state.title, syncedAgo: ago(state.syncedAt), error: state.error, histError: state.histError, histSummary: state.M?.history?.has ? state.M.history.summaryText : '' });
  openSheet('connectSheet');
  $('fGo').onclick = async () => {
    const url = $('fUrl').value.trim(), key = $('fKey').value, url2 = $('fUrl2').value.trim(), key2 = $('fKey2').value;
    const bad = sync.checkUrl(url);
    if (bad) return toast(bad);
    if (!key) return toast('Enter the KEY you set in the Apps Script.');
    if (url2 && sync.checkUrl(url2)) return toast('History: ' + sync.checkUrl(url2));
    if (url2 && !key2) return toast('Enter the key for the history sheet too.');
    const btn = $('fGo');
    btn.disabled = true;
    btn.textContent = 'Connecting…';
    try {
      const raw = await sync.pullAll({ url, key, url2, key2 });
      sync.setConf({ url, key, url2, key2 });
      const at = sync.setCache(raw);
      state.error = '';
      state.histError = raw.historyError || '';
      if (load(raw, 'sheet', at)) { closeSheet('connectSheet'); toast(raw.historyError ? `Connected to the planner. History: ${raw.historyError}` : `Connected to ${state.title}${raw.historyTitle ? ' and your history' : ''}`); }
    } catch (e) {
      toast(e.message);
    } finally { btn.disabled = false; btn.textContent = sync.getConf() ? 'Save & sync' : 'Connect'; }
  };
  const off = $('fOff');
  if (off) off.onclick = () => { closeSheet('connectSheet'); disconnect(); };
  /* fetched first, so the copy happens right on the tap (iOS only allows clipboard writes then) */
  let script = '';
  fetch('apps-script/Code.gs', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(t => (script = t)).catch(() => {});
  $('fCopy').onclick = () => {
    if (!script) return toast('Couldn’t load the script. Open apps-script/Code.gs in the GitHub repo instead.');
    navigator.clipboard.writeText(script).then(() => toast('Bridge script copied'), () => toast('Couldn’t copy. Open apps-script/Code.gs in the GitHub repo instead.'));
  };
}
function disconnect() {
  sync.clearConf();
  state.error = '';
  load(demoSheets(new Date()), 'demo', null);
  toast('Disconnected. Your sheet wasn’t changed.');
}

/* ---------------- exports ---------------- */
function download(fname, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = fname;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function exportData(kind) {
  if (kind === 'months') return download(`wallet-months-${state.M.year}.csv`, monthsCsv(state.R), 'text/csv');
  const cache = sync.getCache();
  download('wallet-sheet.json', JSON.stringify(cache ? cache.raw : demoSheets(new Date()), null, 1), 'application/json');
}

/* ---------------- taps ---------------- */
/* things that work the same on every page */
function common(e) {
  const go = e.target.closest('[data-go]');
  if (go) { showView(go.dataset.go); return true; }
  if (e.target.closest('[data-connect]')) { openConnect(); return true; }
  if (e.target.closest('[data-wallet]')) { openLibrary(); return true; }
  if (e.target.closest('[data-sync]')) { refresh({ manual: true }); return true; }
  const ex = e.target.closest('[data-export]');
  if (ex) { exportData(ex.dataset.export); return true; }
  const inf = e.target.closest('[data-info]');
  if (inf) {
    const k = inf.dataset.info;
    if (k === 'score') openInfo('How the score works', scoreInfo(state.R));
    if (k === 'goal') openInfo('Your goal', goalInfo(state.M, state.R));
    if (k === 'check') openInfo('Sheet check', checkInfo(state.M));
    return true;
  }
  return false;
}

$('view-diary').addEventListener('click', e => {
  if (e.target.closest('#dSum')) { $('view-diary').scrollTo({ top: 0, behavior: 'smooth' }); return; }
  if (common(e)) return;
  const m = e.target.closest('[data-month]');
  if (m && !m.disabled) { state.sel = +m.dataset.month; return paintHome(); }
  const pg = e.target.closest('[data-page]');
  if (pg && !pg.disabled) { state.page = +pg.dataset.page; return paintHome(); }
  if (e.target.closest('[data-medal]')) return openInfo(`${state.R.list[state.sel].name} medals`, medalSheet(state.M, state.R, state.sel));
  const sc = e.target.closest('[data-score]');
  if (sc) return openInfo('Month scores', scoresSheet(state.M, state.R, state.sel, sc.dataset.score));
  if (e.target.closest('#calArcs, #statusPill, #ringCenter')) return openInfo('The dial', dialSheet(state.M, state.R, state.sel));
  const o = e.target.closest('[data-open]');
  if (o) return openMore(o.dataset.open, o);
  /* Gain or lose and Money flow drop down; the choice is kept */
  const hd = e.target.closest('.dhead');
  if (hd) {
    const card = hd.closest('.dcard'), open = card.classList.toggle('open');
    hd.setAttribute('aria-expanded', String(open));
    state.panels[hd.dataset.d] = open ? 1 : 0;
    store.set(K_PANELS, state.panels);
    return;
  }
  /* each dashboard folds to its header, like the Diary's log sections */
  const row = e.target.closest('.msec.canfold > .mrow');
  if (row && !e.target.closest('button')) {
    const sec = row.parentNode, fold = sec.classList.toggle('folded');
    sec.classList.toggle('opening', !fold);
    row.querySelector('.mname').setAttribute('aria-expanded', String(!fold));
    state.folds[sec.dataset.sec] = fold ? 1 : 0;
    store.set(K_FOLD, state.folds);
    if (!fold) mountYear();
  }
});
$('view-diary').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target.closest('.dhead, .mname[role="button"], .darc, #ringCenter, [data-connect]');
  if (t && t === e.target) { e.preventDefault(); t.click(); }
});
$('view-progress').addEventListener('click', e => {
  if (e.target.closest('#progBack')) return showView('diary');
  if (e.target.closest('#progressInfo')) return openInfo('How the score works', scoreInfo(state.R));
  if (common(e)) return;
  const m = e.target.closest('[data-month]');
  if (m) { state.sel = +m.dataset.month; state.page = state.sel >= 6 ? 1 : 0; paintHome(); showView('diary'); }
});
$('view-foods').addEventListener('click', e => {
  const pb = e.target.closest('[data-plan]');
  if (pb) { state.plan = pb.dataset.plan; paintPlan(); $('view-foods').scrollTop = 0; return; }
  const sc = e.target.closest('[data-sc]');
  if (sc) { state.scenario = sc.dataset.sc; const v = $('view-foods'), y = v.scrollTop; paintPlan(); v.scrollTop = y; return; }
  common(e);
});
$('view-profile').addEventListener('click', e => { common(e); });
$('view-profile').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-connect]')) { e.preventDefault(); openConnect(); } });
$('view-settings').addEventListener('click', e => {
  if (e.target.closest('#settingsBack')) return showView(state.back || 'profile');
  const tp = e.target.closest('.themepick[data-c]');
  if (tp) { setThemeColor(tp.dataset.c); render(); return; }
  const lk = e.target.closest('[data-look]');
  if (lk) { window.walletLook?.set(lk.dataset.look); paintSettings(); return; }
  if (e.target.closest('[data-disconnect]')) return disconnect();
  common(e);
});
$('view-settings').addEventListener('input', e => {
  if (e.target.id === 'themeCustom') { setThemeColor(e.target.value); paintDock(); }
  if (e.target.id === 'sName') store.set(K_NAME, e.target.value.trim());
});
$('view-settings').addEventListener('change', e => {
  if (e.target.id === 'themeCustom' || e.target.id === 'sName') render();
});
document.querySelector('.tabbar').addEventListener('click', e => {
  if (e.target.closest('#tabFab')) return openLibrary();
  const t = e.target.closest('.tab[data-v]');
  if (t) showView(t.dataset.v);
});

/* the bar and the clock strip follow the page */
(() => {
  const nav = document.querySelector('.tabbar.dock');
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => paintDockBg()).observe(nav);
  else window.addEventListener('resize', paintDockBg);
  document.addEventListener('scroll', paintStatusBand, { capture: true, passive: true });
  window.addEventListener('resize', paintStatusBand);
})();

/* ---------------- boot ---------------- */
const conf = sync.getConf(), cache = sync.getCache();
if (cache) state.histError = cache.raw.historyError || '';
if (conf && cache && load(cache.raw, 'sheet', cache.at)) refresh();
else { load(demoSheets(new Date()), 'demo', null); if (conf) refresh(); }

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sync.getConf() && Date.now() - (state.syncedAt || 0) > 5 * 60e3) refresh();
});
