/* Charts in the style of Fuel's Health page (the heart-rate chart):
   - one color per chart (the category color), with a lighter tint for the second part of a stack
   - a fitted axis with a few faint gridlines, labels on the left, and only the first, middle and
     last dates along the bottom
   - columns you tap (or hover) for a one-line readout above the chart; the tapped column is tinted
   - "range" columns: a soft capsule from low to high with a solid dot at the average
   - bars with rounded tops, a shaded band for "your usual" or a goal zone, plain lines with dots
   - projected columns are drawn hollow so the future never looks like the past */
import { esc, short } from './format.js?v=1.4.2';

const W = 320;
const f = v => (Math.round(v * 10) / 10).toString();

export function ticks(lo, hi, zero) {
  if (zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  if (!(hi > lo)) hi = lo + 1;
  const raw = (hi - lo) / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), q = raw / p;
  const st = (q <= 1 ? 1 : q <= 2 ? 2 : q <= 2.5 ? 2.5 : q <= 5 ? 5 : 10) * p;
  const a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st, t = [];
  for (let v = a; v <= b + st / 2; v += st) t.push(Math.round(v * 100) / 100);
  return t;
}

/* a bar from the baseline y0 to y1, rounded on the end away from the baseline */
function barPath(x, y0, y1, w, r) {
  const up = y1 <= y0, h = Math.abs(y0 - y1);
  r = Math.min(r, w / 2, h);
  if (h < 0.01) return '';
  if (up) {
    return `M${f(x)} ${f(y0)}V${f(y1 + r)}Q${f(x)} ${f(y1)} ${f(x + r)} ${f(y1)}H${f(x + w - r)}Q${f(x + w)} ${f(y1)} ${f(x + w)} ${f(y1 + r)}V${f(y0)}Z`;
  }
  return `M${f(x)} ${f(y0)}V${f(y1 - r)}Q${f(x)} ${f(y1)} ${f(x + r)} ${f(y1)}H${f(x + w - r)}Q${f(x + w)} ${f(y1)} ${f(x + w)} ${f(y1 - r)}V${f(y0)}Z`;
}

/**
 * o.kind   'range' | 'bar' | 'stack' | 'line' | 'pair'
 * o.cols   [{ label, v, lo, hi, a, b, proj }]   (stack: a on top of b; pair: b (light) and a side by side)
 * o.color  category color
 * o.band   [lo, hi] shaded zone          o.goal { v, label } dashed line
 * o.fmt    axis label formatter           o.read(col, i) -> readout text
 * o.hint   readout before anything is tapped
 * o.zero   start the axis at zero (bars do anyway)
 * o.split  index of the first projected column: draws a faint “Ahead” divider
 */
export function chart(o) {
  const cols = o.cols, n = cols.length;
  const HT = o.height || 196, L = 38, R = 6, T = 10, B = 22, pw = W - L - R, ph = HT - T - B;
  const vals = [];
  for (const c of cols) {
    if (o.kind === 'range') { if (c.lo != null) vals.push(c.lo); if (c.hi != null) vals.push(c.hi); if (c.v != null) vals.push(c.v); }
    else if (o.kind === 'stack') { if (c.a != null || c.b != null) vals.push((c.a || 0) + (c.b || 0)); }
    else if (o.kind === 'pair') { if (c.a != null) vals.push(c.a); if (c.b != null) vals.push(c.b); }
    else if (c.v != null) vals.push(c.v);
  }
  if (o.band) vals.push(...o.band);
  if (o.goal) vals.push(o.goal.v);
  if (!vals.length) return emptyChart();
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const barish = o.kind === 'bar' || o.kind === 'stack' || o.kind === 'pair';
  if (!barish && !o.zero) {
    const pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.01, o.minPad || 1);
    // padding never pushes an all-positive (or all-negative) chart across zero
    lo = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
    hi = hi <= 0 ? Math.min(0, hi + pad) : hi + pad;
  }
  const tk = ticks(lo, hi, barish || o.zero), y0 = tk[0], y1 = tk[tk.length - 1];
  const Y = v => T + ph - ((v - y0) / (y1 - y0)) * ph, cw = pw / n, X = i => L + cw * (i + 0.5);
  const bw = Math.max(2, Math.min(18, cw - (n > 20 ? 2 : 5)));
  const fmt = o.fmt || short;

  let s = `<svg class="hc-chart" viewBox="0 0 ${W} ${HT}" role="img" aria-label="${esc(o.label || 'chart')}">`;
  tk.forEach(v => {
    const y = f(Y(v));
    s += `<line class="hc-grid${v === 0 && y0 < 0 ? ' zero' : ''}" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`
      + `<text class="hc-ax" x="${L - 5}" y="${f(+y + 3.5)}" text-anchor="end">${esc(fmt(v))}</text>`;
  });
  if (o.band) {
    const b0 = Math.max(Y(o.band[1]), T), b1 = Math.min(Y(o.band[0]), T + ph);
    if (b1 > b0) s += `<rect class="hc-band" x="${L}" y="${f(b0)}" width="${pw}" height="${f(b1 - b0)}"/>`;
  }
  s += `<rect class="hc-sel off" x="${L}" y="${T}" width="${f(cw)}" height="${ph}" rx="3"/>`;
  if (o.split > 0 && o.split < n) {
    const x = f(L + cw * o.split);
    s += `<line class="hc-split" x1="${x}" x2="${x}" y1="${T}" y2="${T + ph}"/><text class="hc-ax hc-ahead" x="${f(+x + 4)}" y="${T + 8}">Ahead</text>`;
  }
  if (o.goal) {
    const y = f(Y(o.goal.v));
    s += `<line class="hc-goal" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>`;
  }
  const yb = Y(Math.max(y0, Math.min(0, y1)));
  let k = 0;
  if (o.kind === 'bar') {
    cols.forEach((c, i) => {
      if (c.v == null) return;
      const d = barPath(X(i) - bw / 2, yb, Y(c.v), bw, 3);
      if (d) s += `<path class="hc-bar${c.proj ? ' proj' : ''}${c.v < 0 ? ' neg' : ''}" style="--i:${k++}" d="${d}"/>`;
    });
  } else if (o.kind === 'stack') {
    cols.forEach((c, i) => {
      const a = c.a || 0, b = c.b || 0;
      if (!a && !b) return;
      const gap = bw > 4 && a && b ? 2 : 0;
      let g = `<g class="hc-stk${c.proj ? ' proj' : ''}" style="--i:${k++}">`;
      if (b) g += `<path class="hc-bar2" d="${barPath(X(i) - bw / 2, yb, Y(b), bw, a ? 0 : 3)}"/>`;
      if (a) g += `<path class="hc-bar" d="${barPath(X(i) - bw / 2, Y(b) - gap, Y(a + b), bw, 3)}"/>`;
      s += g + '</g>';
    });
  } else if (o.kind === 'pair') {
    const w = Math.max(1.5, (bw - 2) / 2);
    cols.forEach((c, i) => {
      let g = '';
      if (c.b != null) { const d = barPath(X(i) - w - 1, yb, Y(c.b), w, 2); if (d) g += `<path class="hc-bar2" d="${d}"/>`; }
      if (c.a != null) { const d = barPath(X(i) + 1, yb, Y(c.a), w, 2); if (d) g += `<path class="hc-bar${c.a < 0 ? ' neg' : ''}" d="${d}"/>`; }
      if (g) s += `<g class="hc-stk${c.proj ? ' proj' : ''}" style="--i:${k++}">${g}</g>`;
    });
  } else if (o.kind === 'range') {
    const w = Math.max(2, Math.min(8, bw));
    cols.forEach((c, i) => {
      if (c.v == null) return;
      const x = f(X(i));
      if (c.lo != null && c.hi != null && c.hi - c.lo > 0) {
        s += `<line class="hc-rng${c.proj ? ' proj' : ''}" style="--i:${k};stroke-width:${f(w)}px" x1="${x}" x2="${x}" y1="${f(Y(c.hi))}" y2="${f(Y(c.lo))}"/>`;
      }
      s += `<circle class="hc-dot${c.proj ? ' proj' : ''}" style="--i:${k++}" cx="${x}" cy="${f(Y(c.v))}" r="${n > 45 ? 2.5 : 3.5}"/>`;
    });
  } else {
    let d = '', dp = '', pen = false, penP = false, lastSolid = null;
    cols.forEach((c, i) => {
      if (c.v == null) { pen = penP = false; return; }
      const pt = `${f(X(i))} ${f(Y(c.v))}`;
      if (!c.proj) { d += (pen ? 'L' : 'M') + pt; pen = true; lastSolid = pt; }
      else { dp += (penP ? 'L' : 'M' + (lastSolid && !penP ? lastSolid + 'L' : '')) + pt; penP = true; }
    });
    if (d) s += `<path class="hc-line" pathLength="1" d="${d}"/>`;
    if (dp) s += `<path class="hc-line proj" d="${dp}"/>`;
    const r = n > 31 ? 2.5 : 4;
    cols.forEach((c, i) => { if (c.v != null) s += `<circle class="hc-dot${c.proj ? ' proj' : ''}" style="--i:${k++}" cx="${f(X(i))}" cy="${f(Y(c.v))}" r="${r}"/>`; });
  }
  const xl = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : n === 2 ? [0, 1] : [0];
  xl.forEach((i, j) => {
    const anchor = n > 2 ? (j === 0 ? 'start' : j === 2 ? 'end' : 'middle') : 'middle';
    const x = n > 2 && j === 0 ? L + cw * i + 1 : n > 2 && j === 2 ? L + cw * (i + 1) - 1 : X(i);
    s += `<text class="hc-ax" x="${f(x)}" y="${HT - 6}" text-anchor="${anchor}">${esc(cols[i].label)}</text>`;
  });
  cols.forEach((c, i) => { s += `<rect class="hc-hit" data-i="${i}" x="${f(L + cw * i)}" y="0" width="${f(cw)}" height="${T + ph}"/>`; });
  s += '</svg>';

  const wrap = document.createElement('div');
  wrap.className = 'hc-wrap';
  wrap.style.setProperty('--hc', o.color);
  wrap.innerHTML = `<div class="hc-read">${esc(o.hint || 'Tap the chart for details')}</div>${s}`;
  const read = wrap.firstElementChild, sel = wrap.querySelector('.hc-sel');
  const pick = hit => {
    const i = +hit.dataset.i;
    read.textContent = o.read ? o.read(cols[i], i) : cols[i].label;
    read.classList.add('on');
    sel.setAttribute('x', hit.getAttribute('x'));
    sel.classList.remove('off');
  };
  wrap.addEventListener('click', e => { const h = e.target.closest('.hc-hit'); if (h) pick(h); });
  wrap.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const h = e.target.closest('.hc-hit'); if (h) pick(h); });
  wrap.addEventListener('pointermove', e => {
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    const el = document.elementFromPoint(e.clientX, e.clientY), h = el && el.closest && el.closest('.hc-hit');
    if (h && wrap.contains(h)) pick(h);
  });
  return wrap;
}
function emptyChart() {
  const d = document.createElement('div');
  d.className = 'hc-empty';
  d.textContent = 'Nothing to chart yet.';
  return d;
}

/* the little static trend on a tile or a wallet card: no axes, no taps */
export function spark(values, { bars = false, cls = 'hc-spark' } = {}) {
  const has = values.filter(v => v != null);
  if (has.length < 2) return `<span class="${cls}"></span>`;
  const Wd = 100, HT = 30, n = values.length, cw = Wd / n;
  let lo = bars ? Math.min(0, ...has) : Math.min(...has), hi = Math.max(...has);
  if (!bars) { const p = Math.max((hi - lo) * 0.2, 0.5); lo -= p; hi += p; }
  if (!(hi > lo)) hi = lo + 1;
  const Y = v => 2 + (HT - 4) - ((v - lo) / (hi - lo)) * (HT - 4);
  let s = `<svg class="${cls}" viewBox="0 0 ${Wd} ${HT}" preserveAspectRatio="none" aria-hidden="true">`;
  if (bars) {
    const bw = Math.max(0.8, cw * 0.62), y0 = Y(0);
    values.forEach((v, i) => {
      if (v == null) return;
      const y = Y(v);
      s += `<rect class="sp-bar" x="${f(cw * i + (cw - bw) / 2)}" y="${f(Math.min(y, y0))}" width="${f(bw)}" height="${f(Math.max(1, Math.abs(y0 - y)))}" rx="0.8"/>`;
    });
  } else {
    let d = '';
    values.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + f(cw * (i + 0.5)) + ' ' + f(Y(v)); });
    s += `<path class="sp-line" d="${d}" vector-effect="non-scaling-stroke"/>`;
  }
  return s + '</svg>';
}

/* chart key: small squares like the Health page (sq, sq2 = lighter, band, rng = capsule, proj = hollow dot, goal = dashed) */
export function key(items) {
  return `<div class="hc-key">${items.map(([k, t]) => `<span><i class="k-${k}"></i>${esc(t)}</span>`).join('')}</div>`;
}

/* proportion rows: label, value, share, and a thin bar in the category color */
export function shares(rows, fmt) {
  const total = rows.reduce((s, r) => s + Math.max(0, r.value), 0) || 1;
  const max = Math.max(...rows.map(r => r.value), 1);
  return `<div class="shares">${rows.map(r => `
    <div class="sh-row${r.muted ? ' muted' : ''}">
      <div class="sh-top"><span class="sh-l">${esc(r.label)}${r.tag ? `<em>${esc(r.tag)}</em>` : ''}</span><span class="sh-v">${esc(fmt(r.value))}<small>${Math.round((Math.max(0, r.value) / total) * 100)}%</small></span></div>
      ${r.sub ? `<div class="sh-sub">${esc(r.sub)}</div>` : ''}
      <div class="sh-track"><i style="--p:${(Math.max(0, r.value) / max).toFixed(4)}${r.color ? `;background:${r.color}` : ''}"></i></div>
    </div>`).join('')}</div>`;
}

/* the 2-column stat grid under a chart */
export function stats(items) {
  return `<div class="hc-stats">${items.map(s => `<div class="hc-stat"><span>${esc(s.l)}</span><b class="${s.cls || ''}">${s.v}</b>${s.s ? `<small>${esc(s.s)}</small>` : ''}</div>`).join('')}</div>`;
}

/* a chart with a few time spans to pick from, like 6M · 1Y · 2Y · All (past) or 3M · 6M · 1Y (ahead).
   Only spans that show something different appear; with one span there are no buttons.
   make(slice) builds the chart for that slice of `list` (the most recent n, or the next n ahead). */
export function ranged(list, make, { opts = [['6M', 6], ['1Y', 12], ['2Y', 24], ['All', Infinity]], start = '1Y', ahead = false } = {}) {
  // past: every span shorter than the data, then All. ahead: each span capped at what's there.
  const spans = ahead
    ? opts.map(([k, n]) => [k, Math.min(n, list.length)]).filter((x, i, a) => a.findIndex(y => y[1] === x[1]) === i)
    : [...opts.filter(([, n]) => n < list.length), ['All', list.length]];
  const wrap = document.createElement('div');
  wrap.className = 'rg';
  wrap.innerHTML = (spans.length > 1 ? `<div class="rsw" role="group" aria-label="Time span">${spans.map(([k]) => `<button type="button" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : '') + '<div class="rg-c"></div>';
  const show = k => {
    const sp = spans.find(x => x[0] === k) || spans[spans.length - 1];
    wrap.querySelector('.rg-c').replaceChildren(make(ahead ? list.slice(0, sp[1]) : list.slice(-sp[1])));
    wrap.querySelectorAll('.rsw button').forEach(b => { const on = b.dataset.k === sp[0]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  };
  wrap.addEventListener('click', e => { const b = e.target.closest('.rsw button'); if (b) show(b.dataset.k); });
  show(spans.some(x => x[0] === start) ? start : spans[spans.length - 1][0]);
  return wrap;
}
