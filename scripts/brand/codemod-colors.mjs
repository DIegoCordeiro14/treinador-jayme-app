// scripts/brand/codemod-colors.mjs — troca cores fixas (hex/rgba) da paleta antiga pelas do tema APEX V14 (Volt)
// e corrige texto branco sobre fundos que ficaram claros. Só a árvore viva (ignora src/app/(app), legado).
// Uso: node scripts/brand/codemod-colors.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const HEX = { // antigo → novo (case-insensitive)
  FF7A18: 'C8FA75', FF9A4D: 'D9FF9C', E5660A: 'A8E04F', D4853A: 'C8FA75', E89244: 'D9FF9C',
  '36C98F': '63D9C5', '7ADBB3': 'A3EADE', F2B84B: 'F5D04C', D4A85A: 'F5D04C', F5BA78: 'F5D04C',
  F06464: 'FF6B8A', F49494: 'FF9EB2', '3FA7C4': '79B8FF', '8FD0E0': 'A9D0FF', A78BFA: 'B6A2FF',
  '0D1117': '101923', '12181F': '18242F', '07090B': '0E151D', '1C2933': '2A3B4C', '2C3E4A': '4A5D6E',
};
const RGBA = [ // canais antigos em rgba()/rgb()
  [/rgba?\(\s*255\s*,\s*122\s*,\s*24\b/g, 'rgba(200,250,117'], [/rgba?\(\s*212\s*,\s*133\s*,\s*58\b/g, 'rgba(200,250,117'],
  [/rgba?\(\s*54\s*,\s*201\s*,\s*143\b/g, 'rgba(99,217,197'], [/rgba?\(\s*242\s*,\s*184\s*,\s*75\b/g, 'rgba(245,208,76'],
  [/rgba?\(\s*240\s*,\s*100\s*,\s*100\b/g, 'rgba(255,107,138'],
];
// fundos que ficaram claros no tema Volt: texto branco precisa virar o tom escuro
const LIGHT_BG = /\bbg-(orange|amber|yellow|green|emerald|lime|teal|edn-primary|edn-success|edn-warning|brand)(-[3-6]00)?\b/;

const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) { if (!p.includes('(app)')) walk(p); } else if (/\.(tsx?|css)$/.test(f)) files.push(p); } })('src');
let nHex = 0, nWhite = 0, changed = 0;
for (const f of files) {
  let s = readFileSync(f, 'utf8'); const o = s;
  s = s.replace(/#([0-9a-fA-F]{6})\b/g, (m, h) => { const n = HEX[h.toUpperCase()]; if (n) { nHex++; return '#' + (h === h.toLowerCase() ? n.toLowerCase() : n); } return m; });
  for (const [re, rep] of RGBA) s = s.replace(re, () => { nHex++; return rep; });
  // className="..." | `...` | '...' com fundo claro + text-white
  s = s.replace(/(["'`])([^"'`\n]*\bbg-[^"'`\n]*)\1/g, (m, q, body) => {
    if (!LIGHT_BG.test(body) || !/\btext-white\b/.test(body)) return m;
    nWhite++; return q + body.replace(/\btext-white\b/g, 'text-edn-on-primary') + q;
  });
  if (s !== o) { writeFileSync(f, s); changed++; }
}
console.log(`${changed} arquivos · ${nHex} cores fixas · ${nWhite} textos brancos sobre fundo claro`);
