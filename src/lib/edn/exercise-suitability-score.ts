// exercise-suitability-score.ts
// ─────────────────────────────────────────────────────────────────────────────
// BLOCO 9 — Exercise Suitability Score (0..100).
//
// Score determinístico de quão adequado é UM exercício para ESTE atleta AGORA.
// Complementa o exercise-selector: aqui isolamos a pontuação para reuso no
// preview, no "por que este treino" e no ranking passado à IA. Segurança já foi
// aplicada antes (o exercício restrito nem chega aqui); ainda assim penalizamos
// caso um flag de cautela venha marcado.
// ─────────────────────────────────────────────────────────────────────────────

export interface SuitabilityExercise {
  id: string;
  name: string;
  muscle_group: string;
  equipment: string;
  difficulty: string;             // beginner | intermediate | advanced
  is_compound?: boolean;
  objective_tags?: string[];
}

export interface SuitabilityContext {
  objective: string;
  experience: string;             // beginner | intermediate | advanced
  available_equipment?: string[]; // vazio => tudo disponível
  muscle_priority?: string[];     // ordem de prioridade dos grupos
  weak_points?: string[];
  liked_ids?: string[];
  disliked_ids?: string[];
  retained_ids?: string[];        // exercícios que devem ser mantidos (Bloco 3)
  recent_ids?: string[];          // usados recentemente (penaliza p/ variar)
  caution_ids?: string[];         // flag de cautela física
  /**
   * Fase 2 (docs/multisport-intelligence/10 §2): fadiga localizada por atividade externa (0–100, só com
   * intensidade conhecida). Rebaixa a prioridade de exercícios que exigem a região fatigada e explica —
   * NUNCA remove.
   */
  grip_fatigue?: number | null;
  lower_fatigue?: number | null;
  upper_fatigue?: number | null;
}

/** Exercícios cuja pegada livre sofre com antebraço/pegada fatigados (puxadas livres, terra, rosca, remadas). */
export const GRIP_DEMANDING_RE = /(barra\s*fixa|pull.?up|chin.?up|puxad|pulley|pulldown|remad|row\b|terra|deadlift|rosca|curl|farmer|shrug|encolhimento|levantamento|clean|snatch)/i;
/** Variantes com apoio que aliviam a pegada (máquina, straps, apoio no peito). */
export const GRIP_SUPPORTED_RE = /(m[aá]quina|machine|straps|apoiad|chest\s*support|smith|hammer|articulad|cabo\s*com\s*straps)/i;

export interface SuitabilityScore {
  id: string;
  name: string;
  score: number;                  // 0..100
  factors: Record<string, number>;
  reason: string;
}

const DIFF_RANK: Record<string, number> = { beginner: 1, intermediate: 2, advanced: 3 };

export function scoreExercise(ex: SuitabilityExercise, ctx: SuitabilityContext): SuitabilityScore {
  const f: Record<string, number> = {};
  const reasons: string[] = [];

  // base
  f.base = 50;

  // objetivo (tags)
  if (ex.objective_tags?.includes(ctx.objective)) { f.objective = 12; reasons.push('Alinhado ao objetivo.'); }
  else f.objective = 0;

  // dificuldade x experiência
  const exp = DIFF_RANK[ctx.experience] ?? 2;
  const diff = DIFF_RANK[ex.difficulty] ?? 2;
  if (diff <= exp) { f.difficulty = 8; }
  else { f.difficulty = -12; reasons.push('Mais avançado que o nível atual.'); }

  // equipamento disponível
  const equip = ctx.available_equipment;
  if (!equip || equip.length === 0 || equip.includes(ex.equipment)) f.equipment = 0;
  else { f.equipment = -100; reasons.push('Equipamento indisponível.'); }

  // prioridade do grupo muscular
  const idx = ctx.muscle_priority?.indexOf(ex.muscle_group) ?? -1;
  if (idx >= 0) { f.muscle = Math.max(0, 12 - idx * 2); }
  else f.muscle = 0;

  // ponto fraco
  if (ctx.weak_points?.includes(ex.muscle_group)) { f.weak = 12; reasons.push('Trabalha ponto fraco.'); }
  else f.weak = 0;

  // composto tende a ter prioridade
  if (ex.is_compound) { f.compound = 6; }
  else f.compound = 0;

  // preferências
  if (ctx.liked_ids?.includes(ex.id)) { f.liked = 8; reasons.push('Exercício preferido.'); }
  else f.liked = 0;
  if (ctx.disliked_ids?.includes(ex.id)) { f.disliked = -15; reasons.push('Exercício rejeitado.'); }
  else f.disliked = 0;

  // retenção (mantém quem progride)
  if (ctx.retained_ids?.includes(ex.id)) { f.retained = 14; reasons.push('Retido por boa progressão.'); }
  else f.retained = 0;

  // variação: penaliza uso recente se NÃO for retido
  if (ctx.recent_ids?.includes(ex.id) && !ctx.retained_ids?.includes(ex.id)) {
    f.freshness = -6; reasons.push('Usado recentemente — variar.');
  } else f.freshness = 0;

  // cautela física
  if (ctx.caution_ids?.includes(ex.id)) { f.caution = -18; reasons.push('Cautela física neste movimento.'); }
  else f.caution = 0;

  // Fase 2: fadiga localizada por atividade externa — rebaixa, não remove
  f.external_fatigue = 0;
  const grip = ctx.grip_fatigue ?? 0, lower = ctx.lower_fatigue ?? 0, upper = ctx.upper_fatigue ?? 0;
  if (grip >= 55 && GRIP_DEMANDING_RE.test(ex.name) && !GRIP_SUPPORTED_RE.test(ex.name)) {
    f.external_fatigue -= grip >= 75 ? 14 : 9;
    reasons.push(`Pegada fatigada por atividade recente (${Math.round(grip)}/100) — preferir variante com apoio/straps hoje.`);
  }
  const isLower = /leg|quad|hamstring|glute|calf|perna|coxa|gl[uú]teo|panturr/i.test(ex.muscle_group);
  const isUpper = /chest|back|shoulder|bicep|tricep|peito|costas|ombro|br[aá]ço|arm/i.test(ex.muscle_group);
  if (lower >= 55 && isLower && !ex.is_compound) { f.external_fatigue -= 6; reasons.push(`Pernas fatigadas por atividade recente (${Math.round(lower)}/100) — isolado de perna com menor prioridade hoje.`); }
  if (upper >= 55 && isUpper && !ex.is_compound) { f.external_fatigue -= 6; reasons.push(`Superiores fatigados por atividade recente (${Math.round(upper)}/100) — isolado com menor prioridade hoje.`); }

  const raw = Object.values(f).reduce((a, b) => a + b, 0);
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  return { id: ex.id, name: ex.name, score, factors: f, reason: reasons.join(' ') || 'Adequado ao perfil.' };
}

export function rankBySuitability(
  exercises: SuitabilityExercise[],
  ctx: SuitabilityContext
): SuitabilityScore[] {
  return exercises.map((e) => scoreExercise(e, ctx)).sort((a, b) => b.score - a.score);
}
