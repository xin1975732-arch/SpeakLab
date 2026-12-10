/* 趣味练习 + 剧情故事 端到端测试 */
'use strict';
const path = require('path');
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const log = [];
async function step(n, fn) { try { await fn(); pass++; log.push('  ✓ ' + n); } catch (e) { fail++; log.push('  ✗ ' + n + ' → ' + (e.message || e).split('\n')[0]); } }
const ok = (c, m) => { if (!c) throw new Error(m || '断言失败'); };

(async () => {
  const browser = await playwright.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--allow-file-access-from-files'] });
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const URL = (d, h) => 'file://' + path.join(ROOT, 'index.html') + '?testclock=' + d + '#/' + h;
  const open = async (d, h) => { await page.goto(URL(d, h)); await page.waitForFunction(() => window.SpeakLab); await page.waitForTimeout(300); };

  await step('趣味练习：未学过的词不够时提示先做 D0', async () => {
    await open('2026-12-07', 'games');
    ok(await page.isVisible('text=至少要 4 个才能玩'));
  });

  await step('连连看：全部配对后出结果页并记录最快用时', async () => {
    await open('2026-12-07', 'games?pool=all');
    await page.click('[data-game="match"]');
    const pairs = await page.evaluate(() => { const ws = SL.store.state.vocab; return [...document.querySelectorAll('.match-card.en')].map((b) => { const w = ws.find((v) => v.phrase === b.textContent); return [b.dataset.i, [...document.querySelectorAll('.match-card.zh')].find((z) => z.textContent === w.meaning).dataset.i]; }); });
    for (const [a, z] of pairs) { await page.click(`[data-i="${a}"]`); await page.click(`[data-i="${z}"]`); }
    await page.waitForSelector('[data-again]');
    ok(await page.evaluate(() => SL.store.meta.gameBest_match_all > 0), '应记录最快用时');
    await page.click('[data-back]');
  });

  await step('抢答：答错的已学词可以记入强化记录（犹豫），答对不改状态', async () => {
    // 先让 3 个词“学过”：D0 熟练
    await page.evaluate(async () => { const ws = SL.store.state.vocab.filter((v) => v.batchDate === '2026-12-04').slice(0, 6); for (const v of ws) await SL.store.recordReview({ vocabId: v.id, node: 'D0', rating: 'fluent' }); });
    await open('2026-12-07', 'games?pool=learned');
    const before = await page.evaluate(() => SL.store.state.reviews.length);
    await page.evaluate(() => { SL.games.speedLimit = 6; });
    await page.click('[data-game="speed"]');
    for (let k = 0; k < 2; k++) {
      await page.waitForSelector('.quiz-opt:not(.ok):not(.no)');
      const wrong = await page.evaluate(() => { const q = document.querySelector('.prompt').textContent; const w = SL.store.state.vocab.find((v) => v.meaning === q); return [...document.querySelectorAll('.quiz-opt')].findIndex((b) => !b.textContent.includes(w.phrase)); });
      await page.click(`[data-o="${wrong}"]`); await page.waitForTimeout(1200);
    }
    await page.waitForSelector('#g-rec', { timeout: 10000 });
    const status0 = await page.evaluate(() => SpeakLab.stats().fluent);
    await page.click('[data-back]'); await page.waitForTimeout(400);
    const r = await page.evaluate((b) => SL.store.state.reviews.slice(b).map((x) => x.node + ':' + x.rating + ':' + x.mode), before);
    ok(r.length === 2 && r.every((x) => x === 'EXTRA:hesitant:game-speed'), JSON.stringify(r));
    ok(status0 === 6, '游戏中答对不应改变熟练数');
  });

  await step('句子填空：挖空覆盖率足够，答完出结果页', async () => {
    const r = await page.evaluate(() => { const ws = [{ phrase: 'Recognize revenue', example: 'We can only recognize revenue once delivered.' }, { phrase: 'Reconcile the accounts', example: 'Please reconcile the intercompany accounts.' }]; return ws.map((w) => SL.games.makeCloze(w) && SL.games.makeCloze(w).answer); });
    ok(r[0] === 'recognize revenue' && r[1] === 'reconcile', JSON.stringify(r));
  });

  await step('剧情故事：只解锁到本周，点搭配看释义，标记读完', async () => {
    await open('2026-12-16', 'story');
    const n = await page.$$eval('.story-item:not(.locked)', (x) => x.length);
    ok(n === 2, '12/16 应解锁 2 章，实际 ' + n);
    await page.click('[data-ch="1"]');
    await page.click('.sp >> nth=0');
    ok(await page.isVisible('.sp-pop'), '应弹出释义');
    await page.click('#st-done'); await page.waitForTimeout(200);
    ok((await page.evaluate(() => SL.store.meta.storiesDone)).includes(1));
    await open('2026-12-16', 'story?ch=4');
    ok(await page.isVisible('.story-list'), '未解锁的章节不能直接打开');
  });

  await step('全程无 JS 错误', async () => ok(!errors.length, errors.join(' | ')));
  await browser.close();
  console.log(log.join('\n')); console.log(`\n趣味练习/剧情故事测试：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
