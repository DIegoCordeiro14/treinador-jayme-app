// scripts/v10/perf.mjs — desempenho por rota em perfil "celular" (390px, CPU 4x mais lenta).
// Uso: V10_EMAIL=... V10_PASSWORD=... node scripts/v10/perf.mjs <baseUrl> rota1 rota2 ...
// Mede FCP, LCP, JS transferido e tempo até a rede ficar ociosa. Só relata (não reprova).
import { chromium } from '@playwright/test';

const [baseUrl = 'http://localhost:3000', ...routes] = process.argv.slice(2);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' });
const p = await ctx.newPage();
await p.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
await p.fill('#email', process.env.V10_EMAIL); await p.fill('#password', process.env.V10_PASSWORD);
await Promise.all([p.waitForURL(/\/app\//), p.click('button[type=submit]')]);
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

console.log('rota'.padEnd(16), 'FCP ms', ' LCP ms', ' ocioso ms', ' JS KB', ' req');
for (const r of routes) {
  let js = 0, reqs = 0;
  const onResp = async (resp) => { reqs++; if (resp.request().resourceType() === 'script') { const len = Number(resp.headers()['content-length'] ?? 0); js += len || (await resp.body().catch(() => Buffer.alloc(0))).length; } };
  p.on('response', onResp);
  const t0 = Date.now();
  await p.goto(`${baseUrl}/app/${r}`, { waitUntil: 'networkidle', timeout: 120000 });
  const idle = Date.now() - t0;
  p.off('response', onResp);
  const m = await p.evaluate(() => new Promise((res) => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
    let lcp = null;
    new PerformanceObserver((l) => { const e = l.getEntries(); lcp = e[e.length - 1]?.startTime ?? lcp; }).observe({ type: 'largest-contentful-paint', buffered: true });
    setTimeout(() => res({ fcp, lcp }), 300);
  }));
  console.log(r.padEnd(16), String(Math.round(m.fcp ?? 0)).padStart(6), String(Math.round(m.lcp ?? 0)).padStart(7), String(idle).padStart(10), String(Math.round(js / 1024)).padStart(6), String(reqs).padStart(5));
}
await b.close();
