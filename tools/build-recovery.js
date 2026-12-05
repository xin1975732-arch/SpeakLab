/* 由 recovery-source-20261205.tsv（用户 2026-12-05 提供的原文）生成历史恢复包。
 * 使用与应用相同的导入校验逻辑，逐批规划，保证编号、去重、重复推送标记一致。 */
'use strict';
const fs = require('fs'), path = require('path');
const core = path.join(__dirname, '..', 'js', 'core');
['util', 'constants', 'engine', 'validate'].forEach((f) => require(path.join(core, f + '.js')));
const SL = globalThis.SL, U = SL.util, V = SL.validate;
const rows = U.parseDelimited(fs.readFileSync(path.join(__dirname, 'recovery-source-20261205.tsv'), 'utf8'));
const head = rows.shift();
const items = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
const TODAY = '2026-12-05';
const DAY = { '2026-11-25': 'Day 01', '2026-11-26': 'Day 02', '2026-11-27': 'Day 03', '2026-11-30': 'Day 06', '2026-12-01': 'Day 07', '2026-12-02': 'Day 08', '2026-12-03': 'Day 09', '2026-12-04': 'Day 10' };
const state = { vocab: [], batches: [], reviews: [], checkins: [], speaking: [] };
const report = [];
for (const date of ['2026-11-25', '2026-11-26', '2026-12-03', '2026-12-04']) {
  const its = items.filter((x) => x.date === date).map((x) => ({ id: 'SL-' + date.replace(/-/g, '') + '-' + x.no, category: x.category, subcategory: x.subcategory, phrase: x.phrase, meaning: x.meaning }));
  const plan = V.planBatchImport(state, { date, items: its, today: TODAY, source: 'recovery' });
  if (plan.errors.length) throw new Error(date + ': ' + plan.errors.join('; '));
  plan.rows.forEach((r) => { if (r.errors.length) throw new Error(date + ' 行 ' + r.line + ': ' + r.errors.join('; ')); r.warnings.filter((w) => /相同|相近|子类/.test(w)).forEach((w) => report.push(r.vocab.id + ' ' + r.vocab.phrase + '：' + w)); });
  plan.toAdd.forEach((v) => { v.createdAt = '2026-12-05T18:30:00.000Z'; v.recoveryPack = 'recovery-20261205'; });
  state.vocab.push(...plan.toAdd);
  const b = Object.assign(plan.batch, { importedAt: '2026-12-05T18:30:00.000Z', label: DAY[date] });
  if (date === '2026-11-26') { b.status = 'partial'; b.note = DAY[date] + ' · 已恢复 14 项；第 15 项历史原文缺失，待补录'; }
  else b.note = DAY[date] + ' · 已恢复 15 项';
  delete b.filledFromPending;
  state.batches.push(b);
}
for (const date of ['2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02']) {
  state.batches.push({ id: 'B-' + date.replace(/-/g, ''), date, status: 'pending', count: 0, label: DAY[date], note: DAY[date] + ' · 历史内容待补录', createdAt: '2026-12-05T18:30:00.000Z' });
}
const pack = { id: 'recovery-20261205', title: '历史词汇恢复（2026-11-25 至 2026-12-04）', createdAt: '2026-12-05T18:30:00.000Z', data: { vocab: state.vocab, batches: state.batches, reviews: [], checkins: [], speaking: [], expressions: [] } };
const out = '/* 自动生成：tools/build-recovery.js。来源：用户 2026-12-05 提供的历史批次原文。\n * 只含词汇和批次档案：没有任何测试成绩、学习日期或打卡（推送 ≠ 学习）。首次打开时以“只合并不覆盖”方式导入一次。 */\n'
  + '(function (g) { const SL = (g.SL = g.SL || {}); (SL.RECOVERY_PACKS = SL.RECOVERY_PACKS || []).push(' + JSON.stringify(pack) + '); })(typeof window !== "undefined" ? window : globalThis);\n';
fs.writeFileSync(path.join(__dirname, '..', 'js', 'data', 'recovery-20261205.js'), out);
console.log('vocab', state.vocab.length, 'batches', state.batches.length);
console.log(report.join('\n'));
