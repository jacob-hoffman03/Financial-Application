/* Google Sheet sync. Your planner sheet runs a tiny read-only Apps Script (apps-script/Code.gs)
   published as a web app; Stack asks it for the sheet's values with your private key. The link
   and key live only in this phone's storage, and the last copy of the sheet is kept here too so
   the app opens instantly and works offline. Nothing is sent anywhere else. */

const K_CONF = 'stack.sync.v1';
const K_CACHE = 'stack.cache.v1';

export function getConf() {
  try { const c = JSON.parse(localStorage.getItem(K_CONF)); return c && c.url ? c : null; } catch { return null; }
}
export function setConf(c) { localStorage.setItem(K_CONF, JSON.stringify({ url: c.url.trim(), key: c.key })); }
export function clearConf() { localStorage.removeItem(K_CONF); localStorage.removeItem(K_CACHE); }

export function getCache() {
  try { const c = JSON.parse(localStorage.getItem(K_CACHE)); return c && c.raw && Array.isArray(c.raw.sheets) ? c : null; } catch { return null; }
}
export function setCache(raw) {
  const at = Date.now();
  try { localStorage.setItem(K_CACHE, JSON.stringify({ raw, at })); } catch {}
  return at;
}

export function checkUrl(url) {
  const u = String(url || '').trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) {
    return 'Paste the Web app URL from Apps Script. It starts with https://script.google.com/macros/s/ and ends in /exec.';
  }
  return '';
}

export async function pull(conf, { timeout = 20000 } = {}) {
  const bad = checkUrl(conf.url);
  if (bad) throw new Error(bad);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    // text/plain keeps this a "simple" request: no preflight, which Apps Script can't answer
    res = await fetch(conf.url, {
      method: 'POST',
      body: JSON.stringify({ key: conf.key || '', v: 1 }),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow', cache: 'no-store', credentials: 'omit', signal: ctl.signal,
    });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Google took too long to answer. Try again.' : 'Couldn’t reach Google. Check your connection.');
  } finally { clearTimeout(timer); }
  if (!res.ok) throw new Error(`Google answered ${res.status}. Check the deployment is a Web app anyone can open.`);
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch {
    throw new Error(/<html/i.test(text) ? 'The link opened a Google page instead of data. In Deploy → Manage deployments, set "Who has access" to Anyone.' : 'The sheet sent something unreadable.');
  }
  if (!data.ok) throw new Error(data.error || 'The sheet refused the request.');
  if (!Array.isArray(data.sheets)) throw new Error('The sheet sent no tabs.');
  return { title: data.title || 'Planner', sheets: data.sheets.map(s => ({ name: String(s.name), values: s.values })) };
}
