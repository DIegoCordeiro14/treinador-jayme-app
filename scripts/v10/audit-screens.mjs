// scripts/v10/audit-screens.mjs — auditoria por tela: rede, console, overflow, a11y básica, textos quebrados.
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/audit-screens.mjs <baseUrl> [--width 390] [--strict] rota1 rota2 ...
// --strict: sai com 1 se houver qualquer problema (para regressão); sem ele só relata.
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const baseUrl = args.shift() ?? 'http://localhost:3000';
let width = 390, strict = false; const routes = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--width') width = Number(args[++i]);
  else if (args[i] === '--strict') strict = true;
  else routes.push(args[i]);
}
const { V10_EMAIL, V10_PASSWORD } = process.env;
if (!V10_EMAIL || !V10_PASSWORD) { console.error('Defina V10_EMAIL e V10_PASSWORD'); process.exit(2); }

// palavras comuns que aparecem sem acento em PT-BR (só palavra inteira)
const NO_ACCENT = ['nao', 'voce', 'sessao', 'sessoes', 'avancado', 'intermediario', 'definicao', 'forca', 'recomposicao',
  'manutencao', 'exercicio', 'exercicios', 'musculacao', 'nutricao', 'evolucao', 'proximo', 'proxima', 'semanal?', 'ultima', 'ultimo',
  'tecnica', 'medio', 'media', 'periodo', 'historico', 'calorias?', 'cardiaca', 'frequencia', 'recuperacao', 'conclusao', 'condicao', 'condicoes', 'informacoes', 'atualizacoes', 'configuracoes'];
const accentRe = new RegExp(`\\b(${NO_ACCENT.filter(w => !/calorias|semanal|media$/.test(w)).join('|')})\\b`, 'i');

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width, height: 900 }, locale: 'pt-BR' })).newPage();
await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await page.fill('#email', V10_EMAIL); await page.fill('#password', V10_PASSWORD);
await Promise.all([page.waitForURL(/\/app\//, { timeout: 60000 }), page.click('button[type=submit]')]);

let total = 0;
for (const r of routes) {
  const net = [], cons = [];
  const onResp = (resp) => { if (resp.status() >= 400 && !resp.url().includes('/_next/')) net.push(`${resp.status()} ${new URL(resp.url()).pathname}`); };
  const onCons = (m) => { if (m.type() === 'error') cons.push(m.text().slice(0, 120)); };
  page.on('response', onResp); page.on('console', onCons);
  await page.goto(`${baseUrl}/app/${r}`, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(1500);
  page.off('response', onResp); page.off('console', onCons);
  const res = await page.evaluate((src) => {
    const re = new RegExp(src, 'i');
    const main = document.querySelector('main') ?? document.body;
    const vis = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
    const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.textContent || '').trim();
    const inputs = [...main.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(vis).filter((el) => {
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title')) return false;
      if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
      if (el.closest('label')) return false;
      return true;
    }).map((el) => `${el.tagName.toLowerCase()}[${el.getAttribute('type') ?? ''}${el.getAttribute('placeholder') ? ' "' + el.getAttribute('placeholder').slice(0, 25) + '"' : ''}]`);
    const btns = [...main.querySelectorAll('button,[role=button],a[href]')].filter(vis).filter((el) => !name(el)).map((el) => el.outerHTML.slice(0, 90));
    const small = [...main.querySelectorAll('*')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(el) && parseFloat(getComputedStyle(el).fontSize) < 10)
      .map((el) => `${getComputedStyle(el).fontSize} "${el.textContent.trim().slice(0, 30)}"`);
    const txt = main.innerText;
    const broken = (txt.match(/\b(NaN|undefined|null|\[object Object\]|Invalid Date)\b/g) ?? []);
    const accents = [...new Set((txt.match(new RegExp(re.source, 'gi')) ?? []).map((s) => s.toLowerCase()))];
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, inputs, btns, small, broken, accents };
  }, accentRe.source);
  const probs = [];
  if (net.length) probs.push(`rede: ${net.join(' | ')}`);
  if (cons.length) probs.push(`console: ${cons.slice(0, 3).join(' | ')}`);
  if (res.overflow > 1) probs.push(`overflow horizontal ${res.overflow}px`);
  if (res.inputs.length) probs.push(`${res.inputs.length} campos sem rótulo: ${res.inputs.slice(0, 6).join(', ')}`);
  if (res.btns.length) probs.push(`${res.btns.length} botões/links sem nome: ${res.btns.slice(0, 3).join(' ‖ ')}`);
  if (res.small.length) probs.push(`${res.small.length} textos < 10px: ${res.small.slice(0, 4).join(', ')}`);
  if (res.broken.length) probs.push(`texto quebrado: ${[...new Set(res.broken)].join(', ')}`);
  if (res.accents.length) probs.push(`sem acento: ${res.accents.join(', ')}`);
  console.log(`\n${r}: ${probs.length ? '' : 'ok'}`); for (const x of probs) console.log('  - ' + x);
  total += probs.length;
}
await browser.close();
console.log(`\n${routes.length} telas · ${total} grupos de problema`);
process.exit(strict && total ? 1 : 0);
