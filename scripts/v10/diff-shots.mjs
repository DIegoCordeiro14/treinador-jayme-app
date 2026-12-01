// scripts/v10/diff-shots.mjs — compara duas pastas de capturas pixel a pixel (no Chromium, via canvas).
// Uso: node scripts/v10/diff-shots.mjs <dirA> <dirB> [limiar%=0.5]
// Saída: por imagem, % de pixels diferentes (tolerância de 8/255 por canal) e diferença de altura.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const [a, b, limiarArg = '0.5'] = process.argv.slice(2);
const limiar = Number(limiarArg);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');

const rows = [];
for (const vp of readdirSync(a).filter(d => statSync(path.join(a, d)).isDirectory())) {
  for (const f of readdirSync(path.join(a, vp)).filter(x => x.endsWith('.png'))) {
    const pb = path.join(b, vp, f);
    if (!existsSync(pb)) { rows.push({ img: `${vp}/${f}`, pct: null, note: 'ausente em B' }); continue; }
    const r = await page.evaluate(async ([da, db]) => {
      const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
      const [ia, ib] = await Promise.all([load(da), load(db)]);
      const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height);
      const ca = new OffscreenCanvas(w, h).getContext('2d'); ca.drawImage(ia, 0, 0);
      const cb = new OffscreenCanvas(w, h).getContext('2d'); cb.drawImage(ib, 0, 0);
      const pa = ca.getImageData(0, 0, w, h).data, pbb = cb.getImageData(0, 0, w, h).data;
      let diff = 0;
      for (let i = 0; i < pa.length; i += 4) {
        if (Math.abs(pa[i] - pbb[i]) > 8 || Math.abs(pa[i + 1] - pbb[i + 1]) > 8 || Math.abs(pa[i + 2] - pbb[i + 2]) > 8) diff++;
      }
      return { pct: (diff / (w * h)) * 100, dh: ib.height - ia.height };
    }, [`data:image/png;base64,${readFileSync(path.join(a, vp, f)).toString('base64')}`, `data:image/png;base64,${readFileSync(pb).toString('base64')}`]);
    rows.push({ img: `${vp}/${f}`, pct: Math.round(r.pct * 100) / 100, dh: r.dh });
  }
}
await browser.close();
rows.sort((x, y) => (y.pct ?? 999) - (x.pct ?? 999));
for (const r of rows) console.log(`${(r.pct ?? '—').toString().padStart(6)}%  Δaltura=${r.dh ?? '—'}  ${r.img}${r.note ? '  ' + r.note : ''}`);
const acima = rows.filter(r => r.pct == null || r.pct > limiar).length;
console.log(`\n${rows.length} imagens · ${acima} acima de ${limiar}%`);
