/* The cards in the wallet and what's printed on their faces. */
import { money, signed, pct, esc, signedInt } from './format.js?v=1.5.0';
import { spark } from './charts.js?v=1.5.0';
import { I } from './icons.js?v=1.5.0';
import { scoreBand } from './model.js?v=1.5.0';

const CREDIT_THEMES = ['titanium', 'midnight', 'rose', 'graphite'];
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function walletCards(M) {
  const out = [{ id: 'flow', kind: 'flow', theme: 'obsidian', title: M.save ? 'Save Plan' : 'Monthly Flow' }];
  if (M.jobs.length) out.push({ id: 'income', kind: 'income', theme: 'emerald', title: 'Income' });
  if (M.bills.groups.length) out.push({ id: 'bills', kind: 'bills', theme: 'ember', title: 'Bills' });
  if (M.fico.last) out.push({ id: 'score', kind: 'score', theme: 'aurora', title: 'Credit Score' });
  if (M.accounts) out.push({ id: 'accounts', kind: 'accounts', theme: 'lagoon', title: 'Accounts' });
  M.cards.forEach((c, i) => out.push({ id: 'cc-' + slug(c.name), kind: 'credit', theme: CREDIT_THEMES[i % CREDIT_THEMES.length], title: c.name, card: c }));
  return out;
}

const mark = `<span class="cf-logo" aria-hidden="true"><i></i><i></i><i></i></span>`;

export function face(card, M) {
  const top = (name, right = mark) => `<div class="cf-top"><span class="cf-name">${esc(name)}</span>${right}</div>`;
  const shown = M.months.filter(m => !m.future);
  switch (card.kind) {
    case 'flow': {
      const lefts = shown.map(m => (m.total > 0 ? m.total - M.billsMonthly : null));
      return `<div class="cf">${top(M.save ? 'Save Plan' : 'Monthly Flow')}
        <div class="cf-spark">${spark(lefts, { bars: true, cls: 'cf-sp' })}</div>
        ${M.save
          ? `<div class="cf-mid"><div class="cf-label">Save every month</div>
        <div class="cf-value">${money(Math.max(0, M.save.safe))}</div>
        <div class="cf-sub"><span>${Math.round(M.save.rate * 100)}% of each paycheck</span><span>up to ${money(M.save.more)}</span></div></div></div>`
          : `<div class="cf-mid"><div class="cf-label">Left over each month</div>
        <div class="cf-value">${signed(M.left.mid)}</div>
        <div class="cf-sub"><span>${money(M.sc.mid)} in</span><span>${money(M.billsMonthly)} out</span></div></div></div>`}`;
    }
    case 'income': {
      return `<div class="cf">${top('Income ' + M.year)}
        <div class="cf-spark">${spark(shown.map(m => m.total || null), { cls: 'cf-sp' })}</div>
        <div class="cf-mid"><div class="cf-label">Take-home this year</div>
        <div class="cf-value">${money(M.ytd.takeHome)}</div>
        <div class="cf-sub"><span>${money(M.ytd.gross)} gross</span><span>${M.jobs.length} job${M.jobs.length === 1 ? '' : 's'}</span></div></div></div>`;
    }
    case 'bills': {
      const g = M.bills.groups.filter(x => !x.future).sort((a, b) => b.total - a.total).slice(0, 2);
      return `<div class="cf">${top('Bills')}
        <div class="cf-mid"><div class="cf-label">Every month</div>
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
    case 'credit': {
      const c = card.card, cur = c.current;
      const bal = cur ? cur.balance : 0;
      return `<div class="cf cf-credit">${top(c.name, `<span class="cf-nfc">${I.contactless}</span>`)}
        <div class="chip" aria-hidden="true"></div>
        <div class="cf-mid"><div class="cf-label">${c.isNew ? 'New card · first statement' : 'Balance · ' + esc(cur.label)}</div>
        <div class="cf-value">${money(bal, true)}</div>
        <div class="cf-sub"><span>${cur ? pct(cur.util, cur.util > 0 && cur.util < 0.01 ? 2 : 1) + ' used' : ''}</span><span>${cur ? money(cur.limit) + ' limit' : ''}</span></div></div></div>`;
    }
  }
  return '';
}
