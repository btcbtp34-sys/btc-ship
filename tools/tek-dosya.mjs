// Derlenen uygulamayı, sunucu ve internet olmadan açılan tek bir HTML dosyasına toplar.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist/istif-plani/browser';
const files = readdirSync(dist);
const read = name => readFileSync(join(dist, name), 'utf8');

const css = read(files.find(f => /^styles.*\.css$/.test(f))).replace(/url\("?\.?\/?media\/([^")]+)"?\)/g, (_, f) =>
  `url(data:font/woff2;base64,${readFileSync(join(dist, 'media', f)).toString('base64')})`);
const js = ['polyfills', 'main'].map(n => files.find(f => f.startsWith(n) && f.endsWith('.js'))).filter(Boolean)
  .map(f => `<script type="module">${read(f).replace(/<\/script/gi, '<\\/script')}</script>`).join('\n');

const html = read('index.html')
  .replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
  .replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<link rel="(stylesheet|modulepreload)"[^>]*>/g, '')
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/<base[^>]*>/, '')
  .replace('</head>', () => `<style>${css}</style></head>`)
  .replace('</body>', () => `${js}</body>`);
writeFileSync('istif-plani-sunum.html', html);
console.log(`istif-plani-sunum.html hazır (${Math.round(html.length / 1024)} KB)`);
