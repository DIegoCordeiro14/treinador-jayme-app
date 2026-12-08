// docs/apex-v14/tools/capture-v13.mjs — captura as 112 jornadas do protótipo APEX V13 (referência).
// Uso: node docs/apex-v14/tools/capture-v13.mjs <caminho do apex-v13.html> <pasta de saída>
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [src, out] = process.argv.slice(2);
const url = pathToFileURL(src).href;
const b = await chromium.launch();
for (const [mode, w, h] of [['android', 412, 915], ['web', 1440, 900]]) {
  mkdirSync(`${out}/${mode}`, { recursive: true });
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })).newPage();
  const n = await (async () => { await p.goto(`${url}?screen=0`); return p.evaluate(() => D.length); })();
  for (let i = 0; i < n; i++) {
    await p.goto(`${url}?screen=${i}${mode === 'android' ? '&mode=android' : ''}&preview`);
    await p.screenshot({ path: `${out}/${mode}/${String(i + 1).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 70, fullPage: mode === 'android' });
  }
  console.log(mode, n);
}
await b.close();
