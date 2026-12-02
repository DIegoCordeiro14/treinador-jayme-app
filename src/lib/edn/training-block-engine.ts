// src/lib/edn/training-block-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// TR-27 — BLOCO de periodização. PURO.
//
// A "fase do mesociclo" era deduzida do calendário (semanas no plano) e só
// exibida: mudar de fase não alterava alvo de volume nem RIR. Era um rótulo.
//
// Um bloco é uma DECISÃO com início, duração e foco, que fica gravada
// (`training_blocks`) e modula duas coisas concretas na próxima geração e na
// próxima prescrição: o ALVO DE VOLUME e o PISO DE RIR. Nada mais — fase não é
// licença para mudar tudo.
// ─────────────────────────────────────────────────────────────────────────────

export type BlockPhase = 'base' | 'volume' | 'intensificacao' | 'deload';

export interface TrainingBlock {
  id?: string;
  phase: BlockPhase;
  /** ISO date (YYYY-MM-DD) do primeiro dia do bloco. */
  startedOn: string;
  weeks: number;
  focusMuscles?: string[] | null;
  /** Multiplicador do alvo de volume. Null = o padrão da fase. */
  volumeFactor?: number | null;
  /** Piso de RIR da fase. Null = o padrão da fase. */
  targetRirMin?: number | null;
}

export const PHASE_LABEL: Record<BlockPhase, string> = {
  base: 'Base', volume: 'Acúmulo de volume', intensificacao: 'Intensificação', deload: 'Deload',
};

// Padrões por fase, fiéis ao que o curso descreve: a base consolida técnica com
// folga de esforço; o acúmulo soma volume; a intensificação aproxima da falha
// com volume estável; o deload corta volume pela metade.
const PHASE_DEFAULTS: Record<BlockPhase, { volumeFactor: number; targetRirMin: number; weeks: number; focus: string }> = {
  base:           { volumeFactor: 0.85, targetRirMin: 3, weeks: 2, focus: 'Técnica e adaptação — esforço com folga.' },
  volume:         { volumeFactor: 1.00, targetRirMin: 2, weeks: 4, focus: 'Somar séries efetivas semana a semana.' },
  intensificacao: { volumeFactor: 0.90, targetRirMin: 1, weeks: 3, focus: 'Mais carga e menos reserva, com volume estável.' },
  deload:         { volumeFactor: 0.50, targetRirMin: 3, weeks: 1, focus: 'Metade do volume para supercompensar.' },
};

const MS_DAY = 86_400_000;

function daysBetween(fromISO: string, toMs: number): number {
  const t = Date.parse(`${fromISO}T12:00:00Z`);
  if (Number.isNaN(t)) return 0;
  return Math.floor((toMs - t) / MS_DAY);
}

/** O bloco vigente hoje: o mais recente já iniciado e ainda dentro da duração. */
export function currentBlock(blocks: TrainingBlock[], nowMs = Date.now()): TrainingBlock | null {
  const started = (blocks ?? [])
    .filter((b) => daysBetween(b.startedOn, nowMs) >= 0)
    .sort((a, b) => b.startedOn.localeCompare(a.startedOn));
  for (const b of started) {
    const days = daysBetween(b.startedOn, nowMs);
    if (days < Math.max(1, b.weeks) * 7) return b;
  }
  return null;
}

export interface BlockModulation {
  phase: BlockPhase;
  phaseLabel: string;
  weekInBlock: number;      // 1-based
  weeksTotal: number;
  volumeFactor: number;
  targetRirMin: number;
  focusMuscles: string[];
  note: string;
  /** O bloco acabou (ou não existe): a próxima decisão é escolher o próximo. */
  expired: boolean;
}

/** Sem bloco, nada muda: é exatamente o comportamento de antes. */
export const NEUTRAL_MODULATION: BlockModulation = {
  phase: 'volume', phaseLabel: PHASE_LABEL.volume, weekInBlock: 0, weeksTotal: 0,
  volumeFactor: 1, targetRirMin: 0, focusMuscles: [], expired: true,
  note: 'Sem bloco de periodização ativo — alvo de volume e RIR seguem o padrão do seu nível.',
};

export function blockModulation(block: TrainingBlock | null, nowMs = Date.now()): BlockModulation {
  if (!block) return NEUTRAL_MODULATION;
  const d = PHASE_DEFAULTS[block.phase] ?? PHASE_DEFAULTS.volume;
  const weeksTotal = Math.max(1, block.weeks || d.weeks);
  const days = daysBetween(block.startedOn, nowMs);
  const weekInBlock = Math.min(weeksTotal, Math.floor(days / 7) + 1);
  const expired = days >= weeksTotal * 7;
  const volumeFactor = block.volumeFactor ?? d.volumeFactor;
  const targetRirMin = block.targetRirMin ?? d.targetRirMin;
  return {
    phase: block.phase, phaseLabel: PHASE_LABEL[block.phase] ?? block.phase,
    weekInBlock, weeksTotal, volumeFactor, targetRirMin,
    focusMuscles: block.focusMuscles ?? [],
    expired,
    note: expired
      ? `O bloco de ${PHASE_LABEL[block.phase]} terminou (${weeksTotal} semana(s)). Escolher o próximo bloco é a próxima decisão.`
      : `${PHASE_LABEL[block.phase]} · semana ${weekInBlock} de ${weeksTotal}. ${d.focus} Volume em ${Math.round(volumeFactor * 100)}% do alvo e RIR nunca abaixo de ${targetRirMin}.`,
  };
}

/**
 * Aplica o bloco aos alvos de volume por músculo. O foco do bloco recebe o alvo
 * cheio mesmo quando a fase corta volume — é o que faz uma fase de foco ser
 * diferente de uma fase de corte geral.
 */
export function applyBlockToVolumeTargets(
  targets: Record<string, number>,
  m: BlockModulation,
  minFloor?: Record<string, number>,
): Record<string, number> {
  if (m.expired || m.volumeFactor === 1) return targets;
  const focus = new Set(m.focusMuscles);
  const out: Record<string, number> = {};
  for (const [muscle, t] of Object.entries(targets)) {
    const factor = focus.has(muscle) ? Math.max(m.volumeFactor, 1) : m.volumeFactor;
    const floor = minFloor?.[muscle];
    const scaled = Math.round(t * factor);
    // O piso mínimo só vale fora do deload: num deload, cortar abaixo do MEV é o
    // objetivo, não um erro.
    out[muscle] = m.phase === 'deload' ? Math.max(1, scaled) : Math.max(scaled, floor ?? 0);
  }
  return out;
}

/** O piso de RIR da fase nunca deixa a prescrição ficar mais pesada do que ela pede. */
export function applyBlockToRir(plannedRir: number, m: BlockModulation): number {
  if (m.expired) return plannedRir;
  return Math.max(plannedRir, m.targetRirMin);
}

/**
 * Próximo bloco sugerido ao fim do atual (ou no começo). Não aplica nada — é
 * proposta, e quem decide é o atleta.
 */
export function suggestNextBlock(prev: TrainingBlock | null, recoveryCategory?: string | null): { phase: BlockPhase; weeks: number; reason: string } {
  if (recoveryCategory === 'low' || recoveryCategory === 'critical') {
    return { phase: 'deload', weeks: 1, reason: 'Recuperação baixa — uma semana de deload antes de somar volume de novo.' };
  }
  if (!prev) return { phase: 'base', weeks: 2, reason: 'Começo de ciclo: duas semanas de base para consolidar técnica e aferir cargas.' };
  switch (prev.phase) {
    case 'base': return { phase: 'volume', weeks: 4, reason: 'Base consolidada — quatro semanas somando volume.' };
    case 'volume': return { phase: 'intensificacao', weeks: 3, reason: 'Volume acumulado — três semanas de intensificação com volume estável.' };
    case 'intensificacao': return { phase: 'deload', weeks: 1, reason: 'Fim da intensificação — uma semana de deload para supercompensar.' };
    default: return { phase: 'volume', weeks: 4, reason: 'Pós-deload: retomar o acúmulo de volume.' };
  }
}
