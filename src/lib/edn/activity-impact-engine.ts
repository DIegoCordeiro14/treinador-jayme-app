// activity-impact-engine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS §17 — Activity Impact Engine.
//
// Cada atividade gera um IMPACTO no AthleteState: training load + fadiga por região
// (membros inferiores/superiores, core, pegada, sistema central). Assim uma pedalada
// forte influencia o treino de pernas, uma rola de Jiu-Jitsu influencia puxadas, etc.
// Puro/determinístico. Alimenta o fatigue-state-engine / adaptive-session-engine.
//
// Fase 2 (docs/multisport-intelligence/10): quando a atividade traz `modalityId`, a
// distribuição e a intensidade vêm do perfil fisiológico sp-1 (src/lib/sports/profiles)
// via Multisport Load Engine — fim do `kind:'running'` para tudo (F4). Sem `modalityId`,
// o comportamento legado por `kind` é mantido (compatibilidade com os testes e telas).
// Regra BLOCO 15: sem intensidade (FC ou RPE) e sem tipo de sessão, o impacto é
// marcado `intensityKnown=false` — o consumidor não reduz volume só pelo nome.
// ─────────────────────────────────────────────────────────────────────────────
import { getProfile, modulateBySession } from '../sports/profiles';
import { computeMultisportLoad } from '../sports/load-engine';
import { getModality, labelOf, type ModalityId } from '../sports/catalog';
import { activityKindOf } from '../sports/legacy-map';

export type ActivityKind = 'running' | 'walking' | 'cycling' | 'swimming' | 'hiit' | 'rowing' | 'strength' | 'other';

export interface ActivityImpactInput {
  kind?: ActivityKind;              // legado; derivado de modalityId quando ausente
  modalityId?: ModalityId | null;   // Fase 2: modalidade canônica do catálogo
  sessionType?: string | null;      // technical | rolling | sparring | class | interval | ...
  rpe?: number | null;              // 1–10 informado pelo atleta
  durationMin: number;
  distanceKm?: number | null;
  avgHrPctMax?: number | null;      // 0..1 (intensidade relativa)
  elevationGainM?: number | null;
  strengthMuscles?: string[];       // se kind='strength'
  maxHrRef?: number | null;         // para TRIMP (nunca inventado aqui)
}

export interface ActivityImpact {
  trainingLoad: number;             // 0..100
  lowerBodyFatigue: number;         // 0..100
  upperBodyFatigue: number;
  centralFatigue: number;           // sistema nervoso/cardiovascular
  coreFatigue: number;              // Fase 2
  gripFatigue: number;              // Fase 2
  note: string;
  /** Fase 2 — de onde veio a distribuição e se a intensidade era conhecida. */
  source: 'profile' | 'legacy_kind';
  modalityId: ModalityId | null;
  intensityKnown: boolean;
  halfLifeHours: number;
}

// distribuição base de fadiga por modalidade (lower, upper, central) — soma ~1 (legado)
const DISTRIB: Record<ActivityKind, [number, number, number]> = {
  running: [0.7, 0.05, 0.25],
  walking: [0.5, 0.05, 0.1],
  cycling: [0.55, 0.05, 0.25],
  swimming: [0.2, 0.5, 0.2],
  hiit: [0.45, 0.25, 0.4],
  rowing: [0.35, 0.4, 0.3],
  strength: [0.4, 0.4, 0.35],
  other: [0.4, 0.2, 0.25],
};

const clamp100 = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
export const LEGACY_HALF_LIFE_HOURS = 36;

/** Meia-vida da fadiga local pelo perfil (prior sp-1); legado 36 h. Mínimo 6 h (mobilidade/recuperação ativa). */
export function halfLifeFor(modalityId: ModalityId | null | undefined): number {
  const p = getProfile(modalityId);
  if (!p) return LEGACY_HALF_LIFE_HOURS;
  const mid = (p.recoveryBaseH.min + p.recoveryBaseH.max) / 2;
  return Math.max(6, Math.min(72, mid || 6));
}

export function computeActivityImpact(i: ActivityImpactInput): ActivityImpact {
  const modalityId = i.modalityId && getModality(i.modalityId) ? i.modalityId : null;
  const profile = getProfile(modalityId);
  const kind: ActivityKind = i.kind ?? activityKindOf(modalityId);
  const intensityKnown = (i.avgHrPctMax != null && i.avgHrPctMax > 0) || (i.rpe != null && i.rpe > 0) || (!!i.sessionType && i.durationMin > 0);

  if (profile && modalityId) {
    // ── Fase 2: perfil sp-1 ──
    // Carga interna pelo Multisport Load Engine (método escolhido pelos dados); a DISTRIBUIÇÃO por região vem da
    // demanda modulada pela sessão (ratios do perfil), não das dimensões saturadas — senão natação e boxe
    // empatariam em 100 e a diferença superior/inferior sumiria.
    const load = computeMultisportLoad({
      modalityId, sessionType: i.sessionType ?? null, durationMin: i.durationMin, rpe: i.rpe ?? null,
      distanceKm: i.distanceKm ?? null, elevationGainM: i.elevationGainM ?? null,
      hr: i.avgHrPctMax != null && i.avgHrPctMax > 0 ? { avgBpm: Math.round(i.avgHrPctMax * (i.maxHrRef ?? 190)), maxHrRef: i.maxHrRef ?? 190 } : null,
    });
    const demand = modulateBySession(profile, { sessionType: i.sessionType ?? null, rpe: i.rpe ?? null, hrPctMax: i.avgHrPctMax != null ? i.avgHrPctMax * 100 : null, durationMin: i.durationMin });
    // escala 0..100 comparável ao legado: carga interna saturada
    const trainingLoad = clamp100(100 * (1 - Math.exp(-load.internal.value / 120)) * profile.loadFactor);
    const region = (d: number) => clamp100(trainingLoad * (d / 100) * 1.2);
    const lower = region(demand.muscular.lower), upper = region(demand.muscular.upper), core = region(demand.muscular.core), grip = region(demand.muscular.grip);
    const central = clamp100(trainingLoad * (Math.max(demand.anaerobic, demand.aerobic * 0.7) / 100) * 0.6);
    const note = `${labelOf(modalityId)}: carga ${trainingLoad}, fadiga inferior ${lower} / superior ${upper} / core ${core} / pegada ${grip} / central ${central}${intensityKnown ? '' : ' (sem intensidade informada — perfil médio; não reduz treino sozinho)'}.`;
    return { trainingLoad, lowerBodyFatigue: lower, upperBodyFatigue: upper, centralFatigue: central, coreFatigue: core, gripFatigue: grip, note, source: 'profile', modalityId, intensityKnown, halfLifeHours: halfLifeFor(modalityId) };
  }

  // ── Legado por kind ──
  const intensity = i.avgHrPctMax != null ? Math.max(0.4, Math.min(1, i.avgHrPctMax)) : (kind === 'hiit' ? 0.85 : kind === 'strength' ? 0.75 : 0.65);
  // carga base ~ duração × intensidade²  (TRIMP simplificado)
  let load = (i.durationMin ?? 0) * intensity * intensity * 1.6;
  if (i.elevationGainM && i.elevationGainM > 100) load += Math.min(20, i.elevationGainM / 20);
  const trainingLoad = clamp100(load);

  const [dl, du, dc] = DISTRIB[kind] ?? DISTRIB.other;
  let lower = trainingLoad * dl * 1.4;
  let upper = trainingLoad * du * 1.4;
  const central = trainingLoad * dc * 1.4;

  // força em pernas concentra fadiga inferior
  if (kind === 'strength' && (i.strengthMuscles ?? []).some((m) => /leg|perna|quadr|glut|posterior|calf|panturr/i.test(m))) {
    lower = Math.max(lower, trainingLoad * 0.85 * 1.4);
  }
  if (kind === 'strength' && (i.strengthMuscles ?? []).some((m) => /chest|peito|back|costas|shoulder|ombro|arm|braco|biceps|triceps/i.test(m))) {
    upper = Math.max(upper, trainingLoad * 0.7 * 1.4);
  }
  const grip = kind === 'rowing' || kind === 'strength' ? clamp100(upper * 0.5) : 0;
  const core = clamp100(central * 0.3);

  const note = `${kind}: carga ${trainingLoad}, fadiga inferior ${clamp100(lower)} / superior ${clamp100(upper)} / central ${clamp100(central)}.`;
  return { trainingLoad, lowerBodyFatigue: clamp100(lower), upperBodyFatigue: clamp100(upper), centralFatigue: clamp100(central), coreFatigue: core, gripFatigue: grip, note, source: 'legacy_kind', modalityId, intensityKnown, halfLifeHours: LEGACY_HALF_LIFE_HOURS };
}
