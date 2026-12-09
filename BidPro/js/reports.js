/*
 * reports.js
 * Everything that turns the stored data into numbers, charts data and reports:
 *   Analytics  - dashboard statistics and chart data
 *   Reports    - the five report types, plus CSV and PDF export
 *
 * The dashboard, the analytics page and the reports all call the same helper
 * (getUserPositions) so the numbers always agree with each other.
 */
(function (root) {
  'use strict';

  const Data = root.BidPro.Data;
  const Engine = root.BidPro.Engine;
  const Utils = root.BidPro.Utils;
  const state = Data.state;

  // =====================================================================
  //  ANALYTICS
  // =====================================================================

  function getUserBids(userId) {
    return state.bids.filter(function (b) { return b.bidderId === userId; });
  }

  /**
   * A "position" is a user's best (highest) bid in one auction.
   * Winning / losing counts use positions, so raising your bid several times in the
   * same auction does not count as several wins or losses.
   */
  function getUserPositions(userId) {
    const positions = [];
    state.auctions.forEach(function (auction) {
      const mine = Engine.getValidBids(auction.id).filter(function (b) { return b.bidderId === userId; });
      if (!mine.length) return;
      const best = mine[0]; // list is sorted highest amount first
      positions.push({ auction: auction, bid: best, status: best.status, result: best.result, isFinal: auction.status === 'closed' });
    });
    return positions;
  }

  /** Numbers for the dashboard cards. */
  function getDashboardStats(userId) {
    const bids = getUserBids(userId);
    const positions = getUserPositions(userId);

    const liveWinning = positions.filter(function (p) { return p.status === 'Winning'; });
    const won = positions.filter(function (p) { return p.status === 'Won'; });
    const liveOutbid = positions.filter(function (p) { return p.status === 'Outbid'; });
    const lost = positions.filter(function (p) { return p.status === 'Lost'; });
    const open = positions.filter(function (p) { return !p.isFinal; });
    const finished = positions.filter(function (p) { return p.isFinal; });

    const totalSpent = won.reduce(function (sum, p) { return sum + p.bid.amount; }, 0);
    const committed = liveWinning.reduce(function (sum, p) { return sum + p.bid.amount; }, 0);

    return {
      totalBids: bids.length,
      activeBids: open.length,
      winningBids: liveWinning.length + won.length,
      liveWinning: liveWinning.length,
      wonFinal: won.length,
      losingBids: liveOutbid.length + lost.length,
      liveOutbid: liveOutbid.length,
      lostFinal: lost.length,
      totalSpent: totalSpent,
      committed: committed,
      activeAuctions: state.auctions.filter(function (a) { return Engine.isAuctionOpen(a); }).length,
      finishedAuctions: finished.length,
      // Win rate only looks at finished auctions, because live results can still change.
      winRate: finished.length ? Math.round((won.length / finished.length) * 1000) / 10 : 0
    };
  }

  /** The last `days` calendar days as "YYYY-MM-DD" keys, oldest first. */
  function lastDayKeys(days) {
    const keys = [];
    const today = new Date(Engine.nowMs());
    for (let i = days - 1; i >= 0; i--) {
      const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      keys.push(Utils.toDateKey(day));
    }
    return keys;
  }

  function shortDayLabel(key) {
    const parts = key.split('-');
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  }

  /** Bids placed per day for the last `days` days: { labels, yours, everyone }. */
  function getActivitySeries(userId, days) {
    const keys = lastDayKeys(days);
    const yours = keys.map(function () { return 0; });
    const everyone = keys.map(function () { return 0; });
    state.bids.forEach(function (bid) {
      if (bid.result === 'Withdrawn') return;
      const index = keys.indexOf(Utils.toDateKey(bid.timestamp));
      if (index === -1) return;
      everyone[index] += 1;
      if (bid.bidderId === userId) yours[index] += 1;
    });
    return { labels: keys.map(shortDayLabel), yours: yours, everyone: everyone };
  }

  /** All the data the Analytics page needs. */
  function getAnalytics(userId) {
    const stats = getDashboardStats(userId);
    const positions = getUserPositions(userId);
    const myValidBids = getUserBids(userId).filter(function (b) { return b.result !== 'Withdrawn'; });

    const averageBid = myValidBids.length
      ? Math.round(myValidBids.reduce(function (sum, b) { return sum + b.amount; }, 0) / myValidBids.length)
      : 0;

    const bidsPerAuction = state.auctions
      .map(function (auction) {
        const valid = Engine.getValidBids(auction.id);
        return {
          auctionId: auction.id,
          label: auction.title,
          total: valid.length,
          yours: valid.filter(function (b) { return b.bidderId === userId; }).length
        };
      })
      .filter(function (row) { return row.total > 0; })
      .sort(function (a, b) { return b.total - a.total; })
      .slice(0, 8);

    const typeCounts = {};
    Object.keys(Data.BID_TYPES).forEach(function (type) { typeCounts[type] = 0; });
    myValidBids.forEach(function (b) { typeCounts[b.type] += 1; });

    // Spending chart: one bar per auction you won (final) or are currently leading (committed).
    const spending = positions
      .filter(function (p) { return p.status === 'Won' || p.status === 'Winning'; })
      .map(function (p) {
        return { auctionId: p.auction.id, label: p.auction.title, amount: p.bid.amount, final: p.status === 'Won' };
      })
      .sort(function (a, b) { return b.amount - a.amount; });

    return {
      stats: stats,
      averageBid: averageBid,
      highestBid: myValidBids.reduce(function (max, b) { return Math.max(max, b.amount); }, 0),
      outcomes: [
        { label: 'Won (final)', value: stats.wonFinal },
        { label: 'Winning (live)', value: stats.liveWinning },
        { label: 'Outbid (live)', value: stats.liveOutbid },
        { label: 'Lost (final)', value: stats.lostFinal }
      ],
      bidsPerAuction: bidsPerAuction,
      activity: getActivitySeries(userId, 14),
      typeDistribution: Object.keys(typeCounts).map(function (type) { return { label: type, value: typeCounts[type] }; }),
      spending: spending
    };
  }

  // =====================================================================
  //  REPORTS
  // =====================================================================

  const REPORT_TYPES = {
    complete: { title: 'Complete Bid Report', description: 'Every bid you placed, with its type, status and result.' },
    spending: { title: 'Spending Report', description: 'Money spent on auctions you won, plus amounts committed to auctions you are currently leading.' },
    winning: { title: 'Winning Bid Report', description: 'Bids that won (final) or are currently winning (live).' },
    losing: { title: 'Losing Bid Report', description: 'Auctions where your best bid was outbid or lost, and how far it was from the top bid.' },
    activity: { title: 'Auction Activity Report', description: 'How much bidding happened on each auction.' }
  };

  /** Is an ISO timestamp inside the optional from/to dates ("YYYY-MM-DD")? Both ends are inclusive. */
  function inRange(iso, from, to) {
    const time = Date.parse(iso);
    if (Number.isNaN(time)) return false;
    if (from && time < new Date(from + 'T00:00:00').getTime()) return false;
    if (to && time > new Date(to + 'T23:59:59.999').getTime()) return false;
    return true;
  }

  function statusLabel(bid) {
    if (bid.status === 'Won') return 'Won (final)';
    if (bid.status === 'Winning') return 'Winning (live)';
    return bid.status;
  }

  /**
   * Build one report as plain data.
   * Returns { type, title, description, columns, rows, summary, from, to, generatedAt, userName }.
   * Each column has a `type` (text, currency, datetime or number) so the preview, CSV and
   * PDF can all format the same raw values correctly.
   */
  function buildReport(type, userId, from, to) {
    const info = REPORT_TYPES[type];
    if (!info) throw new Error('Unknown report type: ' + type);

    const user = Engine.getUser(userId);
    const report = {
      type: type,
      title: info.title,
      description: info.description,
      from: from || '',
      to: to || '',
      generatedAt: Engine.nowIso(),
      userName: user ? user.name : 'Unknown user',
      columns: [],
      rows: [],
      summary: []
    };

    const sum = function (list, getter) { return list.reduce(function (total, item) { return total + getter(item); }, 0); };
    const myBids = getUserBids(userId)
      .filter(function (b) { return inRange(b.timestamp, from, to); })
      .sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : -1; });
    const positions = getUserPositions(userId).filter(function (p) { return inRange(p.bid.timestamp, from, to); });

    if (type === 'complete') {
      report.columns = [
        { label: 'Bid ID', type: 'text', weight: 1 }, { label: 'Auction', type: 'text', weight: 3.2 },
        { label: 'Amount', type: 'currency', weight: 1.4 }, { label: 'Bid Type', type: 'text', weight: 1.4 },
        { label: 'Date & Time', type: 'datetime', weight: 1.9 }, { label: 'Status', type: 'text', weight: 1.4 },
        { label: 'Result', type: 'text', weight: 1.2 }
      ];
      report.rows = myBids.map(function (b) {
        return [b.id, Engine.auctionTitle(b.auctionId), b.amount, b.type, b.timestamp, statusLabel(b), b.result];
      });
      const counted = myBids.filter(function (b) { return b.result !== 'Withdrawn'; });
      report.summary = [
        { label: 'Total bids', value: myBids.length, type: 'number' },
        { label: 'Total value of bids', value: sum(counted, function (b) { return b.amount; }), type: 'currency' },
        { label: 'Highest bid', value: counted.reduce(function (m, b) { return Math.max(m, b.amount); }, 0), type: 'currency' },
        { label: 'Withdrawn bids', value: myBids.length - counted.length, type: 'number' }
      ];
    }

    if (type === 'spending') {
      const rows = positions.filter(function (p) { return p.status === 'Won' || p.status === 'Winning'; });
      report.columns = [
        { label: 'Auction ID', type: 'text', weight: 1.1 }, { label: 'Auction', type: 'text', weight: 3.2 },
        { label: 'Category', type: 'text', weight: 1.4 }, { label: 'Amount', type: 'currency', weight: 1.4 },
        { label: 'Bid Date', type: 'datetime', weight: 1.9 }, { label: 'Payment Type', type: 'text', weight: 1.8 }
      ];
      report.rows = rows
        .sort(function (a, b) { return a.bid.timestamp < b.bid.timestamp ? 1 : -1; })
        .map(function (p) {
          return [p.auction.id, p.auction.title, p.auction.category, p.bid.amount, p.bid.timestamp,
            p.status === 'Won' ? 'Final (auction won)' : 'Committed (leading)'];
        });
      const finalRows = rows.filter(function (p) { return p.status === 'Won'; });
      const liveRows = rows.filter(function (p) { return p.status === 'Winning'; });
      report.summary = [
        { label: 'Total spent (final)', value: sum(finalRows, function (p) { return p.bid.amount; }), type: 'currency' },
        { label: 'Committed (leading, not final)', value: sum(liveRows, function (p) { return p.bid.amount; }), type: 'currency' },
        { label: 'Auctions won', value: finalRows.length, type: 'number' },
        { label: 'Average per win', value: finalRows.length ? Math.round(sum(finalRows, function (p) { return p.bid.amount; }) / finalRows.length) : 0, type: 'currency' }
      ];
    }

    if (type === 'winning') {
      const wins = myBids.filter(function (b) { return b.status === 'Won' || b.status === 'Winning'; });
      report.columns = [
        { label: 'Bid ID', type: 'text', weight: 1 }, { label: 'Auction', type: 'text', weight: 3.2 },
        { label: 'Amount', type: 'currency', weight: 1.4 }, { label: 'Bid Type', type: 'text', weight: 1.4 },
        { label: 'Bid Date', type: 'datetime', weight: 1.9 }, { label: 'Status', type: 'text', weight: 1.4 },
        { label: 'Auction Closes', type: 'datetime', weight: 1.9 }
      ];
      report.rows = wins.map(function (b) {
        const auction = Engine.getAuction(b.auctionId);
        return [b.id, auction.title, b.amount, b.type, b.timestamp, statusLabel(b), auction.endTime];
      });
      report.summary = [
        { label: 'Winning bids', value: wins.length, type: 'number' },
        { label: 'Won (final)', value: wins.filter(function (b) { return b.status === 'Won'; }).length, type: 'number' },
        { label: 'Winning now (live)', value: wins.filter(function (b) { return b.status === 'Winning'; }).length, type: 'number' },
        { label: 'Value of winning bids', value: sum(wins, function (b) { return b.amount; }), type: 'currency' }
      ];
    }

    if (type === 'losing') {
      const losses = positions.filter(function (p) { return p.status === 'Outbid' || p.status === 'Lost'; });
      report.columns = [
        { label: 'Bid ID', type: 'text', weight: 1 }, { label: 'Auction', type: 'text', weight: 3 },
        { label: 'Your Best Bid', type: 'currency', weight: 1.4 }, { label: 'Top Bid', type: 'currency', weight: 1.3 },
        { label: 'Shortfall', type: 'currency', weight: 1.2 }, { label: 'Status', type: 'text', weight: 1.2 },
        { label: 'Result', type: 'text', weight: 1.2 }, { label: 'Bid Date', type: 'datetime', weight: 1.9 }
      ];
      report.rows = losses
        .sort(function (a, b) { return a.bid.timestamp < b.bid.timestamp ? 1 : -1; })
        .map(function (p) {
          return [p.bid.id, p.auction.title, p.bid.amount, p.auction.currentBid, p.auction.currentBid - p.bid.amount,
            p.status === 'Lost' ? 'Lost (final)' : 'Outbid (live)', p.result, p.bid.timestamp];
        });
      report.summary = [
        { label: 'Losing positions', value: losses.length, type: 'number' },
        { label: 'Lost (final)', value: losses.filter(function (p) { return p.status === 'Lost'; }).length, type: 'number' },
        { label: 'Outbid (still open)', value: losses.filter(function (p) { return p.status === 'Outbid'; }).length, type: 'number' },
        { label: 'Average shortfall', value: losses.length ? Math.round(sum(losses, function (p) { return p.auction.currentBid - p.bid.amount; }) / losses.length) : 0, type: 'currency' }
      ];
    }

    if (type === 'activity') {
      const filtered = !!(from || to);
      const rows = [];
      state.auctions.forEach(function (auction) {
        const bidsInRange = Engine.getValidBids(auction.id).filter(function (b) { return inRange(b.timestamp, from, to); });
        if (filtered && bidsInRange.length === 0) return;
        const bidders = {};
        bidsInRange.forEach(function (b) { bidders[b.bidderId] = true; });
        rows.push([
          auction.id, auction.title, auction.category,
          auction.status.charAt(0).toUpperCase() + auction.status.slice(1),
          auction.startingPrice, auction.currentBid || auction.startingPrice,
          bidsInRange.length, Object.keys(bidders).length,
          bidsInRange.filter(function (b) { return b.bidderId === userId; }).length,
          auction.endTime
        ]);
      });
      rows.sort(function (a, b) { return b[6] - a[6]; });
      report.columns = [
        { label: 'Auction ID', type: 'text', weight: 1.1 }, { label: 'Auction', type: 'text', weight: 3 },
        { label: 'Category', type: 'text', weight: 1.3 }, { label: 'Status', type: 'text', weight: 1 },
        { label: 'Start Price', type: 'currency', weight: 1.3 }, { label: 'Current/Final', type: 'currency', weight: 1.4 },
        { label: 'Bids', type: 'number', weight: 0.7 }, { label: 'Bidders', type: 'number', weight: 0.9 },
        { label: 'Your Bids', type: 'number', weight: 0.9 }, { label: 'Ends / Ended', type: 'datetime', weight: 1.8 }
      ];
      report.rows = rows;
      report.summary = [
        { label: 'Auctions listed', value: rows.length, type: 'number' },
        { label: 'Total bids', value: sum(rows, function (r) { return r[6]; }), type: 'number' },
        { label: 'Open auctions', value: rows.filter(function (r) { return r[3] === 'Active'; }).length, type: 'number' },
        { label: 'Closed auctions', value: rows.filter(function (r) { return r[3] === 'Closed'; }).length, type: 'number' }
      ];
    }

    return report;
  }

  /** Turn a raw value into display text according to the column type. */
  function formatCell(value, columnType) {
    if (value === null || value === undefined || value === '') return '—';
    if (columnType === 'currency') return Utils.formatINR(value);
    if (columnType === 'datetime') return Utils.formatDateTime(value);
    if (columnType === 'number') return Number(value).toLocaleString('en-IN');
    return String(value);
  }

  function describeRange(report) {
    if (!report.from && !report.to) return 'All dates';
    if (report.from && report.to) return report.from + ' to ' + report.to;
    return report.from ? 'From ' + report.from : 'Up to ' + report.to;
  }

  function reportFileName(report, extension) {
    return Utils.safeFileName('BidPro_' + report.type + '_report_' + Utils.toDateKey(report.generatedAt)) + '.' + extension;
  }

  // ---------- CSV export ----------

  /** Create the text of a CSV file (with a byte-order mark so Excel reads it correctly). */
  function toCsv(report) {
    const lines = [];
    const add = function (cells) { lines.push(cells.map(Utils.csvEscape).join(',')); };

    add(['BidPro report', report.title]);
    add(['Prepared for', report.userName]);
    add(['Generated', Utils.toCsvDateTime(report.generatedAt)]);
    add(['Period', describeRange(report)]);
    add([]);
    add(report.columns.map(function (c) { return c.label; }));
    report.rows.forEach(function (row) {
      add(row.map(function (value, index) {
        const columnType = report.columns[index].type;
        if (value === null || value === undefined) return '';
        if (columnType === 'datetime') return Utils.toCsvDateTime(value);
        return value; // numbers stay numbers so spreadsheets can calculate with them
      }));
    });
    add([]);
    add(['Summary']);
    report.summary.forEach(function (item) { add([item.label, item.value]); });

    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  // ---------- PDF export (a small hand-written PDF generator) ----------

  // Widths of the characters ' ' to '~' in the standard Helvetica font (per 1000 units).
  const HELVETICA_WIDTHS = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
  ];

  /** The standard PDF fonts cannot draw "₹" or fancy punctuation, so convert them to plain text. */
  function toPdfText(value) {
    return String(value)
      .replace(/₹/g, 'Rs. ')
      .replace(/[–—]/g, '-')
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[^\x20-\x7E]/g, '?');
  }

  function pdfEscape(text) {
    return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  function textWidth(text, size, bold) {
    let units = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i) - 32;
      units += HELVETICA_WIDTHS[code] !== undefined ? HELVETICA_WIDTHS[code] : 556;
    }
    return (units / 1000) * size * (bold ? 1.06 : 1);
  }

  /** Shorten text with "..." until it fits inside maxWidth points. */
  function fitText(text, maxWidth, size, bold) {
    if (textWidth(text, size, bold) <= maxWidth) return text;
    let shortened = text;
    while (shortened.length > 1 && textWidth(shortened + '...', size, bold) > maxWidth) {
      shortened = shortened.slice(0, -1);
    }
    return shortened + '...';
  }

  /**
   * Build a PDF file (as a string) for a report.
   * The file is A4 landscape with a green title band, a summary, and a table that continues
   * onto new pages when it is long. Returns the PDF text; the caller downloads it.
   */
  function toPdf(report) {
    const PAGE_W = 842, PAGE_H = 595, MARGIN = 36;
    const ROW_H = 18, FONT = 8.5;
    const GREEN = '0.020 0.588 0.412', LIGHT_GREEN = '0.820 0.980 0.898', GREY_ROW = '0.965 0.973 0.969';

    const pages = [];
    let ops = null;
    let y = 0; // distance from the top of the page

    // --- low-level drawing helpers (PDF coordinates start at the bottom-left) ---
    function text(x, baselineY, value, size, bold, color) {
      ops.push('BT ' + color + ' rg /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + x.toFixed(2) + ' ' + (PAGE_H - baselineY).toFixed(2) +
        ' Td (' + pdfEscape(value) + ') Tj ET');
    }
    function rect(x, topY, w, h, color) {
      ops.push(color + ' rg ' + x.toFixed(2) + ' ' + (PAGE_H - topY - h).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f');
    }
    function line(x1, y1, x2, y2, color) {
      ops.push(color + ' RG 0.5 w ' + x1.toFixed(2) + ' ' + (PAGE_H - y1).toFixed(2) + ' m ' + x2.toFixed(2) + ' ' + (PAGE_H - y2).toFixed(2) + ' l S');
    }

    const tableWidth = PAGE_W - 2 * MARGIN;
    const totalWeight = report.columns.reduce(function (sum, c) { return sum + c.weight; }, 0);
    const columns = [];
    let cursor = MARGIN;
    report.columns.forEach(function (c) {
      const width = (c.weight / totalWeight) * tableWidth;
      columns.push({ label: c.label, type: c.type, x: cursor, width: width, right: c.type === 'currency' || c.type === 'number' });
      cursor += width;
    });

    function drawTableHeader() {
      rect(MARGIN, y, tableWidth, ROW_H + 2, LIGHT_GREEN);
      columns.forEach(function (col) {
        const label = fitText(toPdfText(col.label), col.width - 8, FONT, true);
        const x = col.right ? col.x + col.width - 4 - textWidth(label, FONT, true) : col.x + 4;
        text(x, y + 13, label, FONT, true, '0.06 0.30 0.22');
      });
      y += ROW_H + 2;
    }

    function startPage(first) {
      ops = [];
      pages.push(ops);
      if (first) {
        rect(0, 0, PAGE_W, 74, GREEN);
        text(MARGIN, 38, toPdfText(report.title), 20, true, '1 1 1');
        text(MARGIN, 58, 'BidPro - Bid Management System', 10, false, '0.82 0.98 0.90');
        y = 74 + 20;
      } else {
        rect(0, 0, PAGE_W, 6, GREEN);
        text(MARGIN, 30, toPdfText(report.title) + ' (continued)', 11, true, '0.06 0.30 0.22');
        y = 44;
      }
    }

    startPage(true);

    // Report details
    const details = [
      'Prepared for: ' + report.userName,
      'Generated: ' + Utils.formatDateTime(report.generatedAt),
      'Period: ' + describeRange(report)
    ];
    details.forEach(function (detail) {
      text(MARGIN, y, toPdfText(detail), 9.5, false, '0.25 0.30 0.28');
      y += 14;
    });
    y += 6;

    // Summary boxes, three per row
    text(MARGIN, y + 4, 'Summary', 12, true, '0.06 0.30 0.22');
    y += 14;
    const boxGap = 10;
    const boxWidth = (tableWidth - 3 * boxGap) / 4;
    report.summary.forEach(function (item, index) {
      const column = index % 4;
      if (index > 0 && column === 0) y += 46;
      const x = MARGIN + column * (boxWidth + boxGap);
      rect(x, y, boxWidth, 38, LIGHT_GREEN);
      text(x + 8, y + 14, fitText(toPdfText(item.label), boxWidth - 16, 8, false), 8, false, '0.30 0.36 0.33');
      text(x + 8, y + 30, fitText(toPdfText(formatCell(item.value, item.type)), boxWidth - 16, 13, true), 13, true, '0.04 0.25 0.18');
    });
    y += 38 + 18;

    // Table
    if (report.rows.length === 0) {
      text(MARGIN, y + 10, 'No records were found for the selected period.', 10, false, '0.25 0.30 0.28');
    } else {
      drawTableHeader();
      report.rows.forEach(function (row, rowIndex) {
        if (y + ROW_H > PAGE_H - MARGIN - 14) {
          startPage(false);
          drawTableHeader();
        }
        if (rowIndex % 2 === 1) rect(MARGIN, y, tableWidth, ROW_H, GREY_ROW);
        columns.forEach(function (col, colIndex) {
          const value = fitText(toPdfText(formatCell(row[colIndex], col.type)), col.width - 8, FONT, false);
          const x = col.right ? col.x + col.width - 4 - textWidth(value, FONT, false) : col.x + 4;
          text(x, y + 12.5, value, FONT, false, '0.10 0.14 0.12');
        });
        line(MARGIN, y + ROW_H, MARGIN + tableWidth, y + ROW_H, '0.88 0.91 0.90');
        y += ROW_H;
      });
    }

    // Footer on every page ("Page X of Y" is known only now)
    pages.forEach(function (pageOps, index) {
      ops = pageOps;
      line(MARGIN, PAGE_H - 28, PAGE_W - MARGIN, PAGE_H - 28, '0.80 0.85 0.83');
      text(MARGIN, PAGE_H - 16, 'BidPro demo report - data is simulated and stored in this browser', 7.5, false, '0.45 0.50 0.48');
      const label = 'Page ' + (index + 1) + ' of ' + pages.length;
      text(PAGE_W - MARGIN - textWidth(label, 7.5, false), PAGE_H - 16, label, 7.5, false, '0.45 0.50 0.48');
    });

    // --- assemble the PDF file structure ---
    const objects = [];
    const pageCount = pages.length;
    const firstPageObject = 6;
    const kids = pages.map(function (_, i) { return (firstPageObject + i * 2) + ' 0 R'; }).join(' ');

    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] = '<< /Type /Pages /Kids [' + kids + '] /Count ' + pageCount + ' >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const created = new Date(report.generatedAt);
    const stamp = 'D:' + created.getUTCFullYear() + String(created.getUTCMonth() + 1).padStart(2, '0') +
      String(created.getUTCDate()).padStart(2, '0') + String(created.getUTCHours()).padStart(2, '0') +
      String(created.getUTCMinutes()).padStart(2, '0') + String(created.getUTCSeconds()).padStart(2, '0') + 'Z';
    objects[5] = '<< /Title (' + pdfEscape(toPdfText(report.title)) + ') /Producer (BidPro) /CreationDate (' + stamp + ') >>';

    pages.forEach(function (pageOps, i) {
      const pageId = firstPageObject + i * 2;
      const contentId = pageId + 1;
      const stream = pageOps.join('\n');
      objects[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] ' +
        '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + contentId + ' 0 R >>';
      objects[contentId] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
    });

    let pdf = '%PDF-1.4\n';
    const offsets = [];
    for (let id = 1; id < objects.length; id++) {
      offsets[id] = pdf.length; // all characters are plain ASCII, so length equals byte count
      pdf += id + ' 0 obj\n' + objects[id] + '\nendobj\n';
    }
    const xrefStart = pdf.length;
    pdf += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
    for (let id = 1; id < objects.length; id++) {
      pdf += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
    }
    pdf += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R /Info 5 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n';
    return pdf;
  }

  root.BidPro.Analytics = {
    getUserBids: getUserBids,
    getUserPositions: getUserPositions,
    getDashboardStats: getDashboardStats,
    getActivitySeries: getActivitySeries,
    getAnalytics: getAnalytics
  };

  root.BidPro.Reports = {
    REPORT_TYPES: REPORT_TYPES,
    HELVETICA_WIDTHS: HELVETICA_WIDTHS,
    inRange: inRange,
    buildReport: buildReport,
    formatCell: formatCell,
    describeRange: describeRange,
    reportFileName: reportFileName,
    toCsv: toCsv,
    toPdf: toPdf
  };
})(typeof window !== 'undefined' ? window : globalThis);
