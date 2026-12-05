/* 复习中心 + 薄弱词汇 */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  const SECTIONS = [
    { key: 'yesterday', title: '① 昨日批次 · D+1', desc: '每天最优先：昨天学的词今天必须回忆一次。' },
    { key: 'weak', title: '② 薄弱词强化', desc: '犹豫或不会的词，次日优先强化。连续两个不同日期都评为熟练才退出。' },
    { key: 'due', title: '③ 今日到期 · 其他批次', desc: '快速主动回忆。' },
    { key: 'backlog', title: '④ 积压（逾期未复习）', desc: '周末不顺延；没做的复习全部留在这里，最早到期的排在前面。补做一次会同时完成所有已到期节点，并标记为“逾期补做”。' },
  ];
  const SECTION_LABELS = { yesterday: '昨日批次', weak: '薄弱强化', due: '今日到期', backlog: '积压补做', weekly: '本周复盘', free: '自由练习' };

  SL.pages.review = {
    render(el) {
      const idx = SL.store.index();
      const q = SL.engine.reviewQueue(idx);
      const total = SECTIONS.reduce((s, x) => s + q[x.key].length, 0);
      const toItems = (key) => q[key].map((x) => ({ id: x.id, mode: key === 'weak' ? 'EXTRA' : 'SRS', section: key, label: '薄弱强化' }));

      el.innerHTML = `
        <div class="card" style="margin-bottom:16px">
          <div class="card-head"><div><h3>今日复习 · ${total} 个</h3><div class="sub">先看中文提示主动回忆英文，提交后再看答案并自评。每次自评都会写入“学习成绩”，不会覆盖以前的成绩。</div></div>
          <div class="actions"><button class="btn primary lg" id="all" ${total ? '' : 'disabled'}>按优先级全部开始</button><button class="btn" id="free">自由练习…</button></div></div>
          ${total ? '' : '<div class="msgbox ok">今天没有到期或积压的复习 👏 可以做自由练习，或去今日学习。</div>'}
        </div>
        <div class="grid g2" id="secs"></div>`;
      const S = el.querySelector('#secs');
      SECTIONS.forEach((s) => {
        const list = q[s.key];
        const card = ui.h(`<div class="card">
          <div class="card-head"><div><h3>${s.title} <span class="pill ${list.length ? (s.key === 'backlog' ? 'bad' : 'info') : ''}">${list.length}</span></h3><div class="sub">${s.desc}</div></div>
          <div class="actions"><button class="btn sm" ${list.length ? '' : 'disabled'}>开始</button></div></div>
          ${list.length ? `<div class="table-wrap" style="max-height:260px"><table class="t"><thead><tr><th>英文搭配</th><th>中文</th><th>${s.key === 'weak' ? '错误次数' : '节点'}</th><th>${s.key === 'weak' ? '入库' : '学习日'}</th></tr></thead><tbody>
          ${list.map((x) => { const d = idx.map.get(x.id); return `<tr><td class="phrase">${esc(d.word.phrase)}</td><td>${esc(d.word.meaning)}</td>
            <td>${s.key === 'weak' ? d.weak.errors : x.nodes.map((k) => C.nodeLabel(k)).join(' + ')}</td><td class="faint">${s.key === 'weak' ? d.weak.enteredDate : d.learnedDate}</td></tr>`; }).join('')}
          </tbody></table></div>` : '<div class="faint">无</div>'}
        </div>`);
        card.querySelector('button').onclick = () => SL.pages.startSession(el, s.title, toItems(s.key));
        S.appendChild(card);
      });
      el.querySelector('#all').onclick = () => {
        const seen = new Set();
        const items = [];
        ['yesterday', 'weak', 'due', 'backlog'].forEach((k) => toItems(k).forEach((it) => { if (!seen.has(it.id)) { seen.add(it.id); items.push(it); } }));
        SL.app.inSession = true;
        el.innerHTML = '';
        SL.session.run(el, { title: '今日复习', items, sectionLabels: SECTION_LABELS, onExit: () => { SL.app.inSession = false; SL.app.render(); } });
      };
      el.querySelector('#free').onclick = () => freePractice(el);
    },
  };

  // 自由练习：按批次 / 分类 / 状态挑词，记为“强化/复盘”，不完成复习节点
  function freePractice(el) {
    const idx = SL.store.index();
    const learned = idx.official.filter((d) => d.learnedDate);
    const body = ui.h(`<div>
      <div class="msgbox info">自由练习只针对已经学习过（有 D0 记录或已声明）的词。成绩会如实记录并影响掌握状态，但不会完成艾宾浩斯节点。</div>
      <div class="form-row">
        <div class="field"><label>分类</label><select class="input" id="fp-cat"><option value="">全部</option>${C.CATEGORIES.map((c) => `<option value="${c.key}">${c.name}</option>`).join('')}</select></div>
        <div class="field"><label>状态</label><select class="input" id="fp-st"><option value="">全部</option>${Object.entries(C.STATUS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></div>
        <div class="field"><label>批次</label><select class="input" id="fp-b"><option value="">全部</option>${[...new Set(learned.map((d) => d.word.batchDate))].sort().reverse().map((b) => `<option>${b}</option>`).join('')}</select></div>
        <div class="field"><label>数量上限</label><input class="input" type="number" id="fp-n" value="20" min="1" max="200"></div>
      </div><div id="fp-c" class="faint" style="margin-top:10px"></div></div>`);
    const pick = () => {
      const c = body.querySelector('#fp-cat').value, s = body.querySelector('#fp-st').value, b = body.querySelector('#fp-b').value;
      return learned.filter((d) => (!c || d.word.category === c) && (!s || d.status === s) && (!b || d.word.batchDate === b));
    };
    const upd = () => { body.querySelector('#fp-c').textContent = '符合条件：' + pick().length + ' 个'; };
    body.querySelectorAll('select,input').forEach((x) => { x.onchange = upd; });
    upd();
    ui.modal({ title: '自由练习', body, actions: [{ label: '取消' }, { label: '开始', cls: 'primary', onClick: () => {
      const list = pick().sort(() => Math.random() - 0.5).slice(0, +body.querySelector('#fp-n').value || 20);
      if (!list.length) throw new Error('没有符合条件的已学习词汇');
      setTimeout(() => SL.pages.startSession(el, '自由练习', list.map((d) => ({ id: d.id, mode: 'EXTRA', section: 'free', label: '自由练习' }))), 0);
    } }] });
  }

  // ---------- 薄弱词汇 ----------
  SL.pages.weak = {
    render(el, params) {
      const idx = SL.store.index();
      const show = params.show || 'current';
      const current = idx.official.filter((d) => d.weak.inWeak);
      const graduated = idx.official.filter((d) => d.weak.everWeak && !d.weak.inWeak);
      const list = (show === 'current' ? current : graduated).slice().sort((a, b) => b.weak.errors - a.weak.errors);
      const due = current.filter((d) => d.weak.due);

      el.innerHTML = `
        <div class="grid g4" style="margin-bottom:16px">
          <div class="card metric accent-amber"><div class="label">当前薄弱词</div><div class="value">${current.length}<small> 个</small></div><div class="foot">犹豫 ${current.filter((d) => d.status === 'hesitant').length} · 不会 ${current.filter((d) => d.status === 'unknown').length}</div></div>
          <div class="card metric accent-red"><div class="label">今日需强化</div><div class="value">${due.length}<small> 个</small></div><div class="foot">上次测试是昨天或更早</div></div>
          <div class="card metric accent-lime"><div class="label">已退出薄弱库</div><div class="value">${graduated.length}<small> 个</small></div><div class="foot">两个不同日期连续熟练</div></div>
          <div class="card metric"><div class="label">历史错误总次数</div><div class="value">${idx.official.reduce((s, d) => s + d.weak.errors, 0)}<small> 次</small></div><div class="foot">永久保留，不可删除</div></div>
        </div>
        <div class="card">
          <div class="card-head">
            <div class="seg"><button data-s="current" class="${show === 'current' ? 'on' : ''}">当前薄弱 (${current.length})</button><button data-s="grad" class="${show !== 'current' ? 'on' : ''}">已退出 (${graduated.length})</button></div>
            <div class="actions"><button class="btn primary" id="drill" ${due.length ? '' : 'disabled'}>强化今日到期的 ${due.length} 个</button><button class="btn" id="drillall" ${current.length ? '' : 'disabled'}>全部薄弱词过一遍</button></div>
          </div>
          <div class="msgbox info">规则：只有被真实测试为“犹豫/不会”的词才会进入；未测试的词永远不会进入。退出后仍按正常艾宾浩斯节点复习。</div>
          ${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>英文搭配</th><th>中文释义</th><th>分类</th><th>最近测试</th><th>历史错误</th><th>当前状态</th><th>${show === 'current' ? '连续熟练' : '退出日期'}</th><th>${show === 'current' ? '下次强化' : '下次复习'}</th></tr></thead><tbody>
            ${list.map((d) => `<tr class="click" data-id="${esc(d.id)}"><td class="phrase">${esc(d.word.phrase)}</td><td>${esc(d.word.meaning)}</td><td>${ui.cat(d.word.category)}</td>
              <td>${d.lastTestDate || '—'}</td><td><b>${d.weak.errors}</b></td><td>${ui.status(d.status)}</td>
              <td>${show === 'current' ? d.weak.streak + ' / 2' : d.weak.exitedDate}</td>
              <td>${show === 'current' ? (d.weak.due ? '<span class="st st-unknown">今天</span>' : d.weak.nextDate) : (d.nextReviewDate || '全部完成')}</td></tr>`).join('')}
          </tbody></table></div>` : `<div class="empty"><div class="big">${show === 'current' ? '🌱' : '🏁'}</div>${show === 'current' ? '目前没有薄弱词。' : '还没有词退出薄弱库。'}</div>`}
        </div>`;
      el.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => SL.app.go('weak', { show: b.dataset.s }); });
      el.querySelectorAll('tr[data-id]').forEach((tr) => { tr.onclick = () => SL.pages.wordDetail(tr.dataset.id); });
      const go = (arr) => SL.pages.startSession(el, '薄弱词强化', arr.map((d) => ({ id: d.id, mode: 'EXTRA', section: 'weak', label: '薄弱强化' })));
      el.querySelector('#drill').onclick = () => go(due);
      el.querySelector('#drillall').onclick = () => go(current);
    },
  };
})();
