# Stack: Financial Application

A wallet for your money. Your finances live on cards in a leather wallet: swipe the top card to
shuffle it to the back, tap a peeking card to pull it forward, or open **Library** to see every card
at once, two to a row. Tap a card and it lifts out into its planner, in three tabs: **Past** (what
really happened), **Now** (where things stand) and **Ahead** (what to expect).

Built for iPhone: open it in Safari, **Share → Add to Home Screen**, and it runs full-screen like an
app. It reads your own **Google Sheet** planner, so when you update the sheet, Stack updates too.

**Live:** https://jacob-hoffman03.github.io/Financial-Application/

## The save plan

Home answers one question: how much can you save every month, and how. From your real numbers:

- **Safe to save** = your lowest month of take-home in the last six, minus bills, minus what goes on
  your credit cards beyond the bills they pay. Budgeting on your lowest month is the usual rule for
  tips and shift pay; a typical (median) month shows what a normal month adds.
- **The rule**: move that share of every paycheck the day it lands (shown for your next paydays),
  then sweep whatever came in above the lowest month at month end.
- **Where it goes, in order**: an emergency fund of six months of bills and spending (pay that
  swings needs more cushion), then extra on your highest-rate debt, while keeping cards paid in full.
- **Biggest lever**: card spending beyond bills, and whether it's rising.

It's checked against what your accounts really kept over the same months.

## The cards

| Card | Past | Now | Ahead |
|---|---|---|---|
| **Monthly Flow** | Plan vs what your accounts really kept, month by month | This month, savings goal, Low / Mid / High | 3, 6 or 12 months of left-over |
| **Income** | Take-home by month (paystubs plus cash deposits no paystub shows), year by year (W-2s, paystubs, bank deposits) | This month, next paydays, your real Low / Mid / High | 3, 6 or 12 months from your pay rhythm |
| **Bills** | What went on your cards, every month you have | Bills by group | Next 12 months of bills |
| **Credit Score** | FICO by month | Score, utilization, what moves it | Next six months |
| **Accounts** *(history sheet)* | Cash since your first statement, year by year, the car loan | Checking, savings, certificate, emergency fund | Cash ahead (your plan × what you really keep), loan payoff |
| **Each credit card** | Every statement, interest paid, paid-in-full streak | Balance and utilization | Next statements, planned or estimated |

Past charts have **6M · 1Y · 2Y · All** buttons, and Ahead charts **3M · 6M · 1Y**.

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
  `^` marks an estimate; `Total (X) Future Use` groups are ignored), `Net Bills`, and
  the per-job Low / Mid / High income rows.
- **Statements**: one block per card titled `Name Statement`, with `(G/0.35%)` for the utilization
  goal, then a row per statement: date, limit, purchases, payments, balance, available, %, FICO.
- **Paystubs**: one block per job, `Name (Role) Jan-Dec 2026`, with `H ($17/hr)` and
  `OT ($25.50/hr)` rates, then a row per paycheck. Take-home is the check plus the tips paid out:
  the gross-tips column when a job has one (a server's card tips), else the tips cell after the
  check. A `3x $236.30` cell beside a gross-tips column is read as a per-shift figure.
- **Goals** *(optional)*: `Goal | Target | Saved | Date` rows become extra goal cards.

An optional second sheet, the **history sheet**, adds years of past statements: tabs named
`History · …` (Credit cards, Bank accounts, Loans & certificates, Paystubs, Summary, Deposits), read
by their header row. It connects in Settings with its own copy of the bridge script.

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
npm run bump -- 1.4.0  # set the version on index.html and every module import (cache-busting)
npm run icons        # redraw icons/*.png
```

To test the parser against a private export of your own sheet without committing it:
`STACK_FIXTURE=/path/to/planner.json npm test`.
