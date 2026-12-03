/**
 * EDN Load Intelligence — prescrição determinística de cargas por tipo de série
 * (aquecimento, feeder, top set, working sets) a partir do histórico real do
 * exercício + recuperação + deload. A carga NUNCA é aleatória.
 */

import { clampRepsToExerciseRange } from './reps-range';
import { normalizeSetType, toEngineSetType, isEffectiveSetType } from './set-types';
import { safeTargetRir } from './rir-rpe-engine';
import { suggestNextSet } from './double-progression-engine';
import { validatePrescription } from '../edn-methodology/methodology-validator';

export type RecoveryCategory = 'excellent' | 'good' | 'moderate' | 'low' | 'critical';

export interface SetPerf { weightKg: number; reps: number; rir: number | null; dateMs?: number }

export interface LoadInput {
  history: SetPerf[];          // top sets recentes do exercício (qualquer ordem)
  repsMin: number;
  repsMax: number;
  isCompound: boolean;
  workingSetsCount: number;    // nº de working sets a prescrever
  recoveryCategory: RecoveryCategory;
  deloadActive?: boolean;
  /**
   * TR-16 — carga de deload JÁ GRAVADA no plano (workout_exercises.deload_load_kg).
   * O número era escrito pelo deload-engine e nunca lido: a prescrição aplicava o
   * seu próprio −10% do último top, então o atleta via um número no plano e
   * recebia outro na tela da série.
   */
  deloadLoadKg?: number | null;
  warmupSetsCount?: number;      // aquecimentos (default: 2 se carga pesada, senão 1)
  feederSetsCount?: number;      // feeders (default: 2 se pesada, senão 1)
  equipmentStep?: number;        // menor incremento do equipamento (kg)
  experience?: string;           // beginner | intermediate | advanced
  /**
   * TR-19 — as LINHAS reais da sessão, na ordem (vocabulário de set-types).
   * Sem isto a prescrição inventava a sua própria contagem (workingSetsCount =
   * sets − 1 mais aquecimentos próprios) e saía com 8 séries para uma tela de 6:
   * parte da prescrição de carga era descartada em silêncio, e o Back-off
   * prometido ao avançado nunca recebia carga nenhuma.
   */
  setPlan?: string[];
  /**
   * Fase 2 (docs/multisport-intelligence/10 §2): fadiga localizada (0–100, após decaimento) da região
   * que ESTE exercício trabalha, vinda de atividades externas com intensidade conhecida. ≥ 55 → RIR alvo
   * sobe 1 nas séries efetivas (mesma regra do pré-treino). Nunca remove o exercício.
   */
  regionFatigue?: number | null;
  regionFatigueSource?: string | null;
}

export interface PrescribedSet {
  kind: 'aquecimento' | 'feeder' | 'top' | 'working' | 'backoff' | 'corrective';
  weightKg: number;
  reps: number;
  targetRir?: number | null;
  pctOfTop?: number | null;      // % do Top Set (aquecimentos/feeders/working)
  reason?: string;
  confidence?: number;           // 0–100
}
export interface LoadPrescription {
  sets: PrescribedSet[];
  topSet: PrescribedSet;
  strategy: string;
  reason: string;
  confidence?: number;
  /** TR-17/TR-18 — o que o validador metodológico reprovou nesta prescrição. */
  warnings?: string[];
}

// Arredonda para o incremento de anilha plausível.
export function roundToIncrement(w: number): number {
  if (w <= 0) return 0;
  const step = w >= 20 ? 2.5 : 1;
  return Math.round(w / step) * step;
}
function loadStep(w: number): number { return w >= 100 ? 5 : w >= 40 ? 2.5 : w >= 20 ? 2 : 1; }

// Arredonda respeitando o incremento real do equipamento (barra/halter/máquina/polia).
export function roundToAvailableLoad(target: number, options?: { step?: number; available?: number[] }): number {
  if (target <= 0) return 0;
  if (options?.available && options.available.length) {
    return options.available.reduce((best, w) => Math.abs(w - target) < Math.abs(best - target) ? w : best, options.available[0]);
  }
  const step = options?.step && options.step > 0 ? options.step : (target >= 20 ? 2.5 : 1);
  return Math.round(target / step) * step;
}

export function prescribeLoads(i: LoadInput): LoadPrescription | null {
  const hist = [...i.history].filter(s => s.weightKg > 0).sort((a, b) => (a.dateMs ?? 0) - (b.dateMs ?? 0));
  if (!hist.length) return null;
  const last = hist[hist.length - 1];
  const base = last.weightKg;
  const reachedTop = last.reps >= i.repsMax && (last.rir == null || last.rir >= 1);
  const lowRec = i.recoveryCategory === 'low';
  const critical = i.recoveryCategory === 'critical';

  let topW: number, topReps: number, strategy: string, reason: string;
  if (i.deloadActive || critical) {
    topW = i.deloadActive && i.deloadLoadKg != null && i.deloadLoadKg > 0
      ? i.deloadLoadKg                                   // o número do plano é o número da tela
      : roundToIncrement(base * 0.9);
    topReps = i.repsMax;
    strategy = 'Deload estratégico';
    reason = i.deloadActive
      ? (i.deloadLoadKg != null && i.deloadLoadKg > 0
          ? `Semana de deload — carga de ${i.deloadLoadKg}kg, a mesma gravada no seu plano.`
          : 'Semana de deload — carga reduzida para recuperar.')
      : 'Recuperação crítica — carga reduzida, foco em técnica.';
  } else {
    // TR-13/TR-14: a decisão de progressão é UMA — a progressão dupla
    // condicionada ao RIR (double-progression-engine). Este motor tinha a sua
    // própria regra e subia carga quando o atleta bateu o topo da faixa SEM ter
    // informado o RIR (`last.rir == null || last.rir >= 1`): esforço
    // desconhecido lido como folga.
    const targetRir = safeTargetRir((i.experience as 'beginner' | 'intermediate' | 'advanced') ?? 'intermediate', i.isCompound, 2);
    const sug = suggestNextSet({
      load: base, reps: last.reps, repsMin: i.repsMin, repsMax: i.repsMax, targetRir,
      rir: { planned: targetRir, reportedByAthlete: last.rir ?? null, estimated: null },
      recoveryCompromised: lowRec,
      loadIncrement: loadStep(base),
    });
    const why = sug.reasonCodes[0] ?? '';
    if (sug.action === 'increase_load') {
      topW = roundToIncrement(sug.suggestedLoad ?? base); topReps = i.repsMin;
      strategy = 'Dupla progressão (carga)';
      reason = `${why} Sobe a carga e recomeça em ${i.repsMin} reps.`;
    } else if (sug.action === 'increase_reps') {
      topW = base; topReps = Math.min(i.repsMax, last.reps + 1);
      strategy = 'Progressão por repetições';
      reason = `${why} Manter carga e buscar +1 rep.`;
    } else if (sug.action === 'reduce_load') {
      topW = roundToIncrement(sug.suggestedLoad ?? base); topReps = i.repsMin;
      strategy = 'Redução de carga';
      reason = why;
    } else {
      topW = base; topReps = Math.max(i.repsMin, Math.min(i.repsMax, last.reps));
      strategy = 'Consolidação';
      reason = lowRec ? 'Recuperação baixa — manter a carga do último top set.' : why || 'Manter a prescrição até o esforço alvo ser atingido.';
    }
  }
  void reachedTop;

  const clampReps = (r: number) => clampRepsToExerciseRange(r, i.repsMin, i.repsMax);
  const round = (w: number) => roundToAvailableLoad(w, { step: i.equipmentStep });
  const heavy = topW >= 60 || i.isCompound;
  const overallConf = Math.max(40, Math.min(100, 55 + Math.min(hist.length, 8) * 5 - (lowRec || critical ? 8 : 0)));

  // TR-19: quando a sessão informa as linhas, a prescrição segue EXATAMENTE elas.
  const plan = (i.setPlan ?? []).map((t) => normalizeSetType(t));
  const planned = plan.length > 0;
  const countOf = (t: string) => plan.filter((x) => x === t).length;

  // Nº de aquecimentos/feeders — proporcional à carga/complexidade
  const nWarm = planned ? countOf('aquecimento') : (i.warmupSetsCount ?? (heavy ? 2 : 1));
  const nFeed = planned ? countOf('feeder') : (i.feederSetsCount ?? (topW >= 80 && i.isCompound ? 2 : 1));
  const nWork = planned ? countOf('working') : Math.max(0, i.workingSetsCount);
  const nBack = planned ? countOf('backoff') : 0;
  const nCorr = planned ? countOf('corrective') : 0;
  const hasTop = planned ? countOf('top') > 0 : true;

  const sets: PrescribedSet[] = [];

  // ── Aquecimentos: escada 40% → 60% (reps decrescentes, RIR alto) ──────────
  const warmPcts = nWarm >= 3 ? [0.40, 0.55, 0.65] : nWarm === 2 ? [0.42, 0.58] : [0.5];
  const midReps = clampReps(Math.round((i.repsMin + i.repsMax) / 2));
  const warmReps = nWarm >= 3 ? [i.repsMax, midReps, i.repsMin] : nWarm === 2 ? [i.repsMax, midReps] : [i.repsMax];
  for (let k = 0; k < nWarm; k++) {
    const pct = warmPcts[k];
    const w = round(topW * pct);
    if (w <= 0) continue;
    sets.push({ kind: 'aquecimento', weightKg: w, reps: clampReps(warmReps[k] ?? i.repsMax), targetRir: 5, pctOfTop: Math.round(pct * 100),
      reason: 'Aquecimento — preparar articulações e SNC sem fadiga.', confidence: overallConf });
  }

  // ── Feeders: 68% → 82% (poucas reps, RIR 4+) ──────────────────────────────
  const feedPcts = nFeed >= 2 ? [0.68, 0.82] : [0.72];
  for (let k = 0; k < nFeed; k++) {
    const pct = feedPcts[k];
    const w = round(topW * pct);
    if (w <= 0 || w >= topW) continue;
    sets.push({ kind: 'feeder', weightKg: w, reps: clampReps(i.repsMin), targetRir: 4, pctOfTop: Math.round(pct * 100),
      reason: 'Feeder — aproximar da carga principal com baixa fadiga.', confidence: overallConf });
  }

  // ── Top Set (âncora) ──────────────────────────────────────────────────────
  // O top set é sempre a ÂNCORA do cálculo (os demais saem de uma % dele), mas
  // só entra nas linhas quando a sessão o prescreve (TR-05: isolado/iniciante
  // treina em working, sem série pesada).
  // Fase 2 (10 §2): fadiga localizada ≥ 55 por atividade externa → RIR +1 nas séries efetivas (nunca remove)
  const regionFatigued = (i.regionFatigue ?? 0) >= 55;
  const rirBump = regionFatigued ? 1 : 0;
  const fatigueNote = regionFatigued ? ` Fadiga localizada ${Math.round(i.regionFatigue as number)}/100${i.regionFatigueSource ? ` (${i.regionFatigueSource})` : ''} — RIR +1 hoje.` : '';
  const topRir = safeTargetRir((i.experience as 'beginner' | 'intermediate' | 'advanced') ?? 'intermediate', i.isCompound, 2) + rirBump;
  const topSet: PrescribedSet = { kind: 'top', weightKg: topW, reps: clampReps(topReps), targetRir: topRir, pctOfTop: 100, reason: reason + fatigueNote, confidence: overallConf };
  if (hasTop) sets.push(topSet);

  // ── Working / Back-off: 88–92% do top, degrau leve a cada série (fadiga) ───
  const workReps = clampReps(topReps + 2);
  const startPct = i.isCompound ? 0.90 : 0.92;
  const recDrop = critical ? 0.15 : lowRec ? 0.10 : 0; // recuperação baixa reduz working
  for (let k = 0; k < nWork; k++) {
    const pct = Math.max(0.75, startPct - k * 0.03 - recDrop);
    const w = round(topW * pct);
    sets.push({ kind: 'working', weightKg: w, reps: clampReps(workReps + (k === nWork - 1 ? 1 : 0)), targetRir: (k === nWork - 1 ? 1 : 2) + rirBump, pctOfTop: Math.round(pct * 100),
      reason: (k === nWork - 1 ? 'Última série — manter esforço com técnica; base para progredir.' : 'Working Set — estímulo principal derivado do Top Set e da queda média de performance.') + fatigueNote,
      confidence: overallConf - 3 });
  }

  // ── Back-off: mesmo esforço com menos carga (TR-19) ───────────────────────
  // "Top Set + Back-off" era prometido ao avançado e o Back-off saía sem carga:
  // o motor só emitia aquecimento/feeder/top/working.
  for (let k = 0; k < nBack; k++) {
    const pct = Math.max(0.75, 0.85 - k * 0.03 - recDrop);
    sets.push({ kind: 'backoff', weightKg: round(topW * pct), reps: clampReps(topReps + 3), targetRir: Math.max(1, topRir + 1), pctOfTop: Math.round(pct * 100),
      reason: 'Back-off — mesma qualidade de esforço com menos carga, para somar volume sem repetir o pico.', confidence: overallConf - 3 });
  }
  for (let k = 0; k < nCorr; k++) {
    sets.push({ kind: 'corrective', weightKg: round(topW * 0.5), reps: clampReps(i.repsMax), targetRir: 4, pctOfTop: 50,
      reason: 'Corretiva — padrão de movimento e controle, longe da falha.', confidence: overallConf - 10 });
  }

  // TR-19: quando a sessão informou as linhas, devolve na MESMA ordem delas.
  const ordered = planned
    ? plan.map((t) => {
        const idx = sets.findIndex((x) => normalizeSetType(x.kind) === t);
        return idx >= 0 ? sets.splice(idx, 1)[0] : null;
      }).filter((x): x is PrescribedSet => !!x)
    : sets;

  // TR-17/TR-18: o validador metodológico existia e não era chamado por ninguém.
  const warnings: string[] = [];
  for (const st of ordered) {
    for (const c of validatePrescription({
      setType: toEngineSetType(st.kind), targetRir: st.targetRir ?? null,
      countsAsEffective: isEffectiveSetType(st.kind), restSeconds: null,
      isCompound: i.isCompound, experience: (i.experience as 'beginner' | 'intermediate' | 'advanced') ?? 'intermediate',
    })) {
      if (!c.ok) warnings.push(c.message);
    }
  }

  return { sets: ordered, topSet, strategy, reason, confidence: overallConf, warnings: warnings.length ? [...new Set(warnings)] : undefined } as LoadPrescription;
}

/**
 * Ajuste em tempo real: recalcula o peso dos working sets após o top set real.
 */
export function adjustWorkingAfterTop(topPlanned: PrescribedSet, topActualReps: number, topActualRir: number | null, plannedWorkingKg: number): { weightKg: number; note: string } {
  const short = topActualReps < topPlanned.reps || (topActualRir != null && topActualRir <= 0 && topActualReps <= topPlanned.reps);
  if (short) {
    return { weightKg: roundToIncrement(plannedWorkingKg - loadStep(plannedWorkingKg)), note: 'Top set abaixo do alvo — reduzi o peso dos working sets.' };
  }
  const strong = topActualReps > topPlanned.reps + 1 && (topActualRir == null || topActualRir >= 2);
  if (strong) return { weightKg: plannedWorkingKg, note: 'Top set forte — mantém os working; sobe a carga no próximo treino.' };
  return { weightKg: plannedWorkingKg, note: 'Working sets conforme o plano.' };
}

/**
 * Progressão da ÚLTIMA série (Bloco 8) — a última série não é descartável.
 * Compara a última série atual vs a anterior (reps/RIR/carga) e pontua o progresso
 * mesmo sem aumento de carga (ex.: mesma carga, +1 rep ou +1 RIR = progresso).
 */
export function lastSetPerformanceScore(prev: SetPerf | null, cur: SetPerf): { score: number; note: string } {
  if (!prev) return { score: 50, note: 'Primeira referência para a última série.' };
  let score = 50;
  if (cur.weightKg > prev.weightKg) score += 25;
  else if (cur.weightKg < prev.weightKg) score -= 15;
  if (cur.reps > prev.reps) score += 15;
  else if (cur.reps < prev.reps) score -= 15;
  const rc = cur.rir, rp = prev.rir;
  if (rc != null && rp != null) { if (rc > rp) score += 10; else if (rc < rp) score -= 5; }
  score = Math.max(0, Math.min(100, score));
  const note = score >= 60
    ? 'Última série evoluiu (carga, reps ou RIR) — progresso real, mesmo sem subir carga.'
    : score >= 45 ? 'Última série estável.' : 'Última série caiu — atenção à fadiga acumulada.';
  return { score, note };
}
