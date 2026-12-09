/* 每日推送接收测试：用本地 HTTP 服务模拟 GitHub 上的 pushes/ 目录。 */
'use strict';
const path = require('path'), http = require('http'), fs = require('fs');
let playwright;
try { playwright = require('playwright'); } catch (e) { playwright = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const log = [];
async function step(n, fn) { try { await fn(); pass++; log.push('  ✓ ' + n); } catch (e) { fail++; log.push('  ✗ ' + n + ' → ' + e.message.split('\n')[0]); } }
const ok = (c, m) => { if (!c) throw new Error(m || '断言失败'); };

const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  const ext = path.extname(p);
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[ext] || 'text/plain', 'Access-Control-Allow-Origin': '*' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const BASE = `http://localhost:${port}/`;
  const url = (d, extra) => `${BASE}index.html?testclock=${d}&nopack=1&push=1&pushbase=${encodeURIComponent(extra || BASE)}#/today`;
  const browser = await playwright.chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const waitSync = () => page.waitForFunction(() => SL.sync && ['ok', 'offline'].includes(SL.sync.status.state), null, { timeout: 15000 });

  await step('周一打开：自动接收 12/07 推送 15 个搭配 + 4 个对话句式，入库但未学习', async () => {
    await page.goto(url('2026-12-07')); await waitSync(); await page.waitForTimeout(300);
    const r = await page.evaluate(() => { const o = SpeakLab.stats(); const b = SL.store.state.batches.find((x) => x.date === '2026-12-07'); return { v: SL.store.state.vocab.length, untested: o.untested, notLearned: o.notLearned, reviews: SL.store.state.reviews.length, b: b && b.status + ':' + b.count + ':' + b.note, msg: SL.sync.status.message }; });
    ok(r.v === 19 && r.untested === 19 && r.notLearned === 19 && r.reviews === 0, JSON.stringify(r));
    const pt = await page.evaluate(() => SL.store.state.vocab.filter((v) => v.kind === 'pattern').map((v) => v.id + ':' + v.patternType));
    ok(pt.length === 4 && pt[0].startsWith('PT-20261207-'), JSON.stringify(pt));
    ok(/complete:15:每日推送/.test(r.b), r.b);
    ok(await page.isVisible('#d0'), '今日学习应出现 D0 按钮');
  });

  await step('再次打开不会重复导入', async () => {
    await page.reload(); await waitSync(); await page.waitForTimeout(300);
    ok((await page.evaluate(() => SL.store.state.vocab.length)) === 19);
  });

  await step('“立即检查”按钮可用，提示今天的推送已在词库中', async () => {
    await page.click('#sync'); await page.waitForTimeout(500);
    const m = await page.evaluate(() => SL.sync.status.message);
    ok(/已在词库/.test(m), m);
    ok(await page.evaluate(() => SpeakLab.validate().every((x) => x.ok)), '数据校验应全部通过');
  });

  await step('如果当天已手动导入 15 个，推送的搭配自动跳过，只补收句式', async () => {
    const ctx2 = await browser.newContext(); const p2 = await ctx2.newPage();
    await p2.goto(url('2026-12-07', 'http://localhost:1/')); await p2.waitForFunction(() => SL.sync && SL.sync.status.state === 'offline', null, { timeout: 15000 });
    await p2.evaluate(async () => { const plan = SL.validate.planBatchImport(SL.store.state, { date: '2026-12-07', items: Array.from({ length: 15 }, (_, i) => ({ category: 'FIN', phrase: 'manual phrase ' + i, meaning: 'm' })), today: '2026-12-07' }); await SL.store.importBatch(plan); });
    await p2.goto(url('2026-12-07')); await p2.waitForFunction(() => SL.sync && SL.sync.status.state === 'ok', null, { timeout: 15000 });
    const n = await p2.evaluate(() => SL.store.state.vocab.length);
    ok(n === 19, '应为手动 15 + 句式 4，实际 ' + n);
    await ctx2.close();
  });

  await step('推送源无法连接时不报错，页面正常', async () => {
    const ctx3 = await browser.newContext(); const p3 = await ctx3.newPage();
    const errs = []; p3.on('pageerror', (e) => errs.push(e.message));
    await p3.goto(url('2026-12-07', 'http://localhost:1/')); await p3.waitForFunction(() => SL.sync && SL.sync.status.state === 'offline', null, { timeout: 15000 });
    ok(!errs.length && (await p3.isVisible('#sync')), errs.join());
    await ctx3.close();
  });

  await step('未来课表：预览之后的工作日内容，但不入库', async () => {
    const fut = JSON.parse(fs.readFileSync(path.join(ROOT, 'pushes', 'index.json'), 'utf8')).pushes.filter((p) => p.date > '2026-12-07');
    const before = await page.evaluate(() => SL.store.state.vocab.length);
    await page.goto(url('2026-12-07').replace('#/today', '#/upcoming'));
    await page.waitForSelector('details.up-day', { timeout: 15000 });
    const n = await page.$$eval('details.up-day', (x) => x.length);
    ok(n === fut.length, '应显示 ' + fut.length + ' 天，实际 ' + n);
    ok(!(await page.$$eval('details.up-day summary', (x) => x.map((s) => s.textContent).join()).then((t) => t.includes('2026-12-07'))), '今天不应出现在未来课表里');
    await page.screenshot({ path: path.join(__dirname, 'screenshots', 'up_upcoming.png'), fullPage: false });
    await page.fill('#up-q', 'buffer'); await page.press('#up-q', 'Enter'); await page.dispatchEvent('#up-q', 'change');
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => SL.store.state.vocab.length);
    ok(after === before, '预览不能入库：' + before + ' → ' + after);
  });

  await step('全程无 JS 错误', async () => ok(!errors.length, errors.join(' | ')));
  await browser.close(); server.close();
  console.log(log.join('\n')); console.log(`\n推送端到端测试：${pass} 通过，${fail} 失败`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(2); });
