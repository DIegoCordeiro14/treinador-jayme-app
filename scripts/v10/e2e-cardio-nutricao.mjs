// scripts/v10/e2e-cardio-nutricao.mjs — Cardio e Nutrição (V10 Blocos 26/30/33), emulação Android.
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/e2e-cardio-nutricao.mjs <baseUrl>
import { chromium, devices } from '@playwright/test';

const [baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('  ok  ' + n); } else { fail++; console.log('FAIL  ' + n + (x ? '  » ' + x : '')); } };

const b = await chromium.launch();
const p = await (await b.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' })).newPage();
await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await p.fill('#email', process.env.V10_EMAIL); await p.fill('#password', process.env.V10_PASSWORD);
await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);

// ── Nutrição ──
await p.goto(`${baseUrl}/app/nutricao`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
const hoje = p.getByRole('region', { name: 'Hoje' });
ok('nutrição: card "Hoje" visível', await hoje.isVisible());
const hTxt = (await hoje.innerText()).replace(/\s+/g, ' ');
ok('nutrição: consumido / meta em kcal', /\d[\d.]* \/ [\d.]+ kcal/.test(hTxt), hTxt.slice(0, 120));
ok('nutrição: mostra quanto falta (ou excesso)', /Faltam|acima da meta|Meta ainda não definida/.test(hTxt));
const hBox = await hoje.getByRole('button', { name: /Registrar refeição/ }).boundingBox();
ok('nutrição: "Registrar refeição" na 1ª tela', hBox && hBox.y + hBox.height <= p.viewportSize().height, String(hBox?.y));
const main = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
ok('nutrição: sem persona "Escola dos Naturais" no subtítulo', !/Nutricionista IA da Escola dos Naturais/.test(main));
ok('nutrição: um único "Principal limitador" visível', (main.match(/Principal limitador/g) ?? []).length <= 1, String((main.match(/Principal limitador/g) ?? []).length));
ok('nutrição: análises recolhidas', (await p.locator('details', { hasText: 'Análise nutricional' }).getAttribute('open')) === null);
ok('nutrição: aba "Evolução" com acento', await p.getByRole('tab', { name: /Evolução/ }).count() === 1);

// ── Cardio ──
await p.goto(`${baseUrl}/app/cardio`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
const det = p.locator('details', { hasText: 'Plano e inteligência de corrida' });
ok('cardio: plano e análises recolhidos', (await det.count()) === 1 && (await det.getAttribute('open')) === null);
const cTxt = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const semana = cTxt.match(/Meta semanal \(plano de cardio\) [\d.,]+ \/ (\d+) km/);
const resumo = cTxt.match(/meta (\d+) km\/semana/);
ok('cardio: semana atual usa a meta do plano', !!semana, cTxt.match(/Meta semanal[^%]{0,60}/)?.[0]);
ok('cardio: meta do título = meta da semana', semana && resumo && semana[1] === resumo[1], `${semana?.[1]} vs ${resumo?.[1]}`);
await det.locator('summary').click(); await p.waitForTimeout(500);
const aberto = (await det.innerText()).replace(/\s+/g, ' ');
const auto = aberto.match(/(\d+)km Meta semanal \(plano\)/);
ok('cardio: Cardio Autônomo mostra a MESMA meta do plano', auto && semana && auto[1] === semana[1], `${auto?.[1]} vs ${semana?.[1]}`);
ok('cardio: abas com acento', await p.getByRole('tab', { name: 'Visão geral' }).count() === 1 && await p.getByRole('tab', { name: 'Projeção' }).count() === 1);

await b.close();
console.log(`\n${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
