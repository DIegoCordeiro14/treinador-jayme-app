/**
 * Ponte entre as linhas de `cardio_sessions` (legadas + colunas da Fase 1) e os motores multiesporte
 * (docs/multisport-intelligence/09, 10, 13). PURO: recebe linhas já lidas e devolve carga/fadiga/agregados.
 *
 * - `modalityOfRow`: `modality_id` quando a migração já gravou; senão deriva do rótulo `type` pelo catálogo.
 * - `loadForRow`: usa o `load` gravado quando é da versão atual; senão recalcula (sem inventar FCmáx: só com `maxHrRef`).
 * - `weeklyLoadFromRows`: agregação semanal (au, dimensões, ACWR interno e em km).
 * - `toFatigueActivity`: entrada do fatigue-state-engine com modalidade real (fim do `kind:'running'` fixo — F4).
 */
import { getModality, type ModalityId } from './catalog';
import { modalityFromText } from './legacy-map';
import { computeMultisportLoad, LOAD_VERSION, weeklyLoad, type LoadedActivity, type MultisportLoad, type WeeklyLoad } from './load-engine';
import { getProfile } from './profiles';

export interface ActivityRowLite {
  id?: string;
  performed_at?: string | null;
  created_at?: string | null;
  type?: string | null;
  duration_min?: number | null;
  distance_km?: number | null;
  avg_hr?: number | null;
  avg_heart_rate?: number | null;
  max_hr?: number | null;
  perceived_effort?: number | null;
  elevation_gain_m?: number | null;
  intensity?: string | null;
  calories_burned?: number | null;
}

export interface ActivityMsLite {
  modality_id?: string | null;
  session_type?: string | null;
  load?: MultisportLoad | null;
  load_version?: string | null;
  status?: string | null;
  rpe_source?: string | null;
}

export interface LoadOptions { maxHrRef?: number | null; restHrRef?: number | null; sex?: 'male' | 'female' | null }

export function rowDateMs(r: ActivityRowLite): number {
  return new Date(r.performed_at || r.created_at || 0).getTime();
}

export function modalityOfRow(r: ActivityRowLite, ms?: ActivityMsLite | null): ModalityId {
  const mid = ms?.modality_id;
  if (mid && getModality(mid)) return mid;
  return modalityFromText(r.type ?? null);
}

export function avgHrOf(r: ActivityRowLite): number | null {
  const v = r.avg_hr ?? r.avg_heart_rate ?? null;
  return v && v > 0 ? v : null;
}

/** FC média / FCmáx de referência (0..1) — null sem referência (nunca inventada). */
export function hrPctOf(r: ActivityRowLite, maxHrRef: number | null | undefined): number | null {
  const hr = avgHrOf(r);
  if (!hr || !maxHrRef || maxHrRef <= 0) return null;
  return Math.min(1, hr / maxHrRef);
}

export function loadForRow(r: ActivityRowLite, ms: ActivityMsLite | null | undefined, opts: LoadOptions = {}): MultisportLoad {
  const stored = ms?.load;
  if (stored && stored.version === LOAD_VERSION && (ms?.load_version == null || ms.load_version === LOAD_VERSION)) return stored;
  const modalityId = modalityOfRow(r, ms);
  const hr = avgHrOf(r);
  return computeMultisportLoad({
    modalityId, sessionType: ms?.session_type ?? null, durationMin: Math.max(0, r.duration_min ?? 0),
    rpe: r.perceived_effort ?? null, distanceKm: r.distance_km ?? null, elevationGainM: r.elevation_gain_m ?? null,
    hr: hr ? { avgBpm: hr, maxBpm: r.max_hr ?? null, maxHrRef: opts.maxHrRef ?? null, restHrRef: opts.restHrRef ?? null, sex: opts.sex ?? null } : null,
  });
}

export function toLoadedActivity(r: ActivityRowLite, ms: ActivityMsLite | null | undefined, opts: LoadOptions = {}): LoadedActivity {
  return { modalityId: modalityOfRow(r, ms), startAt: new Date(rowDateMs(r)).toISOString(), status: ms?.status ?? 'completed', load: loadForRow(r, ms, opts), distanceKm: r.distance_km ?? null };
}

export function weeklyLoadFromRows(rows: ActivityRowLite[], msById: Record<string, ActivityMsLite | undefined> | null | undefined, nowIso: string, opts: LoadOptions = {}): WeeklyLoad {
  const acts = rows.filter((r) => rowDateMs(r) > 0).map((r) => toLoadedActivity(r, r.id ? msById?.[r.id] : null, opts));
  return weeklyLoad(acts, nowIso);
}

/** Entrada do fatigue-state-engine (Fase 2): modalidade real, RPE, tipo de sessão, FC relativa. */
export interface FatigueActivityLite {
  dateMs: number;
  modalityId: ModalityId;
  label: string;
  durationMin: number;
  distanceKm: number | null;
  avgHrPctMax: number | null;
  elevationGainM: number | null;
  rpe: number | null;
  sessionType: string | null;
}

export function toFatigueActivity(r: ActivityRowLite, ms: ActivityMsLite | null | undefined, maxHrRef: number | null | undefined): FatigueActivityLite {
  const modalityId = modalityOfRow(r, ms);
  return {
    dateMs: rowDateMs(r), modalityId, label: r.type ?? modalityId, durationMin: Math.max(0, r.duration_min ?? 0),
    distanceKm: r.distance_km ?? null, avgHrPctMax: hrPctOf(r, maxHrRef), elevationGainM: r.elevation_gain_m ?? null,
    rpe: r.perceived_effort ?? null, sessionType: ms?.session_type ?? null,
  };
}

/** Demanda (0–100) por região para slots do motor concorrente, a partir do perfil sp-1 e da FC/RPE. */
export function demandOfRow(r: ActivityRowLite, ms: ActivityMsLite | null | undefined, maxHrRef: number | null | undefined): { lower: number; upper: number; grip: number; systemic: number; known: boolean } | null {
  const load = loadForRow(r, ms, { maxHrRef });
  const prof = getProfile(modalityOfRow(r, ms));
  if (!prof) return null;
  const known = hrPctOf(r, maxHrRef) != null || r.perceived_effort != null || !!ms?.session_type;
  return { lower: load.dims.muscular.lower, upper: load.dims.muscular.upper, grip: load.dims.muscular.grip, systemic: load.dims.systemic, known };
}
