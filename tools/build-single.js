/* 把 index.html 及其引用的 CSS/JS 合并成一个独立文件 dist/SpeakLab.html（双击即可使用）。
 * 运行：node tools/build-single.js */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, (_, f) => '<style>\n' + fs.readFileSync(path.join(root, f), 'utf8') + '\n</style>');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => '<script>\n/* ==== ' + f + ' ==== */\n' + fs.readFileSync(path.join(root, f), 'utf8').replace(/<\/script/g, '<\\/script') + '\n</script>');
if (/src="js|href="css/.test(html)) throw new Error('仍有未内联的资源');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'SpeakLab.html'), html);
console.log('dist/SpeakLab.html', (html.length / 1024).toFixed(0) + ' KB');
