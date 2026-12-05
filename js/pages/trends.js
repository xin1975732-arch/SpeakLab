/* 学习趋势 + 月度总结 */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;
  const pctFmt = (v) => Math.round(v * 100) + '%';

  SL.pages.trends = {
    render(el, params) {
      const st = SL.store.state;
      const idx = SL.store.index();
      const t = idx.today;
      const { weeks, daily } = SL.engine.weeklySeries(st, idx, t);
      const months = [...new Set(U.range(SL.engine.firstDataDate(st, t), t).map(U.monthOf))].reverse();
      const month = params.month || months[0];
      const noData = !st.reviews.length;

      el.innerHTML = `
        ${noData ? '<div class="msgbox warn">还没有任何测试记录。下面的图表只显示真实数据，现在大部分为空，这是正常的。</div>' : ''}
        <div class="grid g2">
          <div class="card"><h3>每周新增词汇 vs 实际测试词汇</h3><div class="sub">新增按批次日期；测试 = 当周至少测过一次的不同词数</div><div id="c1"></div></div>
          <div class="card"><h3>每周熟练率变化</h3><div class="sub">每周末：熟练 ÷ 已测试（累计）。已测少于 ${C.SAMPLE_MIN} 个的周用虚线框标注“样本不足”</div><div id="c2"></div></div>
          <div class="card"><h3>三大类别掌握情况</h3><div class="sub">当前状态分布</div><div id="c3"></div></div>
          <div class="card"><h3>复习完成率（每周）</h3><div class="sub">当周到期的 D+1 及以后节点：已完成 ÷ 应完成；“按时”= 在到期当天完成</div><div id="c4"></div></div>
          <div class="card"><h3>薄弱词数量 & 到期未复习积压（最近 45 天）</h3><div class="sub">每天结束时的数量，由成绩记录回放得出</div><div id="c5"></div></div>
          <div class="card"><h3>每日真实打卡</h3><div class="sub">绿色 = 有效打卡；橙色 = 有测试记录但未确认打卡</div><div id="c6"></div></div>
        </div>
        <div class="card" style="margin-top:16px">
          <div class="card-head"><div><h3>月度总结</h3><div class="sub">全部来自原始记录；样本不足时明确标注</div></div>
            <div class="actions"><select class="input" id="mon">${months.map((m) => `<option ${m === month ? 'selected' : ''}>${m}</option>`).join('')}</select></div></div>
          <div id="ms"></div>
        </div>`;

      ui.barChart(el.querySelector('#c1'), { labels: weeks.map((w) => w.label), series: [{ name: '新增词汇', color: '#7c6cf2', values: weeks.map((w) => w.newWords) }, { name: '实际测试词汇', color: '#3aa8f0', values: weeks.map((w) => w.tested) }], showValues: true });

      ui.lineChart(el.querySelector('#c2'), { labels: weeks.map((w) => w.label), series: [{ name: '熟练率', color: '#8bb300', fill: true, values: weeks.map((w) => w.rate) }], yMax: 1, yFmt: pctFmt });
      const low = weeks.filter((w) => w.rate != null && w.cumTested < C.SAMPLE_MIN);
      if (low.length) el.querySelector('#c2').insertAdjacentHTML('beforeend', `<div class="faint" style="font-size:12px;margin-top:6px"><span class="flag">样本不足</span> ${low.map((w) => w.label + '（已测 ' + w.cumTested + '）').join('，')}</div>`);
      if (!weeks.some((w) => w.rate != null)) el.querySelector('#c2').innerHTML = '<div class="empty">暂无测试数据</div>';

      const cats = SL.engine.categoryBreakdown(idx);
      ui.barChart(el.querySelector('#c3'), { labels: cats.map((c) => c.name), stacked: true, showValues: true, series: [
        { name: '熟练', color: '#c6f432', values: cats.map((c) => c.fluent) }, { name: '犹豫', color: '#ffd98a', values: cats.map((c) => c.hesitant) },
        { name: '不会', color: '#ff9aa8', values: cats.map((c) => c.unknown) }, { name: '未测', color: '#e6e2ef', values: cats.map((c) => c.untested) }] });
      el.querySelector('#c3').insertAdjacentHTML('beforeend', `<div class="faint" style="font-size:12px;margin-top:6px">${cats.map((c) => `${c.name}：熟练率 ${c.rate == null ? '—' : pctFmt(c.rate)}${c.tested && c.tested < 10 ? '（样本不足）' : ''}`).join('　')}</div>`);

      const cw = weeks.filter((w) => w.dueN);
      if (cw.length) ui.barChart(el.querySelector('#c4'), { labels: cw.map((w) => w.label), yMax: 1, yFmt: pctFmt, showValues: true, series: [{ name: '完成率', color: '#7c6cf2', values: cw.map((w) => w.completion) }, { name: '按时完成率', color: '#c6f432', values: cw.map((w) => w.onTime / w.dueN) }] });
      else el.querySelector('#c4').innerHTML = '<div class="empty">还没有到期的复习节点</div>';

      const d45 = daily.slice(-45);
      ui.lineChart(el.querySelector('#c5'), { labels: d45.map((d) => U.shortDate(d.date)), series: [{ name: '薄弱词', color: '#f5a524', values: d45.map((d) => d.weak) }, { name: '到期未复习积压（节点）', color: '#f0566b', values: d45.map((d) => d.backlog) }] });

      heat(el.querySelector('#c6'), st, t);
      el.querySelector('#mon').onchange = (e) => SL.app.go('trends', { month: e.target.value });
      summary(el.querySelector('#ms'), SL.engine.monthlySummary(st, idx, month));
    },
  };

  function heat(box, st, t) {
    const valid = new Set(SL.engine.validCheckins(st));
    const cnt = SL.engine.reviewCountByDate(st);
    const end = U.addDays(U.weekStart(t), 6);
    const start = U.addDays(U.weekStart(t), -7 * 15);
    const days = U.range(start, end);
    // 周一为第一行
    box.innerHTML = `<div class="heat">${days.map((d) => {
      let cls = '';
      if (d > t) cls = 'future';
      else if (valid.has(d)) cls = cnt[d] >= 30 ? 'l3' : cnt[d] >= 15 ? 'l2' : 'l1';
      else if (cnt[d]) cls = 'part';
      if (d === t) cls += ' today';
      return `<i class="${cls}" title="${d} 周${U.cnWeekday(d)} · ${valid.has(d) ? '已打卡' : '未打卡'} · 测试 ${cnt[d] || 0} 次"></i>`;
    }).join('')}</div>
    <div class="legend"><span><i style="background:#efebe1"></i>无</span><span><i style="background:#ffe0a6"></i>有记录未打卡</span><span><i style="background:#e2f8a3"></i>打卡 &lt;15 次</span><span><i style="background:var(--lime)"></i>15–29 次</span><span><i style="background:#9ccc1a"></i>≥30 次</span></div>
    <div style="margin-top:10px" class="muted">有效打卡 <b>${valid.size}</b> 天 · 当前连续 <b>${SL.engine.streak([...valid].sort(), t)}</b> 天 · 最长连续 <b>${SL.engine.longestStreak([...valid].sort())}</b> 天</div>`;
  }

  function summary(box, s) {
    const typeCount = {};
    let secs = 0;
    s.speaking.forEach((x) => { typeCount[x.type] = (typeCount[x.type] || 0) + 1; secs += x.seconds; });
    box.innerHTML = `
      ${s.sampleLow ? `<div class="msgbox warn">本月实际测试词汇 ${s.tested} 个，少于 ${C.SAMPLE_MIN} 个，熟练率等比例指标样本不足，仅供参考。</div>` : ''}
      <div class="grid g4">
        <div class="card metric"><div class="label">本月实际入库词汇</div><div class="value">${s.newWords}</div><div class="foot">按批次日期</div></div>
        <div class="card metric"><div class="label">本月实际测试词汇</div><div class="value">${s.tested}</div><div class="foot">${s.tests} 次测试：熟练 ${s.ratings.fluent} / 犹豫 ${s.ratings.hesitant} / 不会 ${s.ratings.unknown}</div></div>
        <div class="card metric"><div class="label">复习完成情况</div><div class="value">${s.dueN ? U.pct(s.doneN, s.dueN, 0) : '—'}</div><div class="foot">应完成 ${s.dueN} · 已完成 ${s.doneN} · 按时 ${s.onTime}</div></div>
        <div class="card metric"><div class="label">口语训练记录</div><div class="value">${s.speaking.length}<small> 次</small></div><div class="foot">合计 ${Math.round(secs / 60)} 分钟 · ${Object.entries(typeCount).map(([k, v]) => (C.SPEAKING_TYPES[k] || k) + ' ' + v).join(' / ') || '无'}</div></div>
      </div>
      <div class="grid g3" style="margin-top:16px">
        <div><div class="section-title" style="margin-top:0">各类别熟练率（截至月末）</div>
          <ul class="checklist">${s.cats.map((c) => `<li><span>${esc(c.name)}</span><span class="r">${c.rate == null ? '—' : pctFmt(c.rate)} <span class="faint" style="font-weight:500">(${c.fluent}/${c.tested})</span>${c.tested && c.tested < 10 ? ' <span class="flag">样本不足</span>' : ''}</span></li>`).join('')}</ul></div>
        <div><div class="section-title" style="margin-top:0">高频薄弱搭配（本月）</div>
          ${s.topWeak.length ? `<ul class="checklist">${s.topWeak.map((x) => `<li><span class="phrase">${esc(x.d.word.phrase)}</span><span class="r">${x.n} 次</span></li>`).join('')}</ul>` : '<div class="faint">本月没有犹豫/不会记录</div>'}</div>
        <div><div class="section-title" style="margin-top:0">下月建议重点</div>
          <ul class="checklist">${s.tips.map((x) => `<li><span>${esc(x)}</span></li>`).join('')}</ul>
          <div class="faint" style="font-size:12px;margin-top:6px">建议由规则从本月真实数据生成。本月有效打卡 ${s.checkinDays} 天。</div></div>
      </div>`;
  }
})();
