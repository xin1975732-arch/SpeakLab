/* Dashboard */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  SL.pages.dashboard = {
    render(el) {
      const st = SL.store.state;
      const idx = SL.store.index();
      const o = SL.engine.overview(st, idx);
      const t = idx.today;
      const weekend = U.isWeekend(t);
      const todayBatch = st.batches.find((b) => b.date === t);
      const q = o.queue;
      const qn = q.yesterday.length + q.due.length + q.backlog.length;
      const rateTxt = o.fluentRate == null ? '<span style="font-size:20px">暂无数据</span>' : (o.fluentRate * 100).toFixed(1) + '<small>%</small>';

      const greet = (() => { const h = new Date().getHours(); return h < 11 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; })();
      let todo;
      if (!o.total) todo = '词库还是空的。先导入今天（或补录之前）的批次，系统才会开始排复习。';
      else if (weekend) todo = `周末不新增词汇。今天：${qn} 个到期/积压复习，${q.weak.length} 个薄弱词强化，外加本周复盘与模拟口语。`;
      else if (!todayBatch || todayBatch.status === 'pending') todo = `今天的 ${C.DAILY_NEW} 个新搭配还没导入。另有 ${qn} 个复习、${q.weak.length} 个薄弱词待强化。`;
      else todo = `今日批次已入库。复习 ${qn} 个，薄弱强化 ${q.weak.length} 个。`;

      el.innerHTML = `
        <div class="hero space-hero">
          ${SL.space ? SL.space.scene() : ''}
          <h2>${greet} 👋</h2>
          <p>${esc(todo)}</p>
          <div class="hero-stats">
            <div class="hs"><b>${o.todayReviews}</b><span>今日真实测试次数</span></div>
            <div class="hs"><b>${o.todayWords}</b><span>今日测试词数</span></div>
            <div class="hs"><b>${o.todayValid ? '✓ 已打卡' : o.todayReviews ? '待确认' : '未开始'}</b><span>今日学习状态</span></div>
            <div class="hs" style="margin-left:auto;display:flex;gap:10px;align-items:center">
              <button class="btn lime lg" data-go="today">今日学习 →</button>
              <button class="btn lg soft" data-go="review">复习中心 (${qn + q.weak.length})</button>
            </div>
          </div>
        </div>

        <div class="section-title">词库与掌握</div>
        <div class="grid g6">
          ${metric('累计入库（去重）', o.total, '个独立搭配', 'violet', 'library', '', `推送记录 ${o.records} 条${o.repeats ? ` · 重复推送 ${o.repeats} 次` : ''}${o.patterns ? ` · 含句式 ${o.patterns}` : ''}${o.conversation ? ` · 含实战 ${o.conversation}` : ''}${o.practice ? ` · 额外练习 ${o.practice} 不计入` : ''}`)}
          ${metric('实际测试', o.tested, '个', 'blue', 'library', 'tested=1', '至少有 1 条测试记录')}
          ${metric('熟练', o.fluent, '个', 'lime', 'library', 'status=fluent', '最近一次自评为熟练')}
          ${metric('犹豫', o.hesitant, '个', 'amber', 'library', 'status=hesitant', '最近一次自评为犹豫')}
          ${metric('不会', o.unknown, '个', 'red', 'library', 'status=unknown', '最近一次自评为不会')}
          ${metric('未测试', o.untested, '个', '', 'library', 'status=untested', '不计入熟练率分母')}
        </div>

        <div class="section-title">复习与打卡</div>
        <div class="grid g6">
          <div class="card metric accent-violet" data-go="library" data-q="tested=1">
            <div class="label">实际熟练率 ${o.sampleLow ? `<span class="flag">样本不足</span>` : ''}</div>
            <div class="value">${rateTxt}</div>
            <div class="foot">${o.fluent} ÷ ${o.tested}（熟练 ÷ 已测试的独立搭配）${o.sampleLow ? `<br>已测少于 ${C.SAMPLE_MIN} 个，仅供参考` : ''}</div>
          </div>
          ${metric('今日到期复习', o.dueToday, '个', 'blue', 'review', '', '今天到期、尚未完成')}
          ${metric('逾期复习', o.overdue, '个', o.overdue ? 'red' : '', 'review', '', '保留在积压列表，不自动推迟')}
          ${metric('薄弱词', o.weak, '个', 'amber', 'weak', '', `今日单独强化 ${o.weakDue} 个` + (o.weak - o.weakDue > 0 ? `；其余在到期复习中或明天强化` : ''))}
          ${metric('累计真实打卡', o.checkinDays, '天', 'lime', 'today', '', '用户确认 + 当天有测试记录')}
          ${metric('当前连续打卡', o.streak, '天', 'violet', 'today', '', `最长连续 ${o.longest} 天`)}
        </div>

        <div class="grid g3" style="margin-top:16px">
          <div class="card span2">
            <div class="card-head"><div><h3>三大类别掌握情况</h3><div class="sub">熟练率 = 熟练 ÷ 已测试；未测试不计入分母</div></div></div>
            <div id="cats"></div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>今日复习队列</h3><div class="sub">按优先级排列</div></div></div>
            <ul class="checklist">
              <li><span>① 昨日批次（D+1）</span><span class="r">${q.yesterday.length}</span></li>
              <li><span>② 薄弱词强化</span><span class="r">${q.weak.length}</span></li>
              <li><span>③ 今日到期（其他批次）</span><span class="r">${q.due.length}</span></li>
              <li><span>④ 积压（逾期）</span><span class="r" style="color:${q.backlog.length ? 'var(--red)' : ''}">${q.backlog.length}</span></li>
            </ul>
            <button class="btn primary" style="width:100%;margin-top:14px" data-go="review">开始复习</button>
          </div>
        </div>

        <div class="grid g3" style="margin-top:16px">
          <div class="card span2">
            <div class="card-head"><div><h3>最近 14 天真实测试次数</h3><div class="sub">每一条都对应“学习成绩”里的一条记录</div></div></div>
            <div id="recent"></div>
          </div>
          <div class="card">
            <div class="card-head"><div><h3>批次状态</h3><div class="sub">正式批次自 ${C.OFFICIAL_START} 起</div></div></div>
            <div id="batches"></div>
          </div>
        </div>`;

      el.querySelectorAll('[data-go]').forEach((x) => {
        x.addEventListener('click', () => SL.app.go(x.dataset.go, x.dataset.q ? Object.fromEntries(new URLSearchParams(x.dataset.q)) : null));
      });

      // 类别
      const cats = SL.engine.categoryBreakdown(idx);
      el.querySelector('#cats').innerHTML = cats.map((c) => {
        const w = (n) => (c.total ? (100 * n / c.total).toFixed(2) : 0) + '%';
        return `<div class="catbar">
          <div class="row"><span class="catchip"><i style="background:${c.color}"></i><b>${esc(c.name)}</b>&nbsp;<span class="faint">${esc(c.cn)}</span></span>
          <span>${c.total} 个 · 已测 ${c.tested} · 熟练率 <b>${c.rate == null ? '—' : (c.rate * 100).toFixed(1) + '%'}</b> ${c.tested && c.tested < 10 ? '<span class="flag">样本不足</span>' : ''}</span></div>
          <div class="stack"><i style="width:${w(c.fluent)};background:var(--lime)"></i><i style="width:${w(c.hesitant)};background:#ffd98a"></i><i style="width:${w(c.unknown)};background:#ff9aa8"></i><i style="width:${w(c.untested)};background:#e6e2ef"></i></div>
        </div>`;
      }).join('') + `<div class="legend"><span><i style="background:var(--lime)"></i>熟练</span><span><i style="background:#ffd98a"></i>犹豫</span><span><i style="background:#ff9aa8"></i>不会</span><span><i style="background:#e6e2ef"></i>未测</span></div>`;

      // 最近 14 天
      const days = U.range(U.addDays(t, -13), t);
      const cnt = SL.engine.reviewCountByDate(st);
      if (!st.reviews.length) el.querySelector('#recent').innerHTML = '<div class="empty"><div class="big">📈</div>还没有测试记录。完成第一次主动回忆后，这里会出现真实数据。</div>';
      else ui.barChart(el.querySelector('#recent'), { labels: days.map(U.shortDate), series: [{ name: '测试次数', color: '#7c6cf2', values: days.map((d) => cnt[d] || 0) }], height: 190, showValues: true });

      // 批次
      const bs = st.batches.filter((b) => b.id !== 'PRACTICE').sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
      el.querySelector('#batches').innerHTML = bs.length ? `<ul class="checklist">${bs.map((b) => {
        const learned = idx.official.filter((d) => d.word.batchId === b.id && d.learnedDate).length;
        return `<li><span>${b.date} <span class="faint">周${U.cnWeekday(b.date)}</span></span><span class="r">${ui.batchStatus(b.status)} ${b.count ? `<span class="faint" style="font-weight:500">${learned}/${b.count} 已学</span>` : ''}</span></li>`;
      }).join('')}</ul>
      ${o.pendingBatches ? `<button class="btn sm" style="margin-top:10px" id="fill">补录 ${o.pendingBatches} 个待补录批次</button>` : ''}` : '<div class="empty">暂无批次</div>';
      const f = el.querySelector('#fill');
      if (f) f.onclick = () => SL.importer.open({ title: '补录历史批次' });
    },
  };

  function metric(label, value, unit, accent, go, q, foot) {
    return `<div class="card metric ${accent ? 'accent-' + accent : ''}" ${go ? `data-go="${go}"` : ''} ${q ? `data-q="${q}"` : ''}>
      <div class="label">${label}</div><div class="value">${value}<small> ${unit}</small></div><div class="foot">${foot || ''}</div></div>`;
  }
})();
