/* SpeakLab — 未来课表：预览已提前生成的工作日推送（只看不入库，到当天自动入库） */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  let cache = null; // { at, days }

  function dayNo(date) { return U.diffDays(C.OFFICIAL_START, date) + 1; }

  function dayCard(d, open) {
    const byCat = {};
    d.items.forEach((it) => { const k = C.resolveCategory(it.category) || 'WORK'; (byCat[k] = byCat[k] || []).push(it); });
    return `<details class="card up-day" ${open ? 'open' : ''}>
      <summary><b>${esc(d.date)} 周${U.cnWeekday(d.date)}</b> <span class="pill">Day ${dayNo(d.date)}</span>
        <span class="faint">${d.items.length} 个搭配 · ${d.patterns.length} 个句式</span>
        <span class="faint up-preview">${esc(d.items.slice(0, 3).map((x) => x.phrase).join(' · '))} …</span></summary>
      ${d.failed ? '<div class="msgbox warn">这一天的内容读取失败，稍后再试。</div>' : ''}
      ${C.CATEGORIES.filter((c) => byCat[c.key]).map((c) => `
        <div class="section-title">${ui.cat(c.key)} <span class="faint">${esc(c.cn)}</span></div>
        <div class="table-wrap"><table class="t"><thead><tr><th>英文搭配</th><th>中文</th><th>例句</th><th>中式英语提醒</th></tr></thead><tbody>
          ${byCat[c.key].map((x) => `<tr><td class="phrase">${esc(x.phrase)}<div class="faint" style="font-size:11.5px">${esc(x.subcategory || '')}</div></td><td>${esc(x.meaning)}</td><td>${esc(x.example || '')}<div class="faint">${esc(x.exampleZh || '')}</div></td><td class="faint">${esc(x.chinglish || '')}</td></tr>`).join('')}
        </tbody></table></div>`).join('')}
      ${d.patterns.length ? `<div class="section-title">💬 对话句式</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>类型</th><th>句式</th><th>例句</th><th>怎么用</th></tr></thead><tbody>
          ${d.patterns.map((x) => `<tr><td><span class="pill info">${esc(x.type || '')}</span></td><td class="phrase">${esc(x.pattern)}<div class="faint">${esc(x.meaning || '')}</div></td><td>${esc(x.example || '')}<div class="faint">${esc(x.exampleZh || '')}</div></td><td class="faint">${esc(x.usage || '')}</td></tr>`).join('')}
        </tbody></table></div>` : ''}
    </details>`;
  }

  SL.pages.upcoming = {
    render(el, params) {
      const q = (params.q || '').trim().toLowerCase();
      const draw = (days) => {
        const shown = q ? days.map((d) => ({ ...d, items: d.items.filter((x) => (x.phrase + ' ' + x.meaning).toLowerCase().includes(q)), patterns: d.patterns.filter((x) => (x.pattern + ' ' + x.meaning).toLowerCase().includes(q)) })).filter((d) => d.items.length || d.patterns.length) : days;
        const nW = days.reduce((a, d) => a + d.items.length, 0), nP = days.reduce((a, d) => a + d.patterns.length, 0);
        const weeks = U.groupBy(shown, (d) => U.weekStart(d.date));
        el.innerHTML = `
          <div class="msgbox info">这里是已经准备好的未来内容，可以提前预习。<b>预习不算学习</b>：每一天的内容到当天打开 SpeakLab 时才自动进入词库，做完 D0 测试才算学过，复习节点从那天开始算。</div>
          <div class="grid g3" style="margin:14px 0">
            <div class="card metric accent-violet"><div class="label">已准备的工作日</div><div class="value">${days.length}<small> 天</small></div><div class="foot">${days.length ? esc(days[0].date) + ' 至 ' + esc(days[days.length - 1].date) : '—'}</div></div>
            <div class="card metric accent-lime"><div class="label">英文搭配</div><div class="value">${nW}<small> 个</small></div><div class="foot">每个工作日 5 个（总量上限 1000）</div></div>
            <div class="card metric"><div class="label">对话句式</div><div class="value">${nP}<small> 个</small></div><div class="foot">提问 / 回答 / 思考 / 澄清…</div></div>
          </div>
          <div class="toolbar"><input class="input" id="up-q" placeholder="搜索英文或中文" value="${esc(params.q || '')}" style="max-width:320px"><span style="margin-left:auto"></span><button class="btn sm" id="up-open">全部展开</button><button class="btn sm ghost" id="up-close">全部收起</button></div>
          ${shown.length ? [...weeks.entries()].map(([wk, ds]) => `<div class="section-title">${esc(wk)} 这一周</div>${ds.map((d, i) => dayCard(d, !q && d === shown[0] || !!q)).join('')}`).join('') : `<div class="empty"><div class="big">🗓️</div>${days.length ? '没有匹配的内容。' : '还没有提前准备的未来内容。'}</div>`}`;
        const inp = el.querySelector('#up-q');
        inp.onchange = () => SL.app.go('upcoming', inp.value.trim() ? { q: inp.value.trim() } : null);
        el.querySelector('#up-open').onclick = () => el.querySelectorAll('details.up-day').forEach((x) => { x.open = true; });
        el.querySelector('#up-close').onclick = () => el.querySelectorAll('details.up-day').forEach((x) => { x.open = false; });
      };
      if (cache && cache.day === U.today() && Date.now() - cache.at < 10 * 60 * 1000) { draw(cache.days); return; }
      el.innerHTML = '<div class="empty"><div class="big">⏳</div>正在读取未来课表…</div>';
      SL.sync.upcoming().then((days) => { cache = { at: Date.now(), day: U.today(), days }; if (SL.app.current === 'upcoming') draw(days); })
        .catch(() => { el.innerHTML = '<div class="msgbox warn">无法连接课表（离线或网络受限）。联网后再打开这一页。</div>'; });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
