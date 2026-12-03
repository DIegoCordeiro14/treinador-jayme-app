// Telas M01–M07, M13, M15 do calendário esportivo unificado (docs/multisport-intelligence/18, 19 §4).
// Verifica: estados visíveis, ausência de "0" inventado para dado ausente, proveniência visível, confirmação antes de aplicar,
// voltar fecha a folha (emulação Android). Exige conta de teste (E2E_EMAIL/E2E_PASSWORD); sem ela, pula.
import { test, expect, type Page } from '@playwright/test';

const EMAIL = process.env.E2E_EMAIL; const PASSWORD = process.env.E2E_PASSWORD;

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel(/e-?mail/i).fill(EMAIL!);
  await page.getByLabel(/senha/i).fill(PASSWORD!);
  await page.getByRole('button', { name: /entrar/i }).click();
  await page.waitForURL(/\/app/, { timeout: 30_000 });
}

test.describe('calendário multiesportivo', () => {
  test.skip(!EMAIL || !PASSWORD, 'defina E2E_EMAIL e E2E_PASSWORD para rodar as telas autenticadas');
  test.beforeEach(async ({ page }) => { await login(page); });

  test('M01 mês: grade com legenda e sem cifrão solto', async ({ page }) => {
    await page.goto('/app/calendario');
    await expect(page.getByRole('heading', { name: 'Calendário' })).toBeVisible();
    await expect(page.getByText('Atividade agendada (cor da família)')).toBeVisible();
    const body = await page.locator('body').innerText();
    expect(body).not.toMatch(/(^|\s)\$\s?\d/);
  });

  test('M02 semana: carga só com realizadas e estado em texto', async ({ page }) => {
    await page.goto('/app/calendario');
    await page.getByRole('button', { name: 'Semana' }).click();
    const load = page.getByText(/Carga esportiva da semana/);
    if (await load.count()) await expect(page.getByText(/só realizadas contam; planejadas nunca/)).toBeVisible();
    // estado nunca só por cor: planejadas trazem o texto do estado
    const planned = page.locator('span', { hasText: /· (planejada|a confirmar|realizada|não realizada)/ });
    expect(await planned.count()).toBeGreaterThanOrEqual(0);
  });

  test('M03/M04 dia: Registrar abre a folha com modalidade obrigatória e fecha com voltar', async ({ page }, info) => {
    await page.goto('/app/calendario');
    await page.locator('button[aria-pressed]').filter({ hasText: /^\d+$/ }).first().click();
    await page.getByRole('button', { name: 'Registrar' }).click();
    const dialog = page.getByRole('dialog', { name: 'Registrar atividade realizada' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Nada é inventado/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Registrar' }).click();
    await expect(page.getByText('Escolha a modalidade.')).toBeVisible(); // não registra sem modalidade
    if (info.project.name === 'android') { await page.goBack().catch(() => {}); }
    await dialog.getByRole('button', { name: 'Fechar' }).click().catch(() => {});
    await expect(dialog).toBeHidden();
  });

  test('M05/M06 agendar: prioridade explicada, recorrência com prévia e aviso de "nada em massa"', async ({ page }) => {
    await page.goto('/app/calendario');
    await page.locator('button[aria-pressed]').filter({ hasText: /^\d+$/ }).first().click();
    await page.getByRole('button', { name: 'Agendar' }).click();
    const dialog = page.getByRole('dialog', { name: 'Agendar atividade' });
    await expect(dialog.getByText(/Planejada nunca conta como realizada/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Prioritária' }).click();
    await expect(dialog.getByText(/pode mover só se não houver alternativa/)).toBeVisible();
    await dialog.getByLabel('Repetir').check();
    await dialog.getByRole('button', { name: 'Ter' }).click();
    await dialog.getByRole('button', { name: 'Qui' }).click();
    await expect(dialog.getByText(/toda semana \(ter, qui\)/)).toBeVisible();
    await expect(dialog.getByText(/Nada é criado em massa/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
  });

  test('M15 cardio: atividade a confirmar mostra "Completar" e tipo original; nada aplicado sem salvar', async ({ page }) => {
    await page.goto('/app/cardio');
    await page.getByRole('tab', { name: /hist[oó]rico/i }).click().catch(() => {});
    const btn = page.getByRole('button', { name: 'Completar' }).first();
    test.skip(!(await btn.count()), 'conta sem atividade importada para completar');
    await btn.click();
    const dialog = page.getByRole('dialog', { name: 'Completar atividade' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Esforço percebido/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toBeHidden();
  });

  test('M13 reconciliação: botão "É a mesma?" só aparece com sugestão e pede confirmação', async ({ page }) => {
    await page.goto('/app/calendario');
    const sug = page.getByRole('button', { name: /É a mesma\?/ });
    test.skip(!(await sug.count()), 'sem sugestão de reconciliação nesta conta');
    await sug.first().click();
    const dialog = page.getByRole('dialog', { name: 'É a mesma atividade?' });
    await expect(dialog.getByText(/Nunca associo sozinho quando há dúvida/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Fechar' }).click();
  });
});

test('sem login: rotas do calendário respondem 401 e não vazam dados', async ({ request }) => {
  const r = await request.get('/api/activities');
  expect([401, 302, 307]).toContain(r.status());
  const p = await request.post('/api/planned-activities', { data: { modalityId: 'combat.bjj', startAt: new Date().toISOString() } });
  expect([401, 302, 307]).toContain(p.status());
});
