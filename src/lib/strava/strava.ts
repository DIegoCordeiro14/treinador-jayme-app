/**
 * Strava via OAuth (Fase 5, docs/multisport-intelligence/21): a parte PURA — URLs, troca de código, mapeamento de
 * atividade do Strava para a linha de `cardio_sessions` pelo normalizador único (`fromProviderString(sport_type,'strava')`).
 * Segredos só em variáveis de ambiente: STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET (nunca no cliente). Sem elas, a
 * integração aparece como "não configurada" e nada quebra. Tokens ficam em `strava_connections` (migração proposta).
 */
import { buildActivity } from '../sports/to-activity';
import type { NativeWorkoutDetails } from '../../native/health/definitions';

export const STRAVA_AUTH_URL = 'https://www.strava.com/oauth/authorize';
export const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
export const STRAVA_API = 'https://www.strava.com/api/v3';
export const STRAVA_SCOPE = 'read,activity:read_all';

export function stravaConfigured(env: Record<string, string | undefined> = process.env as Record<string, string | undefined>): boolean {
  return !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);
}

export function stravaAuthorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirectUri, approval_prompt: 'auto', scope: STRAVA_SCOPE, state });
  return `${STRAVA_AUTH_URL}?${q.toString()}`;
}

export interface StravaTokens { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number; firstname?: string; lastname?: string } }

export async function exchangeCode(clientId: string, clientSecret: string, code: string, fetchImpl: typeof fetch = fetch): Promise<StravaTokens> {
  const r = await fetchImpl(STRAVA_TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, grant_type: 'authorization_code' }) });
  if (!r.ok) throw new Error(`Strava token: ${r.status}`);
  return r.json() as Promise<StravaTokens>;
}

export async function refreshTokens(clientId: string, clientSecret: string, refreshToken: string, fetchImpl: typeof fetch = fetch): Promise<StravaTokens> {
  const r = await fetchImpl(STRAVA_TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }) });
  if (!r.ok) throw new Error(`Strava refresh: ${r.status}`);
  return r.json() as Promise<StravaTokens>;
}

/** Subconjunto do SummaryActivity do Strava que usamos. */
export interface StravaActivity {
  id: number; name: string; sport_type?: string; type?: string; start_date: string; elapsed_time: number; moving_time?: number;
  distance?: number; total_elevation_gain?: number; average_heartrate?: number; max_heartrate?: number; average_cadence?: number; average_watts?: number;
  calories?: number; kilojoules?: number; device_name?: string; manual?: boolean; trainer?: boolean;
}

/** Atividade do Strava → contrato nativo (transporte puro; sem fisiologia). */
export function stravaToNative(a: StravaActivity): NativeWorkoutDetails {
  const raw = a.sport_type ?? a.type ?? 'Workout';
  const started = new Date(a.start_date).toISOString();
  const dur = Math.max(0, Math.round(a.elapsed_time ?? a.moving_time ?? 0));
  return {
    externalId: `strava:${a.id}`, provider: 'strava', sportType: raw, sourceSportType: raw, title: a.name ?? null,
    dataOrigin: 'com.strava', device: a.device_name ? { manufacturer: null, model: a.device_name, type: null } : null,
    recordingMethod: a.manual ? 'manual' : 'automatic',
    startedAt: started, endedAt: new Date(new Date(started).getTime() + dur * 1000).toISOString(), durationSeconds: dur,
    distanceMeters: a.distance && a.distance > 0 ? a.distance : null,
    caloriesActive: a.calories && a.calories > 0 ? a.calories : null,
    caloriesTotal: null,
    avgHeartRate: a.average_heartrate ? Math.round(a.average_heartrate) : null,
    maxHeartRate: a.max_heartrate ? Math.round(a.max_heartrate) : null,
    cadence: a.average_cadence ?? null, elevationGainMeters: a.total_elevation_gain ?? null,
    powerAvgW: a.average_watts ?? null,
    hasRoute: false, hasHeartRateSamples: false, route: [], heartRateSamples: [],
  };
}

/** Linha pronta para `cardio_sessions` (mesmo construtor da importação do relógio). */
export function stravaToActivity(a: StravaActivity, opts: { nowIso?: string; maxHrRef?: number | null; preference?: string | null } = {}) {
  return buildActivity(stravaToNative(a), { nowIso: opts.nowIso, maxHrRef: opts.maxHrRef ?? null, preference: opts.preference ?? null });
}

export async function listActivities(accessToken: string, afterEpoch: number | null, page = 1, perPage = 50, fetchImpl: typeof fetch = fetch): Promise<StravaActivity[]> {
  const q = new URLSearchParams({ page: String(page), per_page: String(perPage) });
  if (afterEpoch) q.set('after', String(afterEpoch));
  const r = await fetchImpl(`${STRAVA_API}/athlete/activities?${q.toString()}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!r.ok) throw new Error(`Strava activities: ${r.status}`);
  return r.json() as Promise<StravaActivity[]>;
}
