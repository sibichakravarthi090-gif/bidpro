/*
 * seed.js
 * Creates realistic demo data the first time the app opens, and whenever
 * the user clicks "Reset demo data".
 *
 * All dates are calculated from the current time, so there are always auctions
 * that are active, ending soon, upcoming and already finished.
 * The bids are replayed through the same engine functions that real bids use,
 * so statuses, history and notifications are consistent with each other.
 */
(function (root) {
  'use strict';

  const Data = root.BidPro.Data;
  const Engine = root.BidPro.Engine;
  const state = Data.state;

  const DEMO_USER = { email: 'demo@bidpro.in', password: 'Demo@123' };
  const HOUR = 3600 * 1000;

  // Users. U001 is the demo account that the login page fills in for you.
  const USERS = [
    { id: 'U001', name: 'Aarav Sharma', email: DEMO_USER.email },
    { id: 'U002', name: 'Priya Nair', email: 'priya.nair@example.com' },
    { id: 'U003', name: 'Rohan Mehta', email: 'rohan.mehta@example.com' },
    { id: 'U004', name: 'Kavya Iyer', email: 'kavya.iyer@example.com' },
    { id: 'U005', name: 'Arjun Patel', email: 'arjun.patel@example.com' },
    { id: 'U006', name: 'Sneha Reddy', email: 'sneha.reddy@example.com' }
  ];

  // startAgo = hours since the auction opened, endIn = hours until it ends (negative = already ended).
  const AUCTIONS = [
    { id: 'A001', title: 'Vintage Rosewood Writing Desk', category: 'Furniture', startingPrice: 8000, minIncrement: 500, startAgo: 72, endIn: 1.75,
      description: 'Hand-carved rosewood writing desk with brass fittings and three drawers. Restored and in excellent condition.' },
    { id: 'A002', title: 'Apple MacBook Air M1 (Refurbished)', category: 'Electronics', startingPrice: 35000, minIncrement: 1000, startAgo: 48, endIn: 20,
      description: '13-inch MacBook Air, 8 GB RAM, 256 GB SSD. Certified refurbished with a new battery and 6-month warranty.' },
    { id: 'A003', title: 'Handwoven Kanchipuram Silk Saree', category: 'Fashion', startingPrice: 12000, minIncrement: 500, startAgo: 30, endIn: 30,
      description: 'Pure silk saree with traditional zari border. Comes with a matching unstitched blouse piece and authenticity card.' },
    { id: 'A004', title: 'Royal Enfield Classic 350 (2019)', category: 'Vehicles', startingPrice: 95000, minIncrement: 2500, startAgo: 96, endIn: 52,
      description: 'Single-owner motorcycle, 18,400 km driven, regular service history, all papers clear and insurance valid.' },
    { id: 'A005', title: 'Antique Brass Temple Lamp Set', category: 'Collectibles', startingPrice: 4500, minIncrement: 250, startAgo: 20, endIn: 72,
      description: 'Set of three traditional brass lamps (deepam) with intricate engravings. Over 40 years old.' },
    { id: 'A006', title: 'Canon EOS 200D DSLR Kit', category: 'Electronics', startingPrice: 22000, minIncrement: 1000, startAgo: 60, endIn: 104,
      description: '24.1 MP DSLR with an 18-55 mm lens, two batteries, a 64 GB card and a padded camera bag.' },
    { id: 'A007', title: 'Tanjore Painting with Gold Leaf', category: 'Art', startingPrice: 18000, minIncrement: 1000, startAgo: 10, endIn: 120,
      description: 'Original Tanjore painting of Lord Krishna with 22-carat gold leaf work, framed in teak wood.' },
    { id: 'A008', title: 'Silver Coin Collection (1960s)', category: 'Collectibles', startingPrice: 9000, minIncrement: 500, startAgo: 5, endIn: 144,
      description: 'Collection of twelve commemorative silver coins in a protective display album with certificates.' },
    { id: 'A014', title: 'Limited Edition Fountain Pen Set', category: 'Collectibles', startingPrice: 6500, minIncrement: 250, startAgo: -20, endIn: 92,
      description: 'Numbered limited edition fountain pen with two nibs, ink set and a leather presentation case.' },
    { id: 'A009', title: 'Samsung 55" 4K Smart TV', category: 'Electronics', startingPrice: 28000, minIncrement: 1000, startAgo: 200, endIn: -24,
      description: 'Crystal 4K UHD smart television, 2 years old, with remote, wall bracket and original box.' },
    { id: 'A010', title: 'Gold-Plated Jhumka Earring Set', category: 'Jewellery', startingPrice: 6000, minIncrement: 250, startAgo: 150, endIn: -48,
      description: 'Traditional gold-plated jhumkas with pearl drops, packed in a velvet gift box.' },
    { id: 'A011', title: 'Study Table and Chair Combo', category: 'Furniture', startingPrice: 5000, minIncrement: 250, startAgo: 250, endIn: -96,
      description: 'Engineered wood study table with a bookshelf and an ergonomic mesh-back chair.' },
    { id: 'A012', title: 'Bose SoundLink Bluetooth Speaker', category: 'Electronics', startingPrice: 7000, minIncrement: 500, startAgo: 300, endIn: -144,
      description: 'Portable Bluetooth speaker with up to 12 hours of battery life. Includes charging cable and carry pouch.' },
    { id: 'A013', title: 'Vintage Typewriter (1950s)', category: 'Collectibles', startingPrice: 3000, minIncrement: 200, startAgo: 400, endIn: -216,
      description: 'Fully working manual typewriter with a new ribbon. A lovely piece for collectors and writers.' },
    { id: 'A015', title: 'Gold-Plated Photo Frame Set', category: 'Art', startingPrice: 2000, minIncrement: 100, startAgo: 180, endIn: -72,
      description: 'Set of three ornate gold-plated photo frames in assorted sizes.' }
  ];

  // Bids: [bidderId, amount, type, hoursAgo, options]. Listed oldest first.
  const BIDS = {
    A001: [['U003', 8000, 'Manual Bid', 70], ['U001', 8500, 'Manual Bid', 52], ['U004', 9000, 'Manual Bid', 30],
           ['U001', 9500, 'Incremental Bid', 20], ['U003', 10000, 'Manual Bid', 6]],
    A002: [['U002', 35000, 'Manual Bid', 44], ['U005', 36000, 'Manual Bid', 30], ['U001', 37000, 'Manual Bid', 22],
           ['U002', 38000, 'Incremental Bid', 12], ['U001', 39000, 'Max Bid', 3], ['U005', 40000, 'Manual Bid', 2.5],
           ['U001', 41000, 'Proxy Bid', 2.49]],
    A003: [['U004', 12000, 'Manual Bid', 28], ['U006', 12500, 'Incremental Bid', 20], ['U005', 13000, 'Manual Bid', 9],
           ['U001', 13500, 'Manual Bid', 2]],
    A004: [['U002', 95000, 'Manual Bid', 90], ['U001', 97500, 'Manual Bid', 70], ['U005', 100000, 'Manual Bid', 40],
           ['U001', 102500, 'Incremental Bid', 25], ['U005', 105000, 'Manual Bid', 8]],
    A005: [['U006', 4500, 'Manual Bid', 18], ['U003', 4750, 'Incremental Bid', 5]],
    A006: [['U001', 22000, 'Manual Bid', 55], ['U004', 23000, 'Incremental Bid', 40], ['U001', 24000, 'Manual Bid', 26],
           ['U001', 25000, 'Manual Bid', 1]],
    A007: [['U005', 18000, 'Manual Bid', 8], ['U006', 19000, 'Incremental Bid', 3]],
    A008: [['U002', 9000, 'Manual Bid', 2]],
    A009: [['U002', 28000, 'Manual Bid', 190], ['U003', 29000, 'Manual Bid', 170], ['U001', 30000, 'Manual Bid', 150],
           ['U003', 31000, 'Incremental Bid', 120], ['U001', 33000, 'Manual Bid', 90], ['U005', 34000, 'Manual Bid', 60],
           ['U001', 35000, 'Manual Bid', 30]],
    A010: [['U004', 6000, 'Manual Bid', 140], ['U001', 6250, 'Incremental Bid', 120], ['U006', 6500, 'Incremental Bid', 100],
           ['U001', 7000, 'Manual Bid', 80], ['U004', 7250, 'Incremental Bid', 60]],
    A011: [['U001', 5000, 'Manual Bid', 240], ['U003', 5250, 'Incremental Bid', 200], ['U001', 5500, 'Auto Bid', 199.9],
           ['U003', 5750, 'Manual Bid', 150], ['U001', 6000, 'Auto Bid', 149.9]],
    A012: [['U002', 7000, 'Manual Bid', 290], ['U001', 7500, 'Manual Bid', 270], ['U002', 8000, 'Manual Bid', 250],
           ['U001', 8500, 'Manual Bid', 220], ['U003', 9000, 'Max Bid', 190], ['U002', 9500, 'Manual Bid', 160]],
    A013: [['U005', 3000, 'Manual Bid', 390], ['U001', 3200, 'Manual Bid', 350],
           ['U001', 3400, 'Manual Bid', 300, { withdrawnHoursAgo: 280 }], ['U006', 3600, 'Incremental Bid', 250]],
    A015: [['U003', 2000, 'Manual Bid', 170], ['U006', 2200, 'Manual Bid', 120], ['U004', 2400, 'Incremental Bid', 90]]
  };

  /** Delete everything and rebuild the demo data set. */
  function run() {
    Data.clearAll();
    const now = Engine.nowMs();
    const at = function (hoursAgo) { return new Date(now - hoursAgo * HOUR).toISOString(); };

    USERS.forEach(function (u) {
      state.users.push({
        id: u.id, name: u.name, email: u.email,
        passwordHash: Data.hashPassword(DEMO_USER.password),
        createdAt: at(24 * 30)
      });
    });

    AUCTIONS.forEach(function (a) {
      state.auctions.push({
        id: a.id, title: a.title, category: a.category, description: a.description,
        startingPrice: a.startingPrice, minIncrement: a.minIncrement,
        startTime: at(a.startAgo),
        endTime: new Date(now + a.endIn * HOUR).toISOString(),
        status: a.startAgo < 0 ? 'upcoming' : 'active', // closed ones are closed after their bids are replayed
        currentBid: 0, highestBidId: null, highestBidderId: null,
        winnerId: null, winningBidId: null, finalPrice: null, deadlineWarned: false
      });
    });

    // Auto-bid settings for the demo user (one active Max Bid ceiling, one finished auto-bid).
    state.autoBids.push({
      id: 'AB001', userId: 'U001', auctionId: 'A002', maxAmount: 45000, increment: 1000, active: true, source: 'max',
      exhausted: false, bidsPlaced: 1, lastBidAt: at(2.49), lastBidAmount: 41000, createdAt: at(3), updatedAt: at(3)
    });
    state.autoBids.push({
      id: 'AB002', userId: 'U001', auctionId: 'A011', maxAmount: 7000, increment: 250, active: true, source: 'auto',
      exhausted: false, bidsPlaced: 2, lastBidAt: at(149.9), lastBidAmount: 6000, createdAt: at(205), updatedAt: at(205)
    });

    // Replay every bid through the engine so history, statuses and notifications are produced naturally.
    Object.keys(BIDS).forEach(function (auctionId) {
      const auction = Engine.getAuction(auctionId);
      BIDS[auctionId].forEach(function (row) {
        const options = row[4] || {};
        const bid = Engine.createBidRecord(auction, row[0], row[1], row[2], at(row[3]));
        Engine.recordBid(bid);
        if (options.withdrawnHoursAgo) {
          bid.status = 'Lost';
          bid.result = 'Withdrawn';
          Engine.addHistory({
            bidId: bid.id, auctionId: auctionId, bidderId: bid.bidderId, previousAmount: bid.amount, newAmount: 0,
            changeType: 'Bid Withdrawn', timestamp: at(options.withdrawnHoursAgo)
          });
          Engine.recomputeAuction(auctionId);
        }
      });
    });

    // Finish the auctions whose end time has already passed.
    state.auctions.forEach(function (auction) {
      if (Date.parse(auction.endTime) <= now) Engine.closeAuction(auction);
    });

    // Older notifications count as already read; the three newest for the demo user stay unread.
    state.notifications.forEach(function (n) { n.read = true; });
    state.notifications
      .filter(function (n) { return n.userId === 'U001'; })
      .sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : -1; })
      .slice(0, 3)
      .forEach(function (n) { n.read = false; });

    Engine.syncAuctionStates(); // adds the "ending soon" warning for auctions close to their deadline
    Data.save();
  }

  root.BidPro.Seed = { run: run, DEMO_USER: DEMO_USER };
})(typeof window !== 'undefined' ? window : globalThis);
