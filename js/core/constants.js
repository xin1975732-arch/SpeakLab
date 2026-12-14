/* SpeakLab — 业务常量 */
(function (global) {
  'use strict';
  const SL = (global.SL = global.SL || {});

  SL.C = {
    APP: 'SpeakLab',
    VERSION: '1.2.0',
    SCHEMA: 2,
    OFFICIAL_START: '2026-11-25', // 正式学习批次起点
    DAILY_NEW: 5, // 2026-12-15 起每个工作日 5 个（Money 12-14 决定：总量上限 1000，以复习为主）
    DAILY_NEW_BEFORE: 15, // 2026-12-14 及以前的批次标准为 15 个
    DAILY_NEW_FROM: '2026-12-15',
    VOCAB_CAP: 1000,
    dailyNew(date) { return date && date < '2026-12-15' ? 15 : 5; },
    SAMPLE_MIN: 30, // 已测词少于此数时，熟练率标注“样本不足”

    // 艾宾浩斯节点（相对实际学习日期）
    NODES: [
      { key: 'D0', offset: 0, label: 'D0 学习当天' },
      { key: 'D1', offset: 1, label: 'D+1' },
      { key: 'D3', offset: 3, label: 'D+3' },
      { key: 'D7', offset: 7, label: 'D+7' },
      { key: 'D15', offset: 15, label: 'D+15' },
      { key: 'D30', offset: 30, label: 'D+30' },
    ],
    EXTRA: 'EXTRA', // 薄弱强化 / 累计复盘 / 自由练习：不完成节点，但计入成绩

    STATUS: {
      untested: { label: '未测', cls: 'st-untested' },
      fluent: { label: '熟练', cls: 'st-fluent' },
      hesitant: { label: '犹豫', cls: 'st-hesitant' },
      unknown: { label: '不会', cls: 'st-unknown' },
    },
    RATINGS: ['fluent', 'hesitant', 'unknown'],

    CATEGORIES: [
      {
        key: 'FIN', name: 'Finance & FP&A', cn: '财务分析与经营管理', color: '#7c6cf2',
        subs: ['Financial Reporting', 'Budgeting & Forecasting', 'Variance Analysis', 'Cost Management', 'Profitability Analysis', 'Cash Flow', 'Business Partnering'],
        aliases: ['finance', 'fp&a', 'finance & fp&a', 'finance and fp&a', '财务', 'fin'],
      },
      {
        key: 'TECH', name: 'AI & Consumer Electronics', cn: 'AI / 互联网 / 消费电子', color: '#3aa8f0',
        subs: ['AI Smart Glasses', 'AI Hardware', 'Consumer Electronics', 'Internet Business', 'Subscription Model', 'User Growth', 'Product Economics', 'SaaS Metrics'],
        aliases: ['ai', 'tech', 'ai & consumer electronics', 'ai and consumer electronics', 'consumer electronics', '科技', '行业'],
      },
      {
        key: 'WORK', name: 'Workplace Communication', cn: '职场沟通', color: '#2fbf8f',
        subs: ['Business Meetings', 'Cross-functional Collaboration', 'Daily Communication', 'Negotiation', 'Problem Solving', 'Job Interviews'],
        aliases: ['workplace', 'workplace communication', 'communication', '职场', 'work'],
      },
    ],

    WEEKDAY_TASKS: [
      { key: 'new', label: '新词学习（先清完到期复习，再学 5 个搭配 + 2 个对话句式，完成 D0 主动回忆）' },
      { key: 'due', label: '到期复习' },
      { key: 'recall', label: '主动回忆（先看中文，说出/写出英文）' },
      { key: 'shadow', label: '商业对话跟读' },
      { key: 'speak', label: '60–90 秒英语口语输出', speaking: 'speaking' },
      { key: 'conv', label: '实战表达：记下今天和同事沟通时卡壳的句子，并练一遍' },
    ],
    WEEKEND_TASKS: [
      { key: 'weekly', label: '本周累计复盘' },
      { key: 'weak', label: '薄弱词强化' },
      { key: 'due', label: '到期复习' },
      { key: 'interview', label: '模拟面试', speaking: 'interview' },
      { key: 'speak', label: '综合口语输出', speaking: 'speaking' },
      { key: 'conv', label: '复盘本周实战表达（卡壳句子）' },
    ],

    SPEAKING_TYPES: {
      speaking: '口语输出', shadow: '对话跟读', interview: '模拟面试', report: '财务汇报模拟',
    },

    // 模拟面试题（内置题目，供周末训练；不是学习数据）
    INTERVIEW_PROMPTS: [
      'Walk me through your background and why you want to move into a Finance BP role in tech.',
      'How would you explain a 10% revenue miss versus budget to a non-finance product leader?',
      'Tell me about a time you challenged a business partner\'s assumptions with data.',
      'How would you build a unit economics model for an AI smart glasses product?',
      'What KPIs would you track for a subscription-based consumer hardware business?',
      'How do you prioritize when sales, product and supply chain all need your analysis this week?',
      'Describe how you would run a monthly variance review meeting.',
      'What drives gross margin in consumer electronics, and how can Finance influence it?',
      'How would you forecast cash flow for an overseas subsidiary with FX exposure?',
      'Tell me about a process you automated or improved in your finance work.',
      'How would you evaluate whether to launch a new AI hardware SKU?',
      'Where do you see AI changing the FP&A function in the next three years?',
    ],
  };

  SL.C.NODE_KEYS = SL.C.NODES.map((n) => n.key);
  SL.C.nodeLabel = (k) => (k === SL.C.EXTRA ? '强化/复盘' : (SL.C.NODES.find((n) => n.key === k) || { label: k }).label);
  SL.C.cat = (key) => SL.C.CATEGORIES.find((c) => c.key === key);

  // 把各种写法的分类名解析为分类 key
  SL.C.resolveCategory = (raw) => {
    if (!raw) return null;
    const s = String(raw).trim().toLowerCase();
    for (const c of SL.C.CATEGORIES) {
      if (s === c.key.toLowerCase() || s === c.name.toLowerCase() || c.aliases.includes(s)) return c.key;
    }
    // 子类名也能反推出大类
    for (const c of SL.C.CATEGORIES) {
      if (c.subs.some((x) => x.toLowerCase() === s)) return c.key;
    }
    return null;
  };
  SL.C.resolveSub = (catKey, raw) => {
    const c = SL.C.cat(catKey);
    if (!c || !raw) return '';
    const s = String(raw).trim().toLowerCase();
    return c.subs.find((x) => x.toLowerCase() === s) || '';
  };

  if (typeof module !== 'undefined') module.exports = SL;
})(typeof window !== 'undefined' ? window : globalThis);
