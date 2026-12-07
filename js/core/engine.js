/* SpeakLab — 学习引擎（纯函数，无副作用）
 *
 * 核心原则：所有“状态”都从原始记录推导，不单独存储，因此所有统计都可追溯。
 *  - 掌握状态 = 最近一次真实测试的自评结果；没有测试 = 未测（不是“不会”）。
 *  - 实际学习日期 = 第一条 D0 测试记录的日期；或用户在补录时明确声明的学习日期（会单独标注）。
 *  - 复习节点 = 实际学习日期 + 固定天数；周末不顺延；未完成的进入积压。
 *  - 薄弱词 = 曾被评为犹豫/不会，且之后尚未在“两个不同日期”连续评为熟练。
 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util;
  const C = SL.C;

  const byTs = (a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0);

  // ---------- 薄弱词状态机 ----------
  function weakWalk(revs) {
    const w = { inWeak: false, streak: 0, lastStreakDay: null, errors: 0, enteredDate: null, exitedDate: null, lastTestDate: null, everWeak: false };
    for (const r of revs) applyWeak(w, r);
    return w;
  }
  function applyWeak(w, r) {
    w.lastTestDate = r.date;
    if (r.rating === 'hesitant' || r.rating === 'unknown') {
      w.errors++;
      if (!w.inWeak) { w.inWeak = true; w.enteredDate = r.date; w.exitedDate = null; }
      w.everWeak = true;
      w.streak = 0; w.lastStreakDay = null;
    } else if (r.rating === 'fluent' && w.inWeak) {
      if (w.lastStreakDay !== r.date) { w.streak++; w.lastStreakDay = r.date; }
      if (w.streak >= 2) { w.inWeak = false; w.exitedDate = r.date; w.streak = 0; w.lastStreakDay = null; }
    }
  }

  // ---------- 自评修正 ----------
  // 原始成绩只增不改；修正单独记录，读取时按时间顺序叠加，得到“当前自评”，并保留最初自评与每次修正。
  function applyRatingFixes(reviews, fixes) {
    const by = new Map();
    (fixes || []).forEach((f) => { if (!by.has(f.reviewId)) by.set(f.reviewId, []); by.get(f.reviewId).push(f); });
    if (!by.size) return reviews.slice();
    return reviews.map((r) => {
      const fs = by.get(r.id);
      if (!fs) return r;
      const all = (r.corrections || []).concat(fs.map((f) => ({ id: f.id, ts: f.ts, from: f.from, to: f.to }))).sort((a, b) => (a.ts < b.ts ? -1 : 1));
      return Object.assign({}, r, { rating: all[all.length - 1].to, originalRating: r.originalRating || r.rating, corrections: all });
    });
  }
  function stripRatingFixes(reviews) {
    return reviews.map((r) => {
      if (!r.corrections) return r;
      const o = Object.assign({}, r, { rating: r.originalRating || r.rating });
      delete o.originalRating; delete o.corrections;
      return o;
    });
  }

  // ---------- 单词推导 ----------
  function deriveWord(word, revs, today) {
    revs = (revs || []).slice().sort(byTs);
    const srs = revs.filter((r) => r.node !== C.EXTRA);
    const d0rec = srs.find((r) => (r.coveredNodes || [r.node]).includes('D0'));
    let learnedDate = null, learnedSource = null;
    if (d0rec) { learnedDate = d0rec.date; learnedSource = 'test'; }
    else if (word.declaredLearnedDate) { learnedDate = word.declaredLearnedDate; learnedSource = 'declared'; }

    const doneMap = {};
    if (learnedSource === 'declared') doneMap.D0 = { date: word.declaredLearnedDate, declared: true };
    for (const r of srs) {
      for (const k of r.coveredNodes || [r.node]) if (!doneMap[k]) doneMap[k] = { date: r.date, reviewId: r.id };
    }

    const nodes = C.NODES.map((n) => {
      const due = learnedDate ? U.addDays(learnedDate, n.offset) : null;
      const done = doneMap[n.key] || null;
      let state = 'pending';
      if (!learnedDate) state = 'notLearned';
      else if (done) state = done.declared ? 'declared' : (done.date <= due ? 'onTime' : 'late');
      else if (due < today) state = 'overdue';
      else if (due === today) state = 'dueToday';
      else state = 'upcoming';
      return { key: n.key, offset: n.offset, due, doneDate: done ? done.date : null, declared: !!(done && done.declared), state };
    });

    const outstanding = nodes.filter((n) => n.state === 'overdue' || n.state === 'dueToday');
    const next = nodes.find((n) => !n.doneDate && n.due);
    const last = revs[revs.length - 1] || null;
    const weak = weakWalk(revs);
    const nextWeakDate = weak.inWeak ? U.addDays(weak.lastTestDate, 1) : null;

    return {
      id: word.id,
      word,
      reviews: revs,
      tested: revs.length > 0,
      status: last ? last.rating : 'untested',
      lastTestDate: last ? last.date : null,
      learnedDate,
      learnedSource,
      nodes,
      completedNodes: nodes.filter((n) => n.doneDate).map((n) => n.key),
      outstanding,
      overdue: outstanding.some((n) => n.state === 'overdue'),
      dueToday: outstanding.length > 0 && !outstanding.some((n) => n.state === 'overdue'),
      nextReviewDate: next ? next.due : null,
      allNodesDone: !!learnedDate && nodes.every((n) => n.doneDate),
      weak: { inWeak: weak.inWeak, errors: weak.errors, everWeak: weak.everWeak, enteredDate: weak.enteredDate, exitedDate: weak.exitedDate, streak: weak.streak, nextDate: nextWeakDate, due: weak.inWeak && nextWeakDate <= today },
      testedToday: !!last && revs.some((r) => r.date === today),
    };
  }

  // ---------- 全量索引 ----------
  function buildIndex(state, today) {
    today = today || U.today();
    const revByWord = U.groupBy(state.reviews, (r) => r.vocabId);
    const words = state.vocab.map((w) => deriveWord(w, revByWord.get(w.id), today));
    const map = new Map(words.map((d) => [d.id, d]));
    const official = words.filter((d) => !d.word.practice);
    // 独立搭配：同一英文搭配在不同日期重复推送，只算一个独立词；状态取所有记录中最近一次测试
    const gm = new Map();
    for (const d of official) {
      const k = U.normPhrase(d.word.phrase);
      d.key = k;
      if (!gm.has(k)) gm.set(k, { key: k, records: [], first: d });
      gm.get(k).records.push(d);
    }
    const groups = [...gm.values()].map((g) => {
      let last = null;
      g.records.forEach((d) => { const r = d.reviews[d.reviews.length - 1]; if (r && (!last || r.ts > last.ts)) last = r; });
      g.status = last ? last.rating : 'untested';
      g.tested = !!last;
      g.category = g.first.word.category;
      g.inWeak = g.records.some((d) => d.weak.inWeak);
      g.pushes = g.records.length;
      return g;
    });
    return { today, words, map, official, revByWord, groups };
  }

  // ---------- 今日复习队列 ----------
  // 顺序：昨日批次 → 薄弱强化 → 今日到期 → 积压（最早的优先）
  function reviewQueue(idx) {
    const today = idx.today, yesterday = U.addDays(today, -1);
    const sections = { yesterday: [], weak: [], due: [], backlog: [] };
    const inSrs = new Set();
    for (const d of idx.official) {
      if (!d.learnedDate || !d.outstanding.length) continue;
      inSrs.add(d.id);
      const item = { id: d.id, nodes: d.outstanding.map((n) => n.key), late: d.overdue, oldestDue: d.outstanding[0].due };
      if (d.learnedDate === yesterday && item.nodes.includes('D1')) sections.yesterday.push(item);
      else if (d.overdue) sections.backlog.push(item);
      else sections.due.push(item);
    }
    for (const d of idx.official) {
      if (d.weak.due && !inSrs.has(d.id)) sections.weak.push({ id: d.id, nodes: [C.EXTRA], late: false, oldestDue: d.weak.nextDate });
    }
    sections.backlog.sort((a, b) => (a.oldestDue < b.oldestDue ? -1 : 1));
    sections.weak.sort((a, b) => (idx.map.get(b.id).weak.errors - idx.map.get(a.id).weak.errors));
    return sections;
  }

  // 一次 SRS 复习覆盖哪些节点：截至今天所有到期未完成的节点
  function nodesToCover(d) {
    return d.outstanding.map((n) => n.key);
  }

  // ---------- 打卡 ----------
  function reviewCountByDate(state) {
    const m = {};
    for (const r of state.reviews) m[r.date] = (m[r.date] || 0) + 1;
    return m;
  }
  function validCheckins(state) {
    const cnt = reviewCountByDate(state);
    return state.checkins
      .filter((c) => c.confirmed && cnt[c.date] > 0)
      .map((c) => c.date)
      .sort();
  }
  function streak(validDates, today) {
    const set = new Set(validDates);
    let d = set.has(today) ? today : U.addDays(today, -1);
    let n = 0;
    while (set.has(d)) { n++; d = U.addDays(d, -1); }
    return n;
  }
  function longestStreak(validDates) {
    let best = 0, cur = 0, prev = null;
    for (const d of validDates) {
      cur = prev && U.diffDays(prev, d) === 1 ? cur + 1 : 1;
      best = Math.max(best, cur); prev = d;
    }
    return best;
  }

  // ---------- Dashboard 指标 ----------
  function overview(state, idx) {
    const o = idx.official;
    const G = idx.groups;
    const count = (s) => G.filter((g) => g.status === s).length;
    const tested = G.filter((g) => g.tested).length;
    const fluent = count('fluent');
    const valid = validCheckins(state);
    const todayRevs = state.reviews.filter((r) => r.date === idx.today);
    const todayCheckin = state.checkins.find((c) => c.date === idx.today) || null;
    const q = reviewQueue(idx);
    return {
      total: G.length,
      records: o.length,
      repeats: o.length - G.length,
      repeated: G.filter((g) => g.pushes > 1).map((g) => ({ phrase: g.first.word.phrase, pushes: g.pushes, ids: g.records.map((d) => d.id) })),
      daily: o.filter((d) => (d.word.kind || 'daily') === 'daily').length,
      conversation: o.filter((d) => d.word.kind === 'conversation').length,
      patterns: o.filter((d) => d.word.kind === 'pattern').length,
      tested,
      fluent,
      hesitant: count('hesitant'),
      unknown: count('unknown'),
      untested: count('untested'),
      fluentRate: tested ? fluent / tested : null,
      sampleLow: tested < C.SAMPLE_MIN,
      dueToday: o.filter((d) => d.dueToday).length,
      overdue: o.filter((d) => d.overdue).length,
      weak: G.filter((g) => g.inWeak).length,
      weakDue: q.weak.length,
      notLearned: o.filter((d) => !d.learnedDate).length,
      declared: o.filter((d) => d.learnedSource === 'declared').length,
      todayReviews: todayRevs.length,
      todayWords: new Set(todayRevs.map((r) => r.vocabId)).size,
      todayCheckin,
      todayValid: valid.includes(idx.today),
      checkinDays: valid.length,
      streak: streak(valid, idx.today),
      longest: longestStreak(valid),
      practice: idx.words.length - o.length,
      pendingBatches: state.batches.filter((b) => b.status === 'pending').length,
      queue: q,
    };
  }

  function categoryBreakdown(idx) {
    return C.CATEGORIES.map((c) => {
      const ws = idx.groups.filter((g) => g.category === c.key);
      const r = { key: c.key, name: c.name, cn: c.cn, color: c.color, total: ws.length, fluent: 0, hesitant: 0, unknown: 0, untested: 0 };
      ws.forEach((g) => r[g.status]++);
      r.tested = r.total - r.untested;
      r.rate = r.tested ? r.fluent / r.tested : null;
      return r;
    });
  }

  // ---------- 趋势（按日回放原始记录） ----------
  function firstDataDate(state, today) {
    const ds = [C.OFFICIAL_START];
    state.vocab.forEach((w) => { if (!w.practice && w.batchDate) ds.push(w.batchDate); });
    state.reviews.forEach((r) => ds.push(r.date));
    const m = ds.sort()[0];
    return m > today ? today : m;
  }

  // 每天结束时的快照：已测/熟练/薄弱/积压
  function dailySeries(state, idx, from, to) {
    const officialIds = new Set(idx.official.map((d) => d.id));
    const revs = state.reviews.filter((r) => officialIds.has(r.vocabId) && r.date <= to).slice().sort(byTs);
    const lastRating = new Map();
    const weak = new Map();
    let ri = 0;
    const days = U.range(from, to);
    // 先把 from 之前的记录灌进去
    const keyOf = (id) => idx.map.get(id).key;
    const apply = (r) => {
      lastRating.set(keyOf(r.vocabId), r.rating);
      if (!weak.has(r.vocabId)) weak.set(r.vocabId, { inWeak: false, streak: 0, lastStreakDay: null, errors: 0 });
      applyWeak(weak.get(r.vocabId), r);
    };
    while (ri < revs.length && revs[ri].date < from) apply(revs[ri++]);

    const nodeList = [];
    idx.official.forEach((d) => d.nodes.forEach((n) => { if (n.due && n.key !== 'D0') nodeList.push(n); }));

    return days.map((day) => {
      while (ri < revs.length && revs[ri].date === day) apply(revs[ri++]);
      let fluent = 0, tested = 0, weakN = 0;
      lastRating.forEach((v) => { tested++; if (v === 'fluent') fluent++; });
      weak.forEach((w) => { if (w.inWeak) weakN++; });
      let backlog = 0;
      for (const n of nodeList) if (n.due < day && (!n.doneDate || n.doneDate > day) && !n.declared) backlog++;
      return { date: day, tested, fluent, rate: tested ? fluent / tested : null, weak: weakN, backlog, reviews: (state.reviews.filter((r) => r.date === day).length) };
    });
  }

  function weeklySeries(state, idx, today) {
    const from = U.weekStart(firstDataDate(state, today));
    const to = today;
    const daily = dailySeries(state, idx, from, to);
    const weeks = [];
    for (let ws = from; ws <= to; ws = U.addDays(ws, 7)) {
      const we = U.addDays(ws, 6);
      const end = we > to ? to : we;
      const inWeek = (d) => d >= ws && d <= we;
      const newWords = idx.official.filter((d) => d.word.batchDate && inWeek(d.word.batchDate)).length;
      const testedIds = new Set(state.reviews.filter((r) => inWeek(r.date) && idx.map.has(r.vocabId) && !idx.map.get(r.vocabId).word.practice).map((r) => idx.map.get(r.vocabId).key));
      const snap = daily.find((x) => x.date === end);
      // 复习完成率：本周到期（且已到期）的 D+1 及以后节点
      let dueN = 0, doneN = 0, onTime = 0;
      idx.official.forEach((d) => d.nodes.forEach((n) => {
        if (n.key === 'D0' || !n.due || n.declared) return;
        if (inWeek(n.due) && n.due <= today) {
          dueN++;
          if (n.doneDate) { doneN++; if (n.doneDate <= n.due) onTime++; }
        }
      }));
      weeks.push({
        start: ws, end, label: U.shortDate(ws),
        newWords, tested: testedIds.size,
        rate: snap ? snap.rate : null, cumTested: snap ? snap.tested : 0,
        weak: snap ? snap.weak : 0, backlog: snap ? snap.backlog : 0,
        dueN, doneN, onTime, completion: dueN ? doneN / dueN : null,
      });
    }
    return { weeks, daily };
  }

  // ---------- 月度总结 ----------
  function monthlySummary(state, idx, month) {
    const inM = (d) => d && d.slice(0, 7) === month;
    const official = idx.official;
    const newWords = official.filter((d) => inM(d.word.batchDate));
    const mRevs = state.reviews.filter((r) => inM(r.date) && idx.map.has(r.vocabId) && !idx.map.get(r.vocabId).word.practice);
    const testedIds = new Set(mRevs.map((r) => idx.map.get(r.vocabId).key));

    const cats = C.CATEGORIES.map((c) => {
      // 月末（或今天）为止该类别的熟练率
      const ws = official.filter((d) => d.word.category === c.key);
      let tested = 0, fluent = 0;
      const lastDay = month === idx.today.slice(0, 7) ? idx.today : U.addDays(U.fmt(new Date(+month.slice(0, 4), +month.slice(5, 7), 1)), -1);
      ws.forEach((d) => {
        const rs = d.reviews.filter((r) => r.date <= lastDay);
        if (rs.length) { tested++; if (rs[rs.length - 1].rating === 'fluent') fluent++; }
      });
      const monthTests = mRevs.filter((r) => idx.map.get(r.vocabId).word.category === c.key);
      return { key: c.key, name: c.name, tested, fluent, rate: tested ? fluent / tested : null, monthTests: monthTests.length, monthFluent: monthTests.filter((r) => r.rating === 'fluent').length };
    });

    const errCount = new Map();
    mRevs.forEach((r) => { if (r.rating !== 'fluent') errCount.set(r.vocabId, (errCount.get(r.vocabId) || 0) + 1); });
    const topWeak = [...errCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, n]) => ({ id, n, d: idx.map.get(id) }));

    let dueN = 0, doneN = 0, onTime = 0;
    official.forEach((d) => d.nodes.forEach((n) => {
      if (n.key === 'D0' || !n.due || n.declared || !inM(n.due) || n.due > idx.today) return;
      dueN++; if (n.doneDate) { doneN++; if (n.doneDate <= n.due) onTime++; }
    }));

    const speaking = state.speaking.filter((s) => inM(s.date));
    const valid = validCheckins(state).filter(inM);

    const ratings = { fluent: 0, hesitant: 0, unknown: 0 };
    mRevs.forEach((r) => ratings[r.rating]++);

    // 下月建议：只基于真实数据的规则，不编造
    const tips = [];
    const testedCats = cats.filter((c) => c.tested >= 10);
    if (!mRevs.length) tips.push('本月没有任何测试记录，先恢复每日复习，再谈提升。');
    if (testedCats.length) {
      const worst = testedCats.slice().sort((a, b) => a.rate - b.rate)[0];
      tips.push(`熟练率最低的类别是 ${worst.name}（${U.pct(worst.fluent, worst.tested)}），下月优先加强。`);
    }
    if (dueN && doneN / dueN < 0.8) tips.push(`复习节点完成率只有 ${U.pct(doneN, dueN)}，建议每天先清积压再学新词。`);
    if (topWeak.length) tips.push(`高频薄弱搭配建议做成口语句子反复说：${topWeak.slice(0, 3).map((t) => t.d.word.phrase).join('；')}。`);
    if (speaking.length < 8) tips.push(`本月口语训练记录 ${speaking.length} 次，建议每个工作日都有 60–90 秒输出。`);
    const pend = state.batches.filter((b) => b.status === 'pending' && inM(b.date)).length;
    if (pend) tips.push(`本月有 ${pend} 个批次仍是“待补录”，补录后统计才完整。`);

    return {
      month, newWords: newWords.length, tested: testedIds.size, tests: mRevs.length, ratings, cats, topWeak,
      dueN, doneN, onTime, speaking, checkinDays: valid.length,
      sampleLow: testedIds.size < C.SAMPLE_MIN, tips,
    };
  }

  SL.engine = { applyRatingFixes, stripRatingFixes, deriveWord, buildIndex, reviewQueue, nodesToCover, weakWalk, validCheckins, streak, longestStreak, reviewCountByDate, overview, categoryBreakdown, dailySeries, weeklySeries, monthlySummary, firstDataDate };
  if (typeof module !== 'undefined') module.exports = SL;
})(typeof window !== 'undefined' ? window : globalThis);
