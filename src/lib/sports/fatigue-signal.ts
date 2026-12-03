/**
 * Leitor único do sinal de fadiga por região (`activity_fatigue_signals`) para as rotas de treino
 * (docs/multisport-intelligence/10 §2). As colunas da Fase 2 (core/grip/top_contributors) são lidas em
 * consulta separada com try/catch — regra 1 do 22: sem a migração o sinal continua com lower/upper/central.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any;

export interface FatigueSignal {
  asOfDate: string;
  lower: number; upper: number; central: number; core: number | null; grip: number | null;
  dominantRegion: string | null;
  topContributors: { label: string; region: string; value: number; intensityKnown?: boolean }[];
  confidence: 'high' | 'medium' | 'low' | null;
  engineVersion: string | null;
}

export const FATIGUE_REGION_THRESHOLD = 55;

export async function readFatigueSignal(supabase: SB, userId: string, maxAgeDays = 2): Promise<FatigueSignal | null> {
  try {
    const since = new Date(Date.now() - maxAgeDays * 86400000).toISOString().slice(0, 10);
    const { data } = await supabase.from('activity_fatigue_signals')
      .select('as_of_date, lower_body_fatigue, upper_body_fatigue, central_fatigue, dominant_region')
      .eq('user_id', userId).gte('as_of_date', since).order('as_of_date', { ascending: false }).limit(1).maybeSingle();
    if (!data) return null;
    const sig: FatigueSignal = {
      asOfDate: data.as_of_date, lower: data.lower_body_fatigue ?? 0, upper: data.upper_body_fatigue ?? 0, central: data.central_fatigue ?? 0,
      core: null, grip: null, dominantRegion: data.dominant_region ?? null, topContributors: [], confidence: null, engineVersion: null,
    };
    try {
      // colunas da Fase 2 — select por template para o check-selects não acusar coluna pendente
      const cols = ['core_fatigue', 'grip_fatigue', 'top_contributors', 'confidence', 'engine_version'];
      const { data: ext, error } = await supabase.from('activity_fatigue_signals').select(`${cols.join(', ')}`)
        .eq('user_id', userId).eq('as_of_date', data.as_of_date).maybeSingle();
      if (!error && ext) {
        sig.core = ext.core_fatigue ?? null; sig.grip = ext.grip_fatigue ?? null;
        sig.topContributors = Array.isArray(ext.top_contributors) ? ext.top_contributors : [];
        sig.confidence = ext.confidence ?? null; sig.engineVersion = ext.engine_version ?? null;
      }
    } catch { /* migração pendente */ }
    return sig;
  } catch { return null; }
}

export type MuscleRegion = 'lower' | 'upper' | 'grip' | 'core';

/** Grupo muscular do catálogo de exercícios → região do sinal de fadiga. */
export function regionForMuscle(muscleGroup: string | null | undefined): MuscleRegion | null {
  const m = String(muscleGroup ?? '').toLowerCase();
  if (!m) return null;
  if (/leg|quad|hamstring|glute|calf|perna|coxa|gl[uú]teo|panturr|posterior/.test(m)) return 'lower';
  if (/forearm|antebra|grip|pegada/.test(m)) return 'grip';
  if (/abs|core|abd/.test(m)) return 'core';
  if (/chest|back|shoulder|bicep|tricep|peito|costas|ombro|br[aá]ço|arm|trap|lat/.test(m)) return 'upper';
  return null;
}

/** Fadiga (0–100) que afeta ESTE exercício: região do grupo; puxadas livres também sofrem com a pegada. */
export function regionFatigueFor(sig: FatigueSignal | null, muscleGroup: string | null | undefined, exerciseName?: string | null): { value: number; region: MuscleRegion | null; source: string | null } {
  if (!sig) return { value: 0, region: null, source: null };
  const region = regionForMuscle(muscleGroup);
  let value = region === 'lower' ? sig.lower : region === 'upper' ? sig.upper : region === 'grip' ? (sig.grip ?? 0) : region === 'core' ? (sig.core ?? 0) : 0;
  let effRegion = region;
  if (sig.grip != null && /(barra\s*fixa|pull.?up|chin.?up|puxad|pulley|pulldown|remad|row\b|terra|deadlift|rosca|curl|farmer|shrug)/i.test(exerciseName ?? '') && !/(m[aá]quina|machine|straps|apoiad|smith)/i.test(exerciseName ?? '') && sig.grip > value) {
    value = sig.grip; effRegion = 'grip';
  }
  const top = sig.topContributors.find((c) => c.region === effRegion);
  return { value: Math.round(value), region: effRegion, source: top ? `${top.label} (${top.value})` : null };
}

/** Texto curto do pré-treino por região (sem reduzir treino quando a confiança é baixa — BLOCO 15). */
export function regionAdvice(sig: FatigueSignal | null): string[] {
  if (!sig) return [];
  if (sig.confidence === 'low') return ['Atividades recentes registradas sem intensidade — não ajustei o treino; informe o RPE delas para eu considerar.'];
  const out: string[] = [];
  const src = (r: string) => { const c = sig.topContributors.find((x) => x.region === r); return c ? ` (${c.label})` : ''; };
  if (sig.lower >= FATIGUE_REGION_THRESHOLD) out.push(`Pernas com fadiga ${Math.round(sig.lower)}/100${src('lower')} — RIR +1 em agachamento/leg press e volume de perna −15 %.`);
  if (sig.upper >= FATIGUE_REGION_THRESHOLD) out.push(`Superiores com fadiga ${Math.round(sig.upper)}/100${src('upper')} — RIR +1 em puxadas e desenvolvimento; compostos mantidos.`);
  if ((sig.grip ?? 0) >= FATIGUE_REGION_THRESHOLD) out.push(`Pegada com fadiga ${Math.round(sig.grip as number)}/100${src('grip')} — preferir variantes com apoio/straps em remadas e terra.`);
  if (sig.central >= 60) out.push(`Fadiga central ${Math.round(sig.central)}/100 — conter intensidade geral hoje.`);
  return out;
}
