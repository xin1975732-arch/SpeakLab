/* SpeakLab 端到端测试：在真实 Chrome 中以 file:// 打开 index.html，模拟多天使用。
 * 使用 ?testclock= 固定日期，数据写入独立的测试库 speaklab_test，与真实数据隔离。
 * 运行：node tests/e2e.test.js  （需要 playwright + Chrome） */
'use strict';
const path = require('path');
const fs = require('fs');
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = require('/opt/node22/lib/node_modules/playwright'); }

const ROOT = path.join(__dirname, '..');
const URL = (d, hash) => 'file://' + path.join(ROOT, 'index.html') + (d ? '?testclock=' + d + '&nopack=1' : '') + '#/' + (hash || 'dashboard');
const SHOTS = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const log = [];
async function step(name, fn) {
  try { await fn(); pass++; log.push('  ✓ ' + name); }
  catch (e) { fail++; log.push('  ✗ ' + name + ' → ' + (e.message || e).split('\n')[0]); }
}
const ok = (c, m) => { if (!c) throw new Error(m || '断言失败'); };

function batchTSV(prefix) {
  const cats = [['Finance & FP&A', 'Variance Analysis'], ['AI & Consumer Electronics', 'AI Smart Glasses'], ['Workplace Communication', 'Business Meetings']];
  const lines = ['编号\t分类\t子类\t英文搭配\t中文含义\t英文例句\t中文翻译\t常见中式英语错误'];
  for (let i = 0; i < 15; i++) {
    const [c, s] = cats[i % 3];
    lines.push(`\t${c}\t${s}\t${prefix} test phrase ${i}\t测试含义 ${i}\tExample sentence ${i}.\t例句翻译 ${i}。\t`);
  }
  return lines.join('\n');
}

(async () => {
  const browser = await playwright.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  const stats = () => page.evaluate(() => SpeakLab.stats());
  const state = () => page.evaluate(() => ({ v: SL.store.state.vocab.length, r: SL.store.state.reviews.length, b: SL.store.state.batches.length, c: SL.store.state.checkins.length, pend: SL.store.state.batches.filter((b) => b.status === 'pending').length }));
  const open = async (d, hash) => { await page.goto(URL(d, hash)); await page.waitForFunction(() => window.SpeakLab); await page.waitForTimeout(150); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true });

  async function doSession(ratings) {
    for (let i = 0; i < ratings.length; i++) {
      await page.waitForSelector('#ans');
      if (ratings[i] !== 'skip-input') await page.fill('#ans', 'my answer');
      await page.click(ratings[i] === 'skip-input' ? '#skip' : '#submit');
      await page.waitForSelector('[data-r]');
      if (i % 2 === 0) await page.check('#spoken');
      const r = ratings[i] === 'skip-input' ? 'unknown' : ratings[i];
      await page.click(`[data-r="${r}"]`);
    }
    await page.waitForSelector('[data-back]');
  }

  // ---------- 第 1 天：周五 2026-12-04 ----------
  await step('首次打开：自动标记 11/25–12/03 共 7 个工作日为“待补录”，不生成任何词汇', async () => {
    await open('2026-12-04');
    const s = await state();
    ok(s.pend === 7, '待补录批次应为 7，实际 ' + s.pend);
    ok(s.v === 0 && s.r === 0, '不应生成任何词汇或成绩');
    await shot('01_dashboard_empty');
  });

  await step('导入今日批次（Excel 粘贴 15 个）', async () => {
    await open('2026-12-04', 'today');
    await page.click('#imp');
    await page.fill('#im-text', batchTSV('fri'));
    await page.click('text=预览检查');
    await page.waitForSelector('.msgbox.ok');
    await shot('02_import_preview');
    await page.click('text=确认导入');
    await page.waitForFunction(() => SL.store.state.vocab.length === 15);
    const s = await stats();
    ok(s.total === 15 && s.tested === 0 && s.untested === 15, '导入后应全部为未测');
    ok(s.notLearned === 15, '推送≠学习：应 15 个未学习');
  });

  await step('同一批次重复导入被拒绝', async () => {
    await open('2026-12-04', 'library');
    await page.click('#imp');
    await page.fill('#im-date', '2026-12-04');
    await page.fill('#im-text', batchTSV('fri2'));
    await page.click('text=预览检查');
    const t = await page.textContent('#im-preview');
    ok(/已经导入过/.test(t), '应提示已导入');
    await page.click('text=确认导入');
    ok((await state()).v === 15, '词汇数不应变化');
    await page.keyboard.press('Escape');
  });

  await step('相同搭配在另一天再次出现：预览标注为“重复推送”（不当作新的独立词），取消不导入', async () => {
    await open('2026-12-04', 'library');
    await page.click('#imp');
    await page.selectOption('#im-pending', '2026-12-03');
    await page.fill('#im-text', batchTSV('fri'));
    await page.click('text=预览检查');
    const t = await page.textContent('#im-preview');
    await page.keyboard.press('Escape');
    ok(/重复推送/.test(t), '应标注重复推送');
    ok((await state()).v === 15);
  });

  await step('无测试记录时不能打卡', async () => {
    await open('2026-12-04', 'today');
    ok(await page.isDisabled('#confirm'), '确认按钮应禁用');
  });

  await step('D0 主动回忆：15 个词（12 熟练 / 2 犹豫 / 1 不会）', async () => {
    await open('2026-12-04', 'today');
    await page.click('#d0');
    await page.waitForSelector('#ans');
    await shot('03_session_prompt');
    const rs = Array(12).fill('fluent').concat(['hesitant', 'hesitant', 'skip-input']);
    // 第一个单独操作以截图揭晓面
    await page.fill('#ans', 'fri test phrase 0');
    await page.click('#submit');
    await page.waitForSelector('[data-r]');
    await shot('04_session_reveal');
    await page.click('[data-r="fluent"]');
    await page.waitForSelector('[data-lastfix]');
    await doSession(rs.slice(1));
    // 结束页：把第 1 个改成“不会”，检查统计变化，再改回“熟练”
    await page.click('[data-fixk="0"]');
    await page.click('.modal [data-r="unknown"]');
    await page.waitForFunction(() => !document.querySelector('.modal-back') && SL.store.state.ratingFixes.length === 1);
    await page.waitForSelector('[data-fixk="0"]');
    const mid = await stats();
    ok(mid.fluent === 11 && mid.unknown === 2, '结束页修改后应为 11 熟练 / 2 不会：' + JSON.stringify(mid));
    await page.click('[data-fixk="0"]');
    await page.click('.modal [data-r="fluent"]');
    await page.waitForFunction(() => !document.querySelector('.modal-back') && SL.store.state.ratingFixes.length === 2);
    await page.waitForSelector('[data-back]');
    const s = await stats();
    ok(s.tested === 15 && s.fluent === 12 && s.hesitant === 2 && s.unknown === 1, JSON.stringify(s));
    ok(s.weak === 3, '薄弱词应为 3');
    ok(Math.abs(s.fluentRate - 0.8) < 1e-9);
    const r = await page.evaluate(() => SL.store.state.reviews.filter((x) => x.activeRecall).length);
    ok(r === 14, '主动回忆记录应为 14（1 个跳过作答）');
    await page.click('[data-back]');
  });

  await step('勾选任务并确认打卡', async () => {
    await open('2026-12-04', 'today');
    await page.check('[data-task="new"]');
    await page.waitForTimeout(150);
    await page.check('[data-task="recall"]');
    await page.waitForTimeout(150);
    await page.click('#confirm');
    await page.click('.modal-f >> text=确认');
    await page.waitForSelector('.checkin-ok');
    const s = await stats();
    ok(s.checkinDays === 1 && s.streak === 1 && s.todayValid);
    await shot('05_today_checked_in');
  });

  await step('刷新页面后数据完整保留', async () => {
    const before = await state();
    await page.reload();
    await page.waitForFunction(() => window.SpeakLab);
    const after = await state();
    ok(JSON.stringify(before) === JSON.stringify(after), JSON.stringify([before, after]));
  });

  await step('成绩只增不改：数据库层拒绝覆盖写入', async () => {
    const res = await page.evaluate(async () => {
      const r = SL.store.state.reviews[0];
      try { await SL.db.tx([{ store: 'reviews', op: 'put', value: Object.assign({}, r, { rating: 'fluent' }) }]); return 'put-ok'; } catch (e) { /* 期望 */ }
      try { await SL.db.tx([{ store: 'reviews', op: 'add', value: r }]); return 'add-ok'; } catch (e) { return 'blocked'; }
    });
    ok(res === 'blocked', res);
  });

  await step('点错自评可以修改：犹豫→熟练，再改回犹豫；原始成绩不动，修正单独记录且刷新后保留', async () => {
    await open('2026-12-04', 'scores?rating=hesitant');
    const before = await stats();
    const rid = await page.getAttribute('[data-fix]', 'data-fix');
    await page.click(`[data-fix="${rid}"]`);
    await page.click('.modal [data-r="fluent"]');
    await page.waitForTimeout(200);
    let s = await stats();
    ok(s.fluent === before.fluent + 1 && s.hesitant === before.hesitant - 1, JSON.stringify([before, s]));
    await page.reload(); await page.waitForFunction(() => window.SpeakLab);
    const info = await page.evaluate(async (id) => {
      const r = SL.store.state.reviews.find((x) => x.id === id);
      const raw = await SL.db.get('reviews', id);
      return { now: r.rating, orig: r.originalRating, n: r.corrections.length, raw: raw.rating, fixes: SL.store.state.ratingFixes.length, total: SL.store.state.reviews.length };
    }, rid);
    ok(info.now === 'fluent' && info.orig === 'hesitant' && info.raw === 'hesitant' && info.n === 1 && info.fixes === 3 && info.total === 15, JSON.stringify(info));
    await open('2026-12-04', 'scores');
    ok(await page.$('.flag:has-text("已修改")'), '应显示“已修改”标记');
    await shot('05b_scores_fixed');
    await page.click(`[data-fix="${rid}"]`);
    await page.click('.modal [data-r="hesitant"]');
    await page.waitForTimeout(200);
    s = await stats();
    ok(s.fluent === before.fluent && s.hesitant === before.hesitant, JSON.stringify(s));
    const res = await page.evaluate(() => SpeakLab.validate());
    ok(!res.filter((r) => !r.ok).length, JSON.stringify(res.filter((r) => !r.ok)));
  });

  // ---------- 第 2 天：周六 2026-12-05 ----------
  await step('周六：昨日批次 15 个进入 D+1 优先队列；周末不能导入新批次', async () => {
    await open('2026-12-05', 'review');
    const q = await page.evaluate(() => { const q = SL.engine.reviewQueue(SL.store.index()); return { y: q.yesterday.length, w: q.weak.length, d: q.due.length, b: q.backlog.length }; });
    ok(q.y === 15 && q.w === 0, JSON.stringify(q));
    await shot('06_review_center_sat');
    const r = await page.evaluate(() => SpeakLab.importDailyBatch('2026-12-05', [{ category: 'FIN', phrase: 'weekend x', meaning: 'm' }]));
    ok(!r.ok && /周六/.test(r.errors.join()), JSON.stringify(r));
  });

  await step('周六完成 D+1 复习：全部熟练（薄弱词连续熟练 1 次，不退出）', async () => {
    await open('2026-12-05', 'review');
    await page.click('#all');
    await doSession(Array(15).fill('fluent'));
    await page.click('[data-back]');
    const s = await stats();
    ok(s.weak === 3, '同一天只算一次熟练，薄弱词应仍为 3，实际 ' + s.weak);
    ok(s.dueToday === 0 && s.overdue === 0);
  });

  await step('周末打卡清单：周末任务 + 记录模拟面试', async () => {
    await open('2026-12-05', 'today');
    ok(await page.isVisible('#weekly'));
    await page.click('#mock');
    await page.click('text=我答完了，记录');
    await page.fill('#sp-sec', '90');
    await page.click('text=保存记录');
    await page.waitForTimeout(200);
    const t = await page.evaluate(() => SL.store.getCheckin('2026-12-05').tasks.interview.done);
    ok(t, '记录模拟面试后应勾选任务');
    await page.check('[data-task="due"]');
    await page.waitForTimeout(150);
    await page.click('#confirm');
    await page.click('.modal-f >> text=确认');
    await page.waitForSelector('.checkin-ok');
    ok((await stats()).streak === 2);
    await shot('07_today_weekend');
  });

  // ---------- 跳过周日：周一 2026-12-07 ----------
  await step('周一：周日未学习不算打卡，连续天数正确中断；D+3 今日到期；薄弱词需强化', async () => {
    await open('2026-12-07', 'dashboard');
    const s = await stats();
    ok(s.checkinDays === 2, '累计打卡 2');
    ok(s.streak === 0, '周日中断，连续应为 0，实际 ' + s.streak);
    ok(s.dueToday === 15, 'D+3 到期应为 15，实际 ' + s.dueToday);
    ok(s.weakDue === 0, '薄弱词在 SRS 队列中复习，不单列');
    await shot('08_dashboard_monday');
  });

  await step('周一不做复习，到周二检查：积压保留、不自动推迟', async () => {
    await open('2026-12-08', 'review');
    const q = await page.evaluate(() => { const q = SL.engine.reviewQueue(SL.store.index()); return { b: q.backlog.length, w: q.weak.length }; });
    ok(q.b === 15, '积压应为 15，实际 ' + q.b);
    const s = await stats();
    ok(s.overdue === 15);
  });

  await step('周二补做积压：记为逾期补做，下一节点仍按原学习日期（D+7 = 12/11）', async () => {
    await open('2026-12-08', 'review');
    await page.click('#all');
    await doSession(Array(12).fill('fluent').concat(['fluent', 'fluent', 'fluent']));
    await page.click('[data-back]');
    const info = await page.evaluate(() => {
      const d = SL.store.index().map.get('SL-20261204-01');
      const last = d.reviews[d.reviews.length - 1];
      return { late: last.late, node: last.node, next: d.nextReviewDate, weak: SL.store.index().official.filter((x) => x.weak.inWeak).length };
    });
    ok(info.late === true && info.node === 'D3' && info.next === '2026-12-11', JSON.stringify(info));
    ok(info.weak === 0, '12/05 和 12/08 两个不同日期熟练，薄弱词应全部退出');
  });

  await step('补录历史批次 11/25（声明学习日期）后：标注“声明”，状态仍为未测，复习进入积压（12/07 周一未导入也被标为待补录）', async () => {
    await open('2026-12-08', 'library');
    await page.click('#imp');
    await page.selectOption('#im-pending', '2026-11-25');
    await page.fill('#im-learned', '2026-11-25');
    await page.fill('#im-text', batchTSV('nov25'));
    await page.click('text=预览检查');
    await page.click('text=确认导入');
    await page.waitForFunction(() => SL.store.state.vocab.length === 30);
    const s = await stats();
    ok(s.declared === 15 && s.untested === 15 && s.pendingBatches === 7, JSON.stringify({ d: s.declared, u: s.untested, p: s.pendingBatches }));
    await shot('09_library');
  });

  await step('导出 JSON 备份并重新合并：0 条新增（不重复入库）', async () => {
    await open('2026-12-08', 'data');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ex-json')]);
    const p = path.join(SHOTS, '..', 'backup_test.json');
    await dl.saveAs(p);
    const obj = JSON.parse(fs.readFileSync(p, 'utf8'));
    ok(obj.app === 'SpeakLab' && obj.data.vocab.length === 30 && obj.data.reviews.length === 45, JSON.stringify(obj.counts));
    const plan = await page.evaluate((o) => { const p = SL.validate.planBackupMerge(SL.store.state, o); return p.add.vocab.length + p.add.reviews.length + p.add.checkins.length; }, obj);
    ok(plan === 0, '应 0 新增，实际 ' + plan);
    fs.unlinkSync(p);
  });

  await step('导出 CSV 词库（含 BOM，Excel 可直接打开中文）', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ex-vocab')]);
    const p = path.join(SHOTS, '..', 'vocab_test.csv');
    await dl.saveAs(p);
    const txt = fs.readFileSync(p, 'utf8');
    ok(txt.charCodeAt(0) === 0xFEFF && /唯一编号/.test(txt) && txt.split('\r\n').length === 31);
    fs.unlinkSync(p);
  });

  await step('自动数据校验全部通过', async () => {
    const res = await page.evaluate(() => SpeakLab.validate());
    const bad = res.filter((r) => !r.ok);
    ok(!bad.length, JSON.stringify(bad));
    await shot('10_data');
  });

  await step('学习成绩、趋势、薄弱词页面正常渲染', async () => {
    for (const p of ['scores', 'trends', 'weak', 'library?tab=batches']) {
      await open('2026-12-08', p);
      ok(!(await page.$('.msgbox.bad')), p + ' 页面报错');
    }
    await open('2026-12-08', 'trends'); await shot('11_trends');
    await open('2026-12-08', 'scores'); await shot('12_scores');
    await open('2026-12-08', 'library?tab=batches'); await shot('13_batches');
  });

  await step('真实模式（无 testclock）可正常打开，并使用独立的真实数据库', async () => {
    await page.goto(URL(null));
    await page.waitForFunction(() => window.SpeakLab);
    const n = await page.evaluate(() => SL.store.dbName);
    ok(n === 'speaklab', n);
  });

  await step('全程没有 JavaScript 错误', async () => { ok(!errors.length, errors.slice(0, 3).join(' | ')); });

  await browser.close();
  console.log(log.join('\n'));
  console.log(`\n端到端测试：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
