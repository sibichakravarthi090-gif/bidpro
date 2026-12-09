# Guided Demo – module by module

Follow these steps once before your review. Start with **Reset demo data** so everyone sees the same numbers.
(Amounts below are from the first run of the demo data and may differ slightly after you place bids.)

## 0. Sign in
1. Open the site. On the login page click **Fill demo credentials → Sign in**.
2. Try a wrong password first to show the error message. Then try **Create an account** to show registration
   validation (empty form, invalid email, short password, mismatched passwords, duplicate email).

## 1. Dashboard
- Six cards: **Total bids, Active bids, Winning bids, Losing bids, Total amount spent, Active auctions**.
- *Winning* here counts both **Won (final)** and **Winning now (live)**; the subtitle on the card splits them.
- Below: bidding activity line chart, win-rate card with donut chart, **Recent bidding activity**, **Recent auctions**
  and **Upcoming deadlines**.
- Click a card: it opens the matching list (for example "Losing bids" opens Bid Tracking filtered to Outbid).

## 2. Place Bid (and watch every other page change)
1. Open **Place Bid**. Pick an auction where somebody else is leading (for example *Vintage Rosewood Writing Desk*).
2. Note the highest bid, minimum increment and the **Next minimum bid** in the panel.
3. Type an amount **below** the minimum → red error explains the minimum and why. Try letters, an empty box, `-500`.
4. Type exactly the minimum → short "processing" spinner, then a success message.
5. Observe: highest bid updated, your bid is **Winning**, the previous leader's bid is **Outbid**, the bell shows
   notifications, and the Dashboard total bids went up by one.
6. Try the other bid types: **Incremental Bid** (raise by N increments) and **Max Bid** (BidPro bids the minimum
   now and defends your maximum).
7. **Bid increment calculator** (bottom of the panel): click an amount chip to fill the form, or enter a budget to see
   the highest bid you can afford.

## 3. Bid Listing
- Search by auction name, search by bidder, filter by status, type and amount range, sort by clicking a column
  heading, page through results, **Clear filters**.
- Enter min greater than max to see the amount error.
- Tick two or three bids and press **Compare** (bonus feature).

## 4. Bid Detail
- Click any row. You see Bid ID, Auction ID/name, bidder, amount, type, status, timestamp, auction closing date,
  all bids on that auction, and the bidding-history rows. **Back to Bid Listing** returns to the table.
- A **Winning (Live)** bid shows a note that it can still change. A **Won (Final)** bid is permanent.

## 5. Bid Tracking
- Six status cards: Placed, Winning, Outbid, Won, Lost, Pending (click one to filter).
- The yellow note explains **Winning ≠ Won**.
- "Open auctions you are in" shows your position and time left, and the notification feed lists outbid,
  highest-bidder, deadline and auction-ended messages.

## 6. Bid History
- Every change in a highest bid is stored with previous amount, new amount, bidder, auction, timestamp and change
  type. Search, filter by change type or auction, and switch between newest-first and oldest-first.
- Records are never deleted: place another bid and the older rows are still there.

## 7. Auto-Bid Settings
1. Choose an auction where you are not leading.
2. Enter a maximum (for example ₹10,000 more than the current bid) and an increment, keep **Active** ticked, **Save**.
3. BidPro immediately bids for you if you are not leading. When another bidder bids, your auto-bid answers with
   *their bid + your increment* until the maximum is reached.
4. The table shows the status, bids placed and the **remaining budget** bar. You can deactivate, edit and delete a setting.
5. The page includes a **simulation panel** where you can make a rival bid to watch the auto-bid respond.
6. Try a maximum that is below the next valid bid: validation error.
7. Read the yellow box: this is a front-end simulation, not a real-time server.

## 8. Bid Analytics
- Success rate, total spending, average bid, plus charts for winning vs losing, bid types, bidding activity over time,
  bids per auction and spending by auction. Place a bid, come back, and the numbers have changed.

## 9. Reports
1. Pick one of the five reports, optionally set **From/To** dates, read the **preview**.
2. **Download CSV** (opens in Excel/Sheets) and **Download PDF**.
3. Set From later than To to see the validation message; a future date range shows an empty-state message.

## 10. Bonus: Live, theme, mobile
- Turn on **Live** in the top bar: every ~9 seconds a simulated bidder places a bid on a random open auction and
  you receive notifications.
- Click the moon/sun for dark mode (it is remembered after refresh).
- Shrink the browser to phone width (or DevTools device toolbar): hamburger menu, tables become stacked cards.
