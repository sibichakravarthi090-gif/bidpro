# Testing Checklist and Report

**Method:** automated end-to-end run in headless Chromium (Playwright) against the application served locally, on
4 December 2026. The script drove the real user interface (typing, clicking, downloading files), read Local Storage to
verify stored data, and listened for JavaScript errors. Each row below is a check that was run and its real outcome.
**Result: 92 of 92 checks passed, 0 failed.**

Not every feature has been tried by a human on every browser; see "Known limitations" at the bottom.
Amounts such as "₹1,07,500" in the Actual column come from the live demo data of that run.

| # | Feature tested | Expected result | Actual result (from run) | Status |
|---|----------------|-----------------|--------------------------|--------|
| 1 | Registration: empty form | Errors shown for name, email, password | ['Please enter your full name.', 'Please enter your email address.', 'Please choose a password.'] | ✅ Pass |
| 2 | Registration: invalid email / weak password / mismatch | Each field shows an error | ['Please enter a valid email address.', 'Password must be at least 8 characters.', 'Passwords do not match.'] | ✅ Pass |
| 3 | Registration: duplicate email | Rejected with message | Please fix the highlighted fields.An account with this email already exists. | ✅ Pass |
| 4 | Registration: valid account | User saved, auto sign-in to dashboard | users=7 app=True | ✅ Pass |
| 5 | Registration: password not stored in plain text | Stored value differs from password | {"id": "U007", "name": "Test Student", "email": "test.student@example.com", "passwordHash": "hedae6c44", "createdAt": "2 | ✅ Pass |
| 6 | Dashboard for brand-new user (empty state) | Total bids = 0, no crash | 0 | ✅ Pass |
| 7 | Logout | Returns to login screen | as expected | ✅ Pass |
| 8 | Logout persists after refresh | Still on login | as expected | ✅ Pass |
| 9 | Login: wrong password | Error message, stays on login | Incorrect email or password. | ✅ Pass |
| 10 | Login: empty fields | Field errors | Please enter your email address. | ✅ Pass |
| 11 | Login: demo account | Dashboard visible | as expected | ✅ Pass |
| 12 | Session persistence | Still signed in after refresh | as expected | ✅ Pass |
| 13 | Dashboard: total bids matches data | Card equals stored bid count | card=23 stored=23 | ✅ Pass |
| 14 | Dashboard: active auctions matches data | Card equals open auctions | card=8 data=8 | ✅ Pass |
| 15 | Dashboard: sections present | Recent bids, auctions, deadlines, win rate | as expected | ✅ Pass |
| 16 | Dashboard: charts render | SVG charts present | 9 | ✅ Pass |
| 17 | Place Bid: shows auctions with details | Cards with price & increment | 8 | ✅ Pass |
| 18 | Invalid bid: below minimum rejected | Error shown, no bid stored | Your bid is too low. The minimum allowed bid is ₹10,500 (the current highest bid ₹10,000 plus the minimum increment ₹500). | ✅ Pass |
| 19 | Invalid bid: non-numeric | Rejected | Enter a valid bid amount using numbers only. | ✅ Pass |
| 20 | Invalid bid: empty | Rejected | Enter a valid bid amount using numbers only. | ✅ Pass |
| 21 | Invalid bid: negative | Rejected | The bid amount must be greater than zero. | ✅ Pass |
| 22 | Place bid: valid bid stored | Bid saved with bidder, timestamp | [{"id": "B0061", "auctionId": "A001", "bidderId": "U001", "amount": 10500, "type": "Manual Bid", "status": "Winning", "result": "Ongoing", " | ✅ Pass |
| 23 | Place bid: highest bid updated | Auction currentBid = new amount, leader = U001 | 10500 U001 | ✅ Pass |
| 24 | Status: new bid is Winning (live) | Status Winning | Winning | ✅ Pass |
| 25 | Status: previous leader becomes Outbid | Old bid status Outbid | Outbid | ✅ Pass |
| 26 | History: record created with previous + new amount | New history row; old rows kept | [{"id": "H0068", "bidId": "B0061", "auctionId": "A001", "bidderId": "U001", "previousAmount": 10000, "newAmount": 10500, "changeType": "Bid  | ✅ Pass |
| 27 | Notification: previous leader outbid; user highest | Both notifications exist | as expected | ✅ Pass |
| 28 | Rule: raising own leading bid | Accepted and logged as an own-bid raise (previous bid keeps status Placed) | bids 61->62; last change type=Own Bid Raised | ✅ Pass |
| 29 | Bid type: Incremental Bid | Bid stored with type | [5250] | ✅ Pass |
| 30 | Bid type: Max Bid creates proxy setting | Max Bid stored; auto-bid setting created | ['Max Bid'] | ✅ Pass |
| 31 | Bonus: increment calculator | Shows affordable bid for a budget | Your budget is below the minimum bid of ₹21,000. | ✅ Pass |
| 32 | Dashboard updates after bidding | Total bids increased | 23->27 | ✅ Pass |
| 33 | Bid Listing: table columns | ID, auction, bidder, amount, type, date, status | COMPARE 	BID ID ↕ 	AUCTION ↕ 	BIDDER ↕ 	AMOUNT ↕ 	BID TYPE ↕ 	DATE & TIME ▼ 	STATUS ↕   | ✅ Pass |
| 34 | Search by auction name | Only matching rows | 7 | ✅ Pass |
| 35 | Search by bidder | Only Priya rows | 8 | ✅ Pass |
| 36 | Filter by status | Only Outbid rows | 10 | ✅ Pass |
| 37 | Filter by bid type | Only Auto Bid rows | 2 | ✅ Pass |
| 38 | Filter by amount range | All amounts within ₹20,000-₹40,000 | [20000, 25000, 40000, 39000, 38000, 37000, 24000, 36000] | ✅ Pass |
| 39 | Filter: min greater than max | Error message | Minimum amount is higher than the maximum. | ✅ Pass |
| 40 | Clear filters | All rows back | 10 | ✅ Pass |
| 41 | Sorting by amount | Toggles ascending/descending | [2000, 2200, 2400, 3000] / [105000, 102500, 100000, 97500] | ✅ Pass |
| 42 | Pagination | Page controls shown for >10 bids | controls=7 rows/page=10 | ✅ Pass |
| 43 | Bid Detail: opens from listing | URL #/bid/ID | http://localhost:8123/index.html#/bid/B0064 | ✅ Pass |
| 44 | Bid Detail: required fields | Bid ID, Auction ID/name, bidder, amount, type, status, timestamp, closing date, history | Bid B0064  Complete information for this bid and its auction.  Back to Bid Listing Bid on this auction Withdraw bid Tanjore Painting with Go | ✅ Pass |
| 45 | Bid Detail: back to listing | Returns to #/bids | http://localhost:8123/index.html#/bids | ✅ Pass |
| 46 | Bid Detail: unknown id | Friendly not-found message | Bid not found  We could not find a bid with ID BID-NOPE.  Bid not found  It may  | ✅ Pass |
| 47 | Bonus: bid comparison | Modal compares 2 bids | as expected | ✅ Pass |
| 48 | Tracking: statuses and notifications | Status groups + notification feed | Bid Tracking  Follow every bid you placed and see its current status.  Mark notifications read Winni | ✅ Pass |
| 49 | Tracking: live vs final distinguished | Live / Final pills present | as expected | ✅ Pass |
| 50 | History: rows listed | Rows with previous/new amount, change type | 15 | ✅ Pass |
| 51 | History: search | Only matching rows | 7 | ✅ Pass |
| 52 | History: chronological order toggle | Oldest-first shows an earlier first row than newest-first | newest-first row starts 'H0071\t04 Dec 2026, 07:55 am\tTa'; oldest-first starts 'H0054\t18 Nov 2026, 01:54 am\tVi' | ✅ Pass |
| 53 | Auto-bid: max below current bid rejected | Validation error | The maximum must be at least the next valid bid of ₹1,07,500.The maximum must be at least the next valid bid of ₹1,07,500. | ✅ Pass |
| 54 | Auto-bid: zero increment rejected | Validation error | Enter the bid increment as a whole number of rupees. | ✅ Pass |
| 55 | Auto-bid: settings saved & active | Saved, active | [{"id": "AB004", "userId": "U001", "auctionId": "A004", "maxAmount": 120000, "increment": 2500, "active": true, "source": "auto", "exhausted | ✅ Pass |
| 56 | Auto-bid: leads right after activation | Owner became highest bidder | 107500 by U001 | ✅ Pass |
| 57 | Auto-bid: responds when outbid | Rival bid answered by auto bid, user leads again | {'rival': True, 'cur': 112500, 'by': 'U001', 'inc': 2500} autobids=[107500, 112500] | ✅ Pass |
| 58 | Auto-bid: never exceeds maximum | All user bids ≤ max | max bid placed=117500 limit=120000 state={'cur': 120000, 'by': 'U003', 'max': None, 'status': None} | ✅ Pass |
| 59 | Auto-bid: stops when limit reached | Rival takes lead; setting flagged | {"cur": 120000, "by": "U003", "max": null, "status": null} | ✅ Pass |
| 60 | Auto-bid: page shows activity & remaining budget | Remaining/Limit text visible | as expected | ✅ Pass |
| 61 | Auto-bid: simulation disclaimer | Explains front-end simulation | as expected | ✅ Pass |
| 62 | Auto-bid: two competing auto-bids terminate | Finish quickly, price ≤ both maximums | {"ms": 23, "cur": 59000, "by": "U002", "ok": true, "placed": 100} | ✅ Pass |
| 63 | Analytics: all charts present | 5 chart containers with SVG | as expected | ✅ Pass |
| 64 | Analytics: update after new bid | Page content changes | as expected | ✅ Pass |
| 65 | Reports: five report types | 5 types | ['complete', 'spending', 'winning', 'losing', 'activity'] | ✅ Pass |
| 66 | Reports: complete preview + CSV + PDF | Preview rows; CSV has data; PDF valid | preview=31 csv_lines=43 pdf_bytes=21836 file=BidPro_complete_report_2026-12-04.csv | ✅ Pass |
| 67 | Reports: spending preview + CSV + PDF | Preview rows; CSV has data; PDF valid | preview=8 csv_lines=20 pdf_bytes=7001 file=BidPro_spending_report_2026-12-04.csv | ✅ Pass |
| 68 | Reports: winning preview + CSV + PDF | Preview rows; CSV has data; PDF valid | preview=8 csv_lines=20 pdf_bytes=7637 file=BidPro_winning_report_2026-12-04.csv | ✅ Pass |
| 69 | Reports: losing preview + CSV + PDF | Preview rows; CSV has data; PDF valid | preview=4 csv_lines=16 pdf_bytes=5519 file=BidPro_losing_report_2026-12-04.csv | ✅ Pass |
| 70 | Reports: activity preview + CSV + PDF | Preview rows; CSV has data; PDF valid | preview=15 csv_lines=27 pdf_bytes=14323 file=BidPro_activity_report_2026-12-04.csv | ✅ Pass |
| 71 | Reports: date filter (future range) | No rows, friendly message, no crash | Total bids 0 Total value of bids ₹0 Highest bid ₹0 Withdrawn bids 0 No records for this report  Try  | ✅ Pass |
| 72 | Reports: from-date after to-date | Error message | The "From" date must be earlier than the "To" date. | ✅ Pass |
| 73 | Reports: clear dates | Rows restored | as expected | ✅ Pass |
| 74 | Local Storage persistence | Same bid count after refresh | 171 | ✅ Pass |
| 75 | Corrupted storage handled | App recovers (no crash) | visible app/login | ✅ Pass |
| 76 | Dark mode toggle + persistence | data-theme=dark before and after refresh | dark | ✅ Pass |
| 77 | Notifications panel | Opens with items | 8 | ✅ Pass |
| 78 | Notifications: mark all read | Badge hidden | as expected | ✅ Pass |
| 79 | Bonus: simulated real-time bids | New bids appear while Live is on | 60->61 | ✅ Pass |
| 80 | Auction close: winner & runner-up calculated | Auction closed, top bid Won/Winner | {"status": "closed", "results": ["U002:Lost/Outbid", "U005:Lost/Outbid", "U001:Placed/Outbid", "U002:Lost/Outbid", "U001:Placed/Outbid", "U0 | ✅ Pass |
| 81 | Auction close: result values | Winner, Runner Up, Outbid used sensibly | {'Runner Up', 'Outbid', 'Winner'} | ✅ Pass |
| 82 | Mobile: hamburger visible, sidebar hidden | Menu button shown | as expected | ✅ Pass |
| 83 | Mobile: menu opens | Sidebar slides in | as expected | ✅ Pass |
| 84 | Mobile: navigating closes menu | Sidebar hidden, route changed | http://localhost:8123/index.html#/bids | ✅ Pass |
| 85 | Mobile: no horizontal overflow on any page | scrollWidth ≤ viewport | [] | ✅ Pass |
| 86 | Tablet (820px): no horizontal overflow | scrollWidth ≤ viewport | [] | ✅ Pass |
| 87 | Bid results: Withdrawn | Withdrawn bid keeps its record, result Withdrawn | Lost/Withdrawn | ✅ Pass |
| 88 | Notification: auction approaching deadline | A "deadline" notification exists for the user | 3 | ✅ Pass |
| 89 | Notification: auction ended | An "ended" notification exists after closing A002 | 21 | ✅ Pass |
| 90 | Empty states: new user opens every page | No crash, every page renders content | [] | ✅ Pass |
| 91 | Reset demo data | Seed data restored (A002 open again) | active | ✅ Pass |
| 92 | Console errors during run | No JavaScript errors | [] | ✅ Pass |

## Areas covered
Login and registration · dashboard statistics · place bid · invalid bid rejection · bid listing · search and filtering ·
bid detail navigation · bid status updates · bid history recording · auto-bid · analytics updates · PDF export ·
CSV export · Local Storage persistence · dark mode · mobile navigation · responsive layouts (375 px phone, 820 px tablet) ·
logout · notifications · withdraw · auction closing · reset demo data · simulated live bids · bid comparison.

## How PDF and CSV were checked
For each of the five reports the test clicked *Download CSV* and *Download PDF*, saved the files, confirmed the CSV had
a header plus data rows, and confirmed the PDF starts with `%PDF` and ends with `%%EOF`. Separately, one PDF was opened with a
PDF reader (poppler `pdfinfo`/`pdftoppm`): it reported 2 A4 landscape pages and rendered correctly with the summary and table.
CSV was inspected as text; it was not opened in Microsoft Excel.

## Known limitations and observations
1. **Not tested in other browsers.** Only Chromium was used. Firefox, Safari and Edge, and real phones/tablets, were not tested.
   Mobile checks used an emulated 375 px touch viewport and an 820 px viewport, not physical devices.
2. **Competing auto-bids.** When two auto-bid settings compete, they keep outbidding each other until a maximum is reached or the
   safety limit of 100 automatic bids per event is hit. In the test two settings with a maximum of ₹60,000 stopped at ₹59,000 by the
   safety limit and created about 100 bid rows. Loops are prevented, but the result can be capped by the limit instead of the maximums.
3. **Simulation.** There is no real-time server; auto-bid and "live" bids only run while the tab is open. Other bidders are simulated.
4. **Authentication** is simulated and not secure (see README).
5. **Local Storage** is per browser and limited in size; clearing browser data removes all bids and accounts (Reset demo data restores samples).
6. **PDF** uses standard fonts, so ₹ appears as "Rs." in PDF files only.
7. **Accessibility** was designed for (labels, focus styles, aria attributes) but no screen-reader or automated accessibility audit was run.
8. **Visual review** was done by looking at screenshots of each page in light and dark mode and on a phone width; this is a manual judgement, not an automated pass/fail.

## Manual re-test (about 10 minutes, for you)
1. Reset demo data → sign in → note Dashboard numbers.
2. Place bid below minimum (error), then at minimum (success) → check Dashboard, Tracking, History changed.
3. Listing: use every search box and filter, sort, open a bid, go back.
4. Auto-Bid: save a setting, press *Simulate a rival bid*.
5. Reports: download CSV and PDF for each report.
6. Refresh the page (data stays), toggle dark mode, resize to phone width, log out.
