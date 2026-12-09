# Project Report

**Project Title:** BidPro – Bid Management System
**Prepared by:** _[Your name, college, internship organisation, date]_

## 1. Introduction
BidPro is a web application for managing auction bidding. A user can browse active auctions, place bids, follow the
status of every bid, review bidding history, configure simulated automatic bidding, and view analytics and reports.
The project is a complete front-end application: it needs no server or database and stores its data in the browser.

## 2. Objective
To design and build a professional, responsive, working bid management system that demonstrates web development
fundamentals: structuring pages with HTML, styling with CSS, application logic with JavaScript, data handling with
arrays and objects, and persistence with Local Storage.

## 3. Technologies Used
- HTML5 – semantic page structure, forms, an inline SVG icon sprite.
- CSS3 – custom properties (design tokens), Flexbox, Grid, media queries, light and dark themes.
- Vanilla JavaScript (ES6) – no framework; JavaScript arrays and objects for the data model.
- Browser Local Storage – persistence of users, auctions, bids, history, auto-bid settings and notifications.
- Tools: VS Code with the Live Server extension, a web browser, Git/GitHub.

Charts (SVG) and PDF/CSV export are implemented in the project's own JavaScript, so no external library is required.

## 4. Modules and Features
1. **Dashboard** – total, active, winning and losing bids, amount spent, active auctions, win rate, recent bids,
   recent auctions and upcoming deadlines, with charts.
2. **Place Bid** – active auction cards, current highest bid, starting price, minimum increment, end date, amount
   validation with clear error messages, bid types, and a bid increment calculator.
3. **Bid Listing** – table with search (auction, bidder), filters (status, type, amount), sorting, pagination, clear
   filters and bid comparison.
4. **Bid Detail** – full bid and auction information with the related bidding history and a link back to the list.
5. **Bid Tracking** – Placed, Winning, Outbid, Won, Lost and Pending statuses; live versus final results; notifications.
6. **Bid History** – append-only record of every change (previous and new amount, bidder, auction, timestamp, change type).
7. **Auto-Bid Settings** – maximum, increment, activate/deactivate, remaining budget, loop protection (simulation).
8. **Bid Analytics** – outcome, bid-type, activity-over-time, bids-per-auction and spending charts; success rate, average bid.
9. **Reports** – Complete, Spending, Winning, Losing and Auction Activity reports with date filter, preview, CSV and PDF.
10. **Login and Registration** – simulated authentication with validation, session persistence and logout.

Bonus features: simulated real-time bidding, bid increment calculator, notifications, analysis charts, CSV/PDF export,
bid comparison, dark mode.

## 5. Implementation Overview
The code is split into small files. `data.js` holds six collections (users, auctions, bids, history, auto-bid
settings, notifications) and saves them to Local Storage. `engine.js` contains all bidding rules (validation, status
calculation, auto-bid, auction closing). `reports.js` computes analytics and builds reports; `charts.js` draws SVG
charts; `script.js` draws each screen and connects forms and buttons to the engine. Every screen reads the same arrays,
so the dashboard, listing, tracking, history, analytics and reports always show consistent information. A hash-based
router (`#/dashboard`, `#/bids`, …) switches pages without reloading. Statuses are recalculated from the full list of
bids after each change, which keeps results consistent. The layout adapts to phones with a hamburger menu and
tables that become stacked cards.

## 6. Learning Outcomes
- Structuring a multi-page interface as a single-page application with a hash router.
- Modelling related data (users, auctions, bids, history) with arrays and objects and keeping IDs unique.
- Validating user input and reporting errors clearly.
- Persisting application state with Local Storage and recovering from missing or invalid data.
- Writing responsive CSS with Grid, Flexbox, media queries and CSS variables (including dark mode).
- Generating CSV and PDF files and drawing charts in the browser.
- Testing a web application manually and with automated browser scripts.

## 7. Challenges Faced
_Replace this section with your own experience before submitting. The following are design challenges the project
addresses and may help you describe it in your own words:_
- Distinguishing a currently winning bid from a final winning result after an auction closes.
- Preventing endless auto-bid loops when two bidders both use automatic bidding.
- Keeping all modules consistent by calculating every view from one shared data source.
- Presenting wide data tables usably on a phone.

## 8. Conclusion
BidPro meets the assigned requirements for a bid management system using only front-end technologies. It is a
simulation (no real-time server, simulated authentication), but it demonstrates the complete bidding workflow and
provides a base that could later be connected to a real backend with secure authentication.
