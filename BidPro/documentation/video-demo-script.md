# Video Demonstration Script (about 4–5 minutes)

**Before recording:** Reset demo data, sign out, use a 1366×768 or 1920×1080 browser window at 100% zoom, close other
tabs, turn off notifications, and do one practice run. Keep the amounts below as a guide; read what is on your screen.

| Time | Screen | Say (adapt to your own words) | Do |
|------|--------|-------------------------------|----|
| 0:00–0:30 | Login | "Hello, I am ___. This is BidPro, a bid management system I built during my web development internship using HTML, CSS and JavaScript. It stores data in the browser's Local Storage and needs no backend." | Show login page, mention the demo-authentication note, press *Fill demo credentials*, *Sign in*. |
| 0:30–1:00 | Dashboard | "The dashboard summarises my bidding: total, active, winning and losing bids, amount spent, active auctions and win rate, plus recent bids, recent auctions and upcoming deadlines." | Point to cards, charts, deadlines. Mention Winning includes live and final. |
| 1:00–1:50 | Place Bid | "Here are the active auctions with current highest bid, starting price, minimum increment and end date. If I enter a bid below the minimum, it is rejected with a clear message." | Pick an auction, enter a too-low amount, show error; enter the minimum, place bid; show success toast. Briefly show the increment calculator. |
| 1:50–2:25 | Bid Tracking | "After the bid, my status is Winning, which is live and can change. The previous leader became Outbid. Winning is different from Won, which only happens when the auction closes." | Open Tracking, point at status cards, Live/Final labels, notifications bell. |
| 2:25–2:50 | Bid Listing + Detail | "The listing supports search, filters, sorting and pagination." | Search an auction, filter by status, clear filters, open a bid detail, go back. |
| 2:50–3:15 | Bid History | "Every change is stored with previous and new amount, bidder, auction, time and change type. Records are never deleted." | Show newest row from your bid; use search. |
| 3:15–3:50 | Auto-Bid | "I set a maximum and an increment. When a rival bids, BidPro answers with their bid plus my increment until my maximum. This is a frontend simulation, not a real-time server." | Save a setting, use *Simulate a rival bid*, show the new auto bid and remaining budget. |
| 3:50–4:10 | Analytics | "Charts show outcomes, bid types, activity over time, bids per auction and spending, all from the same data." | Scroll the analytics page. |
| 4:10–4:30 | Reports | "Five reports with date filters, preview, and CSV and PDF export." | Pick a report, show preview, click both download buttons, show the downloaded files. |
| 4:30–4:50 | Mobile + dark mode | "The layout is responsive and has a dark mode." | Toggle dark mode; resize or use DevTools device mode; open hamburger menu. |
| 4:50–5:10 | Closing | "Technologies: HTML5, CSS3, vanilla JavaScript, Local Storage. The code is organised into data, engine, reports, charts and interface files. Thank you." | Show the folder structure in VS Code briefly. |

**Tip:** if you run over time, shorten the Bid Listing and History sections.
