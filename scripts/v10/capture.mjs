// scripts/v10/capture.mjs — capturas e checagens de responsividade do Coach EDN (V10, Bloco 01/76).
// Uso:  V10_EMAIL=... V10_PASSWORD=... V10_PLAN=<uuid> V10_DAY=<uuid> node scripts/v10/capture.mjs <baseUrl> <outDir>
// Credenciais SOMENTE por variável de ambiente (conta de teste sintética; nada é versionado).
// Saída: <outDir>/<viewport>/<rota>.png + <outDir>/report.json (overflow horizontal, erros de console, tempo).
import { chromium, devices } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [baseUrl = 'http://localhost:3000', outDir = '.v10-shots/before'] = process.argv.slice(2);
const { V10_EMAIL, V10_PASSWORD, V10_PLAN, V10_DAY } = process.env;
if (!V10_EMAIL || !V10_PASSWORD) { console.error('Defina V10_EMAIL e V10_PASSWORD'); process.exit(2); }

const ROUTES = [
  'dashboard', 'calendario', 'treinos', V10_PLAN && `treinos/${V10_PLAN}`,
  V10_PLAN && V10_DAY && `treinos/${V10_PLAN}/executar?day=${V10_DAY}`,
  'cardio', 'nutricao', 'evolucao', 'perfil', 'dados', 'ia', 'exercicios', 'condicoes', 'historico',
  'ranking', 'feed', 'desafios', 'equipes', 'conquistas', 'atualizacoes', 'debug/health',
].filter(Boolean);

// Larguras da especificação. "android" = emulação de aparelho (NÃO substitui teste em aparelho físico).
const VIEWPORTS = [
  { name: '360', viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'android-412', ...devices['Pixel 7'] },
  { name: '768', viewport: { width: 768, height: 1024 }, hasTouch: true },
  { name: '1280', viewport: { width: 1280, height: 800 } },
  { name: '1440', viewport: { width: 1440, height: 900 } },
];

const slug = (r) => r.replace(/\?.*$/, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID').replace(/\//g, '__');
const report = [];
const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ ...vp, name: undefined, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: 'dark' });
  const page = await ctx.newPage();
  // login uma vez por contexto
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('#email', V10_EMAIL);
  await page.fill('#password', V10_PASSWORD);
  await Promise.all([page.waitForURL(/\/app\//, { timeout: 60000 }), page.click('button[type=submit]')]);
  mkdirSync(path.join(outDir, vp.name), { recursive: true });

  const shoot = async (route, suffix = '') => {
    const errors = [];
    const onErr = (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); };
    page.on('console', onErr);
    const t0 = Date.now();
    if (!suffix) await page.goto(`${baseUrl}/app/${route}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(e => errors.push('nav: ' + e.message.slice(0, 120)));
    await page.waitForTimeout(1500); // gráficos/animações assentarem
    const m = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      height: document.documentElement.scrollHeight,
    }));
    const file = path.join(outDir, vp.name, `${slug(route)}${suffix}.png`);
    await page.screenshot({ path: file, fullPage: true });
    page.off('console', onErr);
    report.push({ viewport: vp.name, route: route + suffix, ms: Date.now() - t0, overflowX: m.overflowX, pageHeight: m.height, consoleErrors: errors.length, sampleErrors: errors.slice(0, 3) });
    console.log(`${vp.name} ${route}${suffix} overflowX=${m.overflowX} h=${m.height} errors=${errors.length}`);
  };

  for (const r of ROUTES) {
    await shoot(r);
    // tela de execução: também o modo ativo (depois de "Iniciar Treino"); nada é gravado no banco
    if (r.includes('/executar')) {
      const start = page.getByRole('button', { name: /iniciar treino/i });
      if (await start.count()) { await start.first().click(); await shoot(r, '__ativo'); }
      // a execução salva o progresso ao ser desmontada: sai da tela ANTES de limpar
      await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.evaluate(() => { try { Object.keys(localStorage).filter(k => k.startsWith('edn_workout_progress_')).forEach(k => localStorage.removeItem(k)); } catch {} });
    }
  }
  await ctx.close();
}
await browser.close();
writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log('OK', report.length, 'capturas');
