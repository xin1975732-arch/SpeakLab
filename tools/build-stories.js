/* 生成剧情故事数据：node tools/build-stories.js
 * 读 stories/source.json，用 {{原文|搭配}} 标记的搭配去 pushes/ 和历史词里找释义，输出 js/data/stories.js（随网页一起打包，离线也能看）。 */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const gloss = new Map();
const tsv = fs.readFileSync(path.join(root, 'tools', 'recovery-source-20261205.tsv'), 'utf8').split('\n').slice(1);
tsv.forEach((l) => { const c = l.split('\t'); if (c[4]) gloss.set(norm(c[4]), { phrase: c[4], meaning: c[5], date: c[0] }); });
const idx = JSON.parse(fs.readFileSync(path.join(root, 'pushes', 'index.json'), 'utf8'));
idx.pushes.forEach((p) => {
  const f = JSON.parse(fs.readFileSync(path.join(root, p.file), 'utf8'));
  f.items.forEach((it) => { if (!gloss.has(norm(it.phrase))) gloss.set(norm(it.phrase), { phrase: it.phrase, meaning: it.meaning, date: p.date, example: it.example }); });
});
const src = JSON.parse(fs.readFileSync(path.join(root, 'stories', 'source.json'), 'utf8'));
const missing = [];
src.chapters.forEach((ch) => {
  ch.gloss = {};
  ch.paras.forEach(([en]) => {
    for (const m of en.matchAll(/\{\{([^|}]+)\|([^}]+)\}\}/g)) {
      const g = gloss.get(norm(m[2]));
      if (!g) missing.push(ch.title + '：' + m[2]); else ch.gloss[norm(m[2])] = g;
    }
  });
});
if (missing.length) { console.error('找不到这些搭配：\n- ' + missing.join('\n- ')); process.exit(1); }
const out = '/* 自动生成：node tools/build-stories.js（不要手改） */\n(function (g) { (g.SL = g.SL || {}).STORIES = ' + JSON.stringify(src) + '; })(typeof window !== \'undefined\' ? window : globalThis);\n';
fs.writeFileSync(path.join(root, 'js', 'data', 'stories.js'), out);
console.log('已生成 ' + src.chapters.length + ' 章，' + src.chapters.reduce((a, c) => a + Object.keys(c.gloss).length, 0) + ' 个搭配');
