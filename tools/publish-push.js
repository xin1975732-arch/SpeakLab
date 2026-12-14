/* 发布一天的推送：node tools/publish-push.js pushes/drafts/YYYY-MM-DD.json
 * 草稿格式：{ "date": "YYYY-MM-DD",
 *   "items": [ 5 个（2026-12-14 及以前为 15 个） {category, subcategory, phrase, meaning, example, exampleZh, chinglish} ],
 *   "patterns": [ 1–3 个（以前 3–5 个） {type: 提问|回答|思考|回应|澄清|过渡|总结, pattern, meaning, example, exampleZh, usage} ] }
 * 只补充句式：草稿只写 date + patterns，且当天已发布过搭配，则把句式追加到当天的推送文件。
 * 与历史恢复包和以往推送比对：同一搭配不得再次推送（相近表达只提示）。校验通过才写入 pushes/ 并更新 index.json。 */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
['util', 'constants', 'engine', 'validate'].forEach((f) => require(path.join(root, 'js', 'core', f + '.js')));
const SL = globalThis.SL, U = SL.util, V = SL.validate, C = SL.C;

const draftPath = process.argv[2];
if (!draftPath) { console.error('用法：node tools/publish-push.js <草稿.json>'); process.exit(1); }
const draft = JSON.parse(fs.readFileSync(draftPath, 'utf8'));
const date = draft.date;
const today = process.env.SPEAKLAB_TODAY || date;

// 已有词：恢复包 + 以往推送
const vocab = [];
const tsv = U.parseDelimited(fs.readFileSync(path.join(root, 'tools', 'recovery-source-20261205.tsv'), 'utf8'));
const h = tsv.shift();
tsv.forEach((r) => { const o = Object.fromEntries(h.map((k, i) => [k, r[i]])); vocab.push({ id: 'R-' + o.date + '-' + o.no, batchId: 'B-' + o.date.replace(/-/g, ''), batchDate: o.date, phrase: o.phrase }); });
const pushDir = path.join(root, 'pushes');
const idxPath = path.join(pushDir, 'index.json');
const index = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : { app: 'SpeakLab', pushes: [] };
index.pushes.filter((p) => p.date !== date).forEach((p) => {
  JSON.parse(fs.readFileSync(path.join(root, p.file), 'utf8')).items.forEach((it, i) => vocab.push({ id: 'P-' + p.date + '-' + i, batchId: 'B-' + p.date.replace(/-/g, ''), batchDate: p.date, phrase: it.phrase }));
});

const PATTERN_TYPES = ['提问', '回答', '思考', '回应', '澄清', '过渡', '总结'];
const existing = index.pushes.find((p) => p.date === date);
const patternsOnly = !draft.items && Array.isArray(draft.patterns) && existing;
// 以往句式也纳入查重
index.pushes.forEach((p) => {
  const f = JSON.parse(fs.readFileSync(path.join(root, p.file), 'utf8'));
  (f.patterns || []).forEach((x, i) => vocab.push({ id: 'PP-' + p.date + '-' + i, batchId: 'PT-' + p.date.replace(/-/g, ''), batchDate: p.date, phrase: x.pattern }));
});
function checkPatterns(errors) {
  const ps = draft.patterns || [];
  const pMin = date < C.DAILY_NEW_FROM ? 3 : 1, pMax = date < C.DAILY_NEW_FROM ? 5 : 3;
  if (ps.length < pMin || ps.length > pMax) errors.push('对话句式需要 ' + pMin + '–' + pMax + ' 个，实际 ' + ps.length);
  const items = ps.map((x) => ({ category: 'WORK', subcategory: x.subcategory || 'Daily Communication', phrase: x.pattern, meaning: x.meaning, example: x.example, exampleZh: x.exampleZh, type: x.type }));
  const plan = V.planBatchImport({ vocab, batches: [], reviews: [], checkins: [], speaking: [] }, { date, items, today, source: 'push', kind: 'pattern' });
  errors.push(...plan.errors.filter((e) => !/本批次有效/.test(e)));
  plan.rows.forEach((r, i) => {
    r.errors.forEach((e) => errors.push('句式 ' + r.line + ' ' + (r.raw.phrase || '') + '：' + e));
    r.warnings.filter((w) => /完全相同/.test(w)).forEach((w) => errors.push('句式 ' + r.line + ' ' + r.raw.phrase + '：' + w));
    if (!PATTERN_TYPES.includes(ps[i].type)) errors.push('句式 ' + r.line + ' 类型必须是 ' + PATTERN_TYPES.join('/'));
    ['example', 'exampleZh'].forEach((k) => { if (!ps[i][k]) errors.push('句式 ' + r.line + ' 缺少 ' + k); });
  });
}
if (patternsOnly) {
  const errors = [];
  const f = JSON.parse(fs.readFileSync(path.join(root, existing.file), 'utf8'));
  if ((f.patterns || []).length) errors.push(date + ' 已有句式，不重复追加');
  checkPatterns(errors);
  if (errors.length) { console.error('未发布：\n- ' + errors.join('\n- ')); process.exit(1); }
  f.patterns = draft.patterns; f.patternsAddedAt = new Date().toISOString();
  fs.writeFileSync(path.join(root, existing.file), JSON.stringify(f, null, 1) + '\n');
  existing.patterns = draft.patterns.length; index.updatedAt = f.patternsAddedAt;
  fs.writeFileSync(idxPath, JSON.stringify(index, null, 1) + '\n');
  console.log('已发布 ' + existing.file + ' 的 ' + draft.patterns.length + ' 个对话句式');
  process.exit(0);
}

const errors = [];
if (!U.isValidDate(date)) errors.push('日期无效');
if (U.isWeekend(date)) errors.push('周末不推送');
if (index.pushes.some((p) => p.date === date)) errors.push(date + ' 已经推送过');
if ((draft.items || []).length !== C.dailyNew(date)) errors.push('需要 ' + C.dailyNew(date) + ' 个，实际 ' + (draft.items || []).length);
const uniq = new Set(vocab.filter((v) => !/^PP-/.test(v.id)).map((v) => U.normPhrase(v.phrase)));
(draft.items || []).forEach((it) => uniq.add(U.normPhrase(it.phrase)));
if (uniq.size > C.VOCAB_CAP) errors.push('搭配总量将达到 ' + uniq.size + ' 个，超过上限 ' + C.VOCAB_CAP + '（Money 12-14 决定：以复习为主）');
const plan = V.planBatchImport({ vocab, batches: [], reviews: [], checkins: [], speaking: [] }, { date, items: draft.items, today, source: 'push' });
errors.push(...plan.errors);
plan.rows.forEach((r) => {
  r.errors.forEach((e) => errors.push('第 ' + r.line + ' 行 ' + (r.raw.phrase || '') + '：' + e));
  r.warnings.filter((w) => /完全相同/.test(w)).forEach((w) => errors.push('第 ' + r.line + ' 行 ' + r.raw.phrase + '：' + w + '（推送不应重复已有搭配）'));
  ['example', 'exampleZh'].forEach((k) => { if (!r.raw[k]) errors.push('第 ' + r.line + ' 行缺少 ' + k); });
  r.warnings.filter((w) => /相近/.test(w)).forEach((w) => console.log('提示 第 ' + r.line + ' 行 ' + r.raw.phrase + '：' + w));
});
if (draft.patterns) checkPatterns(errors);
const cats = {};
draft.items.forEach((it) => { const c = C.resolveCategory(it.category); cats[c] = (cats[c] || 0) + 1; });
if (errors.length) { console.error('未发布：\n- ' + errors.join('\n- ')); process.exit(1); }

const file = 'pushes/' + date + '.json';
const out = { app: 'SpeakLab', date, generatedAt: new Date().toISOString(), generator: draft.generator || 'Claude', items: draft.items, patterns: draft.patterns || [] };
fs.writeFileSync(path.join(root, file), JSON.stringify(out, null, 1) + '\n');
index.pushes.push({ date, file, count: draft.items.length, patterns: (draft.patterns || []).length });
index.pushes.sort((a, b) => (a.date < b.date ? -1 : 1));
index.updatedAt = out.generatedAt;
fs.writeFileSync(idxPath, JSON.stringify(index, null, 1) + '\n');
console.log('已发布 ' + file + '：' + draft.items.length + ' 个搭配 + ' + (draft.patterns || []).length + ' 个对话句式，分类 ' + JSON.stringify(cats));
