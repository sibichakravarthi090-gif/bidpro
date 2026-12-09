/*
 * data.js
 * The "data layer" of BidPro.
 *
 * All application data lives in six JavaScript arrays (collections):
 *   users, auctions, bids, history, autoBids, notifications
 * They are copied to the browser's Local Storage every time something changes,
 * and loaded back when the page opens.  There is no server and no database.
 */
(function (root) {
  'use strict';

  root.BidPro = root.BidPro || {};

  // Local Storage keys: one key per collection, plus session and settings.
  const KEYS = {
    users: 'bidpro_users',
    auctions: 'bidpro_auctions',
    bids: 'bidpro_bids',
    history: 'bidpro_history',
    autoBids: 'bidpro_autobids',
    notifications: 'bidpro_notifications',
    session: 'bidpro_session',
    settings: 'bidpro_settings',
    version: 'bidpro_data_version'
  };

  // Increase this number if the shape of the stored data ever changes.
  const DATA_VERSION = 1;

  const COLLECTION_NAMES = ['users', 'auctions', 'bids', 'history', 'autoBids', 'notifications'];

  // The five bid types.  "system" types are created by BidPro itself, not chosen by the user.
  const BID_TYPES = {
    'Manual Bid': {
      system: false,
      description: 'You type the exact amount you want to bid. It must meet the minimum bid.'
    },
    'Incremental Bid': {
      system: false,
      description: 'One-step bid: the system adds the minimum increment (or a multiple of it) to the current highest bid.'
    },
    'Max Bid': {
      system: false,
      description: 'You set the most you are willing to pay. BidPro bids the minimum now and keeps defending your bid up to that limit.'
    },
    'Auto Bid': {
      system: true,
      description: 'Created automatically by your Auto-Bid settings when someone outbids you.'
    },
    'Proxy Bid': {
      system: true,
      description: 'Created automatically on your behalf when a Max Bid ceiling defends your position.'
    }
  };

  const BID_STATUSES = ['Placed', 'Winning', 'Outbid', 'Won', 'Lost', 'Pending'];
  const BID_RESULTS = ['Winner', 'Runner Up', 'Outbid', 'Withdrawn', 'Ongoing'];
  const CHANGE_TYPES = ['Bid Placed', 'Bid Raised', 'Own Bid Raised', 'Auto Bid Raised', 'Bid Withdrawn', 'Auction Closed'];

  // The live arrays that every module reads from and writes to.
  const state = {
    users: [],
    auctions: [],
    bids: [],
    history: [],
    autoBids: [],
    notifications: []
  };

  // If Local Storage is blocked (some private modes), keep data in memory so the app still runs.
  let storageAvailable = true;
  const memoryStore = {};

  function storageGet(key) {
    if (storageAvailable) {
      try {
        return root.localStorage.getItem(key);
      } catch (error) {
        storageAvailable = false;
      }
    }
    return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
  }

  function storageSet(key, value) {
    if (storageAvailable) {
      try {
        root.localStorage.setItem(key, value);
        return;
      } catch (error) {
        storageAvailable = false;
      }
    }
    memoryStore[key] = value;
  }

  function storageRemove(key) {
    if (storageAvailable) {
      try {
        root.localStorage.removeItem(key);
        return;
      } catch (error) {
        storageAvailable = false;
      }
    }
    delete memoryStore[key];
  }

  /**
   * Very simple password "hash" (FNV-1a) so the plain password is not stored.
   * DEMO ONLY: this is NOT secure. Real applications must hash passwords on a server.
   */
  function hashPassword(password) {
    const text = 'bidpro::' + String(password);
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return 'h' + hash.toString(16);
  }

  /** Create the next unused ID such as "B0042". Looks at existing IDs so duplicates are impossible. */
  function nextId(prefix, list, width) {
    let highest = 0;
    const pattern = new RegExp('^' + prefix + '(\\d+)$');
    list.forEach(function (item) {
      const match = pattern.exec(String(item.id));
      if (match) highest = Math.max(highest, Number(match[1]));
    });
    return prefix + String(highest + 1).padStart(width, '0');
  }

  // ---------- validation of stored records ----------

  function isText(value) { return typeof value === 'string' && value.trim() !== ''; }
  function isPositiveNumber(value) { return typeof value === 'number' && Number.isFinite(value) && value > 0; }
  function isDateText(value) { return typeof value === 'string' && !Number.isNaN(Date.parse(value)); }

  const validators = {
    users: function (u) {
      return u && isText(u.id) && isText(u.name) && isText(u.email) && isText(u.passwordHash);
    },
    auctions: function (a) {
      return a && isText(a.id) && isText(a.title) && isPositiveNumber(a.startingPrice) &&
        isPositiveNumber(a.minIncrement) && isDateText(a.startTime) && isDateText(a.endTime) &&
        ['upcoming', 'active', 'closed'].indexOf(a.status) !== -1;
    },
    bids: function (b) {
      return b && isText(b.id) && isText(b.auctionId) && isText(b.bidderId) && isPositiveNumber(b.amount) &&
        Object.prototype.hasOwnProperty.call(BID_TYPES, b.type) && BID_STATUSES.indexOf(b.status) !== -1 &&
        BID_RESULTS.indexOf(b.result) !== -1 && isDateText(b.timestamp);
    },
    history: function (h) {
      return h && isText(h.id) && isText(h.auctionId) && isText(h.bidderId) && typeof h.newAmount === 'number' &&
        isText(h.changeType) && isDateText(h.timestamp);
    },
    autoBids: function (s) {
      return s && isText(s.id) && isText(s.auctionId) && isText(s.userId) && isPositiveNumber(s.maxAmount) &&
        isPositiveNumber(s.increment) && typeof s.active === 'boolean';
    },
    notifications: function (n) {
      return n && isText(n.id) && isText(n.userId) && isText(n.message) && isDateText(n.timestamp);
    }
  };

  /**
   * Clean the loaded data: drop broken records, duplicate IDs and records that point to
   * users or auctions that no longer exist. Returns how many records were removed.
   */
  function sanitize() {
    let removed = 0;

    COLLECTION_NAMES.forEach(function (name) {
      const seen = {};
      const before = state[name].length;
      state[name] = state[name].filter(function (item) {
        if (!validators[name](item) || seen[item.id]) return false;
        seen[item.id] = true;
        return true;
      });
      removed += before - state[name].length;
    });

    const userIds = {};
    state.users.forEach(function (u) { userIds[u.id] = true; });
    const auctionIds = {};
    state.auctions.forEach(function (a) { auctionIds[a.id] = true; });

    ['bids', 'history', 'autoBids'].forEach(function (name) {
      const before = state[name].length;
      state[name] = state[name].filter(function (item) {
        const owner = name === 'autoBids' ? item.userId : item.bidderId;
        return userIds[owner] && auctionIds[item.auctionId];
      });
      removed += before - state[name].length;
    });

    const beforeNotes = state.notifications.length;
    state.notifications = state.notifications.filter(function (n) { return userIds[n.userId]; });
    removed += beforeNotes - state.notifications.length;

    return removed;
  }

  // ---------- load / save ----------

  function readCollection(name) {
    const raw = storageGet(KEYS[name]);
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Read every collection from Local Storage.
   * Returns { ok: boolean, removed: number }.  ok is false when there is nothing usable
   * stored yet (first visit) or the data is damaged; the caller then seeds demo data.
   */
  function load() {
    let ok = String(storageGet(KEYS.version)) === String(DATA_VERSION);
    COLLECTION_NAMES.forEach(function (name) {
      const list = readCollection(name);
      if (list === null) ok = false;
      state[name] = list || [];
    });
    const removed = sanitize();
    if (state.users.length === 0 || state.auctions.length === 0) ok = false;
    return { ok: ok, removed: removed };
  }

  /** Save one collection (e.g. "bids") or all of them when no name is given. */
  function save(name) {
    const names = name ? [name] : COLLECTION_NAMES;
    names.forEach(function (collection) {
      storageSet(KEYS[collection], JSON.stringify(state[collection]));
    });
    storageSet(KEYS.version, String(DATA_VERSION));
  }

  /** Empty every collection (used before re-seeding demo data). */
  function clearAll() {
    COLLECTION_NAMES.forEach(function (name) { state[name] = []; });
  }

  // ---------- settings (theme, live updates) and session ----------

  function getSettings() {
    try {
      const parsed = JSON.parse(storageGet(KEYS.settings) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function setSetting(key, value) {
    const settings = getSettings();
    settings[key] = value;
    storageSet(KEYS.settings, JSON.stringify(settings));
  }

  function getSession() {
    try {
      const session = JSON.parse(storageGet(KEYS.session) || 'null');
      return session && isText(session.userId) ? session : null;
    } catch (error) {
      return null;
    }
  }

  function setSession(userId) {
    storageSet(KEYS.session, JSON.stringify({ userId: userId, loginAt: new Date().toISOString() }));
  }

  function clearSession() {
    storageRemove(KEYS.session);
  }

  root.BidPro.Data = {
    KEYS: KEYS,
    COLLECTION_NAMES: COLLECTION_NAMES,
    BID_TYPES: BID_TYPES,
    BID_STATUSES: BID_STATUSES,
    BID_RESULTS: BID_RESULTS,
    CHANGE_TYPES: CHANGE_TYPES,
    state: state,
    hashPassword: hashPassword,
    nextId: nextId,
    sanitize: sanitize,
    load: load,
    save: save,
    clearAll: clearAll,
    getSettings: getSettings,
    setSetting: setSetting,
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    isStorageAvailable: function () { return storageAvailable; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
