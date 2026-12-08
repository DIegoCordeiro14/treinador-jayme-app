/**
 * Nutrition Autopilot — EDN V7.0 (Nutricionista Esportivo Adaptativo)
 *
 * FONTE ÚNICA DE VERDADE DETERMINÍSTICA.
 * Este motor calcula TODOS os números (TMB, TDEE, calorias, macros, água,
 * day types) e deriva a estratégia (fase nutricional, "por que esse plano").
 * A IA NÃO calcula nada — apenas interpreta, explica, monta refeições e gera
 * alertas a partir do que sai daqui.
 *
 * Prioridade de fontes corporais:
 *  Peso:    bioimpedância → perfil
 *  TMB:     bioimpedância → Katch-McArdle (massa magra) → Mifflin-St Jeor
 *  Gordura: bioimpedância.body_fat_pct (nunca pergunta de novo se já existe)
 */

// ── Fases nutricionais ──────────────────────────────────────────────────────
import { deriveGoalPhase as deriveGoalPhaseFromMap } from './nutrition-goal-map';
import { uxWave } from '@/lib/ux-flags';

// UX Evolution · Onda 5 (11 §6.3): a bioimpedância vale 30 dias; se o peso atual
// divergir mais de 3% do peso medido nela, a TMB/massa magra medidas já não
// descrevem o corpo de hoje e a conta cai para a fórmula, com aviso.
export const BIO_VALID_DAYS = 30;
export const BIO_WEIGHT_DIVERGENCE = 0.03;
export interface BioValidity { usable: boolean; stale: boolean; diverged: boolean; ageDays: number | null; divergencePct: number | null; note: string | null }
/** Puro. Decide se a bioimpedância ainda pode alimentar a TMB para o peso atual. */
export function bioValidity(bio: NutritionAutopilotInput['bio'], currentWeightKg: number | null, nowMs = Date.now()): BioValidity {
  if (!bio) return { usable: false, stale: false, diverged: false, ageDays: null, divergencePct: null, note: null };
  const t = bio.measured_at ? new Date(bio.measured_at).getTime() : NaN;
  const ageDays = Number.isFinite(t) ? Math.max(0, Math.floor((nowMs - t) / 86400000)) : null;
  const stale = ageDays != null && ageDays > BIO_VALID_DAYS;
  const divergencePct = bio.weight_kg && currentWeightKg ? Math.round(Math.abs(currentWeightKg - bio.weight_kg) / bio.weight_kg * 1000) / 10 : null;
  const diverged = divergencePct != null && divergencePct > BIO_WEIGHT_DIVERGENCE * 100;
  const usable = !stale && !diverged;
  const note = usable ? null
    : stale && diverged ? `Bioimpedância de ${ageDays} dias atrás e peso ${divergencePct}% diferente: a TMB medida não vale mais — usando a fórmula até uma nova medição.`
      : stale ? `Bioimpedância com mais de ${BIO_VALID_DAYS} dias (${ageDays}): a TMB medida foi substituída pela fórmula até você medir de novo.`
        : `Seu peso mudou ${divergencePct}% desde a bioimpedância: a TMB medida foi substituída pela fórmula até uma nova medição.`;
  return { usable, stale, diverged, ageDays, divergencePct, note };
}

export type NutritionPhase =
  | 'cutting'
  | 'definicao'
  | 'hipertrofia'
  | 'lean_bulk'
  | 'recomposicao'
  | 'performance'
  | 'manutencao';

export const PHASE_LABEL: Record<NutritionPhase, string> = {
  cutting: 'Cutting',
  definicao: 'Definição',
  hipertrofia: 'Hipertrofia',
  lean_bulk: 'Lean Bulk',
  recomposicao: 'Recomposição',
  performance: 'Performance',
  manutencao: 'Manutenção',
};

export type NutritionDayKind = 'high' | 'moderate' | 'rest';

export interface NutritionDayType {
  kind: NutritionDayKind;
  label: string;
  kcal: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  note: string;
}

export interface NutritionAutopilotInput {
  // Peso canônico do Athlete Data Hub (§11). Quando presente, TEM PRIORIDADE
  // sobre bio/profile — a nutrição nunca lê peso de várias tabelas por conta.
  canonicalWeightKg?: number | null;
  /** true quando o peso veio de estimativa/fallback (não de medição real). */
  weightIsAssumed?: boolean;
  /** Instante de referência (testes). Padrão: agora. */
  nowMs?: number;
  // Bioimpedância (mais recente — pode ser null)
  bio: {
    weight_kg: number | null;
    body_fat_pct: number | null;
    lean_mass_kg: number | null;
    basal_metabolic_rate_kcal: number | null;
    measured_at?: string | null;
  } | null;
  // Perfil (fallback + contexto)
  profile: {
    weight_kg: number | null;
    height_cm: number | null;
    age: number | null;
    gender: string | null;          // male | female
    main_goal: string | null;       // fat_loss | definition | hypertrophy | mass_gain | recomposition | performance | maintenance
    weekly_frequency: number | null;
    work_type: string | null;       // sedentary | moderate | active
    cardio_frequency: string | null;// none | 1_2x | 3_4x | 5x_plus
    meals_per_day: number | null;
    /**
     * NU-27 — padrão alimentar e restrições. O motor aceitava peso, altura,
     * idade, sexo, objetivo, frequência, trabalho, cardio e refeições/dia — e
     * nada sobre o que a pessoa come. Com isso, a proteína saía em "frango e
     * whey" para um vegano, e o plano inteiro ia para o lixo na primeira leitura.
     *
     * Aqui eles NÃO mudam a conta de calorias e macros (um vegano precisa da
     * mesma proteína): mudam as FONTES sugeridas e o aviso de viabilidade.
     */
    dietary_pattern?: string | null;        // omnivoro | vegetariano | vegano | outro
    food_restrictions?: string[] | null;    // lactose | gluten | amendoim | ...
    disliked_foods?: string[] | null;
  };
  // Alinhamento com o treino real (Módulo 4) — opcional
  training?: {
    sessionsLast7?: number | null;       // nº de treinos de força nos últimos 7 dias
    weeklyVolumeKg?: number | null;       // volume total semanal
    cardioKmThisWeek?: number | null;     // km de corrida/cardio na semana
    /**
     * NU-13 — gasto LÍQUIDO de cardio na semana (kcal), do cardio-energy-engine.
     * Quando presente, entra em kcal no TDEE e o fator de atividade deixa de
     * embutir cardio. Ausente, vale o fator (comportamento antigo).
     */
    cardioNetKcalWeek?: number | null;
    /** Fase 2 (11 §2): fonte de energia escolhida por dia (relógio OU sessões) — auditoria do invariante 7. */
    energySources?: { day: string; source: 'wearable_total' | 'sessions'; kcal: number }[] | null;
  } | null;
}

export interface NutritionTargets {
  tmbKcal: number;
  tdeeKcal: number;
  activityFactor: number;
  targetKcal: number;          // TDEE ± ajuste do objetivo
  goalAdjustmentKcal: number;  // ex: -400 (déficit) ou +250 (superávit)
  proteinG: number;
  proteinGPerKg: number;
  /** NU-10: peso sobre o qual a proteína foi calculada, e de onde ele vem. */
  proteinRefWeightKg: number;
  proteinRefBasis: 'total' | 'adjusted' | 'lean_based';
  /** A proteína bateu no teto de % das calorias (meta calórica aperta a faixa). */
  proteinCapped: boolean;
  carbsG: number;
  fatG: number;
  waterMl: number;
  source: 'bioimpedance_tmb' | 'katch_mcardle' | 'mifflin';
  explanation: string[];       // Camada 2 — como cada número foi calculado
  // ── V7 ──
  phase: NutritionPhase;
  phaseLabel: string;
  phaseReason: string;          // "Você está em Cutting porque..."
  whyThisPlan: string[];        // narrativa "Por que esse plano?"
  dayTypes: NutritionDayType[]; // periodização: high / moderate / rest
  trainingAlignment: string | null; // observação sobre o treino atual
  // ── Data Hub ──
  assumptionUsed: boolean;      // §11 — algum dado corporal foi assumido/estimado
  weightConfidence: 'high' | 'medium' | 'low'; // confiança do peso usado
  // ── NU-27 ──
  /** Padrão alimentar considerado ('omnivoro' quando não declarado). */
  dietaryPattern: string;
  /** Restrições consideradas (alergia/intolerância/escolha). */
  foodRestrictions: string[];
  /** Fontes de proteína compatíveis com o padrão e as restrições. */
  proteinSources: string[];
  /** O que a restrição exige de atenção para a meta ser viável. */
  dietaryNotes: string[];
}

// Normaliza objetivos heterogêneos do banco para uma fase nutricional.
function deriveGoalPhase(rawGoal: string | null): NutritionPhase {
  // §3: fonte única de conversão objetivo → fase (nutrition-goal-map).
  return deriveGoalPhaseFromMap(rawGoal);
}

export function computeNutritionTargets(input: NutritionAutopilotInput): NutritionTargets | null {
  const { bio, profile, training } = input;
  // §11 — prioridade: peso canônico > bioimpedância > perfil.
  const weight = input.canonicalWeightKg ?? bio?.weight_kg ?? profile.weight_kg;
  if (!weight) return null; // sem peso não há prescrição

  const explanation: string[] = [];
  const usedCanonical = input.canonicalWeightKg != null;
  const weightIsAssumed = input.weightIsAssumed === true || (!usedCanonical && bio?.weight_kg == null);
  const weightConfidence: 'high' | 'medium' | 'low' =
    usedCanonical ? 'high' : bio?.weight_kg != null ? 'high' : profile.weight_kg != null ? 'medium' : 'low';
  if (weightIsAssumed) explanation.push('Peso corporal assumido a partir do perfil (sem medição recente) — confiança reduzida.');

  // ── 1. TMB ─────────────────────────────────────────────────────────────────
  let tmb: number;
  let source: NutritionTargets['source'];

  // Onda 5: bio vencida (30 d) ou peso >3% diferente dela não alimenta a TMB (fórmula igual à de sempre).
  const bioOk = uxWave(5) ? bioValidity(bio, weight, input.nowMs) : { usable: true, note: null } as Pick<BioValidity, 'usable' | 'note'>;
  if (bio && !bioOk.usable && bioOk.note) explanation.push(bioOk.note);

  if (bioOk.usable && bio?.basal_metabolic_rate_kcal) {
    tmb = bio.basal_metabolic_rate_kcal;
    source = 'bioimpedance_tmb';
    explanation.push(`TMB ${Math.round(tmb)}kcal medida pela bioimpedância${bio.measured_at ? ` (${bio.measured_at.slice(0, 10)})` : ''}.`);
  } else if (bioOk.usable && bio && (bio.body_fat_pct != null || bio.lean_mass_kg != null)) {
    const leanMass = bio.lean_mass_kg ?? weight * (1 - (bio.body_fat_pct ?? 20) / 100);
    tmb = 370 + 21.6 * leanMass;
    source = 'katch_mcardle';
    explanation.push(`TMB ${Math.round(tmb)}kcal via Katch-McArdle (massa magra ${leanMass.toFixed(1)}kg da bioimpedância).`);
  } else {
    const h = profile.height_cm ?? 175;
    const a = profile.age ?? 30;
    tmb = profile.gender === 'female'
      ? 10 * weight + 6.25 * h - 5 * a - 161
      : 10 * weight + 6.25 * h - 5 * a + 5;
    source = 'mifflin';
    // NU-26: altura e idade entravam com default silencioso (175 cm / 30 anos).
    // Um erro de 10 cm move a TMB em ~60 kcal; o atleta tem de saber que o
    // número foi estimado e com qual valor.
    const assumed: string[] = [];
    if (profile.height_cm == null) assumed.push('altura 175cm (assumida)');
    if (profile.age == null) assumed.push('idade 30 anos (assumida)');
    explanation.push(`TMB ${Math.round(tmb)}kcal via Mifflin-St Jeor (sem bioimpedância — importe uma para maior precisão)${assumed.length ? ` · ${assumed.join(' e ')} — complete o perfil para a TMB sair do seu dado real` : ''}.`);
  }

  // ── 2. Fator de atividade → TDEE ──────────────────────────────────────────
  // Usa o treino REAL dos últimos 7 dias quando disponível; senão a frequência do perfil.
  const realSessions = training?.sessionsLast7 ?? null;
  const freq = realSessions != null && realSessions > 0 ? realSessions : (profile.weekly_frequency ?? 3);
  let af = 1.2; // sedentário base
  af += Math.min(0.25, freq * 0.04); // treinos de força
  if (profile.work_type === 'moderate') af += 0.05;
  if (profile.work_type === 'active') af += 0.12;
  const cardioKm = training?.cardioKmThisWeek ?? null;
  // NU-13: quando o gasto LÍQUIDO de cardio da semana está disponível, ele entra
  // em kcal no TDEE, não como percentual no fator de atividade. O fator tinha
  // teto de +0,12 e cobria só ~55% do custo real de quem corre 40 km/semana.
  const cardioNetKcalWeek = training?.cardioNetKcalWeek ?? null;
  const useNetCardio = cardioNetKcalWeek != null && cardioNetKcalWeek > 0;

  // Bônus declarado no perfil (sem dado real de cardio).
  const declaredCardioAf = profile.cardio_frequency === '1_2x' ? 0.03
    : profile.cardio_frequency === '3_4x' ? 0.06
      : profile.cardio_frequency === '5x_plus' ? 0.1 : 0;
  if (!useNetCardio) {
    // NU-14: o cardio MEDIDO nunca pode valer menos que o declarado. Antes,
    // quem dizia "corro 5x/semana" (+0,10) e registrava 8 km (+0,08) via a meta
    // CAIR depois de correr — o app punia o registro.
    const measuredCardioAf = cardioKm != null && cardioKm > 0 ? Math.min(0.12, cardioKm / 100) : 0;
    af += Math.max(declaredCardioAf, measuredCardioAf);
  }
  af = Math.round(af * 100) / 100;

  const cardioDailyKcal = useNetCardio ? Math.round(cardioNetKcalWeek! / 7) : 0;
  const tdee = Math.round(tmb * af) + cardioDailyKcal;
  explanation.push(`TDEE ${tdee}kcal = TMB × ${af} (${freq}x musculação/sem${realSessions != null ? ' — treino real 7d' : ''}, trabalho ${profile.work_type ?? 'n/d'})${useNetCardio ? ` + ${cardioDailyKcal}kcal/dia de cardio (gasto líquido real de ${Math.round(cardioNetKcalWeek!)}kcal na semana, já descontada a taxa basal do tempo de treino)` : cardioKm ? ` — inclui ${cardioKm.toFixed(1)}km de cardio/sem no fator` : ''}.`);

  // ── 3. Fase + ajuste pelo objetivo ────────────────────────────────────────
  const phase = deriveGoalPhase(profile.main_goal);
  const bf = bio?.body_fat_pct ?? null;
  let adj = 0;
  if (phase === 'cutting') adj = -Math.round(Math.min(500, tdee * 0.18));
  else if (phase === 'definicao') adj = -Math.round(Math.min(450, tdee * 0.15));
  else if (phase === 'hipertrofia') adj = Math.round(Math.min(350, tdee * 0.1));
  else if (phase === 'lean_bulk') adj = Math.round(Math.min(400, tdee * 0.12));
  else if (phase === 'recomposicao') adj = -150;
  else adj = 0; // performance / manutenção

  // ── NU-01: piso calórico de segurança ─────────────────────────────────────
  // A meta NUNCA desce abaixo de max(TMB, mínimo por sexo). Um déficit agressivo
  // para no piso, com alerta — nunca entrega uma meta abaixo do metabolismo basal.
  const sexFloor = profile.gender === 'female' ? 1200 : 1500;
  const kcalFloor = Math.max(Math.round(tmb), sexFloor);
  let targetKcal = tdee + adj;
  let floored = false;
  if (targetKcal < kcalFloor) { targetKcal = kcalFloor; floored = true; }

  const phaseStrategy: Record<NutritionPhase, string> = {
    cutting: 'perda de gordura preservando massa muscular e performance',
    definicao: 'redução de gordura com proteína alta e controle energético fino',
    hipertrofia: 'crescimento muscular com superávit controlado e boa recuperação',
    lean_bulk: 'ganho de massa com superávit limitado para conter gordura',
    recomposicao: 'perder gordura mantendo/ganhando músculo na manutenção calórica',
    performance: 'disponibilidade energética e recuperação para o treino/corrida',
    manutencao: 'estabilidade corporal, saúde e performance',
  };
  explanation.push(adj === 0
    ? `Alvo ${targetKcal}kcal — manutenção (fase: ${PHASE_LABEL[phase]}).`
    : `Alvo ${targetKcal}kcal — ${adj > 0 ? `superávit de +${adj}` : `déficit de ${adj}`}kcal para ${phaseStrategy[phase]}.`);
  if (floored) explanation.push(`Piso de segurança aplicado: a meta não desce abaixo de ${kcalFloor}kcal (o maior entre a TMB ${Math.round(tmb)}kcal e o mínimo por sexo). Um corte mais agressivo come massa magra — interrompido aqui.`);

  // ── 4. Macros ─────────────────────────────────────────────────────────────
  // Proteína por kg (NU-10 — fiel ao curso EDN: faixa 1,6–2,2 g/kg; acima de 2,2 não
  // traz benefício). O teto é 2,2 em qualquer fase; corte/definição ficam no teto para
  // preservar massa magra, hipertrofia/manutenção um pouco abaixo.
  let proteinPerKg: number;
  if (phase === 'definicao') proteinPerKg = 2.2;
  else if (phase === 'cutting' || phase === 'recomposicao') proteinPerKg = bf != null && bf > 25 ? 2.0 : 2.2;
  else if (phase === 'performance') proteinPerKg = 1.8;
  else if (phase === 'manutencao') proteinPerKg = 1.8;
  else proteinPerKg = 2.0; // hipertrofia / lean bulk
  proteinPerKg = Math.min(2.2, Math.max(1.6, proteinPerKg)); // trava na faixa do curso
  // NU-10: g/kg sobre o peso de REFERÊNCIA (total, ou ajustado quando há BF
  // alto/IMC ≥ 30), com teto de % das calorias.
  const proteinRef = proteinReferenceWeight({
    weightKg: weight, heightCm: profile.height_cm, gender: profile.gender,
    bodyFatPct: bf, leanMassKg: bio?.lean_mass_kg ?? null,
  });
  const prot = resolveProteinG(targetKcal, proteinRef.refWeightKg, proteinPerKg);
  const proteinG = prot.proteinG;
  if (proteinRef.note) explanation.push(proteinRef.note);
  if (prot.capNote) explanation.push(prot.capNote);
  const { fatPct, fatG, carbsG } = splitMacros(targetKcal, proteinG, phase);
  explanation.push(`Proteína ${proteinG}g (${proteinPerKg}g/kg de ${proteinRef.refWeightKg}kg${proteinRef.basis === 'total' ? '' : ' de referência'}), gordura ${fatG}g (${Math.round(fatPct * 100)}% das kcal), carboidrato ${carbsG}g (restante — combustível do treino).`);

  // ── 5. Água ───────────────────────────────────────────────────────────────
  const waterMl = Math.round((weight * 40) / 100) * 100;

  // ── 6. Periodização: day types (Módulo 6) ─────────────────────────────────
  const dayTypes = buildDayTypes(targetKcal, proteinG, fatG, carbsG);

  // ── 7. Alinhamento com o treino ───────────────────────────────────────────
  let trainingAlignment: string | null = null;
  if (training) {
    const s = training.sessionsLast7 ?? 0;
    const km = training.cardioKmThisWeek ?? 0;
    if (km >= 15 && (phase === 'cutting' || phase === 'definicao')) {
      trainingAlignment = `Você tem volume alto de cardio (${km.toFixed(0)}km/sem) em fase de corte — o déficit foi mantido moderado para não comprometer performance nem massa muscular.`;
    } else if (s >= 4) {
      trainingAlignment = `Seu treino tem ${s} sessões/semana e alta demanda de recuperação — o plano prioriza suporte energético e proteína distribuída ao redor do treino.`;
    } else if (km > 0) {
      trainingAlignment = `Inclui ${km.toFixed(0)}km de cardio na semana — há reposição de carboidrato nos dias de corrida longa.`;
    }
  }

  // ── 8. Fase + "Por que esse plano?" ───────────────────────────────────────
  const bfDesc = bf == null ? null : bf >= 25 ? 'BF elevado' : bf >= 18 ? 'BF moderado' : 'BF baixo';
  const phaseReason = `Você está em fase de ${PHASE_LABEL[phase]} porque seu objetivo${bfDesc ? ` e composição corporal (${bfDesc})` : ''} indicam ${phaseStrategy[phase]}.`;

  const whyThisPlan: string[] = [];
  whyThisPlan.push(
    `${bfDesc ? `Você possui ${bfDesc}, ` : ''}treina ${freq}x por semana${cardioKm ? ` e corre ~${cardioKm.toFixed(0)}km/sem` : ''} e está em fase de ${PHASE_LABEL[phase]}.`
  );
  whyThisPlan.push(`A estratégia prioriza ${phaseStrategy[phase]}.`);
  whyThisPlan.push(
    adj === 0
      ? `Por isso as calorias ficam na manutenção (${targetKcal}kcal), com proteína de ${proteinPerKg}g/kg para sustentar o músculo.`
      : `Por isso aplicamos ${adj > 0 ? `superávit de +${adj}` : `déficit de ${Math.abs(adj)}`}kcal (${targetKcal}kcal/dia) e proteína de ${proteinPerKg}g/kg (${proteinG}g) para preservar massa magra.`
  );
  if (trainingAlignment) whyThisPlan.push(trainingAlignment);

  return {
    tmbKcal: Math.round(tmb),
    tdeeKcal: tdee,
    activityFactor: af,
    targetKcal,
    goalAdjustmentKcal: adj,
    proteinG,
    proteinGPerKg: proteinPerKg,
    proteinRefWeightKg: proteinRef.refWeightKg,
    proteinRefBasis: proteinRef.basis,
    proteinCapped: prot.capped,
    carbsG,
    fatG,
    waterMl,
    source,
    explanation,
    phase,
    phaseLabel: PHASE_LABEL[phase],
    phaseReason,
    whyThisPlan,
    dayTypes,
    trainingAlignment,
    assumptionUsed: weightIsAssumed,
    weightConfidence,
    ...resolveDietary(profile.dietary_pattern ?? null, profile.food_restrictions ?? null, proteinG),
  };
}

// ── NU-27: padrão alimentar e restrições ────────────────────────────────────
// Não mexem na CONTA (um vegano precisa da mesma proteína por kg): mexem nas
// FONTES e no aviso de viabilidade. Prescrever "frango e whey" para quem não
// come isso é entregar um plano que não começa.
const PROTEIN_SOURCES: Record<string, string[]> = {
  omnivoro: ['frango', 'ovos', 'carne vermelha magra', 'peixe', 'whey', 'iogurte natural', 'queijo branco'],
  vegetariano: ['ovos', 'iogurte natural', 'queijo branco', 'whey', 'lentilha', 'grão-de-bico', 'tofu'],
  vegano: ['tofu', 'tempeh', 'lentilha', 'grão-de-bico', 'feijão', 'proteína de soja/ervilha', 'seitan'],
};

const RESTRICTION_FILTERS: Record<string, RegExp> = {
  lactose: /whey|iogurte|queijo|leite/i,
  leite: /whey|iogurte|queijo|leite/i,
  gluten: /seitan|p[aã]o|trigo/i,
  soja: /tofu|tempeh|soja|seitan/i,
  ovo: /ovos?/i,
  peixe: /peixe|atum|salm[aã]o/i,
  frutos_do_mar: /camar[aã]o|frutos do mar/i,
  amendoim: /amendoim/i,
};

export function resolveDietary(pattern: string | null, restrictions: string[] | null, proteinG: number): {
  dietaryPattern: string; foodRestrictions: string[]; proteinSources: string[]; dietaryNotes: string[];
} {
  const pat = (pattern ?? 'omnivoro').toLowerCase().trim();
  const key = pat.includes('vegan') ? 'vegano' : pat.includes('vegetari') ? 'vegetariano' : 'omnivoro';
  const restr = (restrictions ?? []).map((r) => String(r).toLowerCase().trim()).filter(Boolean);
  const blocked = restr.map((r) => RESTRICTION_FILTERS[r]).filter(Boolean) as RegExp[];
  const sources = (PROTEIN_SOURCES[key] ?? PROTEIN_SOURCES.omnivoro).filter((f) => !blocked.some((re) => re.test(f)));
  const notes: string[] = [];
  if (key === 'vegano') notes.push(`Padrão vegano: a meta de ${proteinG} g de proteína é a mesma, mas exige combinar fontes (leguminosas + cereais) e volume maior de comida.`);
  else if (key === 'vegetariano') notes.push('Padrão vegetariano: ovos e lácteos cobrem bem a proteína; leguminosas completam.');
  if (restr.length) notes.push(`Restrições consideradas: ${restr.join(', ')} — as fontes sugeridas já excluem o que você não pode comer.`);
  if (sources.length <= 2) notes.push('Sobraram poucas fontes de proteína compatíveis: vale apoio de um nutricionista para fechar a meta com segurança.');
  return { dietaryPattern: key, foodRestrictions: restr, proteinSources: sources, dietaryNotes: notes };
}

// ── NU-10: peso de REFERÊNCIA para a proteína ───────────────────────────────
// A proteína vinha de g/kg sobre o peso TOTAL. Para quem tem muita gordura isso
// prescreve proteína para massa que não demanda proteína: 2,2 g/kg em 150 kg dá
// 330 g, que numa meta de 2.500 kcal são 53% das calorias — fora de qualquer
// faixa e tomando o lugar do carboidrato que sustenta o treino.
//
// A correção clínica padrão é o peso ajustado: peso ideal + 40% do excesso
// (Devine para o peso ideal). Quando há bioimpedância, a massa magra entra na
// conta direto. A troca só acontece com BF alto ou IMC ≥ 30 — para o atleta
// comum nada muda.
export const HIGH_BF_MALE = 25;
export const HIGH_BF_FEMALE = 32;
/**
 * Teto da proteína como fração das calorias da meta (NU-10). É uma trava contra
 * o absurdo (330 g numa meta de 1.500 kcal = 88% das calorias), NÃO um reajuste
 * da faixa do curso: um corte a 2,2 g/kg chega a ~36% das calorias e isso é
 * normal, então o teto fica acima disso para não reescrever a prescrição de
 * quem está dentro da regra.
 */
export const PROTEIN_KCAL_CAP_PCT = 0.45;

export interface ProteinReference {
  refWeightKg: number;
  basis: 'total' | 'adjusted' | 'lean_based';
  note: string | null;
}

export function proteinReferenceWeight(i: {
  weightKg: number; heightCm: number | null; gender: string | null;
  bodyFatPct: number | null; leanMassKg: number | null;
}): ProteinReference {
  const h = i.heightCm ?? 175;
  const female = i.gender === 'female';
  const bmi = h > 0 ? i.weightKg / ((h / 100) ** 2) : 0;
  const highBf = i.bodyFatPct != null && i.bodyFatPct > (female ? HIGH_BF_FEMALE : HIGH_BF_MALE);
  if (!highBf && bmi < 30) return { refWeightKg: i.weightKg, basis: 'total', note: null };

  // Com massa magra medida: magra + 25% da gordura (a gordura tem alguma
  // demanda proteica, mas longe da magra).
  if (i.leanMassKg != null && i.leanMassKg > 0 && i.leanMassKg < i.weightKg) {
    const ref = Math.round((i.leanMassKg + 0.25 * (i.weightKg - i.leanMassKg)) * 10) / 10;
    return {
      refWeightKg: ref, basis: 'lean_based',
      note: `Proteína calculada sobre ${ref}kg (massa magra ${i.leanMassKg.toFixed(1)}kg + 25% da gordura), não sobre os ${i.weightKg.toFixed(1)}kg totais — gordura corporal não demanda proteína como músculo.`,
    };
  }

  // Sem composição: peso ajustado de Devine.
  const inches = h / 2.54;
  const ibw = Math.max(40, (female ? 45.5 : 50) + 2.3 * Math.max(0, inches - 60));
  const ref = Math.round((ibw + 0.4 * Math.max(0, i.weightKg - ibw)) * 10) / 10;
  if (ref >= i.weightKg) return { refWeightKg: i.weightKg, basis: 'total', note: null };
  return {
    refWeightKg: ref, basis: 'adjusted',
    note: `Proteína calculada sobre o peso ajustado de ${ref}kg (peso ideal ${ibw.toFixed(1)}kg + 40% do excesso), não sobre os ${i.weightKg.toFixed(1)}kg totais${bmi >= 30 ? ` (IMC ${bmi.toFixed(1)})` : ''}. Importe uma bioimpedância para usar a sua massa magra real.`,
  };
}

/**
 * NU-10/NU-12: proteína em gramas, com teto de % das calorias da meta. Sem o
 * teto, uma meta vigente baixa com proteína alta zerava o carboidrato e os
 * macros estouravam a própria meta.
 */
export function resolveProteinG(targetKcal: number, refWeightKg: number, proteinPerKg: number):
  { proteinG: number; capped: boolean; capNote: string | null } {
  const wanted = Math.round(refWeightKg * proteinPerKg);
  const maxG = Math.floor((targetKcal * PROTEIN_KCAL_CAP_PCT) / 4);
  if (wanted <= maxG) return { proteinG: wanted, capped: false, capNote: null };
  return {
    proteinG: maxG, capped: true,
    capNote: `Proteína limitada a ${maxG}g (${Math.round(PROTEIN_KCAL_CAP_PCT * 100)}% das ${targetKcal}kcal). Os ${wanted}g da faixa não caberiam na meta sem zerar o carboidrato do treino — se a intenção é manter essa proteína, a meta calórica precisa subir.`,
  };
}

// Gordura: performance um pouco menor (mais carbo); demais 25%. Carbo = restante.
function splitMacros(targetKcal: number, proteinG: number, phase: NutritionPhase) {
  const fatPct = phase === 'performance' ? 0.22 : 0.25;
  const fatG = Math.round((targetKcal * fatPct) / 9);
  const carbsG = Math.max(0, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4));
  return { fatPct, fatG, carbsG };
}

function buildDayTypes(targetKcal: number, proteinG: number, fatG: number, carbsG: number): NutritionDayType[] {
  const highCarbs = Math.round(carbsG * 1.25);
  const restCarbs = Math.round(carbsG * 0.65);
  return [
    {
      kind: 'high', label: 'Dia de Alta Performance',
      carbsG: highCarbs, proteinG, fatG,
      kcal: proteinG * 4 + fatG * 9 + highCarbs * 4,
      note: 'Treino pesado/pernas ou corrida longa — abastecer performance e recuperação. Carbo concentrado ao redor do treino.',
    },
    {
      kind: 'moderate', label: 'Dia Moderado',
      carbsG, proteinG, fatG,
      kcal: targetKcal,
      note: 'Treino padrão — macros base da fase.',
    },
    {
      kind: 'rest', label: 'Dia de Descanso',
      carbsG: restCarbs, proteinG, fatG,
      kcal: proteinG * 4 + fatG * 9 + restCarbs * 4,
      note: 'Sem treino — proteína mantida elevada, demanda energética reduzida.',
    },
  ];
}

/**
 * Metas VIGENTES quando o atleta ainda não confirmou o novo cálculo (V9): mantém a meta
 * de calorias/água confirmada no perfil e redistribui gordura/carbo com as MESMAS regras
 * do motor. Proteína (g/kg) não depende das kcal e é preservada.
 */
export function withConfirmedTarget(t: NutritionTargets, confirmedKcal: number, confirmedWaterMl: number | null): NutritionTargets {
  // NU-12: a proteína é recalculada contra a meta VIGENTE. Antes ela vinha do
  // cálculo novo e, numa meta vigente baixa, o carboidrato zerava e os macros
  // estouravam a própria meta (1.500 kcal exibidos, 1.698 kcal nos macros).
  const prot = resolveProteinG(confirmedKcal, t.proteinRefWeightKg, t.proteinGPerKg);
  const { fatG, carbsG } = splitMacros(confirmedKcal, prot.proteinG, t.phase);
  const extra = [`Meta vigente: ${confirmedKcal}kcal (confirmada por você). O novo cálculo (${t.targetKcal}kcal) aguarda sua confirmação.`];
  if (prot.capNote) extra.push(prot.capNote);
  const closes = Math.abs((prot.proteinG * 4 + carbsG * 4 + fatG * 9) - confirmedKcal) / confirmedKcal <= 0.05;
  if (!closes) extra.push(`Atenção: os macros não fecham na meta vigente de ${confirmedKcal}kcal — ela é incompatível com a proteína e a gordura mínimas desta fase. Recalcule a meta.`);
  return {
    ...t,
    targetKcal: confirmedKcal,
    goalAdjustmentKcal: confirmedKcal - t.tdeeKcal,
    proteinG: prot.proteinG,
    proteinCapped: prot.capped,
    fatG, carbsG,
    waterMl: confirmedWaterMl ?? t.waterMl,
    dayTypes: buildDayTypes(confirmedKcal, prot.proteinG, fatG, carbsG),
    explanation: [...t.explanation, ...extra],
  };
}

// ── Módulo 7: detecção automática de ajustes ────────────────────────────────
export interface AdjustmentInput {
  phase: NutritionPhase;
  weightTrendKg: number | null;     // variação de peso no período (+ ganho / - perda)
  bfTrendPct: number | null;        // variação de BF (- = perdeu gordura)
  strengthTrendPct: number | null;  // variação de volume/carga (% , + = subiu)
  periodDays: number;
}

export interface NutritionSignal {
  level: 'positivo' | 'info' | 'atencao';
  title: string;
  message: string;
}

export function detectNutritionAdjustments(i: AdjustmentInput): NutritionSignal[] {
  const out: NutritionSignal[] = [];
  const w = i.weightTrendKg;
  const bf = i.bfTrendPct;
  const str = i.strengthTrendPct;

  // Recomposição em curso: peso estável mas BF caiu e/ou força subiu → NÃO ajustar
  if (w != null && Math.abs(w) < 0.6 && ((bf != null && bf < -0.3) || (str != null && str > 3))) {
    out.push({
      level: 'positivo',
      title: 'Recomposição corporal em curso',
      message: 'Peso estável, mas a gordura caiu e/ou a força subiu. Não ajustar calorias — há sinais positivos de recomposição.',
    });
  }

  // Déficit impactando performance: perdendo peso mas força caiu
  if ((i.phase === 'cutting' || i.phase === 'definicao') && w != null && w < -0.4 && str != null && str < -3) {
    out.push({
      level: 'atencao',
      title: 'Déficit pode estar impactando a performance',
      message: 'Você está perdendo peso, mas a força/volume caiu. Considere reduzir o déficit ou aumentar a proteína e o carbo no pré-treino.',
    });
  }

  // Platô real de emagrecimento: peso e BF parados
  if ((i.phase === 'cutting' || i.phase === 'definicao') && w != null && Math.abs(w) < 0.3 &&
      (bf == null || Math.abs(bf) < 0.2) && i.periodDays >= 21) {
    out.push({
      level: 'atencao',
      title: 'Platô de emagrecimento',
      message: `Peso e gordura praticamente parados em ${i.periodDays} dias. Reavaliar aderência ou aplicar um pequeno corte adicional de calorias.`,
    });
  }

  // Bulk ganhando rápido demais
  if ((i.phase === 'lean_bulk' || i.phase === 'hipertrofia') && w != null && i.periodDays >= 14) {
    const perWeek = w / (i.periodDays / 7);
    if (perWeek > 0.6) {
      out.push({
        level: 'atencao',
        title: 'Ganho de peso acelerado',
        message: `Ganhando ~${perWeek.toFixed(1)}kg/semana — acima do ideal para um natural. Reduzir levemente o superávit para limitar acúmulo de gordura.`,
      });
    } else if (perWeek > 0.1 && (str == null || str >= 0)) {
      out.push({
        level: 'positivo',
        title: 'Ganho de massa no ritmo certo',
        message: 'Ganho de peso controlado e força mantida/subindo — manter a estratégia.',
      });
    }
  }

  if (out.length === 0) {
    out.push({
      level: 'info',
      title: 'Sem ajustes necessários',
      message: 'Os dados ainda não indicam necessidade de mudança. Mantenha o plano e registre peso/treino para a análise evoluir.',
    });
  }
  return out;
}

// ── Módulo 11: Nutrition Score ──────────────────────────────────────────────
export interface NutritionScoreInput {
  phase: NutritionPhase;
  weightTrendKg: number | null;
  bfTrendPct: number | null;
  sessionsLast7: number | null;
  plannedPerWeek: number | null;
  loggedDays: number | null;   // dias com registro alimentar no período
  periodDays: number;
}

export interface NutritionScore {
  score: number;          // 0–100
  label: string;          // Excelente / Bom / Regular / Atenção
  breakdown: { label: string; points: number; max: number }[];
}

export function computeNutritionScore(i: NutritionScoreInput): NutritionScore {
  const breakdown: { label: string; points: number; max: number }[] = [];

  // 1) Progresso alinhado ao objetivo (40)
  let progress = 20; // neutro por padrão
  const w = i.weightTrendKg;
  const losing = i.phase === 'cutting' || i.phase === 'definicao';
  const gaining = i.phase === 'lean_bulk' || i.phase === 'hipertrofia';
  if (w != null) {
    if (losing) progress = w < -0.2 ? 40 : w < 0.1 ? 28 : 12;
    else if (gaining) progress = w > 0.1 && w < 1.2 ? 40 : w >= 1.2 ? 26 : 16;
    else progress = Math.abs(w) < 0.6 ? 38 : 22; // recomp/manutenção: estabilidade
  }
  if (i.bfTrendPct != null && i.bfTrendPct < -0.3) progress = Math.min(40, progress + 4);
  breakdown.push({ label: 'Progresso vs objetivo', points: progress, max: 40 });

  // 2) Consistência de treino (30)
  let training = 12;
  if (i.sessionsLast7 != null) {
    const planned = i.plannedPerWeek ?? 3;
    const ratio = planned > 0 ? i.sessionsLast7 / planned : 0;
    training = Math.round(Math.min(1, ratio) * 30);
  }
  breakdown.push({ label: 'Consistência de treino', points: training, max: 30 });

  // 3) Aderência alimentar (30)
  let adherence = 9;
  if (i.loggedDays != null && i.periodDays > 0) {
    adherence = Math.round(Math.min(1, i.loggedDays / i.periodDays) * 30);
  }
  breakdown.push({ label: 'Aderência (registros)', points: adherence, max: 30 });

  const score = Math.max(0, Math.min(100, progress + training + adherence));
  const label = score >= 80 ? 'Excelente' : score >= 60 ? 'Bom' : score >= 40 ? 'Regular' : 'Atenção';
  return { score, label, breakdown };
}
