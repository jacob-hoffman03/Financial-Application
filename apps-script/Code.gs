/**
 * Wallet: Google Sheet bridge (read-only)
 *
 * Lets the Wallet app on your phone read this spreadsheet. It only reads: nothing here changes
 * your sheet. Only someone who knows both the web app link and your KEY gets an answer.
 *
 * Set up (about 3 minutes, on a computer):
 *  1. In your planner spreadsheet: Extensions → Apps Script.
 *  2. Replace everything in Code.gs with this file.
 *  3. Change KEY below to a long passphrase only you know (letters, numbers, dashes).
 *  4. Deploy → New deployment → gear → Web app.
 *       Execute as: Me
 *       Who has access: Anyone
 *     Deploy, then allow access when Google asks (it's your own script).
 *  5. Copy the Web app URL (it ends in /exec).
 *  6. In Wallet: Profile → Google Sheet → paste the URL and your KEY → Connect.
 *
 * After editing this script later, use Deploy → Manage deployments → edit → Version: New version,
 * so the same link keeps working.
 */
const KEY = 'CHANGE-ME-to-a-long-passphrase';

/* Optional: if this script wasn't opened from the planner's Extensions menu, paste the sheet's ID
   here (the part of its address between /d/ and /edit). Leave it '' to use the sheet it's in. */
const SHEET_ID = '';

function doPost(e) {
  var body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  return reply_(read_(body.key));
}

/* Opening the link in a browser just says it's running; it never returns your numbers. */
function doGet() {
  return reply_({ ok: false, error: 'Wallet bridge is running. Open it from the Wallet app.' });
}

function read_(key) {
  if (!KEY || KEY === 'CHANGE-ME-to-a-long-passphrase') return { ok: false, error: 'Set KEY in the Apps Script first, then deploy a new version.' };
  if (String(key || '') !== KEY) { Utilities.sleep(700); return { ok: false, error: 'That key doesn’t match the one in the Apps Script.' }; }
  var ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
  var sheets = ss.getSheets()
    .filter(function (s) { return !s.isSheetHidden(); })
    .map(function (s) { return { name: s.getName(), values: s.getDataRange().getDisplayValues() }; });
  return { ok: true, v: 1, title: ss.getName(), at: new Date().toISOString(), sheets: sheets };
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
