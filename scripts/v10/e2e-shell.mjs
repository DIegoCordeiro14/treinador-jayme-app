// scripts/v10/e2e-shell.mjs — teste de ponta a ponta do shell (V10, Blocos 07/09/56), emulação Android.
// Uso: V10_EMAIL=... V10_PASSWORD=... V10_PLAN=... V10_DAY=... node scripts/v10/e2e-shell.mjs <baseUrl>
// Não grava treino: limpa o progresso local no fim (nada vai ao banco sem "Salvar treino").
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
await page.goto(`${baseUrl}/app/dashboard`, { waitUntil: 'networkidle' });

const nav = page.getByRole('navigation', { name: 'Navegação principal' });
const labels = (await nav.locator('a, button').allInnerTexts()).map(s => s.trim());
ok('barra inferior com 5 destinos', labels.length === 5, labels.join(','));
ok('rótulos Início/Treinos/Coach/Evolução/Mais', ['Início', 'Treinos', 'Coach', 'Evolução', 'Mais'].every(l => labels.includes(l)), labels.join(','));
ok('Início marcado como página atual', (await nav.getByRole('link', { name: 'Início' }).getAttribute('aria-current')) === 'page');
const box = await nav.getByRole('link', { name: 'Treinos' }).boundingBox();
ok('alvo de toque ≥ 48 px', (box?.height ?? 0) >= 48, String(box?.height));

// Mais → menu; voltar do Android fecha o menu sem sair da página
await nav.getByRole('button', { name: 'Mais' }).click();
const menu = page.getByRole('dialog', { name: 'Menu' });
await page.waitForTimeout(400);
ok('Mais abre o menu', await menu.getByRole('link', { name: 'Condições físicas' }).isVisible());
ok('menu traz Histórico (antes sem acesso)', await menu.getByRole('link', { name: 'Histórico' }).isVisible());
await page.goBack();
await page.waitForTimeout(400);
ok('voltar fecha o menu', (await page.locator('aside[aria-label="Menu"]').getAttribute('aria-hidden')) === 'true');
ok('voltar não saiu do Início', page.url().endsWith('/app/dashboard'), page.url());

// navegar pelo menu
await nav.getByRole('button', { name: 'Mais' }).click();
await page.waitForTimeout(300);
await Promise.all([page.waitForURL(/\/app\/nutricao/), menu.getByRole('link', { name: 'Nutrição' }).click()]);
ok('item do menu navega', page.url().includes('/app/nutricao'));
ok('fora das 4 abas, "Mais" fica destacado', (await nav.getByRole('button', { name: 'Mais' }).getAttribute('class'))?.includes('text-edn-primary'));

// sessão ativa: iniciar treino, sair para o Início, ver a barra, continuar
if (V10_PLAN && V10_DAY) {
  await page.goto(`${baseUrl}/app/treinos/${V10_PLAN}/executar?day=${V10_DAY}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /iniciar treino/i }).click();
  await page.waitForTimeout(1500);
  await page.goto(`${baseUrl}/app/dashboard`, { waitUntil: 'networkidle' });
  const bar = page.getByRole('status').filter({ hasText: 'Continuar' });
  await page.waitForTimeout(800);
  ok('barra de sessão aparece fora da execução', await bar.isVisible());
  const txt = (await bar.innerText()).replace(/\s+/g, ' ');
  ok('barra mostra o treino e as séries', /Treino A/.test(txt) && /0\/\d+ séries/.test(txt), txt);
  const t1 = txt.match(/(\d\d:\d\d)/)?.[1];
  await page.waitForTimeout(2200);
  const t2 = (await bar.innerText()).match(/(\d\d:\d\d)/)?.[1];
  ok('relógio da barra avança', t1 !== t2, `${t1} → ${t2}`);
  await Promise.all([page.waitForURL(/\/executar/), bar.getByRole('link').click()]);
  ok('Continuar volta à execução', page.url().includes('/executar'));
  ok('barra some na própria execução', (await page.getByRole('status').filter({ hasText: 'Continuar' }).count()) === 0);
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('edn_workout_progress_')).forEach(k => localStorage.removeItem(k)));
}

await browser.close();
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
