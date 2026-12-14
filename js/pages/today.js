/* 今日学习：新词学习（D0）、周末复盘、每日打卡清单 */
(function () {
  'use strict';
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  SL.pages.today = {
    render(el) {
      const st = SL.store.state;
      const idx = SL.store.index();
      const t = idx.today;
      const weekend = U.isWeekend(t);
      const batch = st.batches.find((b) => b.date === t);
      const todayWords = idx.official.filter((d) => d.word.batchDate === t);
      const unlearned = idx.official.filter((d) => !d.learnedDate);
      const unlearnedOld = unlearned.filter((d) => d.word.batchDate !== t);
      const todayRevs = st.reviews.filter((r) => r.date === t);
      const q = SL.engine.reviewQueue(idx);

      el.innerHTML = `
        <div class="grid g3">
          <div class="span2" id="learn"></div>
          <div id="checkin"></div>
        </div>`;

      // ---------- 学习区 ----------
      const L = el.querySelector('#learn');
      const ss = SL.sync ? SL.sync.status : null;
      const syncLine = ss ? `<div class="msgbox ${ss.state === 'offline' ? 'warn' : 'info'}" style="display:flex;align-items:center;gap:10px;margin:0 0 14px">📬 每日推送：${U.esc(ss.message || '尚未检查')}${ss.checkedAt ? `<span class="faint" style="font-size:12px">（${U.esc(ss.checkedAt.slice(11, 16))} 检查）</span>` : ''}<button class="btn sm" id="sync" style="margin-left:auto">立即检查</button></div>` : '';
      // 复习优先（Money 12-14）：到期复习、昨日 D+1、积压和薄弱词清完之前，新词 D0 先锁住
      const reviewLeft = q.yesterday.length + q.due.length + q.backlog.length + q.weak.length;
      const gate = reviewLeft > 0 && !SL.pages.today._skipGate;
      const gateBox = reviewLeft ? `<div class="msgbox ${gate ? 'warn' : 'info'}" style="display:flex;align-items:center;gap:10px;margin:0 0 14px">🔁 先复习，再学新词：还有 <b>${reviewLeft}</b> 个待复习${gate ? '' : '（已选择先学新词）'}。<span style="margin-left:auto"></span><button class="btn primary sm" data-go="review">去复习</button>${gate ? '<button class="link-btn" id="skipgate">今天先学新词</button>' : ''}</div>` : '';
      if (!weekend) {
        const learnedToday = todayWords.filter((d) => d.learnedDate).length;
        L.innerHTML = syncLine + gateBox + `
          <div class="card">
            <div class="card-head"><div><h3>今日新词 · ${t} 周${U.cnWeekday(t)}</h3>
              <div class="sub">先看卡片理解，再做 D0 主动回忆测试。只有完成 D0 测试才算“已学习”，复习从那天开始计算。</div></div>
              <div class="actions">${!batch || batch.status === 'pending' ? '<button class="btn violet" id="imp">导入今日批次</button>' : '<button class="btn sm" id="add1">补充单词</button>'}</div></div>
            ${!todayWords.length ? `<div class="empty"><div class="big">📥</div>今日批次还没有入库。<br>每个工作日早上的推送会在打开本页时自动入库；也可以手动粘贴 ${C.DAILY_NEW} 个搭配（Excel 复制即可）。<br><span class="faint">推送 ≠ 学习：导入后不会自动算作已学。</span></div>`
              : `<div class="form-row" style="margin-bottom:14px">
                  <span class="pill info">${todayWords.filter((d) => d.word.kind !== 'pattern').length} 个搭配${todayWords.some((d) => d.word.kind === 'pattern') ? ' + ' + todayWords.filter((d) => d.word.kind === 'pattern').length + ' 个对话句式' : ''}</span><span class="pill ${learnedToday === todayWords.length ? 'ok' : ''}">D0 已完成 ${learnedToday}</span>
                  <span style="margin-left:auto"></span>
                  <button class="btn" id="cards">① 浏览学习卡片</button>
                  <button class="btn primary" id="d0" ${learnedToday === todayWords.length || gate ? 'disabled' : ''}>② 开始 D0 主动回忆（${todayWords.length - learnedToday}）</button>
                </div>
                <div class="table-wrap" style="max-height:420px"><table class="t"><thead><tr><th>编号</th><th>分类</th><th>英文搭配</th><th>中文</th><th>状态</th></tr></thead><tbody>
                ${todayWords.map((d) => `<tr><td class="mono">${esc(d.id)}</td><td>${ui.cat(d.word.category, d.word.subcategory)}</td><td class="phrase">${d.word.kind === 'pattern' ? `<span class="flag info">句式${d.word.patternType ? '·' + esc(d.word.patternType) : ''}</span> ` : ''}${esc(d.word.phrase)}</td><td>${esc(d.word.meaning)}</td><td>${d.learnedDate ? ui.status(d.status) : '<span class="faint">待学习</span>'}</td></tr>`).join('')}
                </tbody></table></div>`}
          </div>
          ${unlearnedOld.length ? `<div class="card" style="margin-top:16px">
            <div class="card-head"><div><h3>已入库但尚未学习的词 · ${unlearnedOld.length} 个</h3><div class="sub">来自补录或以往批次。今天学习，就以今天作为实际学习日期。</div></div>
            <div class="actions"><button class="btn" id="d0old" ${gate ? 'disabled' : ''}>学习这些词</button></div></div>
            <div class="faint">${[...U.groupBy(unlearnedOld, (d) => d.word.batchDate)].map(([k, a]) => `${k}：${a.length} 个`).join(' · ')}</div>
          </div>` : ''}`;
      } else {
        const ws = U.weekStart(t);
        const weekWords = idx.official.filter((d) => d.learnedDate && d.learnedDate >= ws && d.learnedDate <= t);
        L.innerHTML = syncLine + `
          <div class="card">
            <div class="card-head"><div><h3>周末训练 · ${t} 周${U.cnWeekday(t)}</h3><div class="sub">周六、周日不新增词汇。只做复习、错项强化、累计复盘和模拟口语。到期复习不会被推迟。</div></div></div>
            <div class="grid g2">
              <div class="study-card"><h3>本周累计复盘</h3><div class="sub">本周（${U.shortDate(ws)} 起）实际学过的 ${weekWords.length} 个词，逐个主动回忆。</div>
                <button class="btn primary" id="weekly" ${weekWords.length ? '' : 'disabled'}>开始复盘（${weekWords.length}）</button></div>
              <div class="study-card"><h3>薄弱词强化</h3><div class="sub">今天需要强化 ${q.weak.length} 个；全部薄弱词 ${idx.official.filter((d) => d.weak.inWeak).length} 个。</div>
                <button class="btn" id="weak">去强化</button></div>
              <div class="study-card"><h3>到期复习</h3><div class="sub">昨日批次 ${q.yesterday.length}、今日到期 ${q.due.length}、积压 ${q.backlog.length}。</div>
                <button class="btn" id="due">去复习</button></div>
              <div class="study-card"><h3>模拟面试</h3><div class="sub">随机抽一道 Finance BP / 科技行业面试题，用英文回答 60–120 秒，然后记录。</div>
                <button class="btn" id="mock">抽一道题</button></div>
            </div>
          </div>`;
      }

      // ---------- 打卡区 ----------
      const K = el.querySelector('#checkin');
      const tasks = weekend ? C.WEEKEND_TASKS : C.WEEKDAY_TASKS;
      const ck = SL.store.getCheckin(t);
      const tdone = (k) => !!(ck && ck.tasks[k] && ck.tasks[k].done);
      const spokenToday = st.speaking.filter((s) => s.date === t);
      const ev = {
        new: `D0 测试 ${todayRevs.filter((r) => r.node === 'D0').length} 次`,
        due: `到期复习记录 ${todayRevs.filter((r) => r.node !== 'D0' && r.node !== C.EXTRA).length} 条`,
        recall: `主动回忆作答 ${todayRevs.filter((r) => r.activeRecall).length} 次`,
        shadow: '',
        speak: `口语记录 ${spokenToday.filter((s) => s.type === 'speaking').length} 条`,
        weekly: `复盘/强化记录 ${todayRevs.filter((r) => r.node === C.EXTRA).length} 条`,
        weak: `强化记录 ${todayRevs.filter((r) => r.node === C.EXTRA).length} 条`,
        interview: `模拟面试记录 ${spokenToday.filter((s) => s.type === 'interview').length} 条`,
        conv: weekend ? `本周记录 ${(st.expressions || []).filter((x) => x.date >= U.weekStart(t)).length} 条` : `今日记录 ${(st.expressions || []).filter((x) => x.date === t).length} 条`,
      };
      const valid = SL.engine.validCheckins(st);
      const total = valid.length;
      const strk = SL.engine.streak(valid, t);
      K.innerHTML = `
        <div class="card">
          <div class="card-head"><div><h3>${weekend ? '周末' : '工作日'}打卡清单</h3><div class="sub">勾选你实际完成的任务，再点确认。系统不会因为任务被推送就判定完成。</div></div></div>
          ${ck && ck.confirmed ? `<div class="checkin-ok">✓ ${t} 已打卡（${ck.doneTasks}/${ck.totalTasks} 项，确认时有 ${ck.reviewsAtConfirm} 条测试记录）</div>` : ''}
          <div class="tasks" style="margin-top:10px">
            ${tasks.map((k) => `<div class="task ${tdone(k.key) ? 'done' : ''}">
              <label class="check"><input type="checkbox" data-task="${k.key}" ${tdone(k.key) ? 'checked' : ''} ${ck && ck.confirmed ? 'disabled' : ''}> ${esc(k.label)}</label>
              <span class="evidence">${esc(ev[k.key] || '')}${k.speaking && !(ck && ck.confirmed) ? `<br><a href="javascript:void 0" data-speak="${k.speaking}">记录一次</a>` : ''}${k.key === 'conv' ? '<br><a href="#/expressions">去记录</a>' : ''}</span></div>`).join('')}
          </div>
          <div style="margin-top:14px">
            ${ck && ck.confirmed ? '' : `<button class="btn lime lg" style="width:100%" id="confirm" ${todayRevs.length ? '' : 'disabled'}>确认今日打卡</button>
            <div class="faint" style="font-size:12px;margin-top:6px">${todayRevs.length ? `今天已有 ${todayRevs.length} 条真实测试记录。` : '今天还没有测试记录：至少完成一次主动回忆测试后才能打卡。'}</div>`}
          </div>
          <div class="grid g2" style="margin-top:16px">
            <div><div class="faint">累计真实打卡</div><div style="font-size:24px;font-weight:800">${total} 天</div></div>
            <div><div class="faint">当前连续</div><div style="font-size:24px;font-weight:800">🔥 ${strk} 天</div></div>
          </div>
        </div>
        <div class="card" style="margin-top:16px">
          <h3>今日口语记录</h3>
          ${spokenToday.length ? `<ul class="checklist">${spokenToday.map((s) => `<li><span>${esc(C.SPEAKING_TYPES[s.type] || s.type)} · ${esc(s.topic || '')}</span><span class="r">${s.seconds}s</span></li>`).join('')}</ul>` : '<div class="faint">暂无</div>'}
          <button class="btn sm" style="margin-top:10px" data-speak="speaking">+ 记录口语输出</button>
        </div>`;

      // ---------- 事件 ----------
      const on = (sel, fn) => { const x = el.querySelector(sel); if (x) x.onclick = fn; };
      on('#imp', () => SL.importer.open({ date: t, title: '导入今日批次' }));
      on('#sync', async () => {
        const r = await SL.sync.check();
        if (r.imported.length) ui.toast(`已接收 ${r.imported.map((x) => x.date + '：' + x.count + ' 个').join('，')}`, 'ok', 6000);
        else ui.toast(SL.sync.status.message, '', 5000);
        SL.app.refresh();
      });
      on('#add1', () => SL.importer.addWord());
      on('#skipgate', () => { SL.pages.today._skipGate = true; SL.app.refresh(); });
      el.querySelectorAll('[data-go]').forEach((x) => x.addEventListener('click', () => SL.app.go(x.dataset.go)));
      on('#cards', () => showCards(todayWords));
      on('#d0', () => startSession(el, '今日新词 · D0 主动回忆', todayWords.filter((d) => !d.learnedDate).map((d) => ({ id: d.id, mode: 'D0' }))));
      on('#d0old', () => { showCards(unlearnedOld, () => startSession(el, '补学 · D0 主动回忆', unlearnedOld.map((d) => ({ id: d.id, mode: 'D0' })))); });
      on('#weekly', () => {
        const ws = U.weekStart(t);
        const items = idx.official.filter((d) => d.learnedDate && d.learnedDate >= ws).map((d) => ({ id: d.id, mode: 'EXTRA', section: 'weekly', label: '本周累计复盘' }));
        startSession(el, '本周累计复盘', items);
      });
      on('#weak', () => SL.app.go('weak'));
      on('#due', () => SL.app.go('review'));
      on('#mock', () => mockInterview());
      on('#confirm', async () => {
        if (!(await ui.confirm('确认今日打卡', `今天共有 ${todayRevs.length} 条真实测试记录。\n确认后今日清单将锁定，不能再修改。`))) return;
        try { await SL.store.confirmCheckin(); ui.toast('今日打卡成功 🎉', 'ok'); } catch (e) { ui.toast(e.message, 'bad', 5000); }
      });
      el.querySelectorAll('[data-task]').forEach((c) => {
        c.onchange = async () => { try { await SL.store.setTask(c.dataset.task, c.checked); } catch (e) { ui.toast(e.message, 'bad'); c.checked = !c.checked; } };
      });
      el.querySelectorAll('[data-speak]').forEach((a) => { a.onclick = () => logSpeaking(a.dataset.speak); });
    },
  };

  function startSession(el, title, items) {
    if (!items.length) { ui.toast('没有需要测试的词', 'warn'); return; }
    SL.app.inSession = true;
    el.innerHTML = '';
    SL.session.run(el, { title, items, onExit: () => { SL.app.inSession = false; SL.app.render(); } });
  }
  SL.pages.startSession = startSession;

  function showCards(list, then) {
    if (!list.length) return;
    let i = 0;
    const body = document.createElement('div');
    const draw = () => {
      const d = list[i], v = d.word;
      body.innerHTML = `<div class="study-card" style="min-height:240px">
          <div class="meta form-row" style="margin-bottom:10px">${ui.cat(v.category, '')}${v.subcategory ? `<span class="pill">${esc(v.subcategory)}</span>` : ''}<span class="faint mono" style="margin-left:auto">${esc(v.id)} · ${i + 1}/${list.length}</span></div>
          <div class="en">${esc(v.phrase)}</div><div class="muted" style="font-size:15px">${esc(v.meaning)}</div>
          <div style="margin-top:14px;font-size:15px">${esc(v.example || '')}</div><div class="muted">${esc(v.exampleZh || '')}</div>
          ${v.chinglish ? `<div class="msgbox warn" style="margin-top:12px">⚠ 常见中式英语错误：${esc(v.chinglish)}</div>` : ''}
        </div>
        <div class="form-row" style="margin-top:12px;justify-content:space-between"><button class="btn" id="pv" ${i ? '' : 'disabled'}>← 上一个</button><span class="faint">建议大声读出例句</span><button class="btn" id="nx" ${i < list.length - 1 ? '' : 'disabled'}>下一个 →</button></div>`;
      body.querySelector('#pv').onclick = () => { i--; draw(); };
      body.querySelector('#nx').onclick = () => { i++; draw(); };
    };
    draw();
    const keys = (e) => { if (e.key === 'ArrowRight' && i < list.length - 1) { i++; draw(); } if (e.key === 'ArrowLeft' && i) { i--; draw(); } };
    document.addEventListener('keydown', keys);
    ui.modal({ title: '学习卡片（← → 翻页）', body, onClose: () => document.removeEventListener('keydown', keys),
      actions: [{ label: '关闭' }].concat(then ? [{ label: '看完了，开始 D0 测试', cls: 'primary', onClick: () => { setTimeout(then, 0); } }] : []) });
  }

  function logSpeaking(type, topic) {
    const body = SL.ui.h(`<div>
      <div class="form-row">
        <div class="field"><label>类型</label><select class="input" id="sp-type">${Object.entries(C.SPEAKING_TYPES).map(([k, v]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="field"><label>时长（秒）</label><input class="input" type="number" id="sp-sec" min="10" max="3600" value="75"></div>
      </div>
      <div class="field" style="margin-top:10px"><label>主题</label><input class="input" id="sp-topic" value="${esc(topic || '')}" placeholder="例如：解释本月毛利率下降的原因"></div>
      <div class="field" style="margin-top:10px"><label>备注 / 用到的搭配 / 自我纠错</label><textarea class="input" id="sp-note" style="min-height:80px;font-family:inherit"></textarea></div>
      <div class="faint" style="margin-top:8px;font-size:12px">只记录你真的说过的。记录后对应任务会自动勾选。</div></div>`);
    ui.modal({ title: '记录口语训练', body, actions: [{ label: '取消' }, { label: '保存记录', cls: 'violet', onClick: async () => {
      const sec = +body.querySelector('#sp-sec').value;
      if (!(sec >= 10)) throw new Error('时长至少 10 秒');
      const tp = body.querySelector('#sp-type').value;
      await SL.store.addSpeaking({ type: tp, seconds: sec, topic: body.querySelector('#sp-topic').value, note: body.querySelector('#sp-note').value });
      const taskKey = tp === 'interview' ? 'interview' : tp === 'shadow' ? 'shadow' : 'speak';
      const tasks = U.isWeekend(U.today()) ? C.WEEKEND_TASKS : C.WEEKDAY_TASKS;
      const ck = SL.store.getCheckin(U.today());
      if (tasks.some((k) => k.key === taskKey) && !(ck && ck.confirmed)) await SL.store.setTask(taskKey, true, sec + 's');
      SL.ui.toast('已记录', 'ok');
    } }] });
  }
  SL.pages.logSpeaking = logSpeaking;

  function mockInterview() {
    const p = C.INTERVIEW_PROMPTS[Math.floor(Math.random() * C.INTERVIEW_PROMPTS.length)];
    ui.modal({ title: '模拟面试', body: `<div class="study-card"><div class="faint">请用英文回答，建议 60–120 秒，尽量用上本周的搭配。</div><div class="en" style="font-size:19px;margin-top:10px">${esc(p)}</div></div>`,
      actions: [{ label: '换一题', close: false, onClick: (close) => { close(); mockInterview(); return false; } }, { label: '我答完了，记录', cls: 'violet', onClick: () => { setTimeout(() => logSpeaking('interview', p), 0); } }] });
  }
})();
