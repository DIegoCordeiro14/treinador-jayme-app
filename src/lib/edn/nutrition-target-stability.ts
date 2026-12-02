// nutrition-target-stability.ts
// ─────────────────────────────────────────────────────────────────────────────
// NU-04 / NU-05 — A META PRECISA SER ESTÁVEL *E* PRECISA SE MOVER.
//
// Dois defeitos opostos conviviam no autopilot:
//
//  (a) NU-05 — a meta era recalculada do zero a cada pesagem. Ruído de ±0,4 kg
//      mexia na TMB, a meta mudava alguns kcal e CADA mudança virava "pendente
//      de confirmação". Em 90 dias de uso normal isso dava ~80 pedidos de
//      confirmação para variações de 7 a 9 kcal — o atleta aprende a ignorar o
//      aviso, e aí ignora também o que importa.
//
//  (b) NU-04 — ao mesmo tempo, o diagnóstico podia dizer "platô, recalcular as
//      metas" por dois meses seguidos sem que um único kcal mudasse. O ciclo
//      nunca fechava: diagnóstico e calibração eram leitura, não ação.
//
// Este motor resolve os dois com uma regra só: a meta vigente é mantida por
// padrão; uma NOVA proposta só nasce quando a diferença passa a banda morta E o
// intervalo mínimo desde a última proposta, ou quando o diagnóstico pede um
// passo gradual. O passo é de 100–150 kcal, cumulativo por ciclo, com teto.
//
// Direção de segurança (devolver comida) não espera o intervalo mínimo: deixar
// alguém subalimentado por 14 dias porque "a meta mudou recentemente" seria usar
// a histerese contra o atleta.
//
// Nada aqui grava nada: a proposta sempre vai para confirmação humana.
// Puro/determinístico.
// ─────────────────────────────────────────────────────────────────────────────

import type { RecommendedAction } from './nutrition-decision-engine';

/** Banda morta: diferenças menores que isto não viram proposta (NU-05). */
export const DEADBAND_KCAL = 75;
export const DEADBAND_PCT = 0.03;
/** Intervalo mínimo entre propostas de meta, em dias (NU-05). */
export const MIN_INTERVAL_DAYS = 14;
/** Passo gradual de ajuste por ciclo (NU-04). */
export const STEP_RESTRICT_KCAL = 100;   // apertar (platô, superávit rápido)
export const STEP_RELEASE_KCAL = 150;    // devolver comida (segurança)
/** Teto acumulado do ajuste por diagnóstico, nas duas direções. */
export const MAX_DIAGNOSIS_SHIFT_KCAL = 300;

const DAY = 86400000;

export interface TargetProposalInput {
  /** Meta vigente, confirmada pelo atleta. null = ainda não há meta confirmada. */
  standingKcal: number | null;
  /** Desde quando a meta vigente está valendo (epoch ms). */
  standingSinceMs: number | null;
  /** Meta recalculada pelo motor com o peso de TENDÊNCIA (não a última pesagem). */
  computedKcal: number;
  /** Ação recomendada pelo motor de diagnóstico. */
  action: RecommendedAction | null;
  /** O diagnóstico autoriza mexer em número (confiança/aderência suficientes). */
  adjustmentAllowed: boolean;
  /** Dias consecutivos no mesmo estado que pede ajuste. */
  daysInStateInRow?: number | null;
  /** TDEE observado pela calibração, quando ela própria autoriza ajuste (NU-04). */
  calibratedTdee?: number | null;
  /** TDEE previsto pela fórmula — base de comparação da calibração. */
  predictedTdee?: number | null;
  /** Piso de segurança da meta (NU-01). A proposta nunca desce abaixo dele. */
  floorKcal: number;
  /**
   * PR-05c — o peso canônico está em disputa (duas pesagens recentes discordam,
   * ou a leitura contradiz o histórico). Enquanto o atleta não disser qual vale,
   * nenhuma meta nova nasce: mudar o prato por causa de um número duvidoso é
   * pior do que manter o plano por mais alguns dias.
   */
  weightUnconfirmed?: boolean;
  nowMs?: number;
}

export interface TargetProposal {
  /** Meta a EXIBIR agora (vigente quando não há proposta nova). */
  kcal: number;
  /** Há uma proposta de mudança aguardando confirmação? */
  propose: boolean;
  /** Diferença proposta vs vigente (0 quando não há proposta). */
  deltaKcal: number;
  /** Direção do que o ajuste faz com a comida. */
  direction: 'restrict' | 'release' | 'none';
  /** Pulou o intervalo mínimo por ser direção de segurança. */
  urgent: boolean;
  /** Por que mudou — ou por que NÃO mudou. Texto para o atleta. */
  reason: string;
  /** Quando houver proposta travada, o que a travou. */
  blockedBy: 'deadband' | 'min_interval' | 'not_allowed' | 'weight_unconfirmed' | null;
  /** Dias até a próxima janela de proposta, quando travado pelo intervalo. */
  daysUntilEligible: number | null;
}

/** Ações que pedem apertar a conta (restringir). */
const RESTRICT_ACTIONS: RecommendedAction[] = ['recalculate_targets', 'review_surplus'];
/** Ações que pedem devolver comida (segurança). */
const RELEASE_ACTIONS: RecommendedAction[] = ['reduce_deficit'];

/**
 * Deslocamento gradual vindo do diagnóstico (NU-04): um passo por ciclo de 14
 * dias no estado, com teto. Sem dias informados, vale um passo.
 */
export function diagnosisShiftKcal(action: RecommendedAction | null, daysInStateInRow: number | null | undefined): number {
  if (!action) return 0;
  const cycles = Math.max(1, Math.floor((daysInStateInRow ?? MIN_INTERVAL_DAYS) / MIN_INTERVAL_DAYS));
  if (RESTRICT_ACTIONS.includes(action)) {
    return -Math.min(MAX_DIAGNOSIS_SHIFT_KCAL, cycles * STEP_RESTRICT_KCAL);
  }
  if (RELEASE_ACTIONS.includes(action)) {
    return Math.min(MAX_DIAGNOSIS_SHIFT_KCAL + STEP_RELEASE_KCAL, cycles * STEP_RELEASE_KCAL);
  }
  return 0;
}

/**
 * Deslocamento vindo do TDEE observado (NU-04): move a meta na direção da
 * evidência, mas no máximo um passo por vez — calibração não dá cavalo de pau.
 */
export function calibrationShiftKcal(calibratedTdee: number | null | undefined, predictedTdee: number | null | undefined): number {
  if (calibratedTdee == null || predictedTdee == null || predictedTdee <= 0) return 0;
  const diff = calibratedTdee - predictedTdee;
  const cap = STEP_RELEASE_KCAL;
  return Math.round(Math.max(-cap, Math.min(cap, diff)));
}

export function proposeTarget(i: TargetProposalInput): TargetProposal {
  const nowMs = i.nowMs ?? Date.now();
  const standing = i.standingKcal;

  // Sem meta vigente: a primeira meta não é "mudança", é a meta.
  if (standing == null || standing <= 0) {
    return {
      kcal: Math.max(i.floorKcal, i.computedKcal), propose: true,
      deltaKcal: 0, direction: 'none', urgent: false,
      reason: 'Primeira meta calculada a partir do seu peso de tendência.',
      blockedBy: null, daysUntilEligible: null,
    };
  }

  // PR-05c: peso em disputa não move meta. A meta vigente continua valendo e a
  // tela pede a confirmação da pesagem — a conta volta sozinha no dia seguinte.
  if (i.weightUnconfirmed) {
    return {
      kcal: standing, propose: false, deltaKcal: 0, direction: 'none', urgent: false,
      reason: `Meta mantida em ${standing} kcal: há duas pesagens recentes que não combinam. Confirme qual delas vale e a conta se ajusta.`,
      blockedBy: 'weight_unconfirmed', daysUntilEligible: null,
    };
  }

  const diagShift = i.adjustmentAllowed ? diagnosisShiftKcal(i.action, i.daysInStateInRow) : 0;
  const calibShift = i.adjustmentAllowed ? calibrationShiftKcal(i.calibratedTdee, i.predictedTdee) : 0;

  // Diagnóstico e calibração são DELTA sobre o plano vigente, não sobre o
  // recálculo. Se o passo saísse do recálculo (que não se move quando o peso não
  // se move), o platô renderia um único ajuste e depois travaria na banda morta
  // para sempre — o ciclo voltaria a não fechar. Partindo da meta vigente, cada
  // intervalo de 14 dias pode dar um passo, e o piso de segurança (NU-01) é o
  // que interrompe a descida. Todo passo passa pela confirmação do atleta.
  const shift = diagShift + calibShift;
  const raw = shift !== 0 ? standing + shift : i.computedKcal;
  const candidate = Math.max(i.floorKcal, Math.round(raw / 5) * 5); // passo de 5 kcal: nada de meta "2018"
  // A banda morta julga a diferença REAL, não a arredondada: senão um Δ de 74
  // kcal viraria 75 pelo arredondamento e furaria a própria banda.
  const rawDelta = Math.max(i.floorKcal, raw) - standing;
  const delta = candidate - standing;
  const direction: TargetProposal['direction'] = delta < 0 ? 'restrict' : delta > 0 ? 'release' : 'none';
  const urgent = delta > 0 && diagShift > 0; // devolver comida por segurança

  const deadband = Math.max(DEADBAND_KCAL, Math.round(standing * DEADBAND_PCT));
  const daysSince = i.standingSinceMs != null ? Math.floor((nowMs - i.standingSinceMs) / DAY) : MIN_INTERVAL_DAYS;
  const daysUntilEligible = Math.max(0, MIN_INTERVAL_DAYS - daysSince);

  const keep = (blockedBy: TargetProposal['blockedBy'], reason: string): TargetProposal => ({
    kcal: standing, propose: false, deltaKcal: 0, direction: 'none', urgent: false,
    reason, blockedBy, daysUntilEligible: blockedBy === 'min_interval' ? daysUntilEligible : null,
  });

  // A proposta que ENCOSTA no piso de segurança (NU-01) nunca é descartada pela
  // banda morta: o último passo rumo ao piso costuma ser curto, e deixá-lo de
  // fora travava o plano acima do piso para sempre.
  const atFloor = candidate === i.floorKcal && standing > i.floorKcal;
  if (!atFloor && Math.abs(rawDelta) < deadband) {
    return keep('deadband', `Meta mantida em ${standing} kcal: o recálculo deu ${candidate} kcal, diferença de ${Math.abs(Math.round(rawDelta))} kcal — dentro da variação normal de pesagem, não vale mudar o plano.`);
  }
  if (!urgent && daysSince < MIN_INTERVAL_DAYS) {
    return keep('min_interval', `Meta mantida em ${standing} kcal por mais ${daysUntilEligible} dia(s): uma meta precisa de ao menos ${MIN_INTERVAL_DAYS} dias para mostrar efeito antes de mudar de novo.`);
  }

  const parts: string[] = [];
  if (diagShift < 0) parts.push(`o diagnóstico pede apertar ${Math.abs(diagShift)} kcal`);
  if (diagShift > 0) parts.push(`a recuperação/ritmo pede devolver ${diagShift} kcal`);
  if (calibShift !== 0) parts.push(`o gasto observado ficou ${calibShift > 0 ? 'acima' : 'abaixo'} do previsto (${calibShift > 0 ? '+' : ''}${calibShift} kcal)`);
  if (!parts.length) parts.push('seu peso de tendência mudou o bastante para mexer na conta');

  return {
    kcal: candidate, propose: true, deltaKcal: delta, direction, urgent,
    reason: `Proposta: ${standing} → ${candidate} kcal (${delta > 0 ? '+' : ''}${delta}) porque ${parts.join(' e ')}. Só vale depois da sua confirmação.`,
    blockedBy: null, daysUntilEligible: null,
  };
}
