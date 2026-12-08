// docs/apex-v14/tools/capture-v14.mjs — gera os mockups do protótipo V14 e valida cada tela.
// Uso: node docs/apex-v14/tools/capture-v14.mjs   (a partir da raiz do repositório)
// Saída: docs/apex-v14/mockups/{android,web}/<ID>--<estado>.jpg, comparisons/v14/{android,web}/<ID>.jpg,
//        docs/apex-v14/validation/report.json. Tudo local (file://); nenhuma chamada de rede.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve('docs/apex-v14');
const url = pathToFileURL(path.join(root, 'prototype/index.html')).href;
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
const AUDIT = () => {
  const vis = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const named = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.textContent || '').trim();
  const scope = document.querySelector('.app');
  const btns = [...scope.querySelectorAll('button,a[href],[role=button],[role=switch],[role=radio],[role=tab]')].filter(vis).filter((e) => !named(e)).length;
  const inputs = [...scope.querySelectorAll('input:not([type=hidden]):not([type=checkbox]),select,textarea')].filter(vis).filter((el) => !(el.getAttribute('aria-label') || el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)))).length;
  const small = [...scope.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(el) && parseFloat(getComputedStyle(el).fontSize) < 11 && parseFloat(getComputedStyle(el).fontSize) > 0 && !el.closest('svg')).length;
  const tiny = [...scope.querySelectorAll('button,a[href],[role=switch],[role=radio],input,select')].filter(vis).filter((e) => !(e.matches('input[type=checkbox]') && e.closest('label')) && !(e.matches('a') && e.closest('p,li,span'))).filter((e) => { const b = e.getBoundingClientRect(); return b.height < 24 || b.width < 24; }).length;
  return { overflow: document.documentElement.scrollWidth - window.innerWidth, btns, inputs, small, tiny };
};

const b = await chromium.launch();
const report = { gerado_em: new Date().toISOString(), telas: [], larguras_extra: [], erros_js: [] };
const ctxs = { android: { width: 412, height: 915 }, web: { width: 1440, height: 900 } };
for (const [mode, vp] of Object.entries(ctxs)) {
  mkdirSync(path.join(root, `mockups/${mode}`), { recursive: true }); mkdirSync(path.join(root, `comparisons/v14/${mode}`), { recursive: true });
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, reducedMotion: 'reduce', locale: 'pt-BR' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => report.erros_js.push(`${mode}: ${e.message}`));
  await p.goto(`${url}?capture#/J04`);
  const list = await p.evaluate(() => J.map((x) => [x.id, x.states]));
  for (const [id, states] of list) {
    for (const st of states) {
      await p.goto(`${url}?capture#/${id}?state=${encodeURIComponent(st)}`);
      await p.waitForTimeout(80);
      const a = await p.evaluate(AUDIT);
      report.telas.push({ modo: mode, id, estado: st, ...a });
      const file = `${id}--${slug(st)}.jpg`;
      await p.screenshot({ path: path.join(root, `mockups/${mode}/${file}`), type: 'jpeg', quality: 72, fullPage: mode === 'android' });
      if (st === states[0]) await p.screenshot({ path: path.join(root, `comparisons/v14/${mode}/${id}.jpg`), type: 'jpeg', quality: 72, fullPage: mode === 'android' });
      await p.keyboard.press('Escape');
    }
  }
  await ctx.close();
}
// larguras adicionais: só overflow
for (const w of [320, 360, 390, 768, 1024, 1920]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
  await p.goto(`${url}#/J04`); const list = await p.evaluate(() => J.map((x) => [x.id, x.states]));
  let bad = [];
  for (const [id, states] of list) for (const st of states) { await p.goto(`${url}#/${id}?state=${encodeURIComponent(st)}`); await p.waitForTimeout(30); const o = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) bad.push(`${id}/${st}: ${o}px`); }
  report.larguras_extra.push({ largura: w, telas_com_overflow: bad });
  await ctx.close();
}
await b.close();
const t = report.telas;
report.resumo = { capturas: t.length, overflow: t.filter((x) => x.overflow > 1).length, botoes_sem_nome: t.reduce((n, x) => n + x.btns, 0), campos_sem_rotulo: t.reduce((n, x) => n + x.inputs, 0), textos_menores_11px: t.reduce((n, x) => n + x.small, 0), alvos_menores_24px: t.reduce((n, x) => n + x.tiny, 0), erros_js: report.erros_js.length };
mkdirSync(path.join(root, 'validation'), { recursive: true });
writeFileSync(path.join(root, 'validation/report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.resumo));
for (const l of report.larguras_extra) console.log(l.largura, l.telas_com_overflow.length, l.telas_com_overflow.slice(0, 5).join(' | '));
for (const x of t.filter((x) => x.overflow > 1 || x.btns || x.inputs || x.small || x.tiny).slice(0, 25)) console.log(x.modo, x.id, x.estado, JSON.stringify({ o: x.overflow, b: x.btns, i: x.inputs, s: x.small, t: x.tiny }));
