// t04 — Seleção/substituição sobre o CATÁLOGO REAL (134 exercícios do CSV de mídia) +
// gera docs/methodology-audit/05-EXERCISE-METHODOLOGY-MATRIX.csv.
// Motores reais: exercise-rotation-engine (classifyPattern/pickRotation — usado na geração v2),
// exercise-suitability-score, effective-muscle-volume-engine (contribuição indireta),
// exercise-role-engine (sem chamador; registrado só para comparação), e o gerador
// "fallback" da tela de plano (extraído de src/app/app/treinos/[id]/page.tsx).
// A "família funcional" usada para julgar a qualidade do substituto é CLASSIFICAÇÃO DA
// AUDITORIA (regex por nome), não do app.
// Rodar: npx tsx scripts/methodology-audit/training/t04-substitution-matrix.ts
import * as fs from 'fs';
import * as path from 'path';
import { loadCatalog, record, inv, summary, ROOT } from './_lib';
import { generateFallbackPlan } from '../../../src/lib/edn/fallback-plan-generator';
import { classifyPattern, pickRotation } from '../../../src/lib/edn/exercise-rotation-engine';
import { INDIRECT_CONTRIBUTION } from '../../../src/lib/edn/effective-muscle-volume-engine';
import { rankBySuitability } from '../../../src/lib/edn/exercise-suitability-score';

const catalog = loadCatalog();
const cands = catalog.map((c) => ({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment }));
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function family(name: string, mg: string, pattern: string): string {
  const n = norm(name);
  const rules: [RegExp, string][] = [
    [/extensora/, 'extensão de joelho'], [/flexora|leg curl/, 'flexão de joelho'], [/abdu/, 'abdução de quadril'], [/adut/, 'adução de quadril'],
    [/panturrilha/, 'flexão plantar'], [/punho/, 'punho/antebraço'], [/rosca inversa/, 'flexão de cotovelo (pronada)'],
    [/rosca|curl/, 'flexão de cotovelo'], [/coice de gluteo|gluteo coice|kickback|coice.*gluteo/, 'extensão de quadril (isolada)'],
    [/triceps|frances|testa|coice|mergulho|supino fechado/, 'extensão de cotovelo'], [/elevacao lateral/, 'abdução de ombro'],
    [/elevacao frontal/, 'flexão de ombro'], [/inverso|face pull|remada alta/, 'deltoide posterior/escápula'], [/encolhimento/, 'elevação escapular'],
    [/crucifixo|crossover|voador|pec deck/, 'adução horizontal (peito)'], [/pullover|pull down na corda/, 'extensão de ombro (dorsal isolado)'],
    [/abdominal|prancha|obliquo|roda|elevacao de pernas|rotacao/, 'core'], [/hiperextensao/, 'extensão lombar'],
    [/elevacao pelvica|hip thrust/, 'extensão de quadril (ponte)'], [/stiff|terra romeno/, 'hinge (posterior)'], [/levantamento terra/, 'hinge (terra)'],
    [/farmer|burpee|swing/, 'condicionamento/carregamento'], [/sumo/, 'agachamento (sumô)'],
  ];
  for (const [re, f] of rules) if (re.test(n)) return f;
  return `${pattern}`;
}

const rows: string[][] = [];
let compat = 0, incompat = 0, none = 0, equipBreak = 0, fallbackPattern = 0;
const pairs: Record<string, string> = {};
const HOME = ['dumbbell', 'bodyweight'];
for (const c of catalog) {
  const p = classifyPattern({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment });
  const fam = family(c.name, c.muscle_group, p.pattern);
  const rot = pickRotation({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment }, cands, []);
  const sub = rot.replacement;
  let quality = 'sem substituto';
  if (sub) {
    const sp = classifyPattern(sub);
    const sf = family(sub.name, sub.muscle_group, sp.pattern);
    quality = sf === fam && sub.muscle_group === c.muscle_group ? 'compatível' : `incompatível (${sf})`;
    if (quality === 'compatível') compat++; else incompat++;
  } else none++;
  pairs[c.name] = sub ? `${sub.name} [${quality}]` : '—';
  // substituto sob restrição de equipamento (como a geração faz: candidatos = catálogo seguro, sem filtro de equipamento)
  const subHome = sub && !HOME.includes(sub.equipment) ? 'equipamento indisponível em casa' : sub ? 'ok' : '—';
  if (sub && HOME.includes(c.equipment) && !HOME.includes(sub.equipment)) equipBreak++;
  const isFallback = !/supino|press|desenvolvimento|militar|puxada|pulldown|barra fixa|remada|row|serrote|agachamento|squat|leg press|hack|extensora|terra|stiff|levantamento|flexora|elevacao pelvica|hip thrust|afundo|passada|lunge|bulgaro|avanco|rosca|triceps|extensao|panturrilha|abdominal|prancha|elevacao lateral|elevacao frontal|encolhimento|crucifixo|fly|voador|peck|crossover/.test(norm(c.name));
  if (isFallback) fallbackPattern++;
  const indirect = (INDIRECT_CONTRIBUTION[p.pattern] ?? []).map((x) => `${x.muscle}×${x.fraction}`).join(' ');
  const gaps: string[] = [];
  if (isFallback) gaps.push('padrão por fallback (nome não reconhecido)');
  if (c.muscle_group === 'legs') gaps.push('"legs" mistura quadríceps e posteriores');
  if (quality.startsWith('incompatível')) gaps.push('substituto automático com função diferente');
  if (c.urlKind !== 'video') gaps.push('sem mídia (URL de busca)');
  gaps.push('perfil de resistência/alongamento não modelado');
  rows.push([c.id, c.name, c.muscle_group, c.variant, c.equipment, p.pattern + (isFallback ? ' (fallback)' : ''), fam, indirect || '—',
    p.pattern === 'isolation' ? 'isolado' : 'multiarticular (por padrão; is_compound real só no banco)',
    'não modelado', sub ? sub.name : '—', sub ? String(rot.score) : '—', quality, subHome, c.prescribedPlans,
    c.urlKind === 'video' ? 'vídeo YouTube de terceiro' : c.urlKind === 'search' ? 'busca do YouTube (sem mídia)' : 'outro', c.mediaStatus,
    'description/tips/common_errors existem no schema; conteúdo só no banco (não verificável no repo); exibidos só na biblioteca, não na execução',
    gaps.join('; ')]);
}
const header = ['exerciseId', 'nome', 'grupo (app)', 'variante', 'equipamento', 'padrão (classifyPattern)', 'família funcional (auditoria)', 'contribuição indireta (motor)', 'papel', 'perfil resistência/alongamento', 'substituto automático (pickRotation)', 'score', 'qualidade do substituto (auditoria)', 'substituto em casa (halteres+peso corporal)', 'prescrito (n planos)', 'mídia', 'status da mídia (06)', 'orientação técnica', 'lacunas'];
const csv = [header, ...rows].map((r) => r.map((v) => /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(';')).join('\r\n');
const outCsv = path.join(ROOT, 'docs', 'methodology-audit', '05-EXERCISE-METHODOLOGY-MATRIX.csv');
fs.mkdirSync(path.dirname(outCsv), { recursive: true });
fs.writeFileSync(outCsv, '﻿' + csv, 'utf8');

const total = catalog.length;
console.log(`Catálogo: ${total} | substituto compatível ${compat} | incompatível ${incompat} | sem substituto ${none} | padrão por fallback ${fallbackPattern}`);
const sample = ['Supino Inclinado', 'Agachamento', 'Cadeira Extensora', 'Cadeira Flexora', 'Stiff', 'Elevação Pélvica', 'Puxada Frontal', 'Elevação Lateral', 'Face Pull', 'Rosca Martelo', 'Tríceps Corda', 'Cadeira abdutora', 'Panturrilha em Pé', 'Hiperextensão Lombar', 'Farmer\'s Walk', 'Kettlebell Swing', 'Burpee', 'Levantamento Terra'];
for (const n of sample) console.log(`  ${n.padEnd(24)} → ${pairs[n]}`);
// TR-21 (critério do CSV: ">=95% compatíveis na matriz 05"). O que se mede é a
// qualidade da SUBSTITUIÇÃO: "sem substituto" não é defeito — é o motor dizendo
// "mantenha o exercício" por não haver outro da mesma função no catálogo, o que
// é melhor do que trocar extensora por flexora.
const comSubstituto = compat + incompat;
inv('Substituto automático preserva a função (≥ 95% das substituições)',
  comSubstituto > 0 && compat / comSubstituto >= 0.95 && incompat === 0,
  `${compat}/${comSubstituto} substituições compatíveis (${Math.round((compat / Math.max(1, comSubstituto)) * 100)}%); ${none} exercícios sem par da mesma função (mantidos)`);
inv('Extensora nunca é substituída por flexora (antagonistas no mesmo grupo "legs")', !/Flexora|Curl/i.test(pairs['Cadeira Extensora']), pairs['Cadeira Extensora']);
// TR-21: pickRotation passou a receber o equipamento disponível.
let equipBreakHome = 0;
for (const c of catalog.filter((x) => HOME.includes(x.equipment))) {
  const rot = pickRotation({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment }, cands, [], { availableEquipment: HOME });
  if (rot.replacement && !HOME.includes(rot.replacement.equipment)) equipBreakHome++;
}
inv('Substituição respeita equipamento disponível', equipBreakHome === 0,
  `sem filtro: ${equipBreak} substitutos de academia para exercício de casa; com equipamento informado: ${equipBreakHome}`);

// Suitability com restrição de equipamento: se o vocabulário bater, filtra; registra
const rank = rankBySuitability(catalog.map((c) => ({ ...c, difficulty: 'intermediate' })), { objective: 'hypertrophy', experience: 'beginner', available_equipment: HOME });
const zeroOutside = rank.filter((r) => !HOME.includes(catalog.find((c) => c.id === r.id)!.equipment)).every((r) => r.score === 0);
inv('Suitability zera exercícios fora do equipamento disponível', zeroOutside);

// Gerador fallback — TR-02/TR-24: saiu da tela para um módulo (divisão do
// split-engine + filtros de segurança). A auditoria importa o código real em vez
// de extrair a função do .tsx por regex.
const pool = catalog.map((c) => ({ id: c.id, name: c.name, muscle_group: c.muscle_group, equipment: c.equipment, difficulty: 'beginner' }));
const forbidden = 'Supino Reto'; // simulado como "proibido" pelo atleta / bloqueado por condição física
const excluded = new Set([forbidden.toLowerCase()]);
const fb2 = generateFallbackPlan([{ id: 'd1', name: 'A' }, { id: 'd2', name: 'B' }], pool, { daysPerWeek: 2, goal: 'hypertrophy', level: 'beginner', excludedNames: excluded });
const fb3 = generateFallbackPlan([{ id: 'd1', name: 'A' }, { id: 'd2', name: 'B' }, { id: 'd3', name: 'C' }], pool, { daysPerWeek: 3, goal: 'hypertrophy', level: 'beginner', excludedNames: excluded });
const fbCasa = generateFallbackPlan([{ id: 'd1', name: 'A' }, { id: 'd2', name: 'B' }, { id: 'd3', name: 'C' }], pool, { daysPerWeek: 3, goal: 'hypertrophy', level: 'beginner', availableEquipment: HOME });
const allFb = [...fb2, ...fb3].flatMap((d) => d.exercises.map((e) => e.exerciseName));
const freq = (plan: typeof fb2, mg: string) => plan.filter((d) => d.muscleGroups.includes(mg)).length;
console.log('\nFallback 2 dias:', fb2.map((d) => `${d.focusLabel}: ${d.exercises.map((e) => e.exerciseName).join(', ')}`).join(' || '));
console.log('Fallback 3 dias (iniciante):', fb3.map((d) => d.focusLabel).join(' | '));
const foraDoEquipamento = fbCasa.flatMap((d) => d.exercises).filter((e) => {
  const c = catalog.find((x) => x.id === e.exerciseId)!;
  return !HOME.includes(c.equipment);
});
inv('Fallback respeita o equipamento disponível', foraDoEquipamento.length === 0, `fora: ${foraDoEquipamento.map((e) => e.exerciseName).join(', ') || 'nenhum'}`);
record('t04-substitution', { compat, incompat, none, total, fallbackPattern, equipBreak, equipBreakHome, pairs, fallback2: fb2, fallback3: fb3, fallbackCasa: fbCasa });
inv('Fallback não usa exercício proibido/restrito', !allFb.includes(forbidden), `generateFallback não recebe proibidos/condições/equipamento — "${forbidden}" aparece`);
inv('Fallback 3 dias para iniciante treina cada grupo ≥ 2x/semana (Full Body escolhido pelo split-engine)', ['chest', 'back', 'legs'].every((m) => freq(fb3, m) >= 2), `peito ${freq(fb3, 'chest')}x, costas ${freq(fb3, 'back')}x, pernas ${freq(fb3, 'legs')}x`);
inv('Fallback inclui glúteos', [...fb2, ...fb3].some((d) => d.muscleGroups.includes('glutes')), 'SPLIT_TEMPLATES não tem glutes');

summary('t04-substitution-matrix');
