/* 发布一天的推送：node tools/publish-push.js pushes/drafts/YYYY-MM-DD.json
 * 草稿格式：{ "date": "YYYY-MM-DD", "items": [ {category, subcategory, phrase, meaning, example, exampleZh, chinglish}, ... ] }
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

const errors = [];
if (!U.isValidDate(date)) errors.push('日期无效');
if (U.isWeekend(date)) errors.push('周末不推送');
if (index.pushes.some((p) => p.date === date)) errors.push(date + ' 已经推送过');
if ((draft.items || []).length !== C.DAILY_NEW) errors.push('需要 ' + C.DAILY_NEW + ' 个，实际 ' + (draft.items || []).length);
const plan = V.planBatchImport({ vocab, batches: [], reviews: [], checkins: [], speaking: [] }, { date, items: draft.items, today, source: 'push' });
errors.push(...plan.errors);
plan.rows.forEach((r) => {
  r.errors.forEach((e) => errors.push('第 ' + r.line + ' 行 ' + (r.raw.phrase || '') + '：' + e));
  r.warnings.filter((w) => /完全相同/.test(w)).forEach((w) => errors.push('第 ' + r.line + ' 行 ' + r.raw.phrase + '：' + w + '（推送不应重复已有搭配）'));
  ['example', 'exampleZh'].forEach((k) => { if (!r.raw[k]) errors.push('第 ' + r.line + ' 行缺少 ' + k); });
  r.warnings.filter((w) => /相近/.test(w)).forEach((w) => console.log('提示 第 ' + r.line + ' 行 ' + r.raw.phrase + '：' + w));
});
const cats = {};
draft.items.forEach((it) => { const c = C.resolveCategory(it.category); cats[c] = (cats[c] || 0) + 1; });
if (errors.length) { console.error('未发布：\n- ' + errors.join('\n- ')); process.exit(1); }

const file = 'pushes/' + date + '.json';
const out = { app: 'SpeakLab', date, generatedAt: new Date().toISOString(), generator: draft.generator || 'Claude', items: draft.items };
fs.writeFileSync(path.join(root, file), JSON.stringify(out, null, 1) + '\n');
index.pushes.push({ date, file, count: draft.items.length });
index.pushes.sort((a, b) => (a.date < b.date ? -1 : 1));
index.updatedAt = out.generatedAt;
fs.writeFileSync(idxPath, JSON.stringify(index, null, 1) + '\n');
console.log('已发布 ' + file + '：' + draft.items.length + ' 个，分类 ' + JSON.stringify(cats));
