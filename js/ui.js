/* The Fuel app's building blocks, for Wallet: its sheet layout (one line on what it means, squares,
   short cards, folds), its sheets and toast, its theme colour and its medals. The markup and class
   names are the Fuel app's own, so styles.css draws them exactly as Fuel does. */
import { esc } from './format.js?v=4.0.0';

export const $ = id => document.getElementById(id);

/* ---------------- one colour scale: red (bad) → yellow → green (good) ---------------- */
export const CLR = { good: '#22b573', mid: '#f2b200', bad: '#e8484d' };
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export function mixHex(a, b, t) { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map((v, i) => v + (y[i] - v) * Math.max(0, Math.min(1, t)))); }
/* 0..1 (or more): how good it is */
export function verdict(f) {
  const t = Math.max(0, Math.min(1, f || 0));
  return t < 0.5 ? mixHex(CLR.bad, CLR.mid, t / 0.5) : mixHex(CLR.mid, CLR.good, (t - 0.5) / 0.5);
}
export const tone = p => (p >= 75 ? 'hi' : p >= 50 ? 'mid' : 'lo');

/* ---------------- sheet layout ---------------- */
export function uiSq(label, val, pct, why, o = {}) {
  const t = o.tone != null ? o.tone : pct == null ? '' : tone(pct);
  return `<div class="wosq${o.wide ? ' wide' : ''}${o.none ? ' wonone' : ''}"><span>${esc(label)}</span><b class="${t}">${val}</b>`
    + (pct == null ? '' : `<i class="sqbar"><u class="${t}" style="width:${Math.max(3, Math.min(100, Math.round(pct)))}%"></u></i>`)
    + (why ? `<em>${why}</em>` : '') + `</div>`;
}
export const uiSqs = a => `<div class="wosqs">${a.filter(Boolean).join('')}</div>`;
export const uiFold = (label, meta, body, open) => `<details class="wofold"${open ? ' open' : ''}><summary><span>${label}</span>${meta ? `<em>${meta}</em>` : ''}</summary><div class="wofold-b">${body}</div></details>`;
export const uiCap = h => `<p class="wocap">${h}</p>`;
export const uiSub = t => `<div class="wosub">${t}</div>`;
/* reasons as short cards: [{t, s}] */
export function uiFacts(list, mark = '') {
  if (!list || !list.length) return '';
  return `<div class="wofacts">${list.map(f => `<div class="wosq wofact${mark ? ' ' + mark : ''}"><b>${esc(f.t)}</b>${f.s ? `<em>${esc(f.s)}</em>` : ''}</div>`).join('')}</div>`;
}
/* tabs: [{k, label, val, sub, tone, body}]; the squares on top pick the pane */
export function uiTabs(tabs, cur) {
  return `<div class="wotiles" role="group">${tabs.map(t => `<button type="button" class="wotile${t.k === cur ? ' on' : ''}" data-wotab="${t.k}" aria-pressed="${t.k === cur}"><span>${t.label}</span><b class="${t.tone || ''}">${t.val}</b><small>${t.sub || ''}</small></button>`).join('')}</div>`
    + `<div class="wopanes" data-tab="${cur}">${tabs.map(t => `<section class="wopane${t.k === cur ? ' on' : ''}" data-pane="${t.k}">${t.body}</section>`).join('')}</div>`;
}
/* tabs switch in place; a tapped square's clipped line opens in full */
export function wireSheetBody(root) {
  root.querySelectorAll('[data-wotab]').forEach(b => (b.onclick = () => {
    const k = b.dataset.wotab, box = b.closest('.wotiles').nextElementSibling;
    b.parentNode.querySelectorAll('.wotile').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    box.dataset.tab = k;
    box.querySelectorAll('.wopane').forEach(p => p.classList.toggle('on', p.dataset.pane === k));
  }));
}

/* ---------------- sheets ---------------- */
let lastFocus = null;
export function openSheet(id) {
  const s = $(id);
  lastFocus = document.activeElement;
  s.classList.add('open');
  const body = s.querySelector('.infbody, .body');
  if (body) body.scrollTop = 0;
  setTimeout(() => s.querySelector('.xbtn')?.focus({ preventScroll: true }), 60);
}
export function closeSheet(id) {
  const s = $(id);
  if (!s.classList.contains('open')) return;
  s.classList.remove('open');
  lastFocus?.focus?.({ preventScroll: true });
}
export function openInfo(title, html) {
  $('infoTitle').textContent = title;
  const b = $('infoBody');
  b.innerHTML = html;
  wireSheetBody(b);
  openSheet('infoSheet');
}
/* a square's clipped line opens in full when tapped, wherever it is; sheets close on × or Escape.
   (Only in a page: the tests load these builders in Node.) */
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => {
    const em = e.target.closest('.wosq > em');
    if (em) em.parentNode.classList.toggle('full');
  });
  document.addEventListener('click', e => {
    const c = e.target.closest('.sheet [data-close]');
    if (c) closeSheet(c.closest('.sheet').id);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const s = [...document.querySelectorAll('.sheet.open')].pop();
    if (s) closeSheet(s.id);
  });
}

/* ---------------- toast ---------------- */
let toastT;
export function toast(msg, btn, fn) {
  $('toastMsg').textContent = msg;
  const b = $('toastBtn');
  b.textContent = btn || '';
  b.style.display = btn ? '' : 'none';
  b.onclick = () => { hideToast(); fn?.(); };
  $('toast').style.display = '';
  clearTimeout(toastT);
  toastT = setTimeout(hideToast, 4200);
}
export function hideToast() { $('toast').style.display = 'none'; clearTimeout(toastT); }

/* ---------------- theme colour (the Fuel app's applyTheme) ---------------- */
export const THEMES = ['#5b5bf0', '#6f63f6', '#2f8bff', '#12cfae', '#fb6f84', '#ff9f43'];
const K_THEME = 'wallet.theme';
export function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.min(1, Math.abs(f));
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
export function themeColor() {
  let c = null;
  try { c = localStorage.getItem(K_THEME); } catch {}
  if (!c) {
    /* Wallet 3 kept a named accent in "stack.look" */
    try {
      const old = JSON.parse(localStorage.getItem('stack.look') || '{}');
      c = { violet: '#5b5bf0', blue: '#2f8bff', green: '#12cfae', pink: '#fb6f84', orange: '#ff9f43' }[old.accent] || null;
    } catch {}
  }
  return /^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : '#5b5bf0';
}
export function setThemeColor(hex) { try { localStorage.setItem(K_THEME, hex); } catch {} applyTheme(hex); }
export function applyTheme(hex = themeColor()) {
  const rs = document.documentElement.style;
  const dk = window.walletAccentDark ? window.walletAccentDark(hex) : { ink: hex, fill: hex };
  const dark = window.walletLook?.isDark();
  const LD = (a, b) => (a === b ? a : `light-dark(${a}, ${b})`);
  const rgb = h => hex2rgb(h).join(',');
  const deep = shadeHex(hex, -0.16);
  rs.setProperty('--acc', LD(hex, dk.fill));
  rs.setProperty('--acc-ink', LD(hex, dk.ink));
  rs.setProperty('--acc-deep', LD(deep, dk.fill === hex ? deep : shadeHex(dk.fill, -0.16)));
  rs.setProperty('--acc-deep-ink', LD(deep, dk.ink));
  rs.setProperty('--acc-rgb', rgb(dark ? dk.fill : hex));
  rs.setProperty('--acc-ink-rgb', rgb(dark ? dk.ink : hex));
  const soft = shadeHex(hex, 0.85);
  rs.setProperty('--acc-soft', window.walletDarkColor ? `light-dark(${soft}, ${window.walletDarkColor(soft, 'bg')})` : soft);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', hex);
}

/* ---------------- medals (the Fuel app's seals and sockets) ---------------- */
const RARITY = {
  common: { rim: ['#f4c99d', '#b2652f'], face: ['#c47a40', '#6f3514'] },
  uncommon: { rim: ['#ffffff', '#c2c8d2'], face: ['#a9b2c0', '#626c80'] },
  rare: { rim: ['#fff2c6', '#efb52e'], face: ['#e0a11b', '#8f5c00'] },
};
export const GLYPHS = {
  flag: '<path d="M6 3h2.4v18H6z"/><path d="M8.4 4h10.2l-2.2 4.2 2.2 4.2H8.4z"/>',
  shield: '<path d="M12 2.6 19.5 5.6v5.6c0 4.7-3.1 8.6-7.5 10.2-4.4-1.6-7.5-5.5-7.5-10.2V5.6z"/>',
  card: '<rect x="2.6" y="5" width="18.8" height="14" rx="2.6"/><rect x="2.6" y="8.4" width="18.8" height="2.6" fill="rgba(0,0,0,.35)"/>',
};
const MSEAL = (() => {
  const N = 18, R = 21.3;
  let d = '';
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / N, x = (24 + R * Math.cos(a)).toFixed(2), y = (24 + R * Math.sin(a)).toFixed(2);
    d += i ? `A5 5 0 0 1 ${x} ${y}` : `M${x} ${y}`;
  }
  return d + 'Z';
})();
const MRING = 2 * Math.PI * 22.2;
function ensureMedalDefs() {
  if (typeof document === 'undefined' || document.getElementById('mDefs')) return;
  const lg = (id, cols) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${cols.map((c, i) => `<stop offset="${(i / (cols.length - 1)).toFixed(3)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const box = document.createElement('div');
  box.innerHTML = `<svg id="mDefs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden"><defs>${Object.keys(RARITY).map(k => lg('mr-' + k, RARITY[k].rim) + lg('mf-' + k, RARITY[k].face)).join('')}</defs></svg>`;
  document.body.appendChild(box.firstChild);
}
/* earned: the seal in its metal; not earned: a socket whose ring fills (pct 0..1) in your theme colour */
export function medalArt(icon, rarity, earned, pct = 0) {
  ensureMedalDefs();
  const g = GLYPHS[icon] || '';
  if (earned) return `<svg class="mart r-${rarity}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">`
    + `<path d="${MSEAL}" fill="url(#mr-${rarity})"/><circle cx="24" cy="24" r="17.2" fill="url(#mf-${rarity})"/>`
    + `<circle cx="24" cy="24" r="16.6" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width=".9"/>`
    + `<circle cx="24" cy="24" r="13.7" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".7"/>`
    + `<path d="M7.4 24a16.6 16.6 0 0 1 33.2 0a16.6 10.5 0 0 0-33.2 0z" fill="#fff" fill-opacity=".14"/>`
    + `<g class="m-sh" transform="translate(15.6 16.3) scale(.7)" fill="currentColor">${g}</g><g class="m-gl" transform="translate(15.6 15.6) scale(.7)" fill="currentColor">${g}</g></svg>`;
  const p = Math.max(0, Math.min(0.97, +pct || 0));
  return `<svg class="mart off r-${rarity}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">`
    + `<circle class="m-track" cx="24" cy="24" r="22.2" fill="none" stroke-width="2.4"/>`
    + (p > 0 ? `<circle class="m-prog" cx="24" cy="24" r="22.2" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="${Math.max(1, MRING * p).toFixed(2)} 200" transform="rotate(-90 24 24)"/>` : '')
    + `<circle class="m-sock" cx="24" cy="24" r="17.2"/><g class="m-gl" transform="translate(15.6 15.6) scale(.7)" fill="currentColor">${g}</g></svg>`;
}

/* ---------------- small icons, drawn like the Fuel app's ---------------- */
const sv = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const IC = {
  scale: sv('<path d="M12 4v16"/><path d="M5 20h14"/><path d="M4.5 8.5h15"/><path d="m6.5 8.5-3 6a3 3 0 0 0 6 0z"/><path d="m17.5 8.5-3 6a3 3 0 0 0 6 0z"/>'),
  bolt: sv('<path d="M13 2.5 5.5 13.5h4.8L10 21.5l7.5-11h-4.8L13 2.5z"/>'),
  gear: sv('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>', 1.8),
  sheet: sv('<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M4 9h16M4 14.5h16M10 3.5v17"/>'),
  link: sv('<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'),
  sync: sv('<path d="M20 12a8 8 0 0 1-14 5.3"/><path d="M4 12A8 8 0 0 1 18 6.7"/><path d="M18 3v4h-4M6 21v-4h4"/>'),
  check: sv('<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.7 2.7 4.8-5.4"/>'),
  down: sv('<path d="M12 4v10.5"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 20h15"/>'),
  wallet: sv('<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3"/><rect x="4" y="7.5" width="16" height="12" rx="2.5"/><path d="M15.5 13.5h4.5"/>'),
  chart: sv('<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M21 20H3"/>'),
  trend: sv('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
  plug: sv('<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>'),
  trash: sv('<path d="M4.5 7h15"/><path d="M9.5 7V4.8a.8.8 0 0 1 .8-.8h3.4a.8.8 0 0 1 .8.8V7"/><path d="M6.5 7l.9 13a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9l.9-13"/>'),
  lock: sv('<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 1 1 7 0v2.5"/>'),
  info: sv('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1.1" fill="currentColor" stroke="none"/>'),
  copy: sv('<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/>'),
  /* the dashboards' icons, black on a pale tint like the Fuel app's meals */
  save: sv('<path d="M19 11c0-3.9-3.1-6-7-6S5 7.1 5 11c0 2.2 1 3.6 2.4 4.6V19h3v-2h3v2h3v-3.4C18 14.6 19 13.2 19 11z"/><path d="M15.5 9.5h.01"/>'),
  pay: sv('<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>'),
  tips: sv('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M15 9.5c0-1.4-1.3-2-3-2s-3 .7-3 2 1.3 1.8 3 2.2 3 .9 3 2.3-1.3 2-3 2-3-.6-3-2"/>'),
  spend: sv('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>'),
  bills: sv('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  credit: sv('<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/>'),
  year: sv('<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
};
