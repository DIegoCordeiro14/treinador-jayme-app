// scripts/brand/generate-icons.mjs — gera todos os ícones do Coach EDN a partir da logo (APEX V14, conceito B "Anilhas", Volt).
// Uso: node scripts/brand/generate-icons.mjs
// Saída: public/icons/coach-edn-*.png (PWA/navegador), public/apple-touch-icon.png,
//        native/android/res/** (launcher legado, redondo, adaptativo e splash — copiados pelo CI do APK).
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const VOLT = '#C8FA75';
const MID = '#101923';
const MID_LIGHT = '#1D2B38';
// mesmo desenho de src/components/brand/logo.tsx
const MARK = (c = VOLT) => `<g transform="skewX(-10) translate(6 0)" fill="${c}"><rect x="12" y="12" width="8" height="40" rx="2"/><rect x="23" y="44" width="17" height="8" rx="2"/><rect x="23" y="28" width="23" height="8" rx="2"/><rect x="23" y="12" width="29" height="8" rx="2"/></g>`;
// o desenho ocupa ~x 10–50, y 12–52 na grade 64 → centro visual ~ (31,32); compensação horizontal leve
const centered = (scale) => `<g transform="translate(32 32) scale(${scale}) translate(-31 -32)">${MARK()}</g>`;
const svg = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">${bg ?? ''}${inner}</svg>`;
const grad = `<defs><radialGradient id="g" cx="25%" cy="15%" r="95%"><stop offset="0" stop-color="${MID_LIGHT}"/><stop offset="1" stop-color="${MID}"/></radialGradient></defs>`;
const SHAPES = {
  // ícone "any": cantos arredondados, símbolo a 72%
  rounded: svg(centered(0.72), `${grad}<rect width="64" height="64" rx="15" fill="url(#g)"/><rect x=".5" y=".5" width="63" height="63" rx="15" fill="none" stroke="rgba(255,255,255,.08)"/>`),
  // maskable / launcher legado: fundo sangrado; símbolo dentro da zona segura (círculo de 80%)
  full: svg(centered(0.58), `${grad}<rect width="64" height="64" fill="url(#g)"/>`),
  round: svg(centered(0.62), `${grad}<circle cx="32" cy="32" r="32" fill="url(#g)"/>`),
  // frente do ícone adaptativo (108 dp; zona segura 66 dp ≈ 61%) — sem fundo
  foreground: svg(centered(0.5)),
  // favicon: bloco escuro (Volt sozinho some em aba clara: contraste 1,1:1 no branco)
  // ícone de notificação Android: símbolo branco, sem fundo (o sistema pinta)
  notif: svg(`<g transform="translate(32 32) scale(0.95) translate(-31 -32)">${MARK('#FFFFFF')}</g>`),
  favicon: svg(centered(0.8), `<rect width="64" height="64" rx="13" fill="${MID}"/>`),
};

const outs = [
  ['public/icons/coach-edn-16.png', 'favicon', 16, 16],
  ['public/icons/coach-edn-32.png', 'favicon', 32, 32],
  ['public/icons/coach-edn-192.png', 'rounded', 192, 192],
  ['public/icons/coach-edn-512.png', 'rounded', 512, 512],
  ['public/icons/coach-edn-maskable-512.png', 'full', 512, 512],
  ['public/apple-touch-icon.png', 'full', 180, 180], // iOS arredonda sozinho
];
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  outs.push([`native/android/res/mipmap-${d}/ic_launcher.png`, 'full', 48 * k, 48 * k]);
  outs.push([`native/android/res/mipmap-${d}/ic_launcher_round.png`, 'round', 48 * k, 48 * k]);
  outs.push([`native/android/res/mipmap-${d}/ic_launcher_foreground.png`, 'foreground', 108 * k, 108 * k]);
  outs.push([`native/android/res/drawable-${d}/ic_stat_coach.png`, 'notif', 24 * k, 24 * k]);
}
// splash base (o CI redimensiona/recorta para cada splash.png do template)
const splash = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732" width="100%" height="100%"><defs><radialGradient id="s" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="${MID_LIGHT}"/><stop offset="1" stop-color="#0E151D"/></radialGradient></defs><rect width="2732" height="2732" fill="url(#s)"/><g transform="translate(1366 1366) scale(9) translate(-31 -32)">${MARK()}</g></svg>`;

const b = await chromium.launch();
const p = await b.newPage();
async function render(file, markup, w, h) {
  mkdirSync(path.dirname(file), { recursive: true });
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(`<html><body style="margin:0;background:transparent;width:${w}px;height:${h}px">${markup}</body></html>`);
  await p.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
}
for (const [file, shape, w, h] of outs) await render(file, SHAPES[shape], w, h);
await render('native/android/res/splash-master.png', splash, 2732, 2732);
await b.close();

// ícone adaptativo: fundo Midnight + frente
mkdirSync('native/android/res/mipmap-anydpi-v26', { recursive: true });
mkdirSync('native/android/res/values', { recursive: true });
const adaptive = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n    <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
writeFileSync('native/android/res/mipmap-anydpi-v26/ic_launcher.xml', adaptive);
writeFileSync('native/android/res/mipmap-anydpi-v26/ic_launcher_round.xml', adaptive);
writeFileSync('native/android/res/values/ic_launcher_background.xml', `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${MID}</color>\n</resources>\n`);
console.log(`${outs.length + 1} PNG + 3 XML gerados`);
