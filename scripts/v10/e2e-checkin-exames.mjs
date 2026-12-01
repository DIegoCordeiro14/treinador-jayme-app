// scripts/v10/e2e-checkin-exames.mjs — APEX V14 M-20 (check-in pré-treino) e M-21 (exames de imagem).
// Uso: V10_EMAIL=... V10_PASSWORD=... V10_PLAN=... V10_DAY=... node scripts/v10/e2e-checkin-exames.mjs <baseUrl>
// Cria um exame sintético (PNG 1×1) e o exclui no fim; o check-in fica gravado (dado de teste da conta sintética).
import { chromium, devices } from '@playwright/test';

const [baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
const { V10_EMAIL, V10_PASSWORD, V10_PLAN, V10_DAY } = process.env;
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  ok  ' + n); } else { fail++; console.log('FAIL  ' + n + (x ? '  » ' + x : '')); } };

const b = await chromium.launch();
const p = await (await b.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' })).newPage();
p.on('dialog', (d) => d.accept());
const bad = [];
p.on('response', (r) => { if (/medical_exams|readiness_checkins|medical-exams/.test(r.url()) && r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 90)}`); });
await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await p.fill('#email', V10_EMAIL); await p.fill('#password', V10_PASSWORD);
await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);

// ── M-20: check-in ──
await p.goto(`${baseUrl}/app/treinos/${V10_PLAN}/executar?day=${V10_DAY}`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
const sum = p.locator('summary', { hasText: 'Como você está hoje?' });
ok('check-in: aparece no pré-treino', await sum.count() === 1);
await sum.click();
await p.getByRole('radiogroup', { name: 'Energia' }).getByRole('radio').nth(1).click();
await p.getByRole('button', { name: 'Salvar check-in' }).click();
await p.waitForTimeout(1500);
const st = (await p.getByRole('status').allInnerTexts()).join(' ');
ok('check-in: salvo (não "em ativação")', /Check-in salvo/.test(st) && !/em ativação/.test(st), st.slice(0, 120));

// ── M-21: exames ──
await p.goto(`${baseUrl}/app/condicoes`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
const sec = p.getByRole('region', { name: 'Exames de imagem' });
ok('exames: seção visível', await sec.isVisible());
ok('exames: não está "em ativação"', !/em ativação/.test(await sec.innerText()));
ok('exames: aviso de não interpretação', /não interpreta imagens médicas/.test(await sec.innerText()));
const before = await sec.getByRole('button', { name: 'Excluir exame' }).count();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await sec.locator('input[type=file]').setInputFiles({ name: 'e2e-raiox.png', mimeType: 'image/png', buffer: png });
await sec.getByRole('button', { name: 'Guardar exame' }).click();
await p.waitForTimeout(2500);
const after = await sec.getByRole('button', { name: 'Excluir exame' }).count();
ok('exames: envio grava e lista', after === before + 1, `${before} → ${after}`);
await sec.getByRole('button', { name: 'Ver' }).first().click();
const viewer = p.getByRole('dialog', { name: 'Visualizador de exame' });
await viewer.waitFor({ timeout: 5000 }).catch(() => {});
ok('exames: visualizador abre', await viewer.isVisible());
if (await viewer.isVisible()) {
  for (const n of ['Ampliar', 'Girar', 'Contraste']) await viewer.getByRole('button', { name: n }).click();
  ok('exames: imagem carregada no visualizador', await viewer.locator('img').evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false));
  await viewer.getByRole('button', { name: 'Fechar' }).click();
}
// remove o exame sintético (o mais recente é o primeiro da lista)
await sec.getByRole('button', { name: 'Excluir exame' }).first().click();
await p.waitForTimeout(2000);
ok('exames: exclusão remove da lista', await sec.getByRole('button', { name: 'Excluir exame' }).count() === before);
ok('sem erros de rede nas tabelas/bucket novos', bad.length === 0, bad.join(' | '));

await b.close();
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
