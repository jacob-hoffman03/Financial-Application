/* ============ APPEARANCE: LIGHT / DARK ============
   Taken from the Fuel app (Nutrition-Application, js/theme.js) so Wallet looks and switches the same way.
   Loaded in <head>, before the page draws, so a dark phone never flashes white. Settings ›
   Appearance picks Light (the default), Dark, or Auto (follows the iPhone's own setting, and
   switches live at sunset if the phone does). The choice is a device preference, kept in its
   own localStorage key, so restoring a backup on another phone doesn't change its look.

   How dark mode works: <html> gets class "dark" and color-scheme:dark. Every colour in
   styles.css that only works on white is written as light-dark(light, dark), so the light
   theme is byte-for-byte what it was and the cascade is untouched. The dark values come from
   walletDarkColor() below, the same rules for the stylesheet (tools/dark_css.js writes them) and
   for colours that JavaScript bakes into SVG and inline styles (tc()).

   The palette follows Apple's dark system colours: a black page, #1c1c1e cards, #2c2c2e
   fills, light-grey text. Vivid colours (the accent, green/yellow/red verdicts, meal
   oranges) stay as they are; dark "ink" text turns light, and pale tints turn deep. */
(function(root){
  "use strict";
  const KEY = "wallet.look";
  const LOOKS = ["light", "dark", "auto"];

  /* ---- colour maths ---- */
  function parse(c){
    c = String(c).trim().toLowerCase();
    let m = /^#([0-9a-f]{3,8})$/.exec(c);
    if(m){
      let h = m[1];
      if(h.length===3 || h.length===4) h = h.split("").map(x=>x+x).join("");
      if(h.length!==6 && h.length!==8) return null;
      const n = parseInt(h.slice(0,6), 16);
      return {r:(n>>16)&255, g:(n>>8)&255, b:n&255, a: h.length===8 ? parseInt(h.slice(6),16)/255 : 1, hex:true};
    }
    m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/.exec(c);
    if(m){
      let a = m[4]==null ? 1 : m[4].endsWith("%") ? parseFloat(m[4])/100 : parseFloat(m[4]);
      return {r:+m[1], g:+m[2], b:+m[3], a, hex:false};
    }
    if(c==="white") return {r:255,g:255,b:255,a:1,hex:true};
    if(c==="black") return {r:0,g:0,b:0,a:1,hex:true};
    return null;
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function rgb2hsl(r, g, b){
    r/=255; g/=255; b/=255;
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b), l = (mx+mn)/2;
    let h = 0, s = 0;
    if(mx!==mn){
      const d = mx-mn;
      s = l>0.5 ? d/(2-mx-mn) : d/(mx+mn);
      h = mx===r ? (g-b)/d + (g<b ? 6 : 0) : mx===g ? (b-r)/d + 2 : (r-g)/d + 4;
      h *= 60;
    }
    return {h, s, l};
  }
  function hsl2rgb(h, s, l){
    const k = n => (n + h/30) % 12, a = s*Math.min(l, 1-l);
    const f = n => l - a*Math.max(-1, Math.min(k(n)-3, 9-k(n), 1));
    return {r:Math.round(f(0)*255), g:Math.round(f(8)*255), b:Math.round(f(4)*255)};
  }
  /* piecewise-linear lookup, points sorted by x descending or ascending */
  function curve(pts, x){
    const p = pts.slice().sort((a,b)=>a[0]-b[0]);
    if(x<=p[0][0]) return p[0][1];
    for(let i=1;i<p.length;i++) if(x<=p[i][0]){ const [x0,y0]=p[i-1], [x1,y1]=p[i]; return y0+(y1-y0)*(x-x0)/(x1-x0); }
    return p[p.length-1][1];
  }
  /* neutral greys: surfaces (white card → #1c1c1e, light fills → #2c2c2e, hairlines → #3a3a3c) */
  const BG_GREY = [[1,.11],[.97,.155],[.94,.18],[.9,.21],[.85,.24],[.78,.29],[.65,.36],[.5,.42],[.35,.25],[.05,.23],[0,0]];
  /* neutral greys used as text and icons: ink → near white, muted → #98989f, faint → dim */
  const FG_GREY = [[.97,.3],[.85,.36],[.75,.42],[.6,.53],[.45,.63],[.3,.8],[.15,.9],[0,.95]];
  function grey(v, a, hex){
    const n = Math.round(clamp(v,0,1)*255), b = Math.min(255, n + (n<250 ? 2 : 0));
    return out(n, n, b, a, hex);
  }
  function out(r, g, b, a, hex){
    if(hex && a>=1) return "#"+[r,g,b].map(x=>x.toString(16).padStart(2,"0")).join("");
    return "rgba("+r+","+g+","+b+","+(+a.toFixed(3))+")";
  }
  /* role: "fg" (text, icons), "bg" (surfaces, borders), "art" (SVG fill/stroke), "shadow", "auto" */
  function walletDarkColor(c, role){
    const p = parse(c); if(!p) return c;
    const {r, g, b, a} = p;
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b), chroma = mx-mn;
    const L = (r+g+b)/765;
    const hsl = rgb2hsl(r, g, b);
    /* a grey, or nearly: very pale tints (#fef2f2) have little chroma but plenty of saturation */
    const neutral = chroma < 6 || (chroma < 16 && hsl.s < 0.3);
    /* relative luminance: how dark a colour reads, so a vivid green (#2fbf71) isn't taken for ink */
    const lin = x => { x /= 255; return x<=0.04045 ? x/12.92 : Math.pow((x+0.055)/1.055, 2.4); };
    const Y = 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b);
    role = role || "bg";
    if(role==="auto") role = neutral && L<0.5 ? "fg" : "bg";
    if(role==="page") return neutral ? out(0,0,0,a,p.hex) : c; /* the page itself: black, as on iOS */
    if(a===0) return neutral && L>0.9 ? out(28,28,30,0,false) : c; /* clear white in fades → clear dark */
    if(role==="shadow"){
      if(neutral && L>0.95 && a>=0.5) return grey(.11, a, p.hex); /* a white ring around a badge = the card */
      return c;
    }
    if(neutral){
      const white = L>0.97;
      if(role==="fg") return white ? c : grey(curve(FG_GREY, L), a, p.hex);
      if(role==="art"){
        if(white) return c;
        return grey(L>0.8 ? curve(BG_GREY, L) : curve(FG_GREY, L), a, p.hex);
      }
      /* bg */
      if(white && a<0.5) return c;                    /* see-through white on a coloured card */
      if(L<0.2 && a<0.3) return out(255,255,255, Math.min(0.3, +(a*1.5).toFixed(3)), false); /* faint dark wash or hairline → faint light one */
      if(L<0.2 && a<1) return c;                      /* scrims */
      if(L<0.05) return c;                            /* true black (photos) stays */
      if(L>0.35 && L<0.65 && a<0.5) return out(r, g, b, Math.min(0.5, +(a*2).toFixed(3)), false); /* Apple's grey fills: same grey, twice as strong (as iOS does) */
      return grey(curve(BG_GREY, L), a, p.hex);
    }
    /* dark coloured text ("ink" greens, reds, browns) turns light in the same hue */
    if(role==="fg" || role==="art"){
      if(hsl.l<0.5 && Y<0.17){ const o = hsl2rgb(hsl.h, clamp(hsl.s, .55, .75), .6); return out(o.r, o.g, o.b, a, p.hex); }
      if(role==="fg") return c;
    }
    /* bg / art, chromatic: pale tints turn deep, vivid colours stay */
    if(hsl.l>=0.85 && a>=0.5){ const o = hsl2rgb(hsl.h, Math.min(hsl.s, .45), .13 + (1-hsl.l)*.5); return out(o.r, o.g, o.b, a, p.hex); }
    return c;
  }

  /* ---- your theme colour on black (2026.12.05-a) ----
     A theme colour picked against white (a dark cyan, a navy, a deep green) sinks into a black page.
     As text, icons and lines it gets lighter in the same hue until it reads: relative luminance
     0.26 is about 5:1 on a #1c1c1e card and 4:1 on a #2c2c2e fill. As a fill behind white text it
     only lifts far enough to stand off the card (0.13, about 3:1), so the white text on it still
     reads at 5:1 or better. A colour that already reads is left exactly as it is. */
  function relLum(r, g, b){
    const lin = x => { x /= 255; return x<=0.04045 ? x/12.92 : Math.pow((x+0.055)/1.055, 2.4); };
    return 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b);
  }
  function liftTo(c, Y){
    const p = parse(c); if(!p) return c;
    if(relLum(p.r, p.g, p.b) >= Y) return out(p.r, p.g, p.b, 1, true);
    const hsl = rgb2hsl(p.r, p.g, p.b);
    for(let l = hsl.l; l <= 0.97; l += 0.005){
      const o = hsl2rgb(hsl.h, hsl.s, l);
      if(relLum(o.r, o.g, o.b) >= Y) return out(o.r, o.g, o.b, 1, true);
    }
    return "#f2f2f7";
  }
  function walletAccentDark(c){ return {ink: liftTo(c, 0.26), fill: liftTo(c, 0.13)}; }

  /* ---- the setting ---- */
  const mq = root.matchMedia ? root.matchMedia("(prefers-color-scheme: dark)") : null;
  /* Wallet 3 kept {mode, accent} under "stack.look": carry the mode over once */
  try{
    const old = root.localStorage && root.localStorage.getItem("stack.look");
    if(old && root.localStorage.getItem(KEY)==null){ const o = JSON.parse(old)||{}; if(LOOKS.indexOf(o.mode)>=0) root.localStorage.setItem(KEY, o.mode); }
  }catch(e){}
  function getLook(){ let v = null; try{ v = root.localStorage.getItem(KEY); }catch(e){} return LOOKS.indexOf(v)>=0 ? v : "light"; }
  function isDark(){ const v = getLook(); return v==="dark" || (v==="auto" && !!(mq && mq.matches)); }
  const subs = [];
  function apply(){
    const d = isDark(), el = root.document && root.document.documentElement;
    if(el){ el.classList.toggle("dark", d); el.style.colorScheme = d ? "dark" : "light"; }
    const m = root.document && root.document.querySelector('meta[name="color-scheme"]');
    if(m) m.setAttribute("content", d ? "dark" : "light");
    return d;
  }
  function setLook(v){
    if(LOOKS.indexOf(v)<0) v = "light";
    try{ root.localStorage.setItem(KEY, v); }catch(e){}
    const before = root.document.documentElement.classList.contains("dark");
    const d = apply();
    if(d!==before) subs.forEach(fn=>{ try{ fn(d); }catch(e){} });
  }
  /* "colour for the current look": JS that bakes colours into SVG or inline styles calls this.
     A switch repaints the page (onLookChange in app.js), so baked colours never go stale. */
  function tc(c, role){ return isDark() ? walletDarkColor(c, role || "fg") : c; }

  if(mq){
    const on = ()=>{ if(getLook()!=="auto") return; const before = root.document.documentElement.classList.contains("dark"), d = apply(); if(d!==before) subs.forEach(fn=>{ try{ fn(d); }catch(e){} }); };
    if(mq.addEventListener) mq.addEventListener("change", on); else if(mq.addListener) mq.addListener(on);
  }
  root.walletDarkColor = walletDarkColor;
  root.walletAccentDark = walletAccentDark;
  root.walletLook = {get:getLook, set:setLook, isDark, apply, onChange:fn=>subs.push(fn), LOOKS};
  root.tc = tc;
  if(root.document) apply();
})(typeof window!=="undefined" ? window : globalThis);
if(typeof module!=="undefined" && module.exports) module.exports = { walletDarkColor: globalThis.walletDarkColor || (typeof window!=="undefined" && window.walletDarkColor),
  walletAccentDark: globalThis.walletAccentDark || (typeof window!=="undefined" && window.walletAccentDark) };

/* ============ FULL-SCREEN HEIGHT ON THE HOME SCREEN (2026.12.08-a) ============
   Opened from the iPhone home screen, iOS sometimes reports 100dvh short (after the keyboard, a
   rotation or coming back from the background) and the app stopped above the bottom of the
   screen: the tab bar floated up over the page with a black strip under it. A home-screen app
   always fills the whole screen, so there the height is taken from the screen itself and kept
   in --app-h; styles.css sizes html, body and #app with it. In Safari it's left to 100dvh. */
(function(){
  "use strict";
  if(typeof window === "undefined" || typeof document === "undefined") return;   /* tests load this file in Node */
  const standalone = navigator.standalone === true ||
    (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  if(!standalone || !window.screen) return;
  const root = document.documentElement;
  function fit(){
    const s = window.screen, long = Math.max(s.width, s.height), short = Math.min(s.width, s.height);
    if(!(long > 0) || short > 500) return;               /* phones only: an iPad app can share the screen */
    const portrait = window.matchMedia ? window.matchMedia("(orientation: portrait)").matches : window.innerWidth <= short + 1;
    const h = portrait ? long : short;
    /* never shorter than what the browser itself reports (other devices, split view) */
    root.style.setProperty("--app-h", Math.max(h, window.innerHeight || 0) + "px");
  }
  fit();
  ["resize", "orientationchange", "pageshow", "focusout"].forEach(e => window.addEventListener(e, () => setTimeout(fit, 60)));
  document.addEventListener("visibilitychange", () => { if(!document.hidden) setTimeout(fit, 60); });
})();
