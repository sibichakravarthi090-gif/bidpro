/*
 * utils.js
 * Small helper functions that are used by every other file.
 * Nothing in here touches the page (DOM) except downloadFile(),
 * so most of these functions can be tested without a browser.
 */
(function (root) {
  'use strict';

  root.BidPro = root.BidPro || {};

  /** Format a number as Indian Rupees, e.g. 125000 -> "₹1,25,000". */
  function formatINR(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '₹0';
    return '₹' + Math.round(number).toLocaleString('en-IN');
  }

  /** Format an ISO date string as "03 Dec 2026, 01:05 pm". Returns "—" for bad dates. */
  function formatDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true
    });
  }

  /** Format an ISO date string as "03 Dec 2026". */
  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  /** Local date key "YYYY-MM-DD" (used for grouping bids by day and for date inputs). */
  function toDateKey(dateLike) {
    const date = new Date(dateLike);
    if (Number.isNaN(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
  }

  /** Local "YYYY-MM-DD HH:mm" used in CSV files. */
  function toCsvDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return toDateKey(date) + ' ' + hours + ':' + minutes;
  }

  /**
   * Describe how much time is left until `endIso`.
   * Returns { ms, text, urgent } where urgent is true when less than 2 hours remain.
   */
  function timeLeft(endIso, nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const ms = new Date(endIso).getTime() - now;
    if (Number.isNaN(ms)) return { ms: 0, text: '—', urgent: false };
    if (ms <= 0) return { ms: 0, text: 'Ended', urgent: false };
    const minutes = Math.floor(ms / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    let text;
    if (days >= 1) text = days + 'd ' + (hours % 24) + 'h';
    else if (hours >= 1) text = hours + 'h ' + (minutes % 60) + 'm';
    else if (minutes >= 1) text = minutes + 'm';
    else text = '<1m';
    return { ms: ms, text: text, urgent: ms <= 2 * 60 * 60 * 1000 };
  }

  /** Escape text before putting it inside HTML so user input cannot inject markup. */
  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Convert text typed by the user ("₹ 12,500") into a number.
   * Returns NaN when the text is empty or not a valid number.
   */
  function parseAmount(text) {
    if (typeof text === 'number') return text;
    const cleaned = String(text === null || text === undefined ? '' : text)
      .replace(/[₹,\s]/g, '')
      .replace(/^rs\.?/i, '');
    if (cleaned === '') return NaN;
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return NaN;
    return Number(cleaned);
  }

  /** Wrap a value so it is safe inside a CSV cell (also blocks spreadsheet formula injection). */
  function csvEscape(value) {
    let text = value === null || value === undefined ? '' : String(value);
    // Cells starting with = + - @ can be run as formulas by Excel, so prefix them with an apostrophe.
    if (typeof value === 'string' && /^[=+\-@]/.test(text)) text = "'" + text;
    if (/[",\r\n]/.test(text)) text = '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  /** Return a function that waits `delay` ms after the last call before running `fn`. */
  function debounce(fn, delay) {
    let timer = null;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(null, args); }, delay);
    };
  }

  /** Make a string safe to use as a file name. */
  function safeFileName(name) {
    return String(name).replace(/[^a-z0-9._-]+/gi, '_').replace(/^_+|_+$/g, '');
  }

  /** Trigger a browser download for text or binary content. Browser only. */
  function downloadFile(fileName, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  root.BidPro.Utils = {
    formatINR: formatINR,
    formatDateTime: formatDateTime,
    formatDate: formatDate,
    toDateKey: toDateKey,
    toCsvDateTime: toCsvDateTime,
    timeLeft: timeLeft,
    escapeHtml: escapeHtml,
    parseAmount: parseAmount,
    csvEscape: csvEscape,
    debounce: debounce,
    safeFileName: safeFileName,
    downloadFile: downloadFile
  };
})(typeof window !== 'undefined' ? window : globalThis);
