/* SpeakLab — 剧情故事：每周一章，用当周要学的搭配写成连载。到那一周的周一才解锁。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, ui = SL.ui, esc = U.esc;
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function data() { return SL.STORIES || { chapters: [] }; }
  const unlocked = (ch) => U.today() >= ch.week;
  const done = () => new Set(SL.store.meta.storiesDone || []);

  // 朗读统一用英式口音（雅思常见的 RP 英音）。优先挑自然度高的英国声音，找不到再退回任意 en-GB。
  const GB_PREF = [/Sonia/i, /Libby/i, /Ryan/i, /Maisie/i, /Thomas/i, /Google UK English Female/i, /Google UK English Male/i, /Hazel/i, /George/i, /Susan/i, /Daniel/i, /Kate/i, /Serena/i];
  let gbVoice = null, warned = false;
  function pickGB() {
    const vs = (global.speechSynthesis.getVoices() || []).filter((v) => /^en[-_]GB/i.test(v.lang) || /United Kingdom|British|\bUK\b/i.test(v.name));
    if (!vs.length) return null;
    for (const re of GB_PREF) { const hit = vs.find((v) => re.test(v.name)); if (hit) return hit; }
    return vs.find((v) => /Natural|Online|Neural/i.test(v.name)) || vs[0];
  }
  if (global.speechSynthesis) {
    gbVoice = pickGB();
    global.speechSynthesis.addEventListener && global.speechSynthesis.addEventListener('voiceschanged', () => { gbVoice = pickGB() || gbVoice; });
  }

  function speak(text) {
    if (!global.speechSynthesis) return ui.toast('这个浏览器不支持朗读', 'warn');
    global.speechSynthesis.cancel();
    if (!gbVoice) gbVoice = pickGB();
    const u = new SpeechSynthesisUtterance(text.replace(/\{\{([^|}]+)\|[^}]+\}\}/g, '$1'));
    u.lang = 'en-GB'; u.rate = 0.95;
    if (gbVoice) u.voice = gbVoice;
    else if (!warned) { warned = true; ui.toast('这台电脑没有英式英语声音，建议用 Edge 打开（自带英音 Sonia / Ryan）', 'warn'); }
    global.speechSynthesis.speak(u);
  }

  function renderEn(en, ch) {
    // 先转义，再把 {{原文|搭配}} 换成高亮
    return esc(en).replace(/\{\{([^|}]+)\|([^}]+)\}\}/g, (_, surf, key) => `<span class="sp" data-k="${esc(norm(key.replace(/&amp;/g, '&').replace(/&#39;/g, "'")))}">${surf}</span>`);
  }

  function wordInfo(key, ch) {
    const g = ch.gloss[key] || {};
    const d = SL.store.index().words.find((x) => norm(x.word.phrase) === key);
    return { g, d };
  }

  SL.pages.story = {
    render(el, params) {
      const S = data();
      const chs = S.chapters;
      const id = params.ch != null ? +params.ch : null;
      if (id != null && chs[id] && unlocked(chs[id])) return chapter(el, id);
      const dn = done();
      const nextLocked = chs.find((c) => !unlocked(c));
      el.innerHTML = `
        <div class="card story-hero">
          <div class="story-kicker">连载 · 每周一章</div>
          <h2 style="margin:4px 0 8px">${esc(S.title || '')}</h2>
          <p class="muted" style="margin:0">${esc(S.intro || '')}</p>
          <div class="story-cast">${(S.cast || []).map(([n, d]) => `<span class="pill" title="${esc(d)}">${esc(n)}</span>`).join('')}</div>
        </div>
        <div class="story-list">${chs.map((c, i) => {
          const open = unlocked(c);
          const days = U.diffDays(U.today(), c.week);
          return `<button class="card story-item ${open ? '' : 'locked'}" ${open ? `data-ch="${i}"` : 'disabled'}>
            <div class="story-no">${open ? (dn.has(i) ? '✅' : '📖') : '🔒'}</div>
            <div><b>${esc(c.title)}</b><div class="faint">${open ? `${esc(c.week)} 这一周 · ${Object.keys(c.gloss).length} 个搭配${dn.has(i) ? ' · 已读完' : ''}` : `${esc(c.week)} 解锁（还有 ${days} 天）`}</div></div>
          </button>`;
        }).join('')}</div>
        ${nextLocked ? '' : '<div class="faint" style="margin-top:10px">后面的章节会随着每周的内容继续更新。</div>'}`;
      el.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => SL.app.go('story', { ch: b.dataset.ch }); });
    },
  };

  function chapter(el, i) {
    const S = data(), ch = S.chapters[i];
    let showZh = false;
    const draw = () => {
      el.innerHTML = `
        <div class="toolbar" style="margin-bottom:12px"><button class="btn sm ghost" data-back>← 目录</button>
          <span style="margin-left:auto"></span>
          <button class="btn sm" id="st-zh">${showZh ? '隐藏中文' : '显示中文'}</button>
          <button class="btn sm" id="st-all">🔊 朗读全文</button></div>
        <article class="card story">
          <div class="story-kicker">${esc(ch.week)} 这一周</div>
          <h2>${esc(ch.title)}</h2>
          ${ch.paras.map(([en, zh], k) => `<div class="story-p">
            <p class="en">${renderEn(en, ch)} <button class="btn sm ghost say" data-say="${k}" title="朗读这一段">🔊</button></p>
            <p class="zh ${showZh ? '' : 'hidden'}" data-zh="${k}">${esc(zh)}</p>
            ${showZh ? '' : `<button class="link-btn" data-showzh="${k}">看这段中文</button>`}
          </div>`).join('')}
          <div class="story-speak">
            <div class="story-kicker">🎤 轮到你说</div>
            <p style="margin:6px 0 10px">${esc(ch.speak || '')}</p>
            <div class="form-row"><button class="btn primary" id="st-log">我说完了，记一次口语</button><button class="btn" id="st-done">${done().has(i) ? '✅ 已读完' : '标记读完'}</button></div>
          </div>
          <div class="section-title">本章搭配</div>
          <div class="story-gloss">${Object.entries(ch.gloss).map(([k, g]) => {
            const { d } = wordInfo(k, ch);
            return `<span class="pill ${d && d.learnedDate ? 'ok' : ''}" title="${esc(g.date || '')}">${esc(g.phrase)} · ${esc(g.meaning)}${d ? (d.learnedDate ? ' ✓' : '') : ' <span class="faint">(未入库)</span>'}</span>`;
          }).join('')}</div>
        </article>
        <div class="form-row" style="justify-content:space-between;margin-top:12px">
          ${i > 0 ? `<button class="btn" data-go="${i - 1}">← 上一章</button>` : '<span></span>'}
          ${S.chapters[i + 1] && unlocked(S.chapters[i + 1]) ? `<button class="btn primary" data-go="${i + 1}">下一章 →</button>` : S.chapters[i + 1] ? `<span class="faint">下一章 ${esc(S.chapters[i + 1].week)} 解锁 🔒</span>` : ''}
        </div>`;
      el.querySelector('[data-back]').onclick = () => SL.app.go('story');
      el.querySelector('#st-zh').onclick = () => { showZh = !showZh; draw(); };
      el.querySelector('#st-all').onclick = () => speak(ch.paras.map((p) => p[0]).join(' '));
      el.querySelectorAll('[data-say]').forEach((b) => { b.onclick = () => speak(ch.paras[+b.dataset.say][0]); });
      el.querySelectorAll('[data-showzh]').forEach((b) => { b.onclick = () => { el.querySelector(`[data-zh="${b.dataset.showzh}"]`).classList.remove('hidden'); b.remove(); }; });
      el.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => SL.app.go('story', { ch: b.dataset.go }); });
      el.querySelectorAll('.sp').forEach((s) => {
        s.onclick = (e) => {
          e.stopPropagation();
          document.querySelectorAll('.sp-pop').forEach((x) => x.remove());
          const { g, d } = wordInfo(s.dataset.k, ch);
          const pop = ui.h(`<div class="sp-pop"><b>${esc(g.phrase || '')}</b><div>${esc(g.meaning || '')}</div>
            ${g.example ? `<div class="faint" style="margin-top:4px">${esc(g.example)}</div>` : ''}
            <div style="margin-top:6px">${d ? (d.learnedDate ? '<span class="pill ok">已学过</span>' : '<span class="pill">已入库 · 未学</span>') : `<span class="pill">${esc(g.date || '')} 推送</span>`}
            <button class="btn sm ghost" data-say-word>🔊</button></div></div>`);
          document.body.appendChild(pop);
          const r = s.getBoundingClientRect();
          pop.style.left = Math.min(window.innerWidth - 300, r.left + window.scrollX) + 'px';
          pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
          pop.querySelector('[data-say-word]').onclick = () => speak(g.phrase || '');
        };
      });
      el.querySelector('#st-done').onclick = async () => {
        const s = done(); s.add(i); await SL.store.setMeta({ storiesDone: [...s] }); ui.toast('读完了！', 'ok'); draw();
      };
      el.querySelector('#st-log').onclick = () => SL.pages.logSpeaking && SL.pages.logSpeaking('speaking', '剧情故事：' + ch.title.replace(/^.*· /, ''));
    };
    draw();
    const off = (e) => { if (!e.target.closest || !e.target.closest('.sp-pop')) document.querySelectorAll('.sp-pop').forEach((x) => x.remove()); };
    document.addEventListener('click', off);
    return () => { document.removeEventListener('click', off); document.querySelectorAll('.sp-pop').forEach((x) => x.remove()); if (global.speechSynthesis) global.speechSynthesis.cancel(); };
  }
})(typeof window !== 'undefined' ? window : globalThis);
