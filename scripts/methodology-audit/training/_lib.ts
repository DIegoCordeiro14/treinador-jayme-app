// scripts/methodology-audit/training/_lib.ts
// Utilitários dos testes isolados da auditoria metodológica (frente TREINO).
// - Sem banco, sem rede. Só lê arquivos do repositório.
// - Catálogo real: docs/apex-v14/06-EXERCISE-MEDIA-COVERAGE.csv (134 exercícios,
//   exportado por outra frente). Colunas difficulty/is_compound/objective_tags NÃO
//   existem nesse CSV → ficam undefined (o teste registra isso).
// - Extrai funções puras de telas client ('use client') por regex e transpila com o
//   typescript do projeto, para testar o CÓDIGO REAL da tela sem montar o React.
import * as fs from 'fs';
import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ts = require('typescript');

export const ROOT = path.resolve(__dirname, '..', '..', '..');
export const OUT_DIR = path.join(__dirname, 'out');

export const EQUIP_PT_TO_KEY: Record<string, string> = {
  'barra': 'barbell', 'halteres': 'dumbbell', 'máquina': 'machine', 'polia/cabo': 'cable',
  'peso corporal': 'bodyweight', 'smith': 'smith_machine', 'kettlebell': 'kettlebell', 'elástico': 'bands',
};
export const MUSCLE_PT_TO_KEY: Record<string, string> = {
  'abdômen': 'abs', 'antebraços': 'forearms', 'bíceps': 'biceps', 'corpo inteiro': 'full_body',
  'costas': 'back', 'glúteos': 'glutes', 'ombros': 'shoulders', 'panturrilhas': 'calves',
  'peito': 'chest', 'pernas': 'legs', 'tríceps': 'triceps',
};

export interface CatalogRow {
  id: string; name: string; equipment: string; muscle_group: string; variant: string;
  prescribedPlans: string; url: string; urlKind: 'video' | 'search' | 'other'; mediaStatus: string;
  difficulty?: string; is_compound?: boolean; objective_tags?: string[];
}

function parseCsvLine(line: string, sep = ';'): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}

export function loadCatalog(): CatalogRow[] {
  const raw = fs.readFileSync(path.join(ROOT, 'docs', 'apex-v14', '06-EXERCISE-MEDIA-COVERAGE.csv'), 'utf8').replace(/^﻿/, '');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  return lines.slice(1).map((l) => {
    const c = parseCsvLine(l);
    const url = c[7] ?? '';
    return {
      id: c[0], name: c[1], equipment: EQUIP_PT_TO_KEY[c[2]] ?? c[2], muscle_group: MUSCLE_PT_TO_KEY[c[3]] ?? c[3],
      variant: c[4], prescribedPlans: c[6], url,
      urlKind: /\/results\?search_query=/.test(url) ? 'search' : /youtube\.com\/watch|youtu\.be\//.test(url) ? 'video' : 'other',
      mediaStatus: c[20] ?? '',
    };
  });
}

/** Extrai um trecho de código-fonte (de `startMarker` até a linha `endMarker` inclusive) e transpila para JS. */
export function extractAndTranspile(relFile: string, startMarker: string, endMarker: RegExp): string {
  const src = fs.readFileSync(path.join(ROOT, relFile), 'utf8');
  const i = src.indexOf(startMarker);
  if (i < 0) throw new Error(`marcador não encontrado: ${startMarker} em ${relFile}`);
  const rest = src.slice(i);
  const m = endMarker.exec(rest);
  if (!m) throw new Error(`fim não encontrado em ${relFile}`);
  const chunk = rest.slice(0, m.index + m[0].length);
  return ts.transpileModule(chunk, { compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.None } }).outputText;
}

export function record(name: string, data: unknown) {
  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, `${name}.json`), JSON.stringify(data, null, 2), 'utf8');
}

let pass = 0, fail = 0; const failures: string[] = [];
/** Invariante metodológica. FAIL = o código viola a invariante esperada (achado), não erro do teste. */
export function inv(name: string, cond: boolean, detail = '') {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; failures.push(name); console.log('  FAIL  ' + name + (detail ? '  » ' + detail : '')); }
}
export function summary(file: string) {
  console.log(`\n[${file}] invariantes: ${pass} PASS / ${fail} FAIL (de ${pass + fail})`);
  record(`${file}-summary`, { pass, fail, total: pass + fail, failures });
}

/** Lê um arquivo do repositório (para checar o que uma ROTA realmente seleciona). */
export function readRepoFile(relFile: string): string {
  return fs.readFileSync(path.join(ROOT, relFile), 'utf8');
}
