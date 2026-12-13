/* Profile and Settings, laid out like the Fuel app's: you on the accent card, your goal, the data
   Wallet reads, tools and exports; Settings for your name, theme colour, Light / Dark / Auto and data. */
import { money, short, esc } from './format.js?v=4.0.1';
import { THEMES, IC, uiCap, uiFacts } from './ui.js?v=4.0.1';

const srow = (attrs, icon, label, val = '', o = {}) => `<button class="srow${o.danger ? ' danger' : ''}" type="button" ${attrs}><span class="sleft"><span class="sicon${o.danger ? ' red' : ''}">${icon}</span>${esc(label)}</span><span class="sval">${val ? `<b style="color:var(--ink)">${esc(val)}</b>` : ''}<span class="chev2">›</span></span></button>`;

export function profileHTML(M, R, o) {
  const name = o.name || 'You', initial = name.trim().charAt(0).toUpperCase() || '•';
  const n = R.done.length, hits = R.done.filter(x => x.medals.goal).length;
  const fromSheet = M.saveMonthly > 0;
  const live = o.source === 'sheet';
  const checksOk = M.checks.ok === M.checks.total;
  return `<div class="pf-head">
      <div class="pf-id">
        <button class="pf-avatar" type="button" data-go="settings" aria-label="Your name and look"><span>${esc(initial)}</span></button>
        <div class="pf-idtx"><b>${esc(name)}</b><span class="pf-sub">${live ? `Synced ${esc(o.syncedAgo)}` : 'Demo data'}${R.avgScore != null ? ` · average score ${R.avgScore}` : ''}</span></div>
      </div>
      <button class="pf-reorder" type="button" data-go="settings" aria-label="Settings">${IC.gear}</button>
    </div>
    <div id="profPanels">
      <div class="punit" data-pid="goals">
        <div class="pfsec">Your goal</div>
        <button class="pfhero" type="button" data-info="goal">
          <span class="pfhero-chev">›</span>
          <span class="pfhero-lbl">Save monthly · ${R.year}</span>
          <span class="pfhero-num"><b>${money(R.goal)}</b><span> a month</span></span>
          <span class="pfhero-sub">${fromSheet ? 'Your sheet’s savings goal' : 'Your save plan’s safe amount'}${n ? `. ${hits} of ${n} months hit it.` : '.'}</span>
          <span class="pfhero-macros">
            <span class="pfhero-m"><b>${R.avgScore ?? '–'}</b> avg score</span>
            <span class="pfhero-m"><b>${esc(short(R.ytdSaved))}</b> saved</span>
            <span class="pfhero-m"><b>${esc(short(M.ytd.takeHome))}</b> take-home</span>
          </span>
        </button>
      </div>
      <div class="punit" data-pid="body">
        <div class="pfsec">Linked data</div>
        <div class="card pf-body nosign" role="button" tabindex="0" data-connect aria-label="Google Sheet: ${live ? 'connected' : 'not connected'}">
          <div class="pf-bodytop"><span class="sicon sm">${IC.sheet}</span><span class="pf-bodytx"><b>Google Sheet</b><span>${live ? `${esc(o.title)} · synced ${esc(o.syncedAgo)}` : 'Not connected · showing demo data'}</span></span><span class="chev2">›</span></div>
          <div class="pf-metrics">
            <div class="pf-met"><b>${M.checks.ok}/${M.checks.total}</b><span>Totals match</span></div>
            <div class="pf-met"><b>${M.jobs.length}</b><span>Job${M.jobs.length === 1 ? '' : 's'}</span></div>
            <div class="pf-met"><b>${M.cards.length}</b><span>Card${M.cards.length === 1 ? '' : 's'}</span></div>
          </div>
          <div class="pf-match ${o.histError ? 'warn' : o.hist ? 'good' : ''}"><i class="bm-dot"></i>${esc(o.histError ? `History sheet: ${o.histError}` : o.hist ? 'History sheet linked: saved is what your accounts kept' : 'Add the history sheet for what your accounts really kept')}</div>
        </div>
      </div>
      <div class="punit" data-pid="tools">
        <div class="pfsec">Tools</div>
        <div class="card slim">
          ${srow('data-wallet', IC.wallet, 'Wallet', `${M.cards.length + (M.jobs.length ? 1 : 0)} cards`)}
          ${srow('data-go="progress"', IC.trend, 'Progress', R.avgScore != null ? `avg ${R.avgScore}` : '')}
          ${srow('data-go="foods"', IC.chart, 'Plan', M.save ? `${money(Math.max(0, M.save.safe))}/mo` : '')}
          ${live ? srow('data-sync', IC.sync, o.busy ? 'Syncing…' : 'Sync now', '') : ''}
          ${srow('data-info="check"', IC.check, 'Sheet check', checksOk ? 'all match' : `${M.checks.total - M.checks.ok} to look at`)}
        </div>
      </div>
      <div class="punit" data-pid="exports">
        <div class="pfsec">Exports</div>
        <div class="card slim">
          ${srow('data-export="months"', IC.down, 'Monthly scores (CSV)', `${n} months`)}
          ${srow('data-export="sheet"', IC.down, 'Everything Wallet read (JSON)', '')}
        </div>
      </div>
    </div>
    <div class="card slim" style="margin:22px 0 12px">
      ${srow('data-go="settings"', IC.gear, 'Settings')}
    </div>
    <div class="ver">Wallet ${esc(o.version)}</div>`;
}

export function settingsHTML(o) {
  const looks = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']];
  return `<div class="slabel">Profile</div>
    <div class="card" style="margin-top:6px">
      <div class="pmeta" style="margin-bottom:2px"><input class="sname" id="sName" placeholder="Your name" autocomplete="off" autocapitalize="words" maxlength="40" value="${esc(o.name || '')}" aria-label="Your name"></div>
      <div class="flabel" style="margin:14px 0 8px">App theme</div>
      <div class="themerow" id="themeRow">${THEMES.map(c => `<button type="button" class="themepick${c === o.theme ? ' sel' : ''}" data-c="${c}" style="background:${c}" aria-label="Theme colour ${c}" aria-pressed="${c === o.theme}"></button>`).join('')}<label class="themepick custom${THEMES.includes(o.theme) ? '' : ' sel'}" aria-label="Custom theme colour"><input type="color" id="themeCustom" value="${esc(o.theme)}"></label></div>
      <div class="cfrow" style="margin-top:14px"><span>Appearance</span><span class="chips" style="margin:0" role="radiogroup" aria-label="Appearance">${looks.map(([k, l]) => `<button class="chip${o.look === k ? ' sel' : ''}" type="button" data-look="${k}" role="radio" aria-checked="${o.look === k}">${l}</button>`).join('')}</span></div>
    </div>
    <div class="snote">Auto follows your iPhone's Light or Dark setting.</div>
    <div class="slabel">Linked data</div>
    <div class="card slim" style="margin-top:6px">
      ${srow('data-connect', IC.sheet, 'Google Sheet', o.source === 'sheet' ? 'Connected' : 'Demo')}
      ${o.source === 'sheet' ? srow('data-sync', IC.sync, 'Sync now', '') : ''}
      ${o.conf ? srow('data-disconnect', IC.plug, 'Disconnect', '', { danger: true }) : ''}
    </div>
    <div class="snote">Wallet reads your sheet when you open it, and when you tap Sync.</div>
    <div class="slabel">Data &amp; privacy</div>
    <div class="card slim" style="margin-top:6px">
      ${srow('data-export="months"', IC.down, 'Export monthly scores', 'CSV')}
      ${srow('data-export="sheet"', IC.down, 'Export everything Wallet read', 'JSON')}
    </div>
    <div class="privline">${IC.lock}Your link, key and numbers stay on this phone</div>
    <div class="ver">Wallet ${esc(o.version)}</div>`;
}

export function connectHTML(o) {
  const c = o.conf || {};
  return `<p class="st-status">${o.source === 'sheet'
      ? `${IC.check}<span>Connected to <b>${esc(o.title)}</b> · synced ${esc(o.syncedAgo)}</span>`
      : `${IC.info}<span>Showing demo data. Connect your planner to see your own.</span>`}</p>
    ${o.error ? `<p class="st-err">${IC.info}<span>${esc(o.error)}</span></p>` : ''}
    <label class="field"><span>Web app URL</span><input id="fUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(c.url || '')}"></label>
    <label class="field"><span>Key</span><input id="fKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="The KEY you set in the script" value="${esc(c.key || '')}"></label>
    <div class="st-sec">History sheet <em>optional</em></div>
    <p class="st-fine">Past statements and paystubs (a second sheet with “History” tabs and its own bridge script). Wallet uses them for longer trends, what you really saved each month, your accounts and the car loan.</p>
    ${o.histError ? `<p class="st-err">${IC.info}<span>${esc(o.histError)}</span></p>` : o.histSummary ? `<p class="st-status">${IC.check}<span>History: ${esc(o.histSummary)}</span></p>` : ''}
    <label class="field"><span>History web app URL</span><input id="fUrl2" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(c.url2 || '')}"></label>
    <label class="field"><span>History key</span><input id="fKey2" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="The KEY in the history sheet’s script" value="${esc(c.key2 || '')}"></label>
    <button class="bigbtn" id="fGo" type="button">${o.conf ? 'Save & sync' : 'Connect'}</button>
    ${o.conf ? `<button class="ghostbtn" id="fOff" type="button">Disconnect &amp; show demo</button>` : ''}
    <div class="st-sec">How to connect</div>
    <ol class="steps">
      <li>On a computer, open your planner in Google Sheets → <b>Extensions → Apps Script</b>.</li>
      <li>Replace the code with Wallet’s bridge script <button class="link" id="fCopy" type="button">${IC.copy}Copy script</button> and change <code>KEY</code> to a passphrase only you know.</li>
      <li><b>Deploy → New deployment → Web app</b>. Execute as <b>Me</b>, who has access <b>Anyone</b>. Deploy and allow access.</li>
      <li>Copy the <b>Web app URL</b> (ends in <code>/exec</code>) and paste it here with your key.</li>
    </ol>
    <p class="st-fine">The script only reads your sheet. Your link, key and numbers stay on this phone, never in the app’s code or its GitHub repository.</p>`;
}

export function goalInfo(M, R) {
  return uiCap(`Your goal is ${money(R.goal)} a month. Every finished month is scored against it.`)
    + uiFacts([
      { t: M.saveMonthly > 0 ? 'From your sheet' : 'From your save plan', s: M.saveMonthly > 0 ? 'The savings goal in your planner sheet. Change it there and Wallet follows.' : 'Your sheet has no savings goal, so Wallet uses the save plan’s safe amount: your lowest month of pay in the last six, minus bills and usual spending.' },
      M.save ? { t: `Safe to save: ${money(Math.max(0, M.save.safe))} a month`, s: `About ${Math.round(M.save.rate * 100)}% of each paycheck, moved the day it lands. See Plan › Save plan.` } : null,
    ].filter(Boolean));
}
export function checkInfo(M) {
  const bad = M.checks.issues || [];
  return uiCap(`Wallet adds up your rows itself and compares them with every total your sheets print. ${M.checks.ok} of ${M.checks.total} match.`)
    + (bad.length ? uiFacts(bad.slice(0, 12).map(c => ({ t: `${c.tab}: ${c.label}`, s: `Sheet ${c.sheet}, Wallet ${c.app}${c.note ? `. ${c.note}` : ''}` }))) : uiFacts([{ t: 'Everything adds up', s: 'Bills, paystubs, running totals, card balances, shift totals and bank balances all agree with your sheets.' }]));
}
