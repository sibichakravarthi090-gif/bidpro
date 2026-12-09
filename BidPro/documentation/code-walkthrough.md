# Code Walkthrough – how BidPro works

Written for a beginner. Open the files next to this guide and search for the function names.

---

## 1. What each file does

| File | Job |
|------|-----|
| `index.html` | The skeleton: an icon sprite, the login area, the app shell (sidebar, top bar, empty `<main id="view">`), and `<script>` tags. |
| `style.css` | Colours, layout, cards, tables, forms, charts, dark mode, responsive rules. |
| `js/utils.js` | Small helpers used everywhere (money/date formatting, safe HTML, CSV escaping, download). |
| `js/data.js` | The six collections (arrays) and saving/loading them with Local Storage. |
| `js/engine.js` | The "brain": bid rules, statuses, auto-bid, closing auctions, notifications. Draws nothing. |
| `js/reports.js` | Analytics numbers for the dashboard and analytics pages, the 5 reports, CSV and PDF writers. |
| `js/charts.js` | Turns numbers into SVG charts (donut, bar chart, line chart, progress bar). |
| `js/seed.js` | Creates demo users, auctions and bids; used on first run and by "Reset demo data". |
| `script.js` | The user interface: draws each page, handles clicks and forms, calls the engine. |

**Design idea:** the engine never touches the page, and the interface never contains bidding rules. When a bid is
placed, the interface calls `Engine.submitBid()`; the engine changes the arrays and saves them; then the interface
draws the page again from the arrays. Because every page reads the same arrays, all modules always agree.

Each JS file wraps its code in `(function (root) { ... })(window)` and publishes a few functions on
`window.BidPro` (for example `BidPro.Engine`). That keeps variable names private without needing a bundler.

## 2. How HTML structures the application

`index.html` contains only one page. The login screens are drawn into `<div id="auth-root">`; after login the
`<div id="app-root">` is shown. Inside it, `<aside class="sidebar">` holds the navigation links
(`href="#/dashboard"`, `#/bids`, …), and `<main id="view">` is empty: the router fills it with the HTML of the
current page. This is called a *single-page application*. The `#` part of the URL (the *hash*) decides which page shows.

Icons: `<symbol id="i-gavel">` in the sprite, used anywhere with `<svg><use href="#i-gavel"></use></svg>`.

## 3. How CSS styles the application

- **Design tokens** at the top of `style.css` (`:root { --primary: #059669; --primary-light: #d1fae5; … }`) define
  all colours once. Dark mode overrides the same variables inside `[data-theme="dark"]`; no component needs a second
  set of rules. The chart colours are variables too, which is why charts follow the theme.
- **Layout**: the sidebar is `position: fixed`; `.content-area` has `margin-left` equal to the sidebar width.
- **Grids**: `.stat-grid`, `.grid-main-side`, `.dash-columns` use CSS Grid.
- **Responsive rules** are at the bottom in `@media` blocks: below 991px the sidebar slides off-screen and the
  hamburger button appears; below 767px tables become stacked cards (each `<td data-label="…">` prints its column
  name with `td::before { content: attr(data-label) }`).

## 4. How JavaScript controls bidding

1. The user submits the form on Place Bid. `bindPlaceBid()` in `script.js` reads the values.
2. `Engine.submitBid(params)` validates the bid and creates a **Pending** bid record (the interface shows a short
   spinner to make processing visible).
3. `Engine.confirmBid(id)` → `recordBid(bid)`: writes a history record, recomputes statuses, sends notifications.
4. `Engine.runAutoBids(auctionId)` lets any active auto-bids respond.
5. `Data.save()` writes the arrays to Local Storage; the interface redraws and shows a toast.

## 5. How bid validation works (`validateBidAmount`)

Checks in this order, returning the first problem found: user exists → auction exists → auction has started →
auction still open → input is a number (letters/empty rejected) → whole rupees → greater than zero → not above
₹10 crore (typing-mistake guard) → at least the **minimum bid**.
Minimum bid = current highest bid + minimum increment, or the starting price if there are no bids yet
(`getMinimumBid`). The error message says exactly what the minimum is and why.

## 6. How Winning, Outbid, Won and Lost are calculated (`recomputeAuction`)

Called after every change. It looks at all valid bids of one auction and sorts them by amount (earlier bid wins ties).

| Auction state | Highest bid | Same bidder's lower bids | Other bidders' lower bids |
|---|---|---|---|
| Active | **Winning** (live, can change) | **Placed** | **Outbid** |
| Closed | **Won** (final) / result *Winner* | Placed | **Lost** / result *Outbid*; best other bidder gets *Runner Up* |

`Pending` is the brief state while a bid is processed. A withdrawn bid keeps its record with result *Withdrawn*.
The interface adds a **Live** or **Final** pill so "currently winning" is never confused with "won".
Bid *results* (Winner, Runner Up, Outbid, Withdrawn, Ongoing) are stored in `bid.result`.
When an auction's end time passes, `syncAuctionStates()` calls `closeAuction()`, which finalises statuses, switches
off auto-bids, adds an "Auction Closed" history row and sends "auction ended" notifications.

## 7. How Auto-Bid works (`runAutoBids`)

An auto-bid setting is `{ userId, auctionId, maxAmount, increment, active }`. After any bid:

1. Find active settings for that auction whose owner is **not** the current highest bidder.
2. Reply amount = highest bid + max(setting increment, auction minimum increment).
3. If reply > maximum → do nothing, flag the setting "Limit reached" and notify the owner once.
4. Otherwise record an *Auto Bid* (or *Proxy Bid* for a Max Bid) and repeat, because that bid may trigger a rival's auto-bid.

Example: current ₹5,000, maximum ₹10,000, increment ₹500; a rival bids ₹5,500 → BidPro bids ₹6,000.
**Loop protection:** every reply strictly raises the price, replies stop at each maximum, and the loop is capped by
`CONFIG.MAX_AUTO_BID_ROUNDS` (100). Remaining budget = maximum − current highest bid.
It is a simulation: the calculation happens in your browser at the moment a bid is placed; nothing runs when the tab is closed.

## 8. How Local Storage works (`js/data.js`)

Local Storage stores text under a key. `save('bids')` does `localStorage.setItem('bidpro_bids', JSON.stringify(state.bids))`;
`load()` reads each key, `JSON.parse`s it and runs `sanitize()`, which drops broken records (missing ids, bad numbers/dates)
and de-duplicates ids. If loading fails (empty or corrupted storage) the app re-seeds demo data. If storage is
blocked (private mode) an in-memory fallback is used and a warning banner is shown. `nextId('B', list, 4)` creates IDs
like `B0062` by looking at the highest existing number, so IDs never repeat.

## 9. How analytics are calculated (`js/reports.js`)

`getUserPositions(userId)` finds the user's best bid per auction. Everything else is derived from it, so the dashboard,
analytics and reports agree.
- **Won / Lost / win rate** use only *closed* auctions: win rate = won ÷ finished auctions entered.
- **Total spent** = sum of final prices of auctions won; "committed" = amounts currently leading in open auctions.
- **Average bid** = mean of the user's valid bids (withdrawn excluded).
- **Activity chart** groups bids by day for the last 14 days (`getActivitySeries`).
- Charts are drawn from these results on every page view, so they update when data changes.

## 10. How CSV and PDF reports are generated

- `buildReport(type, userId, from, to)` returns `{ title, columns, rows, summary }` for one of the five reports;
  the preview table, CSV and PDF all use that same object.
- **CSV** (`toCsv`): joins rows with commas, quoting cells via `csvEscape` (also prevents spreadsheet formula
  injection), adds a byte-order mark so Excel shows ₹ correctly. `Utils.downloadFile` makes a `Blob`, an
  invisible link with `download` attribute, and clicks it.
- **PDF** (`toPdf`): builds the text of a small PDF file by hand (page content streams, font objects, cross-reference
  table). Standard fonts cannot print ₹, so `toPdfText` writes "Rs.". Tested by opening the output in a PDF reader.

---

## Function reference

Format: **name** – purpose · input → output · how · used by.

### js/utils.js
- **formatINR(value)** – show money · number → "₹1,25,000" · `toLocaleString('en-IN')` · all pages.
- **formatDateTime(iso) / formatDate(iso)** – readable dates · ISO text → "04 Dec 2026, 06:49 am" (or "—" for bad data) · all pages.
- **toDateKey(date)** – day key for grouping · date → "YYYY-MM-DD" · analytics, report filters.
- **timeLeft(endIso, nowMs)** – countdown text · end time → "1d 5h left"/"Ended" · Place Bid, Dashboard, Tracking.
- **escapeHtml(text)** – stop injected HTML · text → safe text · every page that prints user input.
- **parseAmount(text)** – read a typed amount · "1,500" → 1500 or NaN · validation.
- **csvEscape(value)** – safe CSV cell · any → quoted text · CSV export.
- **debounce(fn, delay)** – wait until typing stops · function → function · search boxes, window resize.
- **downloadFile(name, content, mime)** – start a download · name+content → file in browser · Reports.

### js/data.js
- **load()** – read all collections from Local Storage and sanitize · none → `{ok}` · start-up.
- **save(name?)** – write one or all collections · collection name → nothing · after every change.
- **sanitize()** – remove invalid/duplicate records · state → cleaned state · inside `load`.
- **nextId(prefix, list, width)** – new unique id · "B", bids, 4 → "B0062" · engine, registration.
- **hashPassword(password)** – demo-only scrambling · text → "h1a2b…" · registration/login.
- **getSession / setSession / clearSession** – remember who is signed in (`bidpro_session`) · login, logout, start-up.
- **getSettings / setSetting(key, value)** – theme and Live switch · dark mode, Live toggle.

### js/engine.js
- **validateBidAmount(auctionId, bidderId, raw)** – all bid checks · → `{ok, amount|error, minimum}` · Place Bid, auto-bid, live simulation.
- **getMinimumBid(auction)** – smallest allowed bid · auction → number · Place Bid, calculator.
- **submitBid(params)** – create a Pending bid after validation (Manual, Incremental, Max) · → `{ok, bid|error}` · Place Bid.
- **confirmBid(bidId)** – finish processing: record, auto-bids, save · bid id → result · Place Bid.
- **placeBid(params)** – submit + confirm in one call · used by seed data and the live simulation.
- **recordBid(bid)** – add history row, recompute statuses, notify outbid/highest users · bid → nothing.
- **recomputeAuction(auctionId)** – the status table in section 6 · auction id → updated bids/auction · after any change.
- **addHistory(entry)** – append a history record (never edits or deletes) · Bid History module.
- **addNotification(userId, type, message, auctionId)** – create a notification · Tracking, bell panel.
- **withdrawBid(bidId, userId)** – withdraw your own bid while the auction is open · Bid Detail.
- **saveAutoBidSettings(input)** – validate and save an auto-bid (max ≥ next valid bid, whole-rupee increment) · Auto-Bid page.
- **runAutoBids(auctionId)** – auto-bid responses (section 7) · auction id → number of bids placed.
- **closeAuction(auction)** – finalise results, notifications · called by `syncAuctionStates`.
- **checkDeadlines()** – "ending soon" notifications within 2 hours · every clock tick.
- **syncAuctionStates()** – start/close auctions by time · every page change and every 30 seconds.
- **simulateLiveBid(currentUserId)** – a made-up bidder bids on a random open auction · Live switch.
- **incrementOptions(auction)** / **affordableBid(auction, budget)** – bid increment calculator · Place Bid.
- **validateRegistration / registerUser / loginUser** – sign-up and sign-in rules · login screens.

### js/reports.js
- **getUserPositions(userId)** – best bid per auction with live/final outcome · all analytics.
- **getDashboardStats(userId)** – the six dashboard cards + win rate · Dashboard.
- **getAnalytics(userId)** – data for every analytics chart · Analytics.
- **getActivitySeries(userId, days)** – bids per day · Dashboard, Analytics.
- **buildReport(type, userId, from, to)** – report data (5 types, date filter) · Reports.
- **toCsv(report) / toPdf(report)** – file text for download · Reports.

### js/charts.js
- **donut(options)**, **horizontalBars(options)**, **lineChart(options)**, **progressBar(percent, label)** – return SVG/HTML strings built from data and CSS colour variables · Dashboard, Analytics, Auto-Bid.

### script.js (interface)
- **renderRoute()** – reads the URL hash, calls the page function, fills `#view`, redraws charts · every navigation.
- **renderDashboard / renderPlaceBid / renderListing / renderBidDetail / renderTracking / renderHistory / renderAutoBid / renderAnalytics / renderReports** – each returns the HTML of one module.
- **showToast(type, title, message)**, **showModal(options)**, **confirmDialog(...)** – messages and confirmation windows.
- **announceNewNotifications()** – toast + badge for notifications that arrived since the last check.
- **toggleTheme()** – dark mode (`data-theme` attribute + saved setting).
- **setLiveUpdates(on)** / **runLiveTick()** – the simulated real-time bids (every 9 s).
- **clockTick()** – every 30 s: close finished auctions, send deadline warnings, redraw.
- **showAuth(mode)** / **startApp(user)** / **logout()** – move between login and the app.
