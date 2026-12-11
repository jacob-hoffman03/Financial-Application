/* Number and date formatting shared by every screen. */
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const USD0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const USD2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ok = n => n != null && Number.isFinite(n);

export function money(n, cents = false) {
  if (!ok(n)) return '–';
  const s = (cents ? USD2 : USD0).format(Math.abs(n));
  return n < 0 && Math.abs(n) >= (cents ? 0.005 : 0.5) ? '−' + s : s;
}
export function signed(n, cents = false) {
  if (!ok(n)) return '–';
  return (n < 0 ? '−' : '+') + (cents ? USD2 : USD0).format(Math.abs(n));
}
/* $1.2k, $14k, $1.1M: for axes and tight spots */
export function short(n) {
  if (!ok(n)) return '–';
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  if (a >= 1e6) return sign + '$' + trim(a / 1e6, a >= 1e7 ? 0 : 1) + 'M';
  if (a >= 1e3) return sign + '$' + trim(a / 1e3, a >= 1e4 ? 0 : 1) + 'k';
  return sign + '$' + Math.round(a);
}
const trim = (v, d) => v.toFixed(d).replace(/\.0$/, '');
export function pct(x, d = 0) {
  if (!ok(x)) return '–';
  const v = x * 100;
  return (Math.abs(v) < 10 && d === 0 && v !== 0 && Math.abs(v) < 1 ? v.toFixed(1) : v.toFixed(d)) + '%';
}
export function int(n) { return ok(n) ? Math.round(n).toLocaleString('en-US') : '–'; }
export function signedInt(n) { return ok(n) ? (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(Math.round(n)) : '–'; }
export const monthName = i => MONTHS[((i % 12) + 12) % 12];
export const dateShort = d => MONTHS[d.getMonth()] + ' ' + d.getDate();
export const monthYear = d => MONTHS[d.getMonth()] + ' ' + d.getFullYear();
export const weekday = d => d.toLocaleDateString('en-US', { weekday: 'short' });
export function longToday(d = new Date()) {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}
export function ago(ts) {
  if (!ts) return 'never';
  const s = (Date.now() - ts) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' hr ago';
  return Math.round(s / 86400) + ' days ago';
}
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
