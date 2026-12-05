/* 数据管理：备份、导入、校验、审计、扩展接口 */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  SL.pages.data = {
    render(el) {
      const s = SL.store;
      const st = s.state;
      const checks = SL.validate.integrityChecks(st, U.today(), s.meta);
      const bad = checks.filter((c) => !c.ok).length;
      el.innerHTML = `
        <div class="grid g3">
          <div class="card">
            <h3>导出备份</h3><div class="sub">数据只存在这台电脑的浏览器里。建议每周导出一次 JSON，放到 OneDrive / WPS 云盘。</div>
            <div class="tasks">
              <button class="btn primary" id="ex-json">⬇ 导出完整 JSON 备份</button>
              <button class="btn" id="ex-vocab">⬇ 导出 CSV 词库</button>
              <button class="btn" id="ex-scores">⬇ 导出 CSV 学习成绩</button>
            </div>
            <div class="faint" style="margin-top:10px;font-size:12px">上次导出：${s.meta.lastExportAt ? esc(s.meta.lastExportAt.slice(0, 16).replace('T', ' ')) : '从未'}</div>
          </div>
          <div class="card">
            <h3>导入</h3><div class="sub">所有导入都是“合并”：已存在的记录一律保留，不会被覆盖。导入前自动保存快照。</div>
            <div class="tasks">
              <button class="btn violet" id="im-batch">导入 / 补录批次（CSV、Excel、JSON 词表）</button>
              <input type="file" id="im-file" accept=".json" class="hidden">
              <button class="btn" id="im-json">从 JSON 备份合并恢复</button>
            </div>
          </div>
          <div class="card">
            <h3>存储状态</h3><div class="sub">IndexedDB · 数据库名 ${esc(s.dbName)}</div>
            <dl class="kv">
              <dt>词汇</dt><dd>${st.vocab.length}（正式 ${st.vocab.filter((v) => !v.practice).length}）</dd>
              <dt>批次</dt><dd>${st.batches.length}（待补录 ${st.batches.filter((b) => b.status === 'pending').length}）</dd>
              <dt>成绩记录</dt><dd>${st.reviews.length}（账本计数 ${s.meta.reviewsWritten || 0}）</dd>
              <dt>打卡记录</dt><dd>${st.checkins.length}</dd>
              <dt>口语记录</dt><dd>${st.speaking.length}</dd>
              <dt>持久化保护</dt><dd>${s.persisted ? '✓ 已开启（浏览器不会自动清理）' : '未开启（浏览器空间不足时可能清理，请务必定期备份）'}</dd>
              <dt>创建时间</dt><dd>${esc((s.meta.createdAt || '').slice(0, 10))}</dd>
            </dl>
            <div id="quota" class="faint" style="font-size:12px;margin-top:8px"></div>
          </div>
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-head"><div><h3>自动数据校验 ${bad ? `<span class="pill bad">${bad} 项异常</span>` : '<span class="pill ok">全部通过</span>'}</h3><div class="sub">每次打开本页时对全部原始记录重新检查</div></div></div>
          <ul class="checklist">${checks.map((c, i) => `<li><span>${c.ok ? '✅' : '❌'} ${i + 1}. ${esc(c.name)}</span><span class="r faint" style="font-weight:500;text-align:right;max-width:60%">${esc(c.detail)}</span></li>`).join('')}</ul>
        </div>

        ${(s.meta.appliedPacks || []).length ? `<div class="card" style="margin-top:16px"><h3>历史恢复记录</h3><div class="sub">只合并、不覆盖；应用前自动快照</div>
          <ul class="checklist">${s.meta.appliedPacks.map((id) => { const p = s.meta['pack:' + id] || {}; return `<li><span><b>${esc(p.title || id)}</b> <span class="faint">${esc((p.appliedAt || '').slice(0, 16).replace('T', ' '))}</span></span><span class="r faint" style="font-weight:500">新增词 ${p.added ? p.added.vocab : 0} · 批次档案 ${p.added ? p.added.batches : 0} · 已存在跳过 ${p.skipped ? p.skipped.vocab : 0}${p.conflicts && p.conflicts.length ? ' · 冲突 ' + p.conflicts.length : ''}</span></li>`; }).join('')}</ul></div>` : ''}
        <div class="grid g2" style="margin-top:16px">
          <div class="card"><h3>自动快照</h3><div class="sub">每次导入前自动保存，保留最近 15 个。可下载为 JSON 备份。</div><div id="snaps" class="faint">加载中…</div></div>
          <div class="card"><h3>操作审计日志</h3><div class="sub">导入、修改、打卡等操作的完整记录</div><div id="audit" class="faint">加载中…</div></div>
        </div>

        <div class="card" style="margin-top:16px">
          <h3>扩展接口（预留）</h3><div class="sub">未来的每日自动导入、ChatGPT 同步、AI 对话与口语评分都通过 <span class="mono">window.SpeakLab</span> 接入，不改动核心数据层。</div>
          <ul class="checklist">${SL.ext.list().map((x) => `<li><span><b>${esc(x.name)}</b> <span class="faint">${esc(x.desc)}</span></span><span class="r">${x.status === 'ready' ? '<span class="st st-fluent">可用</span>' : '<span class="st st-untested">预留</span>'}</span></li>`).join('')}</ul>
        </div>`;

      const $ = (q) => el.querySelector(q);
      $('#ex-json').onclick = async () => {
        U.download(`SpeakLab_备份_${U.today()}.json`, JSON.stringify(s.exportObject(), null, 1), 'application/json');
        await s.markExported();
        ui.toast('已导出备份', 'ok');
      };
      $('#ex-vocab').onclick = () => {
        const idx = s.index();
        U.download(`SpeakLab_词库_${U.today()}.csv`, SL.pages.vocabCSV(idx.words), 'text/csv;charset=utf-8');
      };
      $('#ex-scores').onclick = () => U.download(`SpeakLab_学习成绩_${U.today()}.csv`, SL.pages.scoresCSV(st.reviews, new Map(st.vocab.map((v) => [v.id, v]))), 'text/csv;charset=utf-8');
      $('#im-batch').onclick = () => SL.importer.open();
      $('#im-json').onclick = () => $('#im-file').click();
      $('#im-file').onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        e.target.value = '';
        let obj;
        try { obj = JSON.parse(await f.text()); } catch (err) { ui.toast('JSON 解析失败：' + err.message, 'bad', 6000); return; }
        const plan = SL.validate.planBackupMerge(st, obj, U.today());
        if (plan.errors.length) { ui.toast(plan.errors.join('\n'), 'bad', 8000); return; }
        ui.modal({ title: '合并恢复预览', body: `<div class="msgbox info">${plan.notes.map(esc).join('\n')}</div>
          ${plan.conflicts.length ? `<div class="msgbox warn">${plan.conflicts.slice(0, 50).map(esc).join('\n')}${plan.conflicts.length > 50 ? '\n…共 ' + plan.conflicts.length + ' 条' : ''}</div>` : ''}
          <div class="faint">已存在的记录不会被修改。合并前会自动保存当前数据快照。</div>`,
        actions: [{ label: '取消' }, { label: '确认合并', cls: 'violet', onClick: async () => { const n = await s.mergeBackup(plan); ui.toast(`已合并 ${n} 条记录`, 'ok'); } }] });
      };

      if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then((q) => { $('#quota').textContent = `已用 ${(q.usage / 1048576).toFixed(2)} MB / 可用约 ${(q.quota / 1073741824).toFixed(1)} GB`; }).catch(() => {});

      s.snapshots().then((list) => {
        $('#snaps').innerHTML = list.length ? `<ul class="checklist">${list.map((x) => `<li><span>${esc(x.ts.slice(0, 19).replace('T', ' '))} · ${esc(x.reason)} <span class="faint">(词 ${x.counts.vocab} / 成绩 ${x.counts.reviews})</span></span><span class="r"><button class="btn sm" data-snap="${x.seq}">下载</button></span></li>`).join('')}</ul>` : '暂无快照';
        $('#snaps').querySelectorAll('[data-snap]').forEach((b) => { b.onclick = () => { const x = list.find((y) => String(y.seq) === b.dataset.snap); U.download(`SpeakLab_快照_${x.ts.slice(0, 10)}_${x.seq}.json`, x.payload, 'application/json'); }; });
      });
      s.audit().then((list) => {
        const name = { 'seed-pending': '标记待补录批次', 'import-batch': '导入批次', 'add-word': '添加词汇', 'edit-word': '修改词汇', checkin: '确认打卡', 'merge-backup': '合并备份', 'recovery-pack': '历史恢复包', 'add-expression': '记录实战表达', 'resolve-expression': '整理实战表达' };
        $('#audit').innerHTML = list.length ? `<div class="table-wrap" style="max-height:300px"><table class="t"><tbody>${list.slice(0, 200).map((a) => `<tr><td class="nowrap faint">${esc(a.ts.slice(0, 16).replace('T', ' '))}</td><td>${esc(name[a.action] || a.action)}</td><td class="faint mono">${esc(JSON.stringify(a.detail).slice(0, 120))}</td></tr>`).join('')}</tbody></table></div>` : '暂无';
      });
    },
  };
})();
