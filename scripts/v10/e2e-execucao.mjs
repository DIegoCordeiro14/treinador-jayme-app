// scripts/v10/e2e-execucao.mjs — execução do treino (V10 Blocos 15/17/19), emulação Android (Pixel 7).
// Uso: V10_EMAIL=... V10_PASSWORD=... V10_PLAN=... V10_DAY=... node scripts/v10/e2e-execucao.mjs <baseUrl>
// Não salva treino (nunca clica em "Salvar treino"); limpa o progresso local no fim.
import { chromium, devices } from '@playwright/test';

const [baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
const { V10_EMAIL, V10_PASSWORD, V10_PLAN, V10_DAY } = process.env;
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  ok  ' + n); } else { fail++; console.log('FAIL  ' + n + (x ? '  » ' + x : '')); } };

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' });
const page = await ctx.newPage();
await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await page.fill('#email', V10_EMAIL);
await page.fill('#password', V10_PASSWORD);
await Promise.all([page.waitForURL(/\/app\//, { timeout: 60000 }), page.click('button[type=submit]')]);

await page.goto(`${baseUrl}/app/treinos/${V10_PLAN}/executar?day=${V10_DAY}`, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /iniciar treino/i }).click();
await page.waitForTimeout(1200);
const vh = page.viewportSize().height;

ok('modo imersivo: sem barra inferior do app', (await page.getByRole('navigation', { name: 'Navegação principal' }).count()) === 0);
ok('cabeçalho do treino com pausar/encerrar', await page.getByRole('button', { name: 'Pausar treino' }).isVisible() && await page.getByRole('button', { name: 'Encerrar treino' }).isVisible());
const pauseBox = await page.getByRole('button', { name: 'Pausar treino' }).boundingBox();
ok('botão pausar ≥ 44 px', (pauseBox?.height ?? 0) >= 44, String(pauseBox?.height));

const card = page.getByRole('region', { name: 'Próxima série' });
ok('cartão "Próxima série" visível', await card.isVisible());
const reg = card.getByRole('button', { name: /registrar série/i });
const regBox = await reg.boundingBox();
ok('"Registrar série" cabe na 1ª tela (sem rolar)', regBox && regBox.y + regBox.height <= vh, `${Math.round((regBox?.y ?? 0) + (regBox?.height ?? 0))} de ${vh}px`);
ok('cartão começa na série 1', /Próxima série · 1 de \d+/i.test(await card.innerText()));
ok('sem reps: registrar bloqueado', await reg.isDisabled());

const usar = card.getByRole('button', { name: 'Usar sugestão' });
if (await usar.count()) {
  const kgBefore = await card.getByLabel('Carga (kg)').inputValue();
  ok('sugestão NÃO é preenchida sozinha (Bloco 19)', kgBefore === '', kgBefore);
  await usar.click();
  ok('"Usar sugestão" preenche carga e reps', (await card.getByLabel('Carga (kg)').inputValue()) !== '' && (await card.getByLabel(/Reps/).inputValue()) !== '');
} else {
  await card.getByLabel(/Reps/).fill('10');
}
await card.getByRole('radio', { name: '1' }).click();
ok('RIR escolhido por toque', (await card.getByRole('radio', { name: '1' }).getAttribute('aria-checked')) === 'true');
await reg.click();
await page.waitForTimeout(800);
const rest = page.getByText('Descanso', { exact: true });
const restShown = await rest.count() > 0;
// série 1 é aquecimento neste plano → sem timer (comportamento mantido); nas demais o descanso abre
ok('série registrada', (await page.getByRole('button', { name: /Série 1 concluída/ }).count()) === 1);
if (restShown) await page.getByRole('button', { name: /Pular descanso/ }).click();
ok('cartão avança para a série 2', /Próxima série · 2 de \d+/i.test(await card.innerText()), await card.innerText());

// série 2 (feeder) → deve abrir o descanso adaptativo
await card.getByLabel(/Reps/).fill('6');
await card.getByRole('button', { name: /registrar série/i }).click();
await page.waitForTimeout(800);
ok('descanso adaptativo abre após série não-aquecimento', await page.getByText('Descanso', { exact: true }).count() > 0);
const motivo = await page.getByText('Motivos').count();
ok('timer mostra os motivos do motor', motivo > 0);
const aSeguir = await page.getByText('A seguir').locator('..').innerText().catch(() => '');
ok('timer mostra o que vem a seguir (série 3)', /Série 3/.test(aSeguir), aSeguir);
const ajuste = page.getByRole('button', { name: 'Aumentar 30 segundos' });
ok('ajuste +30 s com alvo ≥ 48 px', ((await ajuste.boundingBox())?.height ?? 0) >= 48);
await page.getByRole('button', { name: /Pular descanso/ }).click();

// tabela: RIR sem corte e rótulos
const rirSelect = page.getByLabel('RIR da série 3');
ok('RIR da tabela com rótulo acessível', await rirSelect.count() === 1);
const optText = await rirSelect.locator('option').first().innerText();
ok('RIR da tabela só com o número', /^\d$/.test(optText.trim()), optText);

// técnica recolhida por padrão
const det = page.locator('details', { hasText: 'Técnica e demonstração' });
ok('técnica e demonstração recolhidas', (await det.count()) === 1 && (await det.getAttribute('open')) === null);

// resumo antes de salvar (Bloco 22)
await page.getByRole('button', { name: 'Encerrar treino' }).click();
await page.waitForTimeout(600);
ok('resumo: finalizado e ainda não salvo', await page.getByText('ainda não salvo').count() > 0);
ok('resumo: feeder não conta como série efetiva', /Séries efetivas\s*0/i.test(await page.locator('main').innerText()));
let dialogMsg = '';
page.once('dialog', d => { dialogMsg = d.message(); d.dismiss(); });
await page.getByRole('button', { name: 'Descartar' }).click();
await page.waitForTimeout(300);
ok('descartar pede confirmação', /Descartar este treino\?/.test(dialogMsg), dialogMsg);
ok('cancelar a confirmação mantém o resumo', await page.getByRole('button', { name: /Salvar treino/ }).isVisible());

await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('edn_workout_progress_')).forEach(k => localStorage.removeItem(k)));
await browser.close();
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
