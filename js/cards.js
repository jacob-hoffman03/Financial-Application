/* The cards in the wallet and what's printed on their faces. */
import { money, signed, pct, esc, signedInt } from './format.js?v=4.0.0';
import { spark } from './charts.js?v=4.0.0';
import { I } from './icons.js?v=4.0.0';
import { scoreBand } from './model.js?v=4.0.0';

const CREDIT_THEMES = ['titanium', 'midnight', 'rose', 'graphite'];
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* The wallet: one Gross & Net card, then every credit card. */
export function walletCards(M) {
  return [...(M.jobs.length ? [{ id: 'pay', kind: 'pay', theme: 'emerald', title: 'Gross & Net' }] : []), ...creditCards(M)];
}
/* the planners Home's dashboards open, by id */
export function moreCards(M) {
  return [
    { id: 'flow', kind: 'flow', theme: 'obsidian', title: 'Savings' },
    { id: 'pay', kind: 'pay', theme: 'emerald', title: 'Gross & Net' },
    { id: 'bills', kind: 'bills', theme: 'ember', title: 'Bills & Spending' },
    { id: 'credit', kind: 'creditAll', theme: 'titanium', title: 'Credit' },
  ];
}

/* each credit card, wrapped the way the panel expects one */
export const creditCards = M => M.cards.map((c, i) => ({ id: 'cc-' + slug(c.name), kind: 'credit', theme: CREDIT_THEMES[i % CREDIT_THEMES.length], title: c.name, card: c }));

/* tips this year, across every job (paid out on the check or kept in cash) */
export function tipsYtd(M) {
  let t = 0;
  for (const j of M.jobs) for (const s of j.actual || []) if (s.date.getFullYear() === M.year) t += s.tips || 0;
  return t;
}

const mark = `<span class="cf-logo" aria-hidden="true"><i></i><i></i><i></i></span>`;

export function face(card, M) {
  const top = (name, right = mark) => `<div class="cf-top"><span class="cf-name">${esc(name)}</span>${right}</div>`;
  const shown = M.months.filter(m => !m.future);
  switch (card.kind) {
    case 'flow': {
      const lefts = shown.map(m => (m.total > 0 ? m.total - M.billsMonthly : null));
      const A = M.accounts;
      return `<div class="cf">${top('Savings')}
        <div class="cf-spark">${spark(lefts, { bars: true, cls: 'cf-sp' })}</div>
        ${M.save
          ? `<div class="cf-mid"><div class="cf-label">Save every month</div>
        <div class="cf-value">${money(Math.max(0, M.save.safe))}</div>
        <div class="cf-sub"><span>${Math.round(M.save.rate * 100)}% of each paycheck</span><span>${A ? `${money(A.cash)} cash` : `up to ${money(M.save.more)}`}</span></div></div></div>`
          : `<div class="cf-mid"><div class="cf-label">Left over each month</div>
        <div class="cf-value">${signed(M.left.mid)}</div>
        <div class="cf-sub"><span>${money(M.sc.mid)} in</span><span>${money(M.billsMonthly)} out</span></div></div></div>`}`;
    }
    case 'pay': {
      const net = M.ytd.takeHome, gross = M.ytd.gross;
      return `<div class="cf">${top('Gross & Net · ' + M.year)}
        <div class="cf-spark">${spark(shown.map(m => m.total || null), { cls: 'cf-sp', bars: true })}</div>
        <div class="cf-mid cf-two"><div><div class="cf-label">Gross</div><div class="cf-value">${money(gross)}</div></div>
        <div><div class="cf-label">Net</div><div class="cf-value">${money(net)}</div></div></div>
        <div class="cf-sub"><span>${money(M.ytd.tax)} taxes</span><span>${money(tipsYtd(M))} tips</span><span>${M.jobs.length} job${M.jobs.length === 1 ? '' : 's'}</span></div></div>`;
    }
    case 'income': {
      const tips = tipsYtd(M);
      return `<div class="cf">${top('Income & Tips')}
        <div class="cf-spark">${spark(shown.map(m => m.total || null), { cls: 'cf-sp' })}</div>
        <div class="cf-mid"><div class="cf-label">Take-home this year</div>
        <div class="cf-value">${money(M.ytd.takeHome)}</div>
        <div class="cf-sub"><span>${money(tips)} in tips</span><span>${M.jobs.length} job${M.jobs.length === 1 ? '' : 's'}</span></div></div></div>`;
    }
    case 'bills': {
      const g = M.bills.groups.filter(x => !x.future).sort((a, b) => b.total - a.total).slice(0, 2);
      return `<div class="cf">${top('Bills & Spending')}
        <div class="cf-mid"><div class="cf-label">Bills every month${M.save ? ` · ${money(M.save.spend)} more on cards` : ''}</div>
        <div class="cf-value">${money(M.billsMonthly)}<small>/mo</small></div>
        <div class="cf-sub">${g.map(x => `<span>${esc(x.name)} ${money(x.total)}</span>`).join('')}</div></div></div>`;
    }
    case 'score': {
      const f = M.fico;
      return `<div class="cf">${top('Credit Score')}
        <div class="cf-spark">${spark(f.actual.map(x => x.score), { cls: 'cf-sp' })}</div>
        <div class="cf-mid"><div class="cf-label">${esc(scoreBand(f.last.score))}</div>
        <div class="cf-value">${f.last.score}</div>
        <div class="cf-sub"><span>${signedInt(f.delta)} last month</span><span>Next ${Math.round(f.forecast[0].low)}–${Math.round(f.forecast[0].high)}</span></div></div></div>`;
    }
    case 'accounts': {
      const A = M.accounts;
      return `<div class="cf">${top('Accounts')}
        <div class="cf-spark">${spark(A.series.slice(-12).map(m => m.total), { cls: 'cf-sp' })}</div>
        <div class="cf-mid"><div class="cf-label">Cash on hand · ${esc(A.last.label)}</div>
        <div class="cf-value">${money(A.cash)}</div>
        <div class="cf-sub"><span>${A.months != null ? A.months.toFixed(1) + ' mo of bills' : ''}</span>${A.loan ? `<span>Car loan ${money(A.loan.balance)}</span>` : ''}</div></div></div>`;
    }
    case 'creditAll': {
      const live = M.cards.filter(c => c.current), bal = live.reduce((a, c) => a + (c.current.balance || 0), 0);
      const lim = live.reduce((a, c) => a + (c.current.limit || 0), 0), f = M.fico.last;
      return `<div class="cf cf-credit">${top('Credit', `<span class="cf-nfc">${I.contactless}</span>`)}
        <div class="wchip" aria-hidden="true"></div>
        <div class="cf-mid"><div class="cf-label">${M.cards.length} card${M.cards.length === 1 ? '' : 's'} · balance</div>
        <div class="cf-value">${money(bal, true)}</div>
        <div class="cf-sub"><span>${lim ? pct(bal / lim, 1) + ' used' : ''}</span><span>${f ? `Score ${f.score} · ${esc(scoreBand(f.score))}` : ''}</span></div></div></div>`;
    }
    case 'credit': {
      const c = card.card, cur = c.current;
      const bal = cur ? cur.balance : 0;
      return `<div class="cf cf-credit">${top(c.name, `<span class="cf-nfc">${I.contactless}</span>`)}
        <div class="wchip" aria-hidden="true"></div>
        <div class="cf-mid"><div class="cf-label">${c.isNew ? 'New card · first statement' : 'Balance · ' + esc(cur.label)}</div>
        <div class="cf-value">${money(bal, true)}</div>
        <div class="cf-sub"><span>${cur ? pct(cur.util, cur.util > 0 && cur.util < 0.01 ? 2 : 1) + ' used' : ''}</span><span>${cur ? money(cur.limit) + ' limit' : ''}</span></div></div></div>`;
    }
  }
  return '';
}
