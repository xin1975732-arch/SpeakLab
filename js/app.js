/* SpeakLab — 应用外壳与路由 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;
  SL.pages = SL.pages || {};

  const NAV = [
    { key: 'dashboard', label: 'Dashboard', ico: '◎' },
    { key: 'today', label: '今日学习', ico: '✦' },
    { key: 'review', label: '复习中心', ico: '↻' },
    { key: 'games', label: '趣味练习', ico: '🎮' },
    { key: 'story', label: '剧情故事', ico: '📖' },
    { key: 'upcoming', label: '未来课表', ico: '☷' },
    { key: 'library', label: '我的词库', ico: '▤' },
    { key: 'weak', label: '薄弱词汇', ico: '⚑' },
    { key: 'expressions', label: '实战表达', ico: '💬' },
    { key: 'scores', label: '学习成绩', ico: '✓' },
    { key: 'trends', label: '学习趋势', ico: '↗' },
    { key: 'data', label: '数据管理', ico: '⛁' },
  ];

  const app = {
    current: null,
    params: {},
    go(page, params) {
      const q = params ? '?' + new URLSearchParams(params).toString() : '';
      location.hash = '#/' + page + q;
    },
    parseHash() {
      const h = location.hash.replace(/^#\/?/, '');
      const [p, q] = h.split('?');
      return { page: NAV.some((n) => n.key === p) ? p : 'dashboard', params: Object.fromEntries(new URLSearchParams(q || '')) };
    },
    render() {
      const { page, params } = app.parseHash();
      app.current = page; app.params = params;
      document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
      const def = SL.pages[page];
      document.getElementById('page-title').textContent = NAV.find((n) => n.key === page).label;
      const el = document.getElementById('content');
      if (app.cleanup) { try { app.cleanup(); } catch (e) { /* */ } app.cleanup = null; }
      el.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'page-enter';
      el.appendChild(wrap);
      try {
        const r = def.render(wrap, params);
        if (typeof r === 'function') app.cleanup = r;
      } catch (e) {
        console.error(e);
        wrap.innerHTML = `<div class="msgbox bad">页面出错：${esc(e.message)}\n你的数据没有受影响。请到“数据管理”导出备份，并把这条错误发给开发者。</div>`;
      }
      app.renderTop();
      window.scrollTo(0, 0);
    },
    // 数据变更后刷新当前页（复习会话进行中时不刷新，避免打断）
    refresh() {
      app.renderTop();
      app.renderBadges();
      if (app.inSession) return;
      app.render();
    },
    renderBadges() {
      const idx = SL.store.index();
      const q = SL.engine.reviewQueue(idx);
      const n = q.yesterday.length + q.due.length + q.backlog.length + q.weak.length;
      const set = (k, v) => { const b = document.querySelector(`.nav a[data-page="${k}"] .badge`); if (b) { b.textContent = v; b.classList.toggle('hidden', !v); } };
      set('review', n);
      set('weak', idx.groups.filter((g) => g.inWeak).length);
      set('expressions', (SL.store.state.expressions || []).filter((x) => x.status === 'open').length);
    },
    renderTop() {
      const idx = SL.store.index();
      const o = SL.engine.overview(SL.store.state, idx);
      const t = U.today();
      document.getElementById('top-date').textContent = `${t} 周${U.cnWeekday(t)} · ${U.isWeekend(t) ? '周末：复习 + 强化 + 口语' : '工作日：新学 15 + 复习'}`;
      const exp = SL.store.meta.lastExportAt;
      const expDays = exp ? U.diffDays(exp.slice(0, 10), t) : null;
      const pending = o.queue.yesterday.length + o.queue.due.length + o.queue.backlog.length;
      const rate = o.fluentRate == null ? 0 : Math.round(o.fluentRate * 100);
      document.getElementById('top-progress').innerHTML = `
        <span class="pill ${o.todayValid ? 'ok' : o.todayReviews ? 'info' : 'warn'}">${o.todayValid ? '✓ 今日已打卡' : o.todayReviews ? `今日已测 ${o.todayReviews} 次 · 未确认打卡` : '今日还没有学习记录'}</span>
        <span class="pill ${pending ? (o.overdue ? 'bad' : 'info') : 'ok'}">待复习 ${pending}${o.overdue ? ` · 逾期 ${o.overdue}` : ''}</span>
        <span class="pill">🔥 连续 ${o.streak} 天</span>
        <span class="pill ${expDays == null || expDays > 7 ? 'warn' : ''}" title="建议每周导出一次 JSON 备份">${exp ? `备份 ${expDays === 0 ? '今天' : expDays + ' 天前'}` : '尚未备份'}</span>
        <div class="ring" style="--p:${rate}" data-label="${o.fluentRate == null ? '—' : rate + '%'}" title="实际熟练率 = 熟练 ÷ 已测试"></div>`;
    },
  };

  function shell() {
    document.body.innerHTML = `
      ${U.isTestClock() ? `<div class="testbanner">测试模式：日期被固定为 ${U.today()}，使用独立的测试数据库（speaklab_test），不会影响你的真实数据。</div>` : ''}
      ${SL.space ? SL.space.sky() : ''}
      <div class="app">
        <aside class="sidebar">
          <div class="brand"><div class="brand-logo"><span>S</span></div><div><div class="brand-name">SpeakLab</div><div class="brand-ver">V${C.VERSION} · 职业英语工作台</div></div></div>
          <nav class="nav">${NAV.map((n) => `<a href="#/${n.key}" data-page="${n.key}"><span class="ico">${n.ico}</span>${n.label}<span class="badge hidden"></span></a>`).join('')}</nav>
          <div class="side-foot">Finance BP · FP&A · AI Hardware<br>数据只保存在本机浏览器，请定期导出备份。</div>
        </aside>
        <main class="main">
          <header class="topbar"><div><h1 id="page-title"></h1><div class="date" id="top-date"></div></div><div class="top-progress" id="top-progress"></div></header>
          <div class="content" id="content"></div>
        </main>
      </div>`;
  }

  async function boot() {
    shell();
    try {
      await SL.store.init();
    } catch (e) {
      document.getElementById('content').innerHTML = `<div class="msgbox bad">无法打开本地数据库：${esc(e.message)}</div>`;
      return;
    }
    try {
      const packs = await SL.store.applyRecoveryPacks();
      packs.forEach((p) => {
        if (p.error) ui.toast('历史恢复包未应用：' + p.error, 'bad', 10000);
        else ui.toast(`已导入历史恢复包：新增 ${p.added.vocab} 个词、更新 ${p.added.batches} 个批次档案${p.skipped.vocab ? `，已存在 ${p.skipped.vocab} 个保持不变` : ''}。导入前已自动备份。`, 'ok', 9000);
      });
    } catch (e) { ui.toast('历史恢复包导入失败，数据未改动：' + e.message, 'bad', 10000); }
    SL.store.onChange(() => app.refresh());
    window.addEventListener('hashchange', () => { app.inSession = false; app.render(); });
    app.render();
    app.renderBadges();
    // 每日推送：打开时检查一次，之后每 30 分钟再查（早上推送发布前打开页面也能收到）
    const runSync = async () => {
      try {
        const r = await SL.sync.check();
        if (r.imported.length) ui.toast(`📬 收到推送：${r.imported.map((x) => x.date.slice(5) + ' ' + x.count + (x.kind === 'patterns' ? ' 个对话句式' : ' 个搭配')).join('，')}。已入库（未学习），去“今日学习”做 D0`, 'ok', 9000);
        if (!r.imported.length && app.current === 'today') app.refresh();
      } catch (e) { console.warn('push sync', e); }
    };
    runSync();
    setInterval(runSync, 30 * 60 * 1000);
    // 跨过午夜时自动刷新日期相关的计算
    let lastDay = U.today();
    setInterval(() => { if (U.today() !== lastDay) { lastDay = U.today(); SL.store._idx = null; app.refresh(); } }, 60000);
    if (SL.ext) SL.ext.ready();
  }

  SL.app = app;
  SL.NAV = NAV;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
