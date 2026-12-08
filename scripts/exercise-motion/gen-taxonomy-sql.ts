/**
 * Fase 24 · Etapa 0 — gera `docs/exercise-motion/PROPOSAL_exercise_taxonomy_fill.sql`
 * a partir de `docs/exercise-motion/01a-TAXONOMY-FILL.csv` (fonte revisável pelo humano).
 *
 *   npx tsx scripts/exercise-motion/gen-taxonomy-sql.ts
 *
 * Regras: só UPDATE por id (com guarda `and name = …`); nunca renomeia, nunca muda id/equipment/muscle_group.
 * Falha alto se: != 134 linhas, id fora do inventário (01), músculo fora da lista canônica,
 * padrão/família fora do vocabulário, primário vazio, músculo repetido entre primário e secundário.
 * Sem dependências novas (fs + path).
 */
import fs from 'node:fs';
import path from 'node:path';

const DOCS = path.resolve(__dirname, '../../docs/exercise-motion');
const CSV_IN = path.join(DOCS, '01a-TAXONOMY-FILL.csv');
const INVENTORY = path.join(DOCS, '01-EXERCISE-INVENTORY.csv');
const SQL_OUT = path.join(DOCS, 'PROPOSAL_exercise_taxonomy_fill.sql');

/** Vocabulário = união de Pattern (movement-pattern-engine.ts) e MovementPattern (exercise-rotation-engine.ts). */
export const MOVEMENT_PATTERNS = [
  'squat', 'hinge', 'lunge', 'horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull',
  'unilateral', 'stability', 'isolation', 'other',
] as const;

/** Famílias de FAMILY_RULES (exercise-rotation-engine.ts) + fallback = padrão. */
export const FUNCTIONAL_FAMILIES = [
  'knee_extension', 'knee_flexion', 'hip_abduction', 'hip_adduction', 'ankle_plantar_flexion', 'wrist',
  'elbow_flexion_pronated', 'elbow_flexion', 'hip_extension_isolated', 'elbow_extension', 'shoulder_abduction',
  'shoulder_flexion', 'scapular_rear_delt', 'scapular_elevation', 'horizontal_adduction', 'shoulder_extension_lat',
  'core', 'spinal_extension', 'hip_extension_bridge', 'hinge_posterior', 'hinge_deadlift', 'conditioning', 'squat_sumo',
  ...MOVEMENT_PATTERNS,
] as const;

/** Lista canônica PT-BR (minúsculas). Só estes nomes entram em primary_muscles/secondary_muscles. */
export const CANONICAL_MUSCLES = [
  'peitoral maior', 'deltoide anterior', 'deltoide lateral', 'deltoide posterior', 'manguito rotador',
  'tríceps braquial', 'bíceps braquial', 'braquial', 'braquiorradial', 'flexores do antebraço', 'extensores do antebraço',
  'grande dorsal', 'redondo maior', 'romboides', 'trapézio', 'elevador da escápula', 'eretores da espinha',
  'reto abdominal', 'oblíquos', 'transverso do abdome', 'flexores do quadril',
  'glúteo máximo', 'glúteo médio', 'glúteo mínimo', 'quadríceps', 'isquiotibiais', 'adutores',
  'gastrocnêmio', 'sóleo', 'tibial anterior',
] as const;

interface Row { id: string; name: string; muscle_group: string; movement_pattern: string; functional_family: string; primary_muscles: string; secondary_muscles: string; fonte: string; confianca: string; item_movekit: string }

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.length);
  const header = splitLine(lines[0]);
  return lines.slice(1).map((l) => Object.fromEntries(splitLine(l).map((v, i) => [header[i], v])));
}
function splitLine(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
const arr = (s: string) => { const xs = s.split(';').map((x) => x.trim()).filter(Boolean); return xs.length ? `array[${xs.map(lit).join(', ')}]::text[]` : `'{}'::text[]`; };

function main() {
  const rows = parseCsv(fs.readFileSync(CSV_IN, 'utf8')) as unknown as Row[];
  const inv = new Map(parseCsv(fs.readFileSync(INVENTORY, 'utf8')).map((r) => [r.id, r.name]));
  const errors: string[] = [];
  if (rows.length !== 134) errors.push(`esperava 134 linhas, achei ${rows.length}`);
  if (inv.size !== 134) errors.push(`inventário com ${inv.size} linhas`);
  const seen = new Set<string>();
  const muscles = new Set<string>(CANONICAL_MUSCLES);
  for (const r of rows) {
    const tag = `${r.id.slice(0, 8)} ${r.name}`;
    if (!inv.has(r.id)) errors.push(`${tag}: id fora do inventário`);
    else if (inv.get(r.id) !== r.name) errors.push(`${tag}: nome difere do inventário (${inv.get(r.id)})`);
    if (seen.has(r.id)) errors.push(`${tag}: id repetido`); seen.add(r.id);
    if (!(MOVEMENT_PATTERNS as readonly string[]).includes(r.movement_pattern)) errors.push(`${tag}: movement_pattern inválido "${r.movement_pattern}"`);
    if (!(FUNCTIONAL_FAMILIES as readonly string[]).includes(r.functional_family)) errors.push(`${tag}: functional_family inválida "${r.functional_family}"`);
    const prim = r.primary_muscles.split(';').map((x) => x.trim()).filter(Boolean);
    const sec = r.secondary_muscles.split(';').map((x) => x.trim()).filter(Boolean);
    if (!prim.length) errors.push(`${tag}: primary_muscles vazio`);
    for (const m of [...prim, ...sec]) if (!muscles.has(m)) errors.push(`${tag}: músculo fora da lista canônica "${m}"`);
    for (const m of sec) if (prim.includes(m)) errors.push(`${tag}: "${m}" em primário e secundário`);
  }
  for (const id of inv.keys()) if (!seen.has(id)) errors.push(`${id.slice(0, 8)}: faltando no CSV`);
  if (errors.length) { console.error('gen-taxonomy-sql FALHOU:\n- ' + errors.join('\n- ')); process.exit(1); }

  const byFonte: Record<string, number> = {}; const byConf: Record<string, number> = {};
  for (const r of rows) { byFonte[r.fonte] = (byFonte[r.fonte] ?? 0) + 1; byConf[r.confianca] = (byConf[r.confianca] ?? 0) + 1; }

  const updates = rows.map((r) =>
    `update public.exercises set movement_pattern = ${lit(r.movement_pattern)}, functional_family = ${lit(r.functional_family)}, primary_muscles = ${arr(r.primary_muscles)}, secondary_muscles = ${arr(r.secondary_muscles)}\n  where id = ${lit(r.id)} and name = ${lit(r.name)}; -- ${r.fonte}/${r.confianca}${r.item_movekit ? ` · MoveKit: ${r.item_movekit}` : ''}`,
  ).join('\n');
  const ids = rows.map((r) => `  ${lit(r.id)}`).join(',\n');

  const sql = `-- ============================================================================
-- PROPOSTA (NÃO APLICAR POR MCP) — Coach EDN · Fase 24 · Etapa 0
-- Preenchimento de taxonomia em public.exercises: movement_pattern, functional_family,
-- primary_muscles, secondary_muscles — hoje NULL nos 134 exercícios.
--
-- GERADO por scripts/exercise-motion/gen-taxonomy-sql.ts a partir de
-- docs/exercise-motion/01a-TAXONOMY-FILL.csv (edite o CSV e regenere; não edite este arquivo à mão).
--
-- Como aplicar: o dono do produto cola no SQL Editor do Supabase e executa (como os outros PROPOSAL_*.sql).
-- Efeito no app: NENHUM hoje. Nenhum código em src/ lê estas colunas (grep 2026-12-08); os motores
-- continuam classificando pelo nome (classifyPattern/functionalFamily). As colunas passam a existir
-- como dado explícito para a Fase 24 (músculos no player) e para a futura troca da heurística por dado.
--
-- Garantias: só UPDATE por id com guarda "and name = …" (id trocado → 0 linhas, nunca linha errada);
-- nenhum rename, nenhum id, equipment ou muscle_group alterado; reversível (bloco no fim).
--
-- Fonte dos metadados (119 exercícios casados no doc 05): MoveKit Exercise Database, CC-BY-4.0,
-- https://huggingface.co/datasets/movekit/exercise-database (data/exercises.csv, 697 linhas, lido 2026-12-08).
-- Atribuição: "Metadados derivados de MoveKit Exercise Database, CC-BY-4.0,
-- https://huggingface.co/datasets/movekit/exercise-database". O MoveKit descreve músculos de forma grossa
-- (Shoulders, Back, Core); a tradução para PT-BR refinou pelo nome do exercício (deltoide anterior ×
-- posterior, grande dorsal × romboides etc.). 15 exercícios sem item MoveKit foram classificados
-- manualmente (fonte = manual) e marcados confiança "media" para revisão do treinador.
--
-- Vocabulário movement_pattern (união de Pattern em movement-pattern-engine.ts e MovementPattern em
-- exercise-rotation-engine.ts): ${MOVEMENT_PATTERNS.join(' | ')}.
-- Vocabulário functional_family (FAMILY_RULES de exercise-rotation-engine.ts; fallback = padrão):
--   ${FUNCTIONAL_FAMILIES.filter((f) => !(MOVEMENT_PATTERNS as readonly string[]).includes(f)).join(' | ')}.
-- Duas correções deliberadas em relação à heurística de nome do motor: "Tríceps Coice" é elbow_extension
-- (a regra "coice" do motor casaria hip_extension_isolated) e "Panturrilha no Leg Press" é isolation.
-- Músculos canônicos (PT-BR, minúsculas): ${CANONICAL_MUSCLES.join(', ')}.
--
-- Totais: ${rows.length} exercícios · fonte ${Object.entries(byFonte).map(([k, v]) => `${k}=${v}`).join(', ')} ·
-- confiança ${Object.entries(byConf).map(([k, v]) => `${k}=${v}`).join(', ')}.
-- ============================================================================

-- ---------- Seção 1 · Preenchimento (134 UPDATEs) ------------------------------------------
begin;

${updates}

-- Verificação: deve devolver 0 pendentes e 134 preenchidos.
select
  count(*) filter (where movement_pattern is null or functional_family is null or primary_muscles is null) as pendentes,
  count(*) filter (where movement_pattern is not null and primary_muscles is not null)                      as preenchidos
from public.exercises
where id in (
${ids}
);

commit;

-- ---------- Seção 2 · Cadastros ambíguos (doc 05a §6, casos 1, 2 e 10) — DECISÃO HUMANA ---------
-- Tudo comentado. Nenhuma opção renomeia, apaga ou troca id. Descomente só a escolha do treinador.
--
-- Caso 1 · Rosca Scott / Rosca Scott na Máquina / Rosca Direta na Máquina (todos equipment = 'machine',
--          todos caem em "Machine Preacher Curl").
--   Escolha A — "Rosca Scott" é banco Scott com barra W (mídia certa: EZ Bar Preacher Curl). Muda só o
--   equipamento; o gerador passa a tratá-la como barra (verificar impacto em planos "sem barra" antes).
-- update public.exercises set equipment = 'barbell'
--   where id = 'b111b3fd-0285-40ae-9854-994e8054c29e' and name = 'Rosca Scott';
--   Escolha B — manter 'machine' e só registrar a nota para a revisão de mídia (sem efeito em motores).
-- update public.exercises set description = coalesce(description, '') || E'\\n[Fase 24] Cadastro ambíguo: confirmar se é banco Scott com barra W ou máquina articulada antes de fixar a mídia.'
--   where id = 'b111b3fd-0285-40ae-9854-994e8054c29e' and name = 'Rosca Scott';
--   Escolha C — "Rosca Direta na Máquina" é máquina articulada em pé (não há item MoveKit): marcar
--   kill switch para ela cair no fallback atual quando a flag ligar (coluna criada em PROPOSAL_exercise_media.sql).
-- update public.exercises set motion_disabled = true
--   where id = '778ce37b-7495-4bad-8381-03780ff3db66' and name = 'Rosca Direta na Máquina';
--
-- Caso 2 · Desenvolvimento com Barra / com Halteres / no smith (×2): o banco não registra posição
--          (em pé × sentado) e o MoveKit tem as duas por implemento. O doc 05 escolheu em pé para barra e
--          sentado para halteres e Smith.
--   Escolha A — aceitar a escolha do doc 05 e não mexer no esquema (a mídia é revisada por humano).
--   Escolha B — criar a coluna aditiva e nula (nenhum código lê; só documenta a variante para a revisão):
-- alter table public.exercises add column if not exists position text
--   check (position is null or position in ('standing','seated','lying','kneeling'));
-- comment on column public.exercises.position is 'Fase 24: posição corporal da variante cadastrada; só informativa.';
-- update public.exercises set position = 'standing' where id = 'e58bc9af-8f6e-4c23-8587-f9f5b6cb439c' and name = 'Desenvolvimento com Barra';
-- update public.exercises set position = 'seated'   where id = 'dcd9f0ae-4b6e-4fce-9568-0472fd9a51b7' and name = 'Desenvolvimento com Halteres';
-- update public.exercises set position = 'seated'   where id = '33ab2c84-5114-4008-82f0-be4a98c26735' and name = 'Desenvolvimento no smith';
-- update public.exercises set position = 'seated'   where id = '3bae3b7d-1d5f-4dee-ae0f-b89e767341c0' and name = 'Desenvolvimento no Smith Machine';
--
-- Caso 10 · "Remada cavalinho (T-bar)" (machine) × "Remada Cavalinho / Remada T" (barbell).
--   Mesmo movimento, implemento diferente. NÃO unificar (renomear/apagar quebra os motores que usam o
--   nome como contrato e o histórico). Decisão proposta: manter os dois registros e dois clipes
--   distintos (Machine Plate Loaded T Bar Row × Landmine T Bar Rows). Nenhum SQL necessário.

-- ---------- Rollback (reversível) --------------------------------------------------------------
-- update public.exercises
--    set movement_pattern = null, functional_family = null, primary_muscles = null, secondary_muscles = null
--  where id in (
-- ${ids.split('\n').join('\n-- ')}
-- );
`;
  fs.writeFileSync(SQL_OUT, sql, 'utf8');
  console.log(JSON.stringify({ out: path.relative(process.cwd(), SQL_OUT), updates: rows.length, byFonte, byConf }, null, 2));
}

main();
