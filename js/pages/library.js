/* 我的词库 + 词汇详情 + 学习成绩 */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  SL.pages.library = {
    render(el, params) {
      const tab = params.tab || 'words';
      el.innerHTML = `
        <div class="toolbar">
          <div class="seg"><button data-t="words" class="${tab === 'words' ? 'on' : ''}">词汇</button><button data-t="batches" class="${tab === 'batches' ? 'on' : ''}">批次</button></div>
          <span style="margin-left:auto"></span>
          <button class="btn" id="add">+ 添加词汇</button>
          <button class="btn violet" id="imp">导入 / 补录批次</button>
        </div>
        <div id="body"></div>`;
      el.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => SL.app.go('library', { tab: b.dataset.t }); });
      el.querySelector('#add').onclick = () => SL.importer.addWord();
      el.querySelector('#imp').onclick = () => SL.importer.open();
      if (tab === 'batches') return batches(el.querySelector('#body'));
      return words(el.querySelector('#body'), params);
    },
  };

  function words(B, params) {
    const idx = SL.store.index();
    const f = { q: params.q || '', cat: params.cat || '', sub: params.sub || '', status: params.status || '', batch: params.batch || '', tested: params.tested || '', practice: params.practice || '' };
    const batches = [...new Set(idx.words.map((d) => d.word.batchDate).filter(Boolean))].sort().reverse();
    B.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <input class="input grow" id="f-q" placeholder="搜索英文、中文、例句或编号" value="${esc(f.q)}">
          <select class="input" id="f-cat"><option value="">全部分类</option>${C.CATEGORIES.map((c) => `<option value="${c.key}" ${f.cat === c.key ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
          <select class="input" id="f-sub"><option value="">全部子类</option>${(f.cat ? C.cat(f.cat).subs : C.CATEGORIES.flatMap((c) => c.subs)).map((s) => `<option ${f.sub === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select class="input" id="f-status"><option value="">全部状态</option>${Object.entries(C.STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
          <select class="input" id="f-batch"><option value="">全部批次</option>${batches.map((b) => `<option ${f.batch === b ? 'selected' : ''}>${b}</option>`).join('')}</select>
          <select class="input" id="f-practice"><option value="">正式词汇</option><option value="1" ${f.practice === '1' ? 'selected' : ''}>额外练习</option><option value="all" ${f.practice === 'all' ? 'selected' : ''}>全部</option></select>
          <button class="btn sm" id="csv">导出当前筛选 CSV</button>
        </div>
        <div id="list"></div>
      </div>`;
    const $ = (s) => B.querySelector(s);
    const apply = () => {
      const p = { tab: 'words' };
      ['q', 'cat', 'sub', 'status', 'batch', 'practice'].forEach((k) => { const v = $('#f-' + k).value; if (v) p[k] = v; });
      if (f.tested) p.tested = f.tested;
      SL.app.go('library', p);
    };
    ['#f-cat', '#f-sub', '#f-status', '#f-batch', '#f-practice'].forEach((s) => { $(s).onchange = apply; });
    let tmr; $('#f-q').oninput = () => { clearTimeout(tmr); tmr = setTimeout(draw, 200); };
    $('#f-q').onkeydown = (e) => { if (e.key === 'Enter') apply(); };

    function filtered() {
      const q = $('#f-q').value.trim().toLowerCase();
      return idx.words.filter((d) => {
        const w = d.word;
        if (f.practice === '1' && !w.practice) return false;
        if (!f.practice && w.practice) return false;
        if (f.cat && w.category !== f.cat) return false;
        if (f.sub && w.subcategory !== f.sub) return false;
        if (f.status && d.status !== f.status) return false;
        if (f.batch && w.batchDate !== f.batch) return false;
        if (f.tested && !d.tested) return false;
        if (q && ![w.phrase, w.meaning, w.example, w.exampleZh, w.id].some((x) => String(x || '').toLowerCase().includes(q))) return false;
        return true;
      }).sort((a, b) => (a.id < b.id ? 1 : -1));
    }
    function draw() {
      const list = filtered();
      const L = $('#list');
      if (!list.length) { L.innerHTML = `<div class="empty"><div class="big">🗂</div>${idx.words.length ? '没有符合条件的词汇' : '词库为空。点击右上角“导入 / 补录批次”。'}</div>`; return; }
      const shown = list.slice(0, 500);
      L.innerHTML = `<div class="faint" style="margin-bottom:8px">共 ${list.length} 个${list.length > 500 ? '（显示前 500 个，请用筛选缩小范围）' : ''}。点击行查看完整记录。</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>编号</th><th>批次</th><th>分类</th><th>英文搭配</th><th>中文含义</th><th>状态</th><th>复习节点</th><th>下次复习</th><th>测试</th></tr></thead><tbody>
        ${shown.map((d) => `<tr class="click" data-id="${esc(d.id)}"><td class="mono">${esc(d.id)}</td><td class="nowrap">${d.word.batchDate || '<span class="faint">练习</span>'}</td><td>${ui.cat(d.word.category, d.word.subcategory)}</td>
          <td class="phrase">${esc(d.word.phrase)}</td><td>${esc(d.word.meaning)}</td><td>${ui.status(d.status)}${d.weak.inWeak ? ' <span class="flag">薄弱</span>' : ''}${d.word.repeatOf ? ` <span class="flag info" title="与 ${esc(d.word.repeatOf)} 相同，独立词数只算一次">重复推送</span>` : ''}${d.word.similarTo && d.word.similarTo.length ? ` <span class="flag" style="background:#eef6ff;color:#145f8f;border-color:#cde6fb" title="相近：${esc(d.word.similarTo.join('、'))}">相近表达</span>` : ''}${d.word.kind === 'conversation' ? ' <span class="flag info">实战</span>' : ''}${d.word.kind === 'pattern' ? ` <span class="flag info">句式${d.word.patternType ? '·' + esc(d.word.patternType) : ''}</span>` : ''}</td>
          <td>${d.learnedDate ? ui.nodes(d) : '<span class="faint">未学习</span>'}${d.learnedSource === 'declared' ? ' <span class="flag info" title="学习日期由用户补录时声明">声明</span>' : ''}</td>
          <td class="nowrap">${d.learnedDate ? (d.nextReviewDate || '全部完成') : '—'}</td><td>${d.reviews.length}</td></tr>`).join('')}
        </tbody></table></div>`;
      L.querySelectorAll('tr[data-id]').forEach((tr) => { tr.onclick = () => SL.pages.wordDetail(tr.dataset.id); });
    }
    $('#csv').onclick = () => {
      const list = filtered();
      U.download(`SpeakLab_词库_${U.today()}.csv`, vocabCSV(list), 'text/csv;charset=utf-8');
    };
    draw();
  }

  function vocabCSV(list) {
    return U.toCSV(list, [
      { label: '唯一编号', get: (d) => d.id }, { label: '学习批次日期', get: (d) => d.word.batchDate || '' },
      { label: '额外练习', get: (d) => (d.word.practice ? '是' : '') },
      { label: '所属分类', get: (d) => (C.cat(d.word.category) || {}).name }, { label: '子类', get: (d) => d.word.subcategory },
      { label: '类型', get: (d) => ({ conversation: '实战表达', pattern: '对话句式' + (d.word.patternType ? '·' + d.word.patternType : '') }[d.word.kind] || '每日批次') }, { label: '重复推送自', get: (d) => d.word.repeatOf || '' }, { label: '相近表达', get: (d) => (d.word.similarTo || []).join('|') },
      { label: '英文搭配', get: (d) => d.word.phrase }, { label: '中文含义', get: (d) => d.word.meaning },
      { label: '英文例句', get: (d) => d.word.example }, { label: '中文翻译', get: (d) => d.word.exampleZh },
      { label: '常见中式英语错误', get: (d) => d.word.chinglish },
      { label: '当前掌握状态', get: (d) => C.STATUS[d.status].label },
      { label: '实际学习日期', get: (d) => d.learnedDate || '' }, { label: '学习日期来源', get: (d) => ({ test: 'D0测试', declared: '用户声明' }[d.learnedSource] || '') },
      { label: '已完成复习节点', get: (d) => d.completedNodes.join('|') }, { label: '下次复习日期', get: (d) => d.nextReviewDate || '' },
      { label: '测试次数', get: (d) => d.reviews.length }, { label: '历史错误次数', get: (d) => d.weak.errors },
      { label: '在薄弱库', get: (d) => (d.weak.inWeak ? '是' : '') },
      { label: '历史测试记录', get: (d) => d.reviews.map((r) => `${r.date}/${r.node}/${C.STATUS[r.rating].label}`).join('; ') },
    ]);
  }
  SL.pages.vocabCSV = vocabCSV;

  function batches(B) {
    const st = SL.store.state;
    const idx = SL.store.index();
    const list = st.batches.filter((b) => b.id !== 'PRACTICE').sort((a, b) => (a.date < b.date ? 1 : -1));
    B.innerHTML = `<div class="card">
      <div class="msgbox info">正式批次从 ${C.OFFICIAL_START} 开始，每个工作日一个。没有原文的日期会自动标为“待补录”：不生成任何词汇，也不算作已学习或已复习。</div>
      <div class="table-wrap"><table class="t"><thead><tr><th>批次日期</th><th>Day</th><th>状态</th><th>词数</th><th>已学习</th><th>已测试</th><th>熟练</th><th>实际学习日期</th><th>备注</th><th></th></tr></thead><tbody>
      ${list.map((b) => {
        const ws = idx.words.filter((d) => d.word.batchId === b.id);
        const ld = [...new Set(ws.map((d) => d.learnedDate).filter(Boolean))];
        return `<tr><td class="nowrap"><b>${b.date}</b> <span class="faint">周${U.cnWeekday(b.date)}</span></td><td class="faint">${esc(b.label || '')}</td><td>${ui.batchStatus(b.status)}</td><td>${ws.length}</td>
          <td>${ws.filter((d) => d.learnedDate).length}</td><td>${ws.filter((d) => d.tested).length}</td><td>${ws.filter((d) => d.status === 'fluent').length}</td>
          <td class="faint">${ld.join(', ') || '—'}</td><td class="faint">${esc(b.note || '')}</td>
          <td class="nowrap">${b.status === 'pending' ? `<button class="btn sm violet" data-fill="${b.date}">补录</button>` : `<button class="btn sm" data-view="${b.date}">查看</button>`}${b.status === 'partial' ? ` <button class="btn sm violet" data-add1="${b.date}">补 1 个词</button>` : ''} <button class="btn sm ghost" data-note="${b.id}">备注</button></td></tr>`;
      }).join('')}
      </tbody></table></div></div>`;
    B.querySelectorAll('[data-fill]').forEach((x) => { x.onclick = () => SL.importer.open({ date: x.dataset.fill, title: '补录批次 ' + x.dataset.fill }); });
    B.querySelectorAll('[data-add1]').forEach((x) => { x.onclick = () => SL.importer.addWord(null, x.dataset.add1); });
    B.querySelectorAll('[data-view]').forEach((x) => { x.onclick = () => SL.app.go('library', { batch: x.dataset.view, practice: 'all' }); });
    B.querySelectorAll('[data-note]').forEach((x) => {
      x.onclick = () => {
        const b = st.batches.find((y) => y.id === x.dataset.note);
        const body = ui.h(`<div class="field"><label>备注</label><input class="input" id="nt" value="${esc(b.note || '')}"></div>`);
        ui.modal({ title: '批次备注 ' + b.date, body, actions: [{ label: '取消' }, { label: '保存', cls: 'primary', onClick: () => SL.store.updateBatchNote(b.id, body.querySelector('#nt').value) }] });
      };
    });
  }

  // ---------- 词汇详情 ----------
  SL.pages.wordDetail = function (id) {
    const d = SL.store.index().map.get(id);
    if (!d) return;
    const w = d.word;
    const body = ui.h(`<div>
      <div class="grid g2">
        <div>
          <div class="form-row" style="margin-bottom:8px">${ui.cat(w.category, w.subcategory)} ${ui.status(d.status)} ${d.weak.inWeak ? '<span class="flag">薄弱</span>' : ''}</div>
          <div style="font-size:22px;font-weight:800;color:var(--violet)">${esc(w.phrase)}</div>
          <div class="muted" style="font-size:15px">${esc(w.meaning)}</div>
          <div style="margin-top:10px">${esc(w.example || '')}</div><div class="muted">${esc(w.exampleZh || '')}</div>
          ${w.chinglish ? `<div class="msgbox warn">⚠ ${esc(w.chinglish)}</div>` : ''}
        </div>
        <dl class="kv">
          <dt>唯一编号</dt><dd class="mono">${esc(w.id)}</dd>
          <dt>学习批次日期</dt><dd>${w.batchDate || '额外练习'}</dd>
          <dt>实际学习日期</dt><dd>${d.learnedDate || '未学习'}${d.learnedSource === 'declared' ? ' <span class="flag info">用户声明</span>' : ''}</dd>
          <dt>已完成节点</dt><dd>${d.completedNodes.map(C.nodeLabel).join('、') || '—'}</dd>
          <dt>下次复习</dt><dd>${d.learnedDate ? (d.nextReviewDate || '全部节点已完成') : '—'}</dd>
          <dt>测试 / 错误</dt><dd>${d.reviews.length} 次 / ${d.weak.errors} 次</dd>
          <dt>入库来源</dt><dd>${esc({ conversation: '实战表达', import: '批次导入', manual: '手动添加', api: '接口导入', recovery: '历史恢复' }[w.source] || w.source || '')} · ${esc((w.createdAt || '').slice(0, 10))}</dd>
          ${w.repeatOf ? `<dt>重复推送</dt><dd>与 <span class="mono">${esc(w.repeatOf)}</span> 完全相同，独立词数只算一次</dd>` : ''}
          ${w.similarTo && w.similarTo.length ? `<dt>相近表达</dt><dd class="mono">${esc(w.similarTo.join('、'))}</dd>` : ''}
          ${w.scenario ? `<dt>使用场景</dt><dd>${esc(w.scenario)}</dd>` : ''}
          ${w.editLog ? `<dt>修改记录</dt><dd>${w.editLog.length} 次</dd>` : ''}
        </dl>
      </div>
      ${d.learnedDate ? `<div class="section-title">艾宾浩斯节点</div>
      <div class="table-wrap"><table class="t"><thead><tr><th>节点</th><th>到期日</th><th>完成日</th><th>状态</th></tr></thead><tbody>
        ${d.nodes.map((n) => `<tr><td>${C.nodeLabel(n.key)}</td><td>${n.due}</td><td>${n.doneDate || '—'}</td><td>${{ onTime: '按时完成', late: '逾期补做', declared: '用户声明已学', overdue: '<b style="color:var(--red)">逾期未做</b>', dueToday: '<b style="color:var(--blue)">今天到期</b>', upcoming: '未到期' }[n.state] || n.state}</td></tr>`).join('')}
      </tbody></table></div>` : ''}
      <div class="section-title">历史测试记录（点错可改自评，原始自评会保留）</div>
      ${d.reviews.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>日期</th><th>时间</th><th>节点</th><th>自评</th><th>主动回忆</th><th>口语输出</th><th>作答</th><th></th></tr></thead><tbody>
        ${d.reviews.slice().reverse().map((r) => `<tr><td>${r.date}</td><td class="faint">${esc((r.ts || '').slice(11, 19))}</td><td>${(r.coveredNodes && r.coveredNodes.length ? r.coveredNodes : [r.node]).map(C.nodeLabel).join(' + ')}${r.late ? ' <span class="flag">逾期</span>' : ''}</td><td>${ui.status(r.rating)}${ui.fixedFlag(r)}</td><td>${r.activeRecall ? '✓' : '—'}</td><td>${r.spokenOutput ? '✓' : '—'}</td><td class="faint">${esc(r.answer || '')}</td><td><button class="btn sm ghost" data-fix="${esc(r.id)}">改自评</button></td></tr>`).join('')}
      </tbody></table></div>` : '<div class="faint">还没有测试记录（状态为“未测”，不是“不会”）。</div>'}
    </div>`);
    const dm = ui.modal({ title: '词汇详情', body, wide: true, actions: [{ label: '修改内容', onClick: () => { setTimeout(() => editWord(id), 0); } }, { label: '关闭', cls: 'primary' }] });
    body.querySelectorAll('[data-fix]').forEach((b) => {
      b.onclick = () => { const rec = SL.store.state.reviews.find((x) => x.id === b.dataset.fix); if (rec) ui.editRating(rec, () => { dm.close(); SL.pages.wordDetail(id); }); };
    });
  };

  function editWord(id) {
    const w = SL.store.state.vocab.find((v) => v.id === id);
    const body = ui.h(`<div>
      <div class="msgbox info">可以修正拼写或补充例句。编号、批次和历史成绩不能修改；每次修改都会留下记录。</div>
      <div class="form-row"><div class="field"><label>分类</label><select class="input" id="e-cat">${C.CATEGORIES.map((c) => `<option value="${c.key}" ${w.category === c.key ? 'selected' : ''}>${c.name}</option>`).join('')}</select></div>
      <div class="field"><label>子类</label><select class="input" id="e-sub"></select></div></div>
      ${[['phrase', '英文搭配'], ['meaning', '中文含义'], ['example', '英文例句'], ['exampleZh', '中文翻译'], ['chinglish', '常见中式英语错误']].map(([k, l]) => `<div class="field" style="margin-top:10px"><label>${l}</label><input class="input" id="e-${k}" value="${esc(w[k] || '')}"></div>`).join('')}
    </div>`);
    const fill = () => { const c = body.querySelector('#e-cat').value; body.querySelector('#e-sub').innerHTML = '<option value="">—</option>' + C.cat(c).subs.map((s) => `<option ${s === w.subcategory ? 'selected' : ''}>${esc(s)}</option>`).join(''); };
    body.querySelector('#e-cat').onchange = fill; fill();
    ui.modal({ title: '修改 ' + id, body, actions: [{ label: '取消' }, { label: '保存', cls: 'violet', onClick: async () => {
      const fields = { category: body.querySelector('#e-cat').value, subcategory: body.querySelector('#e-sub').value };
      ['phrase', 'meaning', 'example', 'exampleZh', 'chinglish'].forEach((k) => { fields[k] = body.querySelector('#e-' + k).value.trim(); });
      if (!fields.meaning) throw new Error('中文含义不能为空');
      const ch = await SL.store.editVocab(id, fields);
      ui.toast(ch ? '已保存' : '没有改动', ch ? 'ok' : '');
    } }] });
  }

  // ---------- 学习成绩 ----------
  SL.pages.scores = {
    render(el, params) {
      const st = SL.store.state;
      const vmap = new Map(st.vocab.map((v) => [v.id, v]));
      const from = params.from || '', to = params.to || '', rating = params.rating || '', node = params.node || '';
      const list = st.reviews.filter((r) => (!from || r.date >= from) && (!to || r.date <= to) && (!rating || r.rating === rating)
        && (!node || (node === 'EXTRA' ? r.node === 'EXTRA' : (r.coveredNodes || [r.node]).includes(node)))).slice().reverse();
      const cnt = { fluent: 0, hesitant: 0, unknown: 0 };
      list.forEach((r) => cnt[r.rating]++);
      el.innerHTML = `
        <div class="grid g4" style="margin-bottom:16px">
          <div class="card metric accent-violet"><div class="label">成绩记录（筛选后）</div><div class="value">${list.length}<small> 条</small></div><div class="foot">总计 ${st.reviews.length} 条 · 点错可改自评</div></div>
          <div class="card metric accent-lime"><div class="label">熟练</div><div class="value">${cnt.fluent}</div><div class="foot">${U.pct(cnt.fluent, list.length)}</div></div>
          <div class="card metric accent-amber"><div class="label">犹豫</div><div class="value">${cnt.hesitant}</div><div class="foot">${U.pct(cnt.hesitant, list.length)}</div></div>
          <div class="card metric accent-red"><div class="label">不会</div><div class="value">${cnt.unknown}</div><div class="foot">${U.pct(cnt.unknown, list.length)}</div></div>
        </div>
        <div class="card">
          <div class="toolbar">
            <label class="faint">从</label><input class="input" type="date" id="s-from" value="${from}">
            <label class="faint">到</label><input class="input" type="date" id="s-to" value="${to}">
            <select class="input" id="s-rating"><option value="">全部自评</option>${C.RATINGS.map((r) => `<option value="${r}" ${rating === r ? 'selected' : ''}>${C.STATUS[r].label}</option>`).join('')}</select>
            <select class="input" id="s-node"><option value="">全部节点</option>${C.NODES.map((n) => `<option value="${n.key}" ${node === n.key ? 'selected' : ''}>${n.label}</option>`).join('')}<option value="EXTRA" ${node === 'EXTRA' ? 'selected' : ''}>强化/复盘</option></select>
            <span style="margin-left:auto"></span><button class="btn sm" id="csv">导出成绩 CSV</button>
          </div>
          ${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>日期</th><th>时间</th><th>词汇编号</th><th>英文搭配</th><th>所属批次</th><th>复习节点</th><th>掌握程度</th><th>主动回忆</th><th>口语输出</th><th></th></tr></thead><tbody>
          ${list.slice(0, 1000).map((r) => { const v = vmap.get(r.vocabId) || {}; return `<tr class="click" data-id="${esc(r.vocabId)}"><td class="nowrap">${r.date}</td><td class="faint">${esc((r.ts || '').slice(11, 19))}</td><td class="mono">${esc(r.vocabId)}</td><td class="phrase">${esc(v.phrase || '')}</td><td>${r.batchDate || '<span class="faint">练习</span>'}</td>
            <td>${(r.coveredNodes && r.coveredNodes.length ? r.coveredNodes : [r.node]).map(C.nodeLabel).join(' + ')}${r.late ? ' <span class="flag">逾期</span>' : ''}</td><td>${ui.status(r.rating)}${ui.fixedFlag(r)}</td><td>${r.activeRecall ? '✓' : '—'}</td><td>${r.spokenOutput ? '✓' : '—'}</td><td><button class="btn sm ghost" data-fix="${esc(r.id)}">改自评</button></td></tr>`; }).join('')}
          </tbody></table></div>${list.length > 1000 ? '<div class="faint">仅显示最近 1000 条，导出 CSV 可获得全部。</div>' : ''}` : '<div class="empty"><div class="big">📝</div>还没有成绩记录。</div>'}
        </div>`;
      const apply = () => {
        const p = {};
        [['from', '#s-from'], ['to', '#s-to'], ['rating', '#s-rating'], ['node', '#s-node']].forEach(([k, s]) => { const v = el.querySelector(s).value; if (v) p[k] = v; });
        SL.app.go('scores', p);
      };
      el.querySelectorAll('.toolbar input, .toolbar select').forEach((x) => { x.onchange = apply; });
      el.querySelectorAll('tr[data-id]').forEach((tr) => { tr.onclick = () => SL.pages.wordDetail(tr.dataset.id); });
      el.querySelectorAll('[data-fix]').forEach((b) => {
        b.onclick = (e) => { e.stopPropagation(); const rec = st.reviews.find((x) => x.id === b.dataset.fix); if (rec) ui.editRating(rec, () => SL.app.go('scores', params)); };
      });
      el.querySelector('#csv').onclick = () => U.download(`SpeakLab_学习成绩_${U.today()}.csv`, scoresCSV(list, vmap), 'text/csv;charset=utf-8');
    },
  };

  function scoresCSV(list, vmap) {
    return U.toCSV(list, [
      { label: '记录编号', key: 'id' }, { label: '日期', key: 'date' }, { label: '时间戳', key: 'ts' },
      { label: '词汇编号', key: 'vocabId' }, { label: '英文搭配', get: (r) => (vmap.get(r.vocabId) || {}).phrase },
      { label: '所属批次', get: (r) => r.batchDate || '额外练习' }, { label: '复习节点', get: (r) => (r.coveredNodes && r.coveredNodes.length ? r.coveredNodes : [r.node]).join('+') },
      { label: '逾期补做', get: (r) => (r.late ? '是' : '') }, { label: '掌握程度', get: (r) => C.STATUS[r.rating].label },
      { label: '完成主动回忆', get: (r) => (r.activeRecall ? '是' : '否') }, { label: '完成口语输出', get: (r) => (r.spokenOutput ? '是' : '否') },
      { label: '作答', key: 'answer' },
      { label: '最初自评（修改前）', get: (r) => (r.corrections && r.corrections.length ? C.STATUS[r.originalRating].label : '') },
    ]);
  }
  SL.pages.scoresCSV = scoresCSV;
})();
