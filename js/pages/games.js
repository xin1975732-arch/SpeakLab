/* SpeakLab — 趣味练习：连连看 / 限时抢答 / 句子填空
 * 游戏是“认读 + 半回忆”练习，答对不会把词标成“熟练”（那需要主动回忆测试）。
 * 答错的词：如果已经学过（有 D0），在结束页可一键记入复习记录（强化，评为“犹豫”），进入薄弱词库。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, C = SL.C, ui = SL.ui, esc = U.esc;

  const GAMES = [
    { key: 'match', ico: '🧩', name: '连连看', desc: '英文和中文配对，越快越好，配错会扣时间。' },
    { key: 'speed', ico: '⚡', name: '60 秒抢答', desc: '看中文选英文，连对有连击加分。' },
    { key: 'cloze', ico: '✍️', name: '句子填空', desc: '例句里挖掉一个搭配，从 4 个里选对的。' },
  ];
  const POOLS = [
    { key: 'learned', name: '已学过的词' },
    { key: 'weak', name: '薄弱词' },
    { key: 'recent', name: '最近 7 天入库' },
    { key: 'all', name: '全部词库' },
  ];

  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const uniqByPhrase = (ds) => { const seen = new Set(); return ds.filter((d) => { const k = U.normPhrase(d.word.phrase); if (seen.has(k)) return false; seen.add(k); return true; }); };

  function pool(key) {
    const idx = SL.store.index();
    const today = U.today();
    let ds = idx.words.filter((d) => d.word.phrase && d.word.meaning);
    if (key === 'learned') ds = ds.filter((d) => d.learnedDate);
    else if (key === 'weak') ds = ds.filter((d) => d.weak.inWeak);
    else if (key === 'recent') ds = ds.filter((d) => (d.word.batchDate || (d.word.createdAt || '').slice(0, 10)) >= U.addDays(today, -7));
    return uniqByPhrase(ds);
  }
  const allPool = () => uniqByPhrase(SL.store.index().words.filter((d) => d.word.phrase && d.word.meaning));

  // 例句里挖空：先找整个搭配，再找搭配里最长的实词
  function makeCloze(w) {
    const ex = w.example || '';
    if (!ex) return null;
    const phrase = w.phrase.replace(/\.\.\.|…|\bsomething\b|\bsomeone\b|\bsth\b|\bsb\b/gi, '').replace(/[?.!]$/, '').trim();
    const low = ex.toLowerCase();
    const p = phrase.toLowerCase();
    let i = low.indexOf(p);
    if (i >= 0) return { before: ex.slice(0, i), after: ex.slice(i + p.length), answer: ex.slice(i, i + p.length) };
    // 动词变形：只匹配第一个词的词干 + 其余部分
    const parts = p.split(/\s+/);
    if (parts.length >= 2) {
      const stem = parts[0].replace(/e$/, '').slice(0, Math.max(3, parts[0].length - 2));
      const re = new RegExp('\\b' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\w*\\s+' + parts.slice(1).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'i');
      const m = ex.match(re);
      if (m) return { before: ex.slice(0, m.index), after: ex.slice(m.index + m[0].length), answer: m[0] };
    }
    // 退一步：只挖掉搭配里的动词（第一个词）
    const v = parts[0].replace(/e$/, '');
    if (v.length >= 3 && !/^(be|get|go|do|have|make|take|give|put|set)$/.test(parts[0])) {
      const m = ex.match(new RegExp('\\b' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\w*', 'i'));
      if (m) return { before: ex.slice(0, m.index), after: ex.slice(m.index + m[0].length), answer: m[0], partial: true };
    }
    return null;
  }

  function options(correct, n) {
    const others = shuffle(allPool().filter((d) => d.id !== correct.id && U.normPhrase(d.word.phrase) !== U.normPhrase(correct.word.phrase)));
    // 优先同类别的干扰项，更有挑战
    const same = others.filter((d) => d.word.category === correct.word.category);
    const picks = same.slice(0, n - 1);
    for (const d of others) { if (picks.length >= n - 1) break; if (!picks.includes(d)) picks.push(d); }
    return shuffle([correct].concat(picks));
  }

  function bestKey(game, poolKey) { return 'gameBest_' + game + '_' + poolKey; }
  function getBest(game, poolKey) { return SL.store.meta[bestKey(game, poolKey)] || null; }
  async function saveBest(game, poolKey, score, better) {
    const old = getBest(game, poolKey);
    if (old == null || better(score, old)) { await SL.store.setMeta({ [bestKey(game, poolKey)]: score }); return true; }
    return false;
  }

  // ---------- 入口 ----------
  SL.pages.games = {
    render(el, params) {
      const poolKey = params.pool || 'learned';
      const counts = Object.fromEntries(POOLS.map((p) => [p.key, pool(p.key).length]));
      const n = counts[poolKey];
      el.innerHTML = `
        <div class="msgbox info">玩着复习。游戏是“认出来”，不等于“说得出”，所以<b>答对不会把词标成熟练</b>；答错的已学词可以在结束时记入复习记录，明天优先强化。</div>
        <div class="toolbar" style="margin:14px 0">
          <span class="faint">练哪些词：</span>
          ${POOLS.map((p) => `<button class="btn sm ${p.key === poolKey ? 'primary' : 'ghost'}" data-pool="${p.key}">${p.name} <span class="faint">${counts[p.key]}</span></button>`).join('')}
        </div>
        ${n < 4 ? `<div class="empty"><div class="big">🎮</div>这个范围只有 ${n} 个词，至少要 4 个才能玩。${poolKey === 'learned' ? '先去“今日学习”做 D0，或者换成“全部词库”。' : '换一个范围试试。'}</div>` : `
        <div class="grid g3 games">${GAMES.map((g) => {
          const b = getBest(g.key, poolKey);
          const bestTxt = b == null ? '还没有记录' : g.key === 'match' ? '最快 ' + b.toFixed(1) + ' 秒' : '最高 ' + b + ' 分';
          return `<button class="card game-card" data-game="${g.key}"><div class="game-ico">${g.ico}</div><div class="game-name">${g.name}</div><div class="faint">${g.desc}</div><div class="game-best">🏆 ${bestTxt}</div></button>`;
        }).join('')}</div>`}`;
      el.querySelectorAll('[data-pool]').forEach((b) => { b.onclick = () => SL.app.go('games', { pool: b.dataset.pool }); });
      el.querySelectorAll('[data-game]').forEach((b) => { b.onclick = () => start(el, b.dataset.game, poolKey); });
      if (params.play && n >= 4) start(el, params.play, poolKey);
    },
  };

  function start(el, game, poolKey) {
    SL.app.inSession = true;
    const ds = pool(poolKey);
    const back = () => { SL.app.inSession = false; SL.app.go('games', { pool: poolKey }); SL.app.render(); };
    if (game === 'match') return playMatch(el, ds, poolKey, back);
    if (game === 'speed') return playSpeed(el, ds, poolKey, back);
    if (game === 'cloze') return playCloze(el, ds, poolKey, back);
  }

  function header(title, right) {
    return `<div class="study-top"><button class="btn sm ghost" data-quit>← 退出</button><b>${title}</b><span style="margin-left:auto" class="game-hud">${right || ''}</span></div>`;
  }

  // ---------- 结束页 ----------
  function finish(el, { title, scoreLine, newBest, wrong, game, poolKey, back, again }) {
    const learnedWrong = wrong.filter((d) => d.learnedDate);
    el.innerHTML = `<div class="study page-enter"><div class="flash" style="text-align:center">
      <div style="font-size:52px" class="pop">${newBest ? '🏆' : wrong.length ? '💪' : '🎉'}</div>
      <div class="prompt">${esc(title)}</div>
      <p style="font-size:18px">${scoreLine}${newBest ? ' <span class="pill ok">新纪录！</span>' : ''}</p>
      ${wrong.length ? `<div class="table-wrap" style="max-width:620px;margin:12px auto;text-align:left"><table class="t"><thead><tr><th>答错的</th><th>中文</th><th></th></tr></thead><tbody>
        ${wrong.map((d) => `<tr><td class="phrase">${esc(d.word.phrase)}</td><td>${esc(d.word.meaning)}</td><td class="faint">${d.learnedDate ? '已学' : '未学'}</td></tr>`).join('')}
      </tbody></table></div>
      ${learnedWrong.length ? `<label class="check" style="justify-content:center"><input type="checkbox" id="g-rec" checked> 把 ${learnedWrong.length} 个已学词记入复习记录（强化 · 犹豫），明天优先复习</label>` : ''}` : '<p class="muted">全对！</p>'}
      <div class="form-row" style="justify-content:center;margin-top:16px"><button class="btn primary lg" data-again>再来一局</button><button class="btn lg" data-back>返回</button></div>
    </div></div>`;
    const commit = async () => {
      const box = el.querySelector('#g-rec');
      if (!box || !box.checked) return;
      box.checked = false; box.disabled = true;
      let n = 0;
      for (const d of learnedWrong) {
        try { await SL.store.recordReview({ vocabId: d.id, node: 'EXTRA', rating: 'hesitant', mode: 'game-' + game, answer: '' }); n++; } catch (e) { /* 忽略单个失败 */ }
      }
      if (n) ui.toast('已记入 ' + n + ' 条强化记录', 'ok');
    };
    el.querySelector('[data-back]').onclick = async () => { await commit(); back(); };
    el.querySelector('[data-again]').onclick = async () => { await commit(); again(); };
  }

  // ---------- 连连看 ----------
  function playMatch(el, ds, poolKey, back) {
    const N = Math.min(6, ds.length);
    const set = shuffle(ds).slice(0, N);
    const cards = shuffle(set.map((d) => ({ id: d.id, side: 'en', text: d.word.phrase })).concat(set.map((d) => ({ id: d.id, side: 'zh', text: d.word.meaning }))));
    const t0 = Date.now(); let penalty = 0, matched = 0, sel = null, timer = null;
    const wrongIds = new Set();
    el.innerHTML = `<div class="study page-enter">${header('🧩 连连看', '<span id="g-time">0.0</span> 秒')}
      <div class="match-grid">${cards.map((c, i) => `<button class="match-card ${c.side}" data-i="${i}">${esc(c.text)}</button>`).join('')}</div>
      <div class="faint" style="text-align:center;margin-top:10px">点一个英文，再点对应的中文。配错 +3 秒。</div></div>`;
    const tEl = el.querySelector('#g-time');
    timer = setInterval(() => { tEl.textContent = ((Date.now() - t0) / 1000 + penalty).toFixed(1); }, 100);
    const stop = () => { clearInterval(timer); };
    el.querySelector('[data-quit]').onclick = () => { stop(); back(); };
    el.querySelectorAll('.match-card').forEach((b) => {
      b.onclick = async () => {
        const c = cards[+b.dataset.i];
        if (b.classList.contains('done')) return;
        if (!sel) { sel = b; b.classList.add('sel'); return; }
        if (sel === b) { b.classList.remove('sel'); sel = null; return; }
        const a = cards[+sel.dataset.i];
        if (a.side !== c.side && a.id === c.id) {
          [sel, b].forEach((x) => { x.classList.remove('sel'); x.classList.add('done', 'pop'); });
          matched++; sel = null;
          if (matched === N) {
            stop();
            const secs = Math.round(((Date.now() - t0) / 1000 + penalty) * 10) / 10;
            const nb = await saveBest('match', poolKey, secs, (s, o) => s < o);
            setTimeout(() => finish(el, { title: '全部配对完成', scoreLine: `用时 <b>${secs}</b> 秒${penalty ? `（含配错罚时 ${penalty} 秒）` : ''}`, newBest: nb, wrong: set.filter((d) => wrongIds.has(d.id)), game: 'match', poolKey, back, again: () => playMatch(el, ds, poolKey, back) }), 350);
          }
        } else {
          penalty += 3;
          if (a.side !== c.side) { wrongIds.add(a.id); wrongIds.add(c.id); }
          [sel, b].forEach((x) => { x.classList.remove('sel'); x.classList.add('shake'); setTimeout(() => x.classList.remove('shake'), 400); });
          sel = null;
        }
      };
    });
  }

  // ---------- 60 秒抢答 ----------
  function playSpeed(el, ds, poolKey, back) {
    const LIMIT = SL.games.speedLimit || 60;
    let order = shuffle(ds), k = 0, score = 0, combo = 0, bestCombo = 0, right = 0, total = 0, left = LIMIT, timer = null, locked = false;
    const wrong = new Map();
    const t0 = Date.now();
    el.innerHTML = `<div class="study page-enter">${header('⚡ 60 秒抢答', '⏱ <span id="g-left">60</span>　⭐ <span id="g-score">0</span>　<span id="g-combo"></span>')}
      <div class="bar" style="margin:0 0 14px"><i id="g-bar" style="width:100%"></i></div><div id="g-q"></div></div>`;
    const q = el.querySelector('#g-q');
    const stop = () => clearInterval(timer);
    el.querySelector('[data-quit]').onclick = () => { stop(); back(); };
    timer = setInterval(() => {
      left = Math.max(0, LIMIT - (Date.now() - t0) / 1000);
      el.querySelector('#g-left').textContent = Math.ceil(left);
      el.querySelector('#g-bar').style.width = (100 * left / LIMIT) + '%';
      if (left <= 0) end();
    }, 100);
    async function end() {
      stop();
      const nb = await saveBest('speed', poolKey, score, (s, o) => s > o);
      finish(el, { title: '时间到！', scoreLine: `得分 <b>${score}</b> · 答对 ${right}/${total} · 最高连击 ${bestCombo}`, newBest: nb, wrong: [...wrong.values()], game: 'speed', poolKey, back, again: () => playSpeed(el, ds, poolKey, back) });
    }
    function next() {
      if (k >= order.length) { order = shuffle(ds); k = 0; }
      const d = order[k++];
      const opts = options(d, 4);
      locked = false;
      q.innerHTML = `<div class="flash"><div class="prompt">${esc(d.word.meaning)}</div>
        <div class="quiz-opts">${opts.map((o, i) => `<button class="quiz-opt" data-o="${i}"><span class="kbd">${i + 1}</span> ${esc(o.word.phrase)}</button>`).join('')}</div></div>`;
      const pick = (i) => {
        if (locked || left <= 0) return; locked = true; total++;
        const o = opts[i], btn = q.querySelector(`[data-o="${i}"]`);
        if (o.id === d.id || U.normPhrase(o.word.phrase) === U.normPhrase(d.word.phrase)) {
          combo++; right++; bestCombo = Math.max(bestCombo, combo);
          score += 10 + Math.min(combo - 1, 5) * 2;
          btn.classList.add('ok', 'pop');
        } else {
          combo = 0; wrong.set(d.id, d);
          btn.classList.add('no', 'shake');
          q.querySelector(`[data-o="${opts.indexOf(d)}"]`).classList.add('ok');
        }
        el.querySelector('#g-score').textContent = score;
        el.querySelector('#g-combo').innerHTML = combo >= 2 ? `<span class="pill ok pop">🔥 连击 ×${combo}</span>` : '';
        setTimeout(next, o.id === d.id ? 350 : 1100);
      };
      q.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => pick(+b.dataset.o); });
      keyPick = pick;
    }
    let keyPick = null;
    const onKey = (e) => { if (!document.body.contains(q)) return document.removeEventListener('keydown', onKey); if (/^[1-4]$/.test(e.key) && keyPick) keyPick(+e.key - 1); };
    document.addEventListener('keydown', onKey);
    next();
  }

  // ---------- 句子填空 ----------
  function playCloze(el, ds, poolKey, back) {
    const items = shuffle(ds).map((d) => ({ d, c: makeCloze(d.word) })).filter((x) => x.c).slice(0, 10);
    if (items.length < 3) { ui.toast('这个范围里能挖空的例句太少，换个范围试试', 'warn'); return back(); }
    let k = 0, score = 0, streak = 0, locked = false;
    const wrong = [];
    el.innerHTML = `<div class="study page-enter">${header('✍️ 句子填空', '<span id="g-prog"></span>　⭐ <span id="g-score">0</span>')}<div id="g-q"></div></div>`;
    const q = el.querySelector('#g-q');
    el.querySelector('[data-quit]').onclick = back;
    async function end() {
      const nb = await saveBest('cloze', poolKey, score, (s, o) => s > o);
      finish(el, { title: '完成 ' + items.length + ' 句', scoreLine: `得分 <b>${score}</b> · 答对 ${items.length - wrong.length}/${items.length}`, newBest: nb, wrong, game: 'cloze', poolKey, back, again: () => playCloze(el, ds, poolKey, back) });
    }
    function next() {
      if (k >= items.length) return end();
      const { d, c } = items[k++];
      const opts = options(d, 4);
      locked = false;
      el.querySelector('#g-prog').textContent = k + ' / ' + items.length;
      q.innerHTML = `<div class="flash"><div class="meta">${ui.cat(d.word.category)}</div>
        <div class="cloze">${esc(c.before)}<span class="blank">______</span>${esc(c.after)}</div>
        ${d.word.exampleZh ? `<div class="muted" style="margin-top:6px">${esc(d.word.exampleZh)}</div>` : ''}
        <div class="quiz-opts">${opts.map((o, i) => `<button class="quiz-opt" data-o="${i}"><span class="kbd">${i + 1}</span> ${esc(o.word.phrase)}</button>`).join('')}</div>
        <div id="g-fb" style="min-height:28px;margin-top:10px"></div></div>`;
      const pick = (i) => {
        if (locked) return; locked = true;
        const o = opts[i], btn = q.querySelector(`[data-o="${i}"]`);
        const ok = o.id === d.id || U.normPhrase(o.word.phrase) === U.normPhrase(d.word.phrase);
        q.querySelector('.blank').textContent = c.answer;
        q.querySelector('.blank').classList.add(ok ? 'ok' : 'no');
        if (ok) { streak++; score += 10 + (streak >= 3 ? 5 : 0); btn.classList.add('ok', 'pop'); }
        else { streak = 0; wrong.push(d); btn.classList.add('no', 'shake'); q.querySelector(`[data-o="${opts.indexOf(d)}"]`).classList.add('ok'); }
        el.querySelector('#g-score').textContent = score;
        q.querySelector('#g-fb').innerHTML = `<span class="muted">${esc(d.word.meaning)}</span> <button class="btn sm primary" id="g-next">下一句 →</button>`;
        q.querySelector('#g-next').onclick = next;
        q.querySelector('#g-next').focus();
      };
      q.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => pick(+b.dataset.o); });
      keyPick = pick;
    }
    let keyPick = null;
    const onKey = (e) => { if (!document.body.contains(q)) return document.removeEventListener('keydown', onKey); if (/^[1-4]$/.test(e.key) && keyPick && !locked) keyPick(+e.key - 1); };
    document.addEventListener('keydown', onKey);
    next();
  }

  SL.games = { makeCloze, pool, speedLimit: 60 };
})(typeof window !== 'undefined' ? window : globalThis);
