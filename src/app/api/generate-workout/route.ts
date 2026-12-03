import { detectWeakPoint, type MuscleVolume } from '@/lib/edn/athlete-intelligence-engine';
import { analyzeWorkoutContext } from '@/lib/edn/workout-intelligence-engine';
import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveMeasurement } from "@/lib/athlete-data";
import { collectBodyMeasurements } from "@/lib/athlete-data/athlete-measurements-repo";
import { canonicalWeight } from "@/lib/athlete-data/canonical-weight";
import { isEffectiveSetType } from "@/lib/edn/set-types";
import { classifyPattern } from "@/lib/edn/exercise-rotation-engine";
import { checkSessionDuration, trimToDuration } from "@/lib/edn/session-duration";
import { currentBlock, blockModulation, applyBlockToVolumeTargets, NEUTRAL_MODULATION } from "@/lib/edn/training-block-engine";
import { evaluateExerciseSafety } from "@/lib/edn/physical-condition-engine";
import { buildGenerationIntelligence } from "@/lib/edn/generation-intelligence";
import { orchestrateGenerationV3 } from "@/lib/edn/workout-generation-orchestrator-v3";
import { reorderPlan } from "@/lib/edn/plan-postprocess";
import { deriveResponseProfiles, rowsToIndividualLandmarks } from "@/lib/edn/training-response-derivation";
import { buildGenerationExplanation } from "@/lib/edn/generation-explanation-engine";
import { getDefaultProvider, EDN_SYSTEM_PROMPT } from "@/lib/ai-coach";
import {
  getEffectiveObjective,
  evaluateObjective,
  suggestObjectiveForBodyFat,
  getSexMuscleOrder,
  buildWorkoutRationale,
  type SexType,
  type ExperienceLevel,
} from "@/lib/edn/exercise-selector";

export const runtime = "nodejs";
export const maxDuration = 30;

// ─── Types ────────────────────────────────────────────────────────────────────
export type AIWorkoutDay = {
  dayIndex: number;
  focusLabel: string;
  exercises: Array<{
    exerciseId: string;
    sets: number;
    repsMin: number;
    repsMax: number;
    restSeconds: number;
    notes: string;
  }>;
};

// ─── Módulo 0 — label helpers ────────────────────────────────────────────────
const MUSCLE_PT: Record<string, string> = {
  chest: 'Peito', back: 'Costas', shoulders: 'Ombros', biceps: 'Bíceps',
  triceps: 'Tríceps', legs: 'Pernas', glutes: 'Glúteos', abs: 'Abdômen',
  calves: 'Panturrilha', forearms: 'Antebraço', full_body: 'Corpo Todo',
};
const SLEEP_PT: Record<string, string> = { lt_5h: '<5h', '5_6h': '5-6h', '7_8h': '7-8h', gt_8h: '>8h' };
const STRESS_PT: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto' };
const WORK_PT: Record<string, string> = { sedentary: 'sedentário', moderate: 'moderadamente ativo', active: 'muito ativo' };
const CARDIO_PT: Record<string, string> = { none: 'nenhum', '1_2x': '1-2x/sem', '3_4x': '3-4x/sem', '5x_plus': '5x+/sem' };
const LOCATION_PT: Record<string, string> = { full_gym: 'academia completa', basic_gym: 'academia básica', condo: 'condomínio', home: 'casa', bodyweight: 'apenas peso corporal' };
const YEARS_PT: Record<string, string> = { lt_6m: '<6 meses', '6m_2y': '6m-2anos', '2y_5y': '2-5anos', gt_5y: '>5anos' };
const LIMITATION_PT: Record<string, string> = { shoulder: 'ombro', knee: 'joelho', lower_back: 'lombar', hip: 'quadril', elbow: 'cotovelo', wrist: 'punho' };

// ─── JSON repair (respostas truncadas da IA) ─────────────────────────────────
function repairWorkoutJson(raw: string): any | null {
  try {
    // Remove vírgula final antes de fechar colchete/chave
    let s = raw.replace(/,\s*([\]\}])/g, '$1');
    // Corta um possível objeto de exercício incompleto no final
    const lastComplete = s.lastIndexOf('}');
    if (lastComplete > 0) s = s.slice(0, lastComplete + 1);
    s = s.replace(/,\s*$/, '');
    // Fecha colchetes/chaves abertos na ordem correta usando uma pilha
    const stack: string[] = [];
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inStr) {
        if (c === '\\') i++;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{' || c === '[') stack.push(c);
      else if (c === '}' || c === ']') stack.pop();
    }
    if (inStr) s += '"';
    while (stack.length > 0) {
      const open = stack.pop();
      s += open === '[' ? ']' : '}';
    }
    return JSON.parse(s);
  } catch { return null; }
}

// ─── POST /api/generate-workout ───────────────────────────────────────────────
export async function POST(req: NextRequest) {
  let whyText = "";
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const {
      goal,
      daysPerWeek,
      experienceLevel,
      weightKg,
      heightCm,
      bodyFatPct,
      exercises,
      dayCount,
    } = body;

    const provider = getDefaultProvider();

    // ─── Módulo 0: Fetch FULL anamnese profile + bioimpedance ─────────────────
    const [{ data: profileData }, { data: bioData }] = await Promise.all([
      supabase
        .from('profiles')
        .select(`gender, age, weight_kg, height_cm, main_goal, aesthetic_goal, athlete_sport,
          priority_muscle_1, priority_muscle_2,
          experience_level, training_years, has_periodization_exp, knows_rir,
          has_used_top_set, has_used_back_off, has_used_deload,
          weekly_frequency, session_duration_min, preferred_time,
          training_location, available_equipment,
          sleep_hours, sleep_quality, stress_level, work_type,
          cardio_frequency, cardio_types,
          limitations, limitation_description,
          favorite_exercises, disliked_exercises, forbidden_exercises,
          edn_phase, progression_potential, recommended_complexity, profile_completion_pct`)
        .eq('id', user.id)
        .maybeSingle(),
      supabase
        .from('bioimpedance_data')
        .select('weight_kg,bmi,body_fat_pct,skeletal_muscle_mass_kg,water_pct,visceral_fat_level,basal_metabolic_rate_kcal,protein_pct,bone_mass_kg,body_type,body_score,lean_mass_kg')
        .eq('user_id', user.id)
        .order('measured_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    // ─── Módulo 0: Gate — anamnese mínima de 80% ──────────────────────────────
    const completionPct = profileData?.profile_completion_pct ?? 0;
    if (completionPct < 80) {
      return Response.json({
        error: "profile_incomplete",
        message: `Perfil ${completionPct}% completo. O Coach EDN precisa de pelo menos 80% da anamnese preenchida para prescrever um treino personalizado. Complete seu perfil.`,
        completionPct,
      }, { status: 412 });
    }

    // ─── Resolve sex ──────────────────────────────────────────────────────────
    const gender = profileData?.gender ?? null;
    const sex: SexType | null = gender === 'male' || gender === 'female' ? gender : null;
    // IN-07a: sem objetivo no perfil, o default NÃO é hipertrofia (plano de ganho
    // para quem talvez queira secar). Cai no neutro do normalizador único.
    const mainGoal  = profileData?.main_goal ?? goal ?? '';
    const aestheticGoal = profileData?.aesthetic_goal ?? null;
    const effectiveExperience = profileData?.experience_level ?? experienceLevel ?? 'beginner';

    // ─── Biometrics (peso pela resolução canônica: recência > fonte > confiança,
    //     o MESMO valor que autopilot/athlete-360/Coach usam) ───────────────────
    let canonicalWeightKg: number | null = null;
    try {
      const bodyMeas = await collectBodyMeasurements(supabase, user.id);
      canonicalWeightKg = canonicalWeight(bodyMeas, profileData?.weight_kg ?? null, Date.now()).kg;
    } catch { /* best-effort: cai no fallback abaixo */ }
    const effectiveWeight  = canonicalWeightKg ?? bioData?.weight_kg  ?? profileData?.weight_kg ?? weightKg;
    const effectiveHeight  = profileData?.height_cm ?? heightCm;
    const effectiveBF      = bioData?.body_fat_pct ?? bodyFatPct;
    const effectiveBmi     = bioData?.bmi ?? (effectiveWeight && effectiveHeight ? parseFloat((effectiveWeight / Math.pow(effectiveHeight / 100, 2)).toFixed(1)) : null);
    const muscleMassKg     = bioData?.skeletal_muscle_mass_kg ?? null;

    const biometricCtx = [
      profileData?.age ? `idade=${profileData.age}` : null,
      effectiveWeight ? `peso=${effectiveWeight}kg`  : null,
      effectiveHeight ? `altura=${effectiveHeight}cm` : null,
      effectiveBmi    ? `IMC=${effectiveBmi}`          : null,
      effectiveBF     ? `BF=${effectiveBF}%`           : null,
    ].filter(Boolean).join(' ') || 'n/a';

    const bioCtxParts: string[] = [];
    if (bioData) {
      if (bioData.skeletal_muscle_mass_kg) bioCtxParts.push(`músculo=${bioData.skeletal_muscle_mass_kg}kg`);
      if (bioData.lean_mass_kg)            bioCtxParts.push(`massa_magra=${bioData.lean_mass_kg}kg`);
      if (bioData.water_pct)               bioCtxParts.push(`água=${bioData.water_pct}%`);
      if (bioData.visceral_fat_level)      bioCtxParts.push(`visceral=nível${bioData.visceral_fat_level}`);
      if (bioData.basal_metabolic_rate_kcal) bioCtxParts.push(`TMB=${bioData.basal_metabolic_rate_kcal}kcal`);
      if (bioData.protein_pct)             bioCtxParts.push(`proteína=${bioData.protein_pct}%`);
      if (bioData.body_type)               bioCtxParts.push(`tipo_corpo=${bioData.body_type}`);
    }
    const bioCtx = bioCtxParts.length > 0 ? `\nBioimpedância: ${bioCtxParts.join(' ')}.` : '';

    // ─── V3.2: BF Override + Effective Objective ─────────────────────────────
    // SF-03e: trocar o objetivo do atleta exige TENDÊNCIA. Conta quantas das
    // medições recentes (180 dias) apontam a mesma prioridade que a última —
    // uma leitura isolada de aparelho doméstico não muda o plano, só sugere.
    let bfComparable = 0;
    try {
      const sinceBf = new Date(Date.now() - 180 * 86400000).toISOString();
      const { data: bfRows } = await supabase
        .from('bioimpedance_data')
        .select('body_fat_pct, measured_at')
        .eq('user_id', user.id)
        .not('body_fat_pct', 'is', null)
        .gte('measured_at', sinceBf)
        .order('measured_at', { ascending: false })
        .limit(6);
      const target = suggestObjectiveForBodyFat(sex, effectiveBF ?? null);
      if (target) {
        for (const row of (bfRows ?? []) as { body_fat_pct: number | null }[]) {
          if (suggestObjectiveForBodyFat(sex, row.body_fat_pct ?? null) === target) bfComparable++;
          else break; // a sequência de medições concordantes termina aqui
        }
      }
    } catch { /* sem histórico: fica na sugestão, não troca o objetivo */ }
    const objectiveDecision = evaluateObjective(mainGoal, sex, effectiveBF ?? null, { comparableMeasurements: bfComparable });
    const effectiveObjective = objectiveDecision.effective;
    const bfOverrideApplied  = objectiveDecision.suggested !== null && !objectiveDecision.requiresConfirmation;

    // ─── V8: Weak Point Engine — músculo atrasado pelo histórico (60d) ────────
    let weakPointStr = '';
    let weakMuscle: string | null = null;
    try {
      const since = new Date(Date.now() - 60 * 86400000).toISOString();
      const { data: wpSets } = await supabase
        .from('session_sets')
        // TR-35: set_type entra na conta. O ponto fraco era tonelagem com
        // aquecimento dentro: mudar o nº de aquecimentos de um exercício mudava
        // qual músculo "estava atrasado".
        .select('weight_kg, reps_done, set_type, completed, session:workout_sessions!inner(started_at, user_id), exercise:exercises(muscle_group)')
        .eq('session.user_id', user.id)
        .gte('session.started_at', since);
      const acc: Record<string, { recent: number; prior: number; days: Set<string> }> = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const row of (wpSets ?? []) as any[]) {
        if (row.completed === false) continue;
        if (!isEffectiveSetType(row.set_type)) continue;
        const mg = row.exercise?.muscle_group; const st = row.session?.started_at;
        if (!mg || !st) continue;
        const vol = (row.weight_kg ?? 0) * (row.reps_done ?? 0);
        const recent = new Date(st).getTime() >= Date.now() - 30 * 86400000;
        if (!acc[mg]) acc[mg] = { recent: 0, prior: 0, days: new Set() };
        if (recent) { acc[mg].recent += vol; acc[mg].days.add(st.slice(0, 10)); } else acc[mg].prior += vol;
      }
      const muscles: MuscleVolume[] = Object.entries(acc).map(([muscle, v]) => ({ muscle, recentVolume: Math.round(v.recent), priorVolume: Math.round(v.prior), sessions: v.days.size }));
      const wp = detectWeakPoint(muscles);
      if (wp.recommendation && wp.weakest) {
        weakMuscle = wp.weakest.muscle;
        weakPointStr = `\nPONTO FRACO (histórico 60d): ${wp.weakest.muscle} evoluiu ${wp.weakest.evolutionPct}% (atrasado). ESPECIALIZE este grupo: +1 frequência na semana, exercícios novos/variados e maior volume efetivo para ele.`;
      }
    } catch { /* sem histórico suficiente — segue sem weak point */ }

    // ─── V8.1: Diretrizes do Workout Intelligence Engine (determinístico) ─────
    const guidelines = analyzeWorkoutContext({
      sex, age: profileData?.age ?? null, bodyFatPct: effectiveBF ?? null, goal: effectiveObjective,
      experience: effectiveExperience, weeklyVolumeKg: null, volumeTrendPct: null, weakMuscle,
      recoveryCategory: 'good', equipment: profileData?.available_equipment ?? null, limitations: profileData?.limitations ?? null,
    });
    const sportMap: Record<string, string> = { corrida_recreativa: 'corrida recreativa', meia_maratona: 'meia maratona', maratona: 'maratona', triathlon: 'triathlon', ciclismo: 'ciclismo', natacao: 'natação', futebol: 'futebol', artes_marciais: 'artes marciais', cross_training: 'cross training' };
    const athleteSport = (profileData as any)?.athlete_sport ?? null;
    const sportStr = athleteSport && athleteSport !== 'musculacao' && sportMap[athleteSport]
      ? `\nMODALIDADE: o atleta também pratica ${sportMap[athleteSport]} — equilibre o volume de musculação para não prejudicar a recuperação do esporte (priorize força e prevenção; evite excesso de volume em pernas perto de treinos longos).`
      : '';
    const guidelinesStr = `\nDIRETRIZES EDN (motor): ${guidelines.emphasis}. Reps ${guidelines.repRange}, descanso ${guidelines.restSeconds}. ${guidelines.volumeNote}${guidelines.priorities.length ? ` Priorizar: ${guidelines.priorities.join('; ')}.` : ''}${guidelines.cautions.length ? ` Cuidados: ${guidelines.cautions.join('; ')}.` : ''}`;

    // ─── V3.2: Sex-based muscle group priority string ─────────────────────────
    const muscleOrder = sex ? getSexMuscleOrder(sex, aestheticGoal ?? undefined) : null;
    const sexRuleStr = muscleOrder
      ? `\nPrioridade muscular (${sex === 'male' ? 'Masculino' : 'Feminino'}${aestheticGoal ? ` · Foco: ${aestheticGoal}` : ''}): ${muscleOrder.slice(0, 6).join(' > ')}.`
      : '';

    // ─── V3.2: Sex-specific exercise rules ───────────────────────────────────
    const sexExerciseRules: string[] = [];
    if (sex === 'female') {
      sexExerciseRules.push('feminino=priorizar Hip Thrust, Agachamento Búlgaro, Terra Romeno, Leg Press, Abdutora, Coice para glúteos e posteriores');
      sexExerciseRules.push('feminino=evitar dependência de cardio; usar musculação progressiva para emagrecimento');
    } else if (sex === 'male') {
      sexExerciseRules.push('masculino=maior volume em Supinos, Remadas, Barras Fixas, Desenvolvimentos para shape em V');
      sexExerciseRules.push('masculino=incluir pelo menos 1 exercício heavy compound por sessão (barbell)');
    }
    const sexRulesStr = sexExerciseRules.length > 0 ? `\nRegras por sexo: ${sexExerciseRules.join('; ')}.` : '';

    // ─── V3.2: Aesthetic goal rules ───────────────────────────────────────────
    const aestheticRuleStr = aestheticGoal
      ? `\nObjetivo estético declarado: ${aestheticGoal} — concentre 40% do volume neste grupo muscular.`
      : '';

    // ─── V3.2: BF override rule ───────────────────────────────────────────────
    const OBJ_PT: Record<string, string> = { recomp: 'recomposição', weight_loss: 'emagrecimento', hypertrophy: 'hipertrofia', strength: 'força', definition: 'definição' };
    const bfOverrideStr = bfOverrideApplied
      ? `\nBF override: usuário declarou ${mainGoal} mas BF=${effectiveBF}% (${bfComparable} medições concordantes) indica ${OBJ_PT[effectiveObjective] ?? effectiveObjective} — priorize multiarticulares metabólicos + menor descanso (45-60s).`
      : objectiveDecision.requiresConfirmation
        // SF-03e: uma medição só não troca o plano. A IA fica sabendo, para
        // poder comentar, mas o treino continua no objetivo declarado.
        ? `\nBF=${effectiveBF}% sugeriria ${OBJ_PT[objectiveDecision.suggested!] ?? objectiveDecision.suggested}, mas é uma medição isolada: MANTENHA o objetivo declarado (${mainGoal}) e, se couber, sugira repetir a bioimpedância para confirmar.`
        : '';

    // ─── Módulo 0 BLOCO 3: Prioridades musculares ─────────────────────────────
    const priorities = [profileData?.priority_muscle_1, profileData?.priority_muscle_2].filter(Boolean) as string[];
    const prioritiesStr = priorities.length > 0
      ? `\nPRIORIDADES MUSCULARES do atleta: ${priorities.map((m, i) => `${i + 1}º ${MUSCLE_PT[m] ?? m}`).join(', ')} — estes grupos recebem MAIOR frequência (2x/sem se possível), MAIOR volume (+30%) e prioridade na progressão. Posicione-os no início das sessões.`
      : '';

    // ─── Módulo 0 BLOCO 4: Experiência real ───────────────────────────────────
    const expParts: string[] = [];
    if (profileData?.training_years) expParts.push(`tempo_treino=${YEARS_PT[profileData.training_years] ?? profileData.training_years}`);
    if (profileData?.has_periodization_exp != null) expParts.push(`periodização=${profileData.has_periodization_exp ? 'sim' : 'não'}`);
    if (profileData?.knows_rir != null) expParts.push(`conhece_RIR=${profileData.knows_rir ? 'sim' : 'não'}`);
    if (profileData?.has_used_top_set) expParts.push('já_usou_top_set');
    if (profileData?.has_used_back_off) expParts.push('já_usou_back_off');
    if (profileData?.has_used_deload) expParts.push('já_usou_deload');
    const knowsRir = profileData?.knows_rir ?? false;
    const expStr = expParts.length > 0
      ? `\nExperiência real: ${expParts.join(' ')}.${!knowsRir ? ' Atleta NÃO conhece RIR — escreva notes em linguagem simples ("pare 2-3 reps antes da falha") em vez de "RIR 2-3".' : ''}`
      : '';

    // ─── Módulo 0 BLOCO 5: Disponibilidade (tempo de sessão) ──────────────────
    const sessionMin = profileData?.session_duration_min ?? null;
    let maxExPerDay: number | null = null;
    if (sessionMin) {
      maxExPerDay = sessionMin <= 30 ? 4 : sessionMin <= 45 ? 5 : sessionMin <= 60 ? 6 : sessionMin <= 75 ? 7 : 8;
    }
    const availabilityStr = sessionMin
      ? `\nDisponibilidade: ${sessionMin}min/sessão${profileData?.preferred_time ? ` (${profileData.preferred_time === 'morning' ? 'manhã' : profileData.preferred_time === 'afternoon' ? 'tarde' : 'noite'})` : ''} — MÁXIMO ${maxExPerDay} exercícios/dia para caber no tempo. ${sessionMin <= 45 ? 'Priorize compostos e considere bi-sets nos isolados.' : ''}`
      : '';

    // ─── Módulo 0 BLOCO 6: Estrutura disponível ───────────────────────────────
    const equipment = (profileData?.available_equipment as string[] | null) ?? [];
    const structureStr = profileData?.training_location || equipment.length > 0
      ? `\nEstrutura: local=${LOCATION_PT[profileData?.training_location ?? ''] ?? 'n/a'}${equipment.length > 0 ? ` equipamentos=[${equipment.join(',')}]` : ''} — use APENAS exercícios compatíveis com os equipamentos disponíveis.`
      : '';

    // ─── Módulo 0 BLOCO 7: Recovery profile ───────────────────────────────────
    const recoveryParts: string[] = [];
    if (profileData?.sleep_hours) recoveryParts.push(`sono=${SLEEP_PT[profileData.sleep_hours] ?? profileData.sleep_hours}`);
    if (profileData?.sleep_quality) recoveryParts.push(`qualidade_sono=${profileData.sleep_quality}`);
    if (profileData?.stress_level) recoveryParts.push(`estresse=${STRESS_PT[profileData.stress_level] ?? profileData.stress_level}`);
    if (profileData?.work_type) recoveryParts.push(`trabalho=${WORK_PT[profileData.work_type] ?? profileData.work_type}`);
    const poorRecovery = profileData?.sleep_hours === 'lt_5h' || profileData?.stress_level === 'high' || profileData?.sleep_quality === 'poor';
    const recoveryStr = recoveryParts.length > 0
      ? `\nRecovery profile: ${recoveryParts.join(' ')}.${poorRecovery ? ' RECUPERAÇÃO COMPROMETIDA — reduza volume total em ~20%, evite falha concêntrica, aumente descanso entre séries e distribua grupos grandes em dias não consecutivos.' : ''}`
      : '';

    // ─── Módulo 0 BLOCO 8: Cardio atual ──────────────────────────────────────
    const cardioTypes = (profileData?.cardio_types as string[] | null) ?? [];
    const cardioStr = profileData?.cardio_frequency
      ? `\nCardio atual: ${CARDIO_PT[profileData.cardio_frequency] ?? profileData.cardio_frequency}${cardioTypes.length > 0 ? ` (${cardioTypes.join(',')})` : ''} — considere a fadiga sistêmica do cardio ao distribuir volume de pernas.`
      : '';

    // ─── Módulo 0 BLOCO 9: Limitações ────────────────────────────────────────
    const limitations = (profileData?.limitations as string[] | null) ?? [];
    const limitationStr = limitations.length > 0 || profileData?.limitation_description
      ? `\nLIMITAÇÕES FÍSICAS: ${limitations.map((l) => LIMITATION_PT[l] ?? l).join(', ') || 'ver descrição'}${profileData?.limitation_description ? ` — "${profileData.limitation_description}"` : ''}. EVITE exercícios que sobrecarreguem essas articulações; prefira máquinas/variações seguras e anote alternativas nas notes.`
      : '';

    // ─── Módulo 0 BLOCO 10: Preferências (proibidos filtrados do catálogo) ────
    const forbiddenIds = new Set(((profileData?.forbidden_exercises as string[] | null) ?? []));
    const dislikedIds = new Set(((profileData?.disliked_exercises as string[] | null) ?? []));
    const favoriteIds = new Set(((profileData?.favorite_exercises as string[] | null) ?? []));
    const allowedExercises = (exercises as any[]).filter((ex: any) => !forbiddenIds.has(ex.id));

    // ─── Physical Condition & Training Safety Engine ──────────────────────────
    // Exercícios em conflito EXPLÍCITO com condições confirmadas nunca chegam à IA.
    const { data: pcRows } = await supabase.from('physical_conditions')
      .select('id, body_region, side, status, restricted_movements, user_confirmed, active')
      .eq('user_id', user.id).eq('active', true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conditions = ((pcRows ?? []) as any[]).map((c) => ({
      id: c.id, conditionType: 'injury' as const, bodyRegion: c.body_region, side: c.side, status: c.status,
      restrictedMovements: c.restricted_movements ?? [], userConfirmed: c.user_confirmed === true,
    }));
    let conditionStr = '';
    let safeExercises = allowedExercises;
    const blockedForSafety: string[] = [];
    if (conditions.length) {
      const blocked = blockedForSafety;
      const caution: string[] = [];
      safeExercises = allowedExercises.filter((ex: any) => {
        const r = evaluateExerciseSafety({ name: ex.name, muscle_group: ex.muscle_group }, conditions);
        if (r.status === 'restricted') { blocked.push(ex.name); return false; }
        if (r.status === 'caution') caution.push(ex.name);
        return true;
      });
      conditionStr = `
CONDIÇÕES FÍSICAS (adaptar treino): ${conditions.map((c) => `${c.bodyRegion}/${c.status}`).join(', ')}. ` +
        (blocked.length ? `Exercícios BLOQUEADOS por conflito (já removidos do catálogo): ${blocked.slice(0, 12).join(', ')}. ` : '') +
        (caution.length ? `Usar com CAUTELA (só se necessário, priorize alternativas): ${caution.slice(0, 10).join(', ')}. ` : '') +
        'Nunca prescreva exercícios que sobrecarreguem as regiões em recuperação/reabilitação.';
    }
    const favoriteNames = safeExercises.filter((ex: any) => favoriteIds.has(ex.id)).map((ex: any) => ex.name);
    const dislikedNames = safeExercises.filter((ex: any) => dislikedIds.has(ex.id)).map((ex: any) => ex.name);
    const preferencesStr = (favoriteNames.length > 0 || dislikedNames.length > 0)
      ? `\nPreferências: ${favoriteNames.length > 0 ? `FAVORITOS (incluir quando coerente): ${favoriteNames.slice(0, 8).join(', ')}. ` : ''}${dislikedNames.length > 0 ? `NÃO GOSTA (usar somente se não houver alternativa): ${dislikedNames.slice(0, 8).join(', ')}.` : ''}`
      : '';

    // ─── Módulo 0 BLOCO 11: Avaliação automática EDN ──────────────────────────
    const ednEvalStr = profileData?.edn_phase
      ? `\nAvaliação EDN: fase=${profileData.edn_phase} potencial_progressão=${profileData.progression_potential ?? 'n/a'}/100 complexidade_recomendada=${profileData.recommended_complexity ?? 'n/a'} — alinhe a estrutura do plano a esta fase.`
      : '';

    // ─── EDN bioimpedance-specific rules ──────────────────────────────────────
    const bioRules: string[] = [];
    if (bioData?.visceral_fat_level && bioData.visceral_fat_level >= 10)
      bioRules.push('gordura_visceral≥10=priorizar compostos metabólicos e volume moderado');
    if (effectiveBmi && effectiveBmi >= 28)
      bioRules.push('IMC≥28=preferir máquinas nos membros inferiores, reduzir impacto articular');
    if (effectiveBF && effectiveBF >= 28)
      bioRules.push('BF≥28%=adicionar exercícios multiarticulares de maior gasto calórico');
    if (bioData?.water_pct && bioData.water_pct < 50)
      bioRules.push('hidratação_baixa=evitar altíssima intensidade, preferir volume moderado');
    if (bioData?.protein_pct && bioData.protein_pct < 17)
      bioRules.push('proteína_baixa=anotar nas notes que o usuário precisa aumentar ingestão proteica');
    const bioRulesStr = bioRules.length > 0 ? `\nRegras extras (bioimpedância): ${bioRules.join('; ')}.` : '';

    const goalMap: Record<string, string> = {
      fat_loss: 'Emagrecimento', weight_loss: 'Emagrecimento',
      hypertrophy: 'Hipertrofia', recomposition: 'Recomposição Corporal',
      performance: 'Performance', definition: 'Definição', strength: 'Força',
    };
    const levelMap: Record<string, string> = {
      beginner: 'Iniciante', intermediate: 'Intermediário', advanced: 'Avançado',
    };
    const objMap: Record<string, string> = {
      hypertrophy: 'Hipertrofia', weight_loss: 'Emagrecimento', definition: 'Definição',
      strength: 'Força', recomp: 'Recomposição', running: 'Performance', health: 'Saúde',
    };

    const levelRulesMap: Record<string, string> = {
      beginner:     'Iniciante: sem[ADV]; 3séries; RIR 3-4; 4-5ex/dia; descanso+30s; notes="foco na técnica"',
      intermediate: 'Intermediário: [ADV]opcionais; 4séries; RIR 2-3; 5-6ex/dia; notes="RIR atual"',
      advanced:     'Avançado(atleta natural profissional): todos[ADV] prioritários; compostos=TopSet+2BackOffs(−10%carga)=5-6séries totais; isolados=4-5séries; RIR 0-2; 6-8ex/dia; descanso compostos=120-180s; descanso isolados=60-90s; notes="Top Set RIR[n] + 2 Back-offs −10%"',
    };
    // Módulo 0: recommended_complexity da avaliação EDN sobrepõe o nível declarado
    const complexityToLevel: Record<string, string> = { basic: 'beginner', intermediate: 'intermediate', advanced: 'advanced' };
    const effectiveLevelKey = profileData?.recommended_complexity
      ? complexityToLevel[profileData.recommended_complexity] ?? effectiveExperience
      : effectiveExperience;
    const levelRule = levelRulesMap[effectiveLevelKey] ?? levelRulesMap['beginner'];

    // ─── V3.2: Build "Por que este treino?" rationale (pure logic, always works) ─
    whyText = buildWorkoutRationale({
      sex,
      mainGoal,
      aestheticGoal,
      experience: (effectiveLevelKey ?? 'beginner') as ExperienceLevel,
      bodyFatPct: effectiveBF ?? null,
      muscleMassKg,
      daysPerWeek,
      effectiveObjective,
    });

    // ─── Exercise catalog (já sem os PROIBIDOS — nunca sugeridos) ──────────────
    const exerciseCatalog = safeExercises
      .map((ex: any) => `${ex.id}|${ex.name}${ex.difficulty === 'advanced' ? '[ADV]' : ''}`)
      .join('\n');

    // ─── GERAÇÃO v2: inteligência longitudinal (aditivo, guardado) ────────────
    // Motores determinísticos (Etapas 1-5) rankeiam candidatos JÁ seguros e
    // definem volume/frequência/rotação. A IA apenas ORGANIZA com base nisto.
    let genV2Block = '';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let genV2: any = null;
    try {
      const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
      const { data: histSets } = await supabase
        .from('session_sets')
        // TR-06: set_type entra no SELECT. Sem ele, is_working_set ficava
        // undefined e o snapshot contava aquecimento e feeder como volume — o
        // histórico saía ~2x maior e o gerador recebia "acima do MRV" de um
        // atleta que estava na faixa.
        .select('exercise_id, weight_kg, reps_done, rir, set_type, completed, session:workout_sessions!inner(started_at, user_id), exercise:exercises(name, muscle_group)')
        .eq('session.user_id', user.id)
        .gte('session.started_at', since90);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const snapSets = ((histSets ?? []) as any[])
        .filter((r) => r.completed !== false && r.exercise && r.session)
        .map((r) => ({
          exercise_id: r.exercise_id,
          exercise_name: r.exercise?.name ?? r.exercise_id,
          muscle_group: r.exercise?.muscle_group ?? 'full_body',
          performed_at: r.session?.started_at,
          weight_kg: r.weight_kg ?? null,
          reps: r.reps_done ?? null,
          rir: r.rir ?? null,
          is_working_set: isEffectiveSetType(r.set_type),
        }));
      // Read path: landmarks individuais persistidos (resposta ao volume aprendida)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let individualLandmarks: Record<string, { mev: number; mav: number; mrv: number }> = {};
      try {
        const { data: trp } = await supabase.from('training_response_profiles')
          .select('muscle_group, estimated_mev, estimated_mav, estimated_mrv, confidence_score')
          .eq('user_id', user.id);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        individualLandmarks = rowsToIndividualLandmarks((trp ?? []) as any[]);
      } catch { /* usa landmarks populacionais */ }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const candidates = (safeExercises as any[]).map((ex) => ({
        id: ex.id, name: ex.name, muscle_group: ex.muscle_group, equipment: ex.equipment ?? 'machine',
        difficulty: ex.difficulty ?? 'intermediate', is_compound: ex.is_compound ?? undefined,
        objective_tags: ex.objective_tags ?? undefined,
      }));
      genV2 = buildGenerationIntelligence({
        profile: {
          sex: (sex ?? 'male') as 'male' | 'female',
          experience: (effectiveLevelKey ?? 'beginner') as 'beginner' | 'intermediate' | 'advanced',
          objective: effectiveObjective,
          aesthetic_goal: aestheticGoal,
          days_per_week: daysPerWeek ?? dayCount,
          available_equipment: profileData?.available_equipment ?? undefined,
        },
        sets: snapSets,
        candidates,
        // TR-12: a prioridade declarada passa a mudar o ALVO de volume, não só o
        // texto do prompt.
        declaredPriorities: [profileData?.priority_muscle_1, profileData?.priority_muscle_2].filter((x): x is string => !!x),
        weakPoints: weakMuscle ? [weakMuscle] : [],
        recovery: 'good',
        likedIds: [...favoriteIds] as string[],
        dislikedIds: [...dislikedIds] as string[],
        individualLandmarks,
      });
      genV2Block = genV2.promptBlock;

      // Write path (fire-and-forget): deriva e persiste o response profile por mês
      try {
        const baseLm: Record<string, { mev: number; mav: number; mrv: number }> = {};
        for (const v of (genV2.volumePlan ?? [])) baseLm[v.muscle_group] = v.landmarks;
        // observações mensais por grupo (weekly_sets + desfecho top-set vs mês anterior)
        const byMuscleMonth = new Map<string, Map<string, { sets: number; top: number }>>();
        for (const r of snapSets) {
          const mg = r.muscle_group; const month = String(r.performed_at).slice(0, 7);
          const w = r.weight_kg ?? 0;
          const mm = byMuscleMonth.get(mg) ?? new Map();
          const cell = mm.get(month) ?? { sets: 0, top: 0 };
          cell.sets += 1; if (w > cell.top) cell.top = w;
          mm.set(month, cell); byMuscleMonth.set(mg, mm);
        }
        const blocks: { muscle_group: string; weekly_sets: number; outcome: 'progressed' | 'maintained' | 'regressed'; recovery_ok: boolean }[] = [];
        for (const [mg, mm] of byMuscleMonth) {
          const months = [...mm.entries()].sort((a, b) => a[0].localeCompare(b[0]));
          for (let k = 1; k < months.length; k++) {
            const cur = months[k][1]; const prev = months[k - 1][1];
            const outcome = cur.top > prev.top ? 'progressed' : cur.top < prev.top ? 'regressed' : 'maintained';
            blocks.push({ muscle_group: mg, weekly_sets: Math.round((cur.sets / 4.3) * 10) / 10, outcome, recovery_ok: true });
          }
        }
        if (blocks.length) {
          const rows = deriveResponseProfiles({ baseLandmarks: baseLm, blocks }).map((r) => ({
            user_id: user.id, muscle_group: r.muscle_group,
            estimated_mev: r.estimated_mev, estimated_mav: r.estimated_mav, estimated_mrv: r.estimated_mrv,
            volume_response: r.volume_response, confidence_score: r.confidence_score, observations: r.observations,
            last_updated: new Date().toISOString(),
          }));
          if (rows.length) await supabase.from('training_response_profiles').upsert(rows, { onConflict: 'user_id,muscle_group' });
        }
      } catch { /* persistência aditiva; nunca bloqueia a geração */ }
    } catch { /* aditivo: se falhar, gera como antes (sem inteligência v2) */ }

    // ─── GERAÇÃO v3: orquestrador (prioridade+orçamento+equilíbrio+validação) ──
    let genV3Block = '';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let genV3: any = null;
    try {
      if (genV2 && Array.isArray(genV2.volumePlan)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vol = genV2.volumePlan as any[];
        const volumeTargets: Record<string, number> = {};
        const minFloor: Record<string, number> = {};
        for (const v of vol) { volumeTargets[v.muscle_group] = v.target_weekly_sets; minFloor[v.muscle_group] = v.landmarks?.mev ?? 8; }
        // TR-27: o BLOCO de periodização modula o alvo de volume e o piso de RIR.
        // A fase era deduzida do calendário e só exibida — mudar de fase não
        // mudava nada do que o atleta recebia.
        let blockMod = NEUTRAL_MODULATION;
        try {
          const { data: blocks } = await supabase
            .from('training_blocks')
            .select('id, phase, started_on, weeks, focus_muscles, volume_factor, target_rir_min')
            .eq('user_id', user.id)
            .order('started_on', { ascending: false })
            .limit(6);
          const mapped = ((blocks ?? []) as any[]).map((b) => ({
            id: b.id, phase: b.phase, startedOn: String(b.started_on).slice(0, 10), weeks: b.weeks ?? 4,
            focusMuscles: b.focus_muscles ?? null, volumeFactor: b.volume_factor ?? null, targetRirMin: b.target_rir_min ?? null,
          }));
          blockMod = blockModulation(currentBlock(mapped, Date.now()), Date.now());
        } catch { /* sem bloco: segue o padrão do nível */ }
        const volumeTargetsBlock = applyBlockToVolumeTargets(volumeTargets, blockMod, minFloor);
        for (const k of Object.keys(volumeTargets)) volumeTargets[k] = volumeTargetsBlock[k] ?? volumeTargets[k];
        const declaredPriorities: string[] = [profileData?.priority_muscle_1, profileData?.priority_muscle_2].filter((x): x is string => !!x);
        const prioritySet = new Set<string>([...declaredPriorities, ...(weakMuscle ? [weakMuscle] : [])]);
        const exp = (effectiveLevelKey ?? 'beginner') as 'beginner' | 'intermediate' | 'advanced';
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const priorities = [...prioritySet].map((mg) => ({
          muscle_group: mg,
          userDeclared: declaredPriorities.includes(mg),
          isWeakPoint: mg === weakMuscle,
          aestheticGoalMatch: false,
          historicalResponse: null,
          stagnant: (genV2.stagnation?.stagnated ?? false),
          recoveryCapacity: 0.6, timeAvailability: 0.7, fatigue: 0.4,
          cardioLoad: Math.min(1, (Number(profileData?.cardio_frequency ?? 0)) / 5),
        }));
        const budget = {
          recoveryScore: null, hrvTrendPerWeek: null,
          sleepHours: profileData?.sleep_hours != null ? Number(profileData.sleep_hours) : null,
          acwr: null, recentWeeklySets: null,
          avgRir: null, sessionDurationMin: profileData?.session_duration_min != null ? Number(profileData.session_duration_min) : null,
          weeklyFrequency: daysPerWeek ?? dayCount,
          cardioSessionsPerWeek: Number(profileData?.cardio_frequency ?? 0),
          experience: exp,
          priorVolumeResponsePositive: null,
        };
        genV3 = orchestrateGenerationV3({
          objective: (effectiveObjective as 'strength' | 'hypertrophy' | 'weight_loss' | 'definition' | 'recomp' | 'running' | 'health'),
          experience: exp,
          priorities,
          budget,
          volumeTargets, minFloor,
          plannedForVolume: [],
          plannedPatterns: [],
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          safeExerciseIds: (safeExercises as any[]).map((e) => e.id),
          forbiddenIds: [...forbiddenIds] as string[],
          restrictedIds: [],
        });
        genV3Block = genV3.promptBlock;
        // TR-27: a fase entra no prompt com o que ela MUDA, não como rótulo.
        if (!blockMod.expired) {
          genV3Block += `
• Bloco de periodização: ${blockMod.note} RIR alvo nunca abaixo de ${blockMod.targetRirMin}${blockMod.focusMuscles.length ? `; foco em ${blockMod.focusMuscles.join(', ')}` : ''}.`;
        }
      }
    } catch { /* aditivo: fallback silencioso */ }

    // ─── Feedback loop: hint da última classificação de bloco (plan-response) ──
    let planResponseHint = '';
    try {
      const { data: lastPR } = await supabase.from('athlete_decisions')
        .select('decision, inputs, created_at').eq('user_id', user.id).eq('engine', 'plan-response')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pr = lastPR as any;
      if (pr?.decision) {
        const map: Record<string, string> = {
          HIGHLY_EFFECTIVE: 'Bloco anterior MUITO efetivo — manter estrutura e progredir; preservar exercícios que deram resultado.',
          EFFECTIVE: 'Bloco anterior efetivo — pequenos ajustes, sem revisão ampla.',
          NEUTRAL: 'Bloco anterior com resposta morna — investigar recuperação/aderência antes de aumentar volume.',
          INEFFECTIVE: 'Bloco anterior de baixa resposta — revisar seleção de exercícios, volume e aderência.',
          EXCESSIVE_FATIGUE: 'Bloco anterior gerou fadiga excessiva — reduzir volume/frequência e priorizar recuperação (considerar deload).',
        };
        const hint = map[pr.decision as string];
        if (hint) planResponseHint = `\nRESPOSTA DO BLOCO ANTERIOR: ${hint}`;
      }
    } catch { /* aditivo */ }

    // ─── Laço cardio→treino: sinal de fadiga por região (persistido) ─────────
    let fatigueHint = '';
    try {
      const { data: fat } = await supabase.from('activity_fatigue_signals')
        .select('lower_body_fatigue, upper_body_fatigue, central_fatigue, dominant_region, as_of_date')
        .eq('user_id', user.id).gte('as_of_date', new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10))
        .order('as_of_date', { ascending: false }).limit(1).maybeSingle();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const f = fat as any;
      if (f) {
        const notes: string[] = [];
        if ((f.lower_body_fatigue ?? 0) >= 55) notes.push('FADIGA de membros inferiores ALTA por atividade recente — reduzir volume de pernas/glúteos/posterior hoje e evitar agachamento/leg press pesados; priorizar superiores ou trabalho leve de pernas.');
        // Fase 2 (10 §2): superiores e pegada também entram (luta, natação, escalada) — compostos mantidos
        if ((f.upper_body_fatigue ?? 0) >= 55) notes.push('Fadiga de membros superiores ALTA por atividade recente — RIR +1 em puxadas/desenvolvimento e volume de superiores −15 %; manter os compostos.');
        if ((f.central_fatigue ?? 0) >= 60) notes.push('Fadiga central alta — conter intensidade geral (RIR mais alto).');
        try {
          const { data: ext } = await supabase.from('activity_fatigue_signals').select(`${['grip_fatigue', 'confidence'].join(', ')}`).eq('user_id', user.id).eq('as_of_date', f.as_of_date).maybeSingle();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const e = ext as any;
          if (e?.confidence === 'low') notes.length = 0; // BLOCO 15: sem intensidade conhecida, não reduzir treino pelo nome
          else if ((e?.grip_fatigue ?? 0) >= 55) notes.push('Pegada fatigada por atividade recente — preferir remada/puxada em máquina ou com straps hoje.');
        } catch { /* migração da Fase 2 pendente */ }
        if (notes.length) fatigueHint = `\nSINAL DE FADIGA (cardio→treino): ${notes.join(' ')}`;
      }
    } catch { /* aditivo */ }

    // ─── Prompt ───────────────────────────────────────────────────────────────
    const userPrompt = `Nível: ${levelRule}
Crie plano EDN considerando o CONTEXTO COMPLETO do atleta (anamnese ${completionPct}% completa), como um treinador profissional em avaliação presencial. Perfil: ${goalMap[effectiveObjective] ?? objMap[effectiveObjective] ?? mainGoal}, ${daysPerWeek}dias/sem, ${levelMap[effectiveLevelKey] ?? effectiveLevelKey}, ${biometricCtx}.${bioCtx}${sexRuleStr}${sexRulesStr}${aestheticRuleStr}${bfOverrideStr}${prioritiesStr}${weakPointStr}${guidelinesStr}${sportStr}${expStr}${availabilityStr}${structureStr}${recoveryStr}${cardioStr}${limitationStr}${conditionStr}${preferencesStr}${ednEvalStr}${genV2Block}${genV3Block}${planResponseHint}${fatigueHint}

Regras base: iniciante=sem[ADV]; definição/emagrecimento=12-20rep,45-75s,3-4s; hipertrofia=8-15rep,75-90s,3-4s; força=4-8rep,120-180s,4-5s; compostos antes isolados; ${dayCount} dias equilibrados; ${maxExPerDay ? `máx ${maxExPerDay}ex/dia` : '4-7ex/dia'}.${bioRulesStr}

IDs disponíveis (id|nome, [ADV]=avançado):
${exerciseCatalog}
JSON puro (sem markdown): {"days":[{"dayIndex":0,"focusLabel":"Peito+Tríceps","exercises":[{"exerciseId":"ID","sets":4,"repsMin":10,"repsMax":15,"restSeconds":75,"notes":"RIR 2"}]}]}
Mantenha as notes com no máximo 6 palavras. ${dayCount} dias (dayIndex 0-${dayCount - 1}). APENAS JSON.`;

    // ─── AI call ──────────────────────────────────────────────────────────────
    let fullText = "";
    for await (const chunk of provider.stream({
      messages: [{ role: "user", content: userPrompt }],
      systemPrompt: EDN_SYSTEM_PROMPT,
      maxTokens: 4000, // 2000 truncava o JSON em planos de 4+ dias
    })) {
      if (chunk.text) fullText += chunk.text;
    }

    // ─── Parse JSON (com limpeza de fences e reparo de truncamento) ───────────
    let cleaned = fullText.replace(/```json\n?|\n?```/g, '').trim();
    const jsonStart = cleaned.indexOf('{');
    if (jsonStart < 0) {
      return Response.json({ error: "AI não retornou JSON válido", raw: fullText.slice(0, 200) }, { status: 422 });
    }
    cleaned = cleaned.slice(jsonStart);

    let parsed: any = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = repairWorkoutJson(cleaned);
    }

    if (!parsed?.days || !Array.isArray(parsed.days)) {
      return Response.json({ days: [], whyText, aiError: true, error: "Estrutura JSON inválida" }, { status: 200 });
    }

    // Validar IDs + garantir que PROIBIDOS jamais entrem no plano
    const validIds = new Set(safeExercises.map((ex: any) => ex.id));
    for (const day of parsed.days) {
      day.exercises = (day.exercises ?? []).filter((ex: any) => validIds.has(ex.exerciseId) && !forbiddenIds.has(ex.exerciseId));
    }

    // ─── Isométricos: prescrever por TEMPO (segundos), nunca por reps ──────────
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const allIds = [...new Set(parsed.days.flatMap((d: any) => (d.exercises ?? []).map((e: any) => e.exerciseId)))];
      if (allIds.length) {
        const { data: isoRows } = await supabase.from('exercises').select('id').eq('is_isometric', true).in('id', allIds as string[]);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const isoSet = new Set((isoRows ?? []).map((r: any) => r.id));
        for (const day of parsed.days) {
          for (const ex of (day.exercises ?? [])) {
            if (isoSet.has(ex.exerciseId)) { ex.repsMin = 30; ex.repsMax = 60; ex.notes = 'Sustentar 30-60s, técnica limpa'; }
          }
        }
      }
    } catch { /* não-fatal */ }

    // ─── GERAÇÃO v3: reordenação determinística pós-IA (segurança→prioridade→composto→técnica→fadiga) ──
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const metaById: Record<string, any> = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const ex of (safeExercises as any[])) metaById[ex.id] = { id: ex.id, name: ex.name, muscle_group: ex.muscle_group, equipment: ex.equipment ?? 'machine', is_compound: ex.is_compound, difficulty: ex.difficulty };
      const priorityMuscles = [profileData?.priority_muscle_1, profileData?.priority_muscle_2, weakMuscle].filter((x): x is string => !!x);
      parsed.days = reorderPlan(parsed.days, { metaById, priorityMuscles, objective: effectiveObjective, highFatigue: effectiveObjective === 'strength' });

      // TR-23: reparo determinístico — se a sessão não cabe no tempo declarado,
      // corta volume NÃO ESSENCIAL (isolado, grupo não prioritário) em vez de
      // encurtar o descanso ou entregar um treino que o atleta abandona no meio.
      const availMin = profileData?.session_duration_min != null ? Number(profileData.session_duration_min) : null;
      if (availMin) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        parsed.days = parsed.days.map((d: any) => {
          const rows = (d.exercises ?? []).map((e: any) => ({
            exerciseId: e.exerciseId, sets: Number(e.sets ?? 0), restSeconds: e.restSeconds ?? null,
            isCompound: metaById[e.exerciseId]?.is_compound ?? null, muscle_group: metaById[e.exerciseId]?.muscle_group ?? null,
          }));
          const trimmed = trimToDuration(rows, availMin, { priorityMuscles, experience: effectiveLevelKey as any });
          if (!trimmed.removedSets) return d;
          const byId = new Map(trimmed.exercises.map((x) => [x.exerciseId, x.sets]));
          return { ...d, exercises: (d.exercises ?? []).map((e: any) => ({ ...e, sets: byId.get(e.exerciseId) ?? e.sets })), durationNote: trimmed.note };
        });
      }
    } catch { /* aditivo: mantém a ordem da IA se falhar */ }

    // ─── GERAÇÃO v3: validação determinística pós-IA (gate de qualidade) ──────
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let qualityV3: any = null;
    try {
      if (genV3?.validate) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vDays = parsed.days.map((d: any) => ({ exercises: (d.exercises ?? []).map((e: any) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const meta = (safeExercises as any[]).find((x) => x.id === e.exerciseId);
          // TR-10: o padrão vai junto, para o validador medir volume EFETIVO
          // (direto + indireto) — a mesma métrica do alvo enviado à IA.
          const pat = classifyPattern({ id: e.exerciseId, name: meta?.name ?? '', muscle_group: meta?.muscle_group ?? 'full_body', equipment: meta?.equipment ?? '', is_compound: meta?.is_compound });
          return { exerciseId: e.exerciseId, muscle_group: meta?.muscle_group ?? 'full_body', sets: Number(e.sets ?? 0), pattern: (pat.pattern === 'other' ? 'isolation' : pat.pattern) as any };
        }) }));
        // TR-23: a duração estimada entra no gate. Era `sessionDurationOk: true`
        // fixo — o app perguntava o tempo por sessão e ignorava a resposta.
        const durations = parsed.days.map((d: any) => checkSessionDuration((d.exercises ?? []).map((e: any) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const meta = (safeExercises as any[]).find((x) => x.id === e.exerciseId);
          return { sets: Number(e.sets ?? 0), restSeconds: e.restSeconds ?? null, isCompound: meta?.is_compound ?? null, experience: effectiveLevelKey as any };
        }), profileData?.session_duration_min != null ? Number(profileData.session_duration_min) : null));
        const durationOk = durations.every((x: { withinBudget: boolean }) => x.withinBudget);
        const { validation, equilibrium } = genV3.validate(vDays, { sessionDurationOk: durationOk });
        qualityV3 = { equilibriumScore: equilibrium.score, verdict: equilibrium.verdict, needsRebalance: equilibrium.needsRebalance, issues: validation.issues, priorityAllocations: genV3.priorityAllocations, recoveryBudget: genV3.recoveryBudget, balanceAdjustments: genV3.balance?.adjustments ?? [], coverage: genV3.coverage, duration: durations };
      }
    } catch { /* aditivo */ }

    // ─── GERAÇÃO v3: explicação estruturada 'por que este plano' (§22/§18) ────
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let generationExplanation: any = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nameById: Record<string, string> = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const ex of (safeExercises as any[])) nameById[ex.id] = ex.name;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const retained = (genV2?.retainedIds ?? []).map((id: string) => ({ id, name: nameById[id] ?? id, reason: 'mantido por boa progressão/familiaridade' }));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const changes = (genV2?.swaps ?? []).filter((s: any) => s.to_id).map((s: any) => ({ from: s.from_name, to: s.to_name, reason: (s.reason ?? '').split('→')[0].trim() }));
      generationExplanation = buildGenerationExplanation({
        goal: effectiveObjective,
        splitName: genV2?.split?.name ?? null,
        splitReason: genV2?.split?.reason ?? null,
        priorities: (genV3?.priorityAllocations ?? []).map((p: any) => ({ muscle_group: p.muscle_group, level: p.level, interventionOrder: p.interventionOrder })),
        weakPoints: weakMuscle ? [weakMuscle] : [],
        volumeVerdict: genV3?.recoveryBudget?.verdict ?? null,
        volumeCapacity: genV3?.recoveryBudget?.capacityScore ?? null,
        balanceAdjustments: genV3?.balance?.adjustments ?? [],
        retained, changes,
        recoveryLabel: null,
        cardioSessionsPerWeek: Number(profileData?.cardio_frequency ?? 0),
        removedForSafety: blockedForSafety,
        equilibriumScore: qualityV3?.equilibriumScore ?? null,
      });
    } catch { /* aditivo */ }

    return Response.json({ days: parsed.days, whyText, effectiveObjective, completionPct, intelligence: genV2 ? { split: genV2.split?.name ?? null, volumePlan: genV2.volumePlan, retainedIds: genV2.retainedIds, swaps: genV2.swaps, stagnation: genV2.stagnation, topSuitable: genV2.topSuitable, snapshotBullets: genV2.snapshotBullets } : null, quality: qualityV3, generationExplanation });
  } catch (err: any) {
    console.error("[generate-workout] error:", err);
    // AI falhou — retornar 200 com whyText para o client mostrar o card
    return Response.json({ days: [], whyText, aiError: true, error: err?.message ?? "Erro interno" }, { status: 200 });
  }
}
