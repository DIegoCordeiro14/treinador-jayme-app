/**
 * Objetivo OFICIAL do atleta — fonte única: profiles.main_goal.
 * Normaliza as várias chaves usadas no histórico do app para uma forma canônica
 * (ex.: weight_loss == fat_loss == Emagrecimento) e dá o rótulo em PT-BR.
 */
export type CanonicalGoal =
  | 'fat_loss' | 'definition' | 'recomposition' | 'hypertrophy' | 'mass_gain'
  // IN-07a: força, corrida e saúde deixaram de ser dobradas em 'performance'/
  // 'maintenance'. Quem treina para 10 km não treina igual a quem treina para
  // um agachamento máximo, e "saúde" não é um plano de hipertrofia.
  | 'strength' | 'endurance' | 'health' | 'performance' | 'maintenance';

// Vocabulários derivados: cada motor tem o seu conjunto de palavras, mas todos
// saem DESTA tabela. Antes havia quatro normalizadores independentes e o mesmo
// atleta aparecia como 'cutting' na evolução, 'weight_loss' na nutrição,
// 'definition' no perfil e 'hypertrophy' no gerador de treino — este último por
// um `?? 'hypertrophy'` silencioso, que mandava plano de ganho para quem pediu
// para secar.
export type NutritionGoalKey = 'weight_loss' | 'definition' | 'hypertrophy' | 'lean_bulk' | 'recomposition' | 'performance' | 'maintenance';
export type ProgressGoalKey = 'cutting' | 'hypertrophy' | 'lean_bulk' | 'recomposition' | 'performance' | 'maintenance';
export type TrainingObjectiveKey = 'hypertrophy' | 'weight_loss' | 'definition' | 'strength' | 'recomp' | 'running' | 'health';

export const GOAL_VOCABULARY: Record<CanonicalGoal, { nutrition: NutritionGoalKey; progress: ProgressGoalKey; training: TrainingObjectiveKey }> = {
  fat_loss:      { nutrition: 'weight_loss',   progress: 'cutting',       training: 'weight_loss' },
  definition:    { nutrition: 'definition',    progress: 'cutting',       training: 'definition' },
  recomposition: { nutrition: 'recomposition', progress: 'recomposition', training: 'recomp' },
  hypertrophy:   { nutrition: 'hypertrophy',   progress: 'hypertrophy',   training: 'hypertrophy' },
  mass_gain:     { nutrition: 'lean_bulk',     progress: 'lean_bulk',     training: 'hypertrophy' },
  strength:      { nutrition: 'performance',   progress: 'performance',   training: 'strength' },
  endurance:     { nutrition: 'performance',   progress: 'performance',   training: 'running' },
  performance:   { nutrition: 'performance',   progress: 'performance',   training: 'strength' },
  health:        { nutrition: 'maintenance',   progress: 'maintenance',   training: 'health' },
  maintenance:   { nutrition: 'maintenance',   progress: 'maintenance',   training: 'health' },
};

// Aliases → objetivo canônico. Única tabela de sinônimos do app (vinha repetida
// em três arquivos, cada um com cobertura diferente: 'mass_gain' caía em
// 'maintenance' na evolução porque o regex de lá não previa essa escrita).
const GOAL_ALIASES: Record<string, CanonicalGoal> = {
  fat_loss: 'fat_loss', weight_loss: 'fat_loss', emagrecimento: 'fat_loss',
  perder_peso: 'fat_loss', perda_gordura: 'fat_loss',
  // 'cutting' é a FASE de perda de gordura (não "definição"): foi decidido assim
  // no nutrition-goal-map e agora vale para o app inteiro.
  cutting: 'fat_loss',
  definition: 'definition', definicao: 'definition', 'definição': 'definition',
  recomposition: 'recomposition', recomposicao: 'recomposition', 'recomposição': 'recomposition', recomp: 'recomposition',
  hypertrophy: 'hypertrophy', hipertrofia: 'hypertrophy', muscle_gain: 'hypertrophy',
  massa: 'hypertrophy', ganho_muscular: 'hypertrophy',
  mass_gain: 'mass_gain', bulk: 'mass_gain', bulking: 'mass_gain', lean_bulk: 'mass_gain',
  ganho_massa: 'mass_gain', bulk_limpo: 'mass_gain',
  strength: 'strength', forca: 'strength', 'força': 'strength', powerlifting: 'strength',
  endurance: 'endurance', running: 'endurance', corrida: 'endurance',
  resistencia: 'endurance', 'resistência': 'endurance', maratona: 'endurance',
  performance: 'performance',
  health: 'health', saude: 'health', 'saúde': 'health', qualidade_vida: 'health',
  maintenance: 'maintenance', manutencao: 'maintenance', 'manutenção': 'maintenance',
};

export function canonicalGoal(raw: string | null | undefined): CanonicalGoal {
  const g = String(raw ?? '').toLowerCase().trim();
  if (!g) return 'maintenance';
  if (GOAL_ALIASES[g]) return GOAL_ALIASES[g];
  // tolerância por substring (ex.: 'weight_loss_fast'), do alias mais longo para
  // o mais curto — senão 'bulk' casaria antes de 'lean_bulk'.
  const aliases = Object.keys(GOAL_ALIASES).sort((a, b) => b.length - a.length);
  for (const alias of aliases) if (g.includes(alias)) return GOAL_ALIASES[alias];
  // Objetivo ausente/desconhecido NÃO deve virar "Hipertrofia" (default perigoso
  // que fazia um perfil de emagrecimento aparecer como hipertrofia). Neutro.
  return 'maintenance';
}

export const GOAL_LABEL_PT: Record<CanonicalGoal, string> = {
  fat_loss: 'Emagrecimento',
  definition: 'Definição',
  recomposition: 'Recomposição',
  hypertrophy: 'Hipertrofia',
  mass_gain: 'Ganho de massa',
  strength: 'Força',
  endurance: 'Corrida / resistência',
  performance: 'Performance',
  health: 'Saúde',
  maintenance: 'Manutenção',
};

export function goalLabel(raw: string | null | undefined): string {
  return GOAL_LABEL_PT[canonicalGoal(raw)];
}

// Ajuste calórico padrão por objetivo canônico (déficit/superávit).
//
// IN-01b: a função só recebia objetivo e TDEE, então prescrevia -468 kcal para
// um atleta com recuperação crítica, 25 km de corrida e 5,2 h de sono do mesmo
// jeito que para um atleta descansado. O contexto é opcional — sem ele, nada
// muda; com ele, o déficit é CONTIDO (nunca aumentado) pela carga total.
export interface CalorieAdjustmentContext {
  /** Risco de disponibilidade energética (energy-availability-engine). */
  energyRisk?: 'none' | 'watch' | 'high' | 'severe' | null;
  /** Fator já calculado pelo motor de energia (tem prioridade sobre energyRisk). */
  deficitFactor?: number | null;
  recoveryCategory?: string | null;
}

const RISK_FACTOR: Record<string, number> = { none: 1, watch: 1, high: 0.6, severe: 0.35 };

export function goalCalorieAdjustment(raw: string | null | undefined, tdee: number, ctx?: CalorieAdjustmentContext): number {
  const base = (() => {
    switch (canonicalGoal(raw)) {
      case 'fat_loss': return -Math.round(Math.min(500, tdee * 0.18));
      case 'definition': return -Math.round(Math.min(450, tdee * 0.15));
      case 'recomposition': return -150;
      case 'hypertrophy': return Math.round(Math.min(350, tdee * 0.1));
      case 'mass_gain': return Math.round(Math.min(400, tdee * 0.12));
      default: return 0;
    }
  })();
  if (base >= 0 || !ctx) return base;

  // Recuperação vem antes de energia: com recuperação baixa/crítica o déficit é
  // contido mesmo que o motor de energia não tenha sido consultado.
  const byRecovery = ctx.recoveryCategory === 'critical' ? 0.4
    : ctx.recoveryCategory === 'low' ? 0.6
      : 1;
  const byEnergy = ctx.deficitFactor != null ? ctx.deficitFactor
    : ctx.energyRisk ? (RISK_FACTOR[ctx.energyRisk] ?? 1)
      : 1;
  const factor = Math.min(byRecovery, byEnergy);
  return -Math.round(Math.abs(base) * factor);
}
