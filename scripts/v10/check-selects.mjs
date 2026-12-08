// scripts/v10/check-selects.mjs — confere colunas pedidas em .from('t').select('...') contra o schema real.
// Uso: node scripts/v10/check-selects.mjs [schema.json]   (schema exportado de information_schema)
// Consultas com coluna inexistente falham em silêncio em vários pontos do app (catch → []), escondendo dados.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// Vários arquivos podem ser passados: o 1º é o schema REAL exportado; os demais, tabelas/colunas PROPOSTAS (migrações ainda
// não aplicadas, lidas pelo app de forma tolerante — ex.: scripts/v10/schema-proposed-nv3.json). Mesclados por tabela.
const schemaFiles = process.argv.length > 2 ? process.argv.slice(2) : ['scripts/v10/schema-columns.json'];
const schema = {};
for (const f of schemaFiles) for (const [t, cols] of Object.entries(JSON.parse(readFileSync(f, 'utf8')))) schema[t] = Array.from(new Set([...(schema[t] ?? []), ...cols]));
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) { if (!/node_modules|\(app\)|\.next/.test(p)) walk(p); }
    else if (/\.(ts|tsx)$/.test(f)) files.push(p);
  }
})('src');

// separa o select em itens de topo, respeitando parênteses dos embeds
function splitTop(s) { const out = []; let depth = 0, cur = ''; for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur); return out.map(x => x.trim()).filter(Boolean); }

function check(table, sel, where, problems) {
  const cols = schema[table];
  if (!cols) { problems.push(`${where}: tabela desconhecida "${table}"`); return; }
  for (const item of splitTop(sel)) {
    if (item === '*' || item.includes('...')) continue;
    // embed: alias:tabela!fk(cols) | tabela(cols)
    const m = item.match(/^(?:(\w+):)?(\w+)(?:!(?:inner|left|[\w]+))?\((.*)\)$/s);
    if (m) { check(m[2], m[3], where, problems); continue; }
    const col = item.replace(/^\w+:/, '').replace(/::\w+$/, '').replace(/->>?.*$/, '').trim();
    if (!/^\w+$/.test(col) || col === 'count') continue; // expressão dinâmica / agregado count do PostgREST
    if (!cols.includes(col)) problems.push(`${where}: ${table}.${col} não existe`);
  }
}

const problems = [];
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  // .from('t') ... .select('cols' | "cols" | `cols` sem ${})
  const re = /\.from\(\s*['"](\w+)['"]\s*\)\s*\.select\(\s*(['"`])((?:(?!\2)[\s\S])*?)\2/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[2] === '`' && m[3].includes('${')) continue;
    const line = src.slice(0, m.index).split('\n').length;
    check(m[1], m[3].replace(/\s+/g, ' '), `${f.replace(/\\/g, '/')}:${line}`, problems);
  }
}
for (const p of problems) console.log(p);
console.log(`\n${files.length} arquivos · ${problems.length} problemas`);
process.exit(problems.length ? 1 : 0);
