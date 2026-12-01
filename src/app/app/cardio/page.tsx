'use client';

import { useEffect, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  Flame, Plus, X, Clock, Zap, BarChart2, Loader2, MapPin,
  Activity, TrendingUp, Target, Award, AlertTriangle, ChevronRight,
  Heart, Footprints, Mountain, Star, RefreshCw, Play, Calendar,
  CheckCircle2, Sparkles, Radio, Watch,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, ReferenceLine,
} from 'recharts';
import { createClient } from '@/lib/supabase/client';
import { format, parseISO, startOfWeek, subWeeks, isWithinInterval, startOfDay, endOfDay, subDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { softDeleteCardio, restoreCardio, permanentlyDeleteCardio } from '@/lib/cardio/delete-actions';
import { sourceLabel, computeFingerprint } from '@/lib/cardio/activity-fingerprint';
import { processGpsPoints, processHeartRate, importStatus } from '@/lib/cardio/import-processing';
import { Trash2 } from 'lucide-react';
import { newId, insertOrQueue, flushQueue } from '@/lib/offline-queue';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import AutopilotCard from '@/components/edn/autopilot-card';
import { CardioIntelligenceCards } from '@/components/cardio/cardio-intelligence-cards';
import { ScreenErrorBoundary } from '@/components/error-boundary';

const RunningTracker = dynamic(() => import('@/components/cardio/running-tracker'), { ssr: false });
const RunDetailModal = dynamic(() => import('@/components/cardio/run-detail-modal'), { ssr: false });
import type { RunDetail } from '@/components/cardio/run-detail-modal';
import { fetchWatchRuns, runIntensity, type WatchRun } from '@/lib/wearables/import-runs';
import { onAppOpenHealthTasks } from '@/lib/wearables/enrichment-queue';
import { getJSON } from '@/lib/ui/fetch-cache';

// ── Types ─────────────────────────────────────────────────────────────────────
interface CardioSession {
  id: string;
  performed_at: string | null;
  created_at: string;
  type: string;
  duration_min: number;
  intensity: string;
  calories_burned: number | null;
  notes: string | null;
  distance_km: number | null;
  avg_heart_rate: number | null;
  max_heart_rate: number | null;
  cadence_spm: number | null;
  elevation_gain_m: number | null;
  perceived_effort: number | null;
  gps_track: { coordinates: { lat: number; lng: number }[] } | null;
  coach_analysis: string | null;
  source_provider?: string | null;
  source_transport?: string | null;
  external_id?: string | null;
}

interface AiAnalysis {
  summary: string;
  insights: string[];
  recommendation: string;
  fatigue_level: 'normal' | 'atencao' | 'alta';
  trend: 'improving' | 'stable' | 'declining';
  pace_trend: 'improving' | 'stable' | 'declining';
  volume_alert: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function sessionDate(s: CardioSession) {
  return new Date(s.performed_at || s.created_at);
}

function paceFromSession(s: CardioSession): number | null {
  if (!s.distance_km || s.distance_km <= 0) return null;
  return s.duration_min / s.distance_km;
}

function formatPace(paceMin: number | null): string {
  if (!paceMin) return '--:--';
  const m = Math.floor(paceMin);
  const s = Math.round((paceMin - m) * 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatTime(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = Math.round(totalMin % 60);
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m}min`;
}

// Race time projection using Riegel formula
function projectRaceTime(bestPace: number | null, bestDist: number | null, targetKm: number): string | null {
  if (!bestPace || !bestDist || bestDist < 1) return null;
  const bestTimeMin = bestPace * bestDist;
  const projected = bestTimeMin * Math.pow(targetKm / bestDist, 1.06);
  return formatTime(projected);
}

const INTENSITY_COLORS: Record<string, string> = {
  'leve': 'text-green-400 bg-green-400/10 border-green-400/20',
  'moderada': 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
  'alta': 'text-orange-400 bg-orange-400/10 border-orange-400/20',
  'muito alta': 'text-red-400 bg-red-400/10 border-red-400/20',
};

const CARDIO_TYPES = ['Corrida', 'Caminhada', 'HIIT', 'Bicicleta', 'Eliptico', 'Natacao', 'Pular corda', 'Esteira', 'Outro'];
const INTENSITIES = ['leve', 'moderada', 'alta', 'muito alta'];

// ── Component ─────────────────────────────────────────────────────────────────
export default function CardioPage() {
  const supabase = createClient();
  const [sessions, setSessions] = useState<CardioSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [showTracker, setShowTracker] = useState(false);
  const [detailRun, setDetailRun] = useState<RunDetail | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [confirmDel, setConfirmDel] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [deletedList, setDeletedList] = useState<any[]>([]);
  const [showDeleted, setShowDeleted] = useState(false);
  async function loadDeleted() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('cardio_sessions').select('*').eq('user_id', user.id).not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(40);
    setDeletedList(data ?? []);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function doSoftDelete(sess: any) {
    setConfirmDel(null);
    // otimista: some da lista imediatamente
    setSessions((prev) => prev.filter((x) => x.id !== sess.id));
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const ok = await softDeleteCardio(supabase, user.id, sess);
    if (!ok) { toast.error('Erro ao excluir'); load(); return; }
    if (showDeleted) loadDeleted();
    toast.success('Corrida excluída', { action: { label: 'Desfazer', onClick: async () => { await restoreCardio(supabase, user.id, sess); load(); if (showDeleted) loadDeleted(); toast.success('Corrida restaurada'); } } });
  }
  const [showImport, setShowImport] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importRuns, setImportRuns] = useState<WatchRun[]>([]);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importDiag, setImportDiag] = useState<string | null>(null);
  const [importedStamps, setImportedStamps] = useState<Set<string>>(new Set());
  const [showLog, setShowLog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('visao-geral');
  const [goalKm, setGoalKm] = useState<number>(10);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [cardioIntel, setCardioIntel] = useState<any>(null);
  const [autopilotWeeklyKm, setAutopilotWeeklyKm] = useState<number | null>(null);

  const [form, setForm] = useState({
    type: 'Corrida', duration_min: '30', intensity: 'moderada',
    distance_km: '', calories_burned: '', avg_heart_rate: '',
    max_heart_rate: '', cadence_spm: '', elevation_gain_m: '',
    perceived_effort: '', notes: '',
  });

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase
      .from('cardio_sessions')
      .select('*')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(60);
    setSessions((data as CardioSession[]) ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    fetch('/api/cardio-intelligence').then(r => r.json()).then(d => { if (d && !d.error) setCardioIntel(d); }).catch(() => {});
    getJSON('/api/autopilot').then(d => { const km = d?.cardio?.weeklyTargetKm; if (typeof km === 'number' && km > 0) setAutopilotWeeklyKm(km); }).catch(() => {});
  }, []);

  // Native Data Bridge: sincroniza histórico do relógio e processa a fila de enriquecimento
  // ao abrir a aba (best-effort; sem relógio/permissão simplesmente não faz nada).
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      try { await onAppOpenHealthTasks(supabase, user.id); load(); } catch { /* */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openImport() {
    setShowImport(true); setImportLoading(true); setImportRuns([]); setImportDiag(null);
    // atividades já no app (p/ marcar como importadas no modal)
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: ex } = await supabase.from('cardio_sessions').select('performed_at').eq('user_id', user.id).is('deleted_at', null).gte('performed_at', new Date(Date.now() - 95 * 86400000).toISOString());
        setImportedStamps(new Set((ex ?? []).map((e: any) => String(e.performed_at))));
      }
    } catch { /* */ }
    const r = await fetchWatchRuns();
    setImportLoading(false);
    if (!r.ok) { toast.error(r.error ?? 'Não foi possível ler o relógio'); setShowImport(false); return; }
    // diagnóstico: o que o relógio realmente retornou (ajuda a ver se o Health Connect sincronizou)
    const parts: string[] = [];
    if (typeof r.rawCount === 'number') parts.push(`${r.rawCount} atividade(s) lidas do Health Connect`);
    if (r.skippedStrength) parts.push(`${r.skippedStrength} de musculação (vão p/ Treinos)`);
    if (r.skippedNoSignal) parts.push(`${r.skippedNoSignal} sem dados`);
    setImportDiag(parts.length ? parts.join(' · ') : null);
    if (r.runs.length === 0) {
      toast(r.rawCount ? 'O relógio retornou atividades, mas nenhuma de cardio para importar.' : 'Nenhuma atividade encontrada no Health Connect (últimos 90 dias).');
    }
    setImportRuns(r.runs);
  }

  async function importRun(run: WatchRun) {
    setImportingId(run.externalId);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setImportingId(null); return; }
    // evita duplicar a mesma corrida
    const { data: dup } = await supabase.from('cardio_sessions').select('id').eq('user_id', user.id).eq('performed_at', run.startedAt).maybeSingle();
    if (dup) { toast('Essa corrida já foi importada.'); setImportingId(null); return; }
    // não reimporta corrida que o usuário excluiu (tombstone)
    const fp = computeFingerprint({ userId: user.id, performedAt: run.startedAt, durationSeconds: run.durationMin * 60, distanceMeters: run.distanceKm ? run.distanceKm * 1000 : null, activityType: run.type, routeStart: run.coordinates.length ? { latitude: run.coordinates[0].lat, longitude: run.coordinates[0].lng } : null });
    const { data: tomb } = await supabase.from('cardio_import_tombstones').select('id').eq('user_id', user.id).eq('activity_fingerprint', fp).maybeSingle();
    if (tomb) { toast('Essa corrida foi excluída por você — não será reimportada. Use "Importar novamente" nas Atividades excluídas se quiser.'); setImportingId(null); return; }
    const provider = 'health_connect';
    const { data: inserted, error } = await supabase.from('cardio_sessions').insert({
      user_id: user.id,
      performed_at: run.startedAt,
      type: run.type,
      duration_min: run.durationMin,
      intensity: runIntensity(run.distanceKm, run.durationMin),
      distance_km: run.distanceKm || null,
      calories_burned: run.calories,
      avg_hr: run.avgHr,
      gps_track: run.coordinates.length > 1 ? { coordinates: run.coordinates, max_speed_kmh: 0 } : null,
      notes: 'Importado do relógio',
      source_provider: provider,
      source_transport: 'health_connect',
      external_id: run.externalId,
    }).select('id').single();
    if (!error && inserted) {
      const sid = (inserted as any).id;
      try { await supabase.from('cardio_session_sources').insert({ user_id: user.id, session_id: sid, provider, transport: 'health_connect', external_id: run.externalId }); } catch { /* ok */ }
      // Persistência completa em segundo plano (rota + FC + métricas)
      void (async () => {
        try {
          const gps = processGpsPoints((run.gpsPoints ?? []).map(p => ({ latitude: p.lat, longitude: p.lng, timestamp: p.t, altitude: p.altitude })));
          if (gps.length > 1) {
            const rows = gps.map(p => ({ user_id: user.id, session_id: sid, recorded_at: p.timestamp ?? null, latitude: p.latitude, longitude: p.longitude, altitude: p.altitude ?? null, source_provider: provider }));
            for (let k = 0; k < rows.length; k += 500) await supabase.from('cardio_gps_points').insert(rows.slice(k, k + 500));
          }
          const samples = (run.heartRateSamples ?? []).map(h => ({ timestamp: h.t, bpm: h.bpm }));
          if (samples.length) {
            const hrRows = samples.map(h => ({ user_id: user.id, session_id: sid, recorded_at: h.timestamp ?? null, bpm: h.bpm, source_provider: provider }));
            for (let k = 0; k < hrRows.length; k += 500) await supabase.from('cardio_heart_rate_samples').insert(hrRows.slice(k, k + 500));
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const prof = (await supabase.from('profiles').select('age').eq('id', user.id).maybeSingle()).data as any;
          const hr = processHeartRate(samples, run.maxHr, prof?.age ?? null);
          const status = importStatus({ gpsPoints: run.gpsPoints ?? [], heartRateSamples: samples, distanceMeters: run.distanceMeters });
          await supabase.from('cardio_sessions').update({ max_hr: hr.max, hr_metrics: hr, import_status: status, provider_distance_meters: run.distanceMeters, coach_processed_distance_meters: run.distanceMeters }).eq('id', sid);
        } catch { /* não-fatal */ }
      })();
    }
    setImportingId(null);
    if (error) { toast.error('Erro ao importar'); return; }
    toast.success('Corrida importada do relógio!');
    setShowImport(false);
    load();
  }

  async function saveSession() {
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const cardioRow = {
      id: newId(),
      user_id: user.id,
      type: form.type,
      duration_min: parseInt(form.duration_min) || 0,
      intensity: form.intensity,
      distance_km: form.distance_km ? parseFloat(form.distance_km) : null,
      calories_burned: form.calories_burned ? parseInt(form.calories_burned) : null,
      avg_heart_rate: form.avg_heart_rate ? parseInt(form.avg_heart_rate) : null,
      max_heart_rate: form.max_heart_rate ? parseInt(form.max_heart_rate) : null,
      cadence_spm: form.cadence_spm ? parseInt(form.cadence_spm) : null,
      elevation_gain_m: form.elevation_gain_m ? parseFloat(form.elevation_gain_m) : null,
      perceived_effort: form.perceived_effort ? parseInt(form.perceived_effort) : null,
      notes: form.notes || null,
    };
    const result = await insertOrQueue(supabase, [{ table: 'cardio_sessions', rows: [cardioRow] }], 'Atividade');
    setSaving(false);
    if (result === 'error') { toast.error('Erro ao registrar'); return; }
    toast.success(result === 'queued' ? 'Atividade salva offline — será enviada ao reconectar.' : 'Atividade registrada!');
    if (result === 'sent') flushQueue(supabase).catch(() => {});
    setForm({ type: 'Corrida', duration_min: '30', intensity: 'moderada', distance_km: '', calories_burned: '', avg_heart_rate: '', max_heart_rate: '', cadence_spm: '', elevation_gain_m: '', perceived_effort: '', notes: '' });
    setShowLog(false);
    load();
  }

  async function fetchAiAnalysis() {
    setAiLoading(true);
    try {
      const res = await fetch('/api/analyze-cardio', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAiAnalysis(data.analysis);
    } catch { toast.error('Erro ao carregar analise do Coach'); }
    finally { setAiLoading(false); }
  }

  // ── Computed stats ──────────────────────────────────────────────────────────
  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekSessions = sessions.filter(s => sessionDate(s) >= weekStart);
  const prevWeekStart = startOfWeek(subWeeks(now, 1), { weekStartsOn: 1 });
  const prevWeekEnd = new Date(weekStart.getTime() - 1);
  const prevWeekSessions = sessions.filter(s => {
    const d = sessionDate(s);
    return d >= prevWeekStart && d <= prevWeekEnd;
  });

  const weekKm = weekSessions.reduce((s, r) => s + (r.distance_km ?? 0), 0);
  const prevWeekKm = prevWeekSessions.reduce((s, r) => s + (r.distance_km ?? 0), 0);
  const weekMin = weekSessions.reduce((s, r) => s + r.duration_min, 0);

  const allRuns = sessions.filter(s => s.type === 'Corrida' && s.distance_km);
  const totalKm = allRuns.reduce((s, r) => s + (r.distance_km ?? 0), 0);
  const totalMin = sessions.reduce((s, r) => s + r.duration_min, 0);

  const paces = allRuns.map(paceFromSession).filter(Boolean) as number[];
  const bestPace = paces.length > 0 ? Math.min(...paces) : null;
  const avgPace = paces.length > 0 ? paces.reduce((a, b) => a + b, 0) / paces.length : null;
  const longestRun = allRuns.length > 0 ? Math.max(...allRuns.map(r => r.distance_km ?? 0)) : 0;

  // Volume increase warning (10% rule)
  const volumeAlert = prevWeekKm > 0 && weekKm > prevWeekKm * 1.1
    ? `Volume aumentou ${Math.round(((weekKm / prevWeekKm) - 1) * 100)}% esta semana (limite seguro: 10%). Risco de sobrecarga.`
    : null;

  // Streak
  let streak = 0;
  const todayStr = format(now, 'yyyy-MM-dd');
  const sessionDates = new Set(sessions.map(s => format(sessionDate(s), 'yyyy-MM-dd')));
  for (let i = 0; i <= 30; i++) {
    const d = format(subDays(now, i), 'yyyy-MM-dd');
    if (sessionDates.has(d)) streak++;
    else if (i > 0) break;
  }

  // Weekly chart data (last 8 weeks)
  const weeklyData = Array.from({ length: 8 }, (_, i) => {
    const ws = startOfWeek(subWeeks(now, 7 - i), { weekStartsOn: 1 });
    const we = new Date(ws.getTime() + 6 * 86400000);
    const km = sessions.filter(s => {
      const d = sessionDate(s);
      return d >= ws && d <= we && s.distance_km;
    }).reduce((s, r) => s + (r.distance_km ?? 0), 0);
    return {
      week: format(ws, 'dd/MM', { locale: ptBR }),
      km: Math.round(km * 10) / 10,
    };
  });

  // Pace trend (last 12 runs)
  const paceData = allRuns.slice(0, 12).reverse().map((s, i) => ({
    run: i + 1,
    pace: paceFromSession(s),
    date: format(sessionDate(s), 'dd/MM', { locale: ptBR }),
  })).filter(d => d.pace !== null);

  // Recovery status
  const last2DaysSessions = sessions.filter(s => sessionDate(s) >= subDays(now, 2));
  const highIntensityRecent = last2DaysSessions.filter(s => s.intensity === 'alta' || s.intensity === 'muito alta');
  const recoveryStatus = highIntensityRecent.length >= 2 ? 'Precisa descanso' : last2DaysSessions.length >= 2 ? 'Atencao' : 'Boa';
  const recoveryColor = recoveryStatus === 'Boa' ? 'text-green-400' : recoveryStatus === 'Atencao' ? 'text-yellow-400' : 'text-red-400';

  // Meta semanal ÚNICA (V10 Bloco 26/48): a do plano de cardio (motor adaptativo ao histórico, cardio-intelligence).
  // A do autopilot (sessões × minutos × 0,12) só entra se o plano não vier. Sem nenhuma: sem meta (antes inventava 20 km).
  const weeklyGoal: number | null = cardioIntel?.plan?.weeklyKm?.ideal ?? autopilotWeeklyKm ?? null;
  const goalPct = weeklyGoal ? Math.min(100, Math.round((weekKm / weeklyGoal) * 100)) : 0;

  if (loading) return (
    <div className="flex items-center justify-center min-h-64">
      <Loader2 className="h-8 w-8 animate-spin text-orange-400" />
    </div>
  );

  if (showTracker) return (
    <ScreenErrorBoundary onReset={() => setShowTracker(false)}>
      <RunningTracker onClose={() => setShowTracker(false)} onSaved={() => { setShowTracker(false); load(); }} />
    </ScreenErrorBoundary>
  );

  if (detailRun) return (
    <ScreenErrorBoundary onReset={() => setDetailRun(null)}>
      <RunDetailModal run={detailRun} onClose={() => setDetailRun(null)} />
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => setConfirmDel(null)}>
          <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-5" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-bold text-zinc-100 mb-2">Excluir esta corrida?</p>
            <p className="text-[13px] text-zinc-400">Distância: {confirmDel.distance_km ?? '—'} km · {confirmDel.type}</p>
            <p className="text-[13px] text-zinc-400">Origem: {sourceLabel(confirmDel.source_provider, confirmDel.source_transport)}</p>
            <p className="text-[12px] text-zinc-500 mt-2">Será removida do histórico e deixará de influenciar estatísticas, metas, evolução, nutrição e recuperação.</p>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setConfirmDel(null)} className="flex-1 py-2.5 rounded-xl border border-zinc-700 text-zinc-300 font-semibold">Cancelar</button>
              <button onClick={() => doSoftDelete(confirmDel)} className="flex-1 py-2.5 rounded-xl bg-edn-danger hover:bg-[#9B6A6A] text-edn-on-primary font-bold">Excluir corrida</button>
            </div>
          </div>
        </div>
      )}
    </ScreenErrorBoundary>
  );

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300 pb-6">

      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Cardio</h1>
          <p className="text-sm text-zinc-500 mt-0.5">Treinamento de corrida inteligente</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowLog(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> Registrar
          </Button>
          <Button size="sm" variant="outline" onClick={openImport} className="gap-1.5">
            <Watch className="h-3.5 w-3.5" /> Relógio
          </Button>
          <Button size="sm" onClick={() => setShowTracker(true)} className="gap-1.5 bg-orange-500 hover:bg-orange-400 text-edn-on-primary border-0">
            <Play className="h-3.5 w-3.5 fill-current" /> Correr
          </Button>
        </div>
      </div>
      {/* ── Volume alert ─────────────────────────────────────────── */}
      {volumeAlert && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5">
          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <p className="text-xs text-red-300 leading-relaxed">{volumeAlert}</p>
        </div>
      )}

      {/* ── Tabs ─────────────────────────────────────────────────── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-zinc-900 border border-zinc-800 w-full">
          <TabsTrigger value="visao-geral" className="flex-1 text-xs">Visão geral</TabsTrigger>
          <TabsTrigger value="evolucao" className="flex-1 text-xs">Evolução</TabsTrigger>
          <TabsTrigger value="historico" className="flex-1 text-xs">Histórico</TabsTrigger>
          <TabsTrigger value="projeção" className="flex-1 text-xs">Projeção</TabsTrigger>
        </TabsList>

        {/* ═══════════════════════════════════════════════════════════
            TAB: VISAO GERAL
        ═══════════════════════════════════════════════════════════ */}
        <TabsContent value="visao-geral" className="mt-4 space-y-4">

          {/* Hero dashboard */}
          <div className="rounded-2xl bg-gradient-to-br from-[#3D2010] to-[#1A1005] border border-edn-primary/35 p-5 text-zinc-100">
            <div className="flex items-center gap-2 mb-4">
              <Flame className="h-5 w-5" />
              <span className="text-sm font-semibold opacity-90">Semana Atual</span>
              <span className={cn('ml-auto text-xs font-semibold px-2 py-0.5 rounded-full bg-edn-primary/15 text-edn-primary', recoveryColor === 'text-green-400' ? 'text-white' : 'text-white')}>
                Recuperação: {recoveryStatus}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: 'Km', value: weekKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), icon: <MapPin className="h-4 w-4" /> },
                { label: 'Sessões', value: weekSessions.length, icon: <Activity className="h-4 w-4" /> },
                { label: 'Streak', value: `${streak}d`, icon: <Zap className="h-4 w-4" /> },
              ].map(s => (
                <div key={s.label} className="bg-black/25 border border-white/[0.06] rounded-xl p-3 text-center">
                  <div className="flex justify-center mb-1 opacity-80">{s.icon}</div>
                  <p className="text-xl font-black">{s.value}</p>
                  <p className="text-[10px] opacity-70">{s.label}</p>
                </div>
              ))}
            </div>

            {weeklyGoal != null ? (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="opacity-80">Meta semanal (plano de cardio)</span>
                  <span className="font-semibold tabular-nums">{weekKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / {weeklyGoal} km ({goalPct}%)</span>
                </div>
                <div className="h-2 rounded-full bg-white/[0.08]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalPct} aria-label="Progresso da meta semanal">
                  <div className="h-full rounded-full bg-white transition-all" style={{ width: `${goalPct}%` }} />
                </div>
              </div>
            ) : (
              <p className="text-xs opacity-80">Meta semanal ainda não definida — registre corridas para o plano calcular.</p>
            )}
          </div>

          {/* Performance grid */}
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Melhor pace', value: formatPace(bestPace), sub: 'por km', icon: <Zap className="h-4 w-4" />, color: 'text-orange-400' },
              { label: 'Pace médio', value: formatPace(avgPace), sub: 'por km', icon: <Activity className="h-4 w-4" />, color: 'text-edn-primary' },
              { label: 'Total km', value: totalKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), sub: 'acumulado', icon: <MapPin className="h-4 w-4" />, color: 'text-green-400' },
              { label: 'Longão', value: `${longestRun.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`, sub: 'recorde pessoal', icon: <Award className="h-4 w-4" />, color: 'text-purple-400' },
              { label: 'Tempo total', value: formatTime(totalMin), sub: 'em atividade', icon: <Clock className="h-4 w-4" />, color: 'text-yellow-400' },
              { label: 'Esta Semana', value: formatTime(weekMin), sub: `${weekKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`, icon: <TrendingUp className="h-4 w-4" />, color: 'text-red-400' },
            ].map(stat => (
              <div key={stat.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <div className={cn('mb-1', stat.color)}>{stat.icon}</div>
                <p className="text-xl font-bold text-zinc-100">{stat.value}</p>
                <p className="text-xs text-zinc-500">{stat.label}</p>
                <p className="text-[10px] text-zinc-600 mt-0.5">{stat.sub}</p>
              </div>
            ))}
          </div>

          {/* Coach EDN IA */}
          <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-500/20">
                  <Sparkles className="h-5 w-5 text-orange-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-100">Coach EDN</p>
                  <p className="text-[10px] text-zinc-500">Análise inteligente do seu condicionamento</p>
                </div>
              </div>
              <button
                onClick={fetchAiAnalysis}
                disabled={aiLoading}
                aria-label="Atualizar análise do Coach EDN"
                className="p-2.5 rounded-lg bg-edn-primary/20 text-edn-primary hover:bg-edn-primary/30 transition-colors"
              >
                <RefreshCw className={cn('h-4 w-4', aiLoading && 'animate-spin')} />
              </button>
            </div>

            {aiLoading && (
              <div className="flex items-center gap-2 py-3">
                <Radio className="h-4 w-4 text-orange-400 animate-pulse" />
                <p className="text-sm text-zinc-400">Analisando seu desempenho...</p>
              </div>
            )}

            {aiAnalysis && !aiLoading && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  {aiAnalysis.trend === 'improving' && <TrendingUp className="h-4 w-4 text-green-400" />}
                  {aiAnalysis.trend === 'declining' && <TrendingUp className="h-4 w-4 text-red-400 rotate-180" />}
                  {aiAnalysis.trend === 'stable' && <Activity className="h-4 w-4 text-yellow-400" />}
                  <span className={cn('text-xs font-semibold',
                    aiAnalysis.fatigue_level === 'alta' ? 'text-red-400' :
                    aiAnalysis.fatigue_level === 'atencao' ? 'text-yellow-400' : 'text-green-400'
                  )}>
                    Fadiga: {aiAnalysis.fatigue_level === 'normal' ? 'Normal' : aiAnalysis.fatigue_level === 'atencao' ? 'Atencao' : 'Alta'}
                  </span>
                </div>

                <p className="text-sm text-zinc-300 leading-relaxed">{aiAnalysis.summary}</p>

                {aiAnalysis.insights.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {aiAnalysis.insights.map((ins: string, i: number) => (
                      <div key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-orange-400 shrink-0 mt-0.5" />
                        <p className="text-xs text-zinc-400">{ins}</p>
                      </div>
                    ))}
                  </div>
                )}

                {aiAnalysis.recommendation && (
                  <div className="rounded-lg bg-orange-500/10 border border-orange-500/20 p-3 mt-2">
                    <p className="text-xs font-semibold text-orange-300 mb-0.5">Recomendacao</p>
                    <p className="text-xs text-zinc-300">{aiAnalysis.recommendation}</p>
                  </div>
                )}
              </div>
            )}

            {!aiAnalysis && !aiLoading && (
              <button onClick={fetchAiAnalysis} className="w-full py-2.5 text-sm text-orange-400 font-medium hover:text-orange-300 transition-colors">
                Analisar meu desempenho com IA
              </button>
            )}
          </div>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════
            TAB: EVOLUCAO
        ═══════════════════════════════════════════════════════════ */}
        <TabsContent value="evolucao" className="mt-4 space-y-5">

          {/* Weekly distance chart */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm font-semibold text-zinc-200 mb-1">Distancia Semanal</p>
            <p className="text-xs text-zinc-500 mb-4">Ultimas 8 semanas (km)</p>
            {weeklyData.some(d => d.km > 0) ? (
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={weeklyData} margin={{ left: -20, right: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                  <XAxis dataKey="week" tick={{ fill: '#607D8B', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#607D8B', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', borderRadius: 8 }}
                    labelStyle={{ color: '#D7E0E5' }}
                    itemStyle={{ color: '#C8FA75' }}
                    formatter={(v: number) => [`${v} km`, 'Distancia']}
                  />
                  <Bar dataKey="km" fill="#C8FA75" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-32 flex items-center justify-center">
                <p className="text-sm text-zinc-600">Sem dados suficientes</p>
              </div>
            )}
          </div>

          {/* Pace trend */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm font-semibold text-zinc-200 mb-1">Evolução do pace</p>
            <p className="text-xs text-zinc-500 mb-4">Ultimas corridas (min/km)</p>
            {paceData.length >= 2 ? (
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={paceData} margin={{ left: -20, right: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                  <XAxis dataKey="date" tick={{ fill: '#607D8B', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#607D8B', fontSize: 10 }} domain={['auto', 'auto']} tickFormatter={(v: number) => formatPace(v)} />
                  <Tooltip
                    contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', borderRadius: 8 }}
                    labelStyle={{ color: '#D7E0E5' }}
                    formatter={(v: number) => [formatPace(v), 'Pace']}
                  />
                  <Line type="monotone" dataKey="pace" stroke="#C8FA75" strokeWidth={2} dot={{ fill: '#C8FA75', r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-32 flex items-center justify-center">
                <p className="text-sm text-zinc-600">Registre pelo menos 2 corridas com distancia para ver o pace</p>
              </div>
            )}
          </div>

          {/* Monthly summary */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
            <p className="text-sm font-semibold text-zinc-200">Resumo do Mes</p>
            {(() => {
              const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
              const monthSessions = sessions.filter(s => sessionDate(s) >= monthStart);
              const monthKm = monthSessions.filter(s => s.distance_km).reduce((s, r) => s + (r.distance_km ?? 0), 0);
              const monthMin = monthSessions.reduce((s, r) => s + r.duration_min, 0);
              return (
                <div className="grid grid-cols-3 gap-3 text-center">
                  {[
                    { label: 'Sessões', value: monthSessions.length },
                    { label: 'Km', value: monthKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) },
                    { label: 'Tempo', value: formatTime(monthMin) },
                  ].map(s => (
                    <div key={s.label} className="bg-zinc-800 rounded-lg p-3">
                      <p className="text-lg font-bold text-zinc-100">{s.value}</p>
                      <p className="text-[10px] text-zinc-500">{s.label}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════
            TAB: HISTORICO
        ═══════════════════════════════════════════════════════════ */}
        <TabsContent value="historico" className="mt-4 space-y-3">
          {sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-700 p-10 text-center">
              <Flame className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm text-zinc-400">Nenhuma atividade registrada</p>
              <p className="text-xs text-zinc-600 mt-1">Registre manualmente ou use o GPS</p>
            </div>
          ) : (
            sessions.map(s => {
              const pace = paceFromSession(s);
              const dt = sessionDate(s);
              return (
                <div key={s.id}
                  onClick={() => s.distance_km ? setDetailRun({
                    coordinates: s.gps_track?.coordinates ?? [],
                    distanceKm: s.distance_km ?? 0,
                    durationMin: s.duration_min,
                    paceLabel: pace ? formatPace(pace) : '--:--',
                    dateLabel: format(dt, "dd 'de' MMM", { locale: ptBR }),
                    calories: s.calories_burned ?? null,
                    coachAnalysis: s.coach_analysis ?? null,
                    hrMetrics: (s as any).hr_metrics ?? null,
                    sourceLabel: sourceLabel(s.source_provider, s.source_transport),
                  }) : undefined}
                  className={cn("rounded-xl border border-zinc-800 bg-zinc-900 p-4", s.distance_km && "cursor-pointer hover:border-zinc-700 transition-colors")}>
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-zinc-100 text-sm">{s.type}</span>
                        <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border', INTENSITY_COLORS[s.intensity] ?? 'text-zinc-400 bg-zinc-800 border-zinc-700')}>
                          {s.intensity}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {format(dt, "EEEE, dd 'de' MMM", { locale: ptBR })}
                      </p>
                      <p className="text-[10px] text-zinc-600 mt-0.5">{sourceLabel(s.source_provider, s.source_transport)}</p>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); setConfirmDel({ id: s.id, type: s.type, distance_km: s.distance_km, duration_min: s.duration_min, performed_at: (s as any).performed_at ?? null, created_at: (s as any).created_at, source_provider: s.source_provider ?? null, source_transport: s.source_transport ?? null, external_id: s.external_id ?? null, gps_track: s.gps_track?.coordinates?.length ? { coordinates: [s.gps_track.coordinates[0]] } : null }); }} className="p-1.5 -mr-1 text-zinc-600 hover:text-edn-danger-soft transition-colors" title="Excluir atividade">
                      <Trash2 className="h-4 w-4" />
                    </button>
                    {s.distance_km && (
                      <div className="text-right">
                        <p className="text-lg font-black text-orange-400">{s.distance_km} km</p>
                        {pace && <p className="text-xs text-zinc-500">{formatPace(pace)} /km</p>}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-zinc-500">
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{formatTime(s.duration_min)}</span>
                    {s.avg_heart_rate && <span className="flex items-center gap-1"><Heart className="h-3 w-3 text-red-400" />{s.avg_heart_rate} bpm</span>}
                    {s.cadence_spm && <span className="flex items-center gap-1"><Footprints className="h-3 w-3" />{s.cadence_spm} spm</span>}
                    {s.elevation_gain_m && <span className="flex items-center gap-1"><Mountain className="h-3 w-3" />+{s.elevation_gain_m}m</span>}
                    {s.calories_burned && <span className="flex items-center gap-1"><Flame className="h-3 w-3 text-orange-400" />{s.calories_burned} kcal</span>}
                    {s.perceived_effort && <span className="flex items-center gap-1"><Star className="h-3 w-3 text-yellow-400" />{s.perceived_effort}/10</span>}
                    {s.gps_track && <span className="flex items-center gap-1 text-edn-primary"><MapPin className="h-3 w-3" />GPS</span>}
                    {s.distance_km && <span className="ml-auto text-edn-primary-soft font-medium">{s.gps_track ? 'Toque: replay · story' : 'Toque: story'}</span>}
                  </div>

                  {s.notes && <p className="text-xs text-zinc-500 mt-2 italic">{s.notes}</p>}
                </div>
              );
            })
          )}

          {/* Atividades excluídas */}
          <button onClick={() => { const n = !showDeleted; setShowDeleted(n); if (n) loadDeleted(); }} className="w-full text-left text-[11px] text-zinc-500 hover:text-zinc-300 pt-2">
            {showDeleted ? '▾' : '▸'} Atividades excluídas{deletedList.length ? ` (${deletedList.length})` : ''}
          </button>
          {showDeleted && deletedList.map((d) => (
            <div key={d.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[12px] text-zinc-300">{d.type} · {d.distance_km ?? '—'} km · {formatTime(d.duration_min)}</p>
                <p className="text-[10px] text-zinc-600">{sourceLabel(d.source_provider, d.source_transport)} · excluída {d.deleted_at ? format(new Date(d.deleted_at), 'dd/MM', { locale: ptBR }) : ''}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button onClick={async () => { const { data: { user } } = await supabase.auth.getUser(); if (!user) return; await restoreCardio(supabase, user.id, d); load(); loadDeleted(); toast.success('Corrida restaurada'); }} className="text-[11px] font-bold text-edn-success-soft px-2 py-1">Restaurar</button>
                <button onClick={async () => { if (!confirm('Excluir permanentemente? Esta ação não pode ser desfeita.')) return; const { data: { user } } = await supabase.auth.getUser(); if (!user) return; await permanentlyDeleteCardio(supabase, user.id, d.id); loadDeleted(); toast.success('Excluída definitivamente'); }} className="text-[11px] font-bold text-edn-danger-soft px-2 py-1">Excluir</button>
              </div>
            </div>
          ))}
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════
            TAB: PROJECAO
        ═══════════════════════════════════════════════════════════ */}
        <TabsContent value="projeção" className="mt-4 space-y-4">

          {/* Race projector */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
            <div className="flex items-center gap-2 mb-4">
              <Target className="h-5 w-5 text-orange-400" />
              <p className="font-semibold text-zinc-100">Projecao de Prova</p>
            </div>
            <p className="text-xs text-zinc-500 mb-4">
              Baseado no seu melhor pace ({formatPace(bestPace)} /km) usando a fórmula de Riegel
            </p>

            <div className="flex gap-2 mb-5">
              {[5, 10, 21, 42].map(km => (
                <button
                  key={km}
                  onClick={() => setGoalKm(km)}
                  className={cn(
                    'flex-1 py-2 rounded-lg text-sm font-semibold transition-colors',
                    goalKm === km
                      ? 'bg-orange-500 text-edn-on-primary'
                      : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                  )}
                >
                  {km} km
                </button>
              ))}
            </div>

            {bestPace ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-zinc-800 p-4 text-center">
                  <p className="text-xs text-zinc-500 mb-1">Projecao para {goalKm} km</p>
                  <p className="text-3xl font-black text-orange-400">{projectRaceTime(bestPace, longestRun > 0 ? longestRun : allRuns[0]?.distance_km ?? null, goalKm)}</p>
                  <p className="text-xs text-zinc-500 mt-1">baseado no seu melhor desempenho</p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Pace alvo', value: formatPace(bestPace * Math.pow(goalKm / Math.max(longestRun, 1), 0.06)) },
                    { label: 'Ritmo', value: `${Math.round(1 / (bestPace * Math.pow(goalKm / Math.max(longestRun, 1), 0.06)) * 60 * 10) / 10} km/h` },
                  ].map(s => (
                    <div key={s.label} className="bg-zinc-800 rounded-lg p-3 text-center">
                      <p className="text-lg font-bold text-zinc-100">{s.value}</p>
                      <p className="text-[10px] text-zinc-500">{s.label}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3">
                  <p className="text-xs text-orange-300 font-semibold mb-1">Para completar {goalKm} km você precisa:</p>
                  <p className="text-xs text-zinc-400">
                    {goalKm <= longestRun
                      ? 'Você ja tem base para esta distancia! Foque no pace.'
                      : `Aumentar seu longão atual de ${longestRun.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km gradualmente (progressão gradual, sem regra fixa garantida).`}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-center py-6">
                <p className="text-sm text-zinc-500">Registre pelo menos 1 corrida com distancia para ver a projeção</p>
              </div>
            )}
          </div>

          {/* Training suggestions */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
            <p className="text-sm font-semibold text-zinc-200">Treinos Sugeridos para {goalKm} km</p>
            {[
              { type: 'Corrida Facil', desc: `${Math.round(goalKm * 0.4)}-${Math.round(goalKm * 0.5)} km | Pace suave | Zona Z2`, color: 'text-green-400', days: '2-3x por semana' },
              { type: 'Intervalo', desc: `4-6x 800m | Pace de prova | Descanso 2min`, color: 'text-orange-400', days: '1x por semana' },
              { type: 'Longao', desc: `${Math.round(goalKm * 0.7)}-${Math.round(goalKm * 0.9)} km | Pace leve | Construir base`, color: 'text-edn-primary', days: '1x por semana' },
            ].map(t => (
              <div key={t.type} className="flex items-start gap-3 rounded-lg bg-zinc-800 p-3">
                <div className={cn('h-2 w-2 rounded-full mt-1.5 shrink-0', t.color.replace('text-', 'bg-'))} />
                <div>
                  <p className={cn('text-sm font-semibold', t.color)}>{t.type}</p>
                  <p className="text-xs text-zinc-400">{t.desc}</p>
                  <p className="text-[10px] text-zinc-600 mt-0.5">{t.days}</p>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* V10 Bloco 26: plano e análises recolhidos — a visão da semana e o histórico vêm primeiro */}
      <details className="group rounded-xl border border-zinc-800 bg-zinc-900">
        <summary className="flex items-center gap-2 px-4 min-h-[52px] cursor-pointer list-none text-sm font-semibold text-zinc-200">
          <Activity className="h-4 w-4 text-edn-primary" aria-hidden="true" />
          Plano e inteligência de corrida
          {weeklyGoal != null && <span className="ml-1 text-xs font-normal text-zinc-400">· meta {weeklyGoal} km/semana</span>}
          <ChevronRight className="h-4 w-4 ml-auto text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <div className="space-y-5 px-3 pb-3">
      <AutopilotCard mode="cardio" weeklyKmOverride={cardioIntel?.plan?.weeklyKm?.ideal ?? null} />

      <CardioIntelligenceCards intel={cardioIntel} />

      {/* ════ V8.13 — Evolução da corrida ════ */}
      {cardioIntel?.evolution && cardioIntel.evolution.efficiency !== 'sem_dados' && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-edn-success" />
            <span className="text-base font-extrabold italic text-zinc-100">Evolução da corrida</span>
            <span className={cn('ml-auto text-[10px] px-2 py-0.5 rounded-full font-bold capitalize',
              cardioIntel.evolution.efficiency === 'melhorando' ? 'bg-edn-success/20 text-edn-success-soft' :
              cardioIntel.evolution.efficiency === 'piorando' ? 'bg-edn-danger/20 text-edn-danger-soft' : 'bg-black/30 text-zinc-400')}>
              {cardioIntel.evolution.efficiency}
            </span>
          </div>
          {cardioIntel.evolution.report?.positives?.length > 0 && (
            <p className="text-[11px] text-zinc-300">✅ {cardioIntel.evolution.report.positives.join(' · ')}</p>
          )}
          {cardioIntel.evolution.report?.limiter && (
            <p className="text-[11px] text-edn-primary">Limitador: {cardioIntel.evolution.report.limiter}</p>
          )}
          <p className="text-[11px] text-zinc-400">📌 {cardioIntel.evolution.report?.nextStrategy}</p>
          {cardioIntel.evolution.records?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {cardioIntel.evolution.records.map((r: any) => (
                <span key={r.label} className="text-[10px] bg-black/30 border border-white/[0.06] rounded-lg px-2 py-1 text-zinc-300">🏅 {r.label}: {Math.floor(r.timeMin)}:{String(Math.round((r.timeMin % 1) * 60)).padStart(2, '0')}</span>
              ))}
            </div>
          )}
          <div>
            <p className="text-[10px] text-zinc-500 mb-1">Próximas 4 semanas {cardioIntel.evolution.validateIncrease ? '(progressão)' : '(consolidação — sem subir carga)'}</p>
            <div className="grid grid-cols-4 gap-2">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {cardioIntel.evolution.nextTargets.map((t: any) => (
                <div key={t.week} className={cn('rounded-lg border p-2 text-center', t.type === 'deload' ? 'bg-edn-danger/10 border-edn-danger/30' : t.type === 'progressao' ? 'bg-edn-success/10 border-edn-success/25' : 'bg-black/30 border-white/[0.06]')}>
                  <p className="text-[10px] text-zinc-500">Sem {t.week}</p>
                  <p className="text-sm font-black italic text-zinc-100">{t.km}<span className="text-[10px] text-zinc-500">km</span></p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ════ V8 — Meu momento na corrida ════ */}
      {cardioIntel?.moment && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-orange-400" />
            <span className="text-base font-extrabold italic text-zinc-100">Meu momento na corrida</span>
            {cardioIntel.usedWearable && <span className="ml-auto text-[10px] bg-[#4A5D6E] text-[#8FA3AD] px-2 py-0.5 rounded-full font-semibold">⌚ relógio</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Nível</p><p className="text-sm font-bold text-zinc-100">{cardioIntel.moment.level}</p></div>
            <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Forma atual</p><p className="text-sm font-bold text-edn-success">{cardioIntel.moment.form}</p></div>
            <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Maior evolução</p><p className="text-sm font-bold text-orange-400">{cardioIntel.moment.biggestImprovement}</p></div>
            <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Maior limitador</p><p className="text-sm font-bold text-edn-primary">{cardioIntel.moment.limiter}</p></div>
          </div>
          <div className="rounded-lg bg-orange-500/10 border border-orange-500/30 p-2.5">
            <p className="text-[10px] text-zinc-500">Próximo treino sugerido</p>
            <p className="text-sm font-bold text-zinc-100">{cardioIntel.moment.nextWorkout}</p>
            {cardioIntel.adaptive?.adjusted && <p className="text-[11px] text-zinc-400 mt-0.5">{cardioIntel.adaptive.reason}</p>}
          </div>
          {cardioIntel.performance?.message && <p className="text-[11px] text-zinc-400">📈 {cardioIntel.performance.message}</p>}
        </div>
      )}

      {/* Carga de treino + Fase de prova */}
      {cardioIntel?.load && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-bold text-zinc-100 flex items-center gap-1.5"><BarChart2 className="h-4 w-4 text-orange-400" />Carga de treino</span>
            <span className="text-sm font-black italic text-orange-400">{cardioIntel.load.score}<span className="text-[10px] text-zinc-500">/100 · {cardioIntel.load.risk}</span></span>
          </div>
          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden mb-2"><div className="h-full rounded-full bg-gradient-to-r from-edn-success via-edn-warning to-[#C0453A]" style={{ width: `${cardioIntel.load.score}%` }} /></div>
          <p className="text-[11px] text-zinc-400">{cardioIntel.load.note}</p>
          <div className="flex gap-3 mt-2 text-[11px] text-zinc-500">
            <span>7d: <strong className="text-zinc-300">{cardioIntel.volume?.km7}km</strong></span>
            <span>28d: <strong className="text-zinc-300">{cardioIntel.volume?.km28}km</strong></span>
            <span>ACWR: <strong className="text-zinc-300">{cardioIntel.load.acwr}</strong></span>
          </div>
          {cardioIntel.racePhase?.phase && (
            <div className="mt-3 pt-3 border-t border-white/[0.06]">
              <p className="text-[11px] text-zinc-300"><span className="font-bold text-edn-success-soft">Fase de prova: {cardioIntel.racePhase.label}</span>{cardioIntel.race?.weeks != null ? ` · faltam ${cardioIntel.race.weeks} sem.` : ''}</p>
              <p className="text-[11px] text-zinc-500">{cardioIntel.racePhase.objective}</p>
            </div>
          )}
        </div>
      )}

      {/* Zonas de FC */}
      {cardioIntel?.zones && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm font-bold text-zinc-100 mb-2 flex items-center gap-1.5"><Heart className="h-4 w-4 text-[#C0453A]" />Zonas de treino <span className="text-[10px] font-normal text-zinc-500">· FC máx {cardioIntel.zones.maxHr} ({cardioIntel.zones.source})</span></p>
          <div className="space-y-1">
            {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
            {cardioIntel.zones.zones.map((z: any) => (
              <div key={z.zone} className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300"><strong>{z.zone}</strong> · {z.label}</span>
                <span className="text-zinc-400">{z.hrLow}–{z.hrHigh} bpm</span>
              </div>
            ))}
          </div>
          {cardioIntel.zones.source === 'estimado' && <p className="text-[10px] text-zinc-600 mt-1.5">Zonas estimadas pela idade — conecte o relógio (Health Connect) para FC real.</p>}
        </div>
      )}

        </div>
      </details>

      {/* ── Log modal ────────────────────────────────────────────── */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <Watch className="h-4 w-4 text-edn-primary" />
                <p className="font-semibold text-zinc-100">Importar do relógio</p>
              </div>
              <button onClick={() => setShowImport(false)} className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-4 overflow-y-auto">
              {importLoading ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3 text-zinc-500">
                  <Loader2 className="h-6 w-6 animate-spin text-edn-primary" />
                  <p className="text-sm">Lendo corridas do Health Connect…</p>
                </div>
              ) : importRuns.length === 0 ? (
                <div className="text-center py-8 text-zinc-500">
                  <p className="text-sm">Nenhuma atividade de cardio encontrada (últimos 90 dias).</p>
                  {importDiag && <p className="text-xs mt-2 text-zinc-400">{importDiag}</p>}
                  <p className="text-xs mt-2">Se você treinou mas não aparece aqui: abra o <b>Health Connect</b> e confirme que o app do relógio (Zepp/Mi Fitness/Garmin) está sincronizando os treinos, e que o Coach EDN tem permissão de leitura de exercícios.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {importDiag && <p className="text-[11px] text-zinc-500 pb-1">{importDiag}</p>}
                  {importRuns.map(run => (
                    <div key={run.externalId} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-100">{run.sportLabel}</span>
                          {run.coordinates.length > 1 ? <span className="flex items-center gap-1 text-[10px] text-edn-primary"><MapPin className="h-3 w-3" />rota</span> : run.usesGps ? <span className="text-[10px] text-zinc-500">sem rota</span> : null}
                        </div>
                        <p className="text-xs text-zinc-500 mt-0.5">{format(parseISO(run.startedAt), "dd 'de' MMM · HH:mm", { locale: ptBR })}</p>
                        <p className="text-xs text-zinc-400 mt-0.5">{run.distanceKm > 0 ? `${run.distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km · ` : ''}{run.durationMin} min{run.avgHr ? ` · ${run.avgHr} bpm` : ''}</p>
                      </div>
                      {importedStamps.has(run.startedAt) ? (
                        <span className="shrink-0 text-[11px] text-edn-success font-semibold">já importada</span>
                      ) : (
                        <Button size="sm" disabled={importingId === run.externalId} onClick={() => importRun(run)} className="shrink-0 bg-orange-500 hover:bg-orange-400 text-edn-on-primary border-0">
                          {importingId === run.externalId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Importar'}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showLog && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-zinc-800 sticky top-0 bg-zinc-900">
              <p className="font-semibold text-zinc-100">Registrar Atividade</p>
              <button onClick={() => setShowLog(false)} className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Type */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-2">Tipo</label>
                <div className="flex flex-wrap gap-2">
                  {CARDIO_TYPES.map(t => (
                    <button key={t} onClick={() => setForm(f => ({ ...f, type: t }))}
                      className={cn('px-3 py-1.5 rounded-lg text-xs font-medium transition-colors', form.type === t ? 'bg-orange-500 text-edn-on-primary' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Core fields */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: 'duration_min', label: 'Tempo (min)', placeholder: '30', type: 'number' },
                  { key: 'distance_km', label: 'Distância (km)', placeholder: '5.0', type: 'number' },
                  { key: 'avg_heart_rate', label: 'FC Media (bpm)', placeholder: '155', type: 'number' },
                  { key: 'max_heart_rate', label: 'FC Max (bpm)', placeholder: '180', type: 'number' },
                  { key: 'cadence_spm', label: 'Cadencia (spm)', placeholder: '170', type: 'number' },
                  { key: 'elevation_gain_m', label: 'Altimetria (m)', placeholder: '50', type: 'number' },
                  { key: 'calories_burned', label: 'Calorias', placeholder: '400', type: 'number' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="text-xs text-zinc-400 block mb-1.5">{f.label}</label>
                    <input type={f.type} placeholder={f.placeholder} value={(form as any)[f.key]}
                      onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full h-9 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500" />
                  </div>
                ))}
              </div>

              {/* Intensity */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-2">Intensidade</label>
                <div className="flex gap-2">
                  {INTENSITIES.map(i => (
                    <button key={i} onClick={() => setForm(f => ({ ...f, intensity: i }))}
                      className={cn('flex-1 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors', form.intensity === i ? 'bg-orange-500 text-edn-on-primary' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                      {i}
                    </button>
                  ))}
                </div>
              </div>

              {/* Perceived effort */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-2">
                  Percepcao de Esforco: <span className="text-orange-400 font-bold">{form.perceived_effort || '—'}</span>/10
                </label>
                <input type="range" min="1" max="10" value={form.perceived_effort || '5'}
                  onChange={e => setForm(f => ({ ...f, perceived_effort: e.target.value }))}
                  className="w-full accent-orange-500" />
                <div className="flex justify-between text-[10px] text-zinc-600 mt-1">
                  <span>Muito facil</span><span>Moderado</span><span>Exaustivo</span>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-1.5">Observacoes</label>
                <textarea placeholder="Como foi o treino? Condicoes, sensacoes..." value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2}
                  className="w-full rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none" />
              </div>

              <div className="flex gap-3 pt-1">
                <Button variant="outline" className="flex-1" onClick={() => setShowLog(false)}>Cancelar</Button>
                <Button className="flex-1 bg-orange-500 hover:bg-orange-400 text-edn-on-primary border-0" onClick={saveSession} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
