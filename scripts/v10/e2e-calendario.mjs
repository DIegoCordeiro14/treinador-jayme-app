// scripts/v10/e2e-calendario.mjs — Calendário: ordem dos blocos, linha do tempo com treinos/cardio, a11y.
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/e2e-calendario.mjs <baseUrl> [shotDir]
import { chromium } from '@playwright/test';

const [baseUrl = 'http://localhost:3000', shotDir] = process.argv.slice(2);
const b = await chromium.launch();
let fail = 0;
const ok = (n, c, x = '') => { console.log((c ? '  ok  ' : 'FAIL  ') + n + (c ? '' : '  » ' + x)); if (!c) fail++; };

for (const [w, h] of [[390, 844], [1280, 900]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, locale: 'pt-BR' })).newPage();
  await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await p.fill('#email', process.env.V10_EMAIL); await p.fill('#password', process.env.V10_PASSWORD);
  await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);
  await p.goto(`${baseUrl}/app/calendario`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(2500);
  const txt = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  const iGrid = txt.search(/Musculação planejada/i), iTl = txt.search(/Linha do tempo do atleta/i);
  ok(`[${w}] linha do tempo aparece`, iTl >= 0);
  ok(`[${w}] grade do mês vem antes da linha do tempo`, iGrid >= 0 && iTl > iGrid, `grade=${iGrid} tl=${iTl}`);
  ok(`[${w}] linha do tempo usa dd/mm`, /\b\d{2}\/\d{2}\b/.test(txt.slice(iTl)));
  const tl = txt.slice(iTl, iTl + 3000);
  ok(`[${w}] linha do tempo lista treino ou cardio`, /🏋|🏃|Corrida|Treino|km/i.test(tl), tl.slice(0, 160));
  ok(`[${w}] botões de mês têm rótulo`, (await p.getByRole('button', { name: 'Mês anterior' }).count()) === 1 && (await p.getByRole('button', { name: 'Próximo mês' }).count()) === 1);
  ok(`[${w}] dia de hoje tem rótulo acessível`, (await p.locator('button[aria-label$=", hoje"]').count()) === 1);
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(`[${w}] sem rolagem horizontal`, sw <= 1, `excesso ${sw}px`);
  if (shotDir) await p.screenshot({ path: `${shotDir}/calendario-${w}.png`, fullPage: true });
  await p.context().close();
}
await b.close();
process.exit(fail ? 1 : 0);
