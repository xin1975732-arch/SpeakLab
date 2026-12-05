/* 历史恢复包端到端测试：全新浏览器配置，日期固定为 2026-12-05（周六）。 */
'use strict';
const path = require('path');
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = path.join(__dirname, '..');
const URL = (d, h) => 'file://' + path.join(ROOT, 'index.html') + '?testclock=' + d + '#/' + (h || 'dashboard');
let pass = 0, fail = 0; const log = [];
async function step(n, fn) { try { await fn(); pass++; log.push('  ✓ ' + n); } catch (e) { fail++; log.push('  ✗ ' + n + ' → ' + e.message.split('\n')[0]); } }
const ok = (c, m) => { if (!c) throw new Error(m || '断言失败'); };

(async () => {
  const browser = await playwright.chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const open = async (d, h) => { await page.goto(URL(d, h)); await page.waitForFunction(() => window.SpeakLab && (SL.store.meta.appliedPacks || []).length); await page.waitForTimeout(200); };

  // 先放入一条“用户已修改”的词和一条真实成绩，验证恢复包不会覆盖
  await step('准备：用户已有 1 个修改过的词 + 1 条成绩 + 1 次打卡（模拟已有数据）', async () => {
    await page.goto(URL('2026-12-04', 'dashboard').replace('?testclock=2026-12-04', '?testclock=2026-12-04&nopack=1'));
    await page.waitForFunction(() => window.SpeakLab);
    await page.evaluate(async () => {
      const v = { id: 'SL-20261204-01', batchId: 'B-20261204', batchDate: '2026-12-04', category: 'FIN', subcategory: '', phrase: 'Track budget performance', meaning: '用户自己改过的释义', example: 'My own example.', exampleZh: '', chinglish: '', source: 'manual', createdAt: 'x' };
      await SL.store.addSingle(v);
      await SL.store.recordReview({ vocabId: v.id, node: 'D0', rating: 'hesitant', answer: 'track budget', activeRecall: true });
      await SL.store.setTask('new', true);
      await SL.store.confirmCheckin();
    });
  });

  await step('打开后自动应用恢复包，并在导入前创建快照', async () => {
    await open('2026-12-05');
    const s = await page.evaluate(async () => ({ packs: SL.store.meta.appliedPacks, snaps: (await SL.store.snapshots()).map((x) => x.reason) }));
    ok(s.packs.includes('recovery-20261205'));
    ok(s.snaps.some((r) => /历史恢复包/.test(r)), JSON.stringify(s.snaps));
  });

  await step('统计：59 条推送记录 → 58 个独立搭配，重复推送 1 次（Scale up production）', async () => {
    const o = await page.evaluate(() => SpeakLab.stats());
    ok(o.records === 59 && o.total === 58 && o.repeats === 1, JSON.stringify([o.records, o.total, o.repeats]));
    ok(o.repeated.length === 1 && /Scale up production/.test(o.repeated[0].phrase));
  });

  await step('用户修改过的词和成绩、打卡完整保留', async () => {
    const r = await page.evaluate(() => {
      const v = SL.store.state.vocab.find((x) => x.id === 'SL-20261204-01');
      return { m: v.meaning, ex: v.example, revs: SL.store.state.reviews.length, ck: SL.engine.validCheckins(SL.store.state) };
    });
    ok(r.m === '用户自己改过的释义' && r.ex === 'My own example.' && r.revs === 1 && r.ck.join() === '2026-12-04', JSON.stringify(r));
  });

  await step('只有真实测过的 1 个词有状态；其余 57 个独立搭配为未测、未学习，不排复习', async () => {
    const o = await page.evaluate(() => SpeakLab.stats());
    ok(o.tested === 1 && o.hesitant === 1 && o.untested === 57, JSON.stringify([o.tested, o.untested]));
    ok(o.notLearned === 58, '未学习记录应为 58 条（59 - 1），实际 ' + o.notLearned);
    ok(o.dueToday === 1 && o.overdue === 0, 'D+1 今天到期 1 个');
  });

  await step('批次档案：11/25、12/03 已入库，12/04 已入库（含用户原有 1 词），11/26 部分录入 14，4 个工作日待补录，周末无批次', async () => {
    const b = await page.evaluate(() => Object.fromEntries(SL.store.state.batches.map((x) => [x.date, x.status + ':' + x.count + ':' + (x.label || '')])));
    ok(b['2026-11-25'] === 'complete:15:Day 01', b['2026-11-25']);
    ok(b['2026-11-26'] === 'partial:14:Day 02', b['2026-11-26']);
    ok(b['2026-12-03'] === 'complete:15:Day 09', b['2026-12-03']);
    ok(/^(partial|complete):1:/.test(b['2026-12-04']) || /^complete:15/.test(b['2026-12-04']), b['2026-12-04']);
    ['2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02'].forEach((d) => ok(/^pending:0/.test(b[d]), d + ' ' + b[d]));
    ok(!b['2026-11-28'] && !b['2026-11-29'], '周末不应有批次');
  });

  await step('12/04 中与用户已有词重复的那一条被跳过，其余 14 条入库', async () => {
    const n = await page.evaluate(() => SL.store.state.vocab.filter((v) => v.batchId === 'B-20261204').length);
    ok(n === 15, '应为 15，实际 ' + n);
  });

  await step('相近表达已标注：Revise the revenue forecast、Keep everyone in the loop', async () => {
    const r = await page.evaluate(() => SL.store.state.vocab.filter((v) => v.similarTo && v.similarTo.length).map((v) => v.phrase + '→' + v.similarTo.join()));
    ok(r.some((x) => /revenue forecast→SL-20261125-03/.test(x)) && r.some((x) => /everyone in the loop→SL-20261125-11/.test(x)), JSON.stringify(r));
  });

  await step('重新打开不会重复导入', async () => {
    await page.reload(); await page.waitForFunction(() => window.SpeakLab);
    const n = await page.evaluate(() => SL.store.state.vocab.length);
    ok(n === 59, '应为 59，实际 ' + n);
  });

  await step('数据校验全部通过', async () => {
    const bad = await page.evaluate(() => SpeakLab.validate().filter((x) => !x.ok));
    ok(!bad.length, JSON.stringify(bad));
  });

  await step('11/26 补第 15 个词：编号 SL-20261126-15，批次变为已入库', async () => {
    await page.evaluate(async () => {
      const r = SL.validate.planSingleAdd(SL.store.state, { batchDate: '2026-11-26', category: 'WORK', phrase: 'Test fill phrase', meaning: '测试' }, '2026-12-05');
      if (r.errors.length) throw new Error(r.errors.join());
      await SL.store.addSingle(r.vocab);
    });
    const b = await page.evaluate(() => { const b = SL.store.state.batches.find((x) => x.date === '2026-11-26'); return b.status + ':' + b.count + ':' + SL.store.state.vocab.some((v) => v.id === 'SL-20261126-15'); });
    ok(b === 'complete:15:true', b);
  });

  await step('实战表达：记录卡壳句子 → 整理 → 进入待学习，并自动勾选打卡任务', async () => {
    await open('2026-12-05', 'expressions');
    await page.fill('#x-intent', '这个涨价会吃掉我们大部分利润');
    await page.fill('#x-said', 'This price up will eat most our profit');
    await page.click('#x-save');
    await page.waitForTimeout(300);
    await page.click('[data-res]');
    await page.fill('#r-better', 'eat into our margins');
    await page.fill('#r-sent', 'This price increase will eat into most of our margins.');
    await page.click('text=保存并进入学习');
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => { const v = SL.store.state.vocab.find((x) => x.kind === 'conversation'); const d = SL.store.index().map.get(v.id); return { id: v.id, ch: v.chinglish, learned: d.learnedDate, task: SL.store.getCheckin('2026-12-05').tasks.conv.done }; });
    ok(/^RC-20261205-01$/.test(r.id) && /我当时说/.test(r.ch) && r.learned === null && r.task, JSON.stringify(r));
    await page.screenshot({ path: path.join(__dirname, 'screenshots', '14_expressions.png'), fullPage: true });
  });

  await step('周末不能对实战表达做 D0（工作日再学）', async () => {
    const e = await page.evaluate(async () => { const v = SL.store.state.vocab.find((x) => x.kind === 'conversation'); try { await SL.store.recordReview({ vocabId: v.id, node: 'D0', rating: 'fluent' }); return 'ok'; } catch (e) { return e.message; } });
    ok(/周末/.test(e), e);
  });

  await step('所有页面正常渲染，无 JS 错误', async () => {
    for (const h of ['dashboard', 'today', 'review', 'library', 'library?tab=batches', 'weak', 'expressions', 'scores', 'trends', 'data']) {
      await open('2026-12-05', h);
      ok(!(await page.$('.msgbox.bad')), h);
    }
    await open('2026-12-05', 'library?tab=batches');
    await page.screenshot({ path: path.join(__dirname, 'screenshots', '15_batches_recovered.png'), fullPage: true });
    await open('2026-12-05', 'dashboard');
    await page.screenshot({ path: path.join(__dirname, 'screenshots', '16_dashboard_recovered.png'), fullPage: true });
    ok(!errors.length, errors.join(' | '));
  });

  await browser.close();
  console.log(log.join('\n'));
  console.log(`\n恢复包端到端测试：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
