/* SpeakLab — 扩展接口（预留）
 * 所有外部集成只能通过这里调用核心数据层，并且同样经过导入校验，不会绕开“推送 ≠ 学习”等规则。
 *
 * 在浏览器控制台或未来的插件中使用：
 *   await SpeakLab.importDailyBatch('2026-12-07', [{category, subcategory, phrase, meaning, example, exampleZh, chinglish}, ...])
 *   SpeakLab.stats()          // Dashboard 全部指标
 *   SpeakLab.exportBackup()   // 完整备份对象
 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});
  const U = SL.util;

  const registry = [
    { key: 'dailyImport', name: '每日 15 个新搭配自动导入', desc: 'SpeakLab.importDailyBatch(date, items)，与手动导入共用同一套校验', status: 'ready' },
    { key: 'dailyPush', name: '每日 15 个搭配自动推送', desc: '工作日早上发布到 GitHub 仓库 pushes/，打开时自动入库；推送只入库，不算学习', status: 'ready' },
    { key: 'chatgptSync', name: 'ChatGPT 定时推送内容同步', desc: '把推送内容转成 items 后调用 importDailyBatch；推送只入库，不算学习', status: 'reserved' },
    { key: 'aiDialogue', name: 'AI 生成商业场景对话', desc: 'SpeakLab.registerProvider("aiDialogue", fn)', status: 'reserved' },
    { key: 'aiSpeakingCorrection', name: 'AI 纠正英语口语', desc: '结果写入口语记录 note 字段', status: 'reserved' },
    { key: 'asr', name: '语音识别与发音评分', desc: '预留 provider：asr(audioBlob) → {text, score}', status: 'reserved' },
    { key: 'interviewGen', name: '按职业方向生成面试题', desc: '预留 provider；当前使用内置题库', status: 'reserved' },
    { key: 'bpReport', name: '财务 BP 英语汇报模拟', desc: '口语记录类型“财务汇报模拟”已可用', status: 'reserved' },
    { key: 'techLexicon', name: 'AI 消费电子行业专业词库', desc: '作为批次导入，归入 AI & Consumer Electronics', status: 'reserved' },
  ];
  const providers = {};

  SL.ext = {
    list: () => registry.map((r) => ({ ...r, status: providers[r.key] ? 'ready' : r.status })),
    ready() {
      global.SpeakLab = Object.freeze({
        version: SL.C.VERSION,
        async importDailyBatch(date, items, opts) {
          const plan = SL.validate.planBatchImport(SL.store.state, { date, items, today: U.today(), source: (opts && opts.source) || 'api' });
          if (plan.errors.length) return { ok: false, errors: plan.errors, rows: plan.rows.map((r) => ({ line: r.line, errors: r.errors })) };
          await SL.store.importBatch(plan);
          return { ok: true, added: plan.toAdd.map((v) => v.id), warnings: plan.warnings };
        },
        stats: () => { const o = SL.engine.overview(SL.store.state, SL.store.index()); delete o.queue; return o; },
        exportBackup: () => SL.store.exportObject(),
        validate: () => SL.validate.integrityChecks(SL.store.state, U.today(), SL.store.meta),
        registerProvider(key, fn) {
          if (!registry.some((r) => r.key === key)) throw new Error('未知扩展：' + key);
          if (typeof fn !== 'function') throw new Error('provider 必须是函数');
          providers[key] = fn;
          return true;
        },
        provider: (key) => providers[key] || null,
      });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
