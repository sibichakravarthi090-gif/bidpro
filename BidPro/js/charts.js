/*
 * charts.js
 * Small chart library written for BidPro.
 * Each function returns an HTML string that contains an inline SVG chart and a legend.
 * Colours come from CSS variables (see style.css), so charts follow light and dark mode.
 * The charts are redrawn from the current data every time a page is shown,
 * which is why they always match the latest bids.
 */
(function (root) {
  'use strict';

  root.BidPro = root.BidPro || {};
  const esc = root.BidPro.Utils.escapeHtml;

  function shorten(text, maxChars) {
    const value = String(text);
    return value.length > maxChars ? value.slice(0, maxChars - 1).trimEnd() + '…' : value;
  }

  /** Round a maximum value up to a "nice" number for the y axis (e.g. 7 -> 8, 23 -> 25). */
  function niceMax(value) {
    if (value <= 4) return 4;
    const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
    const steps = [1, 2, 2.5, 5, 10];
    for (let i = 0; i < steps.length; i++) {
      if (value <= steps[i] * magnitude) return steps[i] * magnitude;
    }
    return 10 * magnitude;
  }

  function legend(items) {
    return '<ul class="chart-legend">' + items.map(function (item) {
      const value = item.value !== undefined ? '<strong>' + esc(item.value) + '</strong>' : '';
      return '<li><span class="legend-dot" style="background:' + item.color + '"></span>' + esc(item.label) + value + '</li>';
    }).join('') + '</ul>';
  }

  function emptyChart(message) {
    return '<div class="chart-empty">' + esc(message || 'No data to show yet.') + '</div>';
  }

  /**
   * Doughnut chart.
   * options: { data: [{label, value, color}], centerValue, centerLabel, ariaLabel }
   */
  function donut(options) {
    const data = options.data.filter(function (d) { return d.value > 0; });
    const total = options.data.reduce(function (sum, d) { return sum + d.value; }, 0);
    if (total === 0) return emptyChart(options.emptyMessage);

    const radius = 70, strokeWidth = 26, circumference = 2 * Math.PI * radius;
    let offset = 0;
    const segments = data.map(function (d) {
      const length = (d.value / total) * circumference;
      const segment = '<circle class="donut-segment" cx="100" cy="100" r="' + radius + '" fill="none" stroke="' + d.color +
        '" stroke-width="' + strokeWidth + '" stroke-dasharray="' + length.toFixed(2) + ' ' + (circumference - length).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 100 100)"><title>' +
        esc(d.label + ': ' + d.value + ' (' + Math.round((d.value / total) * 100) + '%)') + '</title></circle>';
      offset += length;
      return segment;
    }).join('');

    const svg = '<svg viewBox="0 0 200 200" class="donut-svg" role="img" aria-label="' + esc(options.ariaLabel || 'Doughnut chart') + '">' +
      '<circle cx="100" cy="100" r="' + radius + '" fill="none" stroke="var(--chart-track)" stroke-width="' + strokeWidth + '"></circle>' +
      segments +
      '<text x="100" y="100" text-anchor="middle" class="donut-value">' + esc(options.centerValue !== undefined ? options.centerValue : total) + '</text>' +
      '<text x="100" y="120" text-anchor="middle" class="chart-text">' + esc(options.centerLabel || 'total') + '</text></svg>';

    return '<div class="chart donut-chart">' + svg + legend(options.data.map(function (d) {
      return { label: d.label, color: d.color, value: d.value };
    })) + '</div>';
  }

  /**
   * Horizontal grouped bar chart.
   * options: { labels: [], series: [{name, color, values: []}], width, valueFormatter, ariaLabel }
   */
  function horizontalBars(options) {
    const labels = options.labels;
    const series = options.series;
    const hasData = series.some(function (s) { return s.values.some(function (v) { return v > 0; }); });
    if (!labels.length || !hasData) return emptyChart(options.emptyMessage);

    const width = Math.max(280, Math.round(options.width || 560));
    const format = options.valueFormatter || function (v) { return String(v); };
    const narrow = width < 420;
    const labelWidth = Math.round(width * (narrow ? 0.36 : 0.3));
    const valueSpace = narrow ? 52 : 70;
    const barHeight = 12, barGap = 3, rowPadding = 12;
    const rowHeight = series.length * barHeight + (series.length - 1) * barGap + rowPadding;
    const plotWidth = width - labelWidth - valueSpace - 8;
    const maxValue = Math.max.apply(null, series.map(function (s) { return Math.max.apply(null, s.values); })) || 1;
    const height = labels.length * rowHeight + 8;

    let rows = '';
    labels.forEach(function (label, rowIndex) {
      const top = 4 + rowIndex * rowHeight + rowPadding / 2;
      rows += '<text x="' + (labelWidth - 8) + '" y="' + (top + (series.length * (barHeight + barGap)) / 2) +
        '" text-anchor="end" dominant-baseline="middle" class="chart-text">' + esc(shorten(label, narrow ? 14 : 24)) + '<title>' + esc(label) + '</title></text>';
      series.forEach(function (s, seriesIndex) {
        const value = s.values[rowIndex] || 0;
        const barWidth = Math.max(value > 0 ? 2 : 0, (value / maxValue) * plotWidth);
        const y = top + seriesIndex * (barHeight + barGap);
        rows += '<rect x="' + labelWidth + '" y="' + y + '" width="' + barWidth.toFixed(1) + '" height="' + barHeight +
          '" rx="3" fill="' + s.color + '"><title>' + esc(label + ' — ' + s.name + ': ' + format(value)) + '</title></rect>';
        rows += '<text x="' + (labelWidth + barWidth + 6).toFixed(1) + '" y="' + (y + barHeight / 2) +
          '" dominant-baseline="middle" class="chart-text chart-value">' + esc(format(value)) + '</text>';
      });
    });

    const svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" width="100%" class="bar-svg" role="img" aria-label="' +
      esc(options.ariaLabel || 'Bar chart') + '"><line x1="' + labelWidth + '" y1="0" x2="' + labelWidth + '" y2="' + height + '" stroke="var(--chart-axis)"></line>' + rows + '</svg>';

    return '<div class="chart bar-chart">' + svg + (series.length > 1 ? legend(series.map(function (s) { return { label: s.name, color: s.color }; })) : '') + '</div>';
  }

  /**
   * Line chart with dots.
   * options: { labels: [], series: [{name, color, values: []}], width, height, ariaLabel }
   */
  function lineChart(options) {
    const labels = options.labels;
    const series = options.series;
    const hasData = series.some(function (s) { return s.values.some(function (v) { return v > 0; }); });
    if (!labels.length || !hasData) return emptyChart(options.emptyMessage);

    const width = Math.max(280, Math.round(options.width || 560));
    const height = options.height || 240;
    const pad = { left: 34, right: 12, top: 12, bottom: 30 };
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    const rawMax = Math.max.apply(null, series.map(function (s) { return Math.max.apply(null, s.values); }));
    const maxValue = niceMax(rawMax);

    const xAt = function (i) { return pad.left + (labels.length === 1 ? plotWidth / 2 : (i / (labels.length - 1)) * plotWidth); };
    const yAt = function (v) { return pad.top + plotHeight - (v / maxValue) * plotHeight; };

    let grid = '';
    for (let tick = 0; tick <= 4; tick++) {
      const value = (maxValue / 4) * tick;
      const y = yAt(value);
      grid += '<line x1="' + pad.left + '" y1="' + y.toFixed(1) + '" x2="' + (width - pad.right) + '" y2="' + y.toFixed(1) + '" stroke="var(--chart-grid)"></line>' +
        '<text x="' + (pad.left - 6) + '" y="' + y.toFixed(1) + '" text-anchor="end" dominant-baseline="middle" class="chart-text">' +
        esc(Number.isInteger(value) ? value : value.toFixed(1)) + '</text>';
    }

    const labelEvery = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotWidth / 52))));
    let xLabels = '';
    labels.forEach(function (label, i) {
      if (i % labelEvery !== 0 && i !== labels.length - 1) return;
      xLabels += '<text x="' + xAt(i).toFixed(1) + '" y="' + (height - 8) + '" text-anchor="middle" class="chart-text">' + esc(label) + '</text>';
    });

    let lines = '';
    series.forEach(function (s, seriesIndex) {
      const points = s.values.map(function (v, i) { return xAt(i).toFixed(1) + ',' + yAt(v).toFixed(1); });
      if (seriesIndex === 0) {
        lines += '<polygon points="' + xAt(0).toFixed(1) + ',' + yAt(0).toFixed(1) + ' ' + points.join(' ') + ' ' +
          xAt(labels.length - 1).toFixed(1) + ',' + yAt(0).toFixed(1) + '" fill="' + s.color + '" opacity="0.12"></polygon>';
      }
      lines += '<polyline points="' + points.join(' ') + '" fill="none" stroke="' + s.color + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"></polyline>';
      s.values.forEach(function (v, i) {
        lines += '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(v).toFixed(1) + '" r="3.4" fill="var(--surface)" stroke="' + s.color +
          '" stroke-width="2"><title>' + esc(labels[i] + ' — ' + s.name + ': ' + v) + '</title></circle>';
      });
    });

    const svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" width="100%" class="line-svg" role="img" aria-label="' +
      esc(options.ariaLabel || 'Line chart') + '">' + grid + xLabels + lines + '</svg>';

    return '<div class="chart line-chart">' + svg + legend(series.map(function (s) { return { label: s.name, color: s.color }; })) + '</div>';
  }

  /** A simple horizontal progress bar (used for win rate and "remaining before maximum"). */
  function progressBar(percent, label, tone) {
    const safe = Math.max(0, Math.min(100, Number(percent) || 0));
    return '<div class="progress" role="progressbar" aria-valuenow="' + Math.round(safe) + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + esc(label || 'Progress') + '">' +
      '<div class="progress-fill ' + (tone || '') + '" style="width:' + safe + '%"></div></div>';
  }

  root.BidPro.Charts = {
    donut: donut,
    horizontalBars: horizontalBars,
    lineChart: lineChart,
    progressBar: progressBar,
    niceMax: niceMax,
    shorten: shorten
  };
})(typeof window !== 'undefined' ? window : globalThis);
