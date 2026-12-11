# Stack: Financial Application

A wallet for your money. Your finances live on cards in a leather wallet: swipe the top card to
shuffle it to the back, tap a peeking card to pull it forward, or hit **Shuffle**. Tap the front
card and it lifts out into its planner: charts, goals and forecasts for that card.

Built for iPhone: open it in Safari, **Share → Add to Home Screen**, and it runs full-screen like an
app. It reads your own **Google Sheet** planner, so when you update the sheet, Stack updates too.

**Live:** https://jacob-hoffman03.github.io/Financial-Application/

## The cards

| Card | Overview | Goals | Forecast |
|---|---|---|---|
| **Monthly Flow** | What's left after bills, month by month | Save rate, emergency fund, future plans | Next 12 months at Low / Mid / High |
| **Income** | Take-home by job, paycheck ranges, where gross goes | Reach your Mid month | Next 12 months, upcoming paydays |
| **Bills** | Monthly bills by group, what pays for each | Bills under half of take-home | Next 12 months with your "Future Use" plans |
| **Credit Score** | FICO by month against the band | Reach 800 | Next six months |
| **Each credit card** | Purchases by statement, utilization | Utilization goal, paid-in-full streak | Next statement |

Every chart follows the same style as the Health heart-rate chart in the nutrition app: one color
per chart, faint gridlines, range capsules with a dot for the average, hollow marks for anything
projected, and tap any column for a one-line readout.

Until a sheet is connected it shows made-up demo data, so the app never looks empty.

## Connect your Google Sheet

Stack reads the planner through a tiny read-only Apps Script that you add to the spreadsheet. On a
computer:

1. Open the planner in Google Sheets → **Extensions → Apps Script**.
2. Replace the code with [`apps-script/Code.gs`](apps-script/Code.gs) (Settings in the app has a
   **Copy script** button), and change `KEY` to a long passphrase only you know.
3. **Deploy → New deployment → Web app.** Execute as **Me**, access **Anyone**. Deploy and allow
   access.
4. Copy the **Web app URL** (ends in `/exec`). On your phone, open Stack → Settings, paste the URL
   and your key → **Connect**.

Stack syncs when you open it (or tap the sync button). After you edit the script later, use
**Deploy → Manage deployments → Edit → New version** so the link keeps working.

### What the sheet should look like

Stack finds tabs by name and reads the rows the way your planner lays them out:

- **Bills**: groups of bills (`Total (Car)` rows, items with an amount and the card that pays them,
  `^` marks an estimate), `Total (X) Future Use` for a plan you haven't started, `Net Bills`, and
  the per-job Low / Mid / High income rows.
- **Statements**: one block per card titled `Name Statement`, with `(G/0.35%)` for the utilization
  goal, then a row per statement: date, limit, purchases, payments, balance, available, %, FICO.
- **Paystubs**: one block per job, `Name (Role) Jan-Dec 2026`, with `H ($17/hr)` and
  `OT ($25.50/hr)` rates, then a row per paycheck.
- **Goals** *(optional)*: `Goal | Target | Saved | Date` rows become extra goal cards.

Blank or merged cells, extra tabs and tab order don't matter.

## Privacy

- This repository holds **no personal data**: only the app, the bridge script, and demo numbers
  that are invented.
- Your web app link, key and the last copy of your sheet are stored **only on your phone**
  (browser storage). Settings → **Disconnect** erases them.
- The page can only talk to Google's Apps Script domain (enforced by its Content Security Policy).
  No analytics, no third-party scripts.
- The script only reads. Anyone without both the link and the key gets nothing back.

## Develop

No build step: plain HTML, CSS and JavaScript modules.

```bash
npm run serve        # http://localhost:5173
npm test             # parser and model tests on the demo data
npm run icons        # redraw icons/*.png
```

To test the parser against a private export of your own sheet without committing it:
`STACK_FIXTURE=/path/to/planner.json npm test`.
