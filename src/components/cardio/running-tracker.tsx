'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import type { Map as LMap, Polyline as LPolyline, Marker as LMarker } from 'leaflet';
import { createClient } from '@/lib/supabase/client';
import { computeCardioEnergy } from '@/lib/edn/cardio-energy-engine';
import { scoreFromStats } from '@/lib/cardio/gps-core';
import { toast } from 'sonner';
import { newId, insertOrQueue, flushQueue } from '@/lib/offline-queue';
import { X, Play, Pause, Square, CheckCircle2, Navigation, Navigation2, Radio, Rss, ListChecks } from 'lucide-react';
import { cn } from '@/lib/utils';
import { GpsFilter, computePaces } from '@/lib/cardio/gps-filter';
import { familyOf, labelOf, type ModalityId } from '@/lib/sports/catalog';
import { energyModalityOf, legacySportTypeOf } from '@/lib/sports/legacy-map';
import { probeMultisportSchema } from '@/lib/sports/persist';
import { familyColor, familyIcon } from '@/components/calendar/activity-ui';
import { formatPrimaryFromSecPerKm, intensityFromSpeed, primaryMetricName, primaryMetricOf, primaryMetricUnit } from '@/lib/sports/metrics';
import { startTracking, AutoPause, isNative, type LocationHandle } from '@/native/location';
import { analyzeRun, ZONE_LABELS, ZONE_COLORS, type RunAnalysis, type RunZone } from '@/lib/cardio/run-classifier';
import { compareWithStrava, type StravaComparison } from '@/lib/cardio/strava-compare';
import { fetchAvgHrFromHealthConnect } from '@/lib/wearables/avg-hr';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { uxWave } from '@/lib/ux-flags';
const W4 = uxWave(4);

interface GpsPoint {
  lat: number; lng: number; timestamp: number;
  altitude?: number | null; accuracy?: number | null; speedKmh?: number; bearing?: number | null;
}
type RunStatus = 'idle' | 'acquiring' | 'running' | 'paused' | 'finished' | 'saving' | 'saved';

function fmtTime(totalSec: number) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Liga a localização do aparelho automaticamente ao iniciar a corrida:
 * mostra o diálogo nativo do Android (Play Services) para ativar o GPS em
 * alta precisão com um toque. Sem o plugin (web/APK antigo), segue normal —
 * o watcher de localização reporta o erro como antes.
 */
async function ensureGpsEnabled(): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    if (!w?.Capacitor?.isNativePlatform?.()) return;
    const la = w?.cordova?.plugins?.locationAccuracy;
    if (!la) return;
    await new Promise<void>((resolve) => {
      try {
        la.request(() => resolve(), () => resolve(), la.REQUEST_PRIORITY_HIGH_ACCURACY);
      } catch (e) { void e; resolve(); }
    });
  } catch (e) { void e; }
}

// CW-05: modalidades que fazem sentido gravar com GPS. Corrida vem selecionada (1 toque para começar).
const TRACKER_MODALITIES: ModalityId[] = ['cardio.running', 'cardio.walking', 'cardio.trail', 'cardio.cycling', 'cardio.mtb', 'swim.open_water'];
const MODALITY_LS_PREFIX = 'edn_tracker_modality_'; // active_cardio_sessions não tem coluna de modalidade: guarda no aparelho por sessão

interface Props { onClose: () => void; onSaved: () => void; initialModality?: ModalityId | null }

export default function RunningTracker({ onClose, onSaved, initialModality }: Props) {
  // Instância única por montagem — evita que efeitos com [supabase] re-executem a cada render.
  const supabase = useMemo(() => createClient(), []);
  const confirmDialog = useConfirm();
  const [modality, setModality] = useState<ModalityId>(initialModality && TRACKER_MODALITIES.includes(initialModality) ? initialModality : 'cardio.running');
  const modalityRef = useRef<ModalityId>(modality);
  modalityRef.current = modality;
  const metric = primaryMetricOf(modality);
  const metricUnit = primaryMetricUnit(metric);
  const metricName = primaryMetricName(metric);
  const isRunFamily = metric === 'pace_km';
  const modalityLabel = labelOf(modality);

  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leafletRef = useRef<any>(null);
  const polylineRef = useRef<LPolyline | null>(null);
  const currentMarkerRef = useRef<LMarker | null>(null);
  const startMarkerRef = useRef<LMarker | null>(null);
  const locHandleRef = useRef<LocationHandle | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const distRef = useRef(0);
  const pointsRef = useRef<GpsPoint[]>([]);
  const cumulativeRef = useRef<{ km: number; sec: number }[]>([]);
  const elapsedRef = useRef(0);
  const pendingRestoreRef = useRef(false);
  const countingRef = useRef(false);   // relógio correndo? (false em pausa/auto-pausa)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wakeLockRef = useRef<any>(null);   // Screen Wake Lock — mantém a corrida viva
  const statusRef = useRef<RunStatus>('idle');
  const runStartRef = useRef(0);        // epoch do início do segmento atual
  const accumRef = useRef(0);           // segundos acumulados antes do segmento atual
  const filterRef = useRef<GpsFilter>(new GpsFilter());
  const autoPausedRef = useRef(false);
  const autoPauseRef = useRef<AutoPause | null>(null);
  const maxSpeedRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pointBufferRef = useRef<any[]>([]);
  const lastSessionSyncRef = useRef(0);
  const replayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [status, setStatus] = useState<RunStatus>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [paceInstant, setPaceInstant] = useState('--:--');
  const [paceSmoothed, setPaceSmoothed] = useState('--:--');
  const [paceAvg, setPaceAvg] = useState('--:--');
  const [autoPaused, setAutoPaused] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [analysis, setAnalysis] = useState<RunAnalysis | null>(null);
  const [gpsQuality, setGpsQuality] = useState<{ captured: number; valid: number; discarded: number; spikes: number; rawKm: number; confidence: number; label: string } | null>(null);
  const [briefing, setBriefing] = useState<string | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [stravaRefInput, setStravaRefInput] = useState('');
  const [stravaCmp, setStravaCmp] = useState<StravaComparison | null>(null);
  const [resumable, setResumable] = useState<{ id: string; distanceKm: number; elapsed: number } | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [replayPaused, setReplayPaused] = useState(false);
  const [replayProgress, setReplayProgress] = useState(0);
  const [avgBpm, setAvgBpm] = useState<string>('');
  const replayIdxRef = useRef(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const replayLineRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const replayMarkerRef = useRef<any>(null);

  useEffect(() => {
    if (!mapEl.current) return;
    let mounted = true;
    (async () => {
      const L = (await import('leaflet')).default;
      if (!mounted || !mapEl.current) return;
      leafletRef.current = L;
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css'; link.rel = 'stylesheet';
        link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      if (!document.getElementById('run-tracker-styles')) {
        const style = document.createElement('style');
        style.id = 'run-tracker-styles';
        style.textContent = `
          @keyframes pulse-dot { 0%,100%{box-shadow:0 0 0 4px rgba(249,115,22,0.4),0 2px 8px rgba(0,0,0,0.6);} 50%{box-shadow:0 0 0 12px rgba(249,115,22,0.1),0 2px 8px rgba(0,0,0,0.6);} }
          @keyframes pulse-start { 0%,100%{box-shadow:0 0 0 3px rgba(34,197,94,0.5);} 50%{box-shadow:0 0 0 8px rgba(34,197,94,0.1);} }
          .leaflet-container { background:#101923; }
        `;
        document.head.appendChild(style);
      }
      const m = L.map(mapEl.current, { zoomControl: false, attributionControl: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(m);
      mapRef.current = m;
      setMapReady(true);
      // Redesenha o trajeto ao ficar pronto — cobre restauração e pontos que
      // chegaram antes do mapa carregar (evita 'não marcar em tempo real').
      if (pointsRef.current.length) {
        pointsRef.current.forEach((pp, i) => renderPoint(pp.lat, pp.lng, i === 0));
        pendingRestoreRef.current = false;
      }
      navigator.geolocation?.getCurrentPosition(
        (pos) => { if (mounted) m.setView([pos.coords.latitude, pos.coords.longitude], 17); },
        () => { if (mounted) m.setView([-23.5505, -46.6333], 14); },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    })();
    return () => {
      mounted = false;
      mapRef.current?.remove();
      mapRef.current = null;
      locHandleRef.current?.stop();
      if (timerRef.current) clearInterval(timerRef.current);
      if (replayTimerRef.current) clearInterval(replayTimerRef.current);
    };
    // renderPoint é declarado depois deste efeito (TDZ); a dependência fica de fora de propósito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cronômetro baseado em RELÓGIO REAL: imune a background/tela apagada.
  // O setInterval pode ser congelado pelo SO; ao voltar, recalculamos por timestamp.
  const syncElapsed = useCallback(() => {
    const base = accumRef.current;
    const live = countingRef.current ? (Date.now() - runStartRef.current) / 1000 : 0;
    elapsedRef.current = Math.floor(base + live);
    setElapsed(elapsedRef.current);
  }, []);
  const setCounting = useCallback((on: boolean) => {
    if (on === countingRef.current) return;
    const now = Date.now();
    if (on) { runStartRef.current = now; }
    else { accumRef.current += (now - runStartRef.current) / 1000; }
    countingRef.current = on;
    syncElapsed();
  }, [syncElapsed]);

  // Screen Wake Lock: enquanto a corrida está ativa, impede o sistema de
  // suspender a página — o cronômetro e o GPS continuam marcando mesmo com a
  // tela escurecida. O lock é solto pelo SO quando a tela apaga, então o
  // re-adquirimos ao voltar ao primeiro plano (ver efeito de visibilidade).
  const requestWakeLock = useCallback(async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nav = navigator as any;
      if (nav?.wakeLock?.request && !wakeLockRef.current) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
        wakeLockRef.current?.addEventListener?.('release', () => { wakeLockRef.current = null; });
      }
    } catch { /* indisponível — ignora */ }
  }, []);
  const releaseWakeLock = useCallback(async () => {
    try { await wakeLockRef.current?.release?.(); } catch { /* */ }
    wakeLockRef.current = null;
  }, []);

  useEffect(() => { statusRef.current = status; }, [status]);

  const renderPoint = useCallback((lat: number, lng: number, isFirst: boolean) => {
    const L = leafletRef.current; const map = mapRef.current;
    if (!L || !map) return;
    const latLng: [number, number] = [lat, lng];
    if (!polylineRef.current) {
      L.polyline([latLng], { color: '#3D2010', weight: 10, opacity: 0.3, lineCap: 'round', lineJoin: 'round' }).addTo(map);
      polylineRef.current = L.polyline([latLng], { color: '#C8FA75', weight: 6, opacity: 1, lineCap: 'round', lineJoin: 'round' }).addTo(map);
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (polylineRef.current as any).addLatLng(latLng);
    }
    if (!startMarkerRef.current && isFirst) {
      const startIcon = L.divIcon({ html: `<div style="width:14px;height:14px;border-radius:50%;background:#63D9C5;border:2px solid white;animation:pulse-start 2s ease-in-out infinite;"></div>`, className: '', iconSize: [14, 14], iconAnchor: [7, 7] });
      startMarkerRef.current = L.marker(latLng, { icon: startIcon }).addTo(map);
    }
    const currentIcon = L.divIcon({ html: `<div style="width:20px;height:20px;border-radius:50%;background:#C8FA75;border:3px solid white;animation:pulse-dot 1.2s ease-in-out infinite;"></div>`, className: '', iconSize: [20, 20], iconAnchor: [10, 10] });
    if (!currentMarkerRef.current) currentMarkerRef.current = L.marker(latLng, { icon: currentIcon }).addTo(map);
    else { currentMarkerRef.current.setLatLng(latLng); currentMarkerRef.current.setIcon(currentIcon); }
    map.panTo(latLng, { animate: true, duration: 0.5 });
  }, []);

  const ensureActiveSession = useCallback(async () => {
    if (sessionIdRef.current) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    userIdRef.current = user.id;
    const { data, error } = await supabase.from('active_cardio_sessions').insert({
      user_id: user.id, status: 'running', started_at: new Date().toISOString(), elapsed_seconds: 0, distance_km: 0,
    }).select('id').single();
    if (!error && data) {
      sessionIdRef.current = data.id;
      try { localStorage.setItem(MODALITY_LS_PREFIX + data.id, modalityRef.current); } catch { /* sem storage */ }
    }
  }, [supabase]);

  const flushBuffer = useCallback(async () => {
    const buf = pointBufferRef.current;
    if (!buf.length || !sessionIdRef.current) return;
    const batch = buf.splice(0, buf.length);
    await supabase.from('cardio_gps_points').insert(batch).then(() => {}, () => {});
  }, [supabase]);

  const syncSession = useCallback(async (lat: number, lng: number) => {
    if (!sessionIdRef.current) return;
    syncElapsed();
    await supabase.from('active_cardio_sessions').update({
      elapsed_seconds: elapsedRef.current, distance_km: Math.round(distRef.current * 1000) / 1000,
      last_latitude: lat, last_longitude: lng, last_sync: new Date().toISOString(),
    }).eq('id', sessionIdRef.current);
  }, [supabase, syncElapsed]);

  const cleanupSession = useCallback(async () => {
    const id = sessionIdRef.current;
    if (!id) return;
    sessionIdRef.current = null;
    try { localStorage.removeItem(MODALITY_LS_PREFIX + id); } catch { /* */ }
    await supabase.from('cardio_gps_points').delete().eq('session_id', id).then(() => {}, () => {});
    await supabase.from('active_cardio_sessions').delete().eq('id', id).then(() => {}, () => {});
  }, [supabase]);

  const updateSessionStatus = useCallback(async (st: string) => {
    if (!sessionIdRef.current) return;
    await supabase.from('active_cardio_sessions').update({ status: st }).eq('id', sessionIdRef.current).then(() => {}, () => {});
  }, [supabase]);

  // Persiste o estado ao sair (trocar de aba/minimizar/fechar) e recalcula o
  // tempo ao voltar. A corrida NÃO é finalizada — fica retomável.
  useEffect(() => {
    const persistNow = () => {
      syncElapsed();
      if (!sessionIdRef.current) return;
      void flushBuffer();
      const last = pointsRef.current[pointsRef.current.length - 1];
      if (last) void syncSession(last.lat, last.lng);
      if (statusRef.current === 'running' || statusRef.current === 'acquiring') void updateSessionStatus('paused');
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        persistNow();
      } else {
        syncElapsed();
        // O SO solta o Wake Lock quando a tela apaga — re-adquire ao voltar.
        if (statusRef.current === 'running' || statusRef.current === 'acquiring') void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', () => syncElapsed());
    window.addEventListener('pagehide', persistNow);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', persistNow);
      persistNow();
      void releaseWakeLock();
    };
  }, [syncElapsed, flushBuffer, syncSession, requestWakeLock, releaseWakeLock, updateSessionStatus]);

  // Botão "voltar" (Android): durante a corrida NÃO encerra — minimiza o app e
  // mantém o GPS rodando em segundo plano (serviço nativo). Fora da corrida, fecha.
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const App = (typeof window !== 'undefined' ? (window as any).Capacitor?.Plugins?.App : null);
    if (!App?.addListener) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let handle: any;
    const onBack = () => {
      try {
        const st = statusRef.current;
        if (st === 'running' || st === 'acquiring' || st === 'paused') App.minimizeApp?.();
        else onClose();
      } catch { /* */ }
    };
    try {
      // addListener pode devolver Promise<handle> OU o handle direto, dependendo do plugin
      const res = App.addListener('backButton', onBack);
      if (res && typeof res.then === 'function') res.then((h: unknown) => { handle = h; }).catch(() => {});
      else handle = res;
    } catch { /* não bloqueia a corrida se o plugin falhar */ }
    return () => { try { handle?.remove?.(); } catch { /* */ } };
  }, [onClose]);


  // Ao abrir, se houver uma corrida não finalizada (running/paused), restaura
  // automaticamente em estado PAUSADO, com tempo, distância e trajeto — sem
  // iniciar o GPS. O usuário toca em Retomar para continuar.
  const restoredOnceRef = useRef(false);
  useEffect(() => {
    if (restoredOnceRef.current) return;
    restoredOnceRef.current = true;
    (async () => {
      // Nunca restaura por cima de uma corrida já em andamento nesta tela.
      if (statusRef.current !== 'idle') return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from('active_cardio_sessions')
        .select('id, distance_km, elapsed_seconds')
        .eq('user_id', user.id).in('status', ['running', 'paused'])
        .order('started_at', { ascending: false }).limit(1).maybeSingle();
      if (!data || statusRef.current !== 'idle') return;
      const { data: pts } = await supabase.from('cardio_gps_points')
        .select('latitude, longitude, altitude, accuracy, speed, bearing, timestamp')
        .eq('session_id', data.id).order('timestamp', { ascending: true });
      sessionIdRef.current = data.id;
      userIdRef.current = user.id;
      try { const saved = localStorage.getItem(MODALITY_LS_PREFIX + data.id) as ModalityId | null; if (saved && TRACKER_MODALITIES.includes(saved)) setModality(saved); } catch { /* sem storage */ }
      const el = data.elapsed_seconds || 0;
      const km = Number(data.distance_km) || 0;
      elapsedRef.current = el; setElapsed(el);
      accumRef.current = el; countingRef.current = false; runStartRef.current = Date.now();
      distRef.current = km; setDistance(km);
      pointsRef.current = (pts ?? []).map((pp) => ({
        lat: Number(pp.latitude), lng: Number(pp.longitude), timestamp: new Date(pp.timestamp).getTime(),
        altitude: pp.altitude, accuracy: pp.accuracy, speedKmh: Number(pp.speed) || 0, bearing: pp.bearing,
      }));
      pendingRestoreRef.current = true; // desenha o trajeto assim que o mapa estiver pronto
      pointsRef.current.forEach((pp, i) => renderPoint(pp.lat, pp.lng, i === 0));
      await supabase.from('active_cardio_sessions').update({ status: 'paused' }).eq('id', data.id).then(() => {}, () => {});
      setStatus('paused');
      toast('Atividade retomada — pausada. Toque em Retomar para continuar.');
    })();
  }, [supabase, renderPoint]);

  const startGps = useCallback(async () => {
    await ensureGpsEnabled();
    setGpsAccuracy(null);
    filterRef.current.reset();
    autoPauseRef.current = new AutoPause({
      pauseAfterSec: 120, resumeSpeedKmh: 3,
      // Parado: NÃO para o cronômetro — apenas suspende o acúmulo de distância
      // (o tempo e a corrida continuam correndo). A distância é bloqueada via
      // autoPausedRef no onPoint.
      onPause: () => { autoPausedRef.current = true; setAutoPaused(true); },
      onResume: () => { autoPausedRef.current = false; setAutoPaused(false); },
    });
    try {
      locHandleRef.current = await startTracking({
        notificationTitle: 'Coach EDN', notificationText: `${labelOf(modalityRef.current)} em andamento`,
        onError: (msg) => setGpsError(msg),
        onPoint: (raw) => {
          syncElapsed();
          const clean = filterRef.current.push(raw);
          setGpsAccuracy(raw.accuracy != null ? Math.round(raw.accuracy) : null);
          if (!clean.accepted) return;
          const isFirst = pointsRef.current.length === 0;
          // Sai de 'buscando' assim que QUALQUER ponto e aceito (inclui retomada apos pausa/background)
          if (statusRef.current === 'acquiring') setStatus('running');
          autoPauseRef.current?.update(clean.speedKmh, raw.timestamp);
          if (clean.segmentKm > 0 && !autoPausedRef.current) {
            distRef.current += clean.segmentKm; setDistance(distRef.current);
            if (clean.speedKmh > maxSpeedRef.current) maxSpeedRef.current = clean.speedKmh;
          }
          const pt: GpsPoint = {
            lat: clean.latitude, lng: clean.longitude, timestamp: raw.timestamp,
            altitude: raw.altitude ?? null, accuracy: raw.accuracy ?? null, speedKmh: clean.speedKmh, bearing: clean.bearing ?? null,
          };
          pointsRef.current.push(pt);
          if (sessionIdRef.current && userIdRef.current) {
            pointBufferRef.current.push({
              session_id: sessionIdRef.current, user_id: userIdRef.current,
              timestamp: new Date(raw.timestamp).toISOString(),
              latitude: clean.latitude, longitude: clean.longitude,
              altitude: raw.altitude ?? null, accuracy: raw.accuracy ?? null,
              speed: clean.speedKmh, bearing: clean.bearing ?? null, is_filtered: true,
            });
            if (pointBufferRef.current.length >= 10) void flushBuffer();
            const now = Date.now();
            if (now - lastSessionSyncRef.current > 10000) { lastSessionSyncRef.current = now; void syncSession(clean.latitude, clean.longitude); }
          }
          cumulativeRef.current.push({ km: distRef.current, sec: elapsedRef.current });
          const paces = computePaces(cumulativeRef.current);
          const m = primaryMetricOf(modalityRef.current);
          setPaceInstant(formatPrimaryFromSecPerKm(m, paces.instantSecPerKm));
          setPaceSmoothed(formatPrimaryFromSecPerKm(m, paces.smoothedSecPerKm));
          setPaceAvg(formatPrimaryFromSecPerKm(m, paces.averageSecPerKm));
          renderPoint(clean.latitude, clean.longitude, isFirst);
        },
      });
    } catch (e) {
      setGpsError(e instanceof Error ? e.message : 'Falha ao iniciar o GPS');
      setStatus('idle');
    }
  }, [renderPoint, flushBuffer, syncSession, syncElapsed]);

  const stopGps = useCallback(async () => {
    await locHandleRef.current?.stop();
    locHandleRef.current = null;
  }, []);

  const startTimer = useCallback(() => {
    setCounting(true);
    if (timerRef.current) return;
    timerRef.current = setInterval(syncElapsed, 500);
  }, [setCounting, syncElapsed]);
  const stopTimer = useCallback(() => {
    setCounting(false);
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, [setCounting]);

  const resumePersistedSession = useCallback(async () => {
    if (!resumable) return;
    const { data: pts } = await supabase.from('cardio_gps_points')
      .select('latitude, longitude, altitude, accuracy, speed, bearing, timestamp')
      .eq('session_id', resumable.id).order('timestamp', { ascending: true });
    sessionIdRef.current = resumable.id;
    try { const saved = localStorage.getItem(MODALITY_LS_PREFIX + resumable.id) as ModalityId | null; if (saved && TRACKER_MODALITIES.includes(saved)) setModality(saved); } catch { /* */ }
    const { data: { user } } = await supabase.auth.getUser();
    userIdRef.current = user?.id ?? null;
    elapsedRef.current = resumable.elapsed; setElapsed(resumable.elapsed);
    accumRef.current = resumable.elapsed; countingRef.current = false; runStartRef.current = Date.now();
    distRef.current = resumable.distanceKm; setDistance(resumable.distanceKm);
    pointsRef.current = (pts ?? []).map((p) => ({
      lat: Number(p.latitude), lng: Number(p.longitude), timestamp: new Date(p.timestamp).getTime(),
      altitude: p.altitude, accuracy: p.accuracy, speedKmh: Number(p.speed) || 0, bearing: p.bearing,
    }));
    pointsRef.current.forEach((p, i) => renderPoint(p.lat, p.lng, i === 0));
    setResumable(null);
    setStatus('acquiring'); void requestWakeLock(); startTimer(); startGps();
    toast.success('Atividade retomada');
  }, [resumable, supabase, renderPoint, startTimer, startGps, requestWakeLock]);

  const discardResumable = useCallback(async () => {
    if (!resumable) return;
    if (W4) {
      const ok = await confirmDialog({ title: 'Descartar a atividade não finalizada?', description: `${resumable.distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km e ${fmtTime(resumable.elapsed)} serão apagados.`, confirmLabel: 'Descartar', destructive: true });
      if (!ok) return;
    }
    await supabase.from('cardio_gps_points').delete().eq('session_id', resumable.id).then(() => {}, () => {});
    await supabase.from('active_cardio_sessions').delete().eq('id', resumable.id).then(() => {}, () => {});
    setResumable(null);
  }, [resumable, supabase, confirmDialog]);

  function handleStart() { setGpsError(null); setGpsQuality(null); setStatus('acquiring'); accumRef.current = 0; runStartRef.current = Date.now(); countingRef.current = false; elapsedRef.current = 0; setElapsed(0); void requestWakeLock(); void ensureActiveSession(); startTimer(); startGps(); }
  function handlePause() { setStatus('paused'); stopTimer(); stopGps(); void releaseWakeLock(); void updateSessionStatus('paused'); }
  function handleResume() { setGpsError(null); setStatus('acquiring'); void requestWakeLock(); void updateSessionStatus('running'); startTimer(); startGps(); }

  function handleFinish() {
    stopTimer(); stopGps(); void releaseWakeLock(); void updateSessionStatus('finished'); void flushBuffer();
    const map = mapRef.current; const poly = polylineRef.current;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (map && poly && pointsRef.current.length > 1) map.fitBounds((poly as any).getBounds(), { padding: [40, 40] });
    const samples: { speedKmh: number; dtSec: number }[] = [];
    const pts = pointsRef.current;
    for (let i = 1; i < pts.length; i++) {
      const dt = Math.max(0.001, (pts[i].timestamp - pts[i - 1].timestamp) / 1000);
      samples.push({ speedKmh: pts[i].speedKmh ?? 0, dtSec: dt });
    }
    const a = analyzeRun(samples);
    setAnalysis(a);
    // V6.7 — relatório de qualidade do GPS (dados já validados pelo filtro)
    const qs = filterRef.current.getStats();
    // GPS Quality Score UNIFICADO (gps-core) a partir dos stats do filtro
    let maxGapSec = 0;
    for (let i = 1; i < pts.length; i++) maxGapSec = Math.max(maxGapSec, (pts[i].timestamp - pts[i - 1].timestamp) / 1000);
    const unified = scoreFromStats(qs, distRef.current, maxGapSec);
    setGpsQuality({
      captured: qs.captured, valid: qs.valid, discarded: qs.discarded, spikes: qs.spikes,
      rawKm: qs.rawKm, confidence: unified.score, label: unified.label,
    });
    if (primaryMetricOf(modalityRef.current) === 'pace_km') void fetchBriefing(a.sprintCount); // o briefing é de corrida
    setStatus('finished');
  }

  async function fetchBriefing(sprintCount: number) {
    setBriefingLoading(true);
    try {
      const res = await fetch('/api/run-briefing', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          distance_km: distRef.current, duration_sec: elapsedRef.current,
          avg_pace_sec: distRef.current > 0 ? elapsedRef.current / distRef.current : 0,
          max_speed_kmh: maxSpeedRef.current, sprint_count: sprintCount,
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.briefing) setBriefing(data.briefing);
    } catch { /* silencioso */ } finally { setBriefingLoading(false); }
  }

  function runStravaCompare() {
    const ref = parseFloat(stravaRefInput.replace(',', '.'));
    setStravaCmp(compareWithStrava(distRef.current, ref));
  }

  async function handleSave() {
    setStatus('saving');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const km = distRef.current;
    const durationMin = Math.max(1, Math.round(elapsedRef.current / 60));
    const speed = elapsedRef.current > 0 ? km / (elapsedRef.current / 3600) : 0;
    const mod = modalityRef.current;
    const intensity = intensityFromSpeed(mod, speed);
    // FC média da corrida — só grava se vier do relógio (Health Connect)
    const runStartTs = pointsRef.current[0]?.timestamp ?? (Date.now() - elapsedRef.current * 1000);
    const avgHr = await fetchAvgHrFromHealthConnect(runStartTs, Date.now());
    if (avgHr) setAvgBpm(String(avgHr));
    // Calorias pelo cardio-energy-engine (FC/duração quando possível; senão distância)
    // CW-05: a modalidade escolhida define a tabela de energia (corrida mantém os fatores de sempre)
    const energy = computeCardioEnergy({ modality: energyModalityOf(mod), modalityId: mod, durationMin, distanceKm: km, avgHr: avgHr ?? null,
      intensity: intensity === 'muito alta' ? 'muito_alta' : intensity });
    const calories = energy.kcal;
    const schemaReady = await probeMultisportSchema(supabase);
    const extra = schemaReady ? {
      modality_id: mod, modality_confirmed: true, source_title: labelOf(mod), status: 'completed', confidence: 'high',
      provenance: { provider: 'coach_edn', transport: 'gps', dataOrigin: 'gps', device: null, recordingMethod: 'gps', lastModifiedAtSource: null, importedAt: new Date().toISOString(), sourceTypeRaw: mod, sourceTitle: labelOf(mod), editedByAthlete: [], normalization: { confidence: 'exact', reason: 'escolhida pelo atleta no tracker', preferenceKey: `tracker|${mod}|` } },
    } : {};
    const cardioRow = {
      id: newId(),
      user_id: user.id, type: labelOf(mod), sport_type: legacySportTypeOf(mod), ...extra, duration_min: durationMin, intensity,
      calories_burned: calories > 0 ? calories : null,
      gps_track: { coordinates: pointsRef.current, max_speed_kmh: Math.round(maxSpeedRef.current * 10) / 10 },
      distance_km: Math.round(km * 1000) / 1000,
      avg_hr: avgHr,
      coach_analysis: briefing,
    };
    const result = await insertOrQueue(supabase, [{ table: 'cardio_sessions', rows: [cardioRow] }], labelOf(mod));
    if (result === 'error') { toast.error('Erro ao salvar a atividade'); setStatus('finished'); return; }
    void releaseWakeLock();
    await cleanupSession();
    const kmTxt = km.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (result === 'queued') toast.success(`${labelOf(mod)} salva no aparelho (${kmTxt} km) — sobe ao reconectar.`);
    else { toast.success(`Atividade salva! ${labelOf(mod)}: ${kmTxt} km em ${fmtTime(elapsedRef.current)}`); flushQueue(supabase).catch(() => {}); }
    onSaved();
    setStatus('saved');
  }

  async function handleDiscard() {
    // CW-07: nenhum descarte sem confirmação (a corrida e os pontos de GPS somem de vez)
    if (W4) {
      const kmTxt = distRef.current.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const ok = await confirmDialog({ title: 'Descartar esta atividade?', description: `Os ${kmTxt} km e ${fmtTime(elapsedRef.current)} de ${modalityLabel.toLowerCase()} não serão salvos.`, confirmLabel: 'Descartar', destructive: true });
      if (!ok) return;
    }
    void releaseWakeLock(); await cleanupSession(); onClose();
  }

  function startReplay() {
    const L = leafletRef.current; const map = mapRef.current; const pts = pointsRef.current;
    if (!L || !map || pts.length < 2 || replaying) return;
    if (replayLineRef.current) { map.removeLayer(replayLineRef.current); replayLineRef.current = null; }
    if (replayMarkerRef.current) { map.removeLayer(replayMarkerRef.current); replayMarkerRef.current = null; }
    if (replayTimerRef.current) clearInterval(replayTimerRef.current);
    setReplaying(true); setReplayPaused(false); setReplayProgress(0);
    replayIdxRef.current = 0;
    const replayLine = L.polyline([[pts[0].lat, pts[0].lng]], { color: '#63D9C5', weight: 6, opacity: 0.95, lineCap: 'round' }).addTo(map);
    const icon = L.divIcon({ html: '<div style="width:18px;height:18px;border-radius:50%;background:#63D9C5;border:3px solid white;box-shadow:0 0 0 6px rgba(90,138,106,0.35)"></div>', className: '', iconSize: [18, 18], iconAnchor: [9, 9] });
    const marker = L.marker([pts[0].lat, pts[0].lng], { icon }).addTo(map);
    replayLineRef.current = replayLine; replayMarkerRef.current = marker;
    map.setView([pts[0].lat, pts[0].lng], Math.max(15, map.getZoom()));
    setTimeout(() => { try { map.invalidateSize(); map.setView([pts[0].lat, pts[0].lng], Math.max(15, map.getZoom())); } catch (e) { void e; } }, 100);
    runReplayTimer();
  }

  function runReplayTimer() {
    const map = mapRef.current; const pts = pointsRef.current;
    const replayLine = replayLineRef.current; const marker = replayMarkerRef.current;
    if (!map || !replayLine || !marker) return;
    const stepMs = Math.max(20, Math.min(120, Math.round(6000 / pts.length)));
    if (replayTimerRef.current) clearInterval(replayTimerRef.current);
    replayTimerRef.current = setInterval(() => {
      replayIdxRef.current++;
      const i = replayIdxRef.current;
      if (i >= pts.length) {
        if (replayTimerRef.current) clearInterval(replayTimerRef.current);
        setReplayProgress(100);
        finishReplay();
        return;
      }
      const p = pts[i];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (replayLine as any).addLatLng([p.lat, p.lng]);
      marker.setLatLng([p.lat, p.lng]);
      map.panTo([p.lat, p.lng], { animate: true, duration: stepMs / 1000 });
      setReplayProgress(Math.round((i / (pts.length - 1)) * 100));
    }, stepMs);
  }

  function pauseReplay() {
    if (replayTimerRef.current) clearInterval(replayTimerRef.current);
    replayTimerRef.current = null;
    setReplayPaused(true);
  }
  function resumeReplay() { setReplayPaused(false); runReplayTimer(); }
  function finishReplay() {
    if (replayTimerRef.current) clearInterval(replayTimerRef.current);
    replayTimerRef.current = null;
    const map = mapRef.current;
    if (map) {
      if (replayLineRef.current) { map.removeLayer(replayLineRef.current); replayLineRef.current = null; }
      if (replayMarkerRef.current) { map.removeLayer(replayMarkerRef.current); replayMarkerRef.current = null; }
      const poly = polylineRef.current;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (poly && pointsRef.current.length > 1) { try { map.fitBounds((poly as any).getBounds(), { padding: [40, 40] }); } catch (e) { void e; } }
    }
    setReplaying(false); setReplayPaused(false); setReplayProgress(0);
    setTimeout(() => {
      const m2 = mapRef.current; const poly2 = polylineRef.current;
      try { m2?.invalidateSize(); } catch (e) { void e; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (m2 && poly2 && pointsRef.current.length > 1) { try { m2.fitBounds((poly2 as any).getBounds(), { padding: [40, 40] }); } catch (e) { void e; } }
    }, 100);
  }
  function exitReplay() { finishReplay(); }

  // estimativa de tela pela mesma tabela do motor (sem peso cai no fator por km da modalidade)
  const cals = computeCardioEnergy({ modality: energyModalityOf(modality), modalityId: modality, durationMin: elapsed > 0 ? elapsed / 60 : null, distanceKm: distance, intensity: null }).kcal;
  const isFinished = status === 'finished' || status === 'saving';
  const isActive = status === 'running' || status === 'paused' || status === 'acquiring';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950">
      {replaying && (
        <div className="absolute inset-0 z-[60] flex flex-col justify-between pointer-events-none">
          <div className="pointer-events-auto bg-gradient-to-b from-black/85 to-transparent px-5 pt-5 pb-10 flex items-start justify-between">
            <div>
              <p className="text-[11px] font-bold text-edn-success uppercase tracking-widest">Replay da rota</p>
              <p className="text-zinc-200 text-sm mt-0.5">{distance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km · {fmtTime(elapsed)}</p>
            </div>
            <button onClick={exitReplay} className="flex items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-sm px-3 py-2 text-sm text-white"><X className="h-4 w-4" /> Sair</button>
          </div>
          <div className="pointer-events-auto bg-gradient-to-t from-black/90 to-transparent px-5 pb-7 pt-12 space-y-3">
            <div className="h-1.5 rounded-full bg-white/15 overflow-hidden"><div className="h-full bg-edn-success transition-all duration-200" style={{ width: `${replayProgress}%` }} /></div>
            <div className="flex gap-3">
              {!replayPaused ? (
                <button onClick={pauseReplay} className="flex-1 py-3 rounded-2xl border-2 border-white/30 text-white font-bold flex items-center justify-center gap-2"><Pause className="h-5 w-5 fill-current" /> Pausar</button>
              ) : (
                <button onClick={resumeReplay} className="flex-1 py-3 rounded-2xl bg-edn-success text-edn-on-primary font-black flex items-center justify-center gap-2"><Play className="h-5 w-5 fill-current" /> Retomar</button>
              )}
              <button onClick={exitReplay} className="flex-1 py-3 rounded-2xl bg-zinc-800 text-zinc-200 font-bold flex items-center justify-center gap-2"><Square className="h-4 w-4" /> Encerrar</button>
            </div>
          </div>
        </div>
      )}
      {(status === 'idle' || status === 'finished') && (
        <button onClick={onClose} aria-label="Fechar" className="absolute top-4 left-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm text-white shadow-lg">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      <div ref={mapEl} className="flex-1 relative overflow-hidden" style={{ minHeight: 0 }}>
        {!mapReady && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-zinc-900 gap-3">
            <Navigation className="h-12 w-12 text-orange-400 animate-pulse" />
            <p className="text-sm text-zinc-400 font-medium">Carregando mapa…</p>
          </div>
        )}
        {status === 'acquiring' && (
          <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-center gap-2 bg-black/70 backdrop-blur-sm py-2">
            <Radio className="h-4 w-4 text-edn-warning animate-pulse" />
            <p className="text-xs text-edn-warning font-semibold">Aguardando sinal de GPS…{isNative() ? ' (nativo)' : ''}</p>
          </div>
        )}
        {autoPaused && status === 'running' && (
          <div className="absolute inset-x-0 top-9 z-20 flex items-center justify-center gap-2 bg-yellow-500/15 backdrop-blur-sm py-1.5">
            <Pause className="h-3.5 w-3.5 text-yellow-400" />
            <p className="text-[11px] text-yellow-300 font-semibold">Parado — distância em espera (tempo segue)</p>
          </div>
        )}
        {mapReady && (
          <div className="absolute top-4 right-4 z-10 flex flex-col gap-1.5">
            <button onClick={() => mapRef.current?.zoomIn()} className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/60 backdrop-blur-sm text-white font-bold text-xl shadow">+</button>
            <button onClick={() => mapRef.current?.zoomOut()} className="flex h-9 w-9 items-center justify-center rounded-xl bg-black/60 backdrop-blur-sm text-white font-bold text-xl shadow">−</button>
          </div>
        )}
        {mapReady && isActive && (
          <button onClick={() => { const last = pointsRef.current[pointsRef.current.length - 1]; if (last) mapRef.current?.panTo([last.lat, last.lng]); }}
            className="absolute bottom-4 right-4 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-orange-500 text-edn-on-primary shadow-lg shadow-orange-500/40">
            <Navigation2 className="h-5 w-5" />
          </button>
        )}
        {(status === 'running' || status === 'paused' || status === 'acquiring') && (
          <div className="absolute top-4 left-4 z-10 flex flex-col gap-0.5 rounded-xl bg-black/75 backdrop-blur-sm px-3 py-2.5 shadow">
            <p className="text-orange-400 text-2xl font-black tabular-nums leading-none">{fmtTime(elapsed)}</p>
            <p className="text-zinc-200 text-sm font-bold tabular-nums">{distance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</p>
            {metric !== 'duration' && <p className="text-zinc-500 text-xs tabular-nums">{paceInstant} {metricUnit} · agora</p>}
            {status === 'paused' && <span className="text-[10px] text-yellow-400 font-semibold uppercase tracking-wider mt-0.5">⏸ Pausado</span>}
            {gpsAccuracy !== null && status === 'running' && (
              <span className={cn('text-[10px]', gpsAccuracy <= 10 ? 'text-green-500' : gpsAccuracy <= 20 ? 'text-yellow-500' : 'text-red-500')}>GPS ±{gpsAccuracy}m</span>
            )}
          </div>
        )}
      </div>

      <div className={cn("bg-zinc-900 border-t border-zinc-800 px-5 py-5 space-y-4 shrink-0 max-h-[72vh] overflow-y-auto", replaying && "hidden")}>
        {status === 'saved' ? (
          <>
            <div className="text-center py-2">
              <CheckCircle2 className="h-10 w-10 text-edn-success mx-auto mb-2" />
              <p className="text-lg font-black text-zinc-100">{modalityLabel} salva!</p>
              <p className="text-sm text-zinc-400 mt-0.5">{distance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km · {fmtTime(elapsed)}{avgBpm ? ` · ${Math.round(Number(avgBpm))} bpm` : ''}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <a href="/app/feed" className="py-3.5 rounded-2xl bg-orange-500 hover:bg-orange-400 text-edn-on-primary font-bold flex items-center justify-center gap-2"><Rss className="h-4 w-4" /> Ver no Feed</a>
              <a href="/app/cardio" className="py-3.5 rounded-2xl border border-zinc-700 text-zinc-200 font-bold flex items-center justify-center gap-2"><ListChecks className="h-4 w-4" /> Ver nos Registros</a>
            </div>
            <button onClick={onClose} className="w-full py-3 rounded-2xl text-zinc-400 font-semibold hover:bg-zinc-800 transition-colors">Fechar</button>
          </>
        ) : !isFinished ? (
          <>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div><p className="text-2xl font-black tabular-nums text-zinc-100">{fmtTime(elapsed)}</p><p className="text-[10px] text-zinc-500 mt-0.5 uppercase tracking-wider">Tempo</p></div>
              <div><p className="text-2xl font-black tabular-nums text-orange-400">{distance.toFixed(2)}</p><p className="text-[10px] text-zinc-500 mt-0.5 uppercase tracking-wider">km</p></div>
              {metric !== 'duration'
                ? <div><p className="text-2xl font-black tabular-nums text-zinc-100">{paceAvg}</p><p className="text-[10px] text-zinc-500 mt-0.5 uppercase tracking-wider">{metricName} {metric === 'speed_kmh' ? 'média' : 'médio'} {metricUnit}</p></div>
                : <div><p className="text-2xl font-black tabular-nums text-zinc-100">{pointsRef.current.length}</p><p className="text-[10px] text-zinc-500 mt-0.5 uppercase tracking-wider">pontos GPS</p></div>}
            </div>

            {isActive && metric !== 'duration' && (
              <div className="grid grid-cols-3 gap-2 text-center">
                {[{ label: `Agora (100 m) ${metricUnit}`, v: paceInstant }, { label: `Suave (500 m) ${metricUnit}`, v: paceSmoothed }, { label: `Médio ${metricUnit}`, v: paceAvg }].map((p) => (
                  <div key={p.label} className="rounded-lg bg-zinc-800/60 py-1.5">
                    <p className="text-sm font-bold tabular-nums text-zinc-100">{p.v}</p>
                    <p className="text-[10px] text-zinc-500">{p.label}</p>
                  </div>
                ))}
              </div>
            )}

            {gpsError && <p className="text-xs text-red-400 text-center bg-red-500/10 rounded-lg px-3 py-2">{gpsError}</p>}

            {status === 'idle' && resumable && (
              <div className="rounded-2xl border border-edn-primary/40 bg-edn-primary/[0.08] p-3 space-y-2">
                <p className="text-sm text-zinc-200 font-semibold">Atividade não finalizada encontrada</p>
                <p className="text-xs text-zinc-400">{resumable.distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km · {fmtTime(resumable.elapsed)} — quer continuar de onde parou?</p>
                <div className="flex gap-2">
                  <button onClick={discardResumable} className="flex-1 py-2 rounded-lg border border-zinc-700 text-zinc-400 text-sm hover:bg-zinc-800">Descartar</button>
                  <button onClick={resumePersistedSession} className="flex-1 py-2 rounded-lg bg-edn-primary text-edn-on-primary text-sm font-semibold hover:bg-edn-primary-strong">Retomar</button>
                </div>
              </div>
            )}
            {status === 'idle' && (
              <>
                {/* CW-05: seletor de modalidade — Corrida já vem marcada, então começar continua sendo 1 toque */}
                <div role="group" aria-label="Modalidade da atividade" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                  {TRACKER_MODALITIES.map((m) => { const on = m === modality; const Icon = familyIcon(familyOf(m), m); const color = familyColor(familyOf(m)); return (
                    <button key={m} type="button" aria-pressed={on} onClick={() => setModality(m)}
                      className={cn('inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm', on ? 'border-edn-primary bg-edn-primary font-semibold text-edn-on-primary' : 'border-zinc-700 text-zinc-200 hover:border-zinc-500')}>
                      <Icon className="h-4 w-4" style={on ? undefined : { color }} aria-hidden />{labelOf(m)}
                    </button>
                  ); })}
                </div>
                <p className="text-[11px] text-zinc-500 -mt-2">{metric === 'pace_km' ? 'Mostra pace por km.' : metric === 'speed_kmh' ? 'Mostra velocidade em km/h.' : metric === 'pace_100m' ? 'Mostra ritmo por 100 m.' : 'Mostra tempo e distância.'} A escolha define a modalidade gravada e a meta da família.</p>
                <button onClick={handleStart} className="w-full py-4 rounded-2xl bg-orange-500 hover:bg-orange-400 active:bg-orange-600 text-edn-on-primary font-black text-xl transition-colors shadow-xl shadow-orange-500/30">
                  Iniciar {modalityLabel.toLowerCase()}
                </button>
              </>
            )}
            {status === 'acquiring' && (
              <div className="w-full py-4 rounded-2xl bg-edn-warning/20 border border-edn-warning/30 text-edn-warning font-bold text-base flex items-center justify-center gap-2">
                <Radio className="h-5 w-5 animate-pulse" /> Buscando sinal GPS…
              </div>
            )}
            {status === 'running' && (
              <div className="flex gap-3">
                <button onClick={handlePause} className="flex-1 py-3.5 rounded-2xl border-2 border-zinc-700 text-zinc-100 font-bold text-base flex items-center justify-center gap-2 hover:bg-zinc-800 active:bg-zinc-700 transition-colors">
                  <Pause className="h-5 w-5 fill-current" /> Pausar
                </button>
                <button onClick={handleFinish} className="flex-1 py-3.5 rounded-2xl bg-red-600 hover:bg-red-500 active:bg-red-700 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors">
                  <Square className="h-4 w-4 fill-current" /> Parar
                </button>
              </div>
            )}
            {status === 'paused' && (
              <div className="flex gap-3">
                <button onClick={handleFinish} className="flex-1 py-3.5 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold flex items-center justify-center gap-2">
                  <Square className="h-4 w-4 fill-current" /> Concluir
                </button>
                <button onClick={handleResume} className="flex-1 py-3.5 rounded-2xl bg-orange-500 hover:bg-orange-400 text-edn-on-primary font-black flex items-center justify-center gap-2">
                  <Play className="h-5 w-5 fill-current" /> Retomar
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest mb-3">Resumo · {modalityLabel}</p>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: 'Distância', value: `${distance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`, color: 'text-orange-400' },
                  { label: 'Tempo total', value: fmtTime(elapsed), color: 'text-zinc-100' },
                  ...(metric !== 'duration' ? [{ label: `${metricName[0].toUpperCase()}${metricName.slice(1)} ${metric === 'speed_kmh' ? 'média' : 'médio'}`, value: `${paceAvg} ${metricUnit}`, color: 'text-zinc-100' }] : []),
                  { label: 'Vel. máx', value: `${maxSpeedRef.current.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/h`, color: 'text-zinc-100' },
                  { label: 'Calorias est.', value: cals > 0 ? `~${cals} kcal` : '—', color: 'text-zinc-100' },
                  { label: 'Pontos GPS', value: `${pointsRef.current.length}`, color: 'text-zinc-100' },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl bg-zinc-800 px-4 py-3">
                    <p className={cn('text-xl font-bold', item.color)}>{item.value}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">{item.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {pointsRef.current.length > 1 && (
              <button onClick={startReplay} disabled={replaying} className="w-full py-2.5 rounded-xl border border-zinc-700 text-zinc-200 text-sm font-medium hover:bg-zinc-800 disabled:opacity-60 flex items-center justify-center gap-2">
                <Play className="h-4 w-4" /> {replaying ? 'Reproduzindo…' : 'Ver replay da rota'}
              </button>
            )}

            {gpsQuality && (
              <div className="rounded-xl bg-zinc-800/50 px-4 py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Qualidade do GPS</p>
                  <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full',
                    gpsQuality.confidence >= 95 ? 'bg-green-500/15 text-green-400' :
                    gpsQuality.confidence >= 85 ? 'bg-emerald-500/15 text-emerald-300' :
                    gpsQuality.confidence >= 70 ? 'bg-yellow-500/15 text-yellow-300' : 'bg-red-500/15 text-red-400')}>
                    {gpsQuality.label} · {gpsQuality.confidence}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                  <span className="text-zinc-500">Pontos capturados</span><span className="text-zinc-300 text-right tabular-nums">{gpsQuality.captured}</span>
                  <span className="text-zinc-500">Pontos válidos</span><span className="text-zinc-300 text-right tabular-nums">{gpsQuality.valid}</span>
                  <span className="text-zinc-500">Pontos descartados</span><span className="text-zinc-300 text-right tabular-nums">{gpsQuality.discarded}</span>
                  <span className="text-zinc-500">GPS spikes corrigidos</span><span className="text-zinc-300 text-right tabular-nums">{gpsQuality.spikes}</span>
                  <span className="text-zinc-500">Distância bruta</span><span className="text-zinc-300 text-right tabular-nums">{gpsQuality.rawKm.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</span>
                  <span className="text-zinc-500">Distância corrigida</span><span className="text-zinc-100 font-semibold text-right tabular-nums">{distance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</span>
                </div>
              </div>
            )}

            {analysis && isRunFamily && (
              <div className="rounded-xl bg-zinc-800/50 px-4 py-3 space-y-2">
                <p className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider">Tipo de corrida</p>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full">
                  {(Object.keys(analysis.zoneSeconds) as RunZone[]).map((z) => {
                    const total = Object.values(analysis.zoneSeconds).reduce((a, b) => a + b, 0) || 1;
                    const pct = (analysis.zoneSeconds[z] / total) * 100;
                    return pct > 0 ? <div key={z} style={{ width: `${pct}%`, background: ZONE_COLORS[z] }} title={ZONE_LABELS[z]} /> : null;
                  })}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {(Object.keys(analysis.zoneSeconds) as RunZone[]).filter((z) => analysis.zoneSeconds[z] > 0).map((z) => (
                    <span key={z} className="text-[10px] text-zinc-400 flex items-center gap-1">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: ZONE_COLORS[z] }} />{ZONE_LABELS[z]}
                    </span>
                  ))}
                </div>
                {analysis.insights.map((ins, i) => <p key={i} className="text-xs text-zinc-300">• {ins}</p>)}
              </div>
            )}

            {(briefing || briefingLoading) && (
              <div className="rounded-xl border border-edn-primary/30 bg-edn-primary/[0.06] px-4 py-3">
                <p className="text-[11px] font-bold text-edn-primary uppercase tracking-wider mb-1">Coach EDN analisa</p>
                {briefingLoading ? <p className="text-xs text-zinc-400 animate-pulse">Gerando análise…</p> : <p className="text-sm text-zinc-200 leading-relaxed">{briefing}</p>}
              </div>
            )}


            <div className="flex gap-3">
              <button onClick={handleDiscard} className="flex-1 py-3.5 rounded-2xl border border-zinc-700 text-zinc-400 font-semibold hover:bg-zinc-800 transition-colors">Descartar</button>
              <button onClick={handleSave} disabled={status === 'saving'} className="flex-1 py-3.5 rounded-2xl bg-orange-500 hover:bg-orange-400 disabled:opacity-60 text-edn-on-primary font-bold flex items-center justify-center gap-2 transition-colors">
                {status === 'saving' ? <span className="animate-pulse">Salvando…</span> : <><CheckCircle2 className="h-4 w-4" /> Salvar atividade</>}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
