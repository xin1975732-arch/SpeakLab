/* SpeakLab — 通用工具：日期、ID、CSV、HTML 转义
 * 所有日期均使用本地时区的 YYYY-MM-DD 字符串，避免时区漂移。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});

  const pad = (n) => String(n).padStart(2, '0');

  // 测试时钟：只有带 ?testclock=YYYY-MM-DD 的 URL 才会启用，并且会切换到独立的测试数据库。
  let fixedToday = null;
  try {
    const qs = new URLSearchParams(global.location ? global.location.search : '');
    const tc = qs.get('testclock');
    if (tc && /^\d{4}-\d{2}-\d{2}$/.test(tc)) fixedToday = tc;
  } catch (e) { /* node 环境 */ }

  const util = {
    isTestClock: () => !!fixedToday,
    setTestToday: (d) => { fixedToday = d; },

    fmt(d) {
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },
    today() {
      return fixedToday || util.fmt(new Date());
    },
    nowIso() {
      if (fixedToday) {
        const t = new Date();
        return fixedToday + 'T' + pad(t.getHours()) + ':' + pad(t.getMinutes()) + ':' + pad(t.getSeconds()) + '.' + String(t.getMilliseconds()).padStart(3, '0');
      }
      return new Date().toISOString();
    },
    parse(s) {
      const [y, m, d] = s.split('-').map(Number);
      return new Date(y, m - 1, d);
    },
    isValidDate(s) {
      if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
      const d = util.parse(s);
      return util.fmt(d) === s;
    },
    addDays(s, n) {
      const d = util.parse(s);
      d.setDate(d.getDate() + n);
      return util.fmt(d);
    },
    diffDays(a, b) { // b - a，单位天
      const [y1, m1, d1] = a.split('-').map(Number);
      const [y2, m2, d2] = b.split('-').map(Number);
      return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
    },
    weekday(s) { return util.parse(s).getDay(); }, // 0=周日
    isWeekend(s) { const w = util.weekday(s); return w === 0 || w === 6; },
    weekStart(s) { // 周一为一周开始
      const w = util.weekday(s);
      return util.addDays(s, w === 0 ? -6 : 1 - w);
    },
    monthOf(s) { return s.slice(0, 7); },
    range(a, b) { // 含首尾
      const out = [];
      if (!a || !b || a > b) return out;
      for (let d = a; d <= b; d = util.addDays(d, 1)) out.push(d);
      return out;
    },
    cnWeekday(s) { return '日一二三四五六'[util.weekday(s)]; },
    shortDate(s) { return s ? s.slice(5).replace('-', '/') : '—'; },

    uid(prefix) {
      const r = (global.crypto && global.crypto.getRandomValues)
        ? Array.from(global.crypto.getRandomValues(new Uint8Array(6))).map((b) => b.toString(16).padStart(2, '0')).join('')
        : Math.random().toString(16).slice(2, 14);
      return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + r;
    },

    normPhrase(s) {
      return String(s || '')
        .toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9&'\-\s/]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    },

    esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },

    pct(n, d, digits) {
      if (!d) return '—';
      return (100 * n / d).toFixed(digits == null ? 1 : digits) + '%';
    },

    // ---------- CSV ----------
    toCSV(rows, headers) {
      const cell = (v) => {
        const s = v == null ? '' : Array.isArray(v) ? v.join('|') : String(v);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      };
      const lines = [headers.map((h) => cell(h.label)).join(',')];
      rows.forEach((r) => lines.push(headers.map((h) => cell(typeof h.get === 'function' ? h.get(r) : r[h.key])).join(',')));
      return '﻿' + lines.join('\r\n'); // BOM：Excel 正确识别中文
    },

    // 解析 CSV 或 Excel 复制出来的 TSV
    parseDelimited(text) {
      text = String(text || '').replace(/^﻿/, '');
      const firstLine = text.split(/\r?\n/)[0] || '';
      const delim = firstLine.includes('\t') ? '\t' : ',';
      const rows = [];
      let row = [], cur = '', q = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (q) {
          if (c === '"') {
            if (text[i + 1] === '"') { cur += '"'; i++; } else q = false;
          } else cur += c;
        } else if (c === '"') q = true;
        else if (c === delim) { row.push(cur); cur = ''; }
        else if (c === '\n' || c === '\r') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          row.push(cur); rows.push(row); row = []; cur = '';
        } else cur += c;
      }
      if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
      return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
    },

    download(filename, content, mime) {
      const blob = new Blob([content], { type: mime || 'application/octet-stream' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    },

    groupBy(arr, fn) {
      const m = new Map();
      arr.forEach((x) => {
        const k = fn(x);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(x);
      });
      return m;
    },

    // 简单稳定哈希，用于批次内容指纹
    hash(str) {
      let h = 2166136261 >>> 0;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      return h.toString(16).padStart(8, '0');
    },
  };

  SL.util = util;
  if (typeof module !== 'undefined') module.exports = SL;
})(typeof window !== 'undefined' ? window : globalThis);
