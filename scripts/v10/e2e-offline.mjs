// scripts/v10/e2e-offline.mjs — aviso de conexão, reduzir movimento, zoom e foco visível.
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/e2e-offline.mjs <baseUrl>
import { chromium } from '@playwright/test';

const [baseUrl = 'http://localhost:3000'] = process.argv.slice(2);
const b = await chromium.launch();
let fail = 0;
const ok = (n, c, x = '') => { console.log((c ? '  ok  ' : 'FAIL  ') + n + (c ? '' : '  » ' + x)); if (!c) fail++; };

const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', reducedMotion: 'reduce' });
const p = await ctx.newPage();
await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await p.fill('#email', process.env.V10_EMAIL); await p.fill('#password', process.env.V10_PASSWORD);
await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);
await p.goto(`${baseUrl}/app/dashboard`, { waitUntil: 'networkidle' });

const status = p.locator('[role=status]', { hasText: /Sem conexão|pendente/ });
ok('online: sem aviso de conexão', (await status.count()) === 0);

await ctx.setOffline(true);
await p.evaluate(() => window.dispatchEvent(new Event('offline')));
await p.waitForTimeout(400);
ok('offline: aviso aparece', (await status.count()) === 1);
ok('offline: texto explica que o registro fica salvo', /fica salvo no aparelho/.test(await status.innerText().catch(() => '')));

// registro enfileirado (simula gravação que falhou por rede)
await p.evaluate(() => {
  const k = 'edn_offline_queue_v1';
  localStorage.setItem(k, JSON.stringify([{ id: 'e2e-offline', createdAt: Date.now(), label: 'e2e', inserts: [] }]));
  window.dispatchEvent(new CustomEvent('edn-offline-queue-changed', { detail: 1 }));
});
await p.waitForTimeout(300);
ok('offline: mostra 1 registro salvo', /1 registro salvo/.test(await status.innerText().catch(() => '')));

await ctx.setOffline(false);
await p.evaluate(() => window.dispatchEvent(new Event('online')));
await p.waitForTimeout(2500);
ok('online de novo: fila esvaziada e aviso some', (await status.count()) === 0 && (await p.evaluate(() => localStorage.getItem('edn_offline_queue_v1'))) === '[]');

// reduzir movimento: transições ficam praticamente instantâneas
const dur = await p.evaluate(() => { const el = document.querySelector('a,button'); return el ? getComputedStyle(el).transitionDuration : '0s'; });
ok('reduzir movimento respeitado', dur.split(',').every((d) => parseFloat(d) <= 0.001), dur);

// zoom permitido
const vp = await p.evaluate(() => document.querySelector('meta[name=viewport]')?.getAttribute('content') ?? '');
ok('viewport permite zoom', !/user-scalable=(no|0)/.test(vp) && !/maximum-scale=1(\D|$)/.test(vp), vp);
ok('viewport encolhe com teclado', /interactive-widget=resizes-content/.test(vp), vp);

// foco visível pelo teclado
await p.keyboard.press('Tab');
const outline = await p.evaluate(() => { const el = document.activeElement; return el && el !== document.body ? getComputedStyle(el).outlineStyle : 'none'; });
ok('foco por teclado tem contorno visível', outline !== 'none', outline);

await b.close();
process.exit(fail ? 1 : 0);
