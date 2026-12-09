/*
 * engine.js
 * The "brain" of BidPro: bid validation, placing bids, status calculation,
 * auto-bidding, auction closing, notifications and simulated live bidders.
 *
 * Nothing in this file draws anything on the page. It only reads and changes the
 * data arrays in Data.state, then saves them. The user-interface code (script.js)
 * calls these functions and shows the results.
 *
 * IMPORTANT: this is a front-end SIMULATION. Everything runs inside one browser tab,
 * so there is no real-time server and no other real bidders.
 */
(function (root) {
  'use strict';

  const Data = root.BidPro.Data;
  const Utils = root.BidPro.Utils;
  const state = Data.state;

  const CONFIG = {
    MAX_BID_AMOUNT: 100000000,          // upper limit to catch typing mistakes (₹10 crore)
    MAX_AUTO_BID_ROUNDS: 100,           // safety limit that prevents endless auto-bid loops
    DEADLINE_WARNING_MS: 2 * 60 * 60 * 1000, // "ending soon" notification threshold (2 hours)
    MAX_NOTIFICATIONS: 300
  };

  // The clock can be moved forward for testing (for example to make an auction end).
  let clockOffsetMs = 0;
  function nowMs() { return Date.now() + clockOffsetMs; }
  function setClockOffset(ms) { clockOffsetMs = ms; }
  function nowIso() { return new Date(nowMs()).toISOString(); }

  // ---------- simple lookups ----------

  function getUser(id) { return state.users.find(function (u) { return u.id === id; }) || null; }
  function getAuction(id) { return state.auctions.find(function (a) { return a.id === id; }) || null; }
  function getBid(id) { return state.bids.find(function (b) { return b.id === id; }) || null; }
  function getAutoBid(id) { return state.autoBids.find(function (s) { return s.id === id; }) || null; }

  function userName(id) {
    const user = getUser(id);
    return user ? user.name : 'Unknown bidder';
  }

  function auctionTitle(id) {
    const auction = getAuction(id);
    return auction ? auction.title : 'Unknown auction';
  }

  /** An auction accepts bids only while its status is "active" and the end time has not passed. */
  function isAuctionOpen(auction) {
    return !!auction && auction.status === 'active' && Date.parse(auction.endTime) > nowMs();
  }

  function hasBids(auction) { return !!auction.highestBidId; }

  /** The smallest amount that is currently allowed as a bid. */
  function getMinimumBid(auction) {
    return hasBids(auction) ? auction.currentBid + auction.minIncrement : auction.startingPrice;
  }

  /**
   * Bids that count for "who is winning": not Pending and not Withdrawn,
   * sorted by highest amount first (earlier bid wins a tie).
   */
  function getValidBids(auctionId) {
    return state.bids
      .filter(function (b) { return b.auctionId === auctionId && b.status !== 'Pending' && b.result !== 'Withdrawn'; })
      .sort(function (a, b) {
        if (b.amount !== a.amount) return b.amount - a.amount;
        if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? -1 : 1;
        return a.id < b.id ? -1 : 1;
      });
  }

  function getBidsForAuction(auctionId) {
    return state.bids.filter(function (b) { return b.auctionId === auctionId; });
  }

  // ---------- notifications and history ----------

  /** Add a notification for one user. `type` is: outbid, highest, deadline, ended, autobid or info. */
  function addNotification(userId, type, message, auctionId, atIso) {
    state.notifications.push({
      id: Data.nextId('N', state.notifications, 4),
      userId: userId,
      type: type,
      message: message,
      auctionId: auctionId || null,
      timestamp: atIso || nowIso(),
      read: false
    });
    if (state.notifications.length > CONFIG.MAX_NOTIFICATIONS) {
      state.notifications.splice(0, state.notifications.length - CONFIG.MAX_NOTIFICATIONS);
    }
  }

  /** History records are only ever added, never edited or deleted. */
  function addHistory(entry) {
    const record = {
      id: Data.nextId('H', state.history, 4),
      bidId: entry.bidId || null,
      auctionId: entry.auctionId,
      bidderId: entry.bidderId,
      previousAmount: typeof entry.previousAmount === 'number' ? entry.previousAmount : null,
      newAmount: entry.newAmount,
      changeType: entry.changeType,
      timestamp: entry.timestamp || nowIso()
    };
    state.history.push(record);
    return record;
  }

  // ---------- validation ----------

  /**
   * Check a bid amount before it is accepted.
   * Returns { ok, amount, minimum, code, error }.
   */
  function validateBidAmount(auctionId, bidderId, rawAmount) {
    const auction = getAuction(auctionId);
    if (!getUser(bidderId)) return { ok: false, code: 'NO_USER', error: 'Please sign in again to place a bid.' };
    if (!auction) return { ok: false, code: 'NO_AUCTION', error: 'This auction could not be found.' };
    if (auction.status === 'upcoming') return { ok: false, code: 'NOT_STARTED', error: 'This auction has not started yet.' };
    if (!isAuctionOpen(auction)) return { ok: false, code: 'CLOSED', error: 'This auction has ended and no longer accepts bids.' };

    const minimum = getMinimumBid(auction);
    const amount = Utils.parseAmount(rawAmount);

    if (rawAmount === '' || rawAmount === null || rawAmount === undefined || Number.isNaN(amount)) {
      return { ok: false, code: 'INVALID', minimum: minimum, error: 'Enter a valid bid amount using numbers only.' };
    }
    if (!Number.isInteger(amount)) {
      return { ok: false, code: 'INVALID', minimum: minimum, error: 'Enter a whole number of rupees (no decimals).' };
    }
    if (amount <= 0) {
      return { ok: false, code: 'INVALID', minimum: minimum, error: 'The bid amount must be greater than zero.' };
    }
    if (amount > CONFIG.MAX_BID_AMOUNT) {
      return { ok: false, code: 'TOO_HIGH', minimum: minimum, error: 'That amount is above the allowed limit of ' + Utils.formatINR(CONFIG.MAX_BID_AMOUNT) + '.' };
    }
    if (amount < minimum) {
      const reason = hasBids(auction)
        ? 'the current highest bid ' + Utils.formatINR(auction.currentBid) + ' plus the minimum increment ' + Utils.formatINR(auction.minIncrement)
        : 'the starting price';
      return { ok: false, code: 'TOO_LOW', minimum: minimum, error: 'Your bid is too low. The minimum allowed bid is ' + Utils.formatINR(minimum) + ' (' + reason + ').' };
    }
    return { ok: true, amount: amount, minimum: minimum };
  }

  // ---------- statuses ----------

  /**
   * Recalculate the winner and every bid status for one auction.
   *
   * Active auction:
   *   highest bid                    -> Winning  (only temporary: it can still be beaten)
   *   same bidder's lower bids       -> Placed   (superseded by that bidder's own higher bid)
   *   other bidders' lower bids      -> Outbid
   * Closed auction (final):
   *   highest bid                    -> Won  / Winner
   *   best bid from a different user -> Lost / Runner Up
   *   every other bid                -> Lost (or Placed for the winner's own earlier bids) / Outbid
   */
  function recomputeAuction(auctionId) {
    const auction = getAuction(auctionId);
    if (!auction) return;

    const valid = getValidBids(auctionId);
    const top = valid[0] || null;
    const closed = auction.status === 'closed';

    auction.currentBid = top ? top.amount : 0;
    auction.highestBidId = top ? top.id : null;
    auction.highestBidderId = top ? top.bidderId : null;

    if (closed) {
      auction.winnerId = top ? top.bidderId : null;
      auction.winningBidId = top ? top.id : null;
      auction.finalPrice = top ? top.amount : null;
    }
    if (!top) return;

    const runnerUp = closed ? valid.find(function (b) { return b.bidderId !== top.bidderId; }) : null;

    valid.forEach(function (bid) {
      if (bid.id === top.id) {
        bid.status = closed ? 'Won' : 'Winning';
        bid.result = closed ? 'Winner' : 'Ongoing';
      } else if (bid.bidderId === top.bidderId) {
        bid.status = 'Placed';
        bid.result = closed ? 'Outbid' : 'Ongoing';
      } else if (closed) {
        bid.status = 'Lost';
        bid.result = runnerUp && bid.id === runnerUp.id ? 'Runner Up' : 'Outbid';
      } else {
        bid.status = 'Outbid';
        bid.result = 'Outbid';
      }
    });
  }

  function recomputeAll() {
    state.auctions.forEach(function (auction) { recomputeAuction(auction.id); });
  }

  // ---------- placing bids ----------

  function createBidRecord(auction, bidderId, amount, type, timestamp) {
    const bid = {
      id: Data.nextId('B', state.bids, 4),
      auctionId: auction.id,
      bidderId: bidderId,
      amount: amount,
      type: type,
      status: 'Pending',
      result: 'Ongoing',
      timestamp: timestamp || nowIso()
    };
    state.bids.push(bid);
    return bid;
  }

  /**
   * Accept a bid that is already stored as Pending: write its history record, recompute
   * statuses and send the outbid / highest-bidder notifications.
   * Used for manual bids, auto-bids and for the seeded demo data.
   */
  function recordBid(bid) {
    const auction = getAuction(bid.auctionId);
    const previousTop = auction.highestBidId ? getBid(auction.highestBidId) : null;
    const previousAmount = previousTop ? previousTop.amount : null;

    let changeType = 'Bid Placed';
    if (previousTop) {
      if (previousTop.bidderId === bid.bidderId) changeType = 'Own Bid Raised';
      else if (bid.type === 'Auto Bid' || bid.type === 'Proxy Bid') changeType = 'Auto Bid Raised';
      else changeType = 'Bid Raised';
    }

    bid.status = 'Placed';
    addHistory({
      bidId: bid.id,
      auctionId: bid.auctionId,
      bidderId: bid.bidderId,
      previousAmount: previousAmount,
      newAmount: bid.amount,
      changeType: changeType,
      timestamp: bid.timestamp
    });

    recomputeAuction(bid.auctionId);

    // Notifications: the previous leader was outbid, the new leader is now winning.
    if (previousTop && previousTop.bidderId !== bid.bidderId) {
      addNotification(previousTop.bidderId, 'outbid',
        'You were outbid on "' + auction.title + '". The new highest bid is ' + Utils.formatINR(bid.amount) + ' by ' + userName(bid.bidderId) + '.',
        auction.id, bid.timestamp);
    }
    if (auction.highestBidId === bid.id && (!previousTop || previousTop.bidderId !== bid.bidderId)) {
      addNotification(bid.bidderId, 'highest',
        'You are now the highest bidder on "' + auction.title + '" with ' + Utils.formatINR(bid.amount) + '.',
        auction.id, bid.timestamp);
    }
  }

  /**
   * Step 1 of placing a bid: validate and store the bid as "Pending".
   * The interface shows a short processing spinner, then calls confirmBid().
   *
   * params: { auctionId, bidderId, type, amount, maxAmount }
   *   - Manual Bid / Incremental Bid use `amount`
   *   - Max Bid uses `maxAmount` (the amount placed is the current minimum bid)
   * Returns { ok, bid, error, ceilingOnly }.
   */
  function submitBid(params) {
    const type = params.type || 'Manual Bid';
    if (!Data.BID_TYPES[type] || Data.BID_TYPES[type].system) {
      return { ok: false, error: 'Please choose Manual Bid, Incremental Bid or Max Bid.' };
    }

    const auction = getAuction(params.auctionId);
    let amountInput = params.amount;

    if (type === 'Max Bid') {
      // The amount placed for a Max Bid is always the current minimum bid (see below).
      const openCheck = validateBidAmount(params.auctionId, params.bidderId, auction ? getMinimumBid(auction) : 0);
      if (!openCheck.ok) return { ok: false, error: openCheck.error };

      const maxAmount = Utils.parseAmount(params.maxAmount);
      if (Number.isNaN(maxAmount) || !Number.isInteger(maxAmount) || maxAmount <= 0) {
        return { ok: false, error: 'Enter your maximum bid as a whole number of rupees.' };
      }
      if (maxAmount > CONFIG.MAX_BID_AMOUNT) {
        return { ok: false, error: 'The maximum bid is above the allowed limit of ' + Utils.formatINR(CONFIG.MAX_BID_AMOUNT) + '.' };
      }
      const minimum = getMinimumBid(auction);
      if (maxAmount < minimum) {
        return { ok: false, error: 'Your maximum must be at least the minimum bid of ' + Utils.formatINR(minimum) + '.' };
      }

      // If you already lead, only the ceiling changes: no extra bid is placed against yourself.
      if (auction.highestBidderId === params.bidderId) {
        upsertAutoBid({ userId: params.bidderId, auctionId: auction.id, maxAmount: maxAmount, increment: auction.minIncrement, source: 'max', active: true });
        Data.save();
        return { ok: true, bid: null, ceilingOnly: true };
      }
      const bid = createBidRecord(auction, params.bidderId, minimum, 'Max Bid');
      bid.maxAmount = maxAmount;
      Data.save('bids');
      return { ok: true, bid: bid };
    }

    if (type === 'Incremental Bid' && auction && !params.amount) {
      amountInput = getMinimumBid(auction);
    }

    const check = validateBidAmount(params.auctionId, params.bidderId, amountInput);
    if (!check.ok) return { ok: false, error: check.error, code: check.code, minimum: check.minimum };

    const bid = createBidRecord(auction, params.bidderId, check.amount, type);
    Data.save('bids');
    return { ok: true, bid: bid };
  }

  /**
   * Step 2: confirm a Pending bid. The auction is checked again, because something may
   * have changed while the bid was processing (for example, someone else bid first).
   * Returns { ok, bid, status, autoBidsPlaced, error }.
   */
  function confirmBid(bidId) {
    const bid = getBid(bidId);
    if (!bid || bid.status !== 'Pending') return { ok: false, error: 'This bid is not waiting for confirmation.' };
    const auction = getAuction(bid.auctionId);

    // A Max Bid always uses the current minimum, even if it moved while processing.
    if (bid.type === 'Max Bid' && auction) bid.amount = Math.max(bid.amount, getMinimumBid(auction));

    const check = validateBidAmount(bid.auctionId, bid.bidderId, bid.amount);
    if (!check.ok || (bid.maxAmount && bid.amount > bid.maxAmount)) {
      bid.status = 'Lost';
      bid.result = 'Withdrawn';
      bid.note = 'Rejected: ' + (check.error || 'amount is above your maximum');
      Data.save('bids');
      return { ok: false, rejected: true, error: check.error || 'Your maximum is lower than the new minimum bid.' };
    }

    recordBid(bid);
    if (bid.type === 'Max Bid' && bid.maxAmount) {
      upsertAutoBid({ userId: bid.bidderId, auctionId: bid.auctionId, maxAmount: bid.maxAmount, increment: auction.minIncrement, source: 'max', active: true });
    }
    const autoBidsPlaced = runAutoBids(bid.auctionId);
    Data.save();
    return { ok: true, bid: bid, status: bid.status, autoBidsPlaced: autoBidsPlaced };
  }

  /** Submit and confirm in one call (used by tests, seed data and the live simulation). */
  function placeBid(params) {
    const submitted = submitBid(params);
    if (!submitted.ok || !submitted.bid) return submitted;
    return confirmBid(submitted.bid.id);
  }

  /** Confirm bids that were left Pending (for example, the tab was closed during processing). */
  function confirmPendingBids() {
    state.bids.filter(function (b) { return b.status === 'Pending'; }).forEach(function (b) { confirmBid(b.id); });
  }

  /** The bidder withdraws one of their own bids while the auction is still open. */
  function withdrawBid(bidId, userId) {
    const bid = getBid(bidId);
    if (!bid) return { ok: false, error: 'Bid not found.' };
    if (bid.bidderId !== userId) return { ok: false, error: 'You can only withdraw your own bids.' };
    const auction = getAuction(bid.auctionId);
    if (!isAuctionOpen(auction)) return { ok: false, error: 'Bids can only be withdrawn while the auction is open.' };
    if (bid.result === 'Withdrawn') return { ok: false, error: 'This bid was already withdrawn.' };
    if (bid.status === 'Pending') return { ok: false, error: 'This bid is still being processed.' };

    const previousTopBidder = auction.highestBidderId;
    bid.status = 'Lost';
    bid.result = 'Withdrawn';
    addHistory({ bidId: bid.id, auctionId: auction.id, bidderId: userId, previousAmount: bid.amount, newAmount: 0, changeType: 'Bid Withdrawn' });

    // Withdrawing also pauses your auto-bid on this auction so it does not instantly rebid.
    state.autoBids.forEach(function (s) {
      if (s.userId === userId && s.auctionId === auction.id) s.active = false;
    });

    recomputeAuction(auction.id);
    addNotification(userId, 'info', 'You withdrew your ' + Utils.formatINR(bid.amount) + ' bid on "' + auction.title + '".', auction.id);
    if (auction.highestBidderId && auction.highestBidderId !== previousTopBidder) {
      addNotification(auction.highestBidderId, 'highest', 'You are now the highest bidder on "' + auction.title + '" with ' + Utils.formatINR(auction.currentBid) + '.', auction.id);
    }
    runAutoBids(auction.id);
    Data.save();
    return { ok: true, bid: bid };
  }

  // ---------- auto-bidding ----------

  /** Describe the state of an auto-bid setting in one word for the interface. */
  function autoBidStatus(setting) {
    const auction = getAuction(setting.auctionId);
    if (!auction || auction.status === 'closed') return 'Ended';
    if (!setting.active) return 'Paused';
    if (setting.exhausted) return 'Limit reached';
    return 'Active';
  }

  /** Create or update the one auto-bid setting a user can have per auction. */
  function upsertAutoBid(input) {
    let setting = state.autoBids.find(function (s) { return s.userId === input.userId && s.auctionId === input.auctionId; });
    if (!setting) {
      setting = {
        id: Data.nextId('AB', state.autoBids, 3),
        userId: input.userId,
        auctionId: input.auctionId,
        maxAmount: input.maxAmount,
        increment: input.increment,
        active: input.active !== false,
        source: input.source || 'auto',
        exhausted: false,
        bidsPlaced: 0,
        lastBidAt: null,
        lastBidAmount: null,
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      state.autoBids.push(setting);
    } else {
      setting.maxAmount = input.maxAmount;
      setting.increment = input.increment;
      setting.active = input.active !== false;
      setting.source = input.source || setting.source;
      setting.exhausted = false;
      setting.updatedAt = nowIso();
    }
    return setting;
  }

  /**
   * Validate and save an Auto-Bid configuration from the settings form.
   * input: { userId, auctionId, maxAmount, increment, active }
   */
  function saveAutoBidSettings(input) {
    const auction = getAuction(input.auctionId);
    if (!getUser(input.userId)) return { ok: false, error: 'Please sign in again.' };
    if (!auction) return { ok: false, error: 'Please select an auction.' };
    if (!isAuctionOpen(auction)) return { ok: false, error: 'Auto-bid can only be set on auctions that are currently open.' };

    const maxAmount = Utils.parseAmount(input.maxAmount);
    const increment = Utils.parseAmount(input.increment);
    if (Number.isNaN(maxAmount) || !Number.isInteger(maxAmount) || maxAmount <= 0) {
      return { ok: false, field: 'maxAmount', error: 'Enter the maximum bid as a whole number of rupees.' };
    }
    if (Number.isNaN(increment) || !Number.isInteger(increment) || increment <= 0) {
      return { ok: false, field: 'increment', error: 'Enter the bid increment as a whole number of rupees.' };
    }
    if (increment < auction.minIncrement) {
      return { ok: false, field: 'increment', error: 'The increment must be at least the auction\'s minimum increment of ' + Utils.formatINR(auction.minIncrement) + '.' };
    }
    if (maxAmount > CONFIG.MAX_BID_AMOUNT) {
      return { ok: false, field: 'maxAmount', error: 'The maximum is above the allowed limit of ' + Utils.formatINR(CONFIG.MAX_BID_AMOUNT) + '.' };
    }
    const minimum = getMinimumBid(auction);
    if (maxAmount < minimum) {
      return { ok: false, field: 'maxAmount', error: 'The maximum must be at least the next valid bid of ' + Utils.formatINR(minimum) + '.' };
    }
    if (increment > maxAmount) {
      return { ok: false, field: 'increment', error: 'The increment cannot be larger than the maximum bid.' };
    }

    const existing = state.autoBids.find(function (s) { return s.userId === input.userId && s.auctionId === input.auctionId; });
    const setting = upsertAutoBid({
      userId: input.userId,
      auctionId: input.auctionId,
      maxAmount: maxAmount,
      increment: increment,
      active: input.active !== false,
      source: 'auto' // settings made on the Auto-Bid page always create "Auto Bid" type bids
    });

    const placed = setting.active ? runAutoBids(auction.id) : 0;
    Data.save();
    return { ok: true, setting: setting, created: !existing, autoBidsPlaced: placed };
  }

  function setAutoBidActive(settingId, userId, active) {
    const setting = getAutoBid(settingId);
    if (!setting || setting.userId !== userId) return { ok: false, error: 'Auto-bid setting not found.' };
    const auction = getAuction(setting.auctionId);
    if (active) {
      if (!isAuctionOpen(auction)) return { ok: false, error: 'This auction has ended, so auto-bid cannot be activated.' };
      setting.exhausted = false;
    }
    setting.active = !!active;
    setting.updatedAt = nowIso();
    const placed = setting.active ? runAutoBids(setting.auctionId) : 0;
    Data.save();
    return { ok: true, setting: setting, autoBidsPlaced: placed };
  }

  function deleteAutoBid(settingId, userId) {
    const index = state.autoBids.findIndex(function (s) { return s.id === settingId && s.userId === userId; });
    if (index === -1) return { ok: false, error: 'Auto-bid setting not found.' };
    state.autoBids.splice(index, 1);
    Data.save('autoBids');
    return { ok: true };
  }

  /**
   * Let active auto-bid settings answer the current highest bid.
   *
   * Rules:
   *  - A setting only reacts when its owner is NOT the highest bidder.
   *  - The reply is  current highest bid + the setting's increment.
   *  - If that reply is above the owner's maximum, nothing is bid and the setting is
   *    marked "Limit reached" (the owner is notified once).
   *  - Every reply raises the price, and the loop is also capped at MAX_AUTO_BID_ROUNDS,
   *    so two competing auto-bids can never run forever.
   * Returns the number of auto bids that were placed.
   */
  function runAutoBids(auctionId) {
    const auction = getAuction(auctionId);
    let placed = 0;

    for (let round = 0; round < CONFIG.MAX_AUTO_BID_ROUNDS; round++) {
      if (!isAuctionOpen(auction)) break;
      const top = auction.highestBidId ? getBid(auction.highestBidId) : null;

      const settings = state.autoBids
        .filter(function (s) { return s.auctionId === auctionId && s.active; })
        .sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; });

      let responder = null;
      for (let i = 0; i < settings.length; i++) {
        const setting = settings[i];
        if (top && setting.userId === top.bidderId) continue; // already leading
        const step = Math.max(setting.increment, auction.minIncrement);
        const nextAmount = top ? top.amount + step : auction.startingPrice;
        if (nextAmount > setting.maxAmount) {
          if (!setting.exhausted) {
            setting.exhausted = true;
            addNotification(setting.userId, 'autobid',
              'Your auto-bid limit of ' + Utils.formatINR(setting.maxAmount) + ' was reached on "' + auction.title + '". You are no longer being defended.', auction.id);
          }
          continue;
        }
        responder = { setting: setting, amount: nextAmount };
        break;
      }
      if (!responder) break;

      const setting = responder.setting;
      setting.exhausted = false;
      const bid = createBidRecord(auction, setting.userId, responder.amount, setting.source === 'max' ? 'Proxy Bid' : 'Auto Bid');
      recordBid(bid);
      setting.bidsPlaced += 1;
      setting.lastBidAt = bid.timestamp;
      setting.lastBidAmount = bid.amount;
      addNotification(setting.userId, 'autobid',
        'Auto-bid placed ' + Utils.formatINR(bid.amount) + ' on "' + auction.title + '". ' +
        Utils.formatINR(Math.max(0, setting.maxAmount - bid.amount)) + ' remains before your maximum.', auction.id);
      placed++;
    }
    return placed;
  }

  // ---------- auction lifecycle ----------

  function participantIds(auctionId) {
    const ids = {};
    getValidBids(auctionId).forEach(function (b) { ids[b.bidderId] = true; });
    state.autoBids.forEach(function (s) { if (s.auctionId === auctionId) ids[s.userId] = true; });
    return Object.keys(ids);
  }

  /** Finish an auction: decide the winner, set final results, notify everyone involved. */
  function closeAuction(auction) {
    auction.status = 'closed';

    // Any bid still processing when the auction ends is rejected.
    getBidsForAuction(auction.id).forEach(function (b) {
      if (b.status === 'Pending') { b.status = 'Lost'; b.result = 'Withdrawn'; b.note = 'Rejected: the auction ended.'; }
    });

    recomputeAuction(auction.id);
    state.autoBids.forEach(function (s) { if (s.auctionId === auction.id) s.active = false; });

    const winningBid = auction.winningBidId ? getBid(auction.winningBidId) : null;
    if (winningBid) {
      addHistory({
        bidId: winningBid.id, auctionId: auction.id, bidderId: winningBid.bidderId,
        previousAmount: winningBid.amount, newAmount: winningBid.amount, changeType: 'Auction Closed',
        timestamp: auction.endTime
      });
    }

    participantIds(auction.id).forEach(function (userId) {
      if (winningBid && winningBid.bidderId === userId) {
        addNotification(userId, 'ended',
          'Auction ended: you won "' + auction.title + '" with a final bid of ' + Utils.formatINR(winningBid.amount) + '. Congratulations!',
          auction.id, auction.endTime);
      } else if (winningBid) {
        addNotification(userId, 'ended',
          'Auction ended: "' + auction.title + '" was won by ' + userName(winningBid.bidderId) + ' for ' + Utils.formatINR(winningBid.amount) + '.',
          auction.id, auction.endTime);
      }
    });
  }

  /** Warn participants when an open auction is within DEADLINE_WARNING_MS of its end. */
  function checkDeadlines() {
    const now = nowMs();
    const warned = [];
    state.auctions.forEach(function (auction) {
      if (!isAuctionOpen(auction) || auction.deadlineWarned) return;
      const remaining = Date.parse(auction.endTime) - now;
      if (remaining > CONFIG.DEADLINE_WARNING_MS) return;
      auction.deadlineWarned = true;
      warned.push(auction.id);
      participantIds(auction.id).forEach(function (userId) {
        addNotification(userId, 'deadline',
          '"' + auction.title + '" ends in ' + Utils.timeLeft(auction.endTime, now).text + '. Current highest bid: ' + Utils.formatINR(auction.currentBid) + '.',
          auction.id);
      });
    });
    return warned;
  }

  /**
   * Called when the app opens and then every 30 seconds:
   * starts upcoming auctions, closes expired ones and sends deadline warnings.
   * Returns { started, closed, warned } so the interface knows whether to refresh.
   */
  function syncAuctionStates() {
    const now = nowMs();
    const result = { started: [], closed: [], warned: [] };

    state.auctions.forEach(function (auction) {
      if (auction.status === 'upcoming' && now >= Date.parse(auction.startTime)) {
        auction.status = 'active';
        result.started.push(auction.id);
      }
      if (auction.status === 'active' && now >= Date.parse(auction.endTime)) {
        closeAuction(auction);
        result.closed.push(auction.id);
      }
    });
    result.warned = checkDeadlines();

    if (result.started.length || result.closed.length || result.warned.length) Data.save();
    return result;
  }

  // ---------- simulated live bidders ----------

  /**
   * Pretend another bidder places a bid on a random open auction.
   * `random` can be replaced with a fixed function when testing.
   * Returns { auction, bidder, bid, result } or null when nothing could be done.
   */
  function simulateLiveBid(currentUserId, random) {
    const rand = random || Math.random;
    syncAuctionStates();

    const open = state.auctions.filter(function (a) {
      return isAuctionOpen(a) && Date.parse(a.endTime) - nowMs() > 60000;
    });
    if (!open.length) return null;

    const auction = open[Math.floor(rand() * open.length)];
    const rivals = state.users.filter(function (u) { return u.id !== currentUserId && u.id !== auction.highestBidderId; });
    if (!rivals.length) return null;

    const bidder = rivals[Math.floor(rand() * rivals.length)];
    const extraSteps = Math.floor(rand() * 2); // 0 or 1 extra increments above the minimum
    const amount = getMinimumBid(auction) + extraSteps * auction.minIncrement;
    const type = extraSteps === 0 ? 'Incremental Bid' : 'Manual Bid';

    const result = placeBid({ auctionId: auction.id, bidderId: bidder.id, type: type, amount: amount });
    return result.ok ? { auction: auction, bidder: bidder, bid: result.bid, result: result } : null;
  }

  // ---------- calculators ----------

  /** Bid amounts for 1, 2, 3 ... increments above the current minimum (Bid Increment Calculator). */
  function incrementOptions(auction, stepCounts) {
    const minimum = getMinimumBid(auction);
    return (stepCounts || [0, 1, 2, 3, 5, 10]).map(function (extra) {
      return { extraIncrements: extra, amount: minimum + extra * auction.minIncrement };
    });
  }

  /** The highest valid bid that fits inside a budget, or null if the budget is too small. */
  function affordableBid(auction, budget) {
    const minimum = getMinimumBid(auction);
    if (!Number.isFinite(budget) || budget < minimum) return null;
    const extra = Math.floor((budget - minimum) / auction.minIncrement);
    return { extraIncrements: extra, amount: minimum + extra * auction.minIncrement, left: budget - (minimum + extra * auction.minIncrement) };
  }

  // ---------- accounts (simulated authentication) ----------

  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]{1,49}$/u;

  /** Returns an object of error messages; an empty object means the form is valid. */
  function validateRegistration(form) {
    const errors = {};
    const name = String(form.name || '').trim();
    const email = String(form.email || '').trim().toLowerCase();
    const password = String(form.password || '');

    if (!name) errors.name = 'Please enter your full name.';
    else if (!NAME_PATTERN.test(name)) errors.name = 'Use 2–50 letters (spaces, dots, hyphens and apostrophes are allowed).';

    if (!email) errors.email = 'Please enter your email address.';
    else if (!EMAIL_PATTERN.test(email)) errors.email = 'Please enter a valid email address.';
    else if (state.users.some(function (u) { return u.email.toLowerCase() === email; })) errors.email = 'An account with this email already exists.';

    if (!password) errors.password = 'Please choose a password.';
    else if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
    else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) errors.password = 'Password must contain at least one letter and one number.';

    if (!form.confirmPassword) errors.confirmPassword = 'Please confirm your password.';
    else if (form.confirmPassword !== password) errors.confirmPassword = 'Passwords do not match.';

    return errors;
  }

  function registerUser(form) {
    const errors = validateRegistration(form);
    if (Object.keys(errors).length) return { ok: false, errors: errors };
    const user = {
      id: Data.nextId('U', state.users, 3),
      name: String(form.name).trim(),
      email: String(form.email).trim().toLowerCase(),
      passwordHash: Data.hashPassword(form.password),
      createdAt: nowIso()
    };
    state.users.push(user);
    Data.save('users');
    return { ok: true, user: user };
  }

  function loginUser(email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) return { ok: false, error: 'Please enter your email and password.' };
    const user = state.users.find(function (u) { return u.email.toLowerCase() === cleanEmail; });
    if (!user || user.passwordHash !== Data.hashPassword(password)) {
      return { ok: false, error: 'Incorrect email or password.' };
    }
    return { ok: true, user: user };
  }

  root.BidPro.Engine = {
    CONFIG: CONFIG,
    nowMs: nowMs,
    nowIso: nowIso,
    setClockOffset: setClockOffset,
    getUser: getUser,
    getAuction: getAuction,
    getBid: getBid,
    getAutoBid: getAutoBid,
    userName: userName,
    auctionTitle: auctionTitle,
    isAuctionOpen: isAuctionOpen,
    hasBids: hasBids,
    getMinimumBid: getMinimumBid,
    getValidBids: getValidBids,
    getBidsForAuction: getBidsForAuction,
    addNotification: addNotification,
    addHistory: addHistory,
    validateBidAmount: validateBidAmount,
    recomputeAuction: recomputeAuction,
    recomputeAll: recomputeAll,
    createBidRecord: createBidRecord,
    recordBid: recordBid,
    submitBid: submitBid,
    confirmBid: confirmBid,
    placeBid: placeBid,
    confirmPendingBids: confirmPendingBids,
    withdrawBid: withdrawBid,
    autoBidStatus: autoBidStatus,
    upsertAutoBid: upsertAutoBid,
    saveAutoBidSettings: saveAutoBidSettings,
    setAutoBidActive: setAutoBidActive,
    deleteAutoBid: deleteAutoBid,
    runAutoBids: runAutoBids,
    closeAuction: closeAuction,
    checkDeadlines: checkDeadlines,
    syncAuctionStates: syncAuctionStates,
    simulateLiveBid: simulateLiveBid,
    incrementOptions: incrementOptions,
    affordableBid: affordableBid,
    validateRegistration: validateRegistration,
    registerUser: registerUser,
    loginUser: loginUser
  };
})(typeof window !== 'undefined' ? window : globalThis);
