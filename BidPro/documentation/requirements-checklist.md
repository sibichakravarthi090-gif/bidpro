# Requirements Checklist (Phase 1 analysis) and where each is implemented

"Implemented" means the feature exists in the code. "Automated test" refers to rows in `testing-checklist.md`.

| Requirement | Implemented in | Automated test |
|---|---|---|
| Technology: HTML/CSS/vanilla JS, arrays/objects, Local Storage, no backend/React/Vue | whole project | runs from `file://` and a local server |
| Colours #059669 / #FFFFFF / #D1FAE5, sidebar, top bar, cards, tables, forms, hover/transitions | `style.css`, `index.html` | screenshots reviewed |
| Empty states, error messages, loading indicators, confirmations | `script.js` (`emptyState`, `formAlert`, `setLoading`, `confirmDialog`) | empty-state and invalid-input rows |
| M1 Dashboard (all 10 items, updates automatically) | `renderDashboard`, `Analytics.getDashboardStats` | Dashboard rows |
| M2 Place Bid (display, validate, reject, update, record bidder + timestamp, statuses) | `renderPlaceBid`, `Engine.validateBidAmount/submitBid` | Place bid / Invalid bid rows |
| M3 Bid Listing (7 columns, 2 searches, 3 filters, sort, pagination, clear) | `renderListing` | Listing rows |
| M4 Bid Detail (all fields, history, back) | `renderBidDetail` | Detail rows |
| M5 Bid Tracking (6 statuses, indicators, 4 notification kinds, live vs final) | `renderTracking`, `Engine.recomputeAuction/checkDeadlines/closeAuction` | Tracking / Notification rows |
| M6 Bid History (6 fields, chronological, search/filter, append-only) | `Engine.addHistory`, `renderHistory` | History rows |
| M7 Auto-Bid (auction, max, increment, on/off, validation, loop prevention, remaining budget, simulation notice) | `Engine.runAutoBids/saveAutoBidSettings`, `renderAutoBid` | Auto-bid rows |
| M8 Analytics (7 required measures, charts update) | `Analytics.getAnalytics`, `charts.js`, `renderAnalytics` | Analytics rows |
| M9 Reports (5 reports, date filter, preview, CSV, PDF) | `Reports.*`, `renderReports` | Reports rows |
| M10 Login/Registration (fields, validation, logout, session, disclaimer) | `Engine.registerUser/loginUser`, auth screens | Auth rows |
| Bid types: Manual, Auto, Incremental, Max, Proxy | `Data.BID_TYPES`, Place Bid options, type chips | Bid type rows |
| Bid results: Winner, Runner Up, Outbid, Withdrawn, Ongoing | `recomputeAuction`, `withdrawBid` | Auction close / Withdrawn rows |
| Six data collections, seed data, unique IDs, invalid data handling, reset | `data.js`, `seed.js` | Persistence / corrupted storage / reset rows |
| Bonus: live updates, calculator, notifications, charts, PDF/CSV, comparison, dark mode | `simulateLiveBid`, `incrementOptions`, notification panel, `charts.js`, `reports.js`, compare modal, `toggleTheme` | Bonus rows |
| Responsive: sidebar, hamburger, tables, cards, charts, forms | `style.css` media queries | Mobile / tablet rows |
| Documentation + deliverables A–F | `README.md`, `documentation/` | n/a |

**Deviations from the suggested options:** Chart.js and jsPDF were *allowed*, not required; the project draws charts and
writes PDFs itself so it needs no internet connection. The folder has an extra `js/` directory (allowed by the brief).
