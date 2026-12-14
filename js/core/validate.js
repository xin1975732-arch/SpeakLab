/* SpeakLab — 导入规划与数据校验（纯函数）
 * 所有导入都先“规划”（只读预览），用户确认后才写入。任何冲突都选择保留已有数据。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util;
  const C = SL.C;

  const ALIASES = {
    id: ['id', '编号', '唯一编号', 'code', 'vocabid'],
    batchDate: ['batchdate', 'batch', 'date', '批次日期', '学习批次日期', '日期', '批次'],
    category: ['category', 'cat', '分类', '所属分类', '大类'],
    subcategory: ['subcategory', 'sub', 'topic', 'subcat', '子类', '主题', '子分类'],
    phrase: ['phrase', 'english', 'en', 'collocation', 'expression', '英文', '英文搭配', '搭配', '短语'],
    meaning: ['meaning', 'chinese', 'cn', 'zh', '中文', '中文含义', '释义', '含义'],
    example: ['example', 'sentence', 'example_en', '例句', '英文例句'],
    exampleZh: ['examplezh', 'example_zh', 'translation', '中文翻译', '例句翻译', '例句中文'],
    chinglish: ['chinglish', 'mistake', 'commonmistake', '中式英语错误', '常见中式英语错误', '常见错误'],
    declaredLearnedDate: ['learneddate', 'declaredlearneddate', '实际学习日期', '学习日期'],
  };
  const keyOf = (raw) => {
    const k = String(raw || '').trim().toLowerCase().replace(/[\s()（）]/g, '');
    for (const f in ALIASES) if (ALIASES[f].includes(k)) return f;
    return null;
  };

  function mapObject(obj) {
    const out = {};
    for (const k in obj) {
      const f = keyOf(k);
      if (f && out[f] == null) out[f] = typeof obj[k] === 'string' ? obj[k].trim() : obj[k];
    }
    return out;
  }

  // 把粘贴文本（CSV/TSV 带表头，或 JSON 数组）转成对象数组
  function parseItemsText(text) {
    text = String(text || '').trim();
    if (!text) return { items: [], error: '内容为空' };
    if (text[0] === '[' || text[0] === '{') {
      try {
        let j = JSON.parse(text);
        if (!Array.isArray(j)) j = j.items || j.vocab || j.words || (j.data && j.data.vocab) || [];
        return { items: j.map(mapObject) };
      } catch (e) { return { items: [], error: 'JSON 格式错误：' + e.message }; }
    }
    const rows = U.parseDelimited(text);
    if (rows.length < 2) return { items: [], error: '至少需要一行表头和一行数据' };
    const header = rows[0].map(keyOf);
    if (!header.includes('phrase') || !header.includes('meaning')) {
      return { items: [], error: '表头必须至少包含“英文搭配(phrase)”和“中文含义(meaning)”两列。识别到的列：' + rows[0].join(' / ') };
    }
    const items = rows.slice(1).map((r) => {
      const o = {};
      header.forEach((f, i) => { if (f && o[f] == null) o[f] = (r[i] || '').trim(); });
      return o;
    });
    return { items };
  }

  function nextIdFor(date, usedIds) {
    const base = 'SL-' + date.replace(/-/g, '') + '-';
    for (let n = 1; n < 1000; n++) {
      const id = base + String(n).padStart(2, '0');
      if (!usedIds.has(id)) return id;
    }
    throw new Error('编号耗尽');
  }

  /**
   * 规划一个批次导入。
   * opts: { date, items, practice, declaredLearnedDate, today }
   * 返回 { errors, warnings, rows, toAdd, batch }
   */
  function planBatchImport(state, opts) {
    const today = opts.today || U.today();
    const errors = [], warnings = [];
    const practice = !!opts.practice;
    const date = practice ? (opts.date || today) : opts.date;

    if (!U.isValidDate(date)) errors.push('批次日期不是有效日期：' + date);
    else {
      if (date > today) errors.push('批次日期不能是未来日期（' + date + '）。推送 ≠ 学习，只能登记已经拿到的批次。');
      if (!practice && date < C.OFFICIAL_START) errors.push('正式批次从 ' + C.OFFICIAL_START + ' 开始。更早的内容请勾选“额外练习”。');
      if (!practice && U.isWeekend(date)) errors.push('周六、周日不新增词汇（' + date + ' 是周' + U.cnWeekday(date) + '）。');
    }
    const decl = opts.declaredLearnedDate || '';
    if (decl) {
      if (!U.isValidDate(decl)) errors.push('声明的实际学习日期无效：' + decl);
      else if (decl > today) errors.push('实际学习日期不能晚于今天。');
      else if (U.isValidDate(date) && decl < date) errors.push('实际学习日期不能早于批次日期。');
    }

    const isPattern = opts.kind === 'pattern';
    const batchId = practice ? 'PRACTICE' : (isPattern ? 'PT-' : 'B-') + String(date).replace(/-/g, '');
    const existingBatch = state.batches.find((b) => b.id === batchId);
    if (!practice && !isPattern && existingBatch && existingBatch.status !== 'pending') {
      errors.push('批次 ' + date + ' 已经导入过（' + existingBatch.count + ' 个词），同一批次不得重复导入。需要补充个别词请到“我的词库 → 添加词汇”。');
    }

    const usedIds = new Set(state.vocab.map((v) => v.id));
    // 每个搭配记住“第一次出现”的记录，用于标记重复推送
    const usedPhrases = new Map();
    state.vocab.slice().sort((a, b) => ((a.batchDate || '0') + a.id < (b.batchDate || '0') + b.id ? -1 : 1))
      .forEach((v) => { const k = U.normPhrase(v.phrase); if (!usedPhrases.has(k)) usedPhrases.set(k, v); });
    const sameBatch = new Set(state.vocab.filter((v) => v.batchId === batchId).map((v) => U.normPhrase(v.phrase)));
    const allForSimilar = state.vocab.map((v) => ({ id: v.id, np: U.normPhrase(v.phrase), batchDate: v.batchDate }));
    const rows = [];
    const toAdd = [];

    (opts.items || []).forEach((raw, i) => {
      const it = raw.phrase !== undefined || raw.meaning !== undefined ? raw : mapObject(raw);
      const r = { line: i + 1, raw: it, errors: [], warnings: [] };
      const phrase = String(it.phrase || '').trim();
      const meaning = String(it.meaning || '').trim();
      if (!phrase) r.errors.push('缺少英文搭配');
      if (!meaning) r.errors.push('缺少中文含义');

      const cat = C.resolveCategory(it.category) || C.resolveCategory(it.subcategory) || opts.defaultCategory || null;
      if (!cat) r.errors.push('无法识别分类：“' + (it.category || '空') + '”');
      const sub = cat ? C.resolveSub(cat, it.subcategory) : '';
      if (cat && it.subcategory && !sub) r.warnings.push('子类“' + it.subcategory + '”不在预设列表，已留空');
      if (!it.example) r.warnings.push('缺少英文例句');
      if (!it.exampleZh) r.warnings.push('缺少例句中文翻译');
      if (it.batchDate && U.isValidDate(it.batchDate) && it.batchDate !== date && !practice) r.errors.push('该行批次日期 ' + it.batchDate + ' 与本次导入批次 ' + date + ' 不一致');

      const np = U.normPhrase(phrase);
      let repeatOf = null;
      if (phrase && usedPhrases.has(np)) {
        const ex = usedPhrases.get(np);
        if (ex._inImport) r.errors.push('本次导入中重复出现（与第 ' + ex._line + ' 行相同）');
        else if (sameBatch.has(np)) r.errors.push('同一批次已有相同搭配（' + ex.id + '），不重复入库');
        else { repeatOf = ex.repeatOf || ex.id; r.warnings.push('与 ' + ex.id + '（' + (ex.batchDate || '练习') + '）完全相同：保留为“重复推送”，独立词数不重复计算'); }
      }
      const similar = phrase && !repeatOf ? findSimilar(np, allForSimilar) : [];
      if (similar.length) r.warnings.push('相近表达（不同语境，分别计数）：' + similar.map((x) => x.id).join('、'));

      let id = it.id ? String(it.id).trim() : '';
      if (id && usedIds.has(id)) r.errors.push('编号 ' + id + ' 已存在');

      if (!r.errors.length) {
        if (!id) id = practice ? nextPracticeId(usedIds) : isPattern ? nextIdFor(date, usedIds).replace(/^SL-/, 'PT-') : nextIdFor(date, usedIds);
        while (usedIds.has(id)) id = id.replace(/(\d+)$/, (n) => String(+n + 1).padStart(2, '0'));
        usedIds.add(id);
        if (!usedPhrases.has(np)) usedPhrases.set(np, { id, phrase, batchDate: date, _inImport: true, _line: i + 1 });
        allForSimilar.push({ id, np, batchDate: date });
        const v = {
          id, batchId, batchDate: practice ? null : date, practice,
          category: cat, subcategory: sub, phrase, meaning,
          example: String(it.example || '').trim(), exampleZh: String(it.exampleZh || '').trim(),
          chinglish: String(it.chinglish || '').trim(),
          repeatOf: repeatOf || null,
          similarTo: similar.map((x) => x.id),
          kind: opts.kind || 'daily',
          patternType: isPattern ? String(it.type || it.patternType || '').trim() : undefined,
          declaredLearnedDate: decl || null,
          source: opts.source || 'import',
          createdAt: U.nowIso(),
        };
        r.vocab = v;
        toAdd.push(v);
      }
      rows.push(r);
    });

    if (!opts.items || !opts.items.length) errors.push('没有可导入的词汇');
    if (!practice && !isPattern && toAdd.length && toAdd.length !== C.dailyNew(date)) warnings.push('本批次有效词汇 ' + toAdd.length + ' 个（标准为每个工作日 ' + C.dailyNew(date) + ' 个）。');
    const skipped = rows.filter((r) => r.errors.length).length;
    if (skipped) warnings.push(skipped + ' 行有问题，将被跳过。');

    const batch = practice || isPattern ? null : {
      id: batchId, date, status: 'complete', count: toAdd.length + (existingBatch && existingBatch.status !== 'pending' ? existingBatch.count : 0),
      importedAt: U.nowIso(), fingerprint: U.hash(toAdd.map((v) => U.normPhrase(v.phrase)).sort().join('|')),
      note: existingBatch ? existingBatch.note || '' : '', filledFromPending: !!(existingBatch && existingBatch.status === 'pending'),
    };
    // 内容指纹：防止把同一份内容换个日期再导一次
    if (!practice && batch && toAdd.length) {
      const dup = state.batches.find((b) => b.fingerprint && b.fingerprint === batch.fingerprint && b.id !== batchId);
      if (dup) errors.push('这份内容与批次 ' + dup.date + ' 完全相同，疑似重复导入。');
    }
    return { errors, warnings, rows, toAdd, batch, batchId, existingBatch };
  }

  // 相近表达：去掉 someone/something 等占位词后，词集合相似度 ≥ 0.6
  const STOP = new Set(['the', 'a', 'an', 'to', 'of', 'on', 'in', 'into', 'for', 'with', 'and', 'someone', 'something', 'everyone', 'somebody', "someone's", 'our', 'ourselves', 'we', 'be', 'back', 'up', 'out', 'off', 'over', 'down', 'get', 'make', 'take', 'have']);
  function tokens(np) { return new Set(np.split(/[\s/]+/).filter((w) => w && !STOP.has(w))); }
  function findSimilar(np, list) {
    const a = tokens(np);
    if (!a.size) return [];
    const out = [];
    for (const x of list) {
      if (x.np === np) continue;
      const b = tokens(x.np);
      let inter = 0; a.forEach((w) => { if (b.has(w)) inter++; });
      const j = inter / (a.size + b.size - inter);
      if (j >= 0.6 && inter >= 2) out.push(x);
    }
    return out.slice(0, 3);
  }

  function nextPracticeId(used) {
    for (let n = 1; n < 10000; n++) { const id = 'PR-' + String(n).padStart(3, '0'); if (!used.has(id)) return id; }
  }

  // 单词添加（我的词库 → 添加词汇）：加入已有批次或额外练习
  function planSingleAdd(state, it, today) {
    const practice = !!it.practice;
    const date = it.batchDate;
    const errors = [];
    if (!practice) {
      if (!U.isValidDate(date)) errors.push('批次日期无效');
      else {
        if (date > today) errors.push('批次日期不能是未来日期');
        if (date < C.OFFICIAL_START) errors.push('正式批次从 ' + C.OFFICIAL_START + ' 开始');
        if (U.isWeekend(date)) errors.push('周末不新增词汇');
      }
    }
    const plan = planBatchImport({ ...state, batches: [] }, { date: practice ? today : date, items: [it], practice, today, declaredLearnedDate: it.declaredLearnedDate, source: 'manual' });
    const rowErr = plan.rows[0] ? plan.rows[0].errors : [];
    const all = errors.concat(plan.errors.filter((e) => !/周六|正式批次|未来/.test(e)), rowErr);
    return { errors: all, vocab: plan.toAdd[0] || null };
  }

  // ---------- JSON 备份合并 ----------
  function planBackupMerge(state, backup, today) {
    today = today || U.today();
    const errors = [], notes = [];
    let data = null;
    if (backup && backup.app === C.APP && backup.data) data = backup.data;
    else if (backup && (backup.vocab || backup.reviews)) data = backup;
    if (!data) return { errors: ['不是 SpeakLab 备份文件（缺少 app/data 字段）。如果是词汇清单，请用“批次导入”。'], add: null };

    const add = { vocab: [], reviews: [], batches: [], batchUpdates: [], checkins: [], speaking: [] };
    const skip = { vocab: 0, reviews: 0, batches: 0, checkins: 0, speaking: 0 };
    const conflicts = [];

    const ids = new Map(state.vocab.map((v) => [v.id, v]));
    const phrBatch = new Set(state.vocab.map((v) => v.batchId + '|' + U.normPhrase(v.phrase)));
    (data.vocab || []).forEach((v) => {
      if (!v || !v.id || !v.phrase) { conflicts.push('跳过无效词汇记录'); return; }
      if (ids.has(v.id)) {
        const ex = ids.get(v.id);
        if (U.normPhrase(ex.phrase) !== U.normPhrase(v.phrase)) conflicts.push('编号冲突 ' + v.id + '：已有“' + ex.phrase + '”，备份中为“' + v.phrase + '”。保留已有。');
        skip.vocab++; return;
      }
      if (phrBatch.has(v.batchId + '|' + U.normPhrase(v.phrase))) { conflicts.push('“' + v.phrase + '”在批次 ' + (v.batchDate || '练习') + ' 中已存在，不重复入库。'); skip.vocab++; return; }
      if (v.batchDate && (!U.isValidDate(v.batchDate) || v.batchDate > today)) { conflicts.push(v.id + ' 批次日期无效'); skip.vocab++; return; }
      ids.set(v.id, v); phrBatch.add(v.batchId + '|' + U.normPhrase(v.phrase));
      add.vocab.push(v);
    });

    const rids = new Set(state.reviews.map((r) => r.id));
    (data.reviews || []).forEach((r) => {
      if (!r || !r.id) { skip.reviews++; return; }
      if (rids.has(r.id)) { skip.reviews++; return; }
      if (!ids.has(r.vocabId)) { conflicts.push('成绩 ' + r.id + ' 对应的词汇 ' + r.vocabId + ' 不存在，跳过'); skip.reviews++; return; }
      if (!U.isValidDate(r.date) || r.date > today) { conflicts.push('成绩 ' + r.id + ' 日期无效'); skip.reviews++; return; }
      if (!C.RATINGS.includes(r.rating)) { conflicts.push('成绩 ' + r.id + ' 掌握程度无效'); skip.reviews++; return; }
      rids.add(r.id); add.reviews.push(r);
    });

    const bids = new Map(state.batches.map((b) => [b.id, b]));
    (data.batches || []).forEach((b) => {
      const ex = bids.get(b.id);
      if (!ex) { add.batches.push(b); bids.set(b.id, b); }
      else if (ex.status === 'pending' && (b.status !== 'pending' || (b.note && b.note !== ex.note))) add.batchUpdates.push(Object.assign({}, ex, b));
      else skip.batches++;
    });

    // 批次词数以实际词汇为准重新计算，避免合并后档案与词库不一致
    const addedByBatch = U.groupBy(add.vocab.filter((v) => !v.practice && v.batchId), (v) => v.batchId);
    addedByBatch.forEach((list, bid) => {
      const total = state.vocab.filter((v) => v.batchId === bid && !v.practice).length + list.length;
      const fix = (b) => { b.count = total; if (b.status !== 'pending' && total >= C.dailyNew(b.date)) b.status = 'complete'; if (b.status === 'pending') b.status = total >= C.dailyNew(b.date) ? 'complete' : 'partial'; };
      const inAdd = add.batches.find((b) => b.id === bid) || add.batchUpdates.find((b) => b.id === bid);
      if (inAdd) { fix(inAdd); return; }
      const ex = state.batches.find((b) => b.id === bid);
      if (ex) { const nb = Object.assign({}, ex); fix(nb); add.batchUpdates.push(nb); }
    });
    // 档案里的计数如果比实际少（例如部分词已存在被跳过），同样以实际为准
    add.batches.concat(add.batchUpdates).forEach((b) => {
      if (b.status === 'pending' || addedByBatch.has(b.id)) return;
      const total = state.vocab.filter((v) => v.batchId === b.id && !v.practice).length;
      if (b.count !== total) b.count = total;
    });

    const cds = new Set(state.checkins.map((c) => c.date));
    (data.checkins || []).forEach((c) => { if (cds.has(c.date)) skip.checkins++; else { add.checkins.push(c); cds.add(c.date); } });
    add.expressions = [];
    const eids = new Set((state.expressions || []).map((x) => x.id));
    (data.expressions || []).forEach((x) => { if (x && x.id && !eids.has(x.id)) { add.expressions.push(x); eids.add(x.id); } });
    add.ratingFixes = [];
    const fids = new Set((state.ratingFixes || []).map((x) => x.id));
    (data.ratingFixes || []).forEach((x) => {
      if (!x || !x.id || fids.has(x.id) || !rids.has(x.reviewId) || !C.RATINGS.includes(x.to)) return;
      add.ratingFixes.push(x); fids.add(x.id);
    });
    const sids = new Set(state.speaking.map((s) => s.id));
    (data.speaking || []).forEach((s) => { if (sids.has(s.id)) skip.speaking++; else { add.speaking.push(s); sids.add(s.id); } });

    notes.push('将新增：词汇 ' + add.vocab.length + '，成绩 ' + add.reviews.length + '，批次 ' + (add.batches.length + add.batchUpdates.length) + '，打卡 ' + add.checkins.length + '，口语 ' + add.speaking.length + '。');
    notes.push('已存在而跳过：词汇 ' + skip.vocab + '，成绩 ' + skip.reviews + '，批次 ' + skip.batches + '，打卡 ' + skip.checkins + '，口语 ' + skip.speaking + '。');
    return { errors, notes, conflicts, add, skip };
  }

  // ---------- 全量数据校验 ----------
  function integrityChecks(state, today, meta) {
    today = today || U.today();
    const res = [];
    const push = (name, ok, detail) => res.push({ name, ok, detail: detail || '' });

    // 1 编号唯一
    const idc = U.groupBy(state.vocab, (v) => v.id);
    const dupIds = [...idc].filter(([, a]) => a.length > 1).map(([k]) => k);
    push('词汇编号唯一', !dupIds.length, dupIds.length ? '重复编号：' + dupIds.join(', ') : state.vocab.length + ' 个编号均唯一');

    // 2 批次不重复
    const bd = U.groupBy(state.batches, (b) => b.date + '|' + (b.id === 'PRACTICE' ? 'P' : ''));
    const dupB = [...bd].filter(([, a]) => a.length > 1).map(([k]) => k.split('|')[0]);
    const fp = U.groupBy(state.batches.filter((b) => b.fingerprint && b.count), (b) => b.fingerprint);
    const dupFp = [...fp].filter(([, a]) => a.length > 1).map(([, a]) => a.map((b) => b.date).join(' = '));
    push('同一批次未重复导入', !dupB.length && !dupFp.length, dupB.length || dupFp.length ? '问题：' + dupB.concat(dupFp).join('；') : state.batches.length + ' 个批次');

    // 3 词汇去重
    const ph = U.groupBy(state.vocab, (v) => v.batchId + '|' + U.normPhrase(v.phrase));
    const dupP = [...ph].filter(([, a]) => a.length > 1).map(([k, a]) => k.split('|')[1] + '(' + a.map((v) => v.id).join('/') + ')');
    const groups = U.groupBy(state.vocab.filter((v) => !v.practice), (v) => U.normPhrase(v.phrase));
    const rep = [...groups].filter(([, a]) => a.length > 1);
    push('同一词汇未重复计数', !dupP.length, dupP.length ? '同一批次内重复：' + dupP.join('；') : '独立搭配 ' + groups.size + ' 个' + (rep.length ? '；跨批次重复推送 ' + rep.length + ' 个（' + rep.map(([, a]) => a[0].phrase + ' ×' + a.length).join('，') + '），只计一次' : '；无重复推送'));

    // 4 成绩只增不改
    const rid = U.groupBy(state.reviews, (r) => r.id);
    const dupR = [...rid].filter(([, a]) => a.length > 1).length;
    const written = meta && meta.reviewsWritten != null ? meta.reviewsWritten : null;
    const lost = written != null && state.reviews.length < written;
    push('历史成绩未被覆盖/删除', !dupR && !lost, lost ? '账本记录写入 ' + written + ' 条，现存 ' + state.reviews.length + ' 条' : '现存 ' + state.reviews.length + ' 条成绩' + (written != null ? '，账本写入计数 ' + written : ''));

    // 5 未测 ≠ 不会
    const testedIds = new Set(state.reviews.map((r) => r.vocabId));
    const bad5 = state.vocab.filter((v) => v.status && v.status !== 'untested' && !testedIds.has(v.id));
    push('未测试词没有被标为不会', !bad5.length, '状态全部由测试记录推导；无测试记录的词一律为“未测”');

    // 6 推送 ≠ 学习
    const idx = SL.engine.buildIndex(state, today);
    const bad6 = idx.words.filter((d) => d.learnedDate && d.learnedSource === 'test' && !d.reviews.some((r) => (r.coveredNodes || [r.node]).includes('D0')));
    const decl = idx.official.filter((d) => d.learnedSource === 'declared').length;
    push('推送未被当作学习', !bad6.length, '已学习 = 有 D0 测试记录' + (decl ? '；另有 ' + decl + ' 个词为用户补录时声明的学习日期（已单独标注）' : ''));

    // 7 打卡基于真实确认
    const cnt = SL.engine.reviewCountByDate(state);
    const bad7 = state.checkins.filter((c) => c.confirmed && !(cnt[c.date] > 0));
    const bad7b = state.checkins.filter((c) => c.confirmed && !c.confirmedAt);
    push('打卡均为用户确认且有学习记录', !bad7b.length, bad7.length ? bad7.length + ' 个已确认日期没有测试记录，统计时不计入打卡天数：' + bad7.map((c) => c.date).join(', ') : '有效打卡 ' + SL.engine.validCheckins(state).length + ' 天');

    // 8 日期真实
    const badD = [];
    state.vocab.forEach((v) => { if (v.batchDate && (!U.isValidDate(v.batchDate) || v.batchDate > today)) badD.push(v.id); });
    state.reviews.forEach((r) => { if (!U.isValidDate(r.date) || r.date > today) badD.push(r.id); });
    state.checkins.forEach((c) => { if (!U.isValidDate(c.date) || c.date > today) badD.push('打卡 ' + c.date); });
    push('学习日期均为真实日期', !badD.length, badD.length ? '异常：' + badD.slice(0, 10).join(', ') : '无未来日期或非法日期');

    // 9 到期日按实际学习日期
    const bad9 = idx.words.filter((d) => d.learnedDate && d.nodes.some((n) => n.due !== U.addDays(d.learnedDate, n.offset)));
    push('到期日按实际学习日期计算', !bad9.length, '每次打开时从学习记录重新计算，不存储可被篡改的到期日');

    // 10 可追溯
    const orphan = state.reviews.filter((r) => !idc.has(r.vocabId));
    push('所有统计可追溯到原始记录', !orphan.length, orphan.length ? orphan.length + ' 条成绩找不到对应词汇' : '所有成绩都能对应到词汇和批次');

    // 附加：批次计数一致
    const realCount = U.groupBy(state.vocab.filter((v) => !v.practice), (v) => v.batchId);
    const badCnt = state.batches.filter((b) => b.status !== 'pending' && b.id !== 'PRACTICE' && (realCount.get(b.id) || []).length !== b.count);
    push('批次词数与词库一致', !badCnt.length, badCnt.length ? badCnt.map((b) => b.date + ' 记录 ' + b.count + ' / 实际 ' + (realCount.get(b.id) || []).length).join('；') : '一致');

    return res;
  }

  SL.validate = { parseItemsText, mapObject, planBatchImport, planSingleAdd, planBackupMerge, integrityChecks, nextIdFor };
  if (typeof module !== 'undefined') module.exports = SL;
})(typeof window !== 'undefined' ? window : globalThis);
