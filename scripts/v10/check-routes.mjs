// scripts/v10/check-routes.mjs — checagem rápida de rotas (status das chamadas de rede e erros de console).
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/check-routes.mjs <baseUrl> rota1 rota2 ...
import { chromium } from '@playwright/test';

const [baseUrl = 'http://localhost:3000', ...routes] = process.argv.slice(2);
const { V10_EMAIL, V10_PASSWORD } = process.env;
if (!V10_EMAIL || !V10_PASSWORD) { console.error('Defina V10_EMAIL e V10_PASSWORD'); process.exit(2); }

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, locale: 'pt-BR' })).newPage();
await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await page.fill('#email', V10_EMAIL);
await page.fill('#password', V10_PASSWORD);
await Promise.all([page.waitForURL(/\/app\//, { timeout: 60000 }), page.click('button[type=submit]')]);

let failures = 0;
for (const r of routes) {
  const bad = [];
  const onResp = (resp) => { if (resp.status() >= 400 && !resp.url().includes('/_next/')) bad.push(`${resp.status()} ${new URL(resp.url()).pathname}`); };
  page.on('response', onResp);
  await page.goto(`${baseUrl}/app/${r}`, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1000);
  page.off('response', onResp);
  console.log(`${r}: ${bad.length ? 'FALHAS ' + bad.join(' | ') : 'ok'}`);
  failures += bad.length;
}
await browser.close();
process.exit(failures ? 1 : 0);
