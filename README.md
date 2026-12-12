# Stack: Financial Application

A savings HUD for your money. **Home** is one thing: how much you've saved this month, drawn as
rings the way a calorie tracker draws a day, with small panels for what feeds it (pay, tips,
spending, your next move). Your cards live in the **Wallet**: swipe the top card to shuffle it,
tap one and it lifts out into its planner, in three tabs: **Past**, **Now** and **Ahead**.

Built for iPhone: open it in Safari, **Share → Add to Home Screen**, and it runs full-screen like an
app. It reads your own **Google Sheet** planner, so when you update the sheet, Stack updates too.

**Live:** https://jacob-hoffman03.github.io/Financial-Application/

## Five buttons

The bar at the bottom:

| Button | What it does |
|---|---|
| **Home** | Savings only: three rings (this month's saves against the goal, the year, and your emergency fund or spending room), `Goal − Saved = Left`, panels for pay, tips, spending and your next move, this month's moves and your latest entries |
| **Wallet** | The cards, combined into four: **Savings** (save plan + accounts), **Income & Tips**, **Bills & Spending**, **Credit** (score + every card) |
| **+** | Log a save, cash tips or spending. Kept only on your phone; it fills the rings |
| **Plan** | Save plan · this year 1:1 · next year · what if |
| **Profile** | Credit score, take-home, pay per hour, tips, taxes, your jobs and shifts, your log (export CSV, delete), the Google Sheet connection |

### This year, 1:1

- **Where every dollar went**: cash on January 1 + pay deposited + cash and checks + other deposits
  − money out + certificate dividends = cash now, from the bank statements, month by month.
  Transfers between your own accounts are left out. Large deposits that aren't pay are listed so you
  can say what they were.
- **Income**: gross, each of the five taxes, net checks, tips, hours and take-home per hour for
  every job, next to the Low / Mid / High your sheet uses.
- **Shift log** *(a "Shift Review" tab)*: sales, tips on your sales, tips per shift by month and
  weekday, how much of those tips reaches your paystub, what you sold, and voids + removals against
  your hold.
- **What you owe / what you have**: loan, every card with APR and minimum due, checking, savings,
  certificate, fees and dividends, and net worth.
- **Sheet check**: Stack adds up your rows itself and compares with every total your sheets print
  (bills, paystubs, running totals, card balances rolling forward, shift totals, bank balances,
  yearly summaries). Anything that doesn't match is listed first.

### Next year

Paydays counted on the calendar (every 14 days gives a few months with three), your typical
paycheck from each job, cash deposits at their recent average, bills and card spending at today's
level. If the shift log marks months slow or heavy, tips are scaled by what those months really
did this year. It shows what you can save each month with a likely range, cash at the end of each
month, when a certificate unlocks, when the emergency fund is full, and where the car loan stands
in December. When the calendar passes the sheet's year, the plan is for the year you're in.

### What if you lose a job

One view per job, plus losing all of them: what still comes in, how short a month runs, and how long
your cash lasts (counting what's locked in a certificate separately). It estimates unemployment
with the state's formula. California: highest-paid quarter ÷ 26, $40 to $450 a week for up to 26
weeks; when you keep a part-time job, the first $25 or 25% of those wages isn't counted and the
rest comes off the benefit ([EDD](https://edd.ca.gov/en/Unemployment/FAQ_-_Reporting_Work_and_Wages)).
It's an estimate: the EDD decides the real amount. Then what closes the gap: the spending level
that breaks even, extra hours at the job you keep, and the first week's steps.

## The save plan

**Plan → Save plan** answers one question: how much can you save every month, and how. From your real numbers:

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

Each wallet card stacks the planners below it: **Savings** = Save Plan + Accounts, **Income & Tips** =
Income plus a Tips section, **Bills & Spending** = Bills, **Credit** = Credit Score + each credit card.

| Planner | Past | Now | Ahead |
|---|---|---|---|
| **Save Plan** | Plan vs what your accounts really kept, month by month | This month, savings goal, Low / Mid / High | 3, 6 or 12 months of left-over |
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
- **Shift Review** *(optional)*: found by its header row (`Date`, a `…Tips` column, `Voids`). A title
  like `Name (Role) Jan-Dec 2026`, an optional `Leak 5% Hold`, a row per scheduled shift with what
  you sold by category, `Net`, `Gross`, tips, `Voids`, `Removals`; month cells like `May 3.5%` with a
  pace label (`SLOW`, `HEAVY`) beside them, and the sheet's own `Total` row at the bottom. This tab
  is read by column, so keep its columns lined up under the header.
- **Goals** *(optional)*: `Goal | Target | Saved | Date` rows become extra goal cards.

An optional second sheet, the **history sheet**, adds years of past statements: tabs named
`History · …` (Credit cards, Bank accounts, Loans & certificates, Paystubs, Summary, Deposits), read
by their header row. It connects in Settings with its own copy of the bridge script.

Blank or merged cells, extra tabs and tab order don't matter.

## Privacy

- This repository holds **no personal data**: only the app, the bridge script, and demo numbers
  that are invented.
- Your web app link, key, the last copy of your sheet and your **+** log are stored **only on your
  phone** (browser storage). Settings → **Disconnect** erases the link, key and sheet copy; Profile → **Clear log** erases the log.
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
