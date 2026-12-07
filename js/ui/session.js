/* SpeakLab — 主动回忆测试会话（D0 学习测试 / 到期复习 / 薄弱强化 / 累计复盘 共用）
 * 流程：中文提示 → 用户输入英文 → 展示标准答案、例句、翻译 → 用户自评 → 写入一条成绩记录。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  /**
   * items: [{ id, mode: 'D0'|'SRS'|'EXTRA', section?: string }]
   */
  function run(container, { title, items, onExit, sectionLabels }) {
    let i = 0;
    const results = [];
    let revealed = false;
    let keyHandler = null;

    function cleanup() { if (keyHandler) document.removeEventListener('keydown', keyHandler); keyHandler = null; }

    function render() {
      cleanup();
      if (i >= items.length) return finish();
      const it = items[i];
      const v = SL.store.state.vocab.find((x) => x.id === it.id);
      const d = SL.store.index().map.get(it.id);
      if (!v || !d) { i++; return render(); }
      // 同一会话中，已经没有到期节点的 SRS 词跳过（例如在另一个标签页已复习）
      if (it.mode === 'SRS' && !d.outstanding.length) { i++; return render(); }
      if (it.mode === 'D0' && d.learnedDate) { i++; return render(); }
      revealed = false;

      const nodeTxt = it.mode === 'D0' ? 'D0 学习当天' : it.mode === 'SRS' ? d.outstanding.map((n) => C.nodeLabel(n.key)).join(' + ') + (d.overdue ? ' · 逾期补做' : '') : (it.label || '强化 / 复盘');
      container.innerHTML = `
        <div class="study page-enter">
          <div class="study-top">
            <button class="btn sm ghost" data-exit>← 结束</button>
            <b>${esc(title)}</b>
            <div class="bar"><i style="width:${(100 * i / items.length).toFixed(1)}%"></i></div>
            <span class="muted nowrap">${i + 1} / ${items.length}</span>
          </div>
          ${results.length ? `<div class="lastfix faint">上一个：<b>${esc((SL.store.state.vocab.find((x) => x.id === results[results.length - 1].vocabId) || {}).phrase || '')}</b> ${ui.status(results[results.length - 1].rating)} <button class="btn sm ghost" data-lastfix>点错了？改一下</button></div>` : ''}
          <div class="flash">
            <div class="meta">
              ${ui.cat(v.category)}
              ${v.subcategory ? `<span class="pill">${esc(v.subcategory)}</span>` : ''}
              <span class="pill info">${esc(nodeTxt)}</span>
              ${it.section && sectionLabels ? `<span class="pill">${esc(sectionLabels[it.section] || '')}</span>` : ''}
              ${d.weak.inWeak ? `<span class="pill bad">薄弱词 · 错 ${d.weak.errors} 次</span>` : ''}
              <span class="faint mono" style="margin-left:auto">${esc(v.id)}</span>
            </div>
            <div class="hint">看中文，主动回忆英文搭配</div>
            <div class="prompt">${esc(v.meaning)}</div>
            <input class="input answer-input" id="ans" placeholder="输入你想到的英文搭配，回车提交" autocomplete="off" spellcheck="false">
            <div class="form-row" style="margin-top:12px" id="pre">
              <button class="btn primary" id="submit">提交答案 <span class="kbd">Enter</span></button>
              <button class="btn ghost" id="skip">想不起来，直接看答案</button>
            </div>
            <div id="reveal"></div>
          </div>
        </div>`;
      const ans = container.querySelector('#ans');
      ans.focus();
      container.querySelector('[data-exit]').onclick = () => finish(true);
      const lf = container.querySelector('[data-lastfix]');
      if (lf) lf.onclick = () => fixResult(results.length - 1, () => {
        const r = results[results.length - 1], st = lf.parentElement.querySelector('.st');
        if (st) st.outerHTML = ui.status(r.rating) + ui.fixedFlag(r);
      });
      const doReveal = (recalled) => {
        if (revealed) return;
        revealed = true;
        const a = ans.value.trim();
        ans.disabled = true;
        container.querySelector('#pre').classList.add('hidden');
        const same = a && U.normPhrase(a) === U.normPhrase(v.phrase);
        const box = container.querySelector('#reveal');
        box.innerHTML = `<div class="reveal">
            <div class="en">${esc(v.phrase)}</div>
            <div class="muted">${esc(v.meaning)}</div>
            ${v.example ? `<div class="ex">${esc(v.example)}</div>` : '<div class="ex faint">（无例句）</div>'}
            ${v.exampleZh ? `<div class="exzh">${esc(v.exampleZh)}</div>` : ''}
            ${v.chinglish ? `<div class="warnbox">⚠ 常见中式英语错误：${esc(v.chinglish)}</div>` : ''}
            <div class="yours">${recalled && a
              ? `你的答案：<b>${esc(a)}</b> — ${same ? '<span class="diff-ok">与标准答案一致</span>' : '<span class="diff-no">与标准答案不同，请如实自评</span>'}`
              : '<span class="faint">未作答（不计为主动回忆）</span>'}</div>
            <label class="check" style="margin-top:14px"><input type="checkbox" id="spoken"> 我已大声说出例句或用它造了一个句子（口语输出）</label>
            <div class="rate">
              <button class="r-fluent" data-r="fluent">熟练<small>脱口而出 · 按 1</small></button>
              <button class="r-hesitant" data-r="hesitant">犹豫<small>想了一会 / 不完整 · 按 2</small></button>
              <button class="r-unknown" data-r="unknown">不会<small>没想起来 · 按 3</small></button>
            </div>
          </div>`;
        box.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => rate(b.dataset.r, recalled && !!a, a); });
      };
      container.querySelector('#submit').onclick = () => doReveal(true);
      container.querySelector('#skip').onclick = () => doReveal(false);
      ans.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doReveal(true); } });

      let busy = false;
      async function rate(r, recalled, a) {
        if (busy) return; busy = true;
        try {
          const rec = await SL.store.recordReview({
            vocabId: v.id, node: it.mode, rating: r, answer: a, activeRecall: recalled,
            spokenOutput: container.querySelector('#spoken').checked, mode: it.section || it.mode,
          });
          results.push(rec);
          i++;
          render();
        } catch (e) { ui.toast(e.message, 'bad', 6000); busy = false; }
      }
      keyHandler = (e) => {
        if (!revealed) return;
        if (document.querySelector('.modal-back')) return;
        if (e.target && e.target.id === 'spoken') return;
        if (e.key === '1') rate('fluent', !!ans.value.trim(), ans.value.trim());
        if (e.key === '2') rate('hesitant', !!ans.value.trim(), ans.value.trim());
        if (e.key === '3') rate('unknown', !!ans.value.trim(), ans.value.trim());
        if (e.key === 's' || e.key === 'S') { const c = container.querySelector('#spoken'); if (c) c.checked = !c.checked; }
      };
      document.addEventListener('keydown', keyHandler);
    }

    // 修改本轮某条自评；成功后用最新记录替换 results 里的那条，再重绘
    function fixResult(k, redraw) {
      const cur = SL.store.state.reviews.find((x) => x.id === results[k].id) || results[k];
      ui.editRating(cur, (nr) => { results[k] = nr; redraw(); });
    }

    function finish(early) {
      cleanup();
      const n = results.length;
      const cnt = { fluent: 0, hesitant: 0, unknown: 0 };
      results.forEach((r) => cnt[r.rating]++);
      container.innerHTML = `
        <div class="study page-enter"><div class="flash" style="text-align:center">
          <div style="font-size:44px">${n ? '🎉' : '📭'}</div>
          <div class="prompt">${early ? '已结束本轮' : '本轮完成'}</div>
          <p class="muted">本轮真实记录 <b>${n}</b> 条成绩${early && i < items.length ? `，剩余 ${items.length - i} 个未做（仍保留在待办中）` : ''}。</p>
          <div class="grid g3" style="max-width:420px;margin:18px auto">
            <div><span class="st st-fluent">熟练 ${cnt.fluent}</span></div>
            <div><span class="st st-hesitant">犹豫 ${cnt.hesitant}</span></div>
            <div><span class="st st-unknown">不会 ${cnt.unknown}</span></div>
          </div>
          ${cnt.hesitant + cnt.unknown ? '<p class="faint">犹豫和不会的词已进入薄弱词库，明天会优先强化。</p>' : ''}
          ${n ? `<div class="table-wrap" style="max-width:560px;margin:14px auto;text-align:left"><table class="t"><thead><tr><th>英文搭配</th><th>自评</th><th></th></tr></thead><tbody>
            ${results.map((r, k) => `<tr><td class="phrase">${esc((SL.store.state.vocab.find((x) => x.id === r.vocabId) || {}).phrase || r.vocabId)}</td><td>${ui.status(r.rating)}${ui.fixedFlag(r)}</td><td><button class="btn sm ghost" data-fixk="${k}">改自评</button></td></tr>`).join('')}
          </tbody></table><div class="faint" style="font-size:12px;margin-top:4px">点错了可以直接改，原始自评会保留。</div></div>` : ''}
          <button class="btn primary lg" data-back>返回</button>
        </div></div>`;
      container.querySelector('[data-back]').onclick = () => onExit && onExit(results);
      container.querySelectorAll('[data-fixk]').forEach((b) => { b.onclick = () => fixResult(+b.dataset.fixk, () => finish(early)); });
    }

    render();
    return { stop: cleanup };
  }

  SL.session = { run };
})(typeof window !== 'undefined' ? window : globalThis);
