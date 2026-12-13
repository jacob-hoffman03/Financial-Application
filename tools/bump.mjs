/* Set the app version everywhere a browser could hold an old copy: the stylesheet and script tags
   in index.html, VERSION in app.js, and every module import (./x.js?v=…), so a phone never mixes
   new and old files after a deploy.   npm run bump -- 1.4.0 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || '')) { console.error('usage: npm run bump -- 1.2.3'); process.exit(1); }
const edit = (file, fn) => { const s = readFileSync(file, 'utf8'), t = fn(s); if (t !== s) writeFileSync(file, t); };
edit('index.html', s => s.replace(/(styles\.css|wallet\.css|js\/theme\.js|js\/app\.js)(\?v=[\d.]+)?"/g, `$1?v=${v}"`));
for (const f of readdirSync('js').filter(f => f.endsWith('.js'))) {
  edit(`js/${f}`, s => s
    .replace(/(from\s+'\.\/[\w-]+\.js)(\?v=[\d.]+)?'/g, `$1?v=${v}'`)
    .replace(/^const VERSION = '[\d.]+';/m, `const VERSION = '${v}';`));
}
console.log('version', v);
