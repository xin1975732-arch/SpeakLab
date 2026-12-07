/* SpeakLab — UI 组件：提示、弹窗、徽章、SVG 图表 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util;
  const C = SL.C;
  const esc = U.esc;

  const ui = {
    h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; },

    toast(msg, kind, ms) {
      let box = document.querySelector('.toasts');
      if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
      const t = document.createElement('div');
      t.className = 'toast ' + (kind || '');
      t.textContent = msg;
      box.appendChild(t);
      setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 300); }, ms || 3200);
    },

    modal({ title, body, actions, wide, onClose }) {
      const back = ui.h(`<div class="modal-back"><div class="modal" ${wide ? 'style="width:min(1100px,96vw)"' : ''}>
        <div class="modal-h"><h3>${esc(title)}</h3><button class="btn ghost x" data-x>✕</button></div>
        <div class="modal-b"></div><div class="modal-f"></div></div></div>`);
      const b = back.querySelector('.modal-b');
      if (typeof body === 'string') b.innerHTML = body; else if (body) b.appendChild(body);
      const f = back.querySelector('.modal-f');
      const close = () => { back.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose(); };
      (actions || [{ label: '关闭', cls: '', close: true }]).forEach((a) => {
        const btn = ui.h(`<button class="btn ${a.cls || ''}">${esc(a.label)}</button>`);
        if (a.id) btn.id = a.id;
        btn.onclick = async () => {
          if (a.onClick) {
            btn.disabled = true;
            try { const r = await a.onClick(close, back); if (r !== false && a.close !== false) close(); }
            catch (e) { ui.toast(e.message || String(e), 'bad', 6000); }
            finally { btn.disabled = false; }
          } else close();
        };
        f.appendChild(btn);
      });
      back.querySelector('[data-x]').onclick = close;
      back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
      const onKey = (e) => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', onKey);
      document.body.appendChild(back);
      return { el: back, close, body: b };
    },

    confirm(title, text, okLabel) {
      return new Promise((res) => {
        ui.modal({ title, body: `<p style="white-space:pre-line;margin:0">${esc(text)}</p>`, onClose: () => res(false),
          actions: [{ label: '取消', onClick: () => { res(false); } }, { label: okLabel || '确认', cls: 'primary', onClick: () => { res(true); } }] });
      });
    },

    // 修改某条成绩的自评（熟练/犹豫/不会），onDone(newRec) 在保存后调用
    editRating(rec, onDone) {
      const body = ui.h(`<div>
        <div class="msgbox info">点错了可以在这里改。原来的自评和修改时间会保留在记录里，复习节点、薄弱词和熟练率会按新的自评重新计算。</div>
        <div class="faint" style="margin:8px 0">${esc(rec.date)} · 当前：${ui.status(rec.rating)}${rec.originalRating && rec.originalRating !== rec.rating ? ` · 最初：${ui.status(rec.originalRating)}` : ''}</div>
        <div class="rate">${C.RATINGS.map((r) => `<button class="r-${r}${r === rec.rating ? ' on' : ''}" data-r="${r}">${C.STATUS[r].label}${r === rec.rating ? '<small>当前</small>' : ''}</button>`).join('')}</div>
      </div>`);
      const m = ui.modal({ title: '修改熟练程度', body, actions: [{ label: '取消' }] });
      body.querySelectorAll('[data-r]').forEach((b) => {
        b.onclick = async () => {
          if (b.dataset.r === rec.rating) return m.close();
          try {
            const nr = await SL.store.correctRating(rec.id, b.dataset.r);
            m.close();
            ui.toast('已改为「' + C.STATUS[b.dataset.r].label + '」', 'ok');
            if (onDone) onDone(nr);
          } catch (e) { ui.toast(e.message || String(e), 'bad', 6000); }
        };
      });
      return m;
    },
    fixedFlag(r) {
      return r.corrections && r.corrections.length ? ` <span class="flag info" title="最初自评：${esc((C.STATUS[r.originalRating] || {}).label || '')}，修改 ${r.corrections.length} 次">已修改</span>` : '';
    },

    status(s) { const x = C.STATUS[s] || C.STATUS.untested; return `<span class="st ${x.cls}">${x.label}</span>`; },
    batchStatus(s) { return { pending: '<span class="st st-pending">待补录</span>', complete: '<span class="st st-complete">已入库</span>', partial: '<span class="st st-partial">部分录入</span>' }[s] || s; },
    cat(key, sub) {
      const c = C.cat(key);
      if (!c) return '<span class="faint">—</span>';
      return `<span class="catchip"><i style="background:${c.color}"></i>${esc(c.name)}</span>${sub ? `<div class="faint" style="font-size:11.5px">${esc(sub)}</div>` : ''}`;
    },
    nodes(d) {
      const tip = (n) => `${C.nodeLabel(n.key)} 到期 ${n.due || '—'}${n.doneDate ? ' · 完成 ' + n.doneDate : ''}${n.declared ? '（用户声明）' : ''}`;
      return `<span class="nodes">${d.nodes.map((n) => `<span class="${n.state}" title="${esc(tip(n))}">${n.key === 'D0' ? 'D0' : '+' + n.offset}</span>`).join('')}</span>`;
    },
    rateLabel(r) { return C.STATUS[r] ? C.STATUS[r].label : r; },

    // ---------- SVG 图表 ----------
    barChart(el, o) {
      const W = o.width || 640, H = o.height || 220, P = { l: 34, r: 10, t: 14, b: 28 };
      const n = o.labels.length;
      const totals = o.labels.map((_, i) => o.stacked ? o.series.reduce((s, se) => s + (se.values[i] || 0), 0) : Math.max(...o.series.map((se) => se.values[i] || 0)));
      const max = Math.max(o.yMax || 0, ...totals, 1);
      const nice = niceMax(max);
      const iw = W - P.l - P.r, ih = H - P.t - P.b;
      const bw = iw / Math.max(n, 1);
      const inner = o.stacked ? Math.min(bw * 0.62, 34) : Math.min(bw * 0.8 / o.series.length, 22);
      let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
      s += gridY(P, iw, ih, nice, o.yFmt);
      o.labels.forEach((lab, i) => {
        const cx = P.l + bw * i + bw / 2;
        if (o.stacked) {
          let acc = 0;
          o.series.forEach((se) => {
            const v = se.values[i] || 0; if (!v) return;
            const h = ih * v / nice, y = P.t + ih - (ih * (acc + v) / nice);
            s += `<rect class="bar-rect" x="${cx - inner / 2}" y="${y}" width="${inner}" height="${Math.max(h, 0)}" rx="4" fill="${se.color}"><title>${esc(lab)} · ${esc(se.name)}: ${v}</title></rect>`;
            acc += v;
          });
          if (o.showValues && totals[i]) s += `<text class="vlabel" x="${cx}" y="${P.t + ih - ih * totals[i] / nice - 4}" text-anchor="middle">${totals[i]}</text>`;
        } else {
          o.series.forEach((se, k) => {
            const v = se.values[i];
            const x = cx - (inner * o.series.length) / 2 + inner * k;
            if (v == null) return;
            const h = ih * v / nice;
            s += `<rect class="bar-rect" x="${x + 1}" y="${P.t + ih - h}" width="${inner - 2}" height="${Math.max(h, 0)}" rx="4" fill="${se.color}"><title>${esc(lab)} · ${esc(se.name)}: ${o.yFmt ? o.yFmt(v) : v}</title></rect>`;
            if (o.showValues && v) s += `<text class="vlabel" x="${x + inner / 2}" y="${P.t + ih - h - 4}" text-anchor="middle">${o.yFmt ? o.yFmt(v) : v}</text>`;
          });
        }
        if (n <= 16 || i % Math.ceil(n / 16) === 0) s += `<text class="axis" x="${cx}" y="${H - 8}" text-anchor="middle" fill="#9a97ad" font-size="10.5">${esc(lab)}</text>`;
      });
      s += '</svg>';
      el.innerHTML = `<div class="chart">${s}</div>` + legend(o.series);
    },

    lineChart(el, o) {
      const W = o.width || 640, H = o.height || 220, P = { l: 38, r: 12, t: 14, b: 28 };
      const n = o.labels.length;
      const all = o.series.flatMap((se) => se.values.filter((v) => v != null));
      const nice = o.yMax || niceMax(Math.max(...all, 1));
      const iw = W - P.l - P.r, ih = H - P.t - P.b;
      const x = (i) => P.l + (n <= 1 ? iw / 2 : iw * i / (n - 1));
      const y = (v) => P.t + ih - ih * v / nice;
      let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
      s += gridY(P, iw, ih, nice, o.yFmt);
      o.series.forEach((se) => {
        let path = '', area = '', started = false, firstX = null, lastX = null;
        se.values.forEach((v, i) => {
          if (v == null) { started = false; return; }
          path += (started ? 'L' : 'M') + x(i) + ' ' + y(v) + ' ';
          if (firstX == null) firstX = x(i);
          lastX = x(i); started = true;
        });
        if (se.fill && firstX != null) {
          area = path.replace(/M/g, 'L').replace(/^L/, 'M') + `L${lastX} ${P.t + ih} L${firstX} ${P.t + ih} Z`;
          s += `<path d="${area}" fill="${se.color}" opacity=".12"/>`;
        }
        s += `<path d="${path}" fill="none" stroke="${se.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
        se.values.forEach((v, i) => {
          if (v == null) return;
          if (n <= 40) s += `<circle cx="${x(i)}" cy="${y(v)}" r="3.2" fill="#fff" stroke="${se.color}" stroke-width="2"><title>${esc(o.labels[i])} · ${esc(se.name)}: ${o.yFmt ? o.yFmt(v) : v}</title></circle>`;
        });
      });
      const step = Math.ceil(n / 12);
      o.labels.forEach((lab, i) => { if (i % step === 0 || (i === n - 1 && (n - 1) % step >= step / 2)) s += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" fill="#9a97ad" font-size="10.5">${esc(lab)}</text>`; });
      s += '</svg>';
      el.innerHTML = `<div class="chart">${s}</div>` + legend(o.series);
    },
  };

  function niceMax(v) {
    if (v <= 1) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  function gridY(P, iw, ih, max, fmt) {
    let s = '<g class="grid">';
    for (let k = 0; k <= 4; k++) {
      const v = max * k / 4, yy = P.t + ih - ih * k / 4;
      s += `<line x1="${P.l}" x2="${P.l + iw}" y1="${yy}" y2="${yy}" stroke="#f0ece3"/>`;
      s += `<text x="${P.l - 6}" y="${yy + 3.5}" text-anchor="end" fill="#9a97ad" font-size="10.5">${fmt ? fmt(v) : Math.round(v * 10) / 10}</text>`;
    }
    return s + '</g>';
  }
  function legend(series) {
    if (!series || series.length < 2) return '';
    return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
  }

  SL.ui = ui;
})(typeof window !== 'undefined' ? window : globalThis);
