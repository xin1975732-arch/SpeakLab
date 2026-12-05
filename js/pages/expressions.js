/* 实战表达：和同事沟通时“不知道怎么搭配”的句子 → 记录 → 整理出地道表达 → 进入复习 */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  // 内置职场句型骨架（学习素材，不是学习记录）
  const FRAMES = [
    ['Could you walk me through ...?', '能给我讲一下……吗？', 'Could you walk me through the assumptions behind this forecast?', '能给我讲一下这个预测背后的假设吗？'],
    ["I'd like to flag that ...", '我想提醒一下……', "I'd like to flag that freight costs are running 12% over budget.", '我想提醒一下，运费比预算高了 12%。'],
    ["Just to make sure we're on the same page, ...", '确认一下我们理解一致……', "Just to make sure we're on the same page, the deadline is Friday, right?", '确认一下我们理解一致，截止日期是周五，对吗？'],
    ['From a finance perspective, ...', '从财务角度看……', 'From a finance perspective, this deal only works if volume exceeds 10k units.', '从财务角度看，只有销量超过一万台这笔交易才划算。'],
    ['The main driver behind ... is ...', '……的主要驱动因素是……', 'The main driver behind the margin decline is higher component costs.', '毛利率下降的主要原因是元器件成本上升。'],
    ['Can we take this offline?', '这个我们会后单独聊？', 'This is getting detailed. Can we take this offline?', '这个讨论有点细了，我们会后单独聊吧？'],
    ["I'll circle back with you on ... by ...", '我会在……之前就……回复你', "I'll circle back with you on the cost breakdown by Wednesday.", '我会在周三前把成本拆分发给你。'],
    ['Would it be possible to ...?', '有没有可能……？', 'Would it be possible to get the sales data a day earlier this month?', '这个月销售数据有没有可能提前一天给我？'],
    ['I see your point, but ...', '我理解你的意思，但……', 'I see your point, but we need to consider the cash impact as well.', '我理解你的意思，但我们也要考虑对现金流的影响。'],
    ["What's the timeline for ...?", '……的时间安排是怎样的？', "What's the timeline for the new product launch?", '新产品上市的时间安排是怎样的？'],
    ['Let me double-check and get back to you.', '我核实一下再回复你。', "I'm not 100% sure about that number. Let me double-check and get back to you.", '这个数字我不完全确定，我核实一下再回复你。'],
    ['Could you clarify what you mean by ...?', '你说的……具体指什么？', 'Could you clarify what you mean by "one-off costs"?', '你说的“一次性费用”具体指什么？'],
    ["I'm not sure I follow. Could you rephrase that?", '我没太听懂，能换个说法吗？', "Sorry, I'm not sure I follow. Could you rephrase that?", '抱歉，我没太听懂，能换个说法吗？'],
    ['The numbers suggest that ...', '数据显示……', 'The numbers suggest that the promotion did not pay for itself.', '数据显示这次促销没有收回成本。'],
    ["Let's align on next steps.", '我们对齐一下下一步。', "Before we wrap up, let's align on next steps.", '结束前我们对齐一下下一步。'],
    ['Does that work for you?', '这样你看可以吗？', "I'll send the draft on Monday and we review it Tuesday. Does that work for you?", '我周一发初稿，周二一起过，这样你看可以吗？'],
  ];

  SL.pages.expressions = {
    render(el, params) {
      const st = SL.store.state;
      const idx = SL.store.index();
      const show = params.show || 'open';
      const all = (st.expressions || []).slice().sort((a, b) => (a.ts < b.ts ? 1 : -1));
      const open = all.filter((x) => x.status === 'open');
      const done = all.filter((x) => x.status === 'resolved');
      const list = show === 'open' ? open : done;
      const usedFrames = new Set(st.vocab.filter((v) => v.kind === 'conversation').map((v) => U.normPhrase(v.phrase)));

      el.innerHTML = `
        <div class="grid g3">
          <div class="card span2">
            <div class="card-head"><div><h3>记下一个卡壳的句子</h3><div class="sub">和同事聊天、开会时想说却不知道怎么搭配的话，当场用中文记下来。知道地道说法就一起填上，不知道可以先留空，之后再整理。</div></div></div>
            <div class="form-row">
              <div class="field"><label>场景（和谁 / 什么场合）</label><input class="input" id="x-scn" placeholder="例如：和采购开周会，讨论物料涨价"></div>
            </div>
            <div class="field" style="margin-top:10px"><label>我想表达的意思（中文）*</label><input class="input" id="x-intent" placeholder="例如：这个涨价会吃掉我们大部分利润"></div>
            <div class="field" style="margin-top:10px"><label>我当时是怎么说的（可选，用来对比中式英语）</label><input class="input" id="x-said" placeholder="例如：This price up will eat most our profit"></div>
            <details style="margin-top:12px"><summary>我已经知道地道说法（填了就直接进入学习）</summary>
              <div class="form-row" style="margin-top:10px">
                <div class="field"><label>地道表达 / 关键搭配</label><input class="input" id="x-better" placeholder="例如：eat into our margins"></div>
                <div class="field"><label>子类</label><select class="input" id="x-sub"><option value="">—</option>${C.cat('WORK').subs.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
              </div>
              <div class="field" style="margin-top:10px"><label>完整句子</label><input class="input" id="x-sent" placeholder="This price increase will eat into most of our margin."></div>
              <div class="field" style="margin-top:10px"><label>句子中文</label><input class="input" id="x-sentzh"></div>
            </details>
            <div class="form-row" style="margin-top:14px"><button class="btn violet" id="x-save">保存</button><span class="faint" style="font-size:12px">整理好的表达会出现在“今日学习 → 已入库但尚未学习的词”，工作日做 D0 后按艾宾浩斯复习。</span></div>
          </div>
          <div class="card">
            <h3>实战表达概况</h3>
            <dl class="kv" style="margin-top:10px">
              <dt>累计记录</dt><dd>${all.length} 条</dd>
              <dt>待整理</dt><dd>${open.length} 条</dd>
              <dt>已进入学习</dt><dd>${done.length} 条</dd>
              <dt>本周新增</dt><dd>${all.filter((x) => x.date >= U.weekStart(idx.today)).length} 条</dd>
            </dl>
            <div class="msgbox info" style="margin-top:12px">每天记 1 条就够。坚持下来，这里会变成只属于你工作场景的表达库。</div>
            <button class="btn" style="width:100%;margin-top:6px" id="x-copy" ${open.length ? '' : 'disabled'}>复制待整理句子，去问 AI</button>
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-head">
            <div class="seg"><button data-s="open" class="${show === 'open' ? 'on' : ''}">待整理 (${open.length})</button><button data-s="done" class="${show !== 'open' ? 'on' : ''}">已进入学习 (${done.length})</button></div>
          </div>
          ${list.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>日期</th><th>场景</th><th>我想表达</th><th>我当时说</th><th>${show === 'open' ? '' : '地道表达'}</th><th>${show === 'open' ? '' : '状态'}</th></tr></thead><tbody>
            ${list.map((x) => { const d = x.vocabId ? idx.map.get(x.vocabId) : null; return `<tr><td class="nowrap">${x.date}</td><td class="faint">${esc(x.scenario)}</td><td><b>${esc(x.intent)}</b></td><td class="faint">${esc(x.mySaid)}</td>
              <td>${show === 'open' ? `<button class="btn sm violet" data-res="${esc(x.id)}">填写地道表达</button>` : `<span class="phrase">${esc(x.better || '')}</span>`}</td>
              <td>${d ? (d.learnedDate ? ui.status(d.status) : '<span class="faint">待 D0</span>') : ''}</td></tr>`; }).join('')}
          </tbody></table></div>` : `<div class="empty"><div class="big">💬</div>${show === 'open' ? '没有待整理的句子' : '还没有整理好的表达'}</div>`}
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-head"><div><h3>职场句型骨架</h3><div class="sub">不知道句子怎么起头时，先套这些骨架。点“加入学习”就会作为实战表达进入复习。</div></div></div>
          <div class="table-wrap" style="max-height:420px"><table class="t"><thead><tr><th>句型</th><th>意思</th><th>例句</th><th></th></tr></thead><tbody>
            ${FRAMES.map((f, i) => `<tr><td class="phrase">${esc(f[0])}</td><td>${esc(f[1])}</td><td>${esc(f[2])}<div class="faint">${esc(f[3])}</div></td>
              <td>${usedFrames.has(U.normPhrase(f[0])) ? '<span class="st st-fluent">已加入</span>' : `<button class="btn sm" data-frame="${i}">加入学习</button>`}</td></tr>`).join('')}
          </tbody></table></div>
        </div>`;

      const $ = (q) => el.querySelector(q);
      el.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => SL.app.go('expressions', { show: b.dataset.s }); });
      $('#x-save').onclick = async () => {
        try {
          await SL.store.addExpression({
            scenario: $('#x-scn').value, intent: $('#x-intent').value, mySaid: $('#x-said').value,
            better: $('#x-better').value, subcategory: $('#x-sub').value, sentence: $('#x-sent').value, sentenceZh: $('#x-sentzh').value,
          });
          await markTask();
          ui.toast('已记录', 'ok');
        } catch (e) { ui.toast(e.message, 'bad', 5000); }
      };
      el.querySelectorAll('[data-res]').forEach((b) => { b.onclick = () => resolveDialog(b.dataset.res); });
      el.querySelectorAll('[data-frame]').forEach((b) => {
        b.onclick = async () => {
          const f = FRAMES[+b.dataset.frame];
          try {
            await SL.store.addExpression({ scenario: '内置句型骨架', intent: f[1], better: f[0], sentence: f[2], sentenceZh: f[3], source: 'builtin-frame', subcategory: 'Daily Communication' });
            ui.toast('已加入学习', 'ok');
          } catch (e) { ui.toast(e.message, 'bad'); }
        };
      });
      $('#x-copy').onclick = async () => {
        const txt = '我是在海外工作的财务人员（Finance BP 方向）。下面是我和同事沟通时想说、但不知道英文怎么搭配的话。请逐条给出：1) 地道的关键搭配；2) 一个完整的职场例句；3) 例句的中文翻译；4) 如果我写了当时的说法，指出其中的中式英语问题。\n\n'
          + open.map((x, i) => `${i + 1}. 场景：${x.scenario || '—'}\n   我想表达：${x.intent}${x.mySaid ? '\n   我当时说：' + x.mySaid : ''}`).join('\n');
        try { await navigator.clipboard.writeText(txt); ui.toast('已复制，可以粘贴给 ChatGPT 或 Claude', 'ok'); }
        catch (e) { ui.modal({ title: '复制下面的文字', body: `<textarea class="input" style="min-height:260px">${esc(txt)}</textarea>` }); }
      };
    },
  };

  async function markTask() {
    const t = U.today();
    const ck = SL.store.getCheckin(t);
    if (!(ck && ck.confirmed)) await SL.store.setTask('conv', true);
  }

  function resolveDialog(id) {
    const x = SL.store.state.expressions.find((y) => y.id === id);
    const body = ui.h(`<div>
      <div class="msgbox info">我想表达：<b>${esc(x.intent)}</b>${x.mySaid ? `\n我当时说：${esc(x.mySaid)}` : ''}${x.scenario ? `\n场景：${esc(x.scenario)}` : ''}</div>
      <div class="form-row"><div class="field"><label>地道表达 / 关键搭配 *</label><input class="input" id="r-better"></div>
      <div class="field"><label>分类</label><select class="input" id="r-cat">${C.CATEGORIES.map((c) => `<option value="${c.key}" ${c.key === 'WORK' ? 'selected' : ''}>${c.name}</option>`).join('')}</select></div>
      <div class="field"><label>子类</label><select class="input" id="r-sub"></select></div></div>
      <div class="field" style="margin-top:10px"><label>完整句子</label><input class="input" id="r-sent"></div>
      <div class="field" style="margin-top:10px"><label>句子中文</label><input class="input" id="r-sentzh"></div></div>`);
    const fill = () => { body.querySelector('#r-sub').innerHTML = '<option value="">—</option>' + C.cat(body.querySelector('#r-cat').value).subs.map((s) => `<option>${esc(s)}</option>`).join(''); };
    body.querySelector('#r-cat').onchange = fill; fill();
    ui.modal({ title: '整理成地道表达', body, actions: [{ label: '取消' }, { label: '保存并进入学习', cls: 'violet', onClick: async () => {
      await SL.store.resolveExpression(id, { better: body.querySelector('#r-better').value, category: body.querySelector('#r-cat').value, subcategory: body.querySelector('#r-sub').value, sentence: body.querySelector('#r-sent').value, sentenceZh: body.querySelector('#r-sentzh').value });
      ui.toast('已进入学习', 'ok');
    } }] });
  }
})();
