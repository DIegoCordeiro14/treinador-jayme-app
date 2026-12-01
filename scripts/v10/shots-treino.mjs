// scripts/v10/shots-treino.mjs — capturas (área visível, Pixel 7) do treino: execução, descanso e resumo.
// Uso: V10_EMAIL=... V10_PASSWORD=... V10_PLAN=... V10_DAY=... node scripts/v10/shots-treino.mjs <baseUrl> <outDir>
// Nada é salvo no banco (não clica em "Salvar treino"); limpa o progresso local no fim.
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [baseUrl = 'http://localhost:3000', out = '.v10-shots/treino'] = process.argv.slice(2);
const { V10_EMAIL, V10_PASSWORD, V10_PLAN, V10_DAY } = process.env;
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const p = await (await b.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' })).newPage();
await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await p.fill('#email', V10_EMAIL); await p.fill('#password', V10_PASSWORD);
await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);
await p.goto(`${baseUrl}/app/treinos/${V10_PLAN}/executar?day=${V10_DAY}`, { waitUntil: 'networkidle' });
await p.getByRole('button', { name: /iniciar treino/i }).click(); await p.waitForTimeout(1200);
await p.screenshot({ path: `${out}/1-execucao.png` });
const card = p.getByRole('region', { name: 'Próxima série' });
for (const [kg, reps] of [['40', '10'], ['60', '6']]) {
  await card.getByLabel('Carga (kg)').fill(kg); await card.getByLabel(/Reps/).fill(reps);
  await card.getByRole('button', { name: /registrar série/i }).click(); await p.waitForTimeout(900);
}
await p.screenshot({ path: `${out}/2-descanso.png` });
await p.getByRole('button', { name: /Pular descanso/ }).click();
for (const [kg, reps] of [['90', '6'], ['85', '8']]) {
  await card.getByLabel('Carga (kg)').fill(kg); await card.getByLabel(/Reps/).fill(reps);
  await card.getByRole('button', { name: /registrar série/i }).click(); await p.waitForTimeout(900);
  const pular = p.getByRole('button', { name: /Pular descanso/ });
  if (await pular.count()) await pular.click();
}
await p.getByRole('button', { name: 'Encerrar treino' }).click(); await p.waitForTimeout(800);
await p.screenshot({ path: `${out}/3-resumo.png` });
await p.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('edn_workout_progress_')).forEach(k => localStorage.removeItem(k)));
await b.close();
console.log('OK');
