# 20 Internship Review Questions and Answers

Answers describe how BidPro is actually implemented. Open the named file while practising.

**1. What is BidPro and which technologies does it use?**
A front-end bid management system built with HTML5, CSS3 and vanilla JavaScript. Data is kept in JavaScript arrays and saved in Local Storage. No framework, backend or database.

**2. Why did you not use a backend?**
The assignment asked for a front-end project that runs with Live Server. Local Storage gives persistence, and the logic is written so that the engine could later be moved behind an API.

**3. How is the code organised?**
`js/data.js` (collections and storage), `js/engine.js` (bidding rules), `js/reports.js` (analytics and reports), `js/charts.js` (SVG charts), `js/seed.js` (demo data), `script.js` (user interface), `style.css`, `index.html`. The engine never touches the page and the interface contains no bidding rules.

**4. What data collections exist?**
Users, auctions, bids, history, auto-bid settings and notifications (arrays in `Data.state`), each saved under its own Local Storage key such as `bidpro_bids`.

**5. How do you guarantee unique IDs and links between data?**
`nextId(prefix, list, width)` looks at the highest existing number and adds one (`B0062`, `H0068`). A bid stores `auctionId` and `bidderId`; history stores `bidId`, `auctionId`, `bidderId`. `sanitize()` also removes duplicate IDs on load.

**6. How does bid validation work?**
`validateBidAmount` checks the user, auction existence, whether the auction has started and is still open, that the text is a number, a whole rupee amount, greater than zero, below the upper limit, and at least the minimum bid (highest bid + increment, or starting price). It returns a specific message.

**7. How do you calculate the minimum bid?**
`getMinimumBid(auction)`: if there are bids, `currentBid + minIncrement`; otherwise `startingPrice`.

**8. How are Winning, Outbid, Won and Lost decided?**
`recomputeAuction` sorts valid bids by amount (earlier bid wins ties). While the auction is active the top bid is *Winning*, other bidders' bids are *Outbid*, and the same bidder's older bids are *Placed*. When the auction closes the top bid becomes *Won* (result Winner), the best bid of another bidder is *Lost* with result Runner Up, and other bids are *Lost*/Outbid.

**9. What is the difference between Winning and Won?**
Winning is live: the auction is open and someone can still outbid you. Won is final after the auction closes. The interface shows Live and Final pills and explains this on the Tracking page.

**10. How does Auto-Bid work?**
A setting stores maximum, increment and active flag. After any bid, `runAutoBids` finds active settings whose owner is not leading and bids `highest + increment` if it does not exceed the maximum. Otherwise it marks the limit reached and notifies the owner. Example: bid ₹5,500 against max ₹10,000/increment ₹500 → auto-bid ₹6,000.

**11. How do you prevent infinite auto-bid loops?**
Each reply raises the price, replies stop at each maximum, and the loop has a hard limit `MAX_AUTO_BID_ROUNDS = 100`.

**12. Is auto-bidding real-time?**
No. It is a simulation inside the browser, calculated at the moment a bid is placed. If the tab is closed, nothing bids. The Auto-Bid page says so.

**13. How does the app handle auction deadlines?**
`syncAuctionStates()` runs on each page change and every 30 seconds. It starts upcoming auctions, sends "ending soon" notifications when under 2 hours remain, and calls `closeAuction()` for finished auctions, which sets final results and sends "auction ended" notifications.

**14. How does Local Storage persistence work?**
`Data.save()` stores each array with `JSON.stringify`; `Data.load()` reads it with `JSON.parse`, validates and cleans it. If the data is missing or corrupted the demo data is recreated. If storage is blocked an in-memory fallback is used with a warning.

**15. How does bid history work and why is it never deleted?**
`recordBid` calls `addHistory` with previous amount, new amount, bidder, auction, timestamp and change type. `addHistory` only appends. A new bid never edits older history rows, so the full audit trail remains.

**16. How are analytics calculated and kept up to date?**
`getUserPositions` finds the best bid per auction; `getDashboardStats` and `getAnalytics` derive win rate (won ÷ finished auctions), spending, averages and per-day counts. Charts are re-drawn from these results every time a page is shown, so they always match the data.

**17. How are charts drawn without a library?**
`charts.js` builds SVG strings (circle strokes for donuts, rectangles for bars, polyline for lines). Colours are CSS variables, so dark mode works automatically.

**18. How are CSV and PDF reports generated?**
`buildReport` creates one data object used for preview, CSV and PDF. CSV is text with escaped cells and a BOM; PDF is a hand-built minimal PDF file (fonts, page streams, xref table). Both are downloaded using a `Blob` and a temporary link.

**19. How is the app made responsive?**
CSS Grid/Flexbox with media queries: below 991px the sidebar becomes an off-canvas menu opened by a hamburger button; below 767px tables turn into stacked cards using `data-label`; charts are measured and redrawn at their container width.

**20. What are the limitations and how would you improve it?**
Not a real-time system, simulated authentication (passwords not securely hashed), Local Storage limits, no multi-user sync. Improvements: a real backend with secure authentication, WebSockets for live bids, server-side validation and a database.

### Extra questions you may be asked
- *How does dark mode work?* A `data-theme` attribute on `<html>` switches CSS variables; the choice is saved in settings.
- *How do you prevent HTML injection?* `escapeHtml` is used whenever user text is displayed; CSV cells are escaped against formula injection.
- *How does routing work?* The URL hash (`#/bids`) is read by `renderRoute()`, which calls the matching page function.
