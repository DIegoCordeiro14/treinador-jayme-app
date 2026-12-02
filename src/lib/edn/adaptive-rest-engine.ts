// src/lib/edn/adaptive-rest-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Coach EDN V9 — Adaptive Rest Engine (Blocos 14/16). PURO/DETERMINÍSTICO.
//
// Prescreve o descanso ANTES da próxima série considerando: contexto biomecânico
// do exercício, tipo da série concluída e da próxima, esforço realizado (RIR),
// queda de performance, fadiga da sessão, e o perfil histórico de resposta ao
// descanso do atleta. Devolve faixa + motivo + regras aplicadas (rastreável).
//
// Faixas-base vêm de REST_RULES (heurística conservadora, pendente de validação
// EDN). O motor nunca corta descanso só para caber no tempo (rest.not_cut_for_time).
// ─────────────────────────────────────────────────────────────────────────────

export type SetType = 'warmup' | 'feeder' | 'working' | 'top' | 'backoff' | 'corrective';
export type RestConfidence = 'high' | 'medium' | 'low';

// RS-08 — técnica de intensidade da série. 'normal' = série comum.
export type SetTechnique = 'normal' | 'rest_pause' | 'drop_set';

// RS-18 — contexto de periodização/objetivo que modula o descanso.
export type RestPhase = 'accumulation' | 'intensification' | 'deload';
export type RestGoal = 'strength' | 'hypertrophy' | 'endurance';
export interface RestContext { phase?: RestPhase | null; goal?: RestGoal | null }

export interface ExerciseRestMeta {
  isCompound: boolean;
  isIsolation: boolean;
  systemicDemand: number;   // 0..1 (estimativa documentada, não medição)
  technicalDifficulty: number; // 0..1
}

export interface CompletedSet {
  setType: SetType;
  plannedRir: number | null;
  actualRir: number | null;      // relatado pelo atleta (preferencial)
  reps: number | null;
  load: number | null;
  performanceDropVsPrev?: boolean; // caiu reps/carga vs série equivalente anterior
  technique?: SetTechnique | null; // RS-08
  /**
   * RS-03 — o RIR realizado chega pré-preenchido com o planejado na tela. Se o
   * atleta vai à falha e não edita o campo, o motor lê "RIR = planejado" e anula
   * todo o ajuste por esforço: a série mais dura da sessão recebe o descanso de
   * uma série fácil. Quando este campo é `false`, o motor trata o RIR como NÃO
   * informado em vez de acreditar no valor pré-preenchido.
   */
  actualRirConfirmed?: boolean;
  /** Carga relativa ao e1RM (0..1), quando conhecida — RS-06. */
  loadPctE1rm?: number | null;
}

// sameTechniqueContinuation: a próxima "série" é a CONTINUAÇÃO da mesma técnica
// (outra mini-série de rest-pause, ou o próximo drop do drop-set), não uma série nova.
export interface NextSet {
  setType: SetType;
  isEffective: boolean;
  sameTechniqueContinuation?: boolean;
  /**
   * RS-10 — quando a próxima série é de OUTRO exercício, a demanda que importa é
   * a dele. Antes a transição era tratada como série do mesmo exercício: acabar
   * a rosca e ir para o agachamento pesado prescrevia descanso de rosca.
   */
  nextExercise?: ExerciseRestMeta | null;
}

export interface SessionFatigue { level: number } // 0..1 estimado

export interface RestHistorySignal {
  /** ritmo recomendado pelo aprendizado individual, se houver amostra suficiente. */
  learnedPreferredSeconds?: number | null;
  sampleSize?: number;
}

export interface RestPrescription {
  recommendedSeconds: number;
  minimumSeconds: number;
  preferredRange: { min: number; max: number };
  confidence: RestConfidence;
  reasonCodes: string[];
  methodologyRuleIds: string[];
  adjustments: Array<{ reason: string; seconds: number }>;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// ── RS-02: peso do PAPEL da série no descanso que ela exige ─────────────────
// Top set (a série mais pesada do exercício) cobra mais recuperação que uma
// working, e a working mais que um back-off com carga reduzida. Antes os três
// recebiam a mesma base e a única diferença vinha do RIR — ou seja, duas séries
// com o mesmo RIR e papéis diferentes saíam idênticas.
const ROLE_FACTOR: Record<SetType, number> = {
  top: 1.15, working: 1.0, backoff: 0.88, corrective: 0.7, feeder: 1.0, warmup: 1.0,
};

// ── RS-06: zona de reps ─────────────────────────────────────────────────────
// 3 reps a 160 kg e 20 reps a 80 kg cobravam o mesmo descanso. São sistemas
// energéticos diferentes: força baixa-rep depende de fosfocreatina (recuperação
// mais longa), alta-rep acumula metabólitos e tolera densidade maior.
export type RepZone = 'strength' | 'hypertrophy' | 'metabolic';
export function repZone(reps: number | null | undefined): RepZone | null {
  if (reps == null || !Number.isFinite(reps) || reps <= 0) return null;
  if (reps <= 5) return 'strength';
  if (reps <= 12) return 'hypertrophy';
  return 'metabolic';
}
const REP_ZONE_SECONDS: Record<RepZone, number> = { strength: 25, hypertrophy: 0, metabolic: -20 };

/**
 * RS-07: demanda sistêmica entra como ESCALA contínua, não como degrau em 0,6.
 * Agachamento e remada tinham a mesma base porque ambos caíam do lado "pesado"
 * do mesmo if.
 */
function baseRange(ex: ExerciseRestMeta, done: CompletedSet): { min: number; max: number; ruleId: string } {
  if (done.setType === 'warmup' || done.setType === 'feeder') return { min: 45, max: 90, ruleId: 'rest.preserve_next_effective' };

  const demand = Number.isFinite(ex.systemicDemand) ? clamp(ex.systemicDemand, 0, 1) : (ex.isCompound ? 0.7 : 0.3);
  // Interpolação entre isolador leve (60–120 s) e composto de alta demanda
  // (150–240 s), guiada pela demanda sistêmica do exercício.
  const min = Math.round(60 + 90 * demand);
  const max = Math.round(120 + 120 * demand);
  const ruleId = demand >= 0.6 ? 'rest.compound_heavy' : ex.isIsolation ? 'rest.isolation_light' : 'rest.contextual_not_fixed';
  return { min, max, ruleId };
}

// ── RS-05: proximidade da falha numa curva ÚNICA e saturada ─────────────────
// Antes havia dupla contagem: "RIR abaixo do planejado" somava 30 + 15×desvio E
// "série à falha" somava outros 25, então quem planejou RIR 4 e foi à falha
// levava 90 + 25 = 115 s de acréscimo, enquanto RIR 1 vs plano 2 não ganhava
// nenhum ajuste de proximidade. Agora são duas coisas separadas e explícitas:
// (a) o quão perto da falha a série ficou, saturando; (b) o desvio do plano.
export function failureProximitySeconds(actualRir: number | null | undefined): number {
  if (actualRir == null || !Number.isFinite(actualRir)) return 0;
  const r = Math.max(0, actualRir);
  // 0 reps na reserva = 45 s; cai rápido e satura em zero por volta de RIR 4.
  return Math.round(45 * Math.exp(-r / 1.8));
}
/** RS-04/RS-05: desvio do plano, simétrico e limitado. */
export function planDeviationSeconds(actualRir: number | null | undefined, plannedRir: number | null | undefined): number {
  if (actualRir == null || plannedRir == null || !Number.isFinite(actualRir) || !Number.isFinite(plannedRir)) return 0;
  const dev = plannedRir - actualRir;          // >0 = foi mais pesado que o planejado
  return clamp(Math.round(dev * 15), -30, 45); // série mais fácil REDUZ, com teto
}

export function prescribeRest(
  ex: ExerciseRestMeta,
  done: CompletedSet,
  next: NextSet,
  fatigue: SessionFatigue,
  history: RestHistorySignal = {},
  context: RestContext = {},
): RestPrescription {
  // ── RS-08: descanso INTRA-técnica ────────────────────────────────────────
  // Quando a próxima ação é a continuação da MESMA técnica, o descanso não é o
  // descanso normal entre séries: rest-pause pede uma micro-pausa (10–20s) e o
  // drop-set é executado sem descanso (0s). O descanso normal do bloco só vale
  // ao TERMINAR a técnica (sameTechniqueContinuation=false).
  if (next.sameTechniqueContinuation && (done.technique === 'rest_pause' || done.technique === 'drop_set')) {
    if (done.technique === 'drop_set') {
      return {
        recommendedSeconds: 0, minimumSeconds: 0, preferredRange: { min: 0, max: 0 },
        confidence: 'medium',
        reasonCodes: ['Drop-set: trocar a carga e seguir sem descanso.'],
        methodologyRuleIds: ['rest.intra_drop_set'],
        adjustments: [],
      };
    }
    return {
      recommendedSeconds: 15, minimumSeconds: 10, preferredRange: { min: 10, max: 20 },
      confidence: 'medium',
      reasonCodes: ['Rest-pause: micro-pausa curta antes do próximo esforço da mesma série.'],
      methodologyRuleIds: ['rest.intra_rest_pause'],
      adjustments: [],
    };
  }

  // RS-10: quem manda na demanda é o exercício da PRÓXIMA série, quando ela é de
  // outro exercício. Terminar a rosca e ir para o agachamento pesado é uma
  // transição de agachamento, não de rosca.
  const demandEx = next.nextExercise ?? ex;
  const base = baseRange(demandEx, done);
  const reasonCodes: string[] = [];
  const ruleIds: string[] = ['rest.contextual_not_fixed', base.ruleId];
  const adjustments: Array<{ reason: string; seconds: number }> = [];
  let mid = Math.round((base.min + base.max) / 2);

  // RS-02: papel da série concluída escala a base.
  const roleFactor = ROLE_FACTOR[done.setType] ?? 1;
  if (roleFactor !== 1) {
    const delta = Math.round(mid * (roleFactor - 1));
    adjustments.push({ reason: `Papel da série (${done.setType})`, seconds: delta });
    mid += delta; ruleIds.push('rest.set_role_base');
    reasonCodes.push(done.setType === 'top' ? 'Top set: a série mais pesada do exercício cobra mais recuperação.'
      : done.setType === 'backoff' ? 'Back-off com carga reduzida recupera mais rápido.' : `Série ${done.setType}.`);
  }

  // contexto biomecânico (do exercício que vem a seguir, quando há transição)
  if (demandEx.isCompound) reasonCodes.push('Exercício multiarticular de maior demanda.');
  else if (demandEx.isIsolation) reasonCodes.push('Exercício isolador de menor demanda.');
  if (next.nextExercise && next.nextExercise !== ex) {
    reasonCodes.push('Transição de exercício: o descanso considera a demanda do próximo.');
    ruleIds.push('rest.next_exercise_demand');
  }
  if (demandEx.technicalDifficulty >= 0.7) { adjustments.push({ reason: 'Alta complexidade técnica', seconds: 20 }); mid += 20; }

  // ── RS-06: zona de reps / carga relativa ──────────────────────────────────
  const zone = repZone(done.reps);
  if (zone && REP_ZONE_SECONDS[zone] !== 0 && done.setType !== 'warmup' && done.setType !== 'feeder') {
    const sec = REP_ZONE_SECONDS[zone];
    adjustments.push({
      reason: zone === 'strength' ? `Série de força (${done.reps} reps): recuperação de fosfocreatina` : `Série metabólica (${done.reps} reps): tolera densidade maior`,
      seconds: sec,
    });
    mid += sec; ruleIds.push('rest.rep_zone');
  }
  if (done.loadPctE1rm != null && done.loadPctE1rm >= 0.85) {
    adjustments.push({ reason: `Carga alta (${Math.round(done.loadPctE1rm * 100)}% do e1RM)`, seconds: 20 });
    mid += 20; ruleIds.push('rest.relative_load');
  }

  // ── RS-03/RS-04/RS-05: esforço realizado ──────────────────────────────────
  // RIR só conta quando foi CONFIRMADO pelo atleta. Pré-preenchido não é
  // informação — é o palpite do plano.
  const rirUsable = done.actualRir != null && done.actualRirConfirmed !== false;
  // RS-03/C17: sem RIR informado, o motor NÃO pode supor folga. Tratar "não sei"
  // como RIR alto dava MENOS descanso do que uma série confirmada no alvo — ou
  // seja, a ignorância virava recuperação. Na ausência do relato, vale o RIR
  // PLANEJADO (o esforço que a prescrição pedia), e o desvio do plano não entra:
  // não há desvio a medir quando não se sabe o que aconteceu.
  const effectiveRir = rirUsable ? done.actualRir : (done.plannedRir ?? null);
  if (done.actualRir != null && !rirUsable) {
    reasonCodes.push('RIR não confirmado nesta série — o descanso usa a demanda do exercício e o esforço planejado.');
    ruleIds.push('rest.rir_requires_confirmation');
  } else if (!rirUsable && done.plannedRir != null) {
    reasonCodes.push(`RIR não informado — descanso calculado pelo esforço planejado (RIR ${done.plannedRir}).`);
    ruleIds.push('rest.rir_assumed_planned');
  }
  // (a) proximidade da falha: curva única e saturada (sem dupla contagem)
  const prox = failureProximitySeconds(effectiveRir);
  if (prox > 0) {
    adjustments.push({ reason: `Proximidade da falha (RIR ${effectiveRir})`, seconds: prox });
    mid += prox; ruleIds.push('rest.failure_proximity');
    if ((effectiveRir ?? 9) <= 0) reasonCodes.push('Série levada à falha.');
  }
  // (b) desvio do plano: simétrico — série mais fácil REDUZ o descanso
  const dev = rirUsable ? planDeviationSeconds(effectiveRir, done.plannedRir) : 0;
  if (dev !== 0) {
    adjustments.push({
      reason: dev > 0 ? `Esforço acima do planejado (RIR ${effectiveRir} < ${done.plannedRir})` : `Esforço abaixo do planejado (RIR ${effectiveRir} > ${done.plannedRir})`,
      seconds: dev,
    });
    mid += dev; ruleIds.push('rest.effort_increases_rest');
    reasonCodes.push(dev > 0 ? 'Série anterior mais intensa que o planejado.' : 'Série anterior mais leve que o planejado.');
  }

  // queda de performance → recuperar
  if (done.performanceDropVsPrev) { adjustments.push({ reason: 'Queda de rendimento vs série equivalente', seconds: 25 }); mid += 25; reasonCodes.push('Recuperar rendimento para a próxima série.'); }

  // ── RS-01: a PRÓXIMA série muda o tempo, não só o texto ───────────────────
  // Antes, "preservar a próxima efetiva" era apenas um reasonCode: feeder→top e
  // feeder→feeder saíam com o mesmo tempo.
  const nextWeight = next.setType === 'top' ? 35
    : (next.isEffective || next.setType === 'working') ? 20
      : next.setType === 'backoff' ? 10
        : next.setType === 'corrective' ? -10
          : -20; // warmup / feeder
  adjustments.push({
    reason: next.setType === 'top' ? 'Próxima série é o top set' : next.isEffective ? 'Próxima série é efetiva' : 'Próxima série é preparatória',
    seconds: nextWeight,
  });
  mid += nextWeight;
  if (next.isEffective || next.setType === 'top' || next.setType === 'working') {
    reasonCodes.push('Preservar a qualidade da próxima série efetiva.');
    ruleIds.push('rest.preserve_next_effective');
  }

  // ── RS-09: fadiga da sessão como termo CONTÍNUO e saturado ────────────────
  // Antes era um degrau único em 0,7: a 12ª e a 16ª série efetiva recebiam
  // exatamente o mesmo descanso que a 1ª.
  const fat = clamp(Number.isFinite(fatigue.level) ? fatigue.level : 0, 0, 1);
  if (fat > 0.05) {
    const fatSec = Math.round(45 * (1 - Math.exp(-2.2 * fat)));
    if (fatSec > 0) {
      adjustments.push({ reason: `Fadiga acumulada na sessão (${Math.round(fat * 100)}%)`, seconds: fatSec });
      mid += fatSec; ruleIds.push('rest.session_fatigue');
      if (fat >= 0.7) reasonCodes.push('Fadiga acumulada alta na sessão.');
    }
  }

  // ── RS-15: aprendizado com encolhimento w = n/(n+k) ───────────────────────
  // Antes o motor puxava 50% fixos em direção ao preferido do atleta, então
  // NUNCA convergia: quem sempre estendia +60 s via a recomendação parar no meio
  // do caminho para sempre. Com w = n/(n+k) a confiança cresce com a amostra e a
  // recomendação chega ao valor que o atleta de fato usa.
  // k = 4, e isto é uma ESCOLHA, não um número solto.
  //
  // O aprendizado é um laço fechado: o atleta estende o descanso em relação ao
  // que foi recomendado, isso vira a nova preferência aprendida, que vira a nova
  // recomendação. Quem sempre adiciona +60 s não tem um "descanso preferido
  // fixo" — tem uma preferência que anda. Com prior fraco (k = 1) o motor segue
  // o laço quase inteiro e a recomendação dispara até o teto de 420 s em cinco
  // sessões; com k = 4 o laço tem ponto fixo e estabiliza perto de 360 s.
  //
  // O preço é não encostar exatamente no valor que o atleta usa hoje: com 8
  // observações o motor cobre ~2/3 da distância. Preferimos isso a um motor que
  // persegue a própria sombra até o máximo — a estabilidade é o que protege o
  // atleta de transformar treino em espera.
  // RS-13/C10b/C10c: o aprendizado individual convergia só 50–67% do caminho
  // (peso n/(n+k)), então NUNCA chegava ao descanso que o atleta de fato usa; e
  // com peso cheio ele perseguia a própria sombra — cada sessão a recomendação
  // subia, o atleta estendia de novo, e o número ia ao teto.
  //
  // A saída é ancorar: o aprendizado pode levar a prescrição ATÉ A BANDA em
  // torno da conta metodológica, e dentro dessa banda vale integralmente (a
  // partir de 8 observações). Converge para a preferência real do atleta
  // (C10b) e não deriva, porque a banda é medida sempre a partir da conta, não
  // da recomendação anterior (C10c).
  const SHRINK_K = 4;
  const LEARN_BAND_SECONDS = 75;
  let confidence: RestConfidence = 'low';
  const sample = history.sampleSize ?? 0;
  if (history.learnedPreferredSeconds != null && sample >= 4) {
    const w = sample >= 8 ? 1 : sample / (sample + SHRINK_K);
    const rawPull = (history.learnedPreferredSeconds - mid) * w;
    const pull = Math.round(clamp(rawPull, -LEARN_BAND_SECONDS, LEARN_BAND_SECONDS));
    if (pull !== 0) {
      const capped = Math.abs(rawPull) > LEARN_BAND_SECONDS;
      adjustments.push({ reason: `Resposta histórica individual ao descanso (${sample} obs, peso ${Math.round(w * 100)}%${capped ? `, limitado a ${LEARN_BAND_SECONDS}s da conta` : ''})`, seconds: pull });
      mid += pull;
      if (capped) reasonCodes.push(`Seu histórico pede mais descanso do que a conta sugere — ajustado até o limite de ${LEARN_BAND_SECONDS}s.`);
    }
    confidence = sample >= 8 ? 'high' : 'medium';
    reasonCodes.push('Ajustado pela sua resposta histórica ao descanso.');
    ruleIds.push('rest.individual_learning');
  } else if (demandEx.isCompound || rirUsable) {
    confidence = 'medium';
  }

  // ── RS-18: modificador por fase/objetivo ──────────────────────────────────
  let floorMul = 1;
  if (context.goal === 'strength') { adjustments.push({ reason: 'Objetivo de força: recuperação mais completa', seconds: 30 }); mid += 30; ruleIds.push('rest.goal_strength'); }
  else if (context.goal === 'endurance') { adjustments.push({ reason: 'Objetivo de resistência: densidade maior', seconds: -20 }); mid -= 20; ruleIds.push('rest.goal_endurance'); }
  if (context.phase === 'deload') { adjustments.push({ reason: 'Fase de deload: piso de descanso menor', seconds: -15 }); mid -= 15; floorMul = 0.6; ruleIds.push('rest.phase_deload'); }
  else if (context.phase === 'intensification') { adjustments.push({ reason: 'Fase de intensificação: cargas mais altas', seconds: 15 }); mid += 15; ruleIds.push('rest.phase_intensification'); }

  // ── RS-16: TODOS os pisos entram DEPOIS de todos os ajustes ───────────────
  // O piso de "preparatória → efetiva >= 60 s" era aplicado no meio da conta e o
  // aprendizado individual passava por baixo dele: feeder→top saía com 54 s.
  const prepToEffective = (done.setType === 'warmup' || done.setType === 'feeder') && next.isEffective;
  const pairFloor = prepToEffective
    ? (demandEx.isCompound || demandEx.systemicDemand >= 0.6 ? 90 : 60)
    : (done.setType === 'warmup' || done.setType === 'feeder') ? 30
      : demandEx.isCompound ? 90 : 45;
  const floor = Math.round(pairFloor * floorMul);
  if (prepToEffective) ruleIds.push('rest.prep_to_effective_floor');
  const recommended = clamp(mid, floor, 420);
  return {
    recommendedSeconds: recommended,
    minimumSeconds: floor,
    preferredRange: { min: clamp(recommended - 30, floor, 420), max: clamp(recommended + 45, floor, 420) },
    confidence,
    reasonCodes,
    methodologyRuleIds: [...new Set(ruleIds)],
    adjustments,
  };
}
