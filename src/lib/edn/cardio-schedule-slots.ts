// cardio-schedule-slots.ts
// ─────────────────────────────────────────────────────────────────────────────
// CA-05 — Constrói os slots da semana para o motor de treino concorrente a partir
// do que o calendário REALMENTE prescreve (schedule_config) mais o cardio realizado
// nos últimos 7 dias.
//
// Antes, a rota inseria uma única sessão de cardio no primeiro dia livre e ignorava
// training_days/frequency_per_week: um HIIT prescrito "após treino" em todo dia de
// musculação — inclusive no dia de perna — nunca era avaliado, e o risco de
// interferência saía 'low' para o padrão real do atleta.
//
// Puro e determinístico. Fonte única: a rota e a auditoria usam esta função.
// ─────────────────────────────────────────────────────────────────────────────

import type { SessionSlot } from './concurrent-training-engine';
import { getModality } from '../sports/catalog';
import { modalityFromText } from '../sports/legacy-map';

export interface CardioDayCfg {
  type?: string | null;
  duration_min?: number | null;
  intensity?: string | null;
  when?: string | null;
}

export interface CardioCfg {
  training_days?: CardioDayCfg | null;
  rest_days?: CardioDayCfg | null;
  frequency_per_week?: number | null;
}

export interface ScheduleCfg {
  pattern?: number[] | null;                      // dias EDN 1-7 (seg..dom)
  day_assignments?: Record<string, string> | null; // '1' → 'Peito / Tríceps'
  cardio?: CardioCfg | null;
}

/** Cardio já realizado (vem de cardio_sessions dos últimos 7 dias). */
export interface PerformedCardio {
  weekday: number;              // 0..6 (dom=0)
  type?: string | null;
  intensity?: string | null;    // rótulo, quando houver
  avgHrPctMax?: number | null;  // 0..1 — prevalece sobre o rótulo
  /** Fase 2: modalidade canônica e demanda por região (perfil sp-1 × intensidade) — vão para o slot. */
  modalityId?: string | null;
  demand?: { lower: number; upper: number; grip: number; systemic: number; known?: boolean } | null;
}

export interface BuildSlotsInput {
  schedule?: ScheduleCfg | null;
  performed?: PerformedCardio[];
  /** Fase com intervalado prescrito: cardio genérico de dia livre vira run_interval. */
  intervalPhase?: boolean;
}

const LEG_RE = /perna|leg|quadr|posterior|gluteo|glúteo|panturr/i;

/** EDN 1-7 (seg..dom) → JS 0-6 (dom=0). */
export function ednDayToWeekday(ednDay: number): number {
  return ednDay === 7 ? 0 : ednDay;
}

/**
 * Modalidade do cardio a partir do rótulo livre que a IA/usuário escreveu.
 * Fase 1: a MODALIDADE vem do catálogo único (texto → modalityId); as palavras de TIPO DE SESSÃO
 * (tiro, fartlek, longão…) continuam lidas do texto porque não são modalidade. Aceita `modalityId` direto.
 */
export function cardioKindFromType(type?: string | null, intervalPhase = false, modalityId?: string | null): SessionSlot['kind'] {
  const t = String(type ?? '').toLowerCase();
  const mid = modalityId && getModality(modalityId) ? modalityId : modalityFromText(t);
  // sessão: palavras que descrevem o estímulo, não o esporte
  if (/tiro|sprint|tabata/.test(t)) return 'hiit';
  const isRun = mid === 'cardio.running' || mid === 'cardio.treadmill' || mid === 'cardio.trail';
  if (/fartlek|limiar|threshold/.test(t) || (isRun && /interval/.test(t))) return 'run_interval';
  if (/long[aã]o|long run|longo/.test(t)) return 'run_long';
  switch (mid) {
    case 'cardio.cycling': case 'cardio.spinning': case 'cardio.mtb': return 'cycling';
    case 'swim.pool': case 'swim.open_water': return 'swimming';
    case 'cardio.hiit': return 'hiit';
    case 'cardio.running': case 'cardio.treadmill': case 'cardio.trail': return intervalPhase ? 'run_interval' : 'run_easy';
    // caminhada, elíptico, escada, remo: aeróbio contínuo de baixo impacto
    case 'cardio.walking': case 'cardio.elliptical': case 'cardio.stairs': case 'cardio.rowing': case 'cardio.rowing_water': return 'run_easy';
    default: break;
  }
  if (/z2|liss/.test(t)) return 'run_easy';
  return intervalPhase ? 'run_interval' : 'run_easy';
}

/** Intensidade do slot: FC medida prevalece; senão o rótulo; HIIT/tiro é alta por natureza. */
export function cardioIntensity(
  type?: string | null,
  intensityLabel?: string | null,
  avgHrPctMax?: number | null,
): SessionSlot['intensity'] {
  if (typeof avgHrPctMax === 'number' && Number.isFinite(avgHrPctMax) && avgHrPctMax > 0) {
    if (avgHrPctMax >= 0.85) return 'high';
    if (avgHrPctMax >= 0.72) return 'moderate';
    return 'low';
  }
  const l = String(intensityLabel ?? '').toLowerCase();
  if (/alta|high|forte|intens|m[aá]xim/.test(l)) return 'high';
  if (/moderad|m[eé]di/.test(l)) return 'moderate';
  if (/leve|low|baix|f[aá]cil/.test(l)) return 'low';
  const t = String(type ?? '').toLowerCase();
  if (/hiit|tiro|sprint|tabata|interval/.test(t)) return 'high';
  return 'low';
}

/**
 * Slots da semana: musculação do pattern + cardio prescrito (em dia de treino e em
 * dia livre) + cardio realizado nos últimos 7 dias, com intensidade real.
 */
export function buildConcurrentSlots(i: BuildSlotsInput): SessionSlot[] {
  const sched = i.schedule ?? null;
  const intervalPhase = !!i.intervalPhase;
  const slots: SessionSlot[] = [];

  // ── 1. Musculação ──────────────────────────────────────────────────────────
  const strengthDays: number[] = [];
  for (const ednDay of (sched?.pattern ?? [])) {
    if (!Number.isFinite(ednDay)) continue;
    const weekday = ednDayToWeekday(Number(ednDay));
    const label = String(sched?.day_assignments?.[String(ednDay)] ?? '');
    slots.push({ weekday, kind: LEG_RE.test(label) ? 'strength_legs' : 'strength_upper', intensity: 'high' });
    strengthDays.push(weekday);
  }

  // ── 2. Cardio realizado (prevalece sobre o prescrito no mesmo dia) ─────────
  const performedDays = new Set<number>();
  for (const p of (i.performed ?? [])) {
    if (!Number.isFinite(p?.weekday)) continue;
    const weekday = ((Math.trunc(p.weekday) % 7) + 7) % 7;
    slots.push({
      weekday,
      kind: cardioKindFromType(p.type, intervalPhase, p.modalityId ?? null),
      intensity: cardioIntensity(p.type, p.intensity, p.avgHrPctMax),
      modalityId: p.modalityId ?? null, demand: p.demand ?? null, label: p.type ?? null,
    });
    performedDays.add(weekday);
  }

  // ── 3. Cardio prescrito ────────────────────────────────────────────────────
  const cardio = sched?.cardio ?? null;
  if (cardio) {
    const freq = Number(cardio.frequency_per_week ?? 0);
    const cap = freq > 0 ? freq : Infinity;        // 0/ausente = sem limite declarado
    let planned = performedDays.size;              // o realizado já conta na cota

    const train = cardio.training_days ?? null;
    const rest = cardio.rest_days ?? null;
    const hasDuration = (c: CardioDayCfg | null) =>
      !!c && (c.duration_min == null || Number(c.duration_min) > 0) && !!String(c.type ?? '').trim();

    // 3a. em TODO dia de musculação (é o que "após treino" significa)
    if (hasDuration(train)) {
      for (const d of strengthDays) {
        if (planned >= cap) break;
        if (performedDays.has(d)) continue;
        slots.push({
          weekday: d,
          kind: cardioKindFromType(train!.type, intervalPhase),
          intensity: cardioIntensity(train!.type, train!.intensity, null),
        });
        planned++;
      }
    }

    // 3b. nos dias livres
    if (hasDuration(rest)) {
      for (let d = 0; d < 7; d++) {
        if (planned >= cap) break;
        if (strengthDays.includes(d) || performedDays.has(d)) continue;
        slots.push({
          weekday: d,
          kind: cardioKindFromType(rest!.type, intervalPhase),
          intensity: cardioIntensity(rest!.type, rest!.intensity, null),
        });
        planned++;
      }
    }
  }

  return slots;
}

// ─── CA-07: projeção dos próximos dias (aviso para a semana FUTURA) ──────────

export interface PlannedEvent {
  date: string;                   // yyyy-mm-dd
  weekday: number;                // 0..6
  kind: SessionSlot['kind'];
  intensity: SessionSlot['intensity'];
  isStrength: boolean;
  isLower: boolean;
}

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Projeta o que o calendário prescreve para os próximos `days` dias a partir de
 * `fromMs`, para que a interferência seja avisada ANTES de acontecer.
 */
export function projectPlannedWeek(
  schedule: ScheduleCfg | null | undefined,
  fromMs: number,
  days = 7,
  intervalPhase = false,
): PlannedEvent[] {
  const slots = buildConcurrentSlots({ schedule, performed: [], intervalPhase });
  if (!slots.length) return [];
  const out: PlannedEvent[] = [];
  for (let d = 0; d < days; d++) {
    const ms = fromMs + d * 86400000;
    const weekday = new Date(ms).getDay();
    for (const s of slots.filter((x) => x.weekday === weekday)) {
      out.push({
        date: isoDate(ms),
        weekday,
        kind: s.kind,
        intensity: s.intensity,
        isStrength: s.kind === 'strength_legs' || s.kind === 'strength_upper',
        isLower: s.kind === 'strength_legs',
      });
    }
  }
  return out;
}
