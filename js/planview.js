/* Plan: what's ahead, on the Fuel app's Foods page (the tab joined under the middle button).
   Four tabs: the save plan, the next six months, next year, and what if a job goes away. */
import { money, esc } from './format.js?v=4.0.1';
import { nextView, whatifView } from './views.js?v=4.0.1';
import { savePlan } from './panel.js?v=4.0.1';

export function planTabs(M) {
  const n = M?.next ? M.next.year : new Date().getFullYear() + 1;
  return [['save', 'Save plan'], ['ahead', 'Ahead'], ['next', String(n)], ['whatif', 'What if']].filter(([id]) => (id !== 'save' || M.save) && (id !== 'next' || M.next));
}

function aheadHTML(M) {
  const O = M.outlook, spend = M.save?.spend || 0, rows = O.months.slice(1, 7);
  const hi = Math.max(1, ...rows.map(x => x.leftHi - spend));
  return `<div class="vhead"><h2>Next months</h2><span>Your pay rhythm, minus bills${spend ? ' and usual card spending' : ''}</span></div>
    <div class="rows">${rows.map(x => {
      const v = x.left - spend, lo = x.leftLo - spend, h = x.leftHi - spend;
      return `<div class="r"><span class="r-t"><b>${esc(x.label)} ${x.year}</b><span>${esc(`${money(x.income)} in${x.extra?.some(Boolean) ? ' · extra payday' : ''}`)}</span>
        <i class="ahead-bar"><i style="left:${Math.max(0, lo / hi) * 100}%;width:${Math.max(2, ((h - Math.max(0, lo)) / hi) * 100)}%"></i><b style="left:${Math.max(0, Math.min(1, v / hi)) * 100}%"></b></i></span>
        <span class="r-v"><b>${v >= 0 ? '+' : '−'}${money(Math.abs(v))}</b><small>to save</small></span></div>`;
    }).join('')}</div><p class="p-note">The bar is the likely range; the dot is what's expected.</p>`;
}

/* the page: tabs along the top like the Fuel app's, then the tab's planner */
export function planEl(M, tab, scenario) {
  const pt = planTabs(M);
  if (!pt.some(([id]) => id === tab)) tab = pt[0][0];
  let el;
  if (tab === 'save' || tab === 'ahead') {
    el = document.createElement('div');
    el.className = 'wl-view';
    el.innerHTML = tab === 'save' ? `<div class="vhead"><h2>Save plan</h2><span>How much you can save every month, and how</span></div>${savePlan(M)}` : aheadHTML(M);
  } else {
    el = tab === 'next' ? nextView(M) : whatifView(M, scenario);
    el.className = 'wl-view';
  }
  el.classList.add('wl');
  const tabs = document.createElement('div');
  tabs.className = 'segtabs plan-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = pt.map(([id, l]) => `<button type="button" role="tab" class="segtab${id === tab ? ' sel' : ''}" data-plan="${id}" aria-selected="${id === tab}">${esc(l)}</button>`).join('');
  return { tabs, el, tab };
}
