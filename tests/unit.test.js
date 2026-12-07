/* SpeakLab 核心逻辑单元测试（Node 运行：node tests/unit.test.js）
 * 测试使用临时构造的样例，不会写入任何真实数据。 */
'use strict';
const path = require('path');
const root = path.join(__dirname, '..', 'js', 'core');
require(path.join(root, 'util.js'));
require(path.join(root, 'constants.js'));
require(path.join(root, 'engine.js'));
const SL = require(path.join(root, 'validate.js'));
const U = SL.util, E = SL.engine, V = SL.validate;

let pass = 0, fail = 0;
const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push(['PASS', name]); }
  catch (e) { fail++; results.push(['FAIL', name + ' → ' + e.message]); }
}
function eq(a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || '') + ' 期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a)); }
function ok(c, msg) { if (!c) throw new Error(msg || '断言失败'); }

const W = (id, batchDate, extra) => Object.assign({ id, batchId: 'B-' + batchDate.replace(/-/g, ''), batchDate, category: 'FIN', subcategory: '', phrase: 'phrase ' + id, meaning: '含义 ' + id, example: 'e', exampleZh: 'z' }, extra || {});
let seq = 0;
const R = (vocabId, date, rating, node, covered) => ({ id: 'r' + (++seq), ts: date + 'T10:00:' + String(seq % 60).padStart(2, '0') + '.' + String(seq).padStart(3, '0'), date, vocabId, node, coveredNodes: covered || (node === 'EXTRA' ? [] : [node]), rating });
const S = (vocab, reviews, extra) => Object.assign({ vocab, reviews: reviews || [], batches: [], checkins: [], speaking: [] }, extra || {});

// ---------- 日期 ----------
t('日期工具：加减天数跨月、星期判断', () => {
  eq(U.addDays('2026-11-25', 7), '2026-12-02');
  eq(U.addDays('2026-11-25', 30), '2026-12-25');
  eq(U.diffDays('2026-11-25', '2026-12-25'), 30);
  ok(U.isWeekend('2026-12-05') && U.isWeekend('2026-12-06') && !U.isWeekend('2026-12-07'));
  eq(U.weekStart('2026-12-06'), '2026-11-30');
  ok(!U.isValidDate('2026-02-30') && U.isValidDate('2026-02-28'));
});

// ---------- 自评修正 ----------
t('自评修正：叠加修正得到当前自评，保留最初自评；导出时还原原始成绩', () => {
  const r1 = R('a', '2026-12-04', 'hesitant', 'D0');
  const fixes = [{ id: 'F2', ts: '2026-12-04T12:00:00', reviewId: r1.id, from: 'fluent', to: 'unknown' }, { id: 'F1', ts: '2026-12-04T11:00:00', reviewId: r1.id, from: 'hesitant', to: 'fluent' }];
  const [x] = E.applyRatingFixes([r1], fixes);
  eq([x.rating, x.originalRating, x.corrections.length], ['unknown', 'hesitant', 2]);
  eq(r1.rating, 'hesitant', '原记录对象不能被改');
  const [y] = E.stripRatingFixes([x]);
  eq([y.rating, y.originalRating, y.corrections], ['hesitant', undefined, undefined]);
  const st = S([W('a', '2026-12-04')], [x]);
  const d = E.buildIndex(st, '2026-12-04').map.get('a');
  eq(d.status, 'unknown');
});

// ---------- 艾宾浩斯 ----------
t('复习节点按实际学习日期计算：D0/1/3/7/15/30', () => {
  const st = S([W('a', '2026-11-25')], [R('a', '2026-11-25', 'fluent', 'D0')]);
  const d = E.buildIndex(st, '2026-11-25').map.get('a');
  eq(d.learnedDate, '2026-11-25');
  eq(d.nodes.map((n) => n.due), ['2026-11-25', '2026-11-26', '2026-11-28', '2026-12-02', '2026-12-10', '2026-12-25']);
  eq(d.nextReviewDate, '2026-11-26');
});

t('推送 ≠ 学习：只入库未测试的词不排复习、不进队列、状态为未测', () => {
  const st = S([W('a', '2026-11-25')]);
  const idx = E.buildIndex(st, '2026-12-05');
  const d = idx.map.get('a');
  eq(d.learnedDate, null); eq(d.status, 'untested'); eq(d.outstanding.length, 0);
  const q = E.reviewQueue(idx);
  eq(q.yesterday.length + q.due.length + q.backlog.length + q.weak.length, 0);
});

t('学习晚于批次日期：以实际 D0 日期为准', () => {
  const st = S([W('a', '2026-11-25')], [R('a', '2026-11-27', 'fluent', 'D0')]);
  const d = E.buildIndex(st, '2026-11-28').map.get('a');
  eq(d.learnedDate, '2026-11-27');
  eq(d.nodes[1].due, '2026-11-28');
  ok(d.dueToday);
});

t('周末不顺延：周五学的词，周六 D+1 到期；周一未做则进入积压', () => {
  const st = S([W('a', '2026-12-04')], [R('a', '2026-12-04', 'fluent', 'D0')]);
  const sat = E.buildIndex(st, '2026-12-05');
  eq(E.reviewQueue(sat).yesterday.map((x) => x.id), ['a']);
  const mon = E.buildIndex(st, '2026-12-07');
  const d = mon.map.get('a');
  ok(d.overdue, '应为逾期');
  eq(d.outstanding.map((n) => n.key), ['D1', 'D3']);
  eq(E.reviewQueue(mon).backlog.map((x) => x.id), ['a']);
});

t('积压补做：一次复习覆盖所有已到期节点，下一节点仍按原学习日期', () => {
  const st = S([W('a', '2026-12-04')], [R('a', '2026-12-04', 'fluent', 'D0'), R('a', '2026-12-07', 'hesitant', 'D3', ['D1', 'D3'])]);
  const d = E.buildIndex(st, '2026-12-07').map.get('a');
  eq(d.outstanding.length, 0);
  eq(d.nodes.find((n) => n.key === 'D1').state, 'late');
  eq(d.nodes.find((n) => n.key === 'D3').state, 'onTime');
  eq(d.nextReviewDate, '2026-12-11');
});

t('每天优先昨日批次：昨天学的词进入 yesterday 分区，其他到期进入 due 分区', () => {
  const st = S([W('a', '2026-12-01'), W('b', '2026-12-03')], [R('a', '2026-12-01', 'fluent', 'D0'), R('b', '2026-12-03', 'fluent', 'D0'), R('a', '2026-12-02', 'fluent', 'D1')]);
  const q = E.reviewQueue(E.buildIndex(st, '2026-12-04'));
  eq(q.yesterday.map((x) => x.id), ['b']);
  eq(q.due.map((x) => x.id), ['a']);
});

// ---------- 薄弱词 ----------
t('犹豫/不会进入薄弱库，次日安排强化', () => {
  const st = S([W('a', '2026-12-01')], [R('a', '2026-12-01', 'hesitant', 'D0')]);
  const d1 = E.buildIndex(st, '2026-12-01').map.get('a');
  ok(d1.weak.inWeak); eq(d1.weak.nextDate, '2026-12-02'); ok(!d1.weak.due, '当天不重复强化');
  const d2 = E.buildIndex(st, '2026-12-02').map.get('a');
  ok(d2.weak.due);
});

t('连续两次（不同日期）熟练才退出薄弱库；同一天两次只算一次', () => {
  const rs = [R('a', '2026-12-01', 'unknown', 'D0'), R('a', '2026-12-02', 'fluent', 'D1'), R('a', '2026-12-02', 'fluent', 'EXTRA')];
  let d = E.buildIndex(S([W('a', '2026-12-01')], rs), '2026-12-02').map.get('a');
  ok(d.weak.inWeak, '同日两次熟练不应退出');
  rs.push(R('a', '2026-12-03', 'fluent', 'EXTRA'));
  d = E.buildIndex(S([W('a', '2026-12-01')], rs), '2026-12-03').map.get('a');
  ok(!d.weak.inWeak, '不同日期两次熟练应退出');
  eq(d.weak.errors, 1, '历史错误次数保留');
  ok(d.nextReviewDate, '退出后仍保留正常复习计划');
});

t('熟练中断：熟练→犹豫→熟练 不退出', () => {
  const rs = [R('a', '2026-12-01', 'hesitant', 'D0'), R('a', '2026-12-02', 'fluent', 'D1'), R('a', '2026-12-03', 'hesitant', 'EXTRA'), R('a', '2026-12-04', 'fluent', 'D3')];
  const d = E.buildIndex(S([W('a', '2026-12-01')], rs), '2026-12-04').map.get('a');
  ok(d.weak.inWeak); eq(d.weak.errors, 2);
});

t('未测试的词不会进入薄弱库，也不会被当作不会', () => {
  const st = S([W('a', '2026-12-01'), W('b', '2026-12-01')], [R('a', '2026-12-01', 'fluent', 'D0')]);
  const idx = E.buildIndex(st, '2026-12-03');
  const o = E.overview(st, idx);
  eq(o.unknown, 0); eq(o.untested, 1); eq(o.weak, 0);
});

// ---------- 统计 ----------
t('熟练率 = 熟练 ÷ 已测试（未测试不计入分母）', () => {
  const vs = ['a', 'b', 'c', 'd'].map((x) => W(x, '2026-12-01'));
  const rs = [R('a', '2026-12-01', 'fluent', 'D0'), R('b', '2026-12-01', 'unknown', 'D0')];
  const st = S(vs, rs);
  const o = E.overview(st, E.buildIndex(st, '2026-12-01'));
  eq([o.total, o.tested, o.fluent, o.untested], [4, 2, 1, 2]);
  eq(o.fluentRate, 0.5);
  ok(o.sampleLow, '样本不足应标注');
});

t('额外练习词不计入正式统计', () => {
  const st = S([W('a', '2026-12-01'), Object.assign(W('p', '2026-11-20'), { practice: true, batchDate: null })], [R('p', '2026-12-01', 'fluent', 'D0')]);
  const o = E.overview(st, E.buildIndex(st, '2026-12-01'));
  eq(o.total, 1); eq(o.tested, 0); eq(o.practice, 1);
});

// ---------- 打卡 ----------
t('打卡：只有用户确认且当天有测试记录才算；连续天数正确', () => {
  const st = S([W('a', '2026-12-01')], [R('a', '2026-12-01', 'fluent', 'D0'), R('a', '2026-12-02', 'fluent', 'D1'), R('a', '2026-12-04', 'fluent', 'D3')], {
    checkins: [
      { date: '2026-12-01', confirmed: true, confirmedAt: 'x' },
      { date: '2026-12-02', confirmed: true, confirmedAt: 'x' },
      { date: '2026-12-03', confirmed: true, confirmedAt: 'x' }, // 无记录 → 无效
      { date: '2026-12-04', confirmed: false }, // 未确认 → 无效
    ],
  });
  eq(E.validCheckins(st), ['2026-12-01', '2026-12-02']);
  eq(E.streak(E.validCheckins(st), '2026-12-03'), 2);
  eq(E.streak(E.validCheckins(st), '2026-12-05'), 0);
});

// ---------- 导入校验 ----------
const items = (n, pre) => Array.from({ length: n }, (_, i) => ({ category: 'Finance & FP&A', subcategory: 'Cash Flow', phrase: (pre || 'p') + ' ' + i, meaning: '中' + i, example: 'ex', exampleZh: 'zh' }));

t('导入：周末日期被拒绝', () => {
  const p = V.planBatchImport(S([]), { date: '2026-12-05', items: items(15), today: '2026-12-05' });
  ok(p.errors.some((e) => /周六、周日不新增/.test(e)));
});
t('导入：未来日期被拒绝', () => {
  const p = V.planBatchImport(S([]), { date: '2026-12-08', items: items(15), today: '2026-12-05' });
  ok(p.errors.some((e) => /未来/.test(e)));
});
t('导入：正式起点前的日期被拒绝（示范搭配只能作为额外练习）', () => {
  const p = V.planBatchImport(S([]), { date: '2026-11-24', items: items(5), today: '2026-12-05' });
  ok(p.errors.some((e) => /正式批次从/.test(e)));
  const p2 = V.planBatchImport(S([]), { items: items(5, 'demo'), practice: true, today: '2026-12-05' });
  eq(p2.errors, []); eq(p2.toAdd.length, 5); ok(p2.toAdd.every((v) => v.practice && v.id.startsWith('PR-')));
});
t('导入：自动生成唯一编号 SL-日期-序号', () => {
  const p = V.planBatchImport(S([]), { date: '2026-12-04', items: items(15), today: '2026-12-05' });
  eq(p.errors, []); eq(p.toAdd.length, 15); eq(p.toAdd[0].id, 'SL-20261204-01'); eq(p.toAdd[14].id, 'SL-20261204-15');
  eq(new Set(p.toAdd.map((v) => v.id)).size, 15);
});
t('导入：同一批次不得重复导入', () => {
  const st = S([], [], { batches: [{ id: 'B-20261204', date: '2026-12-04', status: 'complete', count: 15 }] });
  const p = V.planBatchImport(st, { date: '2026-12-04', items: items(15, 'q'), today: '2026-12-05' });
  ok(p.errors.some((e) => /已经导入过/.test(e)));
});
t('导入：待补录批次可以补录', () => {
  const st = S([], [], { batches: [{ id: 'B-20261125', date: '2026-11-25', status: 'pending', count: 0 }] });
  const p = V.planBatchImport(st, { date: '2026-11-25', items: items(15), today: '2026-12-05' });
  eq(p.errors, []); eq(p.batch.status, 'complete'); ok(p.batch.filledFromPending);
});
t('导入：同一批次内已有的搭配不重复入库（大小写、空格不敏感）', () => {
  const st = S([Object.assign(W('x', '2026-12-02'), { phrase: 'Cash Flow Forecast' })]);
  const p = V.planBatchImport(st, { date: '2026-12-02', items: [{ category: 'FIN', phrase: '  cash  flow forecast ', meaning: 'm' }], today: '2026-12-05' });
  eq(p.toAdd.length, 0); ok(p.rows[0].errors.some((e) => /同一批次已有相同搭配/.test(e)));
});
t('导入：不同日期重复推送的同一搭配保留为“重复推送”，并指向第一次出现', () => {
  const st = S([Object.assign(W('SL-20261125-09', '2026-11-25'), { phrase: 'Scale up production' })]);
  const p = V.planBatchImport(st, { date: '2026-12-04', items: [{ category: 'TECH', phrase: 'scale up production', meaning: '扩大生产规模' }], today: '2026-12-05' });
  eq(p.toAdd.length, 1); eq(p.toAdd[0].repeatOf, 'SL-20261125-09');
});
t('导入：相近表达（不同语境）单独计数并标注', () => {
  const st = S([Object.assign(W('a1', '2026-11-25'), { phrase: 'Keep someone in the loop' }), Object.assign(W('a2', '2026-11-25'), { phrase: 'Revise the forecast' })]);
  const p = V.planBatchImport(st, { date: '2026-12-04', items: [{ category: 'WORK', phrase: 'Keep everyone in the loop', meaning: 'm' }, { category: 'FIN', phrase: 'Revise the revenue forecast', meaning: 'm' }], today: '2026-12-05' });
  eq(p.toAdd.length, 2); eq(p.toAdd[0].repeatOf, null); eq(p.toAdd[0].similarTo, ['a1']); eq(p.toAdd[1].similarTo, ['a2']);
});
t('统计：推送记录数、独立搭配数、重复次数；状态取同一搭配最近一次测试', () => {
  const vs = [Object.assign(W('a', '2026-11-25'), { phrase: 'Scale up production' }), Object.assign(W('b', '2026-12-04'), { phrase: 'Scale up production', repeatOf: 'a' }), W('c', '2026-12-04')];
  const rs = [R('a', '2026-11-25', 'unknown', 'D0'), R('b', '2026-12-04', 'fluent', 'D0')];
  const st = S(vs, rs);
  const o = E.overview(st, E.buildIndex(st, '2026-12-05'));
  eq([o.records, o.total, o.repeats, o.tested, o.fluent, o.unknown, o.untested], [3, 2, 1, 1, 1, 0, 1]);
  eq(o.fluentRate, 1);
});
t('导入：同一份文件内重复的行也会被拦截', () => {
  const p = V.planBatchImport(S([]), { date: '2026-12-02', items: [{ category: 'FIN', phrase: 'A b', meaning: 'm' }, { category: 'FIN', phrase: 'a B', meaning: 'm' }], today: '2026-12-05' });
  eq(p.toAdd.length, 1);
});
t('导入：编号冲突被拦截', () => {
  const st = S([W('SL-20261201-01', '2026-12-01')]);
  const p = V.planBatchImport(st, { date: '2026-12-02', items: [{ id: 'SL-20261201-01', category: 'FIN', phrase: 'zzz', meaning: 'm' }], today: '2026-12-05' });
  eq(p.toAdd.length, 0); ok(p.rows[0].errors.some((e) => /已存在/.test(e)));
});
t('导入：相同内容换日期再导入会被识别', () => {
  const p1 = V.planBatchImport(S([]), { date: '2026-12-01', items: items(3, 'dup'), today: '2026-12-05' });
  const st = S([], [], { batches: [Object.assign({}, p1.batch, { fingerprint: U.hash(['dup 0', 'dup 1', 'dup 2'].join('|')) })] });
  const p2 = V.planBatchImport(st, { date: '2026-12-02', items: items(3, 'dup'), today: '2026-12-05' });
  ok(p2.errors.length > 0);
});
t('导入：识别中文表头的 Excel 粘贴（TSV）', () => {
  const txt = '分类\t子类\t英文搭配\t中文含义\t英文例句\t中文翻译\nFinance & FP&A\tCash Flow\tfree cash flow\t自由现金流\tFCF improved.\t自由现金流改善了。';
  const r = V.parseItemsText(txt);
  eq(r.items.length, 1); eq(r.items[0].phrase, 'free cash flow'); eq(r.items[0].exampleZh, '自由现金流改善了。');
});
t('导入：声明的学习日期被单独标注，状态仍为未测', () => {
  const p = V.planBatchImport(S([]), { date: '2026-11-25', items: items(1), declaredLearnedDate: '2026-11-25', today: '2026-12-05' });
  const st = S(p.toAdd);
  const d = E.buildIndex(st, '2026-12-05').map.get(p.toAdd[0].id);
  eq(d.learnedSource, 'declared'); eq(d.status, 'untested'); ok(d.overdue);
  eq(d.nodes[0].state, 'declared');
});

// ---------- 备份合并 ----------
t('备份合并：已存在记录不覆盖，孤立成绩被拒绝', () => {
  const st = S([W('a', '2026-12-01')], [R('a', '2026-12-01', 'fluent', 'D0')]);
  const existingId = st.reviews[0].id;
  const backup = { app: 'SpeakLab', data: { vocab: [Object.assign(W('a', '2026-12-01'), { phrase: 'changed' }), W('b', '2026-12-01')],
    reviews: [Object.assign({}, st.reviews[0], { rating: 'unknown' }), R('b', '2026-12-02', 'hesitant', 'D0'), R('ghost', '2026-12-02', 'fluent', 'D0')], batches: [], checkins: [], speaking: [] } };
  const p = V.planBackupMerge(st, backup, '2026-12-05');
  eq(p.add.vocab.map((v) => v.id), ['b']);
  eq(p.add.reviews.length, 1);
  ok(!p.add.reviews.some((r) => r.id === existingId), '已存在成绩不得被覆盖');
  ok(p.conflicts.some((c) => /编号冲突/.test(c)));
  ok(p.conflicts.some((c) => /不存在/.test(c)));
});
t('备份合并：未来日期成绩被拒绝', () => {
  const st = S([W('a', '2026-12-01')]);
  const p = V.planBackupMerge(st, { app: 'SpeakLab', data: { vocab: [], reviews: [R('a', '2026-12-09', 'fluent', 'D0')] } }, '2026-12-05');
  eq(p.add.reviews.length, 0);
});

// ---------- 数据校验 ----------
t('全量数据校验：干净数据全部通过', () => {
  const st = S([W('a', '2026-12-01')], [R('a', '2026-12-01', 'fluent', 'D0')], { batches: [{ id: 'B-20261201', date: '2026-12-01', status: 'complete', count: 1 }], checkins: [{ date: '2026-12-01', confirmed: true, confirmedAt: 'x' }] });
  const res = V.integrityChecks(st, '2026-12-05', { reviewsWritten: 1 });
  const bad = res.filter((r) => !r.ok);
  eq(bad.map((b) => b.name), []);
  ok(res.length >= 10);
});
t('全量数据校验：成绩丢失、重复编号、无记录打卡都能发现', () => {
  const st = S([W('a', '2026-12-01'), W('a', '2026-12-01')], [], { checkins: [{ date: '2026-12-02', confirmed: true }] });
  const res = V.integrityChecks(st, '2026-12-05', { reviewsWritten: 3 });
  const bad = res.filter((r) => !r.ok).map((r) => r.name);
  ok(bad.includes('词汇编号唯一'));
  ok(bad.includes('历史成绩未被覆盖/删除'));
  ok(bad.includes('打卡均为用户确认且有学习记录'));
});

// ---------- 趋势 ----------
t('趋势：每周新增/测试/熟练率按原始记录回放', () => {
  const vs = [W('a', '2026-11-25'), W('b', '2026-11-25'), W('c', '2026-12-01')];
  const rs = [R('a', '2026-11-25', 'fluent', 'D0'), R('b', '2026-11-26', 'unknown', 'D0'), R('c', '2026-12-01', 'fluent', 'D0'), R('b', '2026-12-02', 'fluent', 'EXTRA')];
  const st = S(vs, rs);
  const idx = E.buildIndex(st, '2026-12-05');
  const { weeks } = E.weeklySeries(st, idx, '2026-12-05');
  eq(weeks.map((w) => w.start), ['2026-11-23', '2026-11-30']);
  eq(weeks.map((w) => w.newWords), [2, 1]);
  eq(weeks.map((w) => w.tested), [2, 2]);
  eq(weeks[0].rate, 0.5); eq(weeks[1].rate, 1);
});
t('月度总结：样本不足标注、不编造建议', () => {
  const st = S([W('a', '2026-12-01')], [R('a', '2026-12-01', 'unknown', 'D0')]);
  const s = E.monthlySummary(st, E.buildIndex(st, '2026-12-05'), '2026-12');
  ok(s.sampleLow); eq(s.newWords, 1); eq(s.tested, 1); eq(s.topWeak.length, 1);
  const empty = E.monthlySummary(S([]), E.buildIndex(S([]), '2026-12-05'), '2026-11');
  ok(empty.tips.some((x) => /没有任何测试记录/.test(x)));
});

results.forEach(([s, n]) => console.log((s === 'PASS' ? '  ✓ ' : '  ✗ ') + n));
console.log(`\n单元测试：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
