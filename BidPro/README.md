# BidPro – Bid Management System

BidPro is a front-end auction and bid management application built with **HTML5, CSS3 and vanilla JavaScript**.
It was developed as a Web Development Internship project. It runs entirely in the browser: there is no backend, no
database and no build step. Data is kept in JavaScript arrays and saved to the browser's **Local Storage**.

> **Important – this is a simulation.** BidPro runs inside one browser tab. There is no real-time auction server and
> there are no real bidders. "Other bidders", live bids and auto-bidding are simulated by JavaScript so the
> features can be demonstrated. Login is also simulated (see [Authentication](#authentication-is-not-production-grade)).

## Quick start (VS Code + Live Server)

1. Extract `BidPro_Internship_Project.zip`. You get a folder called `BidPro`.
2. Open VS Code → **File → Open Folder…** → choose the `BidPro` folder.
3. Open the Extensions panel (`Ctrl+Shift+X`), search for **Live Server** (by Ritwick Dey) and click **Install**.
4. Open `index.html`, then right-click in the editor and choose **Open with Live Server**
   (or click **Go Live** at the bottom-right of VS Code).
5. The browser opens at `http://127.0.0.1:5500`. On the login page press **Fill demo credentials** and **Sign in**.

Demo account: `demo@bidpro.in` / `Demo@123`

The app has no external dependencies (no CDN, no npm), so it also works if you simply double-click `index.html`,
and it works offline.

## Modules

| # | Module | Where |
|---|--------|-------|
| 1 | Dashboard (stats, win rate, recent bids/auctions, deadlines) | `#/dashboard` |
| 2 | Place Bid (validation, increment calculator, bid types) | `#/place-bid` |
| 3 | Bid Listing (search, filters, sorting, pagination, compare) | `#/bids` |
| 4 | Bid Detail (full info + related bidding history) | `#/bid/<id>` |
| 5 | Bid Tracking (6 statuses, live vs final, notifications) | `#/tracking` |
| 6 | Bid History (append-only log, search and filters) | `#/history` |
| 7 | Auto-Bid Settings (simulated auto bidding) | `#/auto-bid` |
| 8 | Bid Analytics (5 charts + summary cards) | `#/analytics` |
| 9 | Reports (5 reports, date filter, preview, CSV, PDF) | `#/reports` |
| 10 | Login and Registration (simulated, Local Storage) | login screen |

Bonus features: simulated real-time bids (**Live** switch in the top bar), bid increment calculator, notifications
(bell icon), analysis charts, CSV/PDF export, bid comparison (tick two or three bids in the listing), dark mode.

## Project structure

```
BidPro/
├── index.html          Page skeleton, icon sprite, script tags
├── style.css           All styling (light + dark theme, responsive rules)
├── script.js           User interface: screens, router, forms, events
├── README.md
├── js/
│   ├── utils.js        Formatting, escaping, CSV helpers, file download
│   ├── data.js         Six data collections + Local Storage load/save
│   ├── engine.js       Bidding rules: validation, statuses, auto-bid, closing
│   ├── reports.js      Analytics numbers, the 5 reports, CSV and PDF writers
│   ├── charts.js       Small SVG chart library (donut, bars, line)
│   └── seed.js         Demo data and "Reset demo data"
├── assets/
│   ├── icons/          Logo and favicon (SVG)
│   └── images/
└── documentation/
    ├── project-report.md
    ├── testing-checklist.md
    ├── requirements-checklist.md
    ├── code-walkthrough.md       (learn how the code works)
    ├── guided-demo.md            (module-by-module practical examples)
    ├── review-questions.md       (20 questions and answers)
    ├── video-demo-script.md
    ├── submission-checklist.md   (GitHub, screenshots, video, YouTube)
    ├── deployment-guide.md       (GitHub Pages, Netlify, Vercel)
    └── screenshots/              (preview images from a test run)
```

The six JavaScript files in `js/` load in the order shown in `index.html`; each uses the ones loaded before it.

## Technology choices

- **No React/Vue, no backend, no database, no Node.js** needed to run the site.
- **Charts** are drawn by `js/charts.js` as inline SVG using CSS colour variables, so they follow dark mode and
  redraw from current data on every page view. No Chart.js was used.
- **PDF export** is written by `js/reports.js` (it builds a small valid PDF file by hand). No jsPDF was used.
  Because of this, nothing is downloaded from the internet. The PDF uses standard fonts, so the rupee sign is
  printed as "Rs." in PDF files; CSV files keep the "₹" sign.
- **Icons** are an inline SVG sprite in `index.html`.

## Where the data lives

Local Storage keys (open DevTools → Application → Local Storage to see them):

`bidpro_users`, `bidpro_auctions`, `bidpro_bids`, `bidpro_history`, `bidpro_autobids`, `bidpro_notifications`,
`bidpro_session`, `bidpro_settings`, `bidpro_data_version`.

Use **Reset demo data** (bottom of the sidebar) to delete everything and restore the sample data. All sample dates
are calculated from the current time, so there are always open, ending-soon, upcoming and finished auctions.

## Authentication is not production-grade

Accounts are stored in the browser's Local Storage and passwords are only run through a simple scrambling function
so they are not saved as plain text. Anyone with access to the browser can read or change this data. A real
application must verify passwords on a server. The login screens say this too.

## Known limitations

- It is a single-browser simulation: two browser tabs or two computers do not share bids.
- Two competing auto-bids on one auction keep outbidding each other until one reaches its maximum or the safety
  limit of 100 automatic bids per action is reached; this prevents infinite loops but can create many bid rows.
- Local Storage is limited to roughly 5 MB per site and is cleared if the user clears browser data.
- Tested automatically in headless Chromium only (see `documentation/testing-checklist.md`).

## Suggested commits

See `documentation/submission-checklist.md` for a suggested commit sequence.
