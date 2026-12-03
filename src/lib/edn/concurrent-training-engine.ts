// concurrent-training-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS §3/§4 — Concurrent Training Engine (atleta híbrido).
//
// Detecta interferência entre força e endurance, calcula loads e risco, e sugere
// distribuição/ordem/distância entre sessões concorrentes (ex: afastar intervalado
// 24h de perna pesada). Puro/determinístico. Alimenta o Athlete OS.
// ─────────────────────────────────────────────────────────────────────────────

export interface SessionSlot {
  weekday: number;                 // 0..6
  kind: 'strength_legs' | 'strength_upper' | 'run_easy' | 'run_interval' | 'run_long' | 'cycling' | 'swimming' | 'hiit' | 'rest';
  intensity?: 'low' | 'moderate' | 'high';
  /**
   * Fase 2 (docs/multisport-intelligence/10 §4): modalidade canônica e demanda por região (0–100) do
   * perfil sp-1 × intensidade real. Quando presente, decide a interferência no lugar da tabela por `kind`
   * (boxe/Jiu-Jitsu deixam de entrar como "corrida leve" — F12) e habilita o conflito de superiores/pegada.
   */
  modalityId?: string | null;
  demand?: { lower: number; upper: number; grip: number; systemic: number; known?: boolean } | null;
  label?: string | null;
}

export interface ConcurrentInput {
  sessions: SessionSlot[];
  priority: 'hypertrophy_first' | 'race_first' | 'balanced';
  recentLegVolumeHigh?: boolean;
  doms?: boolean;                  // dor muscular tardia ativa
  // CA-12/TC-30: a recuperação do atleta pesa no risco — o mesmo calendário é mais
  // perigoso com recuperação baixa do que com recuperação boa.
  recoveryCategory?: 'excellent' | 'good' | 'moderate' | 'low' | 'critical' | null;
}

export type InterferenceRisk = 'low' | 'moderate' | 'high';

export interface ConcurrentResult {
  concurrentLoad: number;          // 0..100
  strengthLoad: number;
  enduranceLoad: number;
  interferenceRisk: InterferenceRisk;
  conflicts: { dayA: number; dayB: number; reason: string }[];
  recommendations: string[];
}

const LOAD: Record<SessionSlot['kind'], { s: number; e: number }> = {
  strength_legs: { s: 30, e: 0 }, strength_upper: { s: 20, e: 0 },
  run_easy: { s: 0, e: 12 }, run_interval: { s: 5, e: 28 }, run_long: { s: 8, e: 25 },
  cycling: { s: 5, e: 18 }, swimming: { s: 0, e: 15 }, hiit: { s: 5, e: 30 }, rest: { s: 0, e: 0 },
};

const dayDist = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));

// CA-18: classifica uma sessão como endurance FORTE para interferência, com peso por
// modalidade e intensidade (corrida > bike; alta > moderada). Impacto mecânico da
// corrida é o pior para a perna; bike/natação só pesam quando em alta intensidade.
function hardEndurance(s: SessionSlot): { hard: boolean; weight: number; label: string } {
  // Fase 2: demanda real da modalidade manda quando existe (perna ≥ 55 e intensidade conhecida)
  if (s.demand && s.kind !== 'strength_legs' && s.kind !== 'strength_upper' && s.kind !== 'rest') {
    const name = s.label ?? s.modalityId ?? s.kind;
    if (s.demand.known === false) return { hard: false, weight: 0, label: `${name} (sem intensidade)` };
    if (s.demand.lower >= 55) return { hard: true, weight: Math.min(1, s.demand.lower / 80), label: `${name} (pernas ${s.demand.lower})` };
    return { hard: false, weight: 0, label: '' };
  }
  if (s.kind === 'run_interval' || s.kind === 'run_long') return { hard: true, weight: 1.0, label: 'corrida forte' };
  if (s.kind === 'hiit') return { hard: true, weight: 0.9, label: 'HIIT' };
  // uma rodagem executada em alta intensidade (FC medida) é endurance forte, qualquer que seja o rótulo
  if (s.kind === 'run_easy' && s.intensity === 'high') return { hard: true, weight: 0.9, label: 'corrida intensa' };
  if ((s.kind === 'cycling' || s.kind === 'swimming') && s.intensity === 'high') return { hard: true, weight: 0.5, label: s.kind === 'cycling' ? 'bike intensa' : 'natação intensa' };
  return { hard: false, weight: 0, label: '' };
}

export function analyzeConcurrent(i: ConcurrentInput): ConcurrentResult {
  const sessions = i.sessions ?? [];
  let strengthLoad = 0, enduranceLoad = 0;
  for (const s of sessions) {
    if (s.demand && s.kind !== 'strength_legs' && s.kind !== 'strength_upper' && s.kind !== 'rest') {
      // Fase 2: carga do slot pela demanda sistêmica real (0–100 → 0–30, mesma escala da tabela)
      enduranceLoad += Math.round(s.demand.systemic * 0.3);
      continue;
    }
    const l = LOAD[s.kind] ?? { s: 0, e: 0 }; strengthLoad += l.s; enduranceLoad += l.e;
  }
  strengthLoad = Math.min(100, strengthLoad); enduranceLoad = Math.min(100, enduranceLoad);
  const concurrentLoad = Math.min(100, Math.round(strengthLoad * 0.5 + enduranceLoad * 0.5 + Math.min(strengthLoad, enduranceLoad) * 0.2));

  // conflitos: interferência neuromuscular = perna pesada + endurance forte a <24h
  // (CA-18: corrida, HIIT e bike/natação de alta intensidade; peso por modalidade).
  const conflicts: ConcurrentResult['conflicts'] = [];
  const legs = sessions.filter((s) => s.kind === 'strength_legs');
  const hard = sessions.map((s) => ({ s, h: hardEndurance(s) })).filter((x) => x.h.hard);
  let heavyConflicts = 0;
  for (const L of legs) for (const { s: R, h } of hard) {
    if (dayDist(L.weekday, R.weekday) <= 1) {
      const strong = h.weight >= 0.9;
      if (strong) heavyConflicts++;
      conflicts.push({ dayA: L.weekday, dayB: R.weekday, reason: `Perna pesada e ${h.label} a menos de 24h — ${strong ? 'alta' : 'moderada'} interferência neuromuscular.` });
    }
  }
  // Fase 2 (10 §4): conflito de superiores/pegada — luta, natação, escalada, remo com demanda alta
  // a <24 h de um treino de superiores. Só com intensidade conhecida (BLOCO 15).
  const uppers = sessions.filter((s) => s.kind === 'strength_upper');
  const upperHard = sessions.filter((s) => s.demand && s.demand.known !== false && s.kind !== 'strength_legs' && s.kind !== 'strength_upper' && (s.demand.upper >= 55 || s.demand.grip >= 55));
  for (const U of uppers) for (const R of upperHard) {
    if (dayDist(U.weekday, R.weekday) <= 1) {
      const d = R.demand!;
      const what = d.grip >= 55 && d.grip >= d.upper ? `pegada ${d.grip}` : `superiores ${d.upper}`;
      conflicts.push({ dayA: U.weekday, dayB: R.weekday, reason: `Superiores e ${R.label ?? R.modalityId ?? 'atividade'} (${what}) a menos de 24h — fadiga localizada de ${d.grip >= 55 ? 'pegada/antebraço' : 'membros superiores'}; RIR +1 em puxadas.` });
    }
  }

  const recoveryPoor = i.recoveryCategory === 'low' || i.recoveryCategory === 'critical';
  let interferenceRisk: InterferenceRisk = 'low';
  if (heavyConflicts >= 2 || (conflicts.length && (i.recentLegVolumeHigh || i.doms || recoveryPoor))) interferenceRisk = 'high';
  else if (conflicts.length >= 1) interferenceRisk = 'moderate';
  else if (concurrentLoad >= 75) interferenceRisk = 'moderate';
  // sem conflito de calendário, a recuperação baixa sobre carga concorrente alta já é risco
  else if (recoveryPoor && concurrentLoad >= 55) interferenceRisk = 'moderate';

  const recommendations: string[] = [];
  const legConflicts = conflicts.filter((c) => /Perna pesada/.test(c.reason)).length;
  const upperConflicts = conflicts.length - legConflicts;
  if (upperConflicts) recommendations.push('Afastar a atividade de superiores/pegada forte pelo menos 24h do treino de superiores, ou trocar puxadas livres por variantes com apoio nesse dia.');
  if (legConflicts) {
    recommendations.push(hard.some((x) => x.s.demand) ? 'Afastar a atividade de pernas forte pelo menos 24h do treino de pernas pesado.' : 'Afastar a sessão de corrida forte pelo menos 24h do treino de pernas pesado.');
    if (i.priority === 'hypertrophy_first') recommendations.push('Hipertrofia é prioridade: no dia seguinte à perna, corrida leve Z2 (não intervalado).');
    if (i.priority === 'race_first') recommendations.push('Prova é prioridade: reduzir volume de pernas na semana da sessão-chave de corrida.');
  }
  if (i.doms) recommendations.push('DOMS ativo — evitar cargas altas de impacto até a recuperação.');
  if (recoveryPoor) recommendations.push('Recuperação baixa — nesta semana, uma das duas frentes mantém o volume em vez de subir.');
  if (i.recentLegVolumeHigh) recommendations.push('Volume recente de pernas alto — segurar o impacto do cardio até consolidar.');
  if (!recommendations.length) recommendations.push('Distribuição concorrente equilibrada — manter.');

  return { concurrentLoad, strengthLoad, enduranceLoad, interferenceRisk, conflicts, recommendations };
}

// ─── CA-19: propor semana reorganizada ───────────────────────────────────────
// Move as sessões de endurance forte em conflito para o dia mais LONGE das pernas,
// preservando o número e o tipo de sessões (mesmo estímulo semanal). Determinístico.
export interface ScheduleMove { kind: SessionSlot['kind']; from: number; to: number }
export interface ScheduleProposal {
  sessions: SessionSlot[];
  moves: ScheduleMove[];
  beforeConflicts: number;
  afterConflicts: number;
  note: string;
}

export function proposeConcurrentSchedule(i: ConcurrentInput): ScheduleProposal {
  const before = analyzeConcurrent(i).conflicts.length;
  const sessions: SessionSlot[] = i.sessions.map((s) => ({ ...s }));
  const moves: ScheduleMove[] = [];

  const legsDays = sessions.filter((s) => s.kind === 'strength_legs').map((s) => s.weekday);
  const minDistToLegs = (day: number) => legsDays.length ? Math.min(...legsDays.map((L) => dayDist(day, L))) : 7;
  const occupied = new Set(sessions.map((s) => s.weekday));

  // sessões de endurance forte que estão a <=1 dia de alguma perna
  const conflicting = sessions.filter((s) => hardEndurance(s).hard && legsDays.some((L) => dayDist(s.weekday, L) <= 1));
  // processa primeiro as de maior peso (corrida > HIIT > bike)
  conflicting.sort((a, b) => hardEndurance(b).weight - hardEndurance(a).weight);

  for (const sess of conflicting) {
    // melhor dia livre: maximiza a distância às pernas (>=2); empate → dia mais cedo
    let best = -1, bestDist = -1;
    for (let d = 0; d < 7; d++) {
      if (occupied.has(d) && d !== sess.weekday) continue;      // não empilhar em dia já usado
      const dist = minDistToLegs(d);
      if (dist > bestDist) { bestDist = dist; best = d; }
    }
    if (best >= 0 && bestDist >= 2 && best !== sess.weekday) {
      occupied.delete(sess.weekday);
      moves.push({ kind: sess.kind, from: sess.weekday, to: best });
      sess.weekday = best;
      occupied.add(best);
    }
  }

  const after = analyzeConcurrent({ ...i, sessions }).conflicts.length;
  const note = moves.length === 0
    ? (before === 0 ? 'Semana já está sem conflitos de interferência.' : 'Não há dia livre suficiente para afastar as sessões sem reduzir o estímulo — considere trocar a intensidade de uma sessão.')
    : `Movi ${moves.length} sessão(ões) para afastar endurance forte das pernas, mantendo o mesmo número de sessões. Conflitos: ${before} → ${after}.`;

  return { sessions, moves, beforeConflicts: before, afterConflicts: after, note };
}
