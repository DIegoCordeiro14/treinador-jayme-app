// Dias de nutrição: agrega food_logs por dia LOCAL (log_date), mede completude e confiança do dia e marca dia PARCIAL.
// Puro (sem rede). Usado pelo coletor (confiança real), pelo autopilot/calibração (só dias completos entram nas médias)
// e pelo 360. Referência: docs/nutrition-vision-v3/20-EDN-ENGINE-INTEGRATION.md §1/§3.
export type DayConfidence = 'high' | 'medium' | 'low';

export interface FoodLogRowLike {
  log_date?: string | null; logged_at?: string | null; meal?: string | null;
  calories_kcal?: number | string | null; protein_g?: number | string | null; carbs_g?: number | string | null; fat_g?: number | string | null;
  confidence?: number | string | null; source?: string | null;
  // colunas da migração 02 (opcionais — o código tolera a ausência)
  food_source?: string | null; quantity_method?: string | null;
}

export interface DaySummary {
  dateISO: string;
  calories: number; protein: number; carbs: number; fat: number;
  items: number;
  /** refeições distintas registradas (cafe/almoco/…) */
  meals: number;
  /** nº esperado de refeições (perfil) usado na completude */
  mealsExpected: number;
  /** 0..1: refeições registradas / esperadas */
  completeness: number;
  /** confiança do dia = mínimo entre a média dos itens e a completude */
  confidence: DayConfidence;
  /** dia parcial: hoje (ainda em curso) ou menos da metade das refeições esperadas */
  partial: boolean;
  /** quantos itens vieram de estimativa de IA / visual sem correção */
  estimatedItems: number;
}

export interface SummarizeOptions {
  /** dia local de hoje (YYYY-MM-DD) — é sempre parcial, a menos que `todayComplete` */
  today?: string | null;
  mealsPerDay?: number | null;
  /** o atleta marcou "foi só isso hoje" */
  todayComplete?: boolean;
}

const num = (v: unknown): number => { const n = typeof v === 'string' ? parseFloat(v) : (v as number); return Number.isFinite(n) ? n : 0; };

/** Confiança de um item pelas colunas disponíveis (quantity_method/food_source quando existem; senão confidence/source). */
export function itemConfidence(r: FoodLogRowLike): DayConfidence {
  if ((r.food_source ?? '') === 'ai_estimate') return 'low';
  const qm = r.quantity_method ?? null;
  if (qm === 'scale' || qm === 'package' || qm === 'recipe') return 'high';
  if (qm === 'household') return 'medium';
  const c = r.confidence == null ? null : num(r.confidence);
  if (c != null && r.confidence != null) return c >= 0.8 ? 'high' : c >= 0.55 ? 'medium' : 'low';
  // sem confiança gravada: entrada manual do atleta (quantidade informada por ele) → moderada; foto/texto sem confiança → baixa
  return (r.source ?? 'manual') === 'manual' ? 'medium' : 'low';
}

const RANK: Record<DayConfidence, number> = { low: 0, medium: 1, high: 2 };
const fromRank = (n: number): DayConfidence => (n >= 1.5 ? 'high' : n >= 0.75 ? 'medium' : 'low');

export function summarizeIntakeDays(rows: FoodLogRowLike[], opts: SummarizeOptions = {}): DaySummary[] {
  const mealsExpected = Math.max(1, Math.round(opts.mealsPerDay ?? 3));
  const byDay = new Map<string, FoodLogRowLike[]>();
  for (const r of rows ?? []) {
    const d = String(r.log_date ?? r.logged_at ?? '').slice(0, 10);
    if (!d) continue;
    const list = byDay.get(d) ?? []; list.push(r); byDay.set(d, list);
  }
  const out: DaySummary[] = [];
  for (const [dateISO, list] of byDay) {
    const sum = (f: keyof FoodLogRowLike) => list.reduce((a, r) => a + num(r[f]), 0);
    const meals = new Set(list.map((r) => r.meal ?? 'outro')).size;
    const completeness = Math.min(1, meals / mealsExpected);
    const avgItem = list.reduce((a, r) => a + RANK[itemConfidence(r)], 0) / list.length;
    const completenessRank = completeness >= 0.75 ? 2 : completeness >= 0.5 ? 1 : 0;
    const confidence = fromRank(Math.min(avgItem, completenessRank));
    const isToday = !!opts.today && dateISO === opts.today;
    const partial = (isToday && !opts.todayComplete) || completeness < 0.5;
    const estimatedItems = list.filter((r) => (r.food_source ?? '') === 'ai_estimate' || r.quantity_method === 'visual_ai' || (r.quantity_method == null && (r.source === 'photo'))).length;
    out.push({ dateISO, calories: Math.round(sum('calories_kcal')), protein: Math.round(sum('protein_g')), carbs: Math.round(sum('carbs_g')), fat: Math.round(sum('fat_g')), items: list.length, meals, mealsExpected, completeness, confidence, partial, estimatedItems });
  }
  return out.sort((a, b) => a.dateISO.localeCompare(b.dateISO));
}

/** Só os dias que podem entrar em médias de aderência/calibração. */
export function completeDays(days: DaySummary[]): DaySummary[] { return days.filter((d) => !d.partial); }
