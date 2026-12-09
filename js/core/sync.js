/* SpeakLab — 每日推送接收
 * 每个工作日早上，新的 15 个搭配会以 pushes/YYYY-MM-DD.json 发布到 GitHub 仓库。
 * 打开 SpeakLab 时自动检查：有新推送就按普通批次导入词库（走同一套校验）。
 * 推送 ≠ 学习：导入后状态为“未测 / 未学习”，需要做 D0 测试才算学过。 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util, C = SL.C;

  const RAW = 'https://raw.githubusercontent.com/xin1975732-arch/SpeakLab/main/';

  function base() {
    try {
      const pb = new URLSearchParams(location.search).get('pushbase');
      if (pb && U.isTestClock()) return pb; if (/\.github\.io$/.test(location.hostname)) return new URL('./', location.href).href; } catch (e) { /* */ }
    return RAW;
  }
  async function getJSON(path) {
    const r = await fetch(base() + path + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(path + ' HTTP ' + r.status);
    return r.json();
  }

  const sync = {
    status: { state: 'idle', checkedAt: null, message: '', imported: [] },

    /** 检查并导入推送。返回 { imported: [{date,count}], skipped: [{date,reason}] } */
    async check() {
      const today = U.today();
      if (U.isTestClock() && !/[?&]push=1/.test(location.search)) { sync.status = { state: 'off', message: '测试模式下不连接推送' }; return { imported: [], skipped: [] }; }
      sync.status = { state: 'checking', message: '正在检查推送…' };
      const out = { imported: [], skipped: [] };
      let index;
      try { index = await getJSON('pushes/index.json'); }
      catch (e) { sync.status = { state: 'offline', checkedAt: U.nowIso(), message: '无法连接推送源（离线或网络受限），稍后会再试' }; return out; }

      const st = SL.store.state;
      const done = new Set(SL.store.meta.pushesImported || []);
      const list = (index.pushes || []).filter((p) => U.isValidDate(p.date) && p.date <= today && p.date >= C.OFFICIAL_START).sort((a, b) => (a.date < b.date ? -1 : 1));
      for (const p of list) {
        const ptDone = (date) => SL.store.state.vocab.some((v) => v.batchId === 'PT-' + date.replace(/-/g, ''));
        const needWords = !done.has(p.date);
        const needPatterns = (p.patterns || 0) > 0 && !ptDone(p.date);
        if (!needWords && !needPatterns) continue;
        let file;
        try { file = await getJSON(p.file || ('pushes/' + p.date + '.json')); }
        catch (e) { out.skipped.push({ date: p.date, reason: '推送文件读取失败' }); continue; }

        // ① 15 个搭配
        if (needWords) {
          const batch = SL.store.state.batches.find((b) => b.date === p.date && b.id !== 'PRACTICE');
          if (batch && batch.status !== 'pending') out.skipped.push({ date: p.date, reason: '当天批次已在词库中（' + batch.count + ' 个），未重复导入' });
          else {
            const plan = SL.validate.planBatchImport(SL.store.state, { date: p.date, items: file.items || [], today, source: 'push' });
            if (plan.errors.length || !plan.toAdd.length) out.skipped.push({ date: p.date, reason: plan.errors.join('；') || '没有可导入的词' });
            else {
              plan.batch.note = '每日推送' + (file.generator ? ' · ' + file.generator : '');
              plan.batch.pushedAt = file.generatedAt || null;
              await SL.store.importBatch(plan);
              out.imported.push({ date: p.date, count: plan.toAdd.length, kind: 'words' });
            }
          }
          await mark(p.date);
        }
        // ② 3–5 个对话句式（单独计入“句式”，不占 15 个名额）
        if ((file.patterns || []).length && !ptDone(p.date)) {
          const items = file.patterns.map((x) => ({ category: 'WORK', subcategory: x.subcategory || 'Daily Communication', phrase: x.pattern || x.phrase, meaning: x.meaning, example: x.example, exampleZh: x.exampleZh, chinglish: x.usage || x.chinglish || '', type: x.type }));
          const plan = SL.validate.planBatchImport(SL.store.state, { date: p.date, items, today, source: 'push', kind: 'pattern' });
          if (plan.toAdd.length && !plan.errors.length) {
            await SL.store.importBatch(plan);
            out.imported.push({ date: p.date, count: plan.toAdd.length, kind: 'patterns' });
          } else if (plan.errors.length) out.skipped.push({ date: p.date, reason: '句式：' + plan.errors.join('；') });
        }
      }
      const last = list.length ? list[list.length - 1].date : null;
      sync.status = {
        state: 'ok', checkedAt: U.nowIso(), latest: last,
        message: out.imported.length ? '已接收 ' + out.imported.map((x) => U.shortDate(x.date) + ' 的 ' + x.count + (x.kind === 'patterns' ? ' 个句式' : ' 个搭配')).join('、')
          : (last === today ? '今天的推送已在词库中' : U.isWeekend(today) ? '周末没有推送' : '今天的推送还没发布，稍后会自动再查'),
      };
      return out;
    },
  };

  async function mark(date) {
    const done = SL.store.meta.pushesImported || [];
    if (!done.includes(date)) await SL.store.setMeta({ pushesImported: done.concat([date]) });
  }

  // 未来课表：读取已提前生成、但日期还没到的推送（只预览，不入库；到当天打开时才自动入库）
  sync.upcoming = async function () {
    const today = U.today();
    const index = await getJSON('pushes/index.json');
    const list = (index.pushes || []).filter((p) => U.isValidDate(p.date) && p.date > today).sort((a, b) => (a.date < b.date ? -1 : 1));
    const files = await Promise.all(list.map((p) => getJSON(p.file || ('pushes/' + p.date + '.json')).catch(() => null)));
    return list.map((p, i) => ({ date: p.date, items: (files[i] && files[i].items) || [], patterns: (files[i] && files[i].patterns) || [], failed: !files[i] }));
  };

  SL.sync = sync;
})(typeof window !== 'undefined' ? window : globalThis);
