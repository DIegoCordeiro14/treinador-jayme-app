/**
 * Onda 4 (13 §7, 15 §7): vocabulário e utilidades de apresentação compartilhados por Calendário, Cardio e
 * Dispositivos. Só texto, cor, ícone e leitura da fila local — nenhum motor é tocado aqui.
 */
import type { LucideIcon } from 'lucide-react';
import { Activity, Bike, Dumbbell, Flame, Footprints, Shield, StretchHorizontal, Trophy, Users, Waves, type LucideProps } from 'lucide-react';
import { FAMILY_COLOR } from '@/lib/sports/calendar';
import { familyOf, getModality, labelOf, type Category, type ModalityId } from '@/lib/sports/catalog';
import { parseRRule, type Weekday } from '@/lib/sports/recurrence';

export type { LucideProps };

/** Nomes das famílias em PT-BR (C-10: nunca `strength`, `aquatic`… na tela). */
export const FAMILY_LABEL_PT: Record<string, string> = {
  strength: 'Força', cardio: 'Cardio', aquatic: 'Aquático', combat: 'Luta', functional: 'Funcional',
  team: 'Coletivo', racket: 'Raquete', mobility: 'Mobilidade', other: 'Outro',
};

export function familyColor(family: string | null | undefined): string {
  return FAMILY_COLOR[family ?? 'other'] ?? FAMILY_COLOR.other;
}

/** Ícone por família (estado nunca só por cor — 19 DS-01). */
export function familyIcon(family: string | null | undefined, modalityId?: ModalityId | null): LucideIcon {
  if (modalityId?.startsWith('cardio.cycling') || modalityId === 'cardio.mtb' || modalityId === 'cardio.spinning') return Bike;
  if (modalityId === 'cardio.walking' || modalityId === 'cardio.running' || modalityId === 'cardio.treadmill' || modalityId === 'cardio.trail') return Footprints;
  switch (family) {
    case 'strength': return Dumbbell;
    case 'cardio': return Flame;
    case 'aquatic': return Waves;
    case 'combat': return Shield;
    case 'functional': return Activity;
    case 'team': return Users;
    case 'racket': return Trophy;
    case 'mobility': return StretchHorizontal;
    default: return Activity;
  }
}

/** Família de uma linha de cardio_sessions (modality_id da migração quando houver; senão o texto do tipo). */
export function familyOfRow(row: { modality_id?: string | null; type?: string | null; sport_type?: string | null }): { family: Category; modalityId: ModalityId | null } {
  if (row.modality_id && getModality(row.modality_id)) return { family: familyOf(row.modality_id), modalityId: row.modality_id };
  const t = (row.type ?? '').toLowerCase();
  const guess = (id: ModalityId) => ({ family: familyOf(id), modalityId: id });
  if (/nata|swim|piscina|aqu/.test(t)) return guess('swim.pool');
  if (/luta|jiu|box|muay|karat|judo|mma|combat/.test(t)) return guess('combat.other');
  if (/funcional|crossfit|hiit/.test(t)) return /hiit/.test(t) ? guess('cardio.hiit') : guess('functional.crossfit');
  if (/futebol|v[oô]lei|basquete|handebol/.test(t)) return guess('team.soccer');
  if (/t[eê]nis|padel|beach|squash/.test(t)) return guess('racket.tennis');
  if (/yoga|pilates|alongamento|mobilidade/.test(t)) return guess('mobility.yoga');
  if (/muscula|for[cç]a|strength/.test(t)) return guess('strength.gym');
  if (/bike|bicicleta|pedal|ciclismo|spinning/.test(t)) return guess('cardio.cycling');
  if (/caminhada|walk/.test(t)) return guess('cardio.walking');
  if (/esteira/.test(t)) return guess('cardio.treadmill');
  if (/corrida|run/.test(t)) return guess('cardio.running');
  return { family: t ? 'cardio' : 'other', modalityId: null };
}

/** Origem legível (C-08 / 15 §7): "relógio", "Strava", "GPS do app", "registro manual". */
export function originLabel(provider?: string | null, transport?: string | null): string {
  if (!provider || provider === 'coach_edn') return transport === 'manual' ? 'registro manual' : 'GPS do app';
  if (provider === 'manual' || transport === 'manual') return 'registro manual';
  if (provider === 'strava' || transport === 'strava') return 'Strava';
  return 'relógio';
}

const WD_LONG: Record<Weekday, string> = { MO: 'segunda', TU: 'terça', WE: 'quarta', TH: 'quinta', FR: 'sexta', SA: 'sábado', SU: 'domingo' };
const WD_ORDER: Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

function joinPt(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}
function hourPt(hhmm: string | null | undefined): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':');
  return m === '00' ? `${Number(h)}h` : `${Number(h)}h${m}`;
}
function ddmm(ymd: string | null | undefined): string {
  if (!ymd || ymd.length < 10) return '';
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
}

/**
 * C-04 — regra de recorrência em frase (`rruleToFrase`). Nunca mostra `FREQ=`.
 * Ex.: "Toda terça e quinta às 19h, 60 min, a partir de 16/12, até 30/03".
 */
export function rruleToFrase(rrule: string, opts: { time?: string | null; durationMin?: number | null; fromYmd?: string | null; untilYmd?: string | null; count?: number | null } = {}): string {
  let r;
  try { r = parseRRule(rrule); } catch { return 'Repetição definida'; }
  let base: string;
  if (r.freq === 'DAILY') base = r.interval === 1 ? 'Todo dia' : `A cada ${r.interval} dias`;
  else if (r.freq === 'WEEKLY') {
    const days = [...r.byDay].sort((a, b) => WD_ORDER.indexOf(a.day) - WD_ORDER.indexOf(b.day)).map((b) => WD_LONG[b.day]);
    const prefix = r.interval === 1 ? 'Toda' : r.interval === 2 ? 'A cada 15 dias, na' : `A cada ${r.interval} semanas, na`;
    base = days.length ? `${prefix} ${joinPt(days)}` : r.interval === 1 ? 'Toda semana' : `A cada ${r.interval} semanas`;
    if (days.length && r.interval === 1 && (days.includes('sábado') || days.includes('domingo')) && days.length === 1) base = `Todo ${days[0]}`;
  } else {
    base = r.byMonthDay.length ? `Todo mês no dia ${joinPt(r.byMonthDay.map(String))}` : r.byDay.length ? `Todo mês na ${joinPt(r.byDay.map((b) => `${b.ordinal ?? 1}ª ${WD_LONG[b.day]}`))}` : 'Todo mês';
  }
  const parts = [base + (opts.time ? ` às ${hourPt(opts.time)}` : '')];
  if (opts.durationMin) parts.push(`${opts.durationMin} min`);
  if (opts.fromYmd) parts.push(`a partir de ${ddmm(opts.fromYmd)}`);
  const until = opts.untilYmd ?? r.until;
  const count = opts.count ?? r.count;
  if (until) parts.push(`até ${ddmm(String(until).slice(0, 10))}`);
  else if (count) parts.push(`${count} vezes`);
  return parts.join(', ');
}

/** Prioridade / flexibilidade / intensidade em PT (13 §7). */
export const PRIORITY_PT: Record<string, string> = { mandatory: 'obrigatória', priority: 'prioritária', flexible: 'flexível', optional: 'opcional', competitive: 'competição', recreational: 'lazer' };
export const FLEX_PT: Record<string, string> = { fixed: 'fixa', movable_same_day: 'pode mudar de hora', movable_week: 'pode mudar de dia' };
export const INTENSITY_PT: Record<string, string> = { low: 'leve', moderate: 'moderada', high: 'forte', leve: 'leve', moderada: 'moderada', alta: 'forte', 'muito alta': 'muito forte' };

// ── Recentes (C-03 / CW-04): últimas 5 modalidades registradas, só no aparelho ──
const RECENT_KEY = 'edn_recent_modalities_v1';
export function readRecentModalities(): ModalityId[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && getModality(x)).slice(0, 5) : []; } catch { return []; }
}
export function pushRecentModality(id: ModalityId): void {
  try { const cur = readRecentModalities().filter((x) => x !== id); localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...cur].slice(0, 5))); } catch { /* sem storage */ }
}

// ── Fila offline (C-09 / CW-08): leitura das linhas de cardio_sessions que ainda não subiram ──
const QUEUE_KEY = 'edn_offline_queue_v1'; // mesma chave de src/lib/offline-queue.ts
export interface PendingCardioRow {
  id: string; performed_at: string; type: string; duration_min: number; distance_km: number | null; modality_id: string | null;
  intensity: string | null; notes: string | null; calories_burned: number | null; queuedAt: number; failed: boolean;
}
export function readPendingCardio(): PendingCardioRow[] {
  try {
    const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    if (!Array.isArray(q)) return [];
    const out: PendingCardioRow[] = [];
    for (const tx of q) for (const ins of tx?.inserts ?? []) {
      if (ins?.table !== 'cardio_sessions') continue;
      for (const r of ins.rows ?? []) {
        if (!r?.id) continue;
        out.push({ id: String(r.id), performed_at: String(r.performed_at ?? new Date(tx.createdAt ?? Date.now()).toISOString()), type: String(r.type ?? labelOf(r.modality_id ?? null)), duration_min: Number(r.duration_min ?? 0), distance_km: r.distance_km != null ? Number(r.distance_km) : null, modality_id: r.modality_id ? String(r.modality_id) : null, intensity: r.intensity ? String(r.intensity) : null, notes: r.notes ? String(r.notes) : null, calories_burned: r.calories_burned != null ? Number(r.calories_burned) : null, queuedAt: Number(tx.createdAt ?? Date.now()), failed: !!tx.failedAt });
      }
    }
    return out;
  } catch { return []; }
}
/** Ids de cardio_sessions presentes na fila agora (para o flusher saber o que acabou de subir). */
export function pendingCardioIds(): Set<string> { return new Set(readPendingCardio().map((r) => r.id)); }
