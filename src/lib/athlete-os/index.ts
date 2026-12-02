/**
 * Athlete Operating System (AOS) — EDN V8
 * Camada de coordenação ACIMA dos motores. Não substitui nenhum motor: recebe
 * os fatos já calculados (determinísticos), aplica a HIERARQUIA DE PRIORIDADES,
 * elimina decisões conflitantes, anexa CONFIANÇA + MOTIVO + EVIDÊNCIA e devolve
 * a "próxima melhor ação" única e coerente. (Blocos 1, 5, 6, 13, 14.)
 */

export type RecoveryCategory = 'excellent' | 'good' | 'moderate' | 'low' | 'critical';
export type Domain = 'safety' | 'recovery' | 'injury' | 'overreaching' | 'plateau' | 'training' | 'nutrition' | 'cardio' | 'gamification';
export type DecisionKind = 'reduce' | 'deload' | 'maintain' | 'increase' | 'inform';

// Bloco 5 — hierarquia (quanto maior, mais prioritário)
export const DOMAIN_PRIORITY: Record<Domain, number> = {
  safety: 110, recovery: 100, injury: 95, overreaching: 85, plateau: 70, training: 55, nutrition: 45, cardio: 35, gamification: 10,
};

export interface AthleteDecision {
  domain: Domain;
  kind: DecisionKind;
  action: string;
  confidence: number;         // 0–100 (Bloco 6)
  reason: string;             // Bloco 13
  evidence: string[];         // Bloco 13
  rank: number;               // = DOMAIN_PRIORITY
  suppressed?: boolean;       // Bloco 14
  suppressedBy?: Domain;
}

export interface AOSFacts {
  recoveryCategory: RecoveryCategory;
  recoveryScore: number | null;
  hrvDropPct: number | null;         // negativo = HRV caiu
  sleepHours: number | null;
  injuryRisk: 'none' | 'low' | 'high';
  physicalRestricted: boolean;       // condição física confirmada em recuperação/reabilitação ou com movimento restrito
  recurringDiscomfort: boolean;      // desconforto recorrente detectado
  restrictedRegions?: string[];      // regiões afetadas (para a mensagem)
  overreaching: boolean;             // volume↑ forte + performance↓
  plateau: boolean;                  // peso/força estagnados
  inDeload: boolean;
  cardioLoadRisk: 'baixo' | 'ideal' | 'elevado' | 'alto' | null;
  strengthTrendPct: number | null;
  weightTrendKg: number | null;
  goalIsCut: boolean;
  nutritionScore: number | null;
  adherencePct: number | null;
  weakPointMuscle: string | null;
  prReady: boolean;                  // motor sinaliza que dá pra tentar PR
}

// Confiança: cada evidência disponível adiciona pontos (dado real > estimativa).
function conf(evidence: string[], base = 55): number {
  return Math.max(0, Math.min(100, base + evidence.length * 8));
}

// Bloco 1/13 — constrói as decisões candidatas de cada domínio.
export function buildDecisions(f: AOSFacts): AthleteDecision[] {
  const out: AthleteDecision[] = [];
  const push = (d: Omit<AthleteDecision, 'rank'>) => out.push({ ...d, rank: DOMAIN_PRIORITY[d.domain] });

  // RECUPERAÇÃO
  // Bloco 0 — SEGURANÇA FÍSICA (prioridade máxima).
  if (f.physicalRestricted || f.recurringDiscomfort) {
    const ev = [f.physicalRestricted ? 'condição física ativa' : null, f.recurringDiscomfort ? 'desconforto recorrente' : null].filter(Boolean) as string[];
    const reg = (f.restrictedRegions ?? []).join(', ');
    push({ domain: 'safety', kind: 'reduce', action: `Respeitar restrições físicas${reg ? ' (' + reg + ')' : ''}: evitar movimentos em conflito e não progredir cargas nas regiões afetadas.`, confidence: conf(ev, 80), reason: 'Segurança física tem prioridade sobre qualquer outro objetivo — treinar sobre uma restrição ativa aumenta risco de agravo.', evidence: ev });
  }
  if (f.recoveryCategory === 'critical' || f.recoveryCategory === 'low' || (f.hrvDropPct != null && f.hrvDropPct <= -15)) {
    const ev: string[] = [`recuperação ${f.recoveryCategory}`];
    if (f.hrvDropPct != null) ev.push(`HRV ${f.hrvDropPct}%`);
    if (f.sleepHours != null) ev.push(`sono ${f.sleepHours}h`);
    push({ domain: 'recovery', kind: 'reduce', action: 'Reduzir volume/intensidade hoje e priorizar sono.', confidence: conf(ev, 65), reason: 'Sinais de baixa recuperação — treinar pesado agora piora fadiga e limita a evolução.', evidence: ev });
  }

  // LESÃO
  if (f.injuryRisk === 'high') {
    push({ domain: 'injury', kind: 'reduce', action: 'Evitar progressão e cargas máximas; priorizar técnica/mobilidade.', confidence: 80, reason: 'Risco de lesão elevado — nenhuma progressão deve ser aplicada.', evidence: ['risco de lesão alto'] });
  }

  // OVERREACHING
  if (f.overreaching) {
    push({ domain: 'overreaching', kind: 'deload', action: 'Aplicar deload (-40% volume) esta semana.', confidence: conf(['volume acelerado', 'performance em queda']), reason: 'Volume subiu rápido com performance caindo — fadiga acumulada.', evidence: ['volume↑', 'performance↓'] });
  }

  // PLATÔ
  if (f.plateau) {
    push({ domain: 'plateau', kind: 'inform', action: 'Trocar estímulo / ajustar déficit ou volume para destravar.', confidence: conf(['peso/força estáveis']), reason: 'Estagnação detectada — o estímulo atual não está gerando adaptação.', evidence: ['estagnação'] });
  }

  // TREINO (progressão / PR)
  if (f.prReady) {
    const ev = ['histórico de progressão', 'RIR', 'consistência'];
    push({ domain: 'training', kind: 'increase', action: 'Tentar novo PR / subir carga no exercício principal.', confidence: conf(ev, 60), reason: 'Progressão consistente indica prontidão para subir carga.', evidence: ev });
  }
  if (f.weakPointMuscle) {
    push({ domain: 'training', kind: 'increase', action: `Especializar ${f.weakPointMuscle} (+frequência/volume).`, confidence: conf(['evolução de volume por grupo']), reason: `${f.weakPointMuscle} está atrasado vs os demais grupos.`, evidence: ['volume por músculo'] });
  }

  // NUTRIÇÃO
  // IN-01d: o gatilho exigia perda rápida E força caindo mais de 5% — e ignorava
  // a recuperação. O orquestrador então reduzia o treino de hoje sem dizer nada
  // sobre a comida, deixando a decisão nutricional para outro motor que, isolado,
  // mandava apertar o déficit. Agora a combinação basta: em corte, recuperação
  // ruim OU força caindo já pede conter o déficit, junto da redução de carga.
  const energyStress = f.goalIsCut && (
    (f.weightTrendKg != null && f.weightTrendKg < -1.2)
    || f.recoveryCategory === 'low' || f.recoveryCategory === 'critical'
    || (f.strengthTrendPct != null && f.strengthTrendPct <= -3)
    || f.cardioLoadRisk === 'alto' || f.cardioLoadRisk === 'elevado'
  );
  const energyEv = [
    f.weightTrendKg != null && f.weightTrendKg < -1.2 ? 'peso↓ rápido' : null,
    f.strengthTrendPct != null && f.strengthTrendPct <= -3 ? 'força↓' : null,
    f.recoveryCategory === 'low' || f.recoveryCategory === 'critical' ? `recuperação ${f.recoveryCategory}` : null,
    f.cardioLoadRisk === 'alto' || f.cardioLoadRisk === 'elevado' ? `cardio ${f.cardioLoadRisk}` : null,
    f.sleepHours != null && f.sleepHours < 6 ? `sono ${f.sleepHours}h` : null,
  ].filter(Boolean) as string[];
  if (energyStress && energyEv.length >= 2) {
    push({ domain: 'nutrition', kind: 'reduce', action: 'Conter o déficit e reforçar proteína/carboidrato ao redor do treino.', confidence: conf(energyEv), reason: `Carga total alta com energia baixa (${energyEv.join(', ')}) — aprofundar o déficit agora custa músculo e recuperação, não gordura a mais.`, evidence: energyEv });
  } else if (f.adherencePct != null && f.adherencePct < 50) {
    push({ domain: 'nutrition', kind: 'inform', action: 'Melhorar a aderência: registrar as refeições.', confidence: conf(['registros alimentares']), reason: 'Sem dados de alimentação, o ajuste fica no escuro.', evidence: [`aderência ${Math.round(f.adherencePct)}%`] });
  }

  // CARDIO
  if (f.cardioLoadRisk === 'alto') {
    push({ domain: 'cardio', kind: 'reduce', action: 'Segurar a progressão de km nesta semana.', confidence: conf(['ACWR']), reason: 'Carga de corrida acima do recomendado (risco de lesão).', evidence: ['ACWR alto'] });
  }

  if (!out.length) {
    push({ domain: 'training', kind: 'maintain', action: 'Manter o plano — sem ajustes necessários agora.', confidence: 60, reason: 'Nenhum sinal crítico nos dados atuais.', evidence: ['estado estável'] });
  }
  return out;
}

export interface AOSResult {
  decisions: AthleteDecision[];      // ordenadas por prioridade (com suprimidas marcadas)
  nextBestAction: AthleteDecision;   // decisão única do sistema
  conflictsResolved: number;
}

// Bloco 5/14 — ordena por prioridade e SUPRIME decisões conflitantes.
export function orchestrate(f: AOSFacts): AOSResult {
  const decisions = buildDecisions(f).sort((a, b) => b.rank - a.rank);

  const safetyBlocks = f.physicalRestricted || f.recurringDiscomfort;
  const recoveryBlocks = f.recoveryCategory === 'critical' || f.recoveryCategory === 'low' || (f.hrvDropPct != null && f.hrvDropPct <= -15);
  const injuryBlocks = f.injuryRisk === 'high';
  const deloadBlocks = f.inDeload || f.overreaching;

  let conflictsResolved = 0;
  for (const d of decisions) {
    if (d.domain === 'safety') continue;               // a própria decisão de segurança nunca é suprimida
    if (d.kind !== 'increase') continue;
    // Bloco 14 — proibições: nada de aumentar carga/volume/intensidade sob esses estados.
    // SEGURANÇA FÍSICA em 1º: suprime inclusive quando a recuperação estaria ok.
    if (safetyBlocks) { d.suppressed = true; d.suppressedBy = 'safety'; conflictsResolved++; }
    else if (recoveryBlocks) { d.suppressed = true; d.suppressedBy = 'recovery'; conflictsResolved++; }
    else if (injuryBlocks) { d.suppressed = true; d.suppressedBy = 'injury'; conflictsResolved++; }
    else if (deloadBlocks) { d.suppressed = true; d.suppressedBy = 'overreaching'; conflictsResolved++; }
  }

  const nextBestAction = decisions.find((d) => !d.suppressed) ?? decisions[0];
  return { decisions, nextBestAction, conflictsResolved };
}
