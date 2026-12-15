/* SpeakLab — 应用数据仓库：内存状态 + 原子写入 + 审计 + 自动快照 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util;
  const C = SL.C;

  const listeners = new Set();
  const store = {
    state: { vocab: [], batches: [], reviews: [], checkins: [], speaking: [], expressions: [], ratingFixes: [] },
    meta: {},
    dbName: null,
    persisted: null,
    _idx: null,

    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit() { store._idx = null; listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); },

    index() {
      if (!store._idx || store._idx.today !== U.today()) store._idx = SL.engine.buildIndex(store.state, U.today());
      return store._idx;
    },

    async init() {
      store.dbName = U.isTestClock() ? 'speaklab_test' : 'speaklab';
      await SL.db.open(store.dbName);
      await store.reload();
      if (!store.meta.createdAt) await store.setMeta({ createdAt: U.nowIso(), reviewsWritten: 0, app: C.APP, version: C.VERSION });
      await store.seedPendingBatches();
      try {
        if (navigator.storage && navigator.storage.persist) {
          store.persisted = await navigator.storage.persisted();
          if (!store.persisted) store.persisted = await navigator.storage.persist();
        }
      } catch (e) { store.persisted = null; }
    },

    async reload() {
      const [vocab, batches, rawReviews, checkins, speaking, meta, expressions, ratingFixes] = await Promise.all(
        ['vocab', 'batches', 'reviews', 'checkins', 'speaking', 'meta', 'expressions', 'ratingFixes'].map((s) => SL.db.getAll(s)));
      ratingFixes.sort((a, b) => (a.ts < b.ts ? -1 : 1));
      const reviews = SL.engine.applyRatingFixes(rawReviews, ratingFixes);
      reviews.sort((a, b) => (a.ts < b.ts ? -1 : 1));
      store.state = { vocab, batches, reviews, checkins, speaking, expressions, ratingFixes };
      store.meta = {};
      meta.forEach((m) => { store.meta[m.key] = m.value; });
      store.emit();
    },

    async setMeta(obj) {
      const ops = Object.keys(obj).map((k) => ({ store: 'meta', op: 'put', value: { key: k, value: obj[k] } }));
      await SL.db.tx(ops);
      Object.assign(store.meta, obj);
    },

    auditOp(action, detail) {
      return { store: 'audit', op: 'add', value: { ts: U.nowIso(), action, detail } };
    },

    async commit(ops, after) {
      try {
        await SL.db.tx(ops);
      } catch (e) {
        await store.reload(); // 回滚后以数据库为准
        throw e;
      }
      if (after) after();
      store.emit();
    },

    // 工作日缺失的正式批次标记为“待补录”：不生成词汇，不假定已学习
    async seedPendingBatches() {
      const today = U.today();
      const have = new Set(store.state.batches.map((b) => b.date));
      const ops = [];
      for (const d of U.range(C.OFFICIAL_START, U.addDays(today, -1))) {
        if (U.isWeekend(d) || have.has(d)) continue;
        const b = { id: 'B-' + d.replace(/-/g, ''), date: d, status: 'pending', count: 0, note: '无完整原文，待补录', createdAt: U.nowIso() };
        ops.push({ store: 'batches', op: 'add', value: b });
      }
      if (!ops.length) return;
      ops.push(store.auditOp('seed-pending', { dates: ops.map((o) => o.value.date) }));
      await store.commit(ops, () => ops.forEach((o) => { if (o.store === 'batches') store.state.batches.push(o.value); }));
    },

    // ---------- 自动快照（导入前） ----------
    async snapshot(reason) {
      const data = store.exportObject();
      const snap = { ts: U.nowIso(), reason, counts: { vocab: data.data.vocab.length, reviews: data.data.reviews.length }, payload: JSON.stringify(data) };
      await SL.db.tx([{ store: 'snapshots', op: 'add', value: snap }]);
      const keys = await SL.db.keys('snapshots');
      if (keys.length > 15) await SL.db.tx(keys.slice(0, keys.length - 15).map((k) => ({ store: 'snapshots', op: 'delete', key: k })));
    },

    // ---------- 批次导入 ----------
    async importBatch(plan) {
      if (plan.errors.length) throw new Error(plan.errors.join('\n'));
      if (!plan.toAdd.length) throw new Error('没有可导入的词汇');
      await store.snapshot('导入' + (plan.batch ? '批次 ' + plan.batch.date : String(plan.batchId).startsWith('PT-') ? '句式 ' + plan.batchId.slice(3) : '额外练习'));
      const ops = plan.toAdd.map((v) => ({ store: 'vocab', op: 'add', value: v }));
      if (plan.batch) ops.push({ store: 'batches', op: 'put', value: plan.batch });
      ops.push(store.auditOp('import-batch', { batch: plan.batchId, count: plan.toAdd.length, ids: plan.toAdd.map((v) => v.id) }));
      await store.commit(ops, () => {
        store.state.vocab.push(...plan.toAdd);
        if (plan.batch) {
          store.state.batches = store.state.batches.filter((b) => b.id !== plan.batch.id);
          store.state.batches.push(plan.batch);
        }
      });
    },

    async addSingle(v) {
      const ops = [{ store: 'vocab', op: 'add', value: v }];
      let nb = null;
      if (!v.practice) {
        const b = store.state.batches.find((x) => x.id === v.batchId);
        nb = b ? { ...b, count: (b.status === 'pending' ? 0 : b.count) + 1, status: b.status === 'complete' ? 'complete' : ((b.status === 'pending' ? 0 : b.count) + 1 >= C.dailyNew(b.date) ? 'complete' : 'partial') }
          : { id: v.batchId, date: v.batchDate, status: 'partial', count: 1, createdAt: U.nowIso(), note: '手动添加' };
        ops.push({ store: 'batches', op: 'put', value: nb });
      }
      ops.push(store.auditOp('add-word', { id: v.id, phrase: v.phrase }));
      await store.commit(ops, () => {
        store.state.vocab.push(v);
        if (nb) { store.state.batches = store.state.batches.filter((b) => b.id !== nb.id); store.state.batches.push(nb); }
      });
    },

    // 修改词汇内容（例如修正拼写）。编号、批次、历史成绩都不可改。
    async editVocab(id, fields) {
      const old = store.state.vocab.find((v) => v.id === id);
      if (!old) throw new Error('词汇不存在');
      const allowed = ['phrase', 'meaning', 'example', 'exampleZh', 'chinglish', 'subcategory', 'category'];
      const nv = { ...old };
      const changes = {};
      allowed.forEach((k) => { if (fields[k] !== undefined && fields[k] !== old[k]) { changes[k] = { from: old[k], to: fields[k] }; nv[k] = fields[k]; } });
      if (!Object.keys(changes).length) return false;
      if (changes.phrase) {
        const np = U.normPhrase(nv.phrase);
        const dup = store.state.vocab.find((v) => v.id !== id && v.batchId === old.batchId && U.normPhrase(v.phrase) === np);
        if (dup) throw new Error('与 ' + dup.id + ' 重复');
        if (!nv.phrase.trim()) throw new Error('英文搭配不能为空');
      }
      nv.editedAt = U.nowIso();
      nv.editLog = (old.editLog || []).concat([{ ts: nv.editedAt, changes }]);
      await store.commit([{ store: 'vocab', op: 'put', value: nv }, store.auditOp('edit-word', { id, changes })], () => {
        store.state.vocab = store.state.vocab.map((v) => (v.id === id ? nv : v));
      });
      return true;
    },

    async updateBatchNote(id, note) {
      const b = store.state.batches.find((x) => x.id === id);
      if (!b) return;
      const nb = { ...b, note };
      await store.commit([{ store: 'batches', op: 'put', value: nb }], () => { store.state.batches = store.state.batches.map((x) => (x.id === id ? nb : x)); });
    },

    // ---------- 成绩登记（只增不改） ----------
    async recordReview(r) {
      const today = U.today();
      const v = store.state.vocab.find((x) => x.id === r.vocabId);
      if (!v) throw new Error('词汇不存在：' + r.vocabId);
      if (!C.RATINGS.includes(r.rating)) throw new Error('掌握程度无效');
      const d = SL.engine.deriveWord(v, store.state.reviews.filter((x) => x.vocabId === v.id), today);
      let node = r.node, covered = [];
      if (node === 'D0') {
        if (d.learnedDate) throw new Error('该词已学习过（' + d.learnedDate + '），不能重复记 D0');
        if (U.isWeekend(today) && !v.practice) throw new Error('周末不学习新词，只做复习和强化');
        covered = ['D0'];
      } else if (node === 'SRS') {
        covered = SL.engine.nodesToCover(d);
        if (!covered.length) throw new Error('该词今天没有到期的复习节点');
        node = covered[covered.length - 1];
      } else { node = C.EXTRA; covered = []; }
      const rec = {
        id: U.uid('R'),
        ts: U.nowIso(),
        date: today,
        vocabId: v.id,
        batchId: v.batchId,
        batchDate: v.batchDate,
        node,
        coveredNodes: covered,
        late: covered.length ? d.nodes.filter((n) => covered.includes(n.key)).some((n) => n.due < today) : false,
        rating: r.rating,
        activeRecall: !!r.activeRecall,
        spokenOutput: !!r.spokenOutput,
        answer: String(r.answer || '').slice(0, 300),
        mode: r.mode || '',
        practice: !!v.practice,
      };
      const written = (store.meta.reviewsWritten || 0) + 1;
      await store.commit([
        { store: 'reviews', op: 'add', value: rec },
        { store: 'meta', op: 'put', value: { key: 'reviewsWritten', value: written } },
      ], () => { store.state.reviews.push(rec); store.meta.reviewsWritten = written; });
      return rec;
    },

    // ---------- 修正自评（点错时用）：只改这条记录的掌握程度，原始自评和每次修正都保留 ----------
    async correctRating(reviewId, rating) {
      if (!C.RATINGS.includes(rating)) throw new Error('掌握程度无效');
      const r = store.state.reviews.find((x) => x.id === reviewId);
      if (!r) throw new Error('成绩记录不存在：' + reviewId);
      if (r.rating === rating) return null;
      const fix = { id: U.uid('F'), ts: U.nowIso(), date: U.today(), reviewId: r.id, vocabId: r.vocabId, from: r.rating, to: rating };
      await store.commit([
        { store: 'ratingFixes', op: 'add', value: fix },
        store.auditOp('correct-rating', { review: r.id, vocabId: r.vocabId, date: r.date, from: fix.from, to: fix.to }),
      ], () => {
        store.state.ratingFixes.push(fix);
        store.state.reviews = store.state.reviews.map((x) => (x.id === reviewId ? SL.engine.applyRatingFixes([x], [fix])[0] : x));
      });
      return store.state.reviews.find((x) => x.id === reviewId);
    },

    // ---------- 打卡 ----------
    getCheckin(date) {
      return store.state.checkins.find((c) => c.date === date) || null;
    },
    async setTask(key, done, note) {
      const today = U.today();
      const c = store.getCheckin(today) || { date: today, dayType: U.isWeekend(today) ? 'weekend' : 'weekday', tasks: {}, confirmed: false, createdAt: U.nowIso() };
      if (c.confirmed) throw new Error('今日打卡已确认，不能再修改');
      const nc = { ...c, tasks: { ...c.tasks, [key]: { done: !!done, at: U.nowIso(), note: note || (c.tasks[key] && c.tasks[key].note) || '' } } };
      await store.commit([{ store: 'checkins', op: 'put', value: nc }], () => {
        store.state.checkins = store.state.checkins.filter((x) => x.date !== today).concat([nc]);
      });
    },
    async confirmCheckin() {
      const today = U.today();
      const c = store.getCheckin(today);
      const n = store.state.reviews.filter((r) => r.date === today).length;
      if (!n) throw new Error('今天还没有任何真实测试记录，不能打卡。');
      if (!c || !Object.values(c.tasks).some((t) => t.done)) throw new Error('请先勾选你实际完成的任务。');
      if (c.confirmed) return;
      const tasks = U.isWeekend(today) ? C.WEEKEND_TASKS : C.WEEKDAY_TASKS;
      const nc = { ...c, confirmed: true, confirmedAt: U.nowIso(), reviewsAtConfirm: n, doneTasks: tasks.filter((t) => c.tasks[t.key] && c.tasks[t.key].done).length, totalTasks: tasks.length };
      await store.commit([{ store: 'checkins', op: 'put', value: nc }, store.auditOp('checkin', { date: today, reviews: n })], () => {
        store.state.checkins = store.state.checkins.filter((x) => x.date !== today).concat([nc]);
      });
    },

    async addSpeaking(s) {
      const rec = { id: U.uid('S'), date: U.today(), ts: U.nowIso(), type: s.type, seconds: Math.max(0, Math.round(+s.seconds || 0)), topic: s.topic || '', note: s.note || '' };
      await store.commit([{ store: 'speaking', op: 'add', value: rec }], () => store.state.speaking.push(rec));
      return rec;
    },

    // ---------- 实战表达（工作中卡壳的句子） ----------
    async addExpression(x) {
      if (!String(x.intent || '').trim()) throw new Error('请写下你当时想表达的意思（中文）');
      const today = U.today();
      const rec = {
        id: U.uid('X'), date: today, ts: U.nowIso(),
        scenario: String(x.scenario || '').trim(), intent: String(x.intent).trim(), mySaid: String(x.mySaid || '').trim(),
        status: 'open', vocabId: null, source: x.source || 'manual',
      };
      const ops = [{ store: 'expressions', op: 'add', value: rec }, store.auditOp('add-expression', { id: rec.id })];
      await store.commit(ops, () => store.state.expressions.push(rec));
      if (x.better && String(x.better).trim()) return store.resolveExpression(rec.id, x);
      return rec;
    },
    // 填上地道表达后，生成一个“实战表达”学习词，进入正常的 D0 → 艾宾浩斯流程
    async resolveExpression(id, x) {
      const e = store.state.expressions.find((y) => y.id === id);
      if (!e) throw new Error('记录不存在');
      if (e.vocabId) throw new Error('这条已经整理过了');
      const phrase = String(x.better || '').trim();
      if (!phrase) throw new Error('请填写地道表达');
      const date = e.date;
      const batchId = 'RC-' + date.replace(/-/g, '');
      const np = U.normPhrase(phrase);
      if (store.state.vocab.some((v) => v.batchId === batchId && U.normPhrase(v.phrase) === np)) throw new Error('同一天已记录过相同表达');
      const used = new Set(store.state.vocab.map((v) => v.id));
      let n = 1, vid;
      do { vid = 'RC-' + date.replace(/-/g, '') + '-' + String(n++).padStart(2, '0'); } while (used.has(vid));
      const first = store.state.vocab.filter((v) => !v.practice && U.normPhrase(v.phrase) === np).sort((a, b) => ((a.batchDate || '') < (b.batchDate || '') ? -1 : 1))[0];
      const v = {
        id: vid, batchId, batchDate: date, practice: false, kind: 'conversation',
        category: C.resolveCategory(x.category) || 'WORK', subcategory: C.resolveSub(C.resolveCategory(x.category) || 'WORK', x.subcategory) || '',
        phrase, meaning: e.intent, example: String(x.sentence || '').trim(), exampleZh: String(x.sentenceZh || '').trim(),
        chinglish: e.mySaid ? '我当时说：' + e.mySaid : '',
        scenario: e.scenario, expressionId: e.id, repeatOf: first ? (first.repeatOf || first.id) : null, similarTo: [],
        declaredLearnedDate: null, source: 'conversation', createdAt: U.nowIso(),
      };
      const ne = { ...e, status: 'resolved', vocabId: vid, resolvedAt: U.nowIso(), better: phrase };
      await store.commit([
        { store: 'vocab', op: 'add', value: v },
        { store: 'expressions', op: 'put', value: ne },
        store.auditOp('resolve-expression', { id, vocabId: vid, phrase }),
      ], () => {
        store.state.vocab.push(v);
        store.state.expressions = store.state.expressions.map((y) => (y.id === id ? ne : y));
      });
      return v;
    },

    // ---------- 备份 ----------
    exportObject() {
      return {
        app: C.APP, schema: C.SCHEMA, version: C.VERSION, exportedAt: U.nowIso(),
        counts: { vocab: store.state.vocab.length, reviews: store.state.reviews.length, batches: store.state.batches.length, checkins: store.state.checkins.length, speaking: store.state.speaking.length, expressions: store.state.expressions.length, ratingFixes: store.state.ratingFixes.length },
        data: JSON.parse(JSON.stringify(Object.assign({}, store.state, { reviews: SL.engine.stripRatingFixes(store.state.reviews) }))),
      };
    },
    async markExported() { await store.setMeta({ lastExportAt: U.nowIso() }); store.emit(); },

    async mergeBackup(plan, reason) {
      const a = plan.add;
      a.expressions = a.expressions || [];
      a.ratingFixes = a.ratingFixes || [];
      const total = a.vocab.length + a.reviews.length + a.batches.length + a.batchUpdates.length + a.checkins.length + a.speaking.length + a.expressions.length + a.ratingFixes.length;
      if (!total) return 0;
      await store.snapshot(reason || '合并导入备份');
      const ops = [];
      a.vocab.forEach((v) => ops.push({ store: 'vocab', op: 'add', value: v }));
      a.reviews.forEach((r) => ops.push({ store: 'reviews', op: 'add', value: r }));
      a.batches.forEach((b) => ops.push({ store: 'batches', op: 'add', value: b }));
      a.batchUpdates.forEach((b) => ops.push({ store: 'batches', op: 'put', value: b }));
      a.checkins.forEach((c) => ops.push({ store: 'checkins', op: 'add', value: c }));
      a.speaking.forEach((s) => ops.push({ store: 'speaking', op: 'add', value: s }));
      a.expressions.forEach((x) => ops.push({ store: 'expressions', op: 'add', value: x }));
      a.ratingFixes.forEach((x) => ops.push({ store: 'ratingFixes', op: 'add', value: x }));
      const written = (store.meta.reviewsWritten || 0) + a.reviews.length;
      ops.push({ store: 'meta', op: 'put', value: { key: 'reviewsWritten', value: written } });
      ops.push(store.auditOp(reason ? 'recovery-pack' : 'merge-backup', { reason: reason || '', vocab: a.vocab.length, reviews: a.reviews.length, batches: a.batches.length + a.batchUpdates.length }));
      await SL.db.tx(ops).catch(async (e) => { await store.reload(); throw e; });
      await store.reload();
      return total;
    },

    // 历史恢复包：每个包只应用一次，只合并不覆盖，应用前自动快照
    async applyRecoveryPacks() {
      const out = [];
      let skipPacks = false;
      try { skipPacks = U.isTestClock() && new URLSearchParams(location.search).get('nopack') === '1'; } catch (e) { /* */ }
      if (skipPacks) return out;
      for (const p of SL.RECOVERY_PACKS || []) {
        const done = store.meta.appliedPacks || [];
        if (done.includes(p.id)) continue;
        const plan = SL.validate.planBackupMerge(store.state, { app: C.APP, data: p.data }, U.today());
        if (plan.errors && plan.errors.length) { out.push({ id: p.id, error: plan.errors.join('; ') }); continue; }
        const n = await store.mergeBackup(plan, '历史恢复包 ' + p.id);
        const info = {
          id: p.id, title: p.title, appliedAt: U.nowIso(), total: n,
          added: { vocab: plan.add.vocab.length, batches: plan.add.batches.length + plan.add.batchUpdates.length },
          skipped: plan.skip, conflicts: plan.conflicts,
        };
        await store.setMeta({ appliedPacks: done.concat([p.id]), ['pack:' + p.id]: info });
        out.push(info);
      }
      if (out.length) store.emit();
      return out;
    },

    async audit() { return (await SL.db.getAll('audit')).reverse(); },
    async snapshots() { return (await SL.db.getAll('snapshots')).reverse(); },
  };

  SL.store = store;
})(typeof window !== 'undefined' ? window : globalThis);
