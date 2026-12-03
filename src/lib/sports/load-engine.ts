/**
 * Multisport Load Engine — versão `msl-1` (docs/multisport-intelligence/09).
 * Evolui o cálculo de `activity-impact-engine` (duração × intensidade² × 1,6 + 8 kinds) para: método escolhido pelos dados
 * disponíveis (TRIMP Edwards > Banister > sRPE > duração×perfil > unknown), perfil por modalidade (sp-1) e dimensões.
 *
 * Regras (BLOCO 14): um método decide `internal`; os outros ficam em `alternatives` para calibração; unidades nunca se somam
 * (km, W, rounds são `specificMetrics`); `other.unknown` não recebe distribuição muscular; lazer/sem carga por `loadFactor`.
 * Fase 0: puro. `activity-impact-engine` passará a delegar aqui na Fase 2 (fachada).
 */
import { countsAsRunningKm, familyOf, getModality, type Category, type ModalityId } from './catalog';
import { getProfile, modulateBySession, type Intensity, type SessionContext, type SessionDemand, type SportProfile } from './profiles';

export const LOAD_VERSION = 'msl-1';
export type LoadMethod = 'trimp_edwards' | 'trimp_banister' | 'srpe' | 'duration_modality' | 'unknown';
export type Confidence = 'high' | 'medium' | 'low';

export interface HrInput {
  avgBpm?: number | null; maxBpm?: number | null;
  /** Amostras (timestamp ISO, bpm) — para Edwards. */
  samples?: { timestamp: string; bpm: number }[] | null;
  coveragePct?: number | null;
  /** FCmáx de referência resolvida pelo app (resolveMaxHr — nunca inventada aqui). */
  maxHrRef?: number | null;
  restHrRef?: number | null;
  sex?: 'male' | 'female' | null;
}

export interface LoadInput {
  modalityId: ModalityId;
  /** Para `other.custom`: modalidade-mãe escolhida pelo atleta. */
  parentModalityId?: ModalityId | null;
  sessionType?: string | null;
  durationMin: number;
  rpe?: number | null;                 // 1–10 informado pelo atleta
  hr?: HrInput | null;
  distanceKm?: number | null;
  elevationGainM?: number | null;
  powerAvgW?: number | null;
  jumps?: number | null;               // saltos (corda) para impacto
  format?: string | null; hasExternalLoad?: boolean | null;
  /** Razão média TRIMP/sRPE do atleta nas sessões que tiveram ambos (n = quantas). Antes de 5: 1,0 e limitação declarada. */
  srpeCalibration?: { ratio: number; n: number } | null;
  ftpW?: number | null;
}

export interface MultisportLoad {
  version: typeof LOAD_VERSION;
  method: LoadMethod;
  internal: { value: number; unit: 'au'; confidence: Confidence };
  dims: { cardiovascular: number; metabolic: number; neuromuscular: number; systemic: number; jointImpact: number; muscular: { lower: number; upper: number; core: number; grip: number } };
  recoveryHintH: { min: number; max: number } | null;
  intensity: Intensity | null;
  alternatives: { method: LoadMethod | 'tss_like'; value: number }[];
  limits: string[];
  /** Contribuição para a meta de corrida em km — zero fora da família de corrida (invariante 5). */
  runningKm: number;
  profileVersion: string | null;
}

const sat = (x: number) => Math.round(100 * (1 - Math.exp(-Math.max(0, x) / 60)));
const r1 = (x: number) => Math.round(x * 10) / 10;

/** TRIMP de Edwards: minutos em cada zona × peso 1..5 (zonas 50–60, 60–70, 70–80, 80–90, 90–100 % FCmáx). */
export function trimpEdwards(samples: { timestamp: string; bpm: number }[], maxHr: number, durationMin: number): number {
  if (!samples.length || maxHr <= 0) return 0;
  const sorted = [...samples].map((s) => ({ t: new Date(s.timestamp).getTime(), bpm: s.bpm })).filter((s) => Number.isFinite(s.t)).sort((a, b) => a.t - b.t);
  if (!sorted.length) return 0;
  // cada amostra representa o intervalo até a próxima (última: intervalo mediano); teto = duração total
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) gaps.push(sorted[i].t - sorted[i - 1].t);
  const median = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : durationMin * 60000;
  let total = 0, covered = 0;
  for (let i = 0; i < sorted.length; i++) {
    const dtMin = Math.min((i + 1 < sorted.length ? sorted[i + 1].t - sorted[i].t : median) / 60000, 10);
    const pct = (sorted[i].bpm / maxHr) * 100;
    const z = pct >= 90 ? 5 : pct >= 80 ? 4 : pct >= 70 ? 3 : pct >= 60 ? 2 : pct >= 50 ? 1 : 0;
    total += z * dtMin; covered += dtMin;
  }
  // normaliza para a duração declarada (amostras cobrem ≥ 60 % por construção do chamador)
  return covered > 0 ? r1(total * Math.min(1.25, durationMin / covered)) : 0;
}

/** TRIMP de Banister: duração × ΔFC × a·e^(b·ΔFC) (a,b por sexo). */
export function trimpBanister(avgBpm: number, maxHr: number, restHr: number, durationMin: number, sex: 'male' | 'female' | null | undefined): number {
  const d = (avgBpm - restHr) / (maxHr - restHr);
  if (!Number.isFinite(d) || d <= 0) return 0;
  const [a, b] = sex === 'female' ? [0.86, 1.67] : [0.64, 1.92];
  return r1(durationMin * Math.min(1, d) * a * Math.exp(b * Math.min(1, d)));
}

export function srpe(rpe: number, durationMin: number, calibrationRatio = 1): number { return r1(rpe * durationMin * calibrationRatio); }

/** Carga por duração × intensidade do perfil: equivalente de zona (1,5 / 3 / 4,5) × minutos × fator da modalidade. */
export function durationModalityLoad(durationMin: number, intensity: Intensity, loadFactor: number): number {
  const zoneEq = intensity === 'high' ? 4.5 : intensity === 'moderate' ? 3 : 1.5;
  return r1(durationMin * zoneEq * loadFactor);
}

function pickMethod(i: LoadInput, profile: SportProfile | null, demand: SessionDemand | null): { method: LoadMethod; value: number; confidence: Confidence; alternatives: MultisportLoad['alternatives']; limits: string[] } {
  const limits: string[] = [];
  const alternatives: MultisportLoad['alternatives'] = [];
  const hr = i.hr ?? null;
  const dur = Math.max(0, i.durationMin);
  const maxHr = hr?.maxHrRef ?? null;
  let edwards: number | null = null, banister: number | null = null, s: number | null = null, dm: number | null = null;

  if (hr?.samples?.length && maxHr && (hr.coveragePct ?? 0) >= 60) edwards = trimpEdwards(hr.samples, maxHr, dur);
  else if (hr?.samples?.length && !maxHr) limits.push('FCmáx de referência ausente: TRIMP indisponível');
  else if (hr?.samples?.length && (hr.coveragePct ?? 0) < 60) limits.push(`cobertura de FC ${hr.coveragePct ?? 0} % < 60 %: Edwards indisponível`);
  if (hr?.avgBpm && maxHr && hr.restHrRef) banister = trimpBanister(hr.avgBpm, maxHr, hr.restHrRef, dur, hr.sex);
  if (i.rpe != null && i.rpe > 0) {
    const cal = i.srpeCalibration && i.srpeCalibration.n >= 5 ? i.srpeCalibration.ratio : 1;
    s = srpe(i.rpe, dur, cal);
    if (!i.srpeCalibration || i.srpeCalibration.n < 5) limits.push(`sRPE não calibrado (n=${i.srpeCalibration?.n ?? 0}); razão 1,0`);
  }
  if (profile && demand) dm = durationModalityLoad(dur, demand.intensity, profile.loadFactor);

  if (i.powerAvgW && i.ftpW && i.ftpW > 0) alternatives.push({ method: 'tss_like', value: r1((dur / 60) * Math.pow(i.powerAvgW / i.ftpW, 2) * 100) });

  const push = (m: LoadMethod, v: number | null, chosen: LoadMethod) => { if (v != null && m !== chosen) alternatives.push({ method: m, value: v }); };
  let chosen: LoadMethod; let value: number; let confidence: Confidence;
  if (edwards != null) { chosen = 'trimp_edwards'; value = edwards; confidence = 'high'; }
  else if (banister != null) { chosen = 'trimp_banister'; value = banister; confidence = 'medium'; }
  else if (s != null) { chosen = 'srpe'; value = s; confidence = i.srpeCalibration && i.srpeCalibration.n >= 5 ? 'high' : 'medium'; if (!hr?.avgBpm) limits.push('sem FC: TRIMP indisponível'); }
  else if (dm != null) { chosen = 'duration_modality'; value = dm; confidence = 'low'; limits.push('sem FC e sem RPE: carga estimada por duração × perfil'); }
  else { chosen = 'unknown'; value = r1(dur * 2); confidence = 'low'; limits.push('modalidade sem perfil: carga só sistêmica, sem distribuição'); }
  push('trimp_edwards', edwards, chosen); push('trimp_banister', banister, chosen); push('srpe', s, chosen); push('duration_modality', dm, chosen);
  if (profile && profile.loadFactor < 1 && chosen !== 'duration_modality') { value = r1(value * profile.loadFactor); limits.push(`modalidade de ${profile.loadFactor === 0 ? 'sem carga física' : 'lazer'}: fator ${profile.loadFactor}`); }
  return { method: chosen, value, confidence, alternatives, limits };
}

export function computeMultisportLoad(i: LoadInput): MultisportLoad {
  const def = getModality(i.modalityId);
  const profile = getProfile(i.modalityId, i.parentModalityId);
  const hrPct = i.hr?.avgBpm && i.hr.maxHrRef ? (i.hr.avgBpm / i.hr.maxHrRef) * 100 : null;
  const ctx: SessionContext = { sessionType: i.sessionType, rpe: i.rpe, hrPctMax: hrPct, durationMin: i.durationMin, format: i.format, hasExternalLoad: i.hasExternalLoad };
  const demand = profile ? modulateBySession(profile, ctx) : null;
  const { method, value, confidence, alternatives, limits } = pickMethod(i, profile, demand);
  if (def?.needsConfirmation) limits.push('modalidade a confirmar: perfil da família');
  if (demand) limits.push(...demand.notes);
  const L = value;
  const zero = { lower: 0, upper: 0, core: 0, grip: 0 };
  if (!profile || !demand) {
    return {
      version: LOAD_VERSION, method, internal: { value: L, unit: 'au', confidence: 'low' },
      dims: { cardiovascular: 0, metabolic: 0, neuromuscular: 0, systemic: sat(L * 0.5), jointImpact: 0, muscular: zero },
      recoveryHintH: null, intensity: null, alternatives, limits, runningKm: 0, profileVersion: null,
    };
  }
  const metabolic = Math.min(100, (profile.metBase[demand.intensity === 'high' ? 'high' : demand.intensity === 'moderate' ? 'moderate' : 'light'] ?? profile.metBase.moderate) * 8);
  const durF = Math.max(0.25, Math.min(2, i.durationMin / 60));
  const distF = i.distanceKm && i.distanceKm > 0 ? 1 + Math.min(1, i.distanceKm / 20) : 1;
  const jumpF = i.jumps && i.jumps > 0 ? 1 + Math.min(1, i.jumps / 2000) : 1;
  const f = profile.loadFactor;
  const dims = {
    cardiovascular: sat(L * demand.aerobic / 100),
    metabolic: sat(L * metabolic / 100),
    neuromuscular: sat(L * demand.neuromuscular / 100),
    systemic: sat(L * Math.max(demand.anaerobic, demand.aerobic * 0.7) / 100),
    jointImpact: sat(demand.jointImpact * durF * distF * jumpF * 0.6 * f),
    muscular: { lower: sat(L * demand.muscular.lower / 100), upper: sat(L * demand.muscular.upper / 100), core: sat(L * demand.muscular.core / 100), grip: sat(L * demand.muscular.grip / 100) },
  };
  return {
    version: LOAD_VERSION, method, internal: { value: L, unit: 'au', confidence },
    dims, recoveryHintH: f === 0 ? null : demand.recoveryH, intensity: demand.intensity, alternatives, limits,
    runningKm: countsAsRunningKm(i.modalityId) && i.distanceKm ? r1(i.distanceKm) : 0,
    profileVersion: profile.version,
  };
}

// ── Agregação semanal (substitui km7/km28 como ACWR de recuperação) ──────────
export interface LoadedActivity { modalityId: ModalityId; startAt: string; status: string; load: MultisportLoad | null; distanceKm?: number | null }
export interface WeeklyLoad {
  internalAu: number;
  byDim: MultisportLoad['dims'];
  byModality: Record<ModalityId, number>;
  byFamily: Partial<Record<Category, number>>;
  acwr: { internal: number | null; legacyKm: number | null };
  counted: number; ignoredPlanned: number;
}

const REALIZED = new Set(['completed', 'partially_completed', 'in_progress']);

/** Soma só o realizado (planejadas nunca contam — invariante 2); km só da família de corrida (invariante 5). */
export function weeklyLoad(activities: LoadedActivity[], endIso: string): WeeklyLoad {
  const end = new Date(endIso).getTime();
  const d7 = end - 7 * 86_400_000, d28 = end - 28 * 86_400_000;
  const byDim = { cardiovascular: 0, metabolic: 0, neuromuscular: 0, systemic: 0, jointImpact: 0, muscular: { lower: 0, upper: 0, core: 0, grip: 0 } };
  const byModality: Record<string, number> = {}; const byFamily: Partial<Record<Category, number>> = {};
  let au7 = 0, au28 = 0, km7 = 0, km28 = 0, counted = 0, ignoredPlanned = 0;
  for (const a of activities) {
    if (!REALIZED.has(a.status)) { ignoredPlanned++; continue; }
    const t = new Date(a.startAt).getTime();
    if (!(t <= end && t > d28)) continue;
    const au = a.load?.internal.value ?? 0;
    const km = countsAsRunningKm(a.modalityId) ? (a.load?.runningKm ?? a.distanceKm ?? 0) : 0;
    au28 += au; km28 += km;
    if (t > d7) {
      au7 += au; km7 += km; counted++;
      byModality[a.modalityId] = r1((byModality[a.modalityId] ?? 0) + au);
      const fam = familyOf(a.modalityId); byFamily[fam] = r1((byFamily[fam] ?? 0) + au);
      if (a.load) {
        const d = a.load.dims;
        byDim.cardiovascular += d.cardiovascular; byDim.metabolic += d.metabolic; byDim.neuromuscular += d.neuromuscular; byDim.systemic += d.systemic; byDim.jointImpact += d.jointImpact;
        byDim.muscular.lower += d.muscular.lower; byDim.muscular.upper += d.muscular.upper; byDim.muscular.core += d.muscular.core; byDim.muscular.grip += d.muscular.grip;
      }
    }
  }
  const chronicAu = au28 / 4, chronicKm = km28 / 4;
  return {
    internalAu: r1(au7), byDim, byModality, byFamily,
    acwr: { internal: chronicAu > 0 ? Math.round((au7 / chronicAu) * 100) / 100 : null, legacyKm: chronicKm > 0 ? Math.round((km7 / chronicKm) * 100) / 100 : null },
    counted, ignoredPlanned,
  };
}
