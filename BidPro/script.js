/*
 * script.js - BidPro user interface
 *
 * This file draws every screen and connects buttons and forms to the bidding engine
 * (js/engine.js). It does not contain bidding rules itself.
 *
 * Contents:
 *   1. Setup and shared UI state
 *   2. Small UI helpers (icons, badges, toasts, modals)
 *   3. Authentication screens
 *   4. App shell (sidebar, top bar, theme, notifications, live updates)
 *   5. Router
 *   6. Pages: Dashboard, Place Bid, Bid Listing, Bid Detail, Tracking,
 *             History, Auto-Bid, Analytics, Reports
 *   7. Start-up
 */
(function () {
  'use strict';

  const Data = window.BidPro.Data;
  const Engine = window.BidPro.Engine;
  const Seed = window.BidPro.Seed;
  const Utils = window.BidPro.Utils;
  const Analytics = window.BidPro.Analytics;
  const Reports = window.BidPro.Reports;
  const Charts = window.BidPro.Charts;
  const state = Data.state;

  const money = Utils.formatINR;
  const esc = Utils.escapeHtml;

  // =====================================================================
  //  1. SETUP AND SHARED UI STATE
  // =====================================================================

  let currentUser = null;
  let liveTimer = null;       // timer for simulated live bidders
  let clockTimer = null;      // timer that closes auctions and refreshes countdowns
  let seenNotificationIds = {};
  let chartJobs = {};         // chart id -> function(width) that returns chart HTML

  const LIVE_INTERVAL_MS = 9000;
  const CLOCK_INTERVAL_MS = 30000;
  const BID_PROCESSING_MS = 700;

  const ROUTE_TITLES = {
    'dashboard': 'Dashboard',
    'place-bid': 'Place Bid',
    'bids': 'Bid Listing',
    'bid': 'Bid Detail',
    'tracking': 'Bid Tracking',
    'history': 'Bid History',
    'auto-bid': 'Auto-Bid Settings',
    'analytics': 'Bid Analytics',
    'reports': 'Reports'
  };

  // Filter and form values are kept here so they survive when a page is redrawn.
  const ui = {
    selectedAuctionId: null,
    bidType: 'Manual Bid',
    bidAmount: '',
    bidMax: '',
    bidSteps: 1,
    placeSearch: '',
    listing: { auction: '', bidder: '', status: '', type: '', min: '', max: '', mine: false, sortKey: 'timestamp', sortDir: 'desc', page: 1, selected: [] },
    tracking: { status: '' },
    history: { search: '', change: '', auction: '', mine: false, order: 'desc', page: 1 },
    autoBid: { auctionId: '', max: '', increment: '' },
    report: { type: 'complete', from: '', to: '' }
  };

  const LISTING_PAGE_SIZE = 10;
  const HISTORY_PAGE_SIZE = 15;

  function $(selector, parent) { return (parent || document).querySelector(selector); }
  function $all(selector, parent) { return Array.prototype.slice.call((parent || document).querySelectorAll(selector)); }

  // =====================================================================
  //  2. SMALL UI HELPERS
  // =====================================================================

  function icon(name, extraClass) {
    return '<svg class="icon' + (extraClass ? ' ' + extraClass : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function initials(name) {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  /** The status shown to the user. A withdrawn bid is shown as "Withdrawn", not as "Lost". */
  function displayStatus(bid) {
    return bid.result === 'Withdrawn' ? 'Withdrawn' : bid.status;
  }

  function statusBadge(bid) {
    const label = displayStatus(bid);
    const cls = label === 'Withdrawn' ? 'ended' : label.toLowerCase();
    return '<span class="badge badge-' + cls + '">' + esc(label) + '</span>';
  }

  /** "Live" means the result can still change; "Final" means the auction is over. */
  function finalityPill(bid) {
    const auction = Engine.getAuction(bid.auctionId);
    if (bid.result === 'Withdrawn') return '';
    if (auction && auction.status === 'closed') return '<span class="pill pill-final" title="The auction has ended. This result is final.">Final</span>';
    if (bid.status === 'Pending') return '';
    return '<span class="pill pill-live" title="The auction is still open. This status can change.">Live</span>';
  }

  function auctionStatusBadge(auction) {
    return '<span class="badge badge-' + auction.status + '">' + esc(auction.status.charAt(0).toUpperCase() + auction.status.slice(1)) + '</span>';
  }

  function typeChip(type) {
    const info = Data.BID_TYPES[type];
    const cls = type === 'Max Bid' ? ' max' : (info && info.system ? ' system' : '');
    return '<span class="type-chip' + cls + '" title="' + esc(info ? info.description : '') + '">' + esc(type) + '</span>';
  }

  function emptyState(iconName, title, message, buttonHtml) {
    return '<div class="empty-state"><div class="empty-icon">' + icon(iconName, 'icon-lg') + '</div><h3>' + esc(title) + '</h3><p>' +
      esc(message) + '</p>' + (buttonHtml || '') + '</div>';
  }

  function pageHeader(title, subtitle, actionsHtml) {
    return '<div class="page-header"><div><h2 class="page-title">' + esc(title) + '</h2>' +
      (subtitle ? '<p class="page-sub">' + subtitle + '</p>' : '') + '</div>' +
      (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') + '</div>';
  }

  function timeLeftHtml(auction) {
    if (auction.status === 'closed') return '<span class="muted">Ended</span>';
    if (auction.status === 'upcoming') return '<span class="muted">Starts ' + esc(Utils.formatDateTime(auction.startTime)) + '</span>';
    const left = Utils.timeLeft(auction.endTime, Engine.nowMs());
    return '<span class="' + (left.urgent ? 'urgent' : '') + '">' + esc(left.text) + ' left</span>';
  }

  // ---------- toasts ----------

  function showToast(type, title, message) {
    const container = $('#toast-container');
    const iconName = { success: 'check', error: 'alert', warn: 'alert', info: 'info' }[type] || 'info';
    const toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.innerHTML = icon(iconName) + '<div class="toast-body"><div class="toast-title">' + esc(title) + '</div>' +
      (message ? '<div class="muted">' + esc(message) + '</div>' : '') + '</div>' +
      '<button class="toast-close" type="button" aria-label="Dismiss">' + icon('x', 'icon-sm') + '</button>';
    container.appendChild(toast);
    const remove = function () { if (toast.parentNode) toast.parentNode.removeChild(toast); };
    toast.querySelector('.toast-close').addEventListener('click', remove);
    setTimeout(remove, type === 'error' ? 7000 : 5000);
    while (container.children.length > 4) container.removeChild(container.firstChild);
  }

  // ---------- modals ----------

  function closeModal() {
    $('#modal-root').innerHTML = '';
    document.removeEventListener('keydown', modalKeyHandler);
  }

  function modalKeyHandler(event) { if (event.key === 'Escape') closeModal(); }

  /**
   * Show a modal dialog.
   * options: { title, body (HTML), wide, actions: [{label, className, onClick}] }
   * An action whose onClick returns false keeps the dialog open.
   */
  function showModal(options) {
    const root = $('#modal-root');
    root.innerHTML = '<div class="modal-backdrop" data-close="1"><div class="modal' + (options.wide ? ' wide' : '') +
      '" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
      '<div class="modal-header"><h3 class="modal-title" id="modal-title">' + esc(options.title) + '</h3>' +
      '<button class="icon-btn" type="button" data-close="1" aria-label="Close dialog">' + icon('x') + '</button></div>' +
      '<div class="modal-body">' + options.body + '</div>' +
      '<div class="modal-actions"></div></div></div>';

    const actionsBox = $('.modal-actions', root);
    (options.actions || [{ label: 'Close', className: 'btn-outline' }]).forEach(function (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn ' + (action.className || 'btn-outline');
      button.textContent = action.label;
      button.addEventListener('click', function () {
        if (action.onClick && action.onClick() === false) return;
        closeModal();
      });
      actionsBox.appendChild(button);
    });

    root.firstChild.addEventListener('click', function (event) {
      if (event.target.closest('[data-close]') && (event.target.classList.contains('modal-backdrop') || event.target.closest('button'))) closeModal();
    });
    document.addEventListener('keydown', modalKeyHandler);
    const firstButton = actionsBox.lastChild;
    if (firstButton) firstButton.focus();
  }

  function confirmDialog(title, message, confirmLabel, onConfirm, danger) {
    showModal({
      title: title,
      body: '<p>' + message + '</p>',
      actions: [
        { label: 'Cancel', className: 'btn-outline' },
        { label: confirmLabel, className: danger ? 'btn-danger-solid' : 'btn-primary', onClick: onConfirm }
      ]
    });
  }

  function setLoading(button, isLoading, label) {
    if (!button) return;
    if (isLoading) {
      button.dataset.original = button.innerHTML;
      button.classList.add('loading');
      button.innerHTML = '<span class="spinner"></span>' + esc(label || 'Processing…');
    } else {
      button.classList.remove('loading');
      if (button.dataset.original) button.innerHTML = button.dataset.original;
    }
  }

  function formAlert(type, message) {
    return '<div class="form-alert ' + type + '" role="' + (type === 'error' ? 'alert' : 'status') + '">' +
      icon(type === 'success' ? 'check' : (type === 'info' ? 'info' : 'alert')) + '<span>' + esc(message) + '</span></div>';
  }

  // =====================================================================
  //  3. AUTHENTICATION SCREENS (simulated - see README)
  // =====================================================================

  function themeToggleHtml(id) {
    return '<button class="icon-btn" id="' + id + '" type="button" aria-label="Toggle dark mode" title="Toggle dark mode">' + icon('moon') + '</button>';
  }

  function authLayout(innerHtml) {
    return '<div class="auth-page">' +
      '<section class="auth-brand"><div class="brand-row"><span class="brand-mark">' + icon('gavel', 'icon-lg') + '</span>BidPro</div>' +
      '<div style="position:relative;z-index:1"><h1>Manage every bid<br>in one place.</h1>' +
      '<p>Track auctions, place bids, set automatic bidding limits and review your results with clear analytics and reports.</p>' +
      '<ul class="auth-points"><li>' + icon('check') + 'Live status for every bid: winning, outbid, won or lost</li>' +
      '<li>' + icon('check') + 'Auto-bid with a maximum budget you control</li>' +
      '<li>' + icon('check') + 'Analytics plus CSV and PDF reports</li></ul></div>' +
      '<p style="position:relative;z-index:1;font-size:13px;color:#a7f3d0">Internship demo project - runs entirely in your browser.</p></section>' +
      '<section class="auth-form-side"><div class="auth-theme">' + themeToggleHtml('auth-theme-btn') + '</div>' + innerHtml + '</section></div>';
  }

  function fieldHtml(id, label, type, placeholder, extra) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<div class="input-group"><input class="input" id="' + id + '" name="' + id + '" type="' + type + '" placeholder="' + esc(placeholder || '') + '" ' + (extra || '') + '></div>' +
      '<div class="error" id="' + id + '-error" role="alert"></div></div>';
  }

  function passwordFieldHtml(id, label, placeholder, autocomplete) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<div class="input-group"><input class="input" id="' + id + '" name="' + id + '" type="password" placeholder="' + esc(placeholder || '') + '" autocomplete="' + autocomplete + '">' +
      '<button class="icon-btn suffix-btn" type="button" data-toggle-password="' + id + '" aria-label="Show password" style="width:30px;height:30px;border:0">' + icon('eye', 'icon-sm') + '</button></div>' +
      '<div class="error" id="' + id + '-error" role="alert"></div></div>';
  }

  function showAuth(mode) {
    stopTimers();
    currentUser = null;
    $('#app-root').classList.add('hidden');
    const root = $('#auth-root');
    root.classList.remove('hidden');

    if (mode === 'register') {
      root.innerHTML = authLayout(
        '<div class="auth-card"><h2>Create your account</h2><p class="lead">Register to start bidding. It takes less than a minute.</p>' +
        '<form id="register-form" novalidate><div id="register-alert"></div>' +
        fieldHtml('reg-name', 'Full name', 'text', 'e.g. Meera Krishnan', 'autocomplete="name"') +
        fieldHtml('reg-email', 'Email address', 'email', 'you@example.com', 'autocomplete="email"') +
        passwordFieldHtml('reg-password', 'Password', 'At least 8 characters, letters and numbers', 'new-password') +
        '<div class="strength" style="margin:-8px 0 16px" aria-hidden="true"><span id="strength-bar"></span></div>' +
        passwordFieldHtml('reg-confirm', 'Confirm password', 'Re-enter your password', 'new-password') +
        '<button class="btn btn-primary btn-block" type="submit" id="register-submit">Create account</button></form>' +
        '<p class="auth-switch">Already registered? <a href="#/login">Sign in</a></p>' +
        '<p class="auth-disclaimer">Demo authentication only: accounts are stored in this browser\'s Local Storage and the password is only lightly scrambled. This is not production-grade security.</p></div>');
      bindAuthCommon();
      bindRegister();
    } else {
      root.innerHTML = authLayout(
        '<div class="auth-card"><h2>Welcome back</h2><p class="lead">Sign in to manage your bids and auctions.</p>' +
        '<form id="login-form" novalidate><div id="login-alert"></div>' +
        fieldHtml('login-email', 'Email address', 'email', 'you@example.com', 'autocomplete="username"') +
        passwordFieldHtml('login-password', 'Password', 'Your password', 'current-password') +
        '<button class="btn btn-primary btn-block" type="submit" id="login-submit">Sign in</button></form>' +
        '<p class="auth-switch">New to BidPro? <a href="#/register">Create an account</a></p>' +
        '<div class="demo-box"><strong>Demo account</strong><br>Email: <code>' + Seed.DEMO_USER.email + '</code><br>Password: <code>' + Seed.DEMO_USER.password + '</code><br>' +
        '<button class="btn btn-outline btn-sm" type="button" id="fill-demo" style="margin-top:8px">Fill demo credentials</button></div>' +
        '<p class="auth-disclaimer">Demo authentication only: accounts and the sign-in session live in this browser\'s Local Storage. This is not production-grade security.</p></div>');
      bindAuthCommon();
      bindLogin();
    }
    $('#' + (mode === 'register' ? 'reg-name' : 'login-email')).focus();
  }

  function bindAuthCommon() {
    $('#auth-theme-btn').addEventListener('click', toggleTheme);
    updateThemeButtons();
    $all('[data-toggle-password]').forEach(function (button) {
      button.addEventListener('click', function () {
        const input = document.getElementById(button.dataset.togglePassword);
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        button.innerHTML = icon(show ? 'eyeoff' : 'eye', 'icon-sm');
      });
    });
  }

  function setFieldError(id, message) {
    const input = document.getElementById(id);
    const error = document.getElementById(id + '-error');
    if (input) input.classList.toggle('invalid', !!message);
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
    if (error) error.textContent = message || '';
  }

  function bindLogin() {
    $('#fill-demo').addEventListener('click', function () {
      $('#login-email').value = Seed.DEMO_USER.email;
      $('#login-password').value = Seed.DEMO_USER.password;
      $('#login-alert').innerHTML = '';
      setFieldError('login-email', '');
      setFieldError('login-password', '');
    });
    $('#login-form').addEventListener('submit', function (event) {
      event.preventDefault();
      const email = $('#login-email').value;
      const password = $('#login-password').value;
      setFieldError('login-email', email.trim() ? '' : 'Please enter your email address.');
      setFieldError('login-password', password ? '' : 'Please enter your password.');
      if (!email.trim() || !password) return;

      const button = $('#login-submit');
      setLoading(button, true, 'Signing in…');
      setTimeout(function () {
        const result = Engine.loginUser(email, password);
        if (!result.ok) {
          setLoading(button, false);
          $('#login-alert').innerHTML = formAlert('error', result.error);
          return;
        }
        Data.setSession(result.user.id);
        startApp(result.user);
        location.hash = '#/dashboard';
        showToast('success', 'Signed in', 'Welcome back, ' + result.user.name.split(' ')[0] + '.');
      }, 400);
    });
  }

  function passwordStrength(password) {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score++;
    return score;
  }

  function bindRegister() {
    $('#reg-password').addEventListener('input', function (event) {
      const score = passwordStrength(event.target.value);
      const bar = $('#strength-bar');
      bar.style.width = (score * 25) + '%';
      bar.style.background = ['var(--danger)', 'var(--danger)', 'var(--chart-outbid)', 'var(--primary)', 'var(--primary)'][score];
    });

    $('#register-form').addEventListener('submit', function (event) {
      event.preventDefault();
      const form = {
        name: $('#reg-name').value,
        email: $('#reg-email').value,
        password: $('#reg-password').value,
        confirmPassword: $('#reg-confirm').value
      };
      const errors = Engine.validateRegistration(form);
      setFieldError('reg-name', errors.name);
      setFieldError('reg-email', errors.email);
      setFieldError('reg-password', errors.password);
      setFieldError('reg-confirm', errors.confirmPassword);
      if (Object.keys(errors).length) {
        $('#register-alert').innerHTML = formAlert('error', 'Please fix the highlighted fields.');
        return;
      }
      const button = $('#register-submit');
      setLoading(button, true, 'Creating account…');
      setTimeout(function () {
        const result = Engine.registerUser(form);
        if (!result.ok) {
          setLoading(button, false);
          setFieldError('reg-email', result.errors.email);
          return;
        }
        Data.setSession(result.user.id);
        startApp(result.user);
        location.hash = '#/dashboard';
        showToast('success', 'Account created', 'Welcome to BidPro, ' + result.user.name.split(' ')[0] + '!');
      }, 450);
    });
  }

  function logout() {
    Data.clearSession();
    closeModal();
    showAuth('login');
    location.hash = '#/login';
    showToast('info', 'Signed out', 'You have been logged out.');
  }

  // =====================================================================
  //  4. APP SHELL
  // =====================================================================

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1310' : '#059669');
    updateThemeButtons();
  }

  function updateThemeButtons() {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    ['theme-toggle', 'auth-theme-btn'].forEach(function (id) {
      const button = document.getElementById(id);
      if (!button) return;
      button.innerHTML = icon(dark ? 'sun' : 'moon');
      button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    });
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    Data.setSetting('theme', next);
    applyTheme(next);
    drawCharts(); // chart colours come from CSS variables, so just redraw
  }

  function initTheme() {
    const saved = Data.getSettings().theme;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  }

  function openSidebar(open) {
    $('#sidebar').classList.toggle('open', open);
    $('#sidebar-overlay').classList.toggle('visible', open);
    $('#menu-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function closeDropdowns() {
    ['notif-panel', 'user-panel'].forEach(function (id) { $('#' + id).classList.add('hidden'); });
    $('#notif-btn').setAttribute('aria-expanded', 'false');
    $('#user-btn').setAttribute('aria-expanded', 'false');
  }

  function userNotifications() {
    return state.notifications
      .filter(function (n) { return n.userId === currentUser.id; })
      .sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : (a.timestamp > b.timestamp ? -1 : (a.id < b.id ? 1 : -1)); });
  }

  function notificationIcon(type) {
    return { outbid: 'trending', highest: 'trophy', deadline: 'clock', ended: 'gavel', autobid: 'zap' }[type] || 'bell';
  }

  function relativeTime(iso) {
    const diff = Engine.nowMs() - Date.parse(iso);
    if (diff < 60000) return 'just now';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return minutes + ' min ago';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' h ago';
    return Math.floor(hours / 24) + ' d ago';
  }

  function notificationItemHtml(n) {
    return '<div class="notif-item notif-link' + (n.read ? '' : ' unread') + '" data-notif="' + esc(n.id) + '" tabindex="0" role="button">' +
      '<span class="notif-icon ' + esc(n.type) + '">' + icon(notificationIcon(n.type), 'icon-sm') + '</span>' +
      '<div><div class="notif-text">' + esc(n.message) + '</div><div class="notif-time">' + esc(relativeTime(n.timestamp)) + '</div></div></div>';
  }

  function updateNotificationBadge() {
    const unread = userNotifications().filter(function (n) { return !n.read; }).length;
    const badge = $('#notif-count');
    badge.textContent = unread > 99 ? '99+' : unread;
    badge.classList.toggle('hidden', unread === 0);
    const navBadge = $('#nav-unread');
    navBadge.textContent = unread > 99 ? '99+' : unread;
    navBadge.classList.toggle('hidden', unread === 0);
  }

  function renderNotificationPanel() {
    const list = userNotifications();
    const unread = list.filter(function (n) { return !n.read; }).length;
    $('#notif-panel').innerHTML =
      '<div class="dropdown-header"><span>Notifications' + (unread ? ' (' + unread + ' new)' : '') + '</span>' +
      '<button class="btn btn-ghost btn-sm" type="button" id="mark-all-read"' + (unread ? '' : ' disabled') + '>Mark all read</button></div>' +
      '<div class="dropdown-list">' + (list.length ? list.slice(0, 8).map(notificationItemHtml).join('') :
        emptyState('bell', 'No notifications', 'Alerts about outbids, deadlines and results will appear here.')) + '</div>' +
      '<div class="dropdown-footer"><a href="#/tracking" id="notif-view-all">View all in Bid Tracking</a></div>';
  }

  function markAllRead() {
    state.notifications.forEach(function (n) { if (n.userId === currentUser.id) n.read = true; });
    Data.save('notifications');
    updateNotificationBadge();
    renderNotificationPanel();
    if (currentRoute().name === 'tracking') renderRoute();
  }

  function openNotification(id) {
    const note = state.notifications.find(function (n) { return n.id === id; });
    if (!note) return;
    note.read = true;
    Data.save('notifications');
    updateNotificationBadge();
    closeDropdowns();
    const auction = note.auctionId ? Engine.getAuction(note.auctionId) : null;
    if (auction && Engine.isAuctionOpen(auction)) {
      ui.selectedAuctionId = auction.id;
      location.hash = '#/place-bid';
    } else {
      location.hash = '#/tracking';
    }
    renderRoute();
  }

  /** Show a toast for notifications that arrived since the last check, and update the badges. */
  function announceNewNotifications() {
    const fresh = userNotifications().filter(function (n) { return !seenNotificationIds[n.id]; });
    fresh.slice(0, 3).reverse().forEach(function (n) {
      const type = n.type === 'outbid' || n.type === 'deadline' ? 'warn' : (n.type === 'highest' ? 'success' : 'info');
      const title = { outbid: 'You were outbid', highest: 'Highest bidder', deadline: 'Auction ending soon', ended: 'Auction ended', autobid: 'Auto-bid' }[n.type] || 'Notification';
      showToast(type, title, n.message);
    });
    userNotifications().forEach(function (n) { seenNotificationIds[n.id] = true; });
    updateNotificationBadge();
    if (!$('#notif-panel').classList.contains('hidden')) renderNotificationPanel();
  }

  function bindShell() {
    $('#menu-btn').addEventListener('click', function () { openSidebar(!$('#sidebar').classList.contains('open')); });
    $('#sidebar-overlay').addEventListener('click', function () { openSidebar(false); });
    $('#theme-toggle').addEventListener('click', toggleTheme);

    $('#notif-btn').addEventListener('click', function (event) {
      event.stopPropagation();
      const panel = $('#notif-panel');
      const willOpen = panel.classList.contains('hidden');
      closeDropdowns();
      if (willOpen) {
        renderNotificationPanel();
        panel.classList.remove('hidden');
        $('#notif-btn').setAttribute('aria-expanded', 'true');
      }
    });

    $('#notif-panel').addEventListener('click', function (event) {
      event.stopPropagation();
      if (event.target.closest('#mark-all-read')) { markAllRead(); return; }
      if (event.target.closest('#notif-view-all')) { closeDropdowns(); return; }
      const item = event.target.closest('[data-notif]');
      if (item) openNotification(item.dataset.notif);
    });
    $('#notif-panel').addEventListener('keydown', function (event) {
      const item = event.target.closest('[data-notif]');
      if (item && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openNotification(item.dataset.notif); }
    });

    $('#user-btn').addEventListener('click', function (event) {
      event.stopPropagation();
      const panel = $('#user-panel');
      const willOpen = panel.classList.contains('hidden');
      closeDropdowns();
      if (willOpen) {
        panel.innerHTML = '<div style="padding:14px 16px;border-bottom:1px solid var(--border)"><div style="font-weight:600">' + esc(currentUser.name) + '</div>' +
          '<div class="subtle">' + esc(currentUser.email) + '</div></div>' +
          '<button class="menu-item" type="button" id="menu-logout">' + icon('logout') + 'Sign out</button>';
        panel.classList.remove('hidden');
        $('#user-btn').setAttribute('aria-expanded', 'true');
        $('#menu-logout').addEventListener('click', logout);
      }
    });

    document.addEventListener('click', function (event) {
      if (!event.target.closest('.dropdown')) closeDropdowns();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { closeDropdowns(); openSidebar(false); }
    });

    $('#live-toggle').addEventListener('click', function () {
      const turnOn = $('#live-toggle').getAttribute('aria-pressed') !== 'true';
      setLiveUpdates(turnOn, true);
    });

    $('#reset-demo-btn').addEventListener('click', function () {
      confirmDialog('Reset demo data?',
        'This deletes every bid, auto-bid setting, notification and registered account, then restores the original sample data. You can then sign in with the demo account.',
        'Reset data', resetDemoData, true);
    });

    // Navigation clicks inside the page (cards, buttons with data-nav)
    $('#view').addEventListener('click', handleViewClick);

    window.addEventListener('resize', Utils.debounce(drawCharts, 200));
  }

  function resetDemoData() {
    Seed.run();
    seenNotificationIds = {};
    const stillExists = currentUser && Engine.getUser(currentUser.id);
    if (!stillExists) {
      Data.clearSession();
      showAuth('login');
      location.hash = '#/login';
      showToast('success', 'Demo data restored', 'Sign in with the demo account to continue.');
      return;
    }
    currentUser = Engine.getUser(currentUser.id);
    userNotifications().forEach(function (n) { seenNotificationIds[n.id] = true; });
    ui.selectedAuctionId = null;
    ui.listing.selected = [];
    updateNotificationBadge();
    renderRoute();
    showToast('success', 'Demo data restored', 'Sample auctions, bids and history have been reset.');
  }

  function setLiveUpdates(on, announce) {
    Data.setSetting('live', on);
    $('#live-toggle').setAttribute('aria-pressed', on ? 'true' : 'false');
    clearInterval(liveTimer);
    liveTimer = null;
    if (on) liveTimer = setInterval(runLiveTick, LIVE_INTERVAL_MS);
    if (announce) {
      showToast('info', on ? 'Live updates on' : 'Live updates off',
        on ? 'Simulated bidders will place a bid every few seconds.' : 'Simulated bidders have stopped.');
    }
  }

  /** One step of the simulation: a made-up bidder places a bid on a random open auction. */
  function runLiveTick() {
    if (!currentUser || document.hidden) return;
    const result = Engine.simulateLiveBid(currentUser.id);
    if (result) {
      announceNewNotifications();
      softRefresh();
    }
  }

  function clockTick() {
    if (!currentUser) return;
    const changes = Engine.syncAuctionStates();
    announceNewNotifications();
    if (changes.closed.length || changes.started.length || changes.warned.length || true) softRefresh();
  }

  /** Redraw the current page, unless the user is typing into a form (which would lose their input). */
  function softRefresh() {
    const active = document.activeElement;
    const typing = active && $('#view').contains(active) && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName);
    if (!typing && $('#modal-root').children.length === 0) renderRoute(true);
  }

  function stopTimers() {
    clearInterval(liveTimer);
    clearInterval(clockTimer);
    liveTimer = null;
    clockTimer = null;
  }

  function startApp(user) {
    currentUser = user;
    $('#auth-root').classList.add('hidden');
    $('#auth-root').innerHTML = '';
    $('#app-root').classList.remove('hidden');
    $('#user-avatar').textContent = initials(user.name);
    $('#user-name').textContent = user.name;
    $('#storage-warning').classList.toggle('hidden', Data.isStorageAvailable());
    updateThemeButtons();

    seenNotificationIds = {};
    userNotifications().forEach(function (n) { seenNotificationIds[n.id] = true; });
    updateNotificationBadge();

    clearInterval(clockTimer);
    clockTimer = setInterval(clockTick, CLOCK_INTERVAL_MS);
    setLiveUpdates(!!Data.getSettings().live, false);
    renderRoute();
  }

  // =====================================================================
  //  5. ROUTER
  // =====================================================================

  function currentRoute() {
    const hash = location.hash.replace(/^#\/?/, '');
    const parts = hash.split('/');
    return { name: parts[0] || 'dashboard', param: parts[1] ? decodeURIComponent(parts[1]) : null };
  }

  function navigate(hash) {
    if (location.hash === hash) renderRoute();
    else location.hash = hash;
  }

  function handleViewClick(event) {
    const navButton = event.target.closest('[data-nav]');
    if (navButton) {
      event.preventDefault();
      if (navButton.dataset.status !== undefined) ui.tracking.status = navButton.dataset.status;
      if (navButton.dataset.mine) { ui.listing.mine = true; ui.listing.page = 1; }
      if (navButton.dataset.auction) ui.selectedAuctionId = navButton.dataset.auction;
      navigate(navButton.dataset.nav);
      return;
    }
    const bidRow = event.target.closest('[data-bid-link]');
    if (bidRow && !event.target.closest('a, button, input, label')) {
      navigate('#/bid/' + bidRow.dataset.bidLink);
    }
  }

  const PAGES = {
    'dashboard': renderDashboard,
    'place-bid': renderPlaceBid,
    'bids': renderListing,
    'bid': renderBidDetail,
    'tracking': renderTracking,
    'history': renderHistory,
    'auto-bid': renderAutoBid,
    'analytics': renderAnalytics,
    'reports': renderReports
  };

  function renderRoute(isRefresh) {
    const hashName = location.hash.replace(/^#\/?/, '').split('/')[0];
    if (!currentUser) {
      showAuth(hashName === 'register' ? 'register' : 'login');
      return;
    }
    if (hashName === 'login' || hashName === 'register' || hashName === '') {
      location.replace('#/dashboard');
      return;
    }

    const route = currentRoute();
    const page = PAGES[route.name];
    const view = $('#view');
    chartJobs = {};

    if (!page) {
      view.innerHTML = pageHeader('Page not found', 'The page you asked for does not exist.') +
        '<div class="card">' + emptyState('alert', 'Page not found', 'Check the address or use the menu to continue.',
          '<a class="btn btn-primary" href="#/dashboard">Go to dashboard</a>') + '</div>';
      $('#topbar-title').textContent = 'Not found';
      updateNav('');
      return;
    }

    Engine.syncAuctionStates();
    const scrollY = window.scrollY;
    view.innerHTML = page(route.param);
    $('#topbar-title').textContent = ROUTE_TITLES[route.name];
    document.title = ROUTE_TITLES[route.name] + ' – BidPro';
    updateNav(route.name === 'bid' ? 'bids' : route.name);
    drawCharts();

    if (isRefresh) {
      window.scrollTo(0, scrollY);
    } else {
      openSidebar(false);
      window.scrollTo(0, 0);
    }
    updateNotificationBadge();
  }

  function updateNav(activeName) {
    $all('.nav-link').forEach(function (link) {
      const active = link.dataset.route === activeName;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
  }

  function registerChart(id, buildFunction) { chartJobs[id] = buildFunction; }

  /** Draw all charts of the current page. Each chart is measured so it fits its container exactly. */
  function drawCharts() {
    Object.keys(chartJobs).forEach(function (id) {
      const element = document.getElementById(id);
      if (!element) return;
      element.innerHTML = chartJobs[id](element.clientWidth || 560);
    });
  }

  // =====================================================================
  //  6. PAGES
  // =====================================================================

  // ---------- shared pieces used by several pages ----------

  function statCard(options) {
    return '<button class="stat-card" type="button" data-nav="' + options.nav + '"' +
      (options.status !== undefined ? ' data-status="' + options.status + '"' : '') +
      (options.mine ? ' data-mine="1"' : '') + ' aria-label="' + esc(options.label + ': ' + options.value + '. Open details.') + '">' +
      '<div class="stat-top"><span class="stat-label">' + esc(options.label) + '</span><span class="stat-icon ' + (options.tone || '') + '">' + icon(options.icon) + '</span></div>' +
      '<div class="stat-value">' + esc(options.value) + '</div><div class="stat-sub">' + esc(options.sub || '') + '</div></button>';
  }

  function dayOrderedBids(bids) {
    return bids.slice().sort(function (a, b) { return a.timestamp < b.timestamp ? 1 : (a.timestamp > b.timestamp ? -1 : (a.id < b.id ? 1 : -1)); });
  }

  // =====================================================================
  //  MODULE 1: DASHBOARD
  // =====================================================================

  function renderDashboard() {
    const user = currentUser;
    const stats = Analytics.getDashboardStats(user.id);
    const analytics = Analytics.getAnalytics(user.id);
    const myBids = dayOrderedBids(Analytics.getUserBids(user.id)).slice(0, 6);
    const recentAuctions = state.auctions
      .filter(function (a) { return a.status !== 'upcoming'; })
      .sort(function (a, b) { return a.startTime < b.startTime ? 1 : -1; })
      .slice(0, 5);
    const deadlines = state.auctions
      .filter(function (a) { return Engine.isAuctionOpen(a); })
      .sort(function (a, b) { return Date.parse(a.endTime) - Date.parse(b.endTime); })
      .slice(0, 5);

    registerChart('dash-outcomes', function () {
      return Charts.donut({
        data: [
          { label: 'Won (final)', value: stats.wonFinal, color: 'var(--chart-won)' },
          { label: 'Winning (live)', value: stats.liveWinning, color: 'var(--chart-winning)' },
          { label: 'Outbid (live)', value: stats.liveOutbid, color: 'var(--chart-outbid)' },
          { label: 'Lost (final)', value: stats.lostFinal, color: 'var(--chart-lost)' }
        ],
        centerValue: stats.activeBids + stats.finishedAuctions, centerLabel: 'auctions entered',
        ariaLabel: 'Your auction outcomes', emptyMessage: 'Place a bid to see your outcomes here.'
      });
    });
    registerChart('dash-activity', function (width) {
      return Charts.lineChart({
        labels: analytics.activity.labels, width: width, height: 230, ariaLabel: 'Bids per day for the last 14 days',
        series: [
          { name: 'Your bids', color: 'var(--chart-you)', values: analytics.activity.yours },
          { name: 'All bidders', color: 'var(--chart-b)', values: analytics.activity.everyone }
        ],
        emptyMessage: 'No bids in the last 14 days.'
      });
    });

    const statCards = [
      statCard({ label: 'Total bids', value: stats.totalBids, sub: 'All bids you have placed', icon: 'list', nav: '#/bids', mine: true }),
      statCard({ label: 'Active bids', value: stats.activeBids, sub: 'Auctions still open that you bid on', icon: 'activity', tone: 'info', nav: '#/tracking', status: '' }),
      statCard({ label: 'Winning bids', value: stats.winningBids, sub: stats.wonFinal + ' won (final) · ' + stats.liveWinning + ' winning now', icon: 'trophy', nav: '#/tracking', status: 'Winning' }),
      statCard({ label: 'Losing bids', value: stats.losingBids, sub: stats.lostFinal + ' lost (final) · ' + stats.liveOutbid + ' outbid now', icon: 'trending', tone: 'danger', nav: '#/tracking', status: 'Outbid' }),
      statCard({ label: 'Total amount spent', value: money(stats.totalSpent), sub: money(stats.committed) + ' more if you keep leading', icon: 'rupee', tone: 'warn', nav: '#/reports' }),
      statCard({ label: 'Active auctions', value: stats.activeAuctions, sub: 'Open for bidding right now', icon: 'gavel', nav: '#/place-bid' })
    ].join('');

    const recentBidsHtml = myBids.length ? myBids.map(function (bid) {
      return '<a class="list-item" href="#/bid/' + esc(bid.id) + '"><div class="grow"><div class="title">' + esc(Engine.auctionTitle(bid.auctionId)) + '</div>' +
        '<div class="meta">' + esc(relativeTime(bid.timestamp)) + ' · ' + esc(bid.type) + '</div></div>' +
        '<div><div class="amount">' + money(bid.amount) + '</div><div style="text-align:right">' + statusBadge(bid) + '</div></div></a>';
    }).join('') : emptyState('gavel', 'No bids yet', 'Your latest bidding activity will appear here.', '<a class="btn btn-primary btn-sm" href="#/place-bid">Place your first bid</a>');

    const recentAuctionsHtml = recentAuctions.map(function (a) {
      return '<button class="list-item clickable" type="button" style="width:100%;background:none;border:0;border-bottom:1px solid var(--border);text-align:left;font:inherit;color:inherit"' +
        (Engine.isAuctionOpen(a) ? ' data-nav="#/place-bid" data-auction="' + esc(a.id) + '"' : ' data-nav="#/history"') + '>' +
        '<div class="grow"><div class="title">' + esc(a.title) + '</div><div class="meta">' + esc(a.category) + ' · ' + auctionStatusBadge(a) + '</div></div>' +
        '<div><div class="amount">' + money(a.currentBid || a.startingPrice) + '</div><div class="meta" style="text-align:right">' + (a.currentBid ? 'highest bid' : 'starting price') + '</div></div></button>';
    }).join('');

    const deadlinesHtml = deadlines.length ? deadlines.map(function (a) {
      return '<button class="list-item clickable" type="button" style="width:100%;background:none;border:0;border-bottom:1px solid var(--border);text-align:left;font:inherit;color:inherit" data-nav="#/place-bid" data-auction="' + esc(a.id) + '">' +
        '<div class="grow"><div class="title">' + esc(a.title) + '</div><div class="meta">Ends ' + esc(Utils.formatDateTime(a.endTime)) + '</div></div>' +
        '<div class="amount" style="font-size:14px">' + timeLeftHtml(a) + '</div></button>';
    }).join('') : emptyState('clock', 'No open auctions', 'There are no auctions with upcoming deadlines.');

    return pageHeader('Dashboard', 'Welcome back, ' + esc(user.name.split(' ')[0]) + '. Here is your bidding overview.',
      '<a class="btn btn-primary" href="#/place-bid">' + icon('gavel') + 'Place a bid</a>') +
      '<div class="stat-grid">' + statCards + '</div>' +
      '<div class="grid grid-main-side mt-24">' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Bidding activity</div><div class="card-sub">Bids placed per day, last 14 days</div></div></div><div class="card-body"><div id="dash-activity"></div></div></div>' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Win rate</div><div class="card-sub">Based on finished auctions only</div></div></div>' +
      '<div class="card-body"><div class="big-rate">' + stats.winRate + '%</div>' +
      '<p class="muted" style="margin:6px 0 12px">' + stats.wonFinal + ' won out of ' + stats.finishedAuctions + ' finished auctions you took part in.</p>' +
      Charts.progressBar(stats.winRate, 'Win rate') + '<div class="mt-24" id="dash-outcomes"></div></div></div></div>' +
      '<div class="dash-columns mt-24">' +
      '<div class="card"><div class="card-header"><div class="card-title">Recent bidding activity</div><a class="btn btn-ghost btn-sm" href="#/bids" data-nav="#/bids" data-mine="1">View all</a></div><div class="card-body flush">' + recentBidsHtml + '</div></div>' +
      '<div class="card"><div class="card-header"><div class="card-title">Recent auctions</div><a class="btn btn-ghost btn-sm" href="#/place-bid">Browse</a></div><div class="card-body flush">' + recentAuctionsHtml + '</div></div>' +
      '<div class="card"><div class="card-header"><div class="card-title">Upcoming deadlines</div></div><div class="card-body flush">' + deadlinesHtml + '</div></div></div>';
  }

  // =====================================================================
  //  MODULE 2: PLACE BID
  // =====================================================================

  function openAuctions() {
    return state.auctions
      .filter(function (a) { return Engine.isAuctionOpen(a); })
      .sort(function (a, b) { return Date.parse(a.endTime) - Date.parse(b.endTime); });
  }

  function auctionCardHtml(auction, selected) {
    const hasBids = Engine.hasBids(auction);
    return '<button class="auction-card' + (selected ? ' selected' : '') + '" type="button" data-pick-auction="' + esc(auction.id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
      '<div class="auction-card-top"><span class="auction-thumb">' + icon('package', 'icon-lg') + '</span><div><h3>' + esc(auction.title) + '</h3><div class="cat">' + esc(auction.category) + ' · ' + esc(auction.id) + '</div></div></div>' +
      '<p class="desc">' + esc(auction.description) + '</p>' +
      '<dl class="figures" style="margin:0"><div><dt>' + (hasBids ? 'Highest bid' : 'Starting price') + '</dt><dd>' + money(hasBids ? auction.currentBid : auction.startingPrice) + '</dd></div>' +
      '<div><dt>Min. increment</dt><dd>' + money(auction.minIncrement) + '</dd></div></dl>' +
      '<div class="foot"><span>Ends ' + esc(Utils.formatDate(auction.endTime)) + '</span>' + timeLeftHtml(auction) + '</div></button>';
  }

  function bidPanelHtml(auction) {
    if (!auction) {
      return '<div class="card bid-panel"><div class="card-body">' + emptyState('gavel', 'Select an auction', 'Choose an auction from the list to see its details and place a bid.') + '</div></div>';
    }
    const minimum = Engine.getMinimumBid(auction);
    const hasBids = Engine.hasBids(auction);
    const leader = hasBids ? Engine.userName(auction.highestBidderId) + (auction.highestBidderId === currentUser.id ? ' (you)' : '') : 'No bids yet';
    const myBest = Engine.getValidBids(auction.id).find(function (b) { return b.bidderId === currentUser.id; });
    const recent = dayOrderedBids(Engine.getValidBids(auction.id)).slice(0, 4);
    const type = ui.bidType;

    const typeOptions = ['Manual Bid', 'Incremental Bid', 'Max Bid'].map(function (name) {
      return '<label class="type-option' + (type === name ? ' selected' : '') + '"><input type="radio" name="bid-type" value="' + name + '"' + (type === name ? ' checked' : '') + '>' +
        '<div><div class="t-name">' + name + '</div><div class="t-desc">' + esc(Data.BID_TYPES[name].description) + '</div></div></label>';
    }).join('');

    const stepOptions = [1, 2, 3, 4, 5].map(function (n) {
      return '<option value="' + n + '"' + (Number(ui.bidSteps) === n ? ' selected' : '') + '>' + n + (n === 1 ? ' increment (minimum bid)' : ' increments') + ' - ' + money(minimum + (n - 1) * auction.minIncrement) + '</option>';
    }).join('');

    let amountField = '';
    if (type === 'Manual Bid') {
      amountField = '<div class="field"><label for="bid-amount">Your bid amount</label><div class="input-group"><span class="prefix">₹</span>' +
        '<input class="input" id="bid-amount" inputmode="numeric" autocomplete="off" placeholder="' + minimum + '" value="' + esc(ui.bidAmount) + '"></div>' +
        '<div class="hint">Minimum allowed: <strong>' + money(minimum) + '</strong></div></div>';
    } else if (type === 'Incremental Bid') {
      amountField = '<div class="field"><label for="bid-steps">Raise the bid by</label><select class="select" id="bid-steps">' + stepOptions + '</select>' +
        '<div class="hint">Each increment is ' + money(auction.minIncrement) + '.</div></div>';
    } else {
      amountField = '<div class="field"><label for="bid-max">Your maximum bid</label><div class="input-group"><span class="prefix">₹</span>' +
        '<input class="input" id="bid-max" inputmode="numeric" autocomplete="off" placeholder="' + (minimum + 5 * auction.minIncrement) + '" value="' + esc(ui.bidMax) + '"></div>' +
        '<div class="hint">BidPro places <strong>' + money(minimum) + '</strong> now and raises your bid automatically (Proxy Bid) when others bid, never above your maximum.</div></div>';
    }

    const calcChips = Engine.incrementOptions(auction).map(function (option) {
      return '<button type="button" class="amount-chip" data-fill-amount="' + option.amount + '">' + money(option.amount) +
        '<small>' + (option.extraIncrements === 0 ? 'minimum' : '+' + option.extraIncrements + ' × ' + money(auction.minIncrement)) + '</small></button>';
    }).join('');

    return '<div class="card bid-panel"><div class="card-header"><div><div class="card-title">' + esc(auction.title) + '</div>' +
      '<div class="card-sub">' + esc(auction.id) + ' · ' + esc(auction.category) + ' · ' + auctionStatusBadge(auction) + '</div></div></div>' +
      '<div class="card-body"><p class="muted">' + esc(auction.description) + '</p>' +
      '<div class="price-row"><div class="price-box"><div class="label">Starting price</div><div class="value">' + money(auction.startingPrice) + '</div></div>' +
      '<div class="price-box highlight"><div class="label">Highest bid</div><div class="value">' + (hasBids ? money(auction.currentBid) : '—') + '</div></div>' +
      '<div class="price-box"><div class="label">Min. increment</div><div class="value">' + money(auction.minIncrement) + '</div></div></div>' +
      '<dl class="detail-grid" style="margin-bottom:18px;grid-template-columns:repeat(2,minmax(0,1fr))">' +
      '<div class="detail-item"><dt>Highest bidder</dt><dd>' + esc(leader) + '</dd></div>' +
      '<div class="detail-item"><dt>Auction ends</dt><dd>' + esc(Utils.formatDateTime(auction.endTime)) + ' · ' + timeLeftHtml(auction) + '</dd></div>' +
      '<div class="detail-item"><dt>Next minimum bid</dt><dd><strong>' + money(minimum) + '</strong></dd></div>' +
      '<div class="detail-item"><dt>Your best bid</dt><dd>' + (myBest ? money(myBest.amount) + ' ' + statusBadge(myBest) : 'You have not bid yet') + '</dd></div></dl>' +
      '<form id="bid-form" novalidate><div id="bid-alert"></div>' +
      '<div class="field-label" style="margin-bottom:8px">Bid type</div><div class="type-options">' + typeOptions + '</div>' +
      amountField +
      '<button class="btn btn-primary btn-block" type="submit" id="bid-submit">' + icon('gavel') + 'Place bid</button>' +
      '<p class="subtle" style="margin-top:10px"><strong>Auto Bid</strong> and <strong>Proxy Bid</strong> are created by BidPro for you (see the Auto-Bid page); you cannot select them here.</p></form>' +
      '<div class="calc-box"><h4>' + icon('calculator') + 'Bid increment calculator</h4>' +
      '<div class="chip-row">' + calcChips + '</div>' +
      '<div class="field" style="margin:14px 0 0"><label for="calc-budget">What is your budget?</label><div class="input-group"><span class="prefix">₹</span><input class="input" id="calc-budget" inputmode="numeric" placeholder="e.g. ' + (minimum + 4 * auction.minIncrement) + '" autocomplete="off"></div></div>' +
      '<div id="calc-result" class="hint" style="margin-top:8px" aria-live="polite">Tap an amount above to use it, or enter a budget to see the highest bid you can afford.</div></div>' +
      (recent.length ? '<h4 style="margin:20px 0 6px;font-size:14px">Latest bids on this auction</h4>' + recent.map(function (b) {
        return '<div class="list-item" style="padding:8px 0"><div class="grow"><div class="title">' + esc(Engine.userName(b.bidderId)) + (b.bidderId === currentUser.id ? ' (you)' : '') + '</div>' +
          '<div class="meta">' + esc(relativeTime(b.timestamp)) + ' · ' + esc(b.type) + '</div></div><div class="amount">' + money(b.amount) + '</div></div>';
      }).join('') : '') + '</div></div>';
  }

  function renderPlaceBid() {
    const auctions = openAuctions();
    if (!auctions.some(function (a) { return a.id === ui.selectedAuctionId; })) {
      ui.selectedAuctionId = auctions.length ? auctions[0].id : null;
    }
    const search = ui.placeSearch.trim().toLowerCase();
    const visible = auctions.filter(function (a) {
      return !search || a.title.toLowerCase().indexOf(search) !== -1 || a.category.toLowerCase().indexOf(search) !== -1;
    });
    const upcoming = state.auctions.filter(function (a) { return a.status === 'upcoming'; });

    const list = visible.length
      ? '<div class="auction-list">' + visible.map(function (a) { return auctionCardHtml(a, a.id === ui.selectedAuctionId); }).join('') + '</div>'
      : emptyState('search', auctions.length ? 'No matching auctions' : 'No active auctions', auctions.length ? 'Try a different search word.' : 'There are no open auctions right now. Reset the demo data from the sidebar to restore the sample auctions.');

    return pageHeader('Place Bid', 'Choose an active auction, review its details and place a bid.') +
      (upcoming.length ? '<div class="banner" style="margin-bottom:20px">' + icon('info') + '<div><strong>' + upcoming.length + ' upcoming auction' + (upcoming.length > 1 ? 's' : '') + '.</strong> ' +
        esc(upcoming[0].title) + ' opens ' + esc(Utils.formatDateTime(upcoming[0].startTime)) + '. Bidding is not possible before then.</div></div>' : '') +
      '<div class="bid-layout"><div><div class="field"><label for="place-search" class="sr-only">Search auctions</label>' +
      '<div class="input-group"><span class="prefix">' + icon('search', 'icon-sm') + '</span><input class="input" id="place-search" placeholder="Search active auctions…" value="' + esc(ui.placeSearch) + '" autocomplete="off"></div></div>' +
      '<div id="auction-list-box">' + list + '</div></div>' +
      '<div id="bid-panel-box">' + bidPanelHtml(Engine.getAuction(ui.selectedAuctionId)) + '</div></div>' +
      '<script type="application/x-bind" data-bind="place-bid"></script>';
  }

  /** Called after the Place Bid page is in the document: attaches its events. */
  function bindPlaceBid() {
    const view = $('#view');
    if (!$('#bid-panel-box', view)) return;

    $('#place-search', view).addEventListener('input', function (event) {
      ui.placeSearch = event.target.value;
      const search = ui.placeSearch.trim().toLowerCase();
      const visible = openAuctions().filter(function (a) { return !search || a.title.toLowerCase().indexOf(search) !== -1 || a.category.toLowerCase().indexOf(search) !== -1; });
      $('#auction-list-box', view).innerHTML = visible.length
        ? '<div class="auction-list">' + visible.map(function (a) { return auctionCardHtml(a, a.id === ui.selectedAuctionId); }).join('') + '</div>'
        : emptyState('search', 'No matching auctions', 'Try a different search word.');
    });

    $('#auction-list-box', view).addEventListener('click', function (event) {
      const card = event.target.closest('[data-pick-auction]');
      if (!card) return;
      ui.selectedAuctionId = card.dataset.pickAuction;
      ui.bidAmount = '';
      ui.bidMax = '';
      ui.bidSteps = 1;
      refreshPlaceBidPanels();
      if (window.innerWidth < 1200) $('#bid-panel-box').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    const panelBox = $('#bid-panel-box', view);
    panelBox.addEventListener('change', function (event) {
      if (event.target.name === 'bid-type') {
        ui.bidType = event.target.value;
        refreshPlaceBidPanels();
      }
      if (event.target.id === 'bid-steps') ui.bidSteps = Number(event.target.value);
    });
    panelBox.addEventListener('input', function (event) {
      if (event.target.id === 'bid-amount') ui.bidAmount = event.target.value;
      if (event.target.id === 'bid-max') ui.bidMax = event.target.value;
      if (event.target.id === 'calc-budget') updateBudgetCalculator(event.target.value);
    });
    panelBox.addEventListener('click', function (event) {
      const chip = event.target.closest('[data-fill-amount]');
      if (chip) {
        ui.bidType = 'Manual Bid';
        ui.bidAmount = chip.dataset.fillAmount;
        refreshPlaceBidPanels();
        const input = $('#bid-amount');
        if (input) input.focus();
      }
    });
    panelBox.addEventListener('submit', function (event) {
      if (event.target.id === 'bid-form') { event.preventDefault(); submitBidForm(); }
    });
  }

  function refreshPlaceBidPanels() {
    const auction = Engine.getAuction(ui.selectedAuctionId);
    const search = ui.placeSearch.trim().toLowerCase();
    const visible = openAuctions().filter(function (a) { return !search || a.title.toLowerCase().indexOf(search) !== -1 || a.category.toLowerCase().indexOf(search) !== -1; });
    $('#auction-list-box').innerHTML = visible.length
      ? '<div class="auction-list">' + visible.map(function (a) { return auctionCardHtml(a, a.id === ui.selectedAuctionId); }).join('') + '</div>'
      : emptyState('search', 'No matching auctions', 'Try a different search word.');
    $('#bid-panel-box').innerHTML = bidPanelHtml(auction);
  }

  function updateBudgetCalculator(rawValue) {
    const auction = Engine.getAuction(ui.selectedAuctionId);
    const box = $('#calc-result');
    if (!auction || !box) return;
    if (String(rawValue).trim() === '') {
      box.textContent = 'Tap an amount above to use it, or enter a budget to see the highest bid you can afford.';
      return;
    }
    const budget = Utils.parseAmount(rawValue);
    if (Number.isNaN(budget) || budget <= 0) { box.textContent = 'Enter your budget using numbers only.'; return; }
    const result = Engine.affordableBid(auction, budget);
    if (!result) {
      box.innerHTML = 'Your budget is below the minimum bid of <strong>' + money(Engine.getMinimumBid(auction)) + '</strong>.';
      return;
    }
    box.innerHTML = 'The highest bid within your budget is <strong>' + money(result.amount) + '</strong> (' + result.extraIncrements +
      ' extra increment' + (result.extraIncrements === 1 ? '' : 's') + '). You would have ' + money(result.left) + ' left. ' +
      '<button type="button" class="btn btn-outline btn-sm" data-fill-amount="' + result.amount + '" style="margin-left:6px">Use this amount</button>';
  }

  function submitBidForm() {
    const auction = Engine.getAuction(ui.selectedAuctionId);
    const alertBox = $('#bid-alert');
    if (!auction) return;

    const params = { auctionId: auction.id, bidderId: currentUser.id, type: ui.bidType };
    if (ui.bidType === 'Manual Bid') params.amount = ui.bidAmount;
    if (ui.bidType === 'Incremental Bid') params.amount = Engine.getMinimumBid(auction) + (Number(ui.bidSteps) - 1) * auction.minIncrement;
    if (ui.bidType === 'Max Bid') params.maxAmount = ui.bidMax;

    const submitted = Engine.submitBid(params);
    if (!submitted.ok) {
      alertBox.innerHTML = formAlert('error', submitted.error);
      const field = $(ui.bidType === 'Max Bid' ? '#bid-max' : '#bid-amount');
      if (field) { field.classList.add('invalid'); field.focus(); }
      showToast('error', 'Bid rejected', submitted.error);
      return;
    }

    // A Max Bid raised while you already lead only moves the ceiling.
    if (submitted.ceilingOnly) {
      ui.bidMax = '';
      announceNewNotifications();
      renderRoute(true);
      showToast('success', 'Maximum updated', 'You already lead, so no new bid was needed. Your ceiling is now ' + money(Utils.parseAmount(params.maxAmount)) + '.');
      return;
    }

    alertBox.innerHTML = '';
    const button = $('#bid-submit');
    setLoading(button, true, 'Placing bid…');
    const bidId = submitted.bid.id;

    // Short delay to simulate the bid being processed before it is confirmed.
    setTimeout(function () {
      const outcome = Engine.confirmBid(bidId);
      ui.bidAmount = '';
      ui.bidMax = '';
      ui.bidSteps = 1;
      announceNewNotifications();
      if (currentRoute().name === 'place-bid') renderRoute(true);

      if (!outcome.ok) {
        showToast('error', 'Bid not accepted', outcome.error);
        return;
      }
      if (outcome.status === 'Winning') {
        showToast('success', 'Bid placed - you are the highest bidder', money(outcome.bid.amount) + ' on ' + auction.title + '.');
      } else {
        showToast('warn', 'Bid placed, but you were outbid',
          'A rival\'s automatic bid answered yours straight away. The current highest bid is ' + money(auction.currentBid) + '.');
      }
    }, BID_PROCESSING_MS);
  }

  // =====================================================================
  //  MODULE 3: BID LISTING
  // =====================================================================

  function listingBids() {
    const f = ui.listing;
    const minAmount = Utils.parseAmount(f.min);
    const maxAmount = Utils.parseAmount(f.max);
    const auctionText = f.auction.trim().toLowerCase();
    const bidderText = f.bidder.trim().toLowerCase();

    let rows = state.bids.filter(function (bid) {
      if (f.mine && bid.bidderId !== currentUser.id) return false;
      if (auctionText && Engine.auctionTitle(bid.auctionId).toLowerCase().indexOf(auctionText) === -1) return false;
      if (bidderText && Engine.userName(bid.bidderId).toLowerCase().indexOf(bidderText) === -1) return false;
      if (f.status && displayStatus(bid) !== f.status) return false;
      if (f.type && bid.type !== f.type) return false;
      if (!Number.isNaN(minAmount) && bid.amount < minAmount) return false;
      if (!Number.isNaN(maxAmount) && bid.amount > maxAmount) return false;
      return true;
    });

    const direction = f.sortDir === 'asc' ? 1 : -1;
    const keyOf = {
      id: function (b) { return b.id; },
      auction: function (b) { return Engine.auctionTitle(b.auctionId).toLowerCase(); },
      bidder: function (b) { return Engine.userName(b.bidderId).toLowerCase(); },
      amount: function (b) { return b.amount; },
      type: function (b) { return b.type; },
      timestamp: function (b) { return b.timestamp; },
      status: function (b) { return displayStatus(b); }
    }[f.sortKey] || function (b) { return b.timestamp; };

    rows.sort(function (a, b) {
      const x = keyOf(a), y = keyOf(b);
      if (x < y) return -1 * direction;
      if (x > y) return 1 * direction;
      return a.id < b.id ? -1 : 1;
    });
    return rows;
  }

  function sortHeader(key, label, className) {
    const f = ui.listing;
    const sorted = f.sortKey === key;
    return '<th' + (className ? ' class="' + className + '"' : '') + ' aria-sort="' + (sorted ? (f.sortDir === 'asc' ? 'ascending' : 'descending') : 'none') + '">' +
      '<button class="sort-btn' + (sorted ? ' sorted' : '') + '" type="button" data-sort="' + key + '">' + label +
      '<span class="sort-mark">' + (sorted ? (f.sortDir === 'asc' ? '▲' : '▼') : '↕') + '</span></button></th>';
  }

  function paginationHtml(page, totalPages, attr) {
    if (totalPages <= 1) return '';
    const buttons = [];
    buttons.push('<button class="page-btn" type="button" ' + attr + '="' + (page - 1) + '"' + (page === 1 ? ' disabled' : '') + ' aria-label="Previous page">' + icon('chevleft', 'icon-sm') + '</button>');
    const first = Math.max(1, Math.min(page - 2, totalPages - 4));
    const last = Math.min(totalPages, first + 4);
    for (let p = first; p <= last; p++) {
      buttons.push('<button class="page-btn' + (p === page ? ' active' : '') + '" type="button" ' + attr + '="' + p + '"' + (p === page ? ' aria-current="page"' : '') + '>' + p + '</button>');
    }
    buttons.push('<button class="page-btn" type="button" ' + attr + '="' + (page + 1) + '"' + (page === totalPages ? ' disabled' : '') + ' aria-label="Next page">' + icon('chevright', 'icon-sm') + '</button>');
    return '<div class="pagination">' + buttons.join('') + '</div>';
  }

  function listingResultsHtml() {
    const f = ui.listing;
    const rows = listingBids();
    const totalPages = Math.max(1, Math.ceil(rows.length / LISTING_PAGE_SIZE));
    f.page = Math.min(Math.max(1, f.page), totalPages);
    const start = (f.page - 1) * LISTING_PAGE_SIZE;
    const pageRows = rows.slice(start, start + LISTING_PAGE_SIZE);

    // Selected bids that no longer exist (after a reset) are dropped from the comparison.
    f.selected = f.selected.filter(function (id) { return !!Engine.getBid(id); });

    if (!rows.length) {
      return emptyState('search', 'No bids match your filters', 'Try changing or clearing the filters.',
        '<button class="btn btn-outline btn-sm" type="button" id="empty-clear">Clear filters</button>');
    }

    const body = pageRows.map(function (bid) {
      const mine = bid.bidderId === currentUser.id;
      return '<tr class="clickable' + (mine ? ' highlight' : '') + '" data-bid-link="' + esc(bid.id) + '">' +
        '<td class="cell-check" data-label="Compare"><input type="checkbox" class="compare-check" data-compare="' + esc(bid.id) + '" aria-label="Select bid ' + esc(bid.id) + ' for comparison"' + (f.selected.indexOf(bid.id) !== -1 ? ' checked' : '') + '></td>' +
        '<td data-label="Bid ID"><a href="#/bid/' + esc(bid.id) + '"><strong>' + esc(bid.id) + '</strong></a></td>' +
        '<td data-label="Auction">' + esc(Engine.auctionTitle(bid.auctionId)) + '</td>' +
        '<td data-label="Bidder">' + esc(Engine.userName(bid.bidderId)) + (mine ? ' <span class="pill pill-live">You</span>' : '') + '</td>' +
        '<td class="num" data-label="Amount"><strong>' + money(bid.amount) + '</strong></td>' +
        '<td data-label="Type">' + typeChip(bid.type) + '</td>' +
        '<td class="nowrap" data-label="Date & time">' + esc(Utils.formatDateTime(bid.timestamp)) + '</td>' +
        '<td data-label="Status">' + statusBadge(bid) + '</td></tr>';
    }).join('');

    return '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th style="width:44px"><span class="sr-only">Compare</span></th>' +
      sortHeader('id', 'Bid ID') + sortHeader('auction', 'Auction') + sortHeader('bidder', 'Bidder') + sortHeader('amount', 'Amount', 'num') +
      sortHeader('type', 'Bid type') + sortHeader('timestamp', 'Date & time') + sortHeader('status', 'Status') +
      '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="table-footer"><span>Showing ' + (start + 1) + '–' + (start + pageRows.length) + ' of ' + rows.length + ' bids</span>' +
      paginationHtml(f.page, totalPages, 'data-page') + '</div>';
  }

  function updateCompareBar() {
    const count = ui.listing.selected.length;
    const bar = $('#compare-bar');
    if (!bar) return;
    bar.classList.toggle('hidden', count === 0);
    $('#compare-count').textContent = count + ' bid' + (count === 1 ? '' : 's') + ' selected (choose 2 or 3)';
    $('#compare-open').disabled = count < 2;
  }

  function renderListing() {
    const f = ui.listing;
    const statusOptions = ['Pending', 'Placed', 'Winning', 'Outbid', 'Won', 'Lost', 'Withdrawn'];
    return pageHeader('Bid Listing', 'Every bid in the system. Click a row to see its full details.',
      '<a class="btn btn-primary" href="#/place-bid">' + icon('plus') + 'New bid</a>') +
      '<div class="card"><div class="filter-bar">' +
      '<div class="field"><label for="f-auction">Auction name</label><input class="input" id="f-auction" placeholder="Search auction…" value="' + esc(f.auction) + '" autocomplete="off"></div>' +
      '<div class="field"><label for="f-bidder">Bidder</label><input class="input" id="f-bidder" placeholder="Search bidder…" value="' + esc(f.bidder) + '" autocomplete="off"></div>' +
      '<div class="field"><label for="f-status">Status</label><select class="select" id="f-status"><option value="">All statuses</option>' +
      statusOptions.map(function (s) { return '<option' + (f.status === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="f-type">Bid type</label><select class="select" id="f-type"><option value="">All types</option>' +
      Object.keys(Data.BID_TYPES).map(function (t) { return '<option' + (f.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="f-min">Min amount (₹)</label><input class="input" id="f-min" inputmode="numeric" placeholder="0" value="' + esc(f.min) + '" autocomplete="off"></div>' +
      '<div class="field"><label for="f-max">Max amount (₹)</label><input class="input" id="f-max" inputmode="numeric" placeholder="No limit" value="' + esc(f.max) + '" autocomplete="off"></div></div>' +
      '<div class="filter-actions"><label class="checkbox-row"><input type="checkbox" id="f-mine"' + (f.mine ? ' checked' : '') + '> Show only my bids</label>' +
      '<button class="btn btn-outline btn-sm" type="button" id="clear-filters">' + icon('x', 'icon-sm') + 'Clear filters</button>' +
      '<span class="error" id="f-error" style="color:var(--danger);font-size:13px" role="alert"></span>' +
      '<div class="compare-bar hidden" id="compare-bar" style="margin-left:auto"><span class="muted" id="compare-count"></span>' +
      '<button class="btn btn-primary btn-sm" type="button" id="compare-open">' + icon('columns', 'icon-sm') + 'Compare</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" id="compare-clear">Clear selection</button></div></div>' +
      '<div id="listing-results">' + listingResultsHtml() + '</div></div>' +
      '<script type="application/x-bind" data-bind="listing"></script>';
  }

  function bindListing() {
    const view = $('#view');
    if (!$('#listing-results', view)) return;
    const f = ui.listing;

    const refreshResults = function () {
      const errors = [];
      if (f.min.trim() && Number.isNaN(Utils.parseAmount(f.min))) errors.push('Minimum amount must be a number.');
      if (f.max.trim() && Number.isNaN(Utils.parseAmount(f.max))) errors.push('Maximum amount must be a number.');
      const minAmount = Utils.parseAmount(f.min), maxAmount = Utils.parseAmount(f.max);
      if (!Number.isNaN(minAmount) && !Number.isNaN(maxAmount) && minAmount > maxAmount) errors.push('Minimum amount is higher than the maximum.');
      $('#f-error').textContent = errors.join(' ');
      $('#f-min').classList.toggle('invalid', !!(f.min.trim() && Number.isNaN(minAmount)));
      $('#f-max').classList.toggle('invalid', !!(f.max.trim() && Number.isNaN(maxAmount)));
      $('#listing-results').innerHTML = listingResultsHtml();
      updateCompareBar();
    };

    const bindText = function (id, key) {
      $('#' + id).addEventListener('input', Utils.debounce(function (event) {
        f[key] = event.target.value;
        f.page = 1;
        refreshResults();
      }, 200));
    };
    bindText('f-auction', 'auction');
    bindText('f-bidder', 'bidder');
    bindText('f-min', 'min');
    bindText('f-max', 'max');
    [['f-status', 'status'], ['f-type', 'type']].forEach(function (pair) {
      $('#' + pair[0]).addEventListener('change', function (event) { f[pair[1]] = event.target.value; f.page = 1; refreshResults(); });
    });
    $('#f-mine').addEventListener('change', function (event) { f.mine = event.target.checked; f.page = 1; refreshResults(); });

    const clearFilters = function () {
      ui.listing = { auction: '', bidder: '', status: '', type: '', min: '', max: '', mine: false, sortKey: 'timestamp', sortDir: 'desc', page: 1, selected: [] };
      renderRoute(true);
    };
    $('#clear-filters').addEventListener('click', clearFilters);

    $('#listing-results').addEventListener('click', function (event) {
      if (event.target.closest('#empty-clear')) { clearFilters(); return; }
      const sort = event.target.closest('[data-sort]');
      if (sort) {
        const key = sort.dataset.sort;
        if (f.sortKey === key) f.sortDir = f.sortDir === 'asc' ? 'desc' : 'asc';
        else { f.sortKey = key; f.sortDir = key === 'amount' || key === 'timestamp' ? 'desc' : 'asc'; }
        refreshResults();
        return;
      }
      const page = event.target.closest('[data-page]');
      if (page && !page.disabled) { f.page = Number(page.dataset.page); refreshResults(); return; }
    });

    $('#listing-results').addEventListener('change', function (event) {
      const check = event.target.closest('[data-compare]');
      if (!check) return;
      const id = check.dataset.compare;
      const index = f.selected.indexOf(id);
      if (check.checked) {
        if (f.selected.length >= 3) {
          check.checked = false;
          showToast('warn', 'Comparison limit', 'You can compare up to 3 bids at a time.');
          return;
        }
        if (index === -1) f.selected.push(id);
      } else if (index !== -1) {
        f.selected.splice(index, 1);
      }
      updateCompareBar();
    });

    $('#compare-clear').addEventListener('click', function () { f.selected = []; refreshResults(); });
    $('#compare-open').addEventListener('click', openComparison);
    refreshResults();
  }

  /** Bid comparison (bonus): side-by-side table for 2-3 selected bids. */
  function openComparison() {
    const bids = ui.listing.selected.map(Engine.getBid).filter(Boolean);
    if (bids.length < 2) { showToast('warn', 'Select more bids', 'Choose at least 2 bids to compare.'); return; }

    const best = Math.max.apply(null, bids.map(function (b) { return b.amount; }));
    const row = function (label, cell, highlightBest) {
      return '<tr><td>' + label + '</td>' + bids.map(function (bid) {
        const content = cell(bid);
        return '<td' + (highlightBest && highlightBest(bid) ? ' class="best"' : '') + '>' + content + '</td>';
      }).join('') + '</tr>';
    };
    const table = '<div class="table-wrap"><table class="data-table compare-table"><thead><tr><th>Detail</th>' +
      bids.map(function (b) { return '<th>' + esc(b.id) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      row('Auction', function (b) { return esc(Engine.auctionTitle(b.auctionId)); }) +
      row('Bidder', function (b) { return esc(Engine.userName(b.bidderId)); }) +
      row('Amount', function (b) { return money(b.amount) + (b.amount === best ? ' (highest)' : ''); }, function (b) { return b.amount === best; }) +
      row('Difference from highest', function (b) { return b.amount === best ? '—' : '-' + money(best - b.amount); }) +
      row('Bid type', function (b) { return esc(b.type); }) +
      row('Status', function (b) { return statusBadge(b); }) +
      row('Result', function (b) { return esc(b.result); }) +
      row('Placed on', function (b) { return esc(Utils.formatDateTime(b.timestamp)); }) +
      row('Auction closes', function (b) { const a = Engine.getAuction(b.auctionId); return a ? esc(Utils.formatDateTime(a.endTime)) : '—'; }) +
      '</tbody></table></div>';
    const sameAuction = bids.every(function (b) { return b.auctionId === bids[0].auctionId; });
    showModal({
      title: 'Bid comparison', wide: true,
      body: (sameAuction ? '' : '<p class="subtle" style="margin-bottom:10px">These bids belong to different auctions, so compare amounts with care.</p>') + table,
      actions: [{ label: 'Close', className: 'btn-primary' }]
    });
  }

  // =====================================================================
  //  MODULE 4: BID DETAIL
  // =====================================================================

  function statusExplanation(bid, auction) {
    if (bid.result === 'Withdrawn') return 'This bid was withdrawn or rejected, so it does not count in the auction.';
    if (bid.status === 'Pending') return 'This bid is being processed.';
    if (auction.status === 'closed') {
      if (bid.status === 'Won') return 'Final result: this was the highest bid when the auction closed, so it won.';
      if (bid.result === 'Runner Up') return 'Final result: this bidder had the second-best offer, but the auction was won by a higher bid.';
      if (bid.status === 'Placed') return 'Final result: an earlier bid by the same bidder; the later, higher bid is the one that counted.';
      return 'Final result: the auction ended and a higher bid won.';
    }
    if (bid.status === 'Winning') return 'This is the highest bid right now. It is NOT final: someone can still outbid it before the auction closes.';
    if (bid.status === 'Outbid') return 'A higher bid has been placed by another bidder.';
    if (bid.status === 'Placed') return 'The same bidder has since placed a higher bid on this auction, so this one is superseded.';
    return '';
  }

  function renderBidDetail(bidId) {
    const bid = Engine.getBid(bidId);
    if (!bid) {
      return pageHeader('Bid not found', 'We could not find a bid with ID ' + esc(bidId || '') + '.') +
        '<div class="card">' + emptyState('alert', 'Bid not found', 'It may have been removed when the demo data was reset.',
          '<a class="btn btn-primary" href="#/bids">Back to Bid Listing</a>') + '</div>';
    }
    const auction = Engine.getAuction(bid.auctionId);
    const bidder = Engine.getUser(bid.bidderId);
    const mine = bid.bidderId === currentUser.id;
    const related = Engine.getBidsForAuction(auction.id).sort(function (a, b) { return a.timestamp < b.timestamp ? -1 : (a.timestamp > b.timestamp ? 1 : (a.id < b.id ? -1 : 1)); });
    const history = state.history.filter(function (h) { return h.auctionId === auction.id; })
      .sort(function (a, b) { return a.timestamp < b.timestamp ? -1 : (a.timestamp > b.timestamp ? 1 : (a.id < b.id ? -1 : 1)); });

    const canWithdraw = mine && bid.result !== 'Withdrawn' && bid.status !== 'Pending' && Engine.isAuctionOpen(auction);
    const actions = '<a class="btn btn-outline" href="#/bids">' + icon('arrowleft') + 'Back to Bid Listing</a>' +
      (Engine.isAuctionOpen(auction) ? '<button class="btn btn-primary" type="button" data-nav="#/place-bid" data-auction="' + esc(auction.id) + '">' + icon('gavel') + 'Bid on this auction</button>' : '') +
      (canWithdraw ? '<button class="btn btn-danger" type="button" id="withdraw-bid" data-bid="' + esc(bid.id) + '">Withdraw bid</button>' : '');

    const relatedRows = related.map(function (b) {
      return '<tr' + (b.id === bid.id ? ' class="highlight"' : '') + '><td data-label="Bid ID"><a href="#/bid/' + esc(b.id) + '">' + esc(b.id) + '</a></td>' +
        '<td data-label="Bidder">' + esc(Engine.userName(b.bidderId)) + '</td><td class="num" data-label="Amount">' + money(b.amount) + '</td>' +
        '<td data-label="Type">' + typeChip(b.type) + '</td><td class="nowrap" data-label="Date & time">' + esc(Utils.formatDateTime(b.timestamp)) + '</td><td data-label="Status">' + statusBadge(b) + '</td></tr>';
    }).join('');

    const historyRows = history.map(function (h) {
      return '<tr><td class="nowrap" data-label="Date & time">' + esc(Utils.formatDateTime(h.timestamp)) + '</td><td data-label="Bidder">' + esc(Engine.userName(h.bidderId)) + '</td>' +
        '<td class="num" data-label="Previous">' + (h.previousAmount === null ? '—' : money(h.previousAmount)) + '</td>' +
        '<td class="num" data-label="New">' + (h.newAmount ? money(h.newAmount) : '—') + '</td><td data-label="Change">' + esc(h.changeType) + '</td></tr>';
    }).join('');

    return pageHeader('Bid ' + bid.id, 'Complete information for this bid and its auction.', actions) +
      '<div class="card"><div class="card-header"><div><div class="card-title">' + esc(auction.title) + '</div><div class="card-sub">' + esc(auction.id) + ' · ' + esc(auction.category) + '</div></div>' +
      '<div class="row">' + statusBadge(bid) + finalityPill(bid) + '</div></div><div class="card-body">' +
      '<dl class="detail-grid">' +
      '<div class="detail-item"><dt>Bid ID</dt><dd>' + esc(bid.id) + '</dd></div>' +
      '<div class="detail-item"><dt>Auction ID</dt><dd>' + esc(auction.id) + '</dd></div>' +
      '<div class="detail-item"><dt>Auction name</dt><dd>' + esc(auction.title) + '</dd></div>' +
      '<div class="detail-item"><dt>Bidder</dt><dd>' + esc(bidder ? bidder.name : 'Unknown') + (mine ? ' (you)' : '') + '<br><span class="subtle">' + esc(bidder ? bidder.email : '') + ' · ' + esc(bid.bidderId) + '</span></dd></div>' +
      '<div class="detail-item"><dt>Bid amount</dt><dd class="big">' + money(bid.amount) + '</dd></div>' +
      '<div class="detail-item"><dt>Bid type</dt><dd>' + typeChip(bid.type) + '<br><span class="subtle">' + esc(Data.BID_TYPES[bid.type].description) + '</span></dd></div>' +
      '<div class="detail-item"><dt>Current status</dt><dd>' + statusBadge(bid) + ' ' + finalityPill(bid) + '</dd></div>' +
      '<div class="detail-item"><dt>Bid result</dt><dd>' + esc(bid.result) + '</dd></div>' +
      '<div class="detail-item"><dt>Submitted</dt><dd>' + esc(Utils.formatDateTime(bid.timestamp)) + '</dd></div>' +
      '<div class="detail-item"><dt>Auction closing date</dt><dd>' + esc(Utils.formatDateTime(auction.endTime)) + '<br>' + timeLeftHtml(auction) + '</dd></div>' +
      '<div class="detail-item"><dt>Auction status</dt><dd>' + auctionStatusBadge(auction) + '</dd></div>' +
      '<div class="detail-item"><dt>Current highest bid</dt><dd>' + (auction.currentBid ? money(auction.currentBid) + ' by ' + esc(Engine.userName(auction.highestBidderId)) : 'No bids') + '</dd></div></dl>' +
      '<div class="banner mt-24">' + icon('info') + '<div>' + esc(statusExplanation(bid, auction)) + (bid.note ? ' <em>' + esc(bid.note) + '</em>' : '') + '</div></div></div></div>' +
      '<div class="card mt-24"><div class="card-header"><div><div class="card-title">All bids on this auction</div><div class="card-sub">' + related.length + ' bids in chronological order. This bid is highlighted.</div></div></div>' +
      '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th>Bid ID</th><th>Bidder</th><th class="num">Amount</th><th>Type</th><th>Date & time</th><th>Status</th></tr></thead><tbody>' + relatedRows + '</tbody></table></div></div>' +
      '<div class="card mt-24"><div class="card-header"><div><div class="card-title">Bidding history for this auction</div><div class="card-sub">Every change in the highest bid, oldest first</div></div></div>' +
      (history.length ? '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th>Date & time</th><th>Bidder</th><th class="num">Previous bid</th><th class="num">New bid</th><th>Change type</th></tr></thead><tbody>' + historyRows + '</tbody></table></div>' : emptyState('history', 'No history yet', 'History is recorded as soon as bids are placed.')) + '</div>' +
      '<script type="application/x-bind" data-bind="detail"></script>';
  }

  function bindBidDetail() {
    const button = $('#withdraw-bid');
    if (!button) return;
    button.addEventListener('click', function () {
      const bid = Engine.getBid(button.dataset.bid);
      confirmDialog('Withdraw this bid?',
        'You are withdrawing your ' + money(bid.amount) + ' bid on "' + esc(Engine.auctionTitle(bid.auctionId)) + '". The bid stays in your history, marked as withdrawn, and your auto-bid on this auction will be paused.',
        'Withdraw bid', function () {
          const result = Engine.withdrawBid(bid.id, currentUser.id);
          if (!result.ok) { showToast('error', 'Could not withdraw', result.error); return; }
          announceNewNotifications();
          renderRoute(true);
          showToast('success', 'Bid withdrawn', 'The bid was marked as withdrawn.');
        }, true);
    });
  }

  // =====================================================================
  //  MODULE 5: BID TRACKING
  // =====================================================================

  const STATUS_INFO = {
    Placed: 'Accepted, but you have placed a higher bid since.',
    Winning: 'Highest bid right now. Not final until the auction ends.',
    Outbid: 'Someone else has a higher bid. Auction still open.',
    Won: 'FINAL: the auction ended and your bid was the highest.',
    Lost: 'FINAL: the auction ended and another bid won.',
    Pending: 'Being processed (usually for a moment).'
  };

  function renderTracking() {
    const myBids = dayOrderedBids(Analytics.getUserBids(currentUser.id));
    const counts = {};
    Object.keys(STATUS_INFO).forEach(function (s) { counts[s] = 0; });
    myBids.forEach(function (b) { if (b.result !== 'Withdrawn') counts[b.status] = (counts[b.status] || 0) + 1; });
    const filter = ui.tracking.status;
    const filtered = myBids.filter(function (b) { return !filter || displayStatus(b) === filter; });
    const notes = userNotifications().slice(0, 12);

    const tiles = Object.keys(STATUS_INFO).map(function (status) {
      return '<button class="status-tile' + (filter === status ? ' selected' : '') + '" type="button" data-track-status="' + status + '" aria-pressed="' + (filter === status ? 'true' : 'false') + '">' +
        '<span class="badge badge-' + status.toLowerCase() + '">' + status + '</span><span class="count">' + counts[status] + '</span><span class="desc">' + esc(STATUS_INFO[status]) + '</span></button>';
    }).join('');

    const positions = Analytics.getUserPositions(currentUser.id)
      .filter(function (p) { return !p.isFinal; })
      .sort(function (a, b) { return Date.parse(a.auction.endTime) - Date.parse(b.auction.endTime); });

    const positionRows = positions.map(function (p) {
      const leading = p.status === 'Winning';
      const gap = p.auction.currentBid - p.bid.amount;
      return '<tr><td data-label="Auction">' + esc(p.auction.title) + '</td><td class="num" data-label="Your best bid">' + money(p.bid.amount) + '</td>' +
        '<td class="num" data-label="Highest bid">' + money(p.auction.currentBid) + '</td>' +
        '<td data-label="Position">' + (leading ? '<span class="badge badge-winning">Winning</span> <span class="pill pill-live">Live</span>' : '<span class="badge badge-outbid">Outbid by ' + money(gap) + '</span>') + '</td>' +
        '<td data-label="Time left">' + timeLeftHtml(p.auction) + '</td>' +
        '<td class="cell-actions"><button class="btn btn-outline btn-sm" type="button" data-nav="#/place-bid" data-auction="' + esc(p.auction.id) + '">' + (leading ? 'Raise' : 'Bid again') + '</button></td></tr>';
    }).join('');

    const bidRows = filtered.map(function (bid) {
      const auction = Engine.getAuction(bid.auctionId);
      return '<tr class="clickable" data-bid-link="' + esc(bid.id) + '"><td data-label="Bid ID"><a href="#/bid/' + esc(bid.id) + '">' + esc(bid.id) + '</a></td>' +
        '<td data-label="Auction">' + esc(auction.title) + '</td><td class="num" data-label="Amount">' + money(bid.amount) + '</td><td data-label="Type">' + typeChip(bid.type) + '</td>' +
        '<td data-label="Status">' + statusBadge(bid) + ' ' + finalityPill(bid) + '</td><td data-label="Result">' + esc(bid.result) + '</td>' +
        '<td data-label="Auction">' + auctionStatusBadge(auction) + '</td></tr>';
    }).join('');

    return pageHeader('Bid Tracking', 'Follow every bid you placed and see its current status.',
      '<button class="btn btn-outline" type="button" id="track-mark-read">' + icon('check') + 'Mark notifications read</button>') +
      '<div class="banner" style="margin-bottom:20px">' + icon('info') + '<div><strong>Winning is not the same as won.</strong> “Winning” means you hold the highest bid while the auction is still open (it can change). “Won” is the final result after the auction closes.</div></div>' +
      '<div class="status-tiles">' + tiles + '</div>' +
      '<div class="grid grid-main-side mt-24"><div class="stack">' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Open auctions you are in</div><div class="card-sub">Your best bid in each auction that is still open</div></div></div>' +
      (positions.length ? '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th>Auction</th><th class="num">Your best bid</th><th class="num">Highest bid</th><th>Position</th><th>Time left</th><th></th></tr></thead><tbody>' + positionRows + '</tbody></table></div>' :
        emptyState('target', 'No open positions', 'Bid on an active auction and it will be tracked here.', '<a class="btn btn-primary btn-sm" href="#/place-bid">Place a bid</a>')) + '</div>' +
      '<div class="card"><div class="card-header"><div><div class="card-title">' + (filter ? esc(filter) + ' bids' : 'All your bids') + '</div><div class="card-sub">' + filtered.length + ' shown</div></div>' +
      (filter ? '<button class="btn btn-ghost btn-sm" type="button" data-track-status="">Show all</button>' : '') + '</div>' +
      (filtered.length ? '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th>Bid ID</th><th>Auction</th><th class="num">Amount</th><th>Type</th><th>Status</th><th>Result</th><th>Auction</th></tr></thead><tbody>' + bidRows + '</tbody></table></div>' :
        emptyState('search', 'No bids with this status', 'Choose another status or show all bids.')) + '</div></div>' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Notifications</div><div class="card-sub">Outbid, highest bidder, deadline and auction-end alerts</div></div></div><div class="card-body flush">' +
      (notes.length ? notes.map(notificationItemHtml).join('') : emptyState('bell', 'No notifications yet', 'Alerts will appear when something changes on your bids.')) + '</div></div></div>' +
      '<script type="application/x-bind" data-bind="tracking"></script>';
  }

  function bindTracking() {
    const view = $('#view');
    view.addEventListener('click', trackingClickHandler);
    const mark = $('#track-mark-read');
    if (mark) mark.addEventListener('click', function () { markAllRead(); showToast('success', 'Done', 'All notifications marked as read.'); });
  }

  function trackingClickHandler(event) {
    const tile = event.target.closest('[data-track-status]');
    if (tile && currentRoute().name === 'tracking') {
      const status = tile.dataset.trackStatus;
      ui.tracking.status = ui.tracking.status === status ? '' : status;
      renderRoute(true);
      return;
    }
    const note = event.target.closest('#view [data-notif]');
    if (note && currentRoute().name === 'tracking') openNotification(note.dataset.notif);
  }

  // =====================================================================
  //  MODULE 6: BID HISTORY
  // =====================================================================

  function historyRecords() {
    const f = ui.history;
    const text = f.search.trim().toLowerCase();
    const rows = state.history.filter(function (h) {
      if (f.mine && h.bidderId !== currentUser.id) return false;
      if (f.change && h.changeType !== f.change) return false;
      if (f.auction && h.auctionId !== f.auction) return false;
      if (text && (Engine.auctionTitle(h.auctionId).toLowerCase().indexOf(text) === -1 && Engine.userName(h.bidderId).toLowerCase().indexOf(text) === -1)) return false;
      return true;
    });
    const direction = f.order === 'asc' ? 1 : -1;
    rows.sort(function (a, b) {
      if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? -direction : direction;
      return a.id < b.id ? -direction : direction;
    });
    return rows;
  }

  function historyResultsHtml() {
    const f = ui.history;
    const rows = historyRecords();
    const totalPages = Math.max(1, Math.ceil(rows.length / HISTORY_PAGE_SIZE));
    f.page = Math.min(Math.max(1, f.page), totalPages);
    const start = (f.page - 1) * HISTORY_PAGE_SIZE;
    const pageRows = rows.slice(start, start + HISTORY_PAGE_SIZE);
    if (!rows.length) return emptyState('history', 'No history records found', 'Try changing the search or filters.');

    const body = pageRows.map(function (h) {
      const diff = h.previousAmount === null || !h.newAmount ? null : h.newAmount - h.previousAmount;
      return '<tr' + (h.bidderId === currentUser.id ? ' class="highlight"' : '') + '><td data-label="Record">' + esc(h.id) + '</td>' +
        '<td class="nowrap" data-label="Date & time">' + esc(Utils.formatDateTime(h.timestamp)) + '</td>' +
        '<td data-label="Auction">' + esc(Engine.auctionTitle(h.auctionId)) + '</td>' +
        '<td data-label="Bidder">' + esc(Engine.userName(h.bidderId)) + (h.bidderId === currentUser.id ? ' <span class="pill pill-live">You</span>' : '') + '</td>' +
        '<td class="num" data-label="Previous bid">' + (h.previousAmount === null ? '—' : money(h.previousAmount)) + '</td>' +
        '<td class="num" data-label="New bid"><strong>' + (h.newAmount ? money(h.newAmount) : '—') + '</strong></td>' +
        '<td class="num" data-label="Change">' + (diff === null ? '—' : (diff >= 0 ? '+' : '-') + money(Math.abs(diff))) + '</td>' +
        '<td data-label="Change type"><span class="type-chip">' + esc(h.changeType) + '</span></td></tr>';
    }).join('');

    return '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th>Record</th><th>Date & time</th><th>Auction</th><th>Bidder</th><th class="num">Previous bid</th><th class="num">New bid</th><th class="num">Change</th><th>Change type</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="table-footer"><span>Showing ' + (start + 1) + '–' + (start + pageRows.length) + ' of ' + rows.length + ' records</span>' + paginationHtml(f.page, totalPages, 'data-hpage') + '</div>';
  }

  function renderHistory() {
    const f = ui.history;
    return pageHeader('Bid History', 'A permanent log of every bid change. Records are never deleted, even when a newer bid replaces the current one.') +
      '<div class="card"><div class="filter-bar">' +
      '<div class="field"><label for="h-search">Search auction or bidder</label><input class="input" id="h-search" placeholder="Search…" value="' + esc(f.search) + '" autocomplete="off"></div>' +
      '<div class="field"><label for="h-auction">Auction</label><select class="select" id="h-auction"><option value="">All auctions</option>' +
      state.auctions.map(function (a) { return '<option value="' + esc(a.id) + '"' + (f.auction === a.id ? ' selected' : '') + '>' + esc(a.title) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="h-change">Change type</label><select class="select" id="h-change"><option value="">All change types</option>' +
      Data.CHANGE_TYPES.map(function (t) { return '<option' + (f.change === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="h-order">Order</label><select class="select" id="h-order"><option value="desc"' + (f.order === 'desc' ? ' selected' : '') + '>Newest first</option><option value="asc"' + (f.order === 'asc' ? ' selected' : '') + '>Oldest first (chronological)</option></select></div></div>' +
      '<div class="filter-actions"><label class="checkbox-row"><input type="checkbox" id="h-mine"' + (f.mine ? ' checked' : '') + '> Show only my bids</label>' +
      '<button class="btn btn-outline btn-sm" type="button" id="h-clear">' + icon('x', 'icon-sm') + 'Clear filters</button></div>' +
      '<div id="history-results">' + historyResultsHtml() + '</div></div>' +
      '<script type="application/x-bind" data-bind="history"></script>';
  }

  function bindHistory() {
    const f = ui.history;
    const refresh = function () { $('#history-results').innerHTML = historyResultsHtml(); };
    $('#h-search').addEventListener('input', Utils.debounce(function (e) { f.search = e.target.value; f.page = 1; refresh(); }, 200));
    $('#h-auction').addEventListener('change', function (e) { f.auction = e.target.value; f.page = 1; refresh(); });
    $('#h-change').addEventListener('change', function (e) { f.change = e.target.value; f.page = 1; refresh(); });
    $('#h-order').addEventListener('change', function (e) { f.order = e.target.value; f.page = 1; refresh(); });
    $('#h-mine').addEventListener('change', function (e) { f.mine = e.target.checked; f.page = 1; refresh(); });
    $('#h-clear').addEventListener('click', function () {
      ui.history = { search: '', change: '', auction: '', mine: false, order: 'desc', page: 1 };
      renderRoute(true);
    });
    $('#history-results').addEventListener('click', function (event) {
      const page = event.target.closest('[data-hpage]');
      if (page && !page.disabled) { f.page = Number(page.dataset.hpage); refresh(); }
    });
  }

  // =====================================================================
  //  MODULE 7: AUTO-BID SETTINGS
  // =====================================================================

  function renderAutoBid() {
    const open = openAuctions();
    const mySettings = state.autoBids.filter(function (s) { return s.userId === currentUser.id; })
      .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });

    if (!open.some(function (a) { return a.id === ui.autoBid.auctionId; })) {
      ui.autoBid.auctionId = open.length ? open[0].id : '';
    }
    const selected = Engine.getAuction(ui.autoBid.auctionId);
    const existing = selected ? mySettings.find(function (s) { return s.auctionId === selected.id; }) : null;
    const minimum = selected ? Engine.getMinimumBid(selected) : 0;
    const maxValue = ui.autoBid.max !== '' ? ui.autoBid.max : (existing ? existing.maxAmount : '');
    const incValue = ui.autoBid.increment !== '' ? ui.autoBid.increment : (existing ? existing.increment : (selected ? selected.minIncrement : ''));

    const settingRows = mySettings.map(function (s) {
      const auction = Engine.getAuction(s.auctionId);
      const status = Engine.autoBidStatus(s);
      const remaining = Math.max(0, s.maxAmount - (auction.currentBid || 0));
      const usedPercent = s.maxAmount ? Math.min(100, ((auction.currentBid || 0) / s.maxAmount) * 100) : 0;
      const tone = usedPercent >= 90 ? 'danger' : (usedPercent >= 70 ? 'warn' : '');
      const badgeClass = { Active: 'active', Paused: 'paused', 'Limit reached': 'limit', Ended: 'ended' }[status];
      const isOpen = Engine.isAuctionOpen(auction);
      return '<tr><td data-label="Auction">' + esc(auction.title) + '<div class="subtle">' + (auction.highestBidderId === currentUser.id ? 'You are the highest bidder' : (auction.currentBid ? 'Highest: ' + money(auction.currentBid) : 'No bids yet')) + '</div></td>' +
        '<td class="num" data-label="Maximum">' + money(s.maxAmount) + '</td><td class="num" data-label="Increment">' + money(s.increment) + '</td>' +
        '<td class="budget-cell" data-label="Remaining budget"><strong>' + money(remaining) + '</strong> left' + Charts.progressBar(usedPercent, 'Share of maximum used', tone) + '</td>' +
        '<td class="num" data-label="Bids placed">' + s.bidsPlaced + '</td>' +
        '<td data-label="Status"><span class="badge badge-' + badgeClass + '">' + status + '</span></td>' +
        '<td class="cell-actions nowrap">' +
        (isOpen ? '<button class="btn btn-outline btn-sm" type="button" data-ab-toggle="' + esc(s.id) + '" data-active="' + (s.active ? '0' : '1') + '">' + icon(s.active ? 'pause' : 'play', 'icon-sm') + (s.active ? 'Deactivate' : 'Activate') + '</button> ' +
          '<button class="btn btn-ghost btn-sm" type="button" data-ab-edit="' + esc(s.id) + '" aria-label="Edit setting">' + icon('edit', 'icon-sm') + '</button> ' : '') +
        '<button class="btn btn-ghost btn-sm" type="button" data-ab-delete="' + esc(s.id) + '" aria-label="Delete setting">' + icon('trash', 'icon-sm') + '</button></td></tr>';
    }).join('');

    const activeSettings = mySettings.filter(function (s) { return s.active && Engine.isAuctionOpen(Engine.getAuction(s.auctionId)); });
    const activity = dayOrderedBids(Analytics.getUserBids(currentUser.id).filter(function (b) { return b.type === 'Auto Bid' || b.type === 'Proxy Bid'; })).slice(0, 6);
    const activityHtml = activity.length ? activity.map(function (b) {
      return '<a class="list-item" href="#/bid/' + esc(b.id) + '"><span class="notif-icon autobid">' + icon('zap', 'icon-sm') + '</span><div class="grow"><div class="title">' + esc(Engine.auctionTitle(b.auctionId)) + '</div>' +
        '<div class="meta">' + esc(b.type) + ' · ' + esc(Utils.formatDateTime(b.timestamp)) + '</div></div><div class="amount">' + money(b.amount) + '</div></a>';
    }).join('') : emptyState('zap', 'No automatic bids yet', 'Automatic bids placed for you will be listed here.');

    const form = open.length
      ? '<form id="autobid-form" novalidate><div id="autobid-alert"></div>' +
        '<div class="field"><label for="ab-auction">Auction</label><select class="select" id="ab-auction">' +
        open.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === ui.autoBid.auctionId ? ' selected' : '') + '>' + esc(a.title) + ' - ' + money(a.currentBid || a.startingPrice) + '</option>'; }).join('') + '</select>' +
        (selected ? '<div class="hint">Next valid bid: <strong>' + money(minimum) + '</strong> · Minimum increment: <strong>' + money(selected.minIncrement) + '</strong>' + (existing ? ' · <em>You already have a setting here; saving will update it.</em>' : '') + '</div>' : '') + '</div>' +
        '<div class="field"><label for="ab-max">Maximum bid amount</label><div class="input-group"><span class="prefix">₹</span><input class="input" id="ab-max" inputmode="numeric" autocomplete="off" placeholder="e.g. ' + (minimum + 10 * (selected ? selected.minIncrement : 500)) + '" value="' + esc(maxValue) + '"></div><div class="error" id="ab-max-error" role="alert"></div>' +
        '<div class="hint">Auto-bid will never place a bid above this amount.</div></div>' +
        '<div class="field"><label for="ab-inc">Bid increment</label><div class="input-group"><span class="prefix">₹</span><input class="input" id="ab-inc" inputmode="numeric" autocomplete="off" value="' + esc(incValue) + '"></div><div class="error" id="ab-inc-error" role="alert"></div>' +
        '<div class="hint">How much higher than the current highest bid each automatic bid will be.</div></div>' +
        '<label class="checkbox-row" style="margin-bottom:16px"><input type="checkbox" id="ab-active"' + (existing ? (existing.active ? ' checked' : '') : ' checked') + '> Activate auto-bid</label>' +
        '<button class="btn btn-primary btn-block" type="submit" id="ab-save">' + icon('zap') + (existing ? 'Update auto-bid' : 'Save auto-bid') + '</button></form>'
      : emptyState('gavel', 'No open auctions', 'Auto-bid can only be set on auctions that are open for bidding.');

    return pageHeader('Auto-Bid Settings', 'Let BidPro answer rival bids for you, up to a maximum you choose.') +
      '<div class="banner warn" style="margin-bottom:20px">' + icon('info') + '<div><strong>This is a front-end simulation.</strong> There is no real-time auction server: automatic bids are calculated inside your browser the moment a bid is placed, and rival bidders are simulated. Close the tab and nothing keeps bidding for you.</div></div>' +
      '<div class="grid grid-main-side"><div class="card"><div class="card-header"><div><div class="card-title">Configure auto-bid</div><div class="card-sub">One setting per auction</div></div></div><div class="card-body">' + form + '</div></div>' +
      '<div class="stack"><div class="card"><div class="card-header"><div><div class="card-title">How it works</div></div></div><div class="card-body"><ol style="margin:0;padding-left:20px;display:grid;gap:8px;color:var(--text-muted);font-size:14px">' +
      '<li>When someone outbids you, BidPro bids <strong>highest bid + your increment</strong>.</li>' +
      '<li>It stops when the next bid would pass your <strong>maximum</strong>, and tells you.</li>' +
      '<li>Example: current bid ₹5,000, maximum ₹10,000, increment ₹500. A rival bids ₹5,500 and BidPro answers with ₹6,000.</li>' +
      '<li>A safety limit of ' + Engine.CONFIG.MAX_AUTO_BID_ROUNDS + ' automatic bids per event prevents endless loops.</li></ol></div></div>' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Try it</div><div class="card-sub">Simulate a rival bid on one of your active auto-bids</div></div></div><div class="card-body">' +
      (activeSettings.length ? '<div class="field"><label for="sim-auction">Auction</label><select class="select" id="sim-auction">' + activeSettings.map(function (s) { return '<option value="' + esc(s.auctionId) + '">' + esc(Engine.auctionTitle(s.auctionId)) + '</option>'; }).join('') + '</select></div>' +
        '<button class="btn btn-outline btn-block" type="button" id="sim-rival">' + icon('users') + 'Simulate a rival bid</button>' : '<p class="muted">Activate an auto-bid first, then come back to trigger a simulated rival bid.</p>') + '</div></div></div></div>' +
      '<div class="card mt-24"><div class="card-header"><div><div class="card-title">Your auto-bid settings</div><div class="card-sub">Remaining budget = your maximum minus the current highest bid</div></div></div>' +
      (mySettings.length ? '<div class="table-wrap"><table class="data-table table-cards"><thead><tr><th>Auction</th><th class="num">Maximum</th><th class="num">Increment</th><th>Remaining budget</th><th class="num">Bids placed</th><th>Status</th><th></th></tr></thead><tbody>' + settingRows + '</tbody></table></div>' :
        emptyState('zap', 'No auto-bid settings yet', 'Create your first setting using the form above.')) + '</div>' +
      '<div class="card mt-24"><div class="card-header"><div class="card-title">Auto-bid activity</div></div><div class="card-body flush">' + activityHtml + '</div></div>' +
      '<script type="application/x-bind" data-bind="autobid"></script>';
  }

  function bindAutoBid() {
    const form = $('#autobid-form');
    const view = $('#view');

    if (form) {
      $('#ab-auction').addEventListener('change', function (event) {
        ui.autoBid = { auctionId: event.target.value, max: '', increment: '' };
        renderRoute(true);
      });
      $('#ab-max').addEventListener('input', function (event) { ui.autoBid.max = event.target.value; });
      $('#ab-inc').addEventListener('input', function (event) { ui.autoBid.increment = event.target.value; });
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        const result = Engine.saveAutoBidSettings({
          userId: currentUser.id, auctionId: $('#ab-auction').value,
          maxAmount: $('#ab-max').value, increment: $('#ab-inc').value, active: $('#ab-active').checked
        });
        $('#ab-max-error').textContent = result.field === 'maxAmount' ? result.error : '';
        $('#ab-inc-error').textContent = result.field === 'increment' ? result.error : '';
        $('#ab-max').classList.toggle('invalid', result.field === 'maxAmount');
        $('#ab-inc').classList.toggle('invalid', result.field === 'increment');
        if (!result.ok) {
          $('#autobid-alert').innerHTML = formAlert('error', result.error);
          return;
        }
        ui.autoBid.max = '';
        ui.autoBid.increment = '';
        announceNewNotifications();
        renderRoute(true);
        showToast('success', result.created ? 'Auto-bid saved' : 'Auto-bid updated',
          (result.setting.active ? 'Active up to ' : 'Saved (inactive) with a maximum of ') + money(result.setting.maxAmount) + '.' +
          (result.autoBidsPlaced ? ' It placed ' + result.autoBidsPlaced + ' bid' + (result.autoBidsPlaced > 1 ? 's' : '') + ' right away.' : ''));
      });
    }

    view.addEventListener('click', autoBidClickHandler);
  }

  function autoBidClickHandler(event) {
    if (currentRoute().name !== 'auto-bid') return;

    const toggle = event.target.closest('[data-ab-toggle]');
    if (toggle) {
      const result = Engine.setAutoBidActive(toggle.dataset.abToggle, currentUser.id, toggle.dataset.active === '1');
      if (!result.ok) { showToast('error', 'Could not change auto-bid', result.error); return; }
      announceNewNotifications();
      renderRoute(true);
      showToast('success', result.setting.active ? 'Auto-bid activated' : 'Auto-bid deactivated',
        result.setting.active ? 'BidPro will defend your bid up to ' + money(result.setting.maxAmount) + '.' : 'No more automatic bids will be placed on this auction.');
      return;
    }

    const edit = event.target.closest('[data-ab-edit]');
    if (edit) {
      const setting = Engine.getAutoBid(edit.dataset.abEdit);
      if (!setting) return;
      ui.autoBid = { auctionId: setting.auctionId, max: String(setting.maxAmount), increment: String(setting.increment) };
      renderRoute(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const del = event.target.closest('[data-ab-delete]');
    if (del) {
      confirmDialog('Delete this auto-bid setting?', 'Automatic bidding stops for this auction. Bids already placed stay in your history.', 'Delete', function () {
        const result = Engine.deleteAutoBid(del.dataset.abDelete, currentUser.id);
        if (!result.ok) { showToast('error', 'Could not delete', result.error); return; }
        renderRoute(true);
        showToast('success', 'Auto-bid deleted', 'The setting was removed.');
      }, true);
      return;
    }

    if (event.target.closest('#sim-rival')) simulateRivalBid();
  }

  /** Demo helper: a different user bids the minimum amount so you can watch auto-bid respond. */
  function simulateRivalBid() {
    const auction = Engine.getAuction($('#sim-auction').value);
    if (!auction || !Engine.isAuctionOpen(auction)) { showToast('error', 'Auction closed', 'That auction is no longer open.'); return; }
    const rival = state.users.find(function (u) { return u.id !== currentUser.id && u.id !== auction.highestBidderId; });
    if (!rival) { showToast('error', 'No rival available', 'At least two other users are needed for this demo.'); return; }

    const amount = Engine.getMinimumBid(auction);
    const before = auction.currentBid;
    const result = Engine.placeBid({ auctionId: auction.id, bidderId: rival.id, type: 'Manual Bid', amount: amount });
    announceNewNotifications();
    renderRoute(true);
    if (!result.ok) { showToast('error', 'Rival bid failed', result.error); return; }

    const mineNow = auction.highestBidderId === currentUser.id;
    showToast(mineNow ? 'success' : 'warn', 'Rival bid: ' + rival.name + ' bid ' + money(amount),
      result.autoBidsPlaced
        ? (mineNow ? 'Your auto-bid responded and you lead again at ' + money(auction.currentBid) + '.' : 'Auto-bids responded; the highest bid is now ' + money(auction.currentBid) + '.')
        : (before === 0 ? 'The rival opened the bidding.' : 'Your auto-bid could not respond (maximum reached or inactive).'));
  }

  // =====================================================================
  //  MODULE 8: BID ANALYTICS
  // =====================================================================

  function renderAnalytics() {
    const data = Analytics.getAnalytics(currentUser.id);
    const s = data.stats;

    registerChart('an-outcomes', function () {
      return Charts.donut({
        data: [
          { label: 'Won (final)', value: s.wonFinal, color: 'var(--chart-won)' },
          { label: 'Winning (live)', value: s.liveWinning, color: 'var(--chart-winning)' },
          { label: 'Outbid (live)', value: s.liveOutbid, color: 'var(--chart-outbid)' },
          { label: 'Lost (final)', value: s.lostFinal, color: 'var(--chart-lost)' }
        ],
        centerValue: s.winningBids + s.losingBids, centerLabel: 'auctions', ariaLabel: 'Winning versus losing auctions',
        emptyMessage: 'No bids yet. Place a bid to see winning and losing results.'
      });
    });
    registerChart('an-types', function () {
      const colors = ['var(--chart-a)', 'var(--chart-b)', 'var(--chart-c)', 'var(--chart-d)', 'var(--chart-e)'];
      return Charts.donut({
        data: data.typeDistribution.map(function (t, i) { return { label: t.label, value: t.value, color: colors[i % colors.length] }; }),
        centerLabel: 'bids', ariaLabel: 'Bid type distribution', emptyMessage: 'No bids yet.'
      });
    });
    registerChart('an-per-auction', function (width) {
      return Charts.horizontalBars({
        labels: data.bidsPerAuction.map(function (r) { return r.label; }), width: width, ariaLabel: 'Number of bids per auction',
        series: [
          { name: 'All bids', color: 'var(--chart-b)', values: data.bidsPerAuction.map(function (r) { return r.total; }) },
          { name: 'Your bids', color: 'var(--chart-you)', values: data.bidsPerAuction.map(function (r) { return r.yours; }) }
        ],
        emptyMessage: 'No auction has received bids yet.'
      });
    });
    registerChart('an-activity', function (width) {
      return Charts.lineChart({
        labels: data.activity.labels, width: width, height: 250, ariaLabel: 'Bidding activity over time',
        series: [
          { name: 'Your bids', color: 'var(--chart-you)', values: data.activity.yours },
          { name: 'All bidders', color: 'var(--chart-b)', values: data.activity.everyone }
        ],
        emptyMessage: 'No bidding activity in the last 14 days.'
      });
    });
    registerChart('an-spending', function (width) {
      return Charts.horizontalBars({
        labels: data.spending.map(function (r) { return r.label + (r.final ? '' : ' (live)'); }), width: width, ariaLabel: 'Spending per auction',
        series: [{ name: 'Amount', color: 'var(--chart-a)', values: data.spending.map(function (r) { return r.amount; }) }],
        valueFormatter: money, emptyMessage: 'You have not won or led any auction yet.'
      });
    });

    return pageHeader('Bid Analytics', 'Charts are drawn from the same bids, history and auctions as every other page, so they update as you bid.') +
      '<div class="kpi-row">' +
      '<div class="stat-card static"><div class="stat-top"><span class="stat-label">Success rate</span><span class="stat-icon">' + icon('trophy') + '</span></div><div class="stat-value">' + s.winRate + '%</div><div class="stat-sub">' + s.wonFinal + ' of ' + s.finishedAuctions + ' finished auctions won</div></div>' +
      '<div class="stat-card static"><div class="stat-top"><span class="stat-label">Total spending</span><span class="stat-icon warn">' + icon('rupee') + '</span></div><div class="stat-value">' + money(s.totalSpent) + '</div><div class="stat-sub">Final amounts of auctions won</div></div>' +
      '<div class="stat-card static"><div class="stat-top"><span class="stat-label">Average bid amount</span><span class="stat-icon info">' + icon('calculator') + '</span></div><div class="stat-value">' + money(data.averageBid) + '</div><div class="stat-sub">Across your ' + (s.totalBids) + ' bids (withdrawn excluded)</div></div>' +
      '<div class="stat-card static"><div class="stat-top"><span class="stat-label">Highest bid placed</span><span class="stat-icon">' + icon('trending') + '</span></div><div class="stat-value">' + money(data.highestBid) + '</div><div class="stat-sub">Your largest single bid</div></div></div>' +
      '<div class="grid grid-2"><div class="card"><div class="card-header"><div><div class="card-title">Winning vs losing</div><div class="card-sub">Your best position in each auction</div></div></div><div class="card-body"><div id="an-outcomes"></div></div></div>' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Bid type distribution</div><div class="card-sub">How you place your bids</div></div></div><div class="card-body"><div id="an-types"></div></div></div></div>' +
      '<div class="card mt-24"><div class="card-header"><div><div class="card-title">Bidding activity over time</div><div class="card-sub">Bids per day, last 14 days</div></div></div><div class="card-body"><div id="an-activity"></div></div></div>' +
      '<div class="grid grid-2 mt-24"><div class="card"><div class="card-header"><div><div class="card-title">Number of bids per auction</div><div class="card-sub">Top 8 auctions by bidding activity</div></div></div><div class="card-body"><div id="an-per-auction"></div></div></div>' +
      '<div class="card"><div class="card-header"><div><div class="card-title">Total spending by auction</div><div class="card-sub">Won auctions (final) and auctions you currently lead (live)</div></div></div><div class="card-body"><div id="an-spending"></div></div></div></div>';
  }

  // =====================================================================
  //  MODULE 9: REPORTS
  // =====================================================================

  function reportPreviewHtml(report) {
    const summary = '<div class="summary-strip">' + report.summary.map(function (item) {
      return '<div class="summary-chip"><div class="label">' + esc(item.label) + '</div><div class="value">' + esc(Reports.formatCell(item.value, item.type)) + '</div></div>';
    }).join('') + '</div>';

    if (!report.rows.length) {
      return summary + emptyState('file', 'No records for this report', 'Try a wider date range or place some bids first.');
    }
    const PREVIEW_LIMIT = 50;
    const shown = report.rows.slice(0, PREVIEW_LIMIT);
    const head = report.columns.map(function (c) { return '<th' + (c.type === 'currency' || c.type === 'number' ? ' class="num"' : '') + '>' + esc(c.label) + '</th>'; }).join('');
    const body = shown.map(function (row) {
      return '<tr>' + row.map(function (value, i) {
        const c = report.columns[i];
        return '<td data-label="' + esc(c.label) + '"' + (c.type === 'currency' || c.type === 'number' ? ' class="num"' : (c.type === 'datetime' ? ' class="nowrap"' : '')) + '>' + esc(Reports.formatCell(value, c.type)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return summary + '<div class="table-wrap"><table class="data-table table-cards"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="table-footer"><span>' + (report.rows.length > PREVIEW_LIMIT ? 'Preview shows the first ' + PREVIEW_LIMIT + ' of ' + report.rows.length + ' rows. Downloads contain all rows.' : report.rows.length + ' row' + (report.rows.length === 1 ? '' : 's') + '.') + '</span></div>';
  }

  function currentReport() {
    return Reports.buildReport(ui.report.type, currentUser.id, ui.report.from, ui.report.to);
  }

  function renderReports() {
    const r = ui.report;
    const types = Object.keys(Reports.REPORT_TYPES).map(function (key) {
      const info = Reports.REPORT_TYPES[key];
      return '<button class="report-type' + (r.type === key ? ' selected' : '') + '" type="button" data-report-type="' + key + '" aria-pressed="' + (r.type === key ? 'true' : 'false') + '">' +
        '<div class="rt-title">' + icon('file', 'icon-sm') + esc(info.title) + '</div><div class="rt-desc">' + esc(info.description) + '</div></button>';
    }).join('');

    return pageHeader('Reports', 'Preview a report, then download it as CSV or PDF.') +
      '<div class="card"><div class="card-header"><div class="card-title">1. Choose a report</div></div><div class="card-body"><div class="report-types" id="report-types">' + types + '</div></div></div>' +
      '<div class="card mt-16"><div class="card-header"><div class="card-title">2. Filter by date (optional)</div></div><div class="card-body"><div class="row" style="align-items:flex-end">' +
      '<div class="field" style="margin:0"><label for="r-from">From</label><input class="input" type="date" id="r-from" value="' + esc(r.from) + '"></div>' +
      '<div class="field" style="margin:0"><label for="r-to">To</label><input class="input" type="date" id="r-to" value="' + esc(r.to) + '"></div>' +
      '<button class="btn btn-outline" type="button" id="r-clear">' + icon('x', 'icon-sm') + 'Clear dates</button>' +
      '<div class="row" style="margin-left:auto"><button class="btn btn-outline" type="button" id="r-csv">' + icon('download') + 'Download CSV</button>' +
      '<button class="btn btn-primary" type="button" id="r-pdf">' + icon('download') + 'Download PDF</button></div></div>' +
      '<div class="error" id="r-error" style="color:var(--danger);font-size:13px;margin-top:8px" role="alert"></div></div></div>' +
      '<div class="card mt-16"><div class="card-header"><div><div class="card-title" id="r-title"></div><div class="card-sub" id="r-sub"></div></div></div><div id="report-preview"></div></div>' +
      '<script type="application/x-bind" data-bind="reports"></script>';
  }

  function bindReports() {
    const r = ui.report;
    const refresh = function () {
      const error = r.from && r.to && r.from > r.to ? 'The "From" date must be earlier than the "To" date.' : '';
      $('#r-error').textContent = error;
      $('#r-from').classList.toggle('invalid', !!error);
      $('#r-to').classList.toggle('invalid', !!error);
      const info = Reports.REPORT_TYPES[r.type];
      $('#r-title').textContent = 'Preview: ' + info.title;
      $('#r-sub').textContent = 'Prepared for ' + currentUser.name + ' · Period: ' + Reports.describeRange({ from: r.from, to: r.to });
      $all('[data-report-type]').forEach(function (button) {
        const selected = button.dataset.reportType === r.type;
        button.classList.toggle('selected', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      });
      if (error) { $('#report-preview').innerHTML = emptyState('alert', 'Check your dates', error); return null; }
      const report = currentReport();
      $('#report-preview').innerHTML = reportPreviewHtml(report);
      return report;
    };

    $('#report-types').addEventListener('click', function (event) {
      const button = event.target.closest('[data-report-type]');
      if (button) { r.type = button.dataset.reportType; refresh(); }
    });
    $('#r-from').addEventListener('change', function (e) { r.from = e.target.value; refresh(); });
    $('#r-to').addEventListener('change', function (e) { r.to = e.target.value; refresh(); });
    $('#r-clear').addEventListener('click', function () { r.from = ''; r.to = ''; $('#r-from').value = ''; $('#r-to').value = ''; refresh(); });

    const download = function (kind) {
      const report = refresh();
      if (!report) { showToast('error', 'Cannot export', 'Fix the date range first.'); return; }
      if (!report.rows.length) { showToast('warn', 'Nothing to export', 'This report has no rows for the selected period.'); return; }
      if (kind === 'csv') {
        Utils.downloadFile(Reports.reportFileName(report, 'csv'), Reports.toCsv(report), 'text/csv;charset=utf-8');
      } else {
        Utils.downloadFile(Reports.reportFileName(report, 'pdf'), Reports.toPdf(report), 'application/pdf');
      }
      showToast('success', kind.toUpperCase() + ' downloaded', report.title + ' with ' + report.rows.length + ' row' + (report.rows.length === 1 ? '' : 's') + '.');
    };
    $('#r-csv').addEventListener('click', function () { download('csv'); });
    $('#r-pdf').addEventListener('click', function () { download('pdf'); });
    refresh();
  }

  // =====================================================================
  //  PAGE BINDING
  //  Pages return HTML only. After a page is in the document, this function
  //  attaches the right events. (The <script type="application/x-bind"> tag is
  //  just a marker that says which page was drawn.)
  // =====================================================================

  const BINDERS = {
    'place-bid': bindPlaceBid, 'listing': bindListing, 'detail': bindBidDetail, 'tracking': bindTracking,
    'history': bindHistory, 'autobid': bindAutoBid, 'reports': bindReports
  };

  // Events added to #view by earlier pages are removed by replacing the node's listeners only once:
  // click handlers for tracking and auto-bid check the current route, so repeated binding is harmless
  // but would stack up. We therefore bind those two only once (see start-up).
  const BIND_ONCE = { tracking: true, autobid: true };
  const boundOnce = {};

  const originalRenderRoute = renderRoute;
  renderRoute = function (isRefresh) {
    originalRenderRoute(isRefresh);
    const marker = $('#view script[data-bind]');
    if (!marker) return;
    const key = marker.dataset.bind;
    marker.parentNode.removeChild(marker);
    if (BIND_ONCE[key]) {
      // These two pages use delegated click handlers on #view that stay attached.
      if (key === 'tracking') {
        if (!boundOnce.tracking) { $('#view').addEventListener('click', trackingClickHandler); boundOnce.tracking = true; }
        const mark = $('#track-mark-read');
        if (mark) mark.addEventListener('click', function () { markAllRead(); showToast('success', 'Done', 'All notifications marked as read.'); });
      }
      if (key === 'autobid') {
        if (!boundOnce.autobid) { $('#view').addEventListener('click', autoBidClickHandler); boundOnce.autobid = true; }
        bindAutoBidForm();
      }
      return;
    }
    if (BINDERS[key]) BINDERS[key]();
  };

  /** Attach events for the Auto-Bid form (the click handlers are attached once, above). */
  function bindAutoBidForm() {
    const form = $('#autobid-form');
    if (!form) return;
    $('#ab-auction').addEventListener('change', function (event) {
      ui.autoBid = { auctionId: event.target.value, max: '', increment: '' };
      renderRoute(true);
    });
    $('#ab-max').addEventListener('input', function (event) { ui.autoBid.max = event.target.value; });
    $('#ab-inc').addEventListener('input', function (event) { ui.autoBid.increment = event.target.value; });
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const result = Engine.saveAutoBidSettings({
        userId: currentUser.id, auctionId: $('#ab-auction').value,
        maxAmount: $('#ab-max').value, increment: $('#ab-inc').value, active: $('#ab-active').checked
      });
      $('#ab-max-error').textContent = result.field === 'maxAmount' ? result.error : '';
      $('#ab-inc-error').textContent = result.field === 'increment' ? result.error : '';
      $('#ab-max').classList.toggle('invalid', result.field === 'maxAmount');
      $('#ab-inc').classList.toggle('invalid', result.field === 'increment');
      if (!result.ok) { $('#autobid-alert').innerHTML = formAlert('error', result.error); return; }
      ui.autoBid.max = '';
      ui.autoBid.increment = '';
      announceNewNotifications();
      renderRoute(true);
      showToast('success', result.created ? 'Auto-bid saved' : 'Auto-bid updated',
        (result.setting.active ? 'Active up to ' : 'Saved (inactive) with a maximum of ') + money(result.setting.maxAmount) + '.' +
        (result.autoBidsPlaced ? ' It placed ' + result.autoBidsPlaced + ' bid' + (result.autoBidsPlaced > 1 ? 's' : '') + ' right away.' : ''));
    });
  }

  // =====================================================================
  //  7. START-UP
  // =====================================================================

  function boot() {
    initTheme();
    const loaded = Data.load();
    if (!loaded.ok) {
      Seed.run();
    } else {
      Engine.recomputeAll();
      Engine.confirmPendingBids();
      Engine.syncAuctionStates();
      Data.save();
    }

    bindShell();
    window.addEventListener('hashchange', function () { renderRoute(); });

    const session = Data.getSession();
    const user = session ? Engine.getUser(session.userId) : null;
    if (user) {
      startApp(user);
    } else {
      if (session) Data.clearSession();
      showAuth(location.hash === '#/register' ? 'register' : 'login');
    }
    $('#page-loader').classList.add('done');
    setTimeout(function () { const loader = $('#page-loader'); if (loader) loader.classList.add('hidden'); }, 300);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
