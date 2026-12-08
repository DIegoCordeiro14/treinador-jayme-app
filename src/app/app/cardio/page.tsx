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
import { useConfirm } from '@/components/ui/confirm-dialog';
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
import { fetchWatchRuns, type WatchRun } from '@/lib/wearables/import-runs';
import { onAppOpenHealthTasks } from '@/lib/wearables/enrichment-queue';
import { matchStrengthWorkout, type StrengthSessionRef } from '@/lib/wearables/native-normalize';
import { buildActivity, type MultisportColumns } from '@/lib/sports/to-activity';
import { applyMultisportColumns, loadModalityPreferences, loadMultisportColumns, mergeForInsert, probeMultisportSchema } from '@/lib/sports/persist';
import { fromProviderString } from '@/lib/sports/normalize';
import { getModality, labelOf } from '@/lib/sports/catalog';
import { legacySportTypeOf } from '@/lib/sports/legacy-map';
import { resolveMaxHr } from '@/lib/wearables/strength-physiology';
import { reconcileRealized, plannedLikeAround, linkRealizedToPlannedLike, T_PLANNED } from '@/lib/sports/calendar-io';
import { scorePair, type PlannedLike } from '@/lib/sports/reconcile';
import { saveModalityPreference } from '@/lib/sports/persist';
import { ModalityPicker } from '@/components/calendar/activity-sheets';
import type { ModalityId } from '@/lib/sports/catalog';
const ActivityEnrichSheet = dynamic(() => import('@/components/cardio/activity-enrich-sheet'), { ssr: false });
import { getJSON } from '@/lib/ui/fetch-cache';
import { fmtPaceFromMinPerKm } from '@/lib/edn/run-tracking';
import Link from 'next/link';
import { uxWave } from '@/lib/ux-flags';
import { QUEUE_EVENT } from '@/lib/offline-queue';
import { familyColor, familyIcon, familyOfRow, originLabel, readPendingCardio, type PendingCardioRow } from '@/components/calendar/activity-ui';
import { DuplicateReview } from '@/components/cardio/duplicate-review';
// Onda 4 (15 §4.3 / CW-04): folha única de registro, compartilhada com o Calendário
const ActivitySheet = dynamic(() => import('@/components/calendar/activity-sheet').then((m) => m.ActivitySheet), { ssr: false });
const W4 = uxWave(4);
import { applySessionTrashFilter } from '@/lib/workouts/session-trash';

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

function br1(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatTime(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const m = Math.round(totalMin % 60);
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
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

// Fase 1: rótulos continuam livres, mas cada um resolve para uma modalidade do catálogo ao salvar
// (fromProviderString). O formulário multiesporte completo (M04) é a Fase 3.
const CARDIO_TYPES = ['Corrida', 'Caminhada', 'HIIT', 'Bicicleta', 'Eliptico', 'Natacao', 'Pular corda', 'Esteira', 'Funcional', 'Luta', 'Futebol', 'Musculação (fora do app)', 'Outro'];
const INTENSITIES = ['leve', 'moderada', 'alta', 'muito alta'];
// QW-18: exibição com acento sem mudar o valor gravado (histórico e filtros dependem do texto antigo)
const CARDIO_TYPE_LABEL: Record<string, string> = { Eliptico: 'Elíptico', Natacao: 'Natação' };

// ── Component ─────────────────────────────────────────────────────────────────
export default function CardioPage() {
  const supabase = createClient();
  const confirm = useConfirm();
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
    toast.success('Atividade excluída', { action: { label: 'Desfazer', onClick: async () => { await restoreCardio(supabase, user.id, sess); load(); if (showDeleted) loadDeleted(); toast.success('Atividade restaurada'); } } });
  }
  const [showImport, setShowImport] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importRuns, setImportRuns] = useState<WatchRun[]>([]);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importDiag, setImportDiag] = useState<string | null>(null);
  const [importedStamps, setImportedStamps] = useState<Set<string>>(new Set());
  // Fase 5b: escolha da modalidade na importação + sugestão do que estava agendado no calendário (±6h)
  const [plannedByRun, setPlannedByRun] = useState<Record<string, { id: string; label: string; startAt: string; modalityId: ModalityId; durationMin: number | null; score: number }>>({});
  const [pickRun, setPickRun] = useState<WatchRun | null>(null);
  const [pickModality, setPickModality] = useState<ModalityId | null>(null);
  const [pickPlannedId, setPickPlannedId] = useState<string | null>(null);
  // sessões já ligadas a uma planejada (coluna da Fase 3: consulta separada e tolerante)
  const [plannedLinkById, setPlannedLinkById] = useState<Record<string, string>>({});
  const [showLog, setShowLog] = useState(false);
  // CW-08: registros guardados no aparelho aparecem na lista com "aguardando envio"
  const [pendingRows, setPendingRows] = useState<PendingCardioRow[]>([]);
  useEffect(() => {
    if (!W4) return;
    const sync = () => setPendingRows(readPendingCardio());
    sync(); window.addEventListener(QUEUE_EVENT, sync); window.addEventListener('online', sync);
    return () => { window.removeEventListener(QUEUE_EVENT, sync); window.removeEventListener('online', sync); };
  }, []);
  const [saving, setSaving] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('visao-geral');
  const [goalKm, setGoalKm] = useState<number>(10);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [cardioIntel, setCardioIntel] = useState<any>(null);
  const [autopilotWeeklyKm, setAutopilotWeeklyKm] = useState<number | null>(null);
  const [activityFilter, setActivityFilter] = useState<'todas' | 'corrida' | 'outras'>('todas');
  // Fase 1: colunas novas (modalidade canônica, qualidade, proveniência) lidas em consulta separada —
  // vazio enquanto a migração não estiver aplicada (regra 1 do docs/multisport-intelligence/22).
  const [msById, setMsById] = useState<Record<string, Partial<MultisportColumns>>>({});
  const [enrichRow, setEnrichRow] = useState<CardioSession | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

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
    setUserId(user.id);
    setLoading(false);
    const ms = await loadMultisportColumns(supabase, user.id, new Date(Date.now() - 120 * 86400000).toISOString());
    if (ms.ok) { const map: Record<string, Partial<MultisportColumns>> = {}; for (const r of ms.rows) map[r.id] = r; setMsById(map); }
    try {
      const { data: links } = await supabase.from('cardio_sessions').select(`id, ${'planned_activity_id'}`).eq('user_id', user.id).is('deleted_at', null).not('planned_activity_id', 'is', null).gte('performed_at', new Date(Date.now() - 120 * 86400000).toISOString());
      const ids = (links ?? []).map((l: any) => l.planned_activity_id).filter(Boolean);
      const names: Record<string, string> = {};
      if (ids.length) { const { data: pl } = await supabase.from(T_PLANNED).select('id, modality_id, custom_name').in('id', ids); for (const p of (pl ?? []) as any[]) names[p.id] = p.custom_name || labelOf(p.modality_id); }
      const m: Record<string, string> = {}; for (const l of (links ?? []) as any[]) if (l.planned_activity_id) m[l.id] = names[l.planned_activity_id] ?? 'atividade agendada';
      setPlannedLinkById(m);
    } catch { setPlannedLinkById({}); }
  }, [supabase]);

  useEffect(() => { load(); }, [load]);
  // Fase 5: retorno do OAuth do Strava (?strava=conectado|negado|erro|migracao_pendente|nao_configurado)
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('strava'); if (!q) return;
      const msg: Record<string, string> = { conectado: 'Strava conectado. Toque em "Sincronizar Strava" para importar.', negado: 'Conexão com o Strava cancelada.', erro: 'Não foi possível conectar ao Strava.', migracao_pendente: 'Strava conectou, mas a importação ainda não está disponível nesta versão. Avise o treinador.', nao_configurado: 'A conexão com o Strava ainda não está disponível neste app.', estado_invalido: 'Sessão do Strava expirou; tente de novo.' };
      if (q === 'conectado') toast.success(msg[q]); else toast(msg[q] ?? q);
      window.history.replaceState({}, '', window.location.pathname);
    } catch { /* */ }
  }, []);
  const [stravaState, setStravaState] = useState<{ configured: boolean; connected: boolean; lastSyncAt?: string | null } | null>(null);
  const [stravaBusy, setStravaBusy] = useState(false);
  async function stravaSync() {
    setStravaBusy(true);
    try {
      const r = await fetch('/api/strava/sync', { method: 'POST' }); const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? 'Falha ao sincronizar o Strava.'); return; }
      toast.success(`Strava: ${j.imported} importada(s)${j.suggestedDuplicates ? `, ${j.suggestedDuplicates} com possível duplicidade a revisar` : ''}${j.skipped ? `, ${j.skipped} já existentes` : ''}.`);
      load();
    } finally { setStravaBusy(false); }
  }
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
    fetch('/api/strava/sync').then((x) => x.ok ? x.json() : null).then((j) => { if (j) setStravaState(j); }).catch(() => {});
    const r = await fetchWatchRuns();
    setImportLoading(false);
    if (!r.ok) { toast.error(r.error ?? 'Não foi possível ler o relógio'); setShowImport(false); return; }
    // Fase 1 (F7): musculação que casa com uma sessão do Coach fica fora (já está em Treinos);
    // musculação feita fora do app entra como atividade externa de força.
    let runs = r.runs;
    let matchedStrength = 0;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user && runs.some(x => x.isStrength)) {
        const { data: ws } = await applySessionTrashFilter(supabase.from('workout_sessions').select('id, started_at, finished_at')).eq('user_id', user.id).gte('started_at', new Date(Date.now() - 95 * 86400000).toISOString());
        const refs: StrengthSessionRef[] = (ws ?? []).map((s: any) => ({ id: s.id, startedAt: s.started_at, endedAt: s.finished_at }));
        runs = runs.filter(x => { if (!x.isStrength) return true; const hit = matchStrengthWorkout({ startedAt: x.startedAt, endedAt: x.endedAt }, refs); if (hit) matchedStrength++; return !hit; });
      }
    } catch { /* sem matching: mostra todas */ }
    // diagnóstico: o que o relógio realmente retornou (ajuda a ver se o Health Connect sincronizou)
    const parts: string[] = [];
    if (typeof r.rawCount === 'number') parts.push(`${r.rawCount} atividade(s) lidas do Health Connect`);
    if (matchedStrength) parts.push(`${matchedStrength} de musculação já em Treinos`);
    if (r.skippedNoSignal) parts.push(`${r.skippedNoSignal} sem dados`);
    setImportDiag(parts.length ? parts.join(' · ') : null);
    if (runs.length === 0) {
      toast(r.rawCount ? 'O relógio retornou atividades, mas nenhuma nova para importar.' : 'Nenhuma atividade encontrada no Health Connect (últimos 90 dias).');
    }
    setImportRuns(runs);
    // sugestão do calendário: planejada/série no mesmo horário (motor de reconciliação, só leitura; nada é ligado aqui)
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user && runs.length) {
        const times = runs.map((x) => new Date(x.startedAt).getTime());
        const from = new Date(Math.min(...times) - 6 * 3600000).toISOString(); const to = new Date(Math.max(...times) + 6 * 3600000).toISOString();
        const around = await plannedLikeAround(supabase, user.id, from, to);
        const map: typeof plannedByRun = {};
        if (around.ok) for (const x of runs) {
          let best: { p: PlannedLike; score: number } | null = null;
          for (const p of around.planned) {
            if (p.completedActivityId) continue;
            if (Math.abs(new Date(p.startAt).getTime() - new Date(x.startedAt).getTime()) > 6 * 3600000) continue;
            // sem modalidade confirmada no relógio, o horário é o que vale: pontua como se fosse a mesma modalidade
            const r = { id: x.externalId, table: 'cardio_sessions' as const, modalityId: x.needsConfirmation ? p.modalityId : x.modalityId, startAt: x.startedAt, durationMin: x.durationMin, sourceTitle: x.title };
            const { score } = scorePair(p, r);
            if (score >= 0.55 && (!best || score > best.score)) best = { p, score };
          }
          if (best) map[x.externalId] = { id: best.p.id, label: best.p.customName || labelOf(best.p.modalityId), startAt: best.p.startAt, modalityId: best.p.modalityId, durationMin: best.p.plannedDurationMin, score: best.score };
        }
        setPlannedByRun(map);
      }
    } catch { setPlannedByRun({}); }
  }

  function openPick(run: WatchRun) {
    const sug = plannedByRun[run.externalId] ?? null;
    setPickRun(run); setPickPlannedId(sug ? sug.id : null); setPickModality(sug ? sug.modalityId : (run.needsConfirmation ? null : run.modalityId));
  }

  async function importRun(run: WatchRun, choice: { modalityId?: ModalityId | null; plannedId?: string | null } = {}) {
    setImportingId(run.externalId);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setImportingId(null); return; }
    // evita duplicar a mesma corrida
    const { data: dup } = await supabase.from('cardio_sessions').select('id').eq('user_id', user.id).eq('performed_at', run.startedAt).maybeSingle();
    if (dup) { toast('Essa atividade já foi importada.'); setImportingId(null); return; }
    // não reimporta corrida que o usuário excluiu (tombstone)
    const fp = computeFingerprint({ userId: user.id, performedAt: run.startedAt, durationSeconds: run.durationMin * 60, distanceMeters: run.distanceKm ? run.distanceKm * 1000 : null, activityType: run.type, routeStart: run.coordinates.length ? { latitude: run.coordinates[0].lat, longitude: run.coordinates[0].lng } : null });
    const { data: tomb } = await supabase.from('cardio_import_tombstones').select('id').eq('user_id', user.id).eq('activity_fingerprint', fp).maybeSingle();
    if (tomb) { toast(W4 ? 'Essa atividade foi excluída por você e não será reimportada. Se quiser, restaure em "Atividades excluídas".' : 'Essa corrida foi excluída por você — não será reimportada. Use "Importar novamente" nas Atividades excluídas se quiser.'); setImportingId(null); return; }
    const provider = run.native.provider ?? 'health_connect';
    // Fase 1: a linha sai do construtor único (modalidade canônica, métricas específicas, carga, qualidade,
    // proveniência). Colunas novas só no insert quando a migração já existe; senão em update separado.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prof = (await supabase.from('profiles').select('age, gender').eq('id', user.id).maybeSingle()).data as any;
    const prefs = await loadModalityPreferences(supabase, user.id);
    const schemaReady = await probeMultisportSchema(supabase);
    const built = buildActivity({
      ...(run.native as any),
      externalId: run.externalId, provider, sportType: run.sportType, sourceSportType: run.sourceTypeRaw, title: run.title,
      startedAt: run.startedAt, endedAt: run.endedAt, durationSeconds: run.durationMin * 60,
      distanceMeters: run.distanceMeters, caloriesActive: run.caloriesActive, caloriesTotal: run.caloriesTotal,
      avgHeartRate: run.avgHr, maxHeartRate: run.maxHr, cadence: run.cadence, elevationGainMeters: run.elevationGainM,
      hasRoute: run.coordinates.length > 1, hasHeartRateSamples: run.heartRateSamples.length > 0,
      route: (run.gpsPoints ?? []).map(p => ({ timestamp: p.t ?? '', latitude: p.lat, longitude: p.lng, altitude: p.altitude })),
      heartRateSamples: (run.heartRateSamples ?? []).filter(h => h.t).map(h => ({ timestamp: h.t as string, bpm: h.bpm })),
    }, { preference: choice.modalityId ?? prefs[`${provider}|${run.sourceTypeRaw ?? run.sportType}|${(run.title ?? '').trim().toLowerCase()}`] ?? null, maxHrRef: resolveMaxHr(null, prof?.age ?? null), sex: prof?.gender === 'female' ? 'female' : prof?.gender === 'male' ? 'male' : null });
    if (choice.modalityId) {
      // escolha explícita do atleta: modalidade confirmada e preferência gravada para a próxima importação igual (07 §2 regra 4)
      built.multisport.modality_confirmed = true;
      built.multisport.data_quality = { ...built.multisport.data_quality, flags: (built.multisport.data_quality?.flags ?? []).filter((f: string) => f !== 'modality_unconfirmed') } as any;
      built.multisport.provenance = { ...built.multisport.provenance, editedByAthlete: [...(built.multisport.provenance?.editedByAthlete ?? []), 'modality_id'], editedAt: new Date().toISOString() } as any;
      void saveModalityPreference(supabase, user.id, `${provider}|${run.sourceTypeRaw ?? run.sportType}|${(run.title ?? '').trim().toLowerCase()}`, choice.modalityId);
    }
    const insertRow = mergeForInsert({ user_id: user.id, notes: 'Importado do relógio', ...built.row }, built.multisport, schemaReady);
    const { data: inserted, error } = await supabase.from('cardio_sessions').insert(insertRow).select('id').single();
    if (!error && inserted) {
      const sid = (inserted as any).id;
      if (!schemaReady) await applyMultisportColumns(supabase, 'cardio_sessions', sid, built.multisport);
      try { await supabase.from('cardio_session_sources').insert({ user_id: user.id, session_id: sid, provider, transport: 'health_connect', external_id: run.externalId }); } catch { /* ok */ }
      // Fase 3: a planejada escolhida pelo atleta liga direto (feita); sem escolha, o motor reconcilia (no-op sem a migração)
      try {
        if (choice.plannedId) await linkRealizedToPlannedLike(supabase, user.id, choice.plannedId, sid, 'cardio_sessions');
        else await reconcileRealized(supabase, user.id, { id: sid, table: 'cardio_sessions', modalityId: built.multisport.modality_id, startAt: run.startedAt, durationMin: run.durationMin, sourceTitle: run.title });
      } catch { /* */ }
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
    if (error) { toast.error(`Erro ao importar: ${error.message ?? error.code ?? 'o banco recusou a atividade'}`); return; }
    const chosen = choice.modalityId ? labelOf(choice.modalityId) : built.row.type;
    toast.success(choice.plannedId ? `${chosen} importada e marcada como feita no calendário.` : built.normalized.needsConfirmation && !choice.modalityId ? `${built.row.type} importada — toque em "Completar" para confirmar a modalidade.` : `${chosen} importada do relógio!`);
    setPickRun(null); setShowImport(false);
    load();
  }

  async function saveSession() {
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // Fase 1: o rótulo digitado resolve para a modalidade canônica do catálogo; colunas novas só quando o schema existe
    const norm = fromProviderString(form.type, 'manual');
    const modalityId = norm.modalityId;
    const schemaReady = await probeMultisportSchema(supabase);
    const rpe = form.perceived_effort ? parseInt(form.perceived_effort) : null;
    const extra = {
      modality_id: modalityId, modality_confirmed: !norm.needsConfirmation, source_title: form.type, status: 'completed', rpe_source: rpe ? 'athlete' : null,
      confidence: 'medium', provenance: { provider: 'manual', transport: 'manual', dataOrigin: null, device: null, recordingMethod: 'manual', lastModifiedAtSource: null, importedAt: new Date().toISOString(), sourceTypeRaw: form.type, sourceTitle: form.type, editedByAthlete: [], normalization: { confidence: norm.confidence, reason: norm.reason, preferenceKey: `manual|${form.type}|` } },
    };
    const cardioRow = {
      id: newId(),
      user_id: user.id,
      type: getModality(modalityId) && modalityId !== 'other.unknown' ? labelOf(modalityId) : form.type,
      sport_type: legacySportTypeOf(modalityId),
      ...(schemaReady ? extra : {}),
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
    } catch { toast.error('Erro ao carregar a análise do Coach'); }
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
  const recoveryStatus = highIntensityRecent.length >= 2 ? 'Precisa descanso' : last2DaysSessions.length >= 2 ? 'Atenção' : 'Boa';

  // Pace da semana (só corridas com distância) e sessões planejadas pelo motor do plano
  const weekRunPaces = weekSessions.filter(s => s.type === 'Corrida').map(paceFromSession).filter(Boolean) as number[];
  const weekPace = weekRunPaces.length ? weekRunPaces.reduce((a, b) => a + b, 0) / weekRunPaces.length : null;
  const plannedSessions: number | null = typeof cardioIntel?.plan?.sessionsPerWeek === 'number' ? cardioIntel.plan.sessionsPerWeek : null;
  const recentActivities = sessions.filter(s => activityFilter === 'todas' ? true : activityFilter === 'corrida' ? s.type === 'Corrida' : s.type !== 'Corrida').slice(0, 6);
  const projection10 = bestPace ? projectRaceTime(bestPace, longestRun > 0 ? longestRun : allRuns[0]?.distance_km ?? null, 10) : null;

  function openDetail(s: CardioSession) {
    if (!s.distance_km) return;
    const pace = paceFromSession(s);
    setDetailRun({
      coordinates: s.gps_track?.coordinates ?? [],
      distanceKm: s.distance_km ?? 0,
      durationMin: s.duration_min,
      paceLabel: pace ? formatPace(pace) : '--:--',
      dateLabel: format(sessionDate(s), "dd 'de' MMM", { locale: ptBR }),
      calories: s.calories_burned ?? null,
      coachAnalysis: s.coach_analysis ?? null,
      hrMetrics: (s as any).hr_metrics ?? null, // eslint-disable-line @typescript-eslint/no-explicit-any
      sourceLabel: sourceLabel(s.source_provider, s.source_transport),
    });
  }

  // Meta semanal ÚNICA (V10 Bloco 26/48): a do plano de cardio (motor adaptativo ao histórico, cardio-intelligence).
  // A do autopilot (sessões × minutos × 0,12) só entra se o plano não vier. Sem nenhuma: sem meta (antes inventava 20 km).
  const weeklyGoal: number | null = cardioIntel?.plan?.weeklyKm?.ideal ?? autopilotWeeklyKm ?? null;
  const goalPct = weeklyGoal ? Math.min(100, Math.round((weekKm / weeklyGoal) * 100)) : 0;

  if (loading) return (
    <div className="flex items-center justify-center min-h-64">
      <Loader2 className="h-8 w-8 animate-spin text-orange-400" />
    </div>
  );

  // QW-05: confirmação de exclusão renderizada tanto no detalhe quanto no Histórico (antes só aparecia dentro do detalhe,
  // então o ícone de lixeira da lista não respondia). `fixed`, então a posição no JSX não importa.
  const confirmDelModal = confirmDel ? (
    <div role="dialog" aria-modal="true" aria-labelledby="cardio-del-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => setConfirmDel(null)}>
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-5" onClick={(e) => e.stopPropagation()}>
        <p id="cardio-del-title" className="text-base font-bold text-zinc-100 mb-2">Excluir esta atividade?</p>
        <p className="text-[13px] text-zinc-400">{confirmDel.distance_km ? `Distância: ${confirmDel.distance_km} km · ` : ''}{CARDIO_TYPE_LABEL[confirmDel.type] ?? confirmDel.type}</p>
        <p className="text-[13px] text-zinc-400">Origem: {sourceLabel(confirmDel.source_provider, confirmDel.source_transport)}</p>
        <p className="text-[12px] text-zinc-500 mt-2">Vai para a lixeira; você pode restaurar. Deixa de contar em estatísticas, metas, evolução, nutrição e recuperação.</p>
        <div className="flex gap-2 mt-4">
          <button type="button" onClick={() => setConfirmDel(null)} className="flex-1 min-h-[44px] py-2.5 rounded-xl border border-zinc-700 text-zinc-300 font-semibold">Cancelar</button>
          <button type="button" onClick={() => doSoftDelete(confirmDel)} className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-edn-danger hover:bg-[#9B6A6A] text-edn-on-primary font-bold">Excluir atividade</button>
        </div>
      </div>
    </div>
  ) : null;

  if (showTracker) return (
    <ScreenErrorBoundary onReset={() => setShowTracker(false)}>
      <RunningTracker onClose={() => setShowTracker(false)} onSaved={() => { setShowTracker(false); load(); }} />
    </ScreenErrorBoundary>
  );

  if (detailRun) return (
    <ScreenErrorBoundary onReset={() => setDetailRun(null)}>
      <RunDetailModal run={detailRun} onClose={() => setDetailRun(null)} />
      {confirmDelModal}
    </ScreenErrorBoundary>
  );

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300 pb-6">
      {confirmDelModal}

      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Semana {format(weekStart, 'd/M')} – {format(new Date(weekStart.getTime() + 6 * 86400000), 'd/M')}</p>
          <h1 className="text-2xl font-extrabold italic text-zinc-100">Cardio</h1>
          <p className="text-sm text-zinc-400 mt-0.5">Plano adaptativo ao seu histórico. Meta semanal única, a mesma em todo o app.</p>
        </div>
        <div className="flex flex-wrap gap-2 xl:flex-nowrap xl:shrink-0">
          <button type="button" onClick={() => setShowTracker(true)} className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-edn-primary px-5 text-sm font-bold text-edn-on-primary hover:brightness-110">
            <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Iniciar corrida
          </button>
          <button type="button" onClick={openImport} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
            <Watch className="h-4 w-4" aria-hidden="true" /> Importar do relógio
          </button>
          <button type="button" onClick={() => setShowLog(true)} className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
            <Plus className="h-4 w-4" aria-hidden="true" /> {W4 ? 'Registrar atividade' : 'Manual'}
          </button>
          {W4 && (
            <Link href="/app/dispositivos" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
              <Radio className="h-4 w-4" aria-hidden="true" /> Dispositivos
            </Link>
          )}
        </div>
      </div>

      {/* KPIs da semana (J20) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-2xl font-extrabold tabular-nums text-zinc-100">{br1(weekKm)}<span className="ml-1 text-xs font-semibold text-zinc-500">km</span></p>
          <p className="text-xs text-zinc-400">Distância na semana</p>
          {weeklyGoal != null ? (
            <>
              <p className="mt-1 text-[11px] text-zinc-500"><span>Meta semanal (plano de cardio)</span> <span className="tabular-nums text-zinc-300">{br1(weekKm)} / {weeklyGoal} km</span> <span className="tabular-nums">({goalPct}%)</span></p>
              <div className="mt-1.5 h-1.5 rounded-full bg-zinc-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalPct} aria-label="Progresso da meta semanal">
                <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${goalPct}%` }} />
              </div>
            </>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500">Meta semanal ainda não definida — registre corridas para o plano calcular.</p>
          )}
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-2xl font-extrabold tabular-nums text-zinc-100">{weekSessions.length}</p>
          <p className="text-xs text-zinc-400">Sessões na semana</p>
          <p className="mt-1 text-[11px] text-zinc-500">{plannedSessions != null ? `planejadas ${plannedSessions}` : `semana anterior ${prevWeekSessions.length}`}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-2xl font-extrabold tabular-nums text-zinc-100">{formatPace(weekPace ?? avgPace)}<span className="ml-1 text-xs font-semibold text-zinc-500">/km</span></p>
          <p className="text-xs text-zinc-400">Pace médio</p>
          <p className="mt-1 text-[11px] text-zinc-500">{weekPace != null ? 'corridas da semana' : 'últimas corridas'}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-2xl font-extrabold tabular-nums text-zinc-100">{formatTime(weekMin)}</p>
          <p className="text-xs text-zinc-400">Tempo na semana</p>
          <p className="mt-1 text-[11px] text-zinc-500">Sequência {streak} {streak === 1 ? 'dia' : 'dias'} · recuperação {recoveryStatus.toLowerCase()}</p>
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

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          {/* Atividades recentes (J20) */}
          <section aria-labelledby="cardio-atividades" className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 id="cardio-atividades" className="text-base font-bold text-zinc-100">Atividades</h2>
              <div className="flex rounded-lg border border-zinc-800 p-0.5" role="group" aria-label="Filtrar atividades">
                {([['todas', 'Todas'], ['corrida', 'Corrida'], ['outras', 'Outras']] as const).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={activityFilter === k} onClick={() => setActivityFilter(k)}
                    className={cn('min-h-[36px] rounded-md px-3 text-xs font-semibold', activityFilter === k ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200')}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {sessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center">
                <Flame className="h-8 w-8 text-zinc-600 mx-auto mb-3" aria-hidden="true" />
                <p className="text-sm font-semibold text-zinc-300">Nenhuma atividade ainda</p>
                <p className="text-xs text-zinc-500 mt-1">Grave uma corrida com GPS, importe do relógio (Health Connect) ou registre manualmente.</p>
              </div>
            ) : recentActivities.length === 0 ? (
              <p className="py-6 text-center text-sm text-zinc-500">Nenhuma atividade neste filtro.</p>
            ) : (
              <ul className="divide-y divide-zinc-800">
                {recentActivities.map(s => {
                  const pace = paceFromSession(s);
                  const src = sourceLabel(s.source_provider, s.source_transport);
                  const line = [
                    format(sessionDate(s), "EEE dd/MM · HH:mm", { locale: ptBR }),
                    s.distance_km ? `${br1(s.distance_km)} km` : null,
                    formatTime(s.duration_min),
                    pace ? `${formatPace(pace)}/km` : null,
                    s.avg_heart_rate ? `${s.avg_heart_rate} bpm` : null,
                  ].filter(Boolean).join(' · ');
                  const inner = (
                    <>
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400" aria-hidden="true"><Activity className="h-5 w-5" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-zinc-100">{s.type}</span>
                        <span className="block truncate text-xs text-zinc-400">{line}</span>
                        <span className="block truncate text-[11px] text-zinc-500 sm:hidden">{src}</span>
                      </span>
                      <span className="hidden sm:inline-flex shrink-0 rounded-full border border-zinc-700 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">{src}</span>
                      {s.distance_km ? <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" aria-hidden="true" /> : null}
                    </>
                  );
                  return (
                    <li key={s.id}>
                      {s.distance_km ? (
                        <button type="button" onClick={() => openDetail(s)} className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left hover:bg-zinc-800/40 rounded-lg" aria-label={`Abrir ${s.type} de ${format(sessionDate(s), 'dd/MM')}`}>{inner}</button>
                      ) : (
                        <div className="flex min-h-[56px] items-center gap-3 py-2">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {sessions.length > 0 && (
              <button type="button" onClick={() => setActiveTab('historico')} className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-lg text-sm font-semibold text-edn-primary hover:bg-zinc-800/50">
                Ver histórico completo <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </section>

          <div className="space-y-4">
          {/* Próximo treino do plano (motor determinístico) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h2 className="text-base font-bold text-zinc-100 mb-2">Próximo treino do plano</h2>
            {cardioIntel?.moment?.nextWorkout ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400" aria-hidden="true"><Calendar className="h-5 w-5" /></span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-100">{cardioIntel.moment.nextWorkout}</p>
                    <p className="text-xs text-zinc-400">{plannedSessions != null ? `${plannedSessions} sessões por semana no plano` : 'Sugestão do plano de cardio'}{cardioIntel.racePhase?.label ? ` · fase ${String(cardioIntel.racePhase.label).toLowerCase()}` : ''}</p>
                  </div>
                </div>
                {cardioIntel.adaptive?.adjusted && cardioIntel.adaptive.reason && (
                  <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />{cardioIntel.adaptive.reason}</p>
                )}
              </>
            ) : (
              <p className="text-xs text-zinc-500">O plano aparece depois das primeiras corridas registradas.</p>
            )}
          </div>

          {/* Coach EDN IA */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-500/20">
                  <Sparkles className="h-5 w-5 text-orange-400" />
                </div>
                <div>
                  <p className="text-sm font-bold text-zinc-100">Análise do Coach</p>
                  <p className="text-[11px] text-zinc-500">Interpreta seus dados; números vêm dos motores EDN</p>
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
                    Fadiga: {aiAnalysis.fatigue_level === 'normal' ? 'Normal' : aiAnalysis.fatigue_level === 'atencao' ? 'Atenção' : 'Alta'}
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
                    <p className="text-xs font-semibold text-orange-300 mb-0.5">Recomendação</p>
                    <p className="text-xs text-zinc-300">{aiAnalysis.recommendation}</p>
                  </div>
                )}
              </div>
            )}

            {!aiAnalysis && !aiLoading && (
              <button onClick={fetchAiAnalysis} className="w-full min-h-[44px] text-sm text-orange-400 font-medium hover:text-orange-300 transition-colors">
                Analisar meu desempenho com IA
              </button>
            )}
          </div>

          {/* Projeção de prova · 10 km (Riegel, melhor pace real) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h2 className="text-sm font-bold text-zinc-100">Projeção de prova · 10 km</h2>
            {projection10 ? (
              <>
                <p className="mt-1 text-2xl font-extrabold tabular-nums text-zinc-100">{projection10}</p>
                <p className="text-[11px] text-zinc-500">tempo provável pelo seu melhor pace ({formatPace(bestPace)}/km) · fórmula de Riegel</p>
                <button type="button" onClick={() => setActiveTab('projeção')} className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-edn-primary">Outras distâncias <ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
              </>
            ) : (
              <p className="mt-1 text-xs text-zinc-500">Registre pelo menos 1 corrida com distância para ver a projeção.</p>
            )}
          </div>

          <details className="group rounded-xl border border-zinc-800 bg-zinc-900 px-4">
            <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 text-sm font-semibold text-zinc-200">
              <BarChart2 className="h-4 w-4 text-zinc-400" aria-hidden="true" />Mais números
              <ChevronRight className="ml-auto h-4 w-4 text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
            </summary>
            <div className="pb-4">
          <div className="grid grid-cols-2 gap-3 pt-3">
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

            </div>
          </details>
          </div>
          </div>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════
            TAB: EVOLUCAO
        ═══════════════════════════════════════════════════════════ */}
        <TabsContent value="evolucao" className="mt-4 space-y-5">

          {/* Weekly distance chart */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <p className="text-sm font-semibold text-zinc-200 mb-1">Distância semanal</p>
            <p className="text-xs text-zinc-500 mb-4">Últimas 8 semanas (km)</p>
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
                    formatter={(v: number) => [`${v} km`, 'Distância']}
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
            <p className="text-xs text-zinc-500 mb-4">Últimas corridas (min/km)</p>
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
                <p className="text-sm text-zinc-600">Registre pelo menos 2 corridas com distância para ver o pace</p>
              </div>
            )}
          </div>

          {/* Monthly summary */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
            <p className="text-sm font-semibold text-zinc-200">Resumo do mês</p>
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
          {W4 && userId && <DuplicateReview supabase={supabase} userId={userId} sessions={sessions} msById={msById} onChanged={load} />}
          {W4 && pendingRows.filter((p) => !sessions.some((s) => s.id === p.id)).map((p) => {
            const fr = familyOfRow(p); const Icon = familyIcon(fr.family, fr.modalityId);
            return (
              <div key={`pending-${p.id}`} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4" style={{ borderLeft: `4px solid ${familyColor(fr.family)}` }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ background: `${familyColor(fr.family)}22` }} aria-hidden><Icon className="h-4 w-4" style={{ color: familyColor(fr.family) }} /></span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-zinc-100 text-sm">{p.type}</p>
                      <p className="text-xs text-zinc-500">{format(new Date(p.performed_at), "EEEE, dd 'de' MMM", { locale: ptBR })} · {formatTime(p.duration_min)}{p.distance_km ? ` · ${br1(p.distance_km)} km` : ''}</p>
                    </div>
                  </div>
                  <span className={cn('shrink-0 rounded-full border px-2 py-1 text-xs font-semibold', p.failed ? 'border-edn-danger/40 text-edn-danger' : 'border-edn-warning/40 text-edn-warning')}>{p.failed ? 'não enviada' : 'aguardando envio'}</span>
                </div>
              </div>
            );
          })}
          {sessions.length === 0 && (!W4 || pendingRows.length === 0) ? (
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
                  className={cn("rounded-xl border border-zinc-800 bg-zinc-900 p-4", s.distance_km && "cursor-pointer hover:border-zinc-700 transition-colors")}
                  style={W4 ? { borderLeft: `4px solid ${familyColor(familyOfRow({ ...s, modality_id: msById[s.id]?.modality_id ?? null }).family)}` } : undefined}>
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        {W4 && (() => { const fr = familyOfRow({ ...s, modality_id: msById[s.id]?.modality_id ?? null }); const Icon = familyIcon(fr.family, fr.modalityId); return <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md" style={{ background: `${familyColor(fr.family)}22` }} aria-hidden><Icon className="h-3.5 w-3.5" style={{ color: familyColor(fr.family) }} /></span>; })()}
                        <span className="font-semibold text-zinc-100 text-sm">{CARDIO_TYPE_LABEL[s.type] ?? s.type}</span>
                        <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full border', INTENSITY_COLORS[s.intensity] ?? 'text-zinc-400 bg-zinc-800 border-zinc-700')}>
                          {s.intensity}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {format(dt, "EEEE, dd 'de' MMM", { locale: ptBR })}
                      </p>
                      <p className={cn('mt-0.5 text-zinc-500', W4 ? 'text-xs' : 'text-[10px] text-zinc-600')}>{W4 ? originLabel(s.source_provider, s.source_transport) : sourceLabel(s.source_provider, s.source_transport)}</p>
                      {(() => {
                        const ms = msById[s.id];
                        if (!ms) return null;
                        const unconfirmed = ms.modality_confirmed !== true && (ms.data_quality?.flags?.includes('modality_unconfirmed') || ms.modality_id === 'other.unknown');
                        const durationOnly = ms.data_quality?.flags?.includes('duration_only');
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {unconfirmed && <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border text-amber-300 bg-amber-400/10 border-amber-400/20">modalidade a confirmar</span>}
                            {durationOnly && <span className="text-[10px] px-2 py-0.5 rounded-full border text-zinc-400 bg-zinc-800 border-zinc-700">só duração</span>}
                            {ms.modality_confirmed === true && <span className="text-[10px] px-2 py-0.5 rounded-full border text-edn-success bg-edn-success/10 border-edn-success/20">confirmada</span>}
                            {plannedLinkById[s.id] && <span className="text-[10px] px-2 py-0.5 rounded-full border text-edn-primary bg-edn-primary/10 border-edn-primary/20">agendada: {plannedLinkById[s.id]} · feita</span>}
                            <button onClick={(e) => { e.stopPropagation(); setEnrichRow(s); }} className="text-[11px] font-semibold text-edn-primary underline-offset-2 hover:underline min-h-[32px] px-1">Completar</button>
                          </div>
                        );
                      })()}
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); setConfirmDel({ id: s.id, type: s.type, distance_km: s.distance_km, duration_min: s.duration_min, performed_at: (s as any).performed_at ?? null, created_at: (s as any).created_at, source_provider: s.source_provider ?? null, source_transport: s.source_transport ?? null, external_id: s.external_id ?? null, gps_track: s.gps_track?.coordinates?.length ? { coordinates: [s.gps_track.coordinates[0]] } : null }); }} className="p-2.5 -mr-2 -mt-1 text-zinc-500 hover:text-edn-danger-soft transition-colors" title="Excluir atividade" aria-label="Excluir atividade">
                      <Trash2 className="h-4 w-4" />
                    </button>
                    {s.distance_km && (
                      <div className="text-right">
                        <p className="text-lg font-black text-orange-400">{br1(s.distance_km)} km</p>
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
          <button onClick={() => { const n = !showDeleted; setShowDeleted(n); if (n) loadDeleted(); }} className="w-full min-h-[44px] text-left text-xs text-zinc-400 hover:text-zinc-200">
            {showDeleted ? '▾' : '▸'} Atividades excluídas{deletedList.length ? ` (${deletedList.length})` : ''}
          </button>
          {showDeleted && deletedList.map((d) => (
            <div key={d.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[12px] text-zinc-300">{d.type} · {d.distance_km ?? '—'} km · {formatTime(d.duration_min)}</p>
                <p className="text-[10px] text-zinc-600">{sourceLabel(d.source_provider, d.source_transport)} · excluída {d.deleted_at ? format(new Date(d.deleted_at), 'dd/MM', { locale: ptBR }) : ''}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button onClick={async () => { const { data: { user } } = await supabase.auth.getUser(); if (!user) return; await restoreCardio(supabase, user.id, d); load(); loadDeleted(); toast.success('Atividade restaurada'); }} className="min-h-[44px] text-[12px] font-bold text-edn-success-soft px-3">Restaurar</button>
                <button onClick={async () => { if (!(await confirm({ title: 'Excluir permanentemente?', description: 'A atividade sai da lixeira e não pode ser recuperada.', confirmLabel: 'Excluir para sempre', destructive: true }))) return; const { data: { user } } = await supabase.auth.getUser(); if (!user) return; await permanentlyDeleteCardio(supabase, user.id, d.id); loadDeleted(); toast.success('Excluída definitivamente'); }} className="min-h-[40px] text-[12px] font-bold text-edn-danger-soft px-3">Excluir</button>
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
              <p className="font-semibold text-zinc-100">Projeção de prova</p>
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
                    'flex-1 min-h-[44px] rounded-lg text-sm font-semibold transition-colors',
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
                  <p className="text-xs text-zinc-500 mb-1">Projeção para {goalKm} km</p>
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
                      ? 'Você já tem base para esta distância. Foque no pace.'
                      : `Aumentar seu longão atual de ${longestRun.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km gradualmente (progressão gradual, sem regra fixa garantida).`}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-center py-6">
                <p className="text-sm text-zinc-500">Registre pelo menos 1 corrida com distância para ver a projeção</p>
              </div>
            )}
          </div>

          {/* Training suggestions */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
            <p className="text-sm font-semibold text-zinc-200">Treinos sugeridos para {goalKm} km</p>
            {[
              { type: 'Corrida fácil', desc: `${Math.round(goalKm * 0.4)}-${Math.round(goalKm * 0.5)} km | Pace suave | Zona Z2`, color: 'text-green-400', days: '2-3x por semana' },
              { type: 'Intervalo', desc: `4-6x 800m | Pace de prova | Descanso 2min`, color: 'text-orange-400', days: '1x por semana' },
              { type: 'Longão', desc: `${Math.round(goalKm * 0.7)}-${Math.round(goalKm * 0.9)} km | Pace leve | Construir base`, color: 'text-edn-primary', days: '1x por semana' },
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
                <span key={r.label} className="text-[10px] bg-black/30 border border-white/[0.06] rounded-lg px-2 py-1 text-zinc-300">🏅 {r.label}: {fmtPaceFromMinPerKm(r.timeMin)}</span>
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
              <button onClick={() => setShowImport(false)} aria-label="Fechar" className="p-2.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-4 overflow-y-auto">
              {W4 && (
                <p className="mb-3 text-xs text-zinc-400">Strava e permissões do relógio ficam em <Link href="/app/dispositivos" className="font-semibold text-edn-primary underline-offset-2 hover:underline">Dispositivos</Link>.</p>
              )}
              {!W4 && stravaState?.configured && (
                <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                  <div className="min-w-0"><p className="text-sm font-semibold text-zinc-100">Strava</p><p className="text-[11px] text-zinc-500">{stravaState.connected ? `Conectado${stravaState.lastSyncAt ? ` · último sync ${format(parseISO(stravaState.lastSyncAt), 'dd/MM HH:mm')}` : ''}` : 'Importa corridas, pedais, natação e treinos registrados no Strava.'}</p></div>
                  {stravaState.connected
                    ? <Button size="sm" disabled={stravaBusy} onClick={stravaSync} className="shrink-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong">{stravaBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Sincronizar Strava'}</Button>
                    : <a href="/api/strava/connect" className="shrink-0 inline-flex min-h-[36px] items-center rounded-md border border-zinc-700 px-3 text-xs font-semibold text-zinc-200">Conectar</a>}
                </div>
              )}
              {importLoading ? (
                <div className="flex flex-col items-center justify-center py-10 gap-3 text-zinc-500">
                  <Loader2 className="h-6 w-6 animate-spin text-edn-primary" />
                  <p className="text-sm">Lendo atividades do relógio…</p>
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
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-zinc-100">{run.sportLabel}</span>
                          {run.coordinates.length > 1 ? <span className="flex items-center gap-1 text-[10px] text-edn-primary"><MapPin className="h-3 w-3" />rota</span> : run.usesGps ? <span className="text-[10px] text-zinc-500">sem rota</span> : null}
                          {run.needsConfirmation && <span className="text-[10px] text-amber-300">a confirmar</span>}
                          {run.isStrength && <span className="text-[10px] text-zinc-400">fora do app</span>}
                        </div>
                        {run.title && run.title !== run.sportLabel && <p className="text-[10px] text-zinc-500">{run.title}</p>}
                        <p className="text-xs text-zinc-500 mt-0.5">{format(parseISO(run.startedAt), "dd 'de' MMM · HH:mm", { locale: ptBR })}</p>
                        <p className="text-xs text-zinc-400 mt-0.5">{run.distanceKm > 0 ? `${run.distanceKm.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km · ` : ''}{run.durationMin} min{run.avgHr ? ` · ${run.avgHr} bpm` : ''}</p>
                        {plannedByRun[run.externalId] && !importedStamps.has(run.startedAt) && (
                          <p className="text-[11px] text-edn-primary mt-1">No calendário: {plannedByRun[run.externalId].label} às {format(parseISO(plannedByRun[run.externalId].startAt), 'HH:mm')}{plannedByRun[run.externalId].durationMin ? ` · ${plannedByRun[run.externalId].durationMin} min` : ''}</p>
                        )}
                      </div>
                      {importedStamps.has(run.startedAt) ? (
                        <span className="shrink-0 text-[11px] text-edn-success font-semibold">já importada</span>
                      ) : (
                        <Button size="sm" disabled={importingId === run.externalId} onClick={() => (run.needsConfirmation || plannedByRun[run.externalId]) ? openPick(run) : importRun(run)} className="shrink-0 bg-orange-500 hover:bg-orange-400 text-edn-on-primary border-0">
                          {importingId === run.externalId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : (run.needsConfirmation || plannedByRun[run.externalId]) ? 'Importar…' : 'Importar'}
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

      {pickRun && (
        <div role="dialog" aria-label="Qual atividade foi essa?" className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-zinc-800">
              <div><p className="font-semibold text-zinc-100">Qual atividade foi essa?</p><p className="text-[11px] text-zinc-500">{format(parseISO(pickRun.startedAt), "dd 'de' MMM · HH:mm", { locale: ptBR })} · {pickRun.durationMin} min{pickRun.avgHr ? ` · ${pickRun.avgHr} bpm` : ''}{pickRun.sourceTypeRaw ? ` · relógio: ${pickRun.sourceTypeRaw}` : ''}</p></div>
              <button onClick={() => setPickRun(null)} aria-label="Fechar" className="p-2.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-4 overflow-y-auto space-y-4">
              {plannedByRun[pickRun.externalId] && (() => { const sug = plannedByRun[pickRun.externalId]; const on = pickPlannedId === sug.id; return (
                <section>
                  <p className="text-sm font-semibold text-zinc-100 mb-2">Estava no calendário</p>
                  <button type="button" onClick={() => { if (on) { setPickPlannedId(null); } else { setPickPlannedId(sug.id); setPickModality(sug.modalityId); } }} className={cn('w-full text-left rounded-xl border p-3 min-h-[44px]', on ? 'border-edn-primary bg-edn-primary/10' : 'border-zinc-700 bg-zinc-900/60')}>
                    <p className="text-sm font-semibold text-zinc-100">{sug.label}</p>
                    <p className="text-[11px] text-zinc-400">{format(parseISO(sug.startAt), "EEEE HH:mm", { locale: ptBR })}{sug.durationMin ? ` · ${sug.durationMin} min planejados` : ''}</p>
                    <p className="text-[11px] mt-1 text-edn-primary">{on ? 'Será marcada como feita no calendário.' : 'Toque para dizer que o relógio registrou essa atividade agendada.'}</p>
                  </button>
                </section>
              ); })()}
              <section>
                <p className="text-sm font-semibold text-zinc-100 mb-2">Modalidade</p>
                <ModalityPicker value={pickModality} onChange={(m) => { setPickModality(m); if (pickPlannedId && plannedByRun[pickRun.externalId]?.modalityId !== m) setPickPlannedId(null); }} />
                <p className="text-[11px] text-zinc-500 mt-2">Só o nome muda. Tempo, FC e distância ficam como o relógio registrou. Da próxima vez esse tipo já vem com essa modalidade.</p>
              </section>
            </div>
            <div className="p-4 border-t border-zinc-800 flex gap-2">
              <Button variant="outline" onClick={() => setPickRun(null)} className="flex-1 min-h-[44px] border-zinc-700 text-zinc-300">Cancelar</Button>
              <Button disabled={!pickModality || importingId === pickRun.externalId} onClick={() => importRun(pickRun, { modalityId: pickModality, plannedId: pickPlannedId })} className="flex-1 min-h-[44px] bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong">{importingId === pickRun.externalId ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Importar'}</Button>
            </div>
          </div>
        </div>
      )}

      {enrichRow && userId && (
        <ActivityEnrichSheet
          supabase={supabase}
          userId={userId}
          row={{ id: enrichRow.id, type: enrichRow.type, duration_min: enrichRow.duration_min, distance_km: enrichRow.distance_km, avg_hr: (enrichRow as any).avg_hr ?? null, avg_heart_rate: enrichRow.avg_heart_rate, elevation_gain_m: enrichRow.elevation_gain_m, perceived_effort: enrichRow.perceived_effort, notes: enrichRow.notes, source_provider: enrichRow.source_provider ?? null, source_transport: enrichRow.source_transport ?? null, ms: msById[enrichRow.id] ?? null }}
          onClose={() => setEnrichRow(null)}
          onSaved={() => load()}
        />
      )}

      {W4 && <ActivitySheet open={showLog} onOpenChange={setShowLog} onSaved={() => load()} />}
      {!W4 && showLog && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-zinc-800 sticky top-0 bg-zinc-900">
              <p className="font-semibold text-zinc-100">Registrar atividade</p>
              <button onClick={() => setShowLog(false)} aria-label="Fechar" className="p-2.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800">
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
                      className={cn('min-h-[40px] px-3 rounded-lg text-xs font-medium transition-colors', form.type === t ? 'bg-orange-500 text-edn-on-primary' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                      {CARDIO_TYPE_LABEL[t] ?? t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Core fields */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: 'duration_min', label: 'Tempo (min)', placeholder: '30', type: 'number' },
                  { key: 'distance_km', label: 'Distância (km)', placeholder: '5,0', type: 'number' },
                  { key: 'avg_heart_rate', label: 'FC média (bpm)', placeholder: '155', type: 'number' },
                  { key: 'max_heart_rate', label: 'FC máx. (bpm)', placeholder: '180', type: 'number' },
                  { key: 'cadence_spm', label: 'Cadência (spm)', placeholder: '170', type: 'number' },
                  { key: 'elevation_gain_m', label: 'Altimetria (m)', placeholder: '50', type: 'number' },
                  { key: 'calories_burned', label: 'Calorias', placeholder: '400', type: 'number' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="text-xs text-zinc-400 block mb-1.5">{f.label}</label>
                    <input type={f.type} placeholder={f.placeholder} value={(form as any)[f.key]}
                      onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full h-11 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-orange-500" />
                  </div>
                ))}
              </div>

              {/* Intensity */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-2">Intensidade</label>
                <div className="flex gap-2">
                  {INTENSITIES.map(i => (
                    <button key={i} onClick={() => setForm(f => ({ ...f, intensity: i }))}
                      className={cn('flex-1 min-h-[40px] rounded-lg text-xs font-medium capitalize transition-colors', form.intensity === i ? 'bg-orange-500 text-edn-on-primary' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700')}>
                      {i}
                    </button>
                  ))}
                </div>
              </div>

              {/* Perceived effort */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-2">
                  Percepção de esforço: <span className="text-orange-400 font-bold">{form.perceived_effort || '—'}</span>/10
                </label>
                <input type="range" min="1" max="10" value={form.perceived_effort || '5'}
                  onChange={e => setForm(f => ({ ...f, perceived_effort: e.target.value }))}
                  className="w-full accent-orange-500" />
                <div className="flex justify-between text-[10px] text-zinc-600 mt-1">
                  <span>Muito fácil</span><span>Moderado</span><span>Exaustivo</span>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="text-xs text-zinc-400 font-medium block mb-1.5">Observações</label>
                <textarea placeholder="Como foi o treino? Condições, sensações…" value={form.notes}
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
