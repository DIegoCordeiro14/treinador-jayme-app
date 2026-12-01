// scripts/v10/check-dashboard-text.mjs — confere textos do dashboard (briefing e qualidade dos dados).
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/check-dashboard-text.mjs <baseUrl>
import { chromium } from '@playwright/test';

const [baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'pt-BR' })).newPage();
await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await p.fill('#email', process.env.V10_EMAIL); await p.fill('#password', process.env.V10_PASSWORD);
await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);
await p.goto(`${baseUrl}/app/dashboard`, { waitUntil: 'networkidle' });
await p.waitForTimeout(2500);
const txt = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
let fail = 0;
const ok = (n, c, x = '') => { console.log((c ? '  ok  ' : 'FAIL  ') + n + (c ? '' : '  » ' + x)); if (!c) fail++; };
ok('briefing não diz "nenhum treino" para quem já treinou', !/Nenhum treino registrado ainda/.test(txt));
ok('briefing informa os dias sem treinar', /\d+ dias sem treinar/.test(txt), (txt.match(/[^.]{0,40}sem treinar[^.]{0,20}/) ?? [''])[0]);
ok('qualidade dos dados não mostra "Anamnese 0%"', !/Anamnese 0%/.test(txt), (txt.match(/Qualidade dos dados[^·]{0,80}/) ?? [''])[0]);
ok('um único EDN 360 visível', (txt.match(/EDN 360/g) ?? []).length >= 1 && !/Score EDN 360°/.test(txt));
await b.close();
process.exit(fail ? 1 : 0);
