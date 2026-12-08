/**
 * Importa atividades do relógio (com rota de GPS quando houver) via Health Connect (Android).
 * Usa o plugin nativo (CoachEdnHealth) ou o legado (capacitor-health HealthPlugin) com includeRoute=true.
 * Funciona apenas no app instalado e quando o relógio sincronizou o treino para o Health Connect.
 *
 * Fase 1 (docs/multisport-intelligence/07): a modalidade vem do catálogo único (`modalityId`, confiança,
 * candidatas) e a musculação feita fora do app deixa de ser descartada (F7) — ela é marcada `isStrength` para
 * que a tela exclua só as que casam com uma sessão do Coach.
 */
import { normalizeSportType, sportUsesGps, SPORT_LABEL, type SportActivityType } from '@/lib/cardio/sport-types';
import { normalizeNative } from '@/lib/sports/to-activity';
import { getModality, labelOf, familyOf, type ModalityId } from '@/lib/sports/catalog';
import type { Normalized } from '@/lib/sports/normalize';
import type { NativeWorkout } from '@/native/health/definitions';

export interface WatchRun {
  externalId: string;
  type: string;                 // rótulo legível (compat) — agora o rótulo PT do catálogo
  sportType: SportActivityType; // categoria legada (26 esportes), derivada do catálogo
  sportLabel: string;           // rótulo do esporte
  usesGps: boolean;             // se o esporte tipicamente usa GPS/rota
  /** Fase 1 — modalidade canônica e como foi inferida. */
  modalityId: ModalityId;
  confidence: Normalized['confidence'];
  needsConfirmation: boolean;
  candidates: ModalityId[];
  sourceTypeRaw: string | null;
  title: string | null;
  isStrength: boolean;
  startedAt: string;            // ISO
  endedAt: string;              // ISO
  durationMin: number;
  distanceKm: number;
  calories: number | null;
  caloriesActive: number | null;
  caloriesTotal: number | null;
  avgHr: number | null;
  maxHr: number | null;
  distanceMeters: number | null;
  elevationGainM: number | null;
  cadence: number | null;
  coordinates: { lat: number; lng: number }[];
  gpsPoints: { lat: number; lng: number; t: string | null; altitude: number | null }[];
  heartRateSamples: { t: string | null; bpm: number }[];
  /** Transporte puro da origem (segmentos/voltas/dispositivo), quando o plugin nativo trouxer. */
  native: Partial<NativeWorkout>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function num(v: any): number | null { const n = Number(v); return Number.isFinite(n) ? n : null; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractRoute(wk: any): { lat: number; lng: number; t: string | null; altitude: number | null }[] {
  const arr = wk?.route ?? wk?.locations ?? wk?.routePoints ?? wk?.gpsPoints ?? [];
  const out: { lat: number; lng: number; t: string | null; altitude: number | null }[] = [];
  for (const p of (Array.isArray(arr) ? arr : [])) {
    const lat = num(p?.lat ?? p?.latitude);
    const lng = num(p?.lng ?? p?.long ?? p?.longitude);
    if (lat != null && lng != null) out.push({ lat, lng, t: p?.time ?? p?.timestamp ?? p?.recordedAt ?? null, altitude: num(p?.altitude ?? p?.alt) });
  }
  return out;
}

export interface FetchWatchResult { ok: boolean; runs: WatchRun[]; error?: string; rawCount?: number; skippedStrength?: number; skippedNoSignal?: number; rangeStartISO?: string; strengthCount?: number }

/**
 * Converte um registro cru do plugin (qualquer dos dois contratos) em WatchRun. PURO (exportado para teste).
 * Devolve null quando não há sinal de atividade.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toWatchRun(wk: any): WatchRun | null {
  const gpts = extractRoute(wk);
  const coords = gpts.map(p => ({ lat: p.lat, lng: p.lng }));
  const distM = num(wk?.distance) ?? num(wk?.distanceMeters) ?? 0;
  const distanceKm = distM > 0 ? Math.round((distM / 1000) * 1000) / 1000 : 0;
  const startISO: string | null = wk?.startDate ?? wk?.startTime ?? wk?.startedAt ?? null;
  const endISO: string | null = wk?.endDate ?? wk?.endTime ?? wk?.endedAt ?? null;
  const durationSec = num(wk?.duration) ?? num(wk?.durationSeconds) ?? (startISO && endISO ? (new Date(endISO).getTime() - new Date(startISO).getTime()) / 1000 : 0);
  const durationMin = Math.max(1, Math.round((durationSec || 0) / 60));
  const calActive = num(wk?.activeCalories) ?? num(wk?.caloriesActive);
  const calTotal = num(wk?.totalCalories) ?? num(wk?.caloriesTotal) ?? num(wk?.calories);
  const cal = calActive ?? calTotal;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hrRaw = (wk?.heartRate ?? wk?.heartRateSamples ?? []) as any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hrSamples = hrRaw.map((h: any) => ({ t: h?.time ?? h?.timestamp ?? h?.recordedAt ?? null, bpm: num(h?.bpm) ?? num(h?.value) })).filter((x: any) => x.bpm != null) as { t: string | null; bpm: number }[];
  const bpms = hrSamples.map(h => h.bpm);
  const avgHr = bpms.length ? Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length) : (num(wk?.avgHeartRate) ?? num(wk?.avg_hr));
  const maxHr = bpms.length ? Math.max(...bpms) : (num(wk?.maxHeartRate) ?? num(wk?.max_hr));
  const wtypeRaw = String(wk?.sourceSportType ?? wk?.workoutType ?? wk?.type ?? wk?.exerciseType ?? wk?.sportType ?? '');
  const title: string | null = wk?.title ?? wk?.name ?? wk?.workoutName ?? wk?.notes ?? null;
  const started = startISO ?? new Date().toISOString();
  const ended = endISO ?? new Date(new Date(started).getTime() + durationMin * 60000).toISOString();

  const native: NativeWorkout = {
    externalId: (wk?.externalId ?? wk?.id) ? String(wk.externalId ?? wk.id) : `${started}|${wtypeRaw}|${distanceKm}`,
    provider: String(wk?.provider ?? 'health_connect'),
    sportType: String(wk?.sportType ?? normalizeSportType(wtypeRaw)),
    sourceSportType: wtypeRaw || null,
    exerciseType: num(wk?.exerciseTypeInt ?? wk?.exerciseTypeId) ?? (typeof wk?.exerciseType === 'number' ? wk.exerciseType : null),
    title, notes: wk?.notes ?? null,
    dataOrigin: wk?.dataOrigin ?? wk?.deviceName ?? wk?.sourceName ?? null,
    device: wk?.device ?? null, recordingMethod: wk?.recordingMethod ?? null, lastModifiedAt: wk?.lastModifiedAt ?? null,
    segments: wk?.segments ?? null, laps: wk?.laps ?? null, steps: num(wk?.steps), powerAvgW: num(wk?.powerAvgW), strokes: num(wk?.strokes), strokeStyle: wk?.strokeStyle ?? null,
    startedAt: started, endedAt: ended, durationSeconds: Math.round(durationSec || durationMin * 60),
    distanceMeters: distM > 0 ? distM : null, caloriesActive: calActive, caloriesTotal: calTotal,
    avgHeartRate: avgHr, maxHeartRate: maxHr, cadence: num(wk?.cadence), elevationGainMeters: num(wk?.elevationGain ?? wk?.elevationGainMeters),
    hasRoute: coords.length > 1, hasHeartRateSamples: bpms.length > 0,
  };
  const n = normalizeNative(native);
  const modalityId = n.preferred ?? n.modalityId;
  const def = getModality(modalityId);
  const sportType = normalizeSportType(wtypeRaw || title || '');
  const usesGps = def ? def.usesGps : sportUsesGps(sportType);
  const sportLabel = def ? labelOf(modalityId) : SPORT_LABEL[sportType];
  const hasSignal = coords.length >= 2 || distanceKm > 0 || (cal != null && cal > 0) || bpms.length > 0 || (durationSec || 0) >= 60;
  if (!hasSignal) return null;
  return {
    externalId: native.externalId,
    type: sportLabel, sportType, sportLabel, usesGps,
    modalityId, confidence: n.confidence, needsConfirmation: n.needsConfirmation, candidates: n.candidates, sourceTypeRaw: wtypeRaw || null, title,
    isStrength: familyOf(modalityId) === 'strength',
    startedAt: started, endedAt: ended,
    durationMin, distanceKm,
    calories: cal != null ? Math.round(cal) : null, caloriesActive: calActive, caloriesTotal: calTotal,
    avgHr, maxHr,
    distanceMeters: distM > 0 ? distM : null,
    elevationGainM: native.elevationGainMeters ?? null, cadence: native.cadence ?? null,
    coordinates: coords, gpsPoints: gpts, heartRateSamples: hrSamples,
    native,
  };
}

export async function fetchWatchRuns(daysBack = 90): Promise<FetchWatchResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cap = (typeof window !== 'undefined' ? (window as any).Capacitor : null);
  if (!cap?.isNativePlatform?.()) return { ok: false, runs: [], error: 'Disponível apenas no app instalado.' };
  // o nome do plugin nativo pode variar entre builds (capacitor-health = HealthPlugin;
  // plugin próprio = CoachEdnHealth). Resolve qualquer um dos dois.
  // Fase 5: o plugin próprio é o caminho principal (rota via ExerciseRouteResult + Changes API); o legado só se ainda existir no APK
  const native = cap?.Plugins?.CoachEdnHealth ?? null;
  const hc = native ?? cap?.Plugins?.HealthPlugin ?? cap?.Plugins?.Health;
  if (!hc?.queryWorkouts) return { ok: false, runs: [], error: 'Integração de saúde indisponível neste app. Atualize o APK.' };
  try {
    // IMPORTANTE: inicializa o healthConnectClient (senão o queryWorkouts lança
    // "lateinit property healthConnectClient has not been initialized").
    try {
      const availFn = hc.isHealthAvailable ?? hc.isAvailable;
      const avail = await availFn?.call(hc);
      if (avail && avail.available === false) {
        return { ok: false, runs: [], error: 'Google Health Connect não está instalado/configurado neste aparelho.' };
      }
    } catch { /* segue tentando */ }
    let perms: { granted?: boolean; missing?: string[] } | null = null;
    try {
      perms = await hc.requestHealthPermissions?.({
        permissions: ['READ_WORKOUTS', 'READ_HEART_RATE', 'READ_DISTANCE', 'READ_TOTAL_CALORIES', 'READ_ACTIVE_CALORIES', 'READ_EXERCISE_ROUTE'],
      }) ?? null;
    } catch { /* permissão pode ter sido negada — segue e o query trata */ }
    // Sem a permissão das sessões de exercício a leitura falha com SecurityException; avisa com a lista do que falta
    // em vez de mostrar só o código (apk-v2038 exibia "HEALTH_QUERY_WORKOUTS"). Demais permissões ausentes só
    // reduzem o detalhe (FC, distância…): a importação segue.
    if (perms && perms.granted === false && Array.isArray(perms.missing) && perms.missing.some((m) => /READ_EXERCISE$/.test(m))) {
      return { ok: false, runs: [], error: permissionHint(perms.missing) };
    }

    const end = new Date();
    const startD = new Date(end.getTime() - daysBack * 86400000);
    const startISO = startD.toISOString(); const endISO = end.toISOString();
    const r = await hc.queryWorkouts({
      // compatível com os dois contratos de plugin (startDate/startTime)
      startDate: startISO, endDate: endISO,
      startTime: startISO, endTime: endISO,
      includeHeartRate: true, includeRoute: true, includeSteps: false,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = (r?.workouts ?? []) as any[];
    const runs: WatchRun[] = [];
    let skippedNoSignal = 0; let strengthCount = 0;
    // plugin nativo: o resumo não traz rota/FC inline — busca o detalhe das sessões recentes que têm sinal
    const detailed = new Map<string, any>();
    if (native && typeof native.queryWorkoutDetails === 'function') {
      const want = raw.filter((w) => w?.hasRoute || w?.hasHeartRateSamples).sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt))).slice(0, 30);
      for (const w of want) {
        try { const d = await native.queryWorkoutDetails({ externalId: w.externalId, startTime: w.startedAt, endTime: w.endedAt }); if (d) detailed.set(String(w.externalId), d); } catch { /* segue sem detalhe */ }
      }
    }
    for (const wk0 of raw) {
      const wk = detailed.get(String(wk0?.externalId ?? wk0?.id)) ?? wk0;
      const run = toWatchRun(wk);
      if (!run) { skippedNoSignal++; continue; }
      if (run.isStrength) strengthCount++;
      runs.push(run);
    }
    runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return { ok: true, runs: runs.slice(0, 80), rawCount: raw.length, skippedStrength: 0, strengthCount, skippedNoSignal, rangeStartISO: startD.toISOString() };
  } catch (e) {
    return { ok: false, runs: [], error: describeHealthError(e) };
  }
}

const PERM_LABEL: Record<string, string> = {
  READ_EXERCISE: 'sessões de exercício', READ_HEART_RATE: 'frequência cardíaca', READ_DISTANCE: 'distância',
  READ_ACTIVE_CALORIES_BURNED: 'calorias ativas', READ_TOTAL_CALORIES_BURNED: 'calorias totais', READ_ELEVATION_GAINED: 'elevação',
  READ_SPEED: 'velocidade', READ_STEPS: 'passos', READ_STEPS_CADENCE: 'cadência', READ_CYCLING_PEDALING_CADENCE: 'cadência de pedal',
  READ_POWER: 'potência', READ_RESTING_HEART_RATE: 'FC de repouso', READ_EXERCISE_ROUTE: 'rota GPS',
  READ_HEALTH_DATA_IN_BACKGROUND: 'leitura em segundo plano',
};

/** Lista legível do que falta conceder no Health Connect (nomes vêm como android.permission.health.READ_X). */
export function permissionHint(missing: string[]): string {
  const names = missing.map((m) => PERM_LABEL[m.replace(/^.*\./, '')] ?? m.replace(/^.*\./, '')).filter(Boolean);
  return `Permissões do Health Connect incompletas. Abra Health Connect › Permissões de apps › Coach EDN e ative tudo. Faltando: ${names.join(', ')}.`;
}

/** Mensagem PT-BR para erro do plugin nativo (códigos HEALTH_*, SecurityException, APK antigo). */
export function describeHealthError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : (e as { message?: string })?.message ?? '';
  if (/SecurityException|Permissão do Health Connect|Sem permissão/i.test(msg)) {
    return 'Permissão do Health Connect negada ou incompleta. Abra Health Connect › Permissões de apps › Coach EDN e ative todas as leituras, depois tente de novo.';
  }
  if (/^HEALTH_QUERY_WORKOUTS$/.test(msg.trim())) {
    return 'O Health Connect recusou a leitura (geralmente permissão incompleta). Atualize o app para a versão mais nova e confira as permissões em Health Connect › Permissões de apps › Coach EDN.';
  }
  if (/^HEALTH_[A-Z_]+/.test(msg)) { console.warn('[import-runs] Health Connect:', msg); return 'Não foi possível ler o relógio agora. Tente de novo em instantes.'; }
  if (!msg || /exception|undefined|null|TypeError|network|fetch/i.test(msg)) { if (msg) console.warn('[import-runs]', msg); return 'Não foi possível ler o relógio agora. Tente de novo em instantes.'; }
  return msg;
}

/** Intensidade por velocidade — só faz sentido para corrida/caminhada (compat). */
export function runIntensity(distanceKm: number, durationMin: number): string {
  const speed = durationMin > 0 ? distanceKm / (durationMin / 60) : 0;
  return speed > 12 ? 'muito alta' : speed > 8 ? 'alta' : speed > 5 ? 'moderada' : 'leve';
}
