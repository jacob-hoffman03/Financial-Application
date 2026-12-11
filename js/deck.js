/* The wallet: a stack of cards tucked in a pocket.
   - drag or flick the top card sideways: it flies off and slides in at the back
   - tap a card peeking out behind: it's pulled out over the top to the front
   - Shuffle: the deck splits, riffles, and lands in a new order
   - tap the top card: it opens (the app's onOpen does the rest) */

const STEP = 15;   // px each card behind shows above the one in front of it
const SHOW = 3;    // how many cards peek out behind the top one
const EASE = 'cubic-bezier(.22,.9,.24,1)';

export class Deck {
  constructor(root, { onOpen, onChange } = {}) {
    this.root = root;
    this.onOpen = onOpen;
    this.onChange = onChange;
    this.els = [];
    this.order = [];
    this.cards = [];
    this.busy = false;
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.addEventListener('pointerdown', e => this.down(e));
    root.addEventListener('keydown', e => this.key(e));
    new ResizeObserver(() => this.measure()).observe(root);
    this.measure();
  }

  measure() {
    const w = this.root.clientWidth;
    if (w) this.root.style.setProperty('--ch', (w / 1.586).toFixed(1) + 'px');
  }

  set(cards, renderFace) {
    const frontIds = this.order.map(i => this.cards[i]?.id);
    this.cards = cards;
    this.root.textContent = '';
    this.els = cards.map((c, i) => {
      const el = document.createElement('div');
      el.className = 'card t-' + c.theme;
      el.dataset.i = i;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `${c.title}. Open`);
      el.innerHTML = renderFace(c) + '<i class="shade"></i><i class="sheen"></i>';
      this.root.append(el);
      return el;
    });
    const ids = cards.map(c => c.id);
    const order = frontIds.filter(id => ids.includes(id)).map(id => ids.indexOf(id));
    for (let i = 0; i < cards.length; i++) if (!order.includes(i)) order.push(i);
    this.order = order;
    this.layout(false);
  }

  get front() { return this.cards[this.order[0]]; }
  frontEl() { return this.els[this.order[0]]; }
  pose(p) {
    const q = Math.max(0, Math.min(p, SHOW));
    return { y: -q * STEP, s: 1 - q * 0.045, shade: Math.min(p, SHOW + 1) * 0.16 };
  }
  tf(p, x = 0, extraY = 0, rot = 0) {
    const o = this.pose(p);
    return `translate3d(${x}px,${o.y + extraY}px,0) rotate(${rot}deg) scale(${o.s})`;
  }
  place(el, p, instant) {
    if (instant) el.style.transition = 'none';
    el.style.transform = this.tf(p);
    el.style.setProperty('--shade', this.pose(p).shade.toFixed(3));
    el.style.zIndex = 40 - Math.min(p, 39);
    if (instant) { void el.offsetWidth; el.style.transition = ''; }
  }
  layout(animate = true) {
    this.order.forEach((ci, p) => {
      const el = this.els[ci];
      this.place(el, p, !animate);
      el.classList.toggle('front', p === 0);
      el.tabIndex = p === 0 ? 0 : -1;
      el.setAttribute('aria-hidden', p === 0 ? 'false' : 'true');
    });
    this.onChange?.(this.order[0], this.order);
  }

  /* WAAPI keyframes, then commit the end state as inline style */
  anim(el, frames, dur, opts = {}) {
    if (this.reduce) dur = 1;
    el.style.transition = 'none';
    const a = el.animate(frames, { duration: dur, easing: opts.easing || EASE, delay: opts.delay || 0, fill: 'both' });
    if (opts.mid) setTimeout(opts.mid, (opts.delay || 0) + dur * (opts.midAt ?? 0.5));
    return a.finished.then(() => {
      el.style.transform = frames[frames.length - 1].transform;
      a.cancel();
      void el.offsetWidth;
      el.style.transition = '';
    });
  }

  down(e) {
    if (this.busy || (e.button != null && e.button > 0)) return;
    const el = e.target.closest('.card');
    if (!el || !this.root.contains(el)) return;
    const ci = +el.dataset.i, p = this.order.indexOf(ci);
    const sx = e.clientX, sy = e.clientY;
    if (p !== 0) {
      const up = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) this.bringToFront(p); };
      el.addEventListener('pointerup', up, { once: true });
      return;
    }
    try { el.setPointerCapture(e.pointerId); } catch {}
    const st = { dx: 0, dy: 0, t: performance.now(), lx: sx, lt: performance.now(), vx: 0, moved: false };
    el.classList.add('dragging');
    const behind = this.order.slice(1).map(cj => this.els[cj]);
    behind.forEach(b => (b.style.transition = 'transform .12s linear'));
    const move = ev => {
      st.dx = ev.clientX - sx; st.dy = ev.clientY - sy;
      const now = performance.now();
      st.vx = (ev.clientX - st.lx) / Math.max(1, now - st.lt);
      st.lx = ev.clientX; st.lt = now;
      if (Math.abs(st.dx) > 5) st.moved = true;
      if (!st.moved) return;
      el.style.zIndex = 60;
      el.style.transform = `translate3d(${st.dx}px,${st.dy * 0.12 - Math.abs(st.dx) * 0.08}px,0) rotate(${st.dx * 0.045}deg)`;
      el.style.setProperty('--sx', (st.dx * 0.35).toFixed(1) + '%');
      const k = Math.min(1, Math.abs(st.dx) / 170);
      behind.forEach((b, j) => { b.style.transform = this.tf(j + 1 - k); b.style.setProperty('--shade', this.pose(j + 1 - k).shade.toFixed(3)); });
    };
    const end = ev => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      el.classList.remove('dragging');
      behind.forEach(b => (b.style.transition = ''));
      el.style.removeProperty('--sx');
      const quick = performance.now() - st.t < 450;
      const still = Math.hypot(st.dx, st.dy) < 10;
      if (ev.type === 'pointerup' && !st.moved && still && quick) { this.layout(); this.onOpen?.(this.cards[ci], el); return; }
      const fling = Math.abs(st.vx) > 0.5 && Math.abs(st.dx) > 24;
      if (ev.type === 'pointerup' && (Math.abs(st.dx) > 90 || fling)) this.toBack(Math.sign(st.dx || st.vx) || -1);
      else this.layout();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  key(e) {
    if (this.busy) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.onOpen?.(this.front, this.frontEl()); }
    else if (e.key === 'ArrowLeft') this.toBack(-1);
    else if (e.key === 'ArrowRight') this.toBack(1);
  }

  /* the top card flies off to one side and tucks in at the back */
  async toBack(dir = -1) {
    if (this.busy || this.order.length < 2) return;
    this.busy = true;
    const ci = this.order[0], el = this.els[ci];
    const w = this.root.clientWidth;
    const from = el.style.transform || this.tf(0);
    this.order = [...this.order.slice(1), ci];
    this.order.forEach((cj, p) => { if (cj !== ci) this.place(this.els[cj], p); });
    const back = this.order.length - 1, ob = this.pose(back);
    el.style.zIndex = 60;
    el.style.setProperty('--shade', ob.shade.toFixed(3));
    const ch = w / 1.586, clear = -(ch + SHOW * STEP + 14);
    await this.anim(el, [
      { transform: from },
      { transform: `translate3d(${dir * w * 0.5}px,${-ch * 0.5}px,0) rotate(${dir * 12}deg) scale(.97)`, offset: 0.36 },
      { transform: `translate3d(${dir * w * 0.16}px,${clear}px,0) rotate(${dir * 4}deg) scale(${ob.s})`, offset: 0.58 },
      { transform: this.tf(back) },
    ], 720, { mid: () => { el.style.zIndex = 40 - Math.min(back, 39); }, midAt: 0.6 });
    this.busy = false;
    this.layout(false);
  }

  /* pull the card at position p out over the top and put it in front */
  async bringToFront(p) {
    if (this.busy || p <= 0) return;
    this.busy = true;
    const ci = this.order[p], el = this.els[ci];
    const ch = this.root.clientWidth / 1.586;
    this.order = [ci, ...this.order.filter(x => x !== ci)];
    this.order.forEach((cj, q) => { if (cj !== ci) this.place(this.els[cj], q); });
    const from = el.style.transform;
    el.style.zIndex = 30;
    el.style.setProperty('--shade', '0');
    await this.anim(el, [
      { transform: from },
      { transform: `translate3d(0,${-(ch + SHOW * STEP + 14)}px,0) rotate(-2.5deg) scale(.985)`, offset: 0.5 },
      { transform: this.tf(0) },
    ], 680, { mid: () => { el.style.zIndex = 40; }, midAt: 0.52 });
    this.busy = false;
    this.layout(false);
  }

  /* split, riffle, square up in a new order */
  async shuffle() {
    if (this.busy || this.order.length < 2) return;
    this.busy = true;
    const w = this.root.clientWidth;
    let next = [...this.order];
    for (let tries = 0; tries < 5 && next.every((v, i) => v === this.order[i]); tries++) {
      for (let i = next.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [next[i], next[j]] = [next[j], next[i]]; }
    }
    if (next[0] === this.order[0] && next.length > 1) next.push(next.shift());
    const old = this.order;
    this.order = next;
    await Promise.all(old.map((ci, p) => {
      const el = this.els[ci], np = next.indexOf(ci), side = p % 2 ? 1 : -1;
      const spread = side * (w * 0.3 + (p >> 1) * 8);
      const o = this.pose(Math.min(p, SHOW));
      return this.anim(el, [
        { transform: el.style.transform || this.tf(p) },
        { transform: `translate3d(${spread}px,${o.y - 26 - p * 4}px,0) rotate(${side * (7 + p * 1.5)}deg) scale(${o.s * 0.94})`, offset: 0.4 },
        { transform: `translate3d(${spread * 0.25}px,${this.pose(np).y - 12}px,0) rotate(${side * 1.5}deg) scale(${this.pose(np).s})`, offset: 0.72 },
        { transform: this.tf(np) },
      ], 900, { delay: p * 28, mid: () => { el.style.zIndex = 40 - Math.min(np, 39); el.style.setProperty('--shade', this.pose(np).shade.toFixed(3)); }, midAt: 0.5 });
    }));
    this.busy = false;
    this.layout(false);
  }

  goTo(ci) {
    const p = this.order.indexOf(ci);
    if (p > 0) this.bringToFront(p);
  }
}
