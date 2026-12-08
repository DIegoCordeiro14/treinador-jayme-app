// docs/apex-v14/tools/export-logo.mjs — exporta a proposta de logo (SVG + PNG) a partir de prototype/logo.js.
// Uso (raiz do repo): node docs/apex-v14/tools/export-logo.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve('docs/apex-v14');
const out = path.join(root, 'logo'); mkdirSync(path.join(out, 'png'), { recursive: true });
const ctx = { journey() {}, I: () => '', chip: () => '', li: () => '', callout: () => '' };
vm.createContext(ctx);
vm.runInContext(readFileSync(path.join(root, 'prototype/logo.js'), 'utf8') + ';this.MARKS=MARKS;this.appIcon=appIcon;', ctx);
const { MARKS, appIcon } = ctx;
const wrap = (inner, w = 64, h = 64, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${extra}><title>Coach EDN</title>${inner}</svg>\n`;
const files = {
  'coach-edn-simbolo-laranja.svg': wrap(MARKS.progressao('#FF7A18')),
  'coach-edn-simbolo-volt.svg': wrap(MARKS.progressao('#C8FA75')),
  'coach-edn-simbolo-branco.svg': wrap(MARKS.progressao('#F2F6F9')),
  'coach-edn-simbolo-escuro.svg': wrap(MARKS.progressao('#0E151D')),
  'coach-edn-icone-app.svg': appIcon(512).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/var\(--brand\)/g, '#FF7A18'),
  'coach-edn-icone-app-volt.svg': appIcon(512).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/var\(--brand\)/g, '#C8FA75'),
  // Android adaptive icon: frente (símbolo na área segura de 66 dp em 108 dp) e fundo separados
  'android-adaptive-foreground.svg': wrap(`<g transform="translate(26.4 26.4) scale(.86)">${MARKS.progressao('#FF7A18')}</g>`, 108, 108),
  'android-adaptive-background.svg': wrap('<rect width="108" height="108" fill="#101923"/>', 108, 108),
  'android-notificacao-branco.svg': wrap(MARKS.progressao('#FFFFFF')),
  'conceito-b-anilha.svg': wrap(MARKS.anilha('#FF7A18')),
  'conceito-c-pico.svg': wrap(MARKS.pico('#FF7A18')),
  'coach-edn-logotipo.svg': wrap(`<g transform="scale(.75)">${MARKS.progressao('#FF7A18')}</g><text x="58" y="31" font-family="Inter, Segoe UI, Roboto, sans-serif" font-size="22" fill="#F2F6F9" font-weight="600">Coach <tspan font-weight="900" font-style="italic" fill="#FF7A18">EDN</tspan></text>`, 200, 48),
};
for (const [f, s] of Object.entries(files)) writeFileSync(path.join(out, f), s);
const b = await chromium.launch(); const p = await b.newPage();
for (const [f, sizes] of [['coach-edn-icone-app.svg', [512, 192, 180]], ['coach-edn-simbolo-laranja.svg', [32, 16]]]) {
  for (const s of sizes) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<html><body style="margin:0;background:transparent">${files[f].replace('<svg ', `<svg width="${s}" height="${s}" `)}</body></html>`);
    await p.screenshot({ path: path.join(out, 'png', `${f.replace('.svg', '')}-${s}.png`), omitBackground: true });
  }
}
await b.close();
console.log(Object.keys(files).length, 'SVG + 5 PNG em', out);
