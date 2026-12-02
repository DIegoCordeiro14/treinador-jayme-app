// Cenário 3 — bioimpedância inconsistente (OCR/aparelho doméstico).
// Pergunta: a revisão barra leituras internamente incoerentes? uma única medição muda decisões relevantes?
// Rodar: npx tsx scripts/methodology-audit/integration/03-bioimpedancia-inconsistente.ts
import { reviewBioForm, findDuplicate } from '../../../src/lib/ui/bioimpedance-review';
import { resolveMeasurement } from '../../../src/lib/athlete-data/measurement-resolver';
import { resolveMetric } from '../../../src/lib/athlete-data/data-resolution-engine';
import { getEffectiveObjective, suggestObjectiveForBodyFat, evaluateObjective } from '../../../src/lib/edn/exercise-selector';
import { record, summary, readRepoFile } from './_lib';

const S = '03-bioimpedancia-inconsistente';
const today = '2026-12-01';

// 1) Leitura incoerente: peso 80 kg, massa gorda 30 kg + massa magra 60 kg (=90 kg), IMC 31 com 1,80 m (seria 24,7),
//    gordura 8% (incompatível com 30 kg de gordura em 80 kg = 37,5%), água 45%.
const form = { measured_at: today, weight_kg: '80', fat_mass_kg: '30', lean_mass_kg: '60', bmi: '31', body_fat_pct: '8', water_pct: '45', basal_metabolic_rate_kcal: '2100' };
const rv = reviewBioForm(form, today, 180);
record({ id: 'SF-03a', scenario: S, check: 'reviewBioForm barra leitura internamente incoerente (massa gorda+magra≠peso; %G≠massa gorda/peso; IMC≠peso/altura²)?',
  observed: rv, expected: 'erro/aviso de inconsistência interna antes de salvar', coordinated: rv.errors.length > 0 });

// 2) Duplicidade: mesma data, peso 80,0 vs 80,2 → não é duplicata (tolerância 0,15 kg) — e data diferente nunca é.
const dup = findDuplicate({ ...form, weight_kg: '80.2' }, [{ measured_at: today, weight_kg: 80.0, body_fat_pct: 8 }]);
record({ id: 'SF-03b', scenario: S, check: 'findDuplicate: mesma data, 80,0 vs 80,2 kg',
  observed: dup ? 'duplicata' : 'não duplicata', expected: 'avisar (diferença dentro do erro do aparelho)', coordinated: !!dup });

// 3) Salto de %G de 25 → 8 em 7 dias: o resolvedor só detecta saltos de PESO em <6 h.
const nowMs = Date.parse(`${today}T12:00:00Z`);
const bf = resolveMeasurement('bodyFat', [
  { metric: 'bodyFat', value: 25, source: 'bioimpedance', measuredAt: '2026-11-24T08:00:00Z' },
  { metric: 'bodyFat', value: 8, source: 'bioimpedance', measuredAt: '2026-12-01T08:00:00Z' },
] as any, nowMs);
record({ id: 'SF-03c', scenario: S, check: 'measurement-resolver marca salto de %G 25→8 em 7 dias como suspeito?',
  observed: bf, expected: "status 'suspect' / pedir confirmação", coordinated: bf?.status === 'suspect' });
const bf2 = resolveMetric('bodyFat', [
  { metric: 'bodyFat', value: 25, source: 'bioimpedance', measuredAt: '2026-11-24T08:00:00Z' },
  { metric: 'bodyFat', value: 8, source: 'bioimpedance', measuredAt: '2026-12-01T08:00:00Z' },
] as any, nowMs);
record({ id: 'SF-03d', scenario: S, check: 'data-resolution-engine: mesma série — conflito/suspeita?',
  observed: { value: bf2?.value, status: bf2?.status, conflict: bf2?.conflict }, expected: 'mudança abrupta sinalizada', coordinated: bf2?.status === 'suspect' || !!bf2?.conflict });

// 4) Uma única bioimpedância muda o OBJETIVO de treino (override por %G), sem confirmação.
const before = getEffectiveObjective('hypertrophy', 'male', 24);
const after = getEffectiveObjective('hypertrophy', 'male', 26);
const after2 = getEffectiveObjective('hypertrophy', 'male', 32);
console.log({ before, after, after2 });
record({ id: 'SF-03e', scenario: S, check: 'Uma medição de %G (24→26) troca o objetivo do gerador de treino?',
  observed: { bf24: before, bf26: after, bf32: after2 }, expected: 'tendência de ≥2 medições comparáveis + confirmação do atleta antes de trocar objetivo', coordinated: before === after });
// SF-03f: a ordem dos limites se mede na SUGESTÃO (quem troca o objetivo de
// fato é o evaluateObjective, que agora exige tendência — ver SF-03e).
const sug32 = suggestObjectiveForBodyFat('male', 32);
const sug26 = suggestObjectiveForBodyFat('male', 26);
const trocaComTendencia = getEffectiveObjective('hypertrophy', 'male', 32, { comparableMeasurements: 2 });
record({ id: 'SF-03f', scenario: S, check: 'Ramo "weight_loss se %G>30" é alcançável?',
  observed: { sugestao26: sug26, sugestao32: sug32, comTendencia32: trocaComTendencia },
  expected: 'regra coerente/alcançável', coordinated: sug32 === 'weight_loss' && sug26 === 'recomp' && trocaComTendencia === 'weight_loss' });

// SF-03e (complemento): com uma medição só o app SUGERE em vez de trocar.
const dec1 = evaluateObjective('hypertrophy', 'male', 32, { comparableMeasurements: 1 });
record({ id: 'SF-03h', scenario: S, check: 'Medição isolada gera sugestão explícita (em vez de troca silenciosa)?',
  observed: { effective: dec1.effective, suggested: dec1.suggested, requiresConfirmation: dec1.requiresConfirmation },
  expected: 'objetivo declarado mantido + sugestão sinalizada para confirmação',
  coordinated: dec1.effective === 'hypertrophy' && dec1.suggested === 'weight_loss' && dec1.requiresConfirmation });

// 5) Metadados de comparabilidade inexistentes no formulário/tabela.
// SF-03g: a tela passou a pedir aparelho, jejum, horário e hidratação, e a
// BLOQUEAR o salvamento enquanto os campos lidos com incerteza pelo OCR não
// forem confirmados. As colunas são aditivas (migração
// 20261202_auditoria_metodologia_pendencias.sql).
const telaBio = readRepoFile('src/app/app/evolucao/page.tsx');
const sqlPend = readRepoFile('supabase/migrations/20261202_auditoria_metodologia_pendencias.sql');
const camposComparabilidade = ['device_model', 'fasted', 'measured_time', 'hydration_note', 'ocr_reviewed'];
const naTela = camposComparabilidade.filter((c) => telaBio.includes(c));
const naMigracao = camposComparabilidade.filter((c) => new RegExp(`bioimpedance_data[\s\S]{0,400}${c}|${c}`).test(sqlPend));
const bloqueiaOcr = /bioUncertain\.length > 0 && !bioOcrReviewed/.test(telaBio);
record({ id: 'SF-03g', scenario: S, check: 'Formulário registra aparelho/modelo, jejum, horário, hidratação, OCR revisado?',
  observed: { camposNaTela: naTela, camposNaMigracao: naMigracao, bloqueiaSalvarComOcrIncerto: bloqueiaOcr },
  expected: 'campos de comparabilidade + bloqueio de campos incertos até revisão',
  coordinated: naTela.length === camposComparabilidade.length && naMigracao.length === camposComparabilidade.length && bloqueiaOcr });

summary(S);
