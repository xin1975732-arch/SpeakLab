/* SpeakLab — 批次导入 / 补录 弹窗 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  const TEMPLATE_HEADERS = ['id', 'category', 'subcategory', 'phrase', 'meaning', 'example', 'exampleZh', 'chinglish'];

  function templateCSV() {
    const rows = []; // 只有表头，避免示例行被误导入
    return U.toCSV(rows, TEMPLATE_HEADERS.map((k) => ({ key: k, label: k })));
  }

  function open(opts) {
    opts = opts || {};
    const today = U.today();
    const pending = SL.store.state.batches.filter((b) => b.status === 'pending').sort((a, b) => (a.date < b.date ? -1 : 1));
    const body = ui.h(`<div>
      <div class="msgbox info">每个工作日一个批次（标准 ${C.DAILY_NEW} 个搭配）。支持：从 Excel 直接复制粘贴（带表头）、CSV、JSON 数组。
表头可以用中文或英文：编号/id、分类/category、子类/subcategory、英文搭配/phrase、中文含义/meaning、英文例句/example、中文翻译/exampleZh、常见中式英语错误/chinglish。</div>
      <div class="form-row">
        <div class="field"><label>批次日期（只能是工作日，不能是未来）</label><input class="input" type="date" id="im-date" value="${esc(opts.date || (U.isWeekend(today) ? (pending[pending.length - 1] || {}).date || '' : today))}" max="${today}"></div>
        <div class="field"><label>待补录批次</label><select class="input" id="im-pending"><option value="">— 选择一个待补录日期 —</option>${pending.map((b) => `<option value="${b.date}">${b.date} 周${U.cnWeekday(b.date)}</option>`).join('')}</select></div>
        <div class="field"><label>默认分类（行内没写分类时使用）</label><select class="input" id="im-cat"><option value="">不设默认</option>${C.CATEGORIES.map((c) => `<option value="${c.key}">${c.name}</option>`).join('')}</select></div>
      </div>
      <div class="form-row" style="margin-top:10px">
        <div class="field"><label>实际学习日期（可选，仅补录时使用）</label><input class="input" type="date" id="im-learned" max="${today}"></div>
        <div class="field" style="flex:2"><label>&nbsp;</label><div class="faint" style="font-size:12px">只有你确实在那天学过这批词，才填写。系统会标注为“用户声明”，并按这个日期排复习；没有测试成绩前状态仍为“未测”。不确定就留空，系统不会假定你已学习。</div></div>
      </div>
      <div class="form-row" style="margin-top:10px">
        <label class="check"><input type="checkbox" id="im-practice"> 额外练习（如 11/25 前的 5 个示范搭配）：不计入正式批次和统计</label>
        <span style="margin-left:auto"></span>
        <input type="file" id="im-file" accept=".csv,.tsv,.txt,.json" class="hidden">
        <button class="btn sm" id="im-pick">从文件读取…</button>
        <button class="btn sm" id="im-tpl">下载 CSV 模板</button>
      </div>
      <div class="field" style="margin-top:10px"><textarea class="input" id="im-text" placeholder="在这里粘贴批次内容（第一行是表头）"></textarea></div>
      <div id="im-preview"></div>
    </div>`);
    const $ = (s) => body.querySelector(s);
    $('#im-pending').onchange = (e) => { if (e.target.value) $('#im-date').value = e.target.value; };
    $('#im-pick').onclick = () => $('#im-file').click();
    $('#im-file').onchange = async (e) => { const f = e.target.files[0]; if (f) $('#im-text').value = await f.text(); };
    $('#im-tpl').onclick = () => U.download('SpeakLab_批次导入模板.csv', templateCSV(), 'text/csv;charset=utf-8');
    $('#im-practice').onchange = (e) => { $('#im-date').disabled = e.target.checked; $('#im-pending').disabled = e.target.checked; };

    let plan = null;
    function preview() {
      const parsed = SL.validate.parseItemsText($('#im-text').value);
      const box = $('#im-preview');
      if (parsed.error) { box.innerHTML = `<div class="msgbox bad">${esc(parsed.error)}</div>`; plan = null; return null; }
      plan = SL.validate.planBatchImport(SL.store.state, {
        date: $('#im-date').value, items: parsed.items, practice: $('#im-practice').checked,
        declaredLearnedDate: $('#im-learned').value || null, defaultCategory: $('#im-cat').value || null, today,
      });
      const okN = plan.toAdd.length;
      box.innerHTML = `
        ${plan.errors.length ? `<div class="msgbox bad">${plan.errors.map(esc).join('\n')}</div>` : ''}
        ${plan.warnings.length ? `<div class="msgbox warn">${plan.warnings.map(esc).join('\n')}</div>` : ''}
        ${!plan.errors.length && okN ? `<div class="msgbox ok">可以导入 ${okN} 个词${plan.existingBatch && plan.existingBatch.status === 'pending' ? '（填补待补录批次 ' + plan.existingBatch.date + '）' : ''}。导入前会自动创建数据快照。</div>` : ''}
        <div class="table-wrap" style="max-height:300px;margin-top:8px"><table class="t"><thead><tr><th>#</th><th>结果</th><th>编号</th><th>分类</th><th>英文搭配</th><th>中文含义</th><th>例句</th><th>问题</th></tr></thead><tbody>
        ${plan.rows.map((r) => `<tr><td>${r.line}</td><td>${r.errors.length ? '<span class="st st-unknown">跳过</span>' : '<span class="st st-fluent">导入</span>'}</td>
          <td class="mono">${esc(r.vocab ? r.vocab.id : r.raw.id || '')}</td><td>${r.vocab ? ui.cat(r.vocab.category, r.vocab.subcategory) : esc(r.raw.category || '')}</td>
          <td class="phrase">${esc(r.raw.phrase || '')}</td><td>${esc(r.raw.meaning || '')}</td><td class="faint">${esc((r.raw.example || '').slice(0, 60))}</td>
          <td>${r.errors.concat(r.warnings).map((x) => `<div class="${r.errors.includes(x) ? '' : 'faint'}">${esc(x)}</div>`).join('')}</td></tr>`).join('')}
        </tbody></table></div>`;
      return plan;
    }

    const m = ui.modal({
      title: opts.title || '导入 / 补录批次', body, wide: true,
      actions: [
        { label: '取消' },
        { label: '预览检查', cls: '', close: false, onClick: () => { preview(); return false; } },
        {
          label: '确认导入', cls: 'violet', close: false, onClick: async (close) => {
            const p = preview();
            if (!p) return false;
            if (p.errors.length || !p.toAdd.length) { ui.toast('请先解决红色错误', 'bad'); return false; }
            await SL.store.importBatch(p);
            ui.toast(`已导入 ${p.toAdd.length} 个词`, 'ok');
            close();
            if (opts.onDone) opts.onDone();
            return false;
          },
        },
      ],
    });
    return m;
  }

  // 单个词添加
  function addWord(onDone, presetDate) {
    const today = U.today();
    const body = ui.h(`<div>
      <div class="form-row">
        <div class="field"><label>批次日期</label><input class="input" type="date" id="aw-date" max="${today}" value="${presetDate || (U.isWeekend(today) ? '' : today)}"></div>
        <div class="field"><label>分类</label><select class="input" id="aw-cat">${C.CATEGORIES.map((c) => `<option value="${c.key}">${c.name}</option>`).join('')}</select></div>
        <div class="field"><label>子类</label><select class="input" id="aw-sub"></select></div>
      </div>
      <div class="form-row" style="margin-top:10px">
        <div class="field"><label>英文搭配 *</label><input class="input" id="aw-phrase"></div>
        <div class="field"><label>中文含义 *</label><input class="input" id="aw-meaning"></div>
      </div>
      <div class="field" style="margin-top:10px"><label>英文例句</label><input class="input" id="aw-ex"></div>
      <div class="field" style="margin-top:10px"><label>中文翻译</label><input class="input" id="aw-exzh"></div>
      <div class="field" style="margin-top:10px"><label>常见中式英语错误（可选）</label><input class="input" id="aw-ch"></div>
      <div class="form-row" style="margin-top:12px"><label class="check"><input type="checkbox" id="aw-practice"> 额外练习（不计入正式统计）</label></div>
    </div>`);
    const $ = (s) => body.querySelector(s);
    const fillSubs = () => { $('#aw-sub').innerHTML = '<option value="">—</option>' + C.cat($('#aw-cat').value).subs.map((s) => `<option>${esc(s)}</option>`).join(''); };
    $('#aw-cat').onchange = fillSubs; fillSubs();
    ui.modal({
      title: '添加词汇', body,
      actions: [{ label: '取消' }, {
        label: '保存', cls: 'violet', onClick: async () => {
          const it = { batchDate: $('#aw-date').value, category: $('#aw-cat').value, subcategory: $('#aw-sub').value, phrase: $('#aw-phrase').value, meaning: $('#aw-meaning').value, example: $('#aw-ex').value, exampleZh: $('#aw-exzh').value, chinglish: $('#aw-ch').value, practice: $('#aw-practice').checked };
          const r = SL.validate.planSingleAdd(SL.store.state, it, today);
          if (r.errors.length) throw new Error(r.errors.join('\n'));
          await SL.store.addSingle(r.vocab);
          ui.toast('已添加 ' + r.vocab.id, 'ok');
          if (onDone) onDone();
        },
      }],
    });
  }

  SL.importer = { open, addWord, templateCSV };
})(typeof window !== 'undefined' ? window : globalThis);
