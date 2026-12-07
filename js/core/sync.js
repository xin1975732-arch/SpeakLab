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
        if (done.has(p.date)) continue;
        const batch = st.batches.find((b) => b.date === p.date && b.id !== 'PRACTICE');
        if (batch && batch.status !== 'pending') { out.skipped.push({ date: p.date, reason: '当天批次已在词库中（' + batch.count + ' 个），未重复导入' }); await mark(p.date); continue; }
        let file;
        try { file = await getJSON(p.file || ('pushes/' + p.date + '.json')); }
        catch (e) { out.skipped.push({ date: p.date, reason: '推送文件读取失败' }); continue; }
        const plan = SL.validate.planBatchImport(SL.store.state, { date: p.date, items: file.items || [], today, source: 'push' });
        if (plan.errors.length || !plan.toAdd.length) { out.skipped.push({ date: p.date, reason: plan.errors.join('；') || '没有可导入的词' }); await mark(p.date); continue; }
        plan.batch.note = '每日推送' + (file.generator ? ' · ' + file.generator : '');
        plan.batch.pushedAt = file.generatedAt || null;
        await SL.store.importBatch(plan);
        await mark(p.date);
        out.imported.push({ date: p.date, count: plan.toAdd.length, warnings: plan.warnings });
      }
      const last = list.length ? list[list.length - 1].date : null;
      sync.status = {
        state: 'ok', checkedAt: U.nowIso(), latest: last,
        message: out.imported.length ? '已接收 ' + out.imported.map((x) => U.shortDate(x.date) + ' 的 ' + x.count + ' 个词').join('、')
          : (last === today ? '今天的推送已在词库中' : U.isWeekend(today) ? '周末没有推送' : '今天的推送还没发布，稍后会自动再查'),
      };
      return out;
    },
  };

  async function mark(date) {
    const done = SL.store.meta.pushesImported || [];
    if (!done.includes(date)) await SL.store.setMeta({ pushesImported: done.concat([date]) });
  }

  SL.sync = sync;
})(typeof window !== 'undefined' ? window : globalThis);
