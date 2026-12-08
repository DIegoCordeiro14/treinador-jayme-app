'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Scale, TrendingUp, TrendingDown, Minus, AlertTriangle, Target, BarChart2, Dumbbell, Plus, Activity, Droplets, Flame, Heart, Upload, Loader2, Sparkles, FileText, CheckCircle2, AlertCircle, ArrowRight, RefreshCw } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, ReferenceLine } from 'recharts';

// §36 — cada gráfico responde a uma pergunta. Deriva a resposta da própria série.
function seriesTrend(data: Array<Record<string, unknown>>, key: string): { dir: 'up' | 'down' | 'flat'; deltaPct: number | null } {
  const vals = data.map(d => Number(d[key])).filter(v => Number.isFinite(v));
  if (vals.length < 2) return { dir: 'flat', deltaPct: null };
  const first = vals[0], last = vals[vals.length - 1];
  if (first === 0) return { dir: 'flat', deltaPct: null };
  const deltaPct = Math.round(((last - first) / Math.abs(first)) * 1000) / 10;
  return { dir: deltaPct > 1 ? 'up' : deltaPct < -1 ? 'down' : 'flat', deltaPct };
}
function ChartQA({ question, answer }: { question: string; answer: string }) {
  return (
    <div className="mb-2">
      <p className="text-[11px] text-zinc-400"><span className="text-zinc-500">Pergunta:</span> {question}</p>
      <p className="text-[11px] font-semibold text-edn-primary-soft"><span className="text-zinc-500 font-normal">Resposta:</span> {answer}</p>
    </div>
  );
}
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAthleteState } from '@/hooks/useAthleteState';
import { ProjectionCompare } from '@/components/evolucao/projection-compare';
import { EvolutionIntelligencePanel } from '@/components/evolucao/evolution-intelligence-panel';
import { ExerciseDemo, type DemoExercise } from '@/components/exercise-motion/exercise-demo';
import { ExerciseDemoSheet } from '@/components/exercise-motion/exercise-demo-sheet';
import { useExerciseMediaMap } from '@/components/exercise-motion/use-exercise-media';
import { EvolutionIntelligenceTab } from '@/components/evolucao/evolution-intelligence-tab';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { uxWave } from '@/lib/ux-flags';
import { BottomSheet } from '@/components/ui/bottom-sheet';
const WeightSheet = dynamic(() => import('@/components/edn/weight-sheet').then((m) => m.WeightSheet), { ssr: false });
import { useConfirm } from '@/components/ui/confirm-dialog';
import { newId, insertOrQueue, flushQueue } from '@/lib/offline-queue';
import { emitAthleteEvent, emitWeightUpdated } from '@/lib/athlete-data';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { localDateISO } from '@/lib/ui/local-date';
import { reviewBioForm, findDuplicate } from '@/lib/ui/bioimpedance-review';
import { SafetyStatusCard } from '@/components/edn/safety-status-card';
import { TwinScenariosCard } from '@/components/edn/twin-scenarios-card';
// UX Onda 6 (16 E-01/E-05/E-06): primeira tela em quatro perguntas + Recuperação; detalhes no nível 2.
import { EvolutionLevel1, type WeightPoint } from '@/components/evolution/evolution-level1';
import { MarkdownText } from '@/components/ai/markdown-text';

// ── Types ──────────────────────────────────────────────────────────────────────
interface Measurement {
  id: string;
  date: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  arm_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  thigh_cm: number | null;
}

interface SessionVolume {
  started_at: string;
  total_volume_kg: number;
}

interface BioimpedanceData {
  id: string;
  measured_at: string;
  source: string | null;
  body_score: number | null;
  body_type: string | null;
  weight_kg: number | null;
  bmi: number | null;
  body_fat_pct: number | null;
  water_pct: number | null;
  basal_metabolic_rate_kcal: number | null;
  visceral_fat_level: number | null;
  bone_mass_kg: number | null;
  protein_pct: number | null;
  skeletal_muscle_mass_kg: number | null;
  lean_mass_kg: number | null;
  fat_mass_kg: number | null;
}

interface WeeklyReport {
  period: string;
  sessions_count: number;
  total_volume_kg: number;
  total_cardio_km: number;
  summary: string;
  volume_assessment: string;
  muscle_groups_trained: string[];
  progression: { positive: string[]; to_improve: string[]; };
  suggestions: Array<{ category: string; title: string; description: string; priority: string; }>;
  next_week_focus: string;
  edn_tip: string;
}

const EMPTY_BIO: Omit<BioimpedanceData, 'id' | 'measured_at'> = {
  source: 'Zepp Life',
  body_score: null, body_type: '',
  weight_kg: null, bmi: null, body_fat_pct: null, water_pct: null,
  basal_metabolic_rate_kcal: null, visceral_fat_level: null,
  bone_mass_kg: null, protein_pct: null, skeletal_muscle_mass_kg: null,
  lean_mass_kg: null, fat_mass_kg: null,
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function statusBadge(value: number | null, thresholds: { ok: number; warn: number }, labels: [string, string, string], invert = false) {
  if (value === null) return null;
  const idx = invert
    ? (value <= thresholds.ok ? 0 : value <= thresholds.warn ? 1 : 2)
    : (value <= thresholds.ok ? 0 : value <= thresholds.warn ? 1 : 2);
  const colors = ['text-green-400 bg-green-400/10', 'text-yellow-400 bg-yellow-400/10', 'text-red-400 bg-red-400/10'];
  return <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full', colors[idx])}>{labels[idx]}</span>;
}

function NumInput({ label, field, placeholder, form, setForm, step = '0.1', uncertain = false, invalid = false }: {
  label: string; field: string; placeholder: string;
  form: Record<string, string>; setForm: (fn: (f: Record<string, string>) => Record<string, string>) => void; step?: string;
  uncertain?: boolean; invalid?: boolean;
}) {
  const id = `bio-${field}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-zinc-400">{label}</Label>
      <input
        id={id} type="text" inputMode="decimal" placeholder={placeholder}
        value={form[field] ?? ''}
        aria-invalid={invalid || undefined}
        aria-describedby={uncertain || invalid ? `${id}-hint` : undefined}
        onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))}
        className={cn('flex h-10 w-full rounded-lg border bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-edn-primary transition-colors',
          invalid ? 'border-edn-danger' : uncertain ? 'border-edn-warning bg-edn-warning/5' : 'border-zinc-700')}
      />
      {(invalid || uncertain) && <p id={`${id}-hint`} className={cn('text-[11px]', invalid ? 'text-edn-danger-soft' : 'text-edn-warning')}>{invalid ? 'Fora da faixa esperada — confira' : 'Leitura incerta — confira no relatório'}</p>}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
// ── Projeções Tab — V4.0 Module 7 + 3 ─────────────────────────────────────────
function ProjecoesTab() {
  const { state, loading } = useAthleteState();
  // Consome o peso da bioimpedância (+ registros manuais) para as projeções
  const [bioWeight, setBioWeight] = useState<{ current: number | null; weeklyDelta: number | null; bf: number | null; lean: number | null }>({ current: null, weeklyDelta: null, bf: null, lean: null });
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const since = new Date(Date.now() - 60 * 86400000);
      const [{ data: bios }, { data: logs }] = await Promise.all([
        supabase.from('bioimpedance_data').select('weight_kg, body_fat_pct, skeletal_muscle_mass_kg, lean_mass_kg, measured_at').eq('user_id', user.id).gte('measured_at', since.toISOString()).order('measured_at', { ascending: true }),
        supabase.from('body_weight_logs').select('weight_kg, body_fat_pct, log_date').eq('user_id', user.id).gte('log_date', since.toISOString().slice(0, 10)).order('log_date', { ascending: true }),
      ]);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const byDay = new Map<string, { t: number; peso: number; bf: number | null; lean: number | null }>();
      (logs ?? []).forEach((l: any) => { if (l.weight_kg != null) { const t = new Date(l.log_date).getTime(); byDay.set(l.log_date.slice(0, 10), { t, peso: Number(l.weight_kg), bf: l.body_fat_pct != null ? Number(l.body_fat_pct) : null, lean: null }); } });
      (bios ?? []).forEach((b: any) => { if (b.weight_kg != null && b.measured_at) { const day = b.measured_at.slice(0, 10); byDay.set(day, { t: new Date(b.measured_at).getTime(), peso: Number(b.weight_kg), bf: b.body_fat_pct != null ? Number(b.body_fat_pct) : null, lean: b.lean_mass_kg ?? (b.body_fat_pct != null ? Math.round(Number(b.weight_kg) * (1 - Number(b.body_fat_pct) / 100) * 10) / 10 : null) }); } });
      const series = Array.from(byDay.values()).sort((a, b) => a.t - b.t);
      if (!series.length) return;
      const latest = series[series.length - 1];
      let weeklyDelta: number | null = null;
      if (series.length >= 2) {
        const target = latest.t - 14 * 86400000;
        let ref = series[0]; let best = Infinity;
        for (const e of series) { if (e.t >= latest.t) continue; const gap = (latest.t - e.t) / 86400000; if (gap < 5 || gap > 40) continue; const d = Math.abs(e.t - target); if (d < best) { best = d; ref = e; } }
        const weeks = (latest.t - ref.t) / (7 * 86400000);
        if (weeks > 0) weeklyDelta = Math.round(((latest.peso - ref.peso) / weeks) * 100) / 100;
      }
      setBioWeight({ current: latest.peso, weeklyDelta, bf: latest.bf, lean: latest.lean });
    })();
  }, []);

  if (loading) {
    return (
      <div className="space-y-3">
        {[...Array(4)].map((_, i) => <div key={i} className="h-20 rounded-xl bg-zinc-800 animate-pulse" />)}
      </div>
    );
  }

  if (!state) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center">
        <Target className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
        <p className="text-sm text-zinc-400">Registre seu peso regularmente para ver projeções.</p>
      </div>
    );
  }

  const r = state.raw;
  // Tendência semanal: prioriza a série de bioimpedância/peso; cai para o estado do atleta
  const trend7d = bioWeight.weeklyDelta ?? (r.weight_trend_14d !== null ? r.weight_trend_14d / 2 : null);
  const currentWeight = bioWeight.current;
  const weeklyDelta = trend7d;

  const plateau = r.plateau_detected;
  const severity = (r.plateau_detected && r.protein_days_below_target >= 3) ? 'moderate' : r.plateau_detected ? 'mild' : 'none';

  const HORIZON = [30, 60, 90, 180];
  const HORIZON_LABELS: Record<number, string> = { 30: '1 mês', 60: '2 meses', 90: '3 meses', 180: '6 meses' };

  const TrendIcon = trend7d === null ? Minus
    : trend7d < -0.1 ? TrendingDown
    : trend7d > 0.1 ? TrendingUp
    : Minus;
  const trendColor = trend7d === null ? 'text-zinc-500'
    : trend7d < -0.1 ? 'text-green-400'
    : trend7d > 0.1 ? 'text-edn-primary'
    : 'text-zinc-400';

  return (
    <div className="space-y-4">
      {/* Plateau alert */}
      {plateau && (
        <div className={`flex items-start gap-3 rounded-xl border p-4 ${
          severity === 'moderate'
            ? 'border-red-600/30 bg-red-600/5'
            : 'border-amber-600/30 bg-amber-600/5'
        }`}>
          <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${severity === 'moderate' ? 'text-red-400' : 'text-amber-400'}`} />
          <div>
            <p className={`text-sm font-semibold ${severity === 'moderate' ? 'text-red-300' : 'text-amber-300'}`}>
              Platô {severity === 'moderate' ? 'moderado' : 'leve'} detectado
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              {severity === 'moderate'
                ? 'Peso estagnado + proteína baixa. Aumente proteína para 1.8-2g/kg e revise o déficit calórico.'
                : 'Peso estável há 14+ dias. Considere reduzir 100kcal ou adicionar 1 sessão de Zona 2.'}
            </p>
          </div>
        </div>
      )}

      {/* Score breakdown */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: 'Score EDN', value: `${state.edn_score}/100`, color: state.edn_score >= 75 ? 'text-green-400' : state.edn_score >= 50 ? 'text-yellow-400' : 'text-red-400' },
          { label: 'Consistência', value: `${Math.round((r.sessions_last_28 / Math.max(1, r.planned_sessions_last_28)) * 100)}%`, color: 'text-edn-primary' },
          { label: 'Sessões/28d', value: `${r.sessions_last_28} / ${r.planned_sessions_last_28}`, color: 'text-zinc-300' },
          { label: 'Sem PR há', value: r.has_pr_last_4_weeks ? '< 4 sem.' : '4+ sem.', color: r.has_pr_last_4_weeks ? 'text-green-400' : 'text-amber-400' },
        ].map(stat => (
          <div key={stat.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
            <p className="text-[10px] text-zinc-500 uppercase tracking-wide">{stat.label}</p>
            <p className={`text-lg font-bold mt-0.5 ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Trend */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-center gap-2 mb-2">
          <TrendIcon className={`h-4 w-4 ${trendColor}`} />
          <p className="text-sm font-semibold text-zinc-100">Tendência de peso (14 dias)</p>
          {currentWeight != null && <span className="ml-auto text-xs text-zinc-400">Atual: <strong className="text-zinc-200">{currentWeight} kg</strong></span>}
        </div>
        <p className="text-zinc-400 text-sm">
          {trend7d === null
            ? 'Dados insuficientes. Registre o peso regularmente para ativar as projeções.'
            : Math.abs(trend7d) < 0.1
            ? 'Peso estável — sem variação significativa nos últimos 14 dias.'
            : trend7d < 0
            ? `Perda de ~${Math.abs(trend7d).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg por semana. ${Math.abs(trend7d) > 0.7 ? 'Ritmo acelerado — verifique proteína.' : 'Ritmo sustentável.'}`
            : `Ganho de ~${trend7d.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} kg por semana.`}
        </p>
      </div>

      {/* Recomendações */}
      {state.recommendations.length > 0 && (
        <div className="rounded-xl border border-edn-primary/20 bg-edn-primary/5 p-4 space-y-2">
          <p className="text-xs font-semibold text-edn-primary-soft uppercase tracking-wide">Recomendações do Coach EDN</p>
          {state.recommendations.map((rec, i) => (
            <p key={i} className="text-sm text-zinc-300 flex items-start gap-2">
              <span className="text-edn-primary shrink-0 mt-0.5">→</span><MarkdownText content={rec} className="inline" />
            </p>
          ))}
        </div>
      )}

      {/* V5.0 — Projection Compare with Action Buttons */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Projeção comparativa</p>
        <ProjectionCompare
          currentWeightKg={currentWeight}
          currentBfPct={bioWeight.bf ?? r.body_fat_current}
          currentMuscleKg={bioWeight.lean ?? r.muscle_current}
          weeklyWeightDeltaKg={weeklyDelta}
          bodyFatPct={r.body_fat_current}
          plateauDetected={r.plateau_detected}
          deloadRecommended={!r.has_pr_last_4_weeks && r.sessions_last_28 > 8}
          cardioKmWeekly={r.cardio_km_this_week}
        />
      </div>
    </div>
  );
}

// QW-01: `?tab=peso` abre a aba certa (o Perfil manda para cá em "Atualizar peso").
export default function EvolucaoPage() {
  return <Suspense fallback={null}><EvolucaoPageInner /></Suspense>;
}

const TAB_VALUES = new Set(['bioimpedancia', 'peso', 'volume', 'medidas', 'performance', 'relatorio', 'inteligencia', 'projecoes']);

function EvolucaoPageInner() {
  const searchParams = useSearchParams();
  const confirm = useConfirm();
  const initialTab = searchParams.get('tab');
  const supabase = useMemo(() => createClient(), []);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [sessions, setSessions] = useState<SessionVolume[]>([]);
  const [bioList, setBioList] = useState<BioimpedanceData[]>([]);
  // QW-03: pesagens manuais (Nutrição / Início) entram na mesma leitura de peso.
  const [weightLogs, setWeightLogs] = useState<Array<{ log_date: string; weight_kg: number | null }>>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(initialTab && TAB_VALUES.has(initialTab) ? initialTab : 'bioimpedancia');
  // Onda 6: a primeira tela responde às quatro perguntas; as abas só aparecem quando o atleta pede um detalhe
  // (ou veio por ?tab=). Flag desligada → abas sempre visíveis, como hoje.
  const wave6 = uxWave(6);
  const [showDetails, setShowDetails] = useState<boolean>(!!(initialTab && TAB_VALUES.has(initialTab)));

  // dialogs
  const [showMeasDialog, setShowMeasDialog] = useState(false);
  const [showBioDialog, setShowBioDialog] = useState(false);
  // Onda 2 (11 §6.1): "Registrar" abre um menu com Peso primeiro; Peso usa a folha única.
  const [registerMenuOpen, setRegisterMenuOpen] = useState(false);
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);

  // image extraction
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  // forms
  const [measForm, setMeasForm] = useState({ weight_kg: '', body_fat_pct: '', arm_cm: '', chest_cm: '', waist_cm: '', thigh_cm: '' });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [progress, setProgress] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [volumeVerdicts, setVolumeVerdicts] = useState<any[]>([]);
  const [timeline, setTimeline] = useState<{ id: string; kind: string; title: string; detail: string | null; created_at: string }[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [perf, setPerf] = useState<any>(null);
  // Fase 24 · thumb no cabeçalho do exercício selecionado (08 §5). Uma consulta por tela; flag desligada: inerte.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const perfExerciseIds = useMemo(() => ((perf?.exercises ?? []) as any[]).map((e) => String(e.exerciseId)), [perf]);
  const motion = useExerciseMediaMap(perfExerciseIds);
  const [demo, setDemo] = useState<DemoExercise | null>(null);
  const [perfDays, setPerfDays] = useState(90);
  const [perfEx, setPerfEx] = useState<string>('');
  useEffect(() => {
    fetch(`/api/exercise-evolution?days=${perfDays}`).then(r => r.json()).then(d => { if (d && !d.error) { setPerf(d); if (!perfEx && d.exercises?.[0]) setPerfEx(d.exercises[0].exerciseId); } }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfDays]);
  const [scoreHist, setScoreHist] = useState<{ phase: string; series: { week: string; score: number }[]; windows: { d14: { score: number; label: string }; d30: { score: number; label: string }; d60: { score: number; label: string } } } | null>(null);
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportGeneratedAt, setReportGeneratedAt] = useState<string | null>(null);

  const [bioA, setBioA] = useState(0);
  const [bioB, setBioB] = useState(1);
  const [bioUncertain, setBioUncertain] = useState<string[]>([]);
  const [bioOutOfRange, setBioOutOfRange] = useState<string[]>([]);
  const [bioInconsistencies, setBioInconsistencies] = useState<string[]>([]);
  const [profileHeightCm, setProfileHeightCm] = useState<number | null>(null);
  const [bioDupAck, setBioDupAck] = useState(false);
  const [bioSaving, setBioSaving] = useState(false);
  const [bioForm, setBioForm] = useState<Record<string, string>>({
    measured_at: localDateISO(),
    source: 'Zepp Life',
    weight_kg: '', bmi: '', body_fat_pct: '', water_pct: '',
    basal_metabolic_rate_kcal: '', visceral_fat_level: '',
    bone_mass_kg: '', protein_pct: '', skeletal_muscle_mass_kg: '',
    lean_mass_kg: '', fat_mass_kg: '',
    // SF-03g: comparabilidade. Duas leituras do mesmo corpo em condições
    // diferentes (pós-treino desidratado vs jejum) não são a mesma medida — e o
    // app tratava as duas como iguais.
    device_model: '', measured_time: '', hydration_note: '',
  });
  const [bioFasted, setBioFasted] = useState<boolean | null>(null);
  const [bioOcrReviewed, setBioOcrReviewed] = useState(false);

  useEffect(() => { load(); }, []);
  useEffect(() => {
    fetch('/api/nutrition-score-history').then(r => r.json()).then(d => { if (d && !d.error) setScoreHist(d); }).catch(() => {});
    fetch('/api/progress-intelligence').then(r => r.json()).then(d => { if (d && !d.error) setProgress(d); }).catch(() => {});
    fetch('/api/volume-analysis').then(r => r.json()).then(d => { if (Array.isArray(d?.verdicts)) setVolumeVerdicts(d.verdicts); }).catch(() => {});
    (async () => { const { data: { user } } = await supabase.auth.getUser(); if (!user) return; const { data } = await supabase.from('athlete_timeline').select('id, kind, title, detail, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(10); if (data) setTimeline(data); })();
  }, [supabase]);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const [{ data: meas }, { data: sess }, { data: bio }, { data: prof }, { data: wlogs }] = await Promise.all([
      supabase.from('body_measurements').select('*').eq('user_id', user.id).order('date', { ascending: true }).limit(90),
      supabase.from('workout_sessions').select('started_at, total_volume_kg').eq('user_id', user.id).order('started_at', { ascending: true }).limit(90),
      supabase.from('bioimpedance_data').select('*').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(20),
      // QW-03: pesagens manuais (body_weight_logs) entram no gráfico e no cabeçalho.
      supabase.from('body_weight_logs').select('log_date, weight_kg').eq('user_id', user.id).order('log_date', { ascending: false }).limit(120),
      // SF-03a: a altura entra para a checagem de coerência do IMC informado.
      supabase.from('profiles').select('height_cm').eq('id', user.id).maybeSingle(),
    ]);
    setMeasurements(meas ?? []);
    setSessions(sess ?? []);
    setBioList(bio ?? []);
    setWeightLogs((wlogs ?? []) as Array<{ log_date: string; weight_kg: number | null }>);
    setProfileHeightCm((prof as { height_cm?: number | null } | null)?.height_cm ?? null);
    setLoading(false);
  }

  async function saveMeasurement() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const payload: Record<string, number | string | null> = { user_id: user.id };
    if (measForm.weight_kg) payload.weight_kg = parseFloat(String(measForm.weight_kg).replace(',', '.')) || null;
    if (measForm.body_fat_pct) payload.body_fat_pct = parseFloat(String(measForm.body_fat_pct).replace(',', '.')) || null;
    if (measForm.arm_cm) payload.arm_cm = parseFloat(String(measForm.arm_cm).replace(',', '.')) || null;
    if (measForm.chest_cm) payload.chest_cm = parseFloat(String(measForm.chest_cm).replace(',', '.')) || null;
    if (measForm.waist_cm) payload.waist_cm = parseFloat(String(measForm.waist_cm).replace(',', '.')) || null;
    if (measForm.thigh_cm) payload.thigh_cm = parseFloat(String(measForm.thigh_cm).replace(',', '.')) || null;
    const result = await insertOrQueue(supabase, [{ table: 'body_measurements', rows: [{ id: newId(), ...payload }] }], 'Medidas');
    if (result === 'error') { toast.error('Erro ao salvar medidas'); return; }
    emitWeightUpdated('self', 'evolution');
    toast.success(result === 'queued' ? 'Medidas salvas offline — serão enviadas ao reconectar.' : 'Medidas registradas!');
    if (result === 'sent') flushQueue(supabase).catch(() => {});
    setShowMeasDialog(false);
    setMeasForm({ weight_kg: '', body_fat_pct: '', arm_cm: '', chest_cm: '', waist_cm: '', thigh_cm: '' });
    load();
  }

  async function handleFileUpload(file: File) {
    setIsExtracting(true);
    setExtractError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/extract-bioimpedance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: base64, mediaType: file.type }),
      });
      if (!res.ok) throw new Error('Falha na extração');
      const { data } = await res.json();
      const s = (v: unknown) => (v != null ? String(v) : '');
      setBioUncertain([...(Array.isArray(data.uncertain_fields) ? data.uncertain_fields : []), ...(data.measured_at ? [] : ['measured_at'])]);
      setBioDupAck(false);
      setBioForm((f) => ({
        ...f,
        ...(data.measured_at ? { measured_at: data.measured_at } : {}),
        ...(data.source ? { source: data.source } : {}),
        ...(data.body_score != null ? { body_score: s(data.body_score) } : {}),
        ...(data.body_type ? { body_type: data.body_type } : {}),
        ...(data.weight_kg != null ? { weight_kg: s(data.weight_kg) } : {}),
        ...(data.bmi != null ? { bmi: s(data.bmi) } : {}),
        ...(data.body_fat_pct != null ? { body_fat_pct: s(data.body_fat_pct) } : {}),
        ...(data.water_pct != null ? { water_pct: s(data.water_pct) } : {}),
        ...(data.basal_metabolic_rate_kcal != null ? { basal_metabolic_rate_kcal: s(data.basal_metabolic_rate_kcal) } : {}),
        ...(data.visceral_fat_level != null ? { visceral_fat_level: s(data.visceral_fat_level) } : {}),
        ...(data.bone_mass_kg != null ? { bone_mass_kg: s(data.bone_mass_kg) } : {}),
        ...(data.protein_pct != null ? { protein_pct: s(data.protein_pct) } : {}),
        ...(data.skeletal_muscle_mass_kg != null ? { skeletal_muscle_mass_kg: s(data.skeletal_muscle_mass_kg) } : {}),
        ...(data.lean_mass_kg != null ? { lean_mass_kg: s(data.lean_mass_kg) } : {}),
        ...(data.fat_mass_kg != null ? { fat_mass_kg: s(data.fat_mass_kg) } : {}),
      }));
      toast.success(data.measured_at ? 'Dados extraídos! Revise e salve.' : 'Dados extraídos. A data não apareceu no relatório: confira a data da medição.');
    } catch {
      setExtractError('Não foi possível extrair os dados. Preencha manualmente.');
    } finally {
      setIsExtracting(false);
    }
  }

  async function saveBioimpedance() {
    if (bioSaving) return; // trava duplo toque
    const review = reviewBioForm(bioForm, localDateISO(), profileHeightCm);
    setBioOutOfRange(review.outOfRange);
    setBioInconsistencies(review.inconsistencies);
    if (review.errors.length) { toast.error(review.errors[0]); return; }
    // SF-03g: campo que o OCR leu com incerteza BLOQUEIA o salvamento até você
    // confirmar. Antes era só destacado em amarelo — e um dígito errado entrava
    // como medição, virava tendência e mexia em meta e treino.
    if (bioUncertain.length > 0 && !bioOcrReviewed) {
      toast.error(`Confirme os ${bioUncertain.length} campo(s) destacados (leitura incerta do relatório) e marque "revisei" antes de salvar.`);
      return;
    }
    const dup = findDuplicate(bioForm, bioList as { measured_at: string; weight_kg?: number | null; body_fat_pct?: number | null }[]);
    if (dup && !bioDupAck) { setBioDupAck(true); toast.warning('Já existe uma avaliação nesta data com os mesmos valores. Toque em salvar de novo para manter as duas.'); return; }
    setBioSaving(true);
    try { await saveBioimpedanceNow(); } finally { setBioSaving(false); }
  }

  async function deleteBio(id: string, measuredAt: string) {
    if (!(await confirm({ title: `Excluir a avaliação de ${format(parseISO(measuredAt), 'dd/MM/yyyy')}?`, description: 'Evolução, metas e o peso usado pelo app serão recalculados com as avaliações restantes.', confirmLabel: 'Excluir avaliação', destructive: true }))) return;
    const { error } = await supabase.from('bioimpedance_data').delete().eq('id', id);
    if (error) { toast.error('Não foi possível excluir'); return; }
    emitAthleteEvent({ userId: 'self', eventType: 'BIOIMPEDANCE_IMPORTED', occurredAt: new Date().toISOString(), source: 'bioimpedance' });
    toast('Avaliação excluída'); setBioA(0); setBioB(1); load();
  }

  async function saveBioimpedanceNow() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const toNum = (v: string) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isNaN(n) ? null : n; };
    const num = (k: string) => bioForm[k] ? toNum(bioForm[k]) : null;
    const payload: Record<string, unknown> = {
      user_id: user.id,
      measured_at: bioForm.measured_at, // data do relatório, não a de hoje (APEX V14 · M-03)
      source: bioForm.source || 'Zepp Life',
      weight_kg: num('weight_kg'),
      bmi: num('bmi'),
      body_fat_pct: num('body_fat_pct'),
      water_pct: num('water_pct'),
      basal_metabolic_rate_kcal: num('basal_metabolic_rate_kcal') ? Math.round(num('basal_metabolic_rate_kcal')!) : null,
      visceral_fat_level: num('visceral_fat_level') ? Math.round(num('visceral_fat_level')!) : null,
      bone_mass_kg: num('bone_mass_kg'),
      protein_pct: num('protein_pct'),
      skeletal_muscle_mass_kg: num('skeletal_muscle_mass_kg'),
      lean_mass_kg: num('lean_mass_kg'),
      fat_mass_kg: num('fat_mass_kg'),
    };
    const bioId = newId();
    const bioResult = await insertOrQueue(supabase, [{ table: 'bioimpedance_data', rows: [{ id: bioId, ...payload }] }], 'Bioimpedância');
    if (bioResult === 'error') { toast.error('Erro ao salvar bioimpedância'); return; }
    // SF-03g: comparabilidade em UPDATE separado — colunas aditivas não podem
    // derrubar o registro da medição.
    if (bioResult === 'sent' && (bioForm.device_model || bioFasted != null || bioForm.measured_time || bioForm.hydration_note || bioUncertain.length)) {
      try {
        await supabase.from('bioimpedance_data').update({
          device_model: bioForm.device_model || null,
          fasted: bioFasted,
          measured_time: bioForm.measured_time || null,
          hydration_note: bioForm.hydration_note || null,
          ocr_reviewed: bioUncertain.length > 0 ? bioOcrReviewed : null,
        }).eq('id', bioId);
      } catch { /* colunas ainda não existem */ }
    }
    emitAthleteEvent({ userId: 'self', eventType: 'BIOIMPEDANCE_IMPORTED', occurredAt: new Date().toISOString(), source: 'bioimpedance' });
    if (bioResult === 'sent') flushQueue(supabase).catch(() => {});
    toast.success(bioResult === 'queued' ? 'Bioimpedância salva offline — será enviada ao reconectar.' : 'Bioimpedância registrada! Recalculando macros nutricionais…');
    setShowBioDialog(false);
    // Disparar recálculo automático de nutrição em background
    const { data: { user: u } } = await supabase.auth.getUser();
    if (u) {
      const activePlan = await supabase
        .from('workout_plans')
        .select('id')
        .eq('user_id', u.id)
        .eq('is_active', true)
        .maybeSingle();
      if (activePlan.data?.id) {
        fetch('/api/generate-nutrition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan_id: activePlan.data.id, auto_trigger: true }),
        }).catch(() => {}); // silencioso — não bloqueia a UI
      }
    }
    setBioUncertain([]); setBioOutOfRange([]); setBioDupAck(false);
    setBioForm({ measured_at: localDateISO(), source: 'Zepp Life', weight_kg: '', bmi: '', body_fat_pct: '', water_pct: '', basal_metabolic_rate_kcal: '', visceral_fat_level: '', bone_mass_kg: '', protein_pct: '', skeletal_muscle_mass_kg: '', lean_mass_kg: '', fat_mass_kg: '' });
    load();
  }

  // ── Derived data ────────────────────────────────────────────
  // Peso unificado: medições manuais + histórico da BIOIMPEDÂNCIA (balança).
  // A bioimpedância tem prioridade no mesmo dia. Evita registrar peso 2x.
  const weightData = (() => {
    const byDay = new Map<string, { t: number; peso: number }>();
    weightLogs.forEach((w) => { if (w.weight_kg != null && w.log_date) { const d = parseISO(w.log_date); byDay.set(format(d, 'yyyy-MM-dd'), { t: d.getTime(), peso: Number(w.weight_kg) }); } });
    measurements.forEach((m) => { if (m.weight_kg != null) { const d = parseISO(m.date); byDay.set(format(d, 'yyyy-MM-dd'), { t: d.getTime(), peso: m.weight_kg }); } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bioList.forEach((b: any) => { if (b?.weight_kg != null && b?.measured_at) { const d = parseISO(b.measured_at); byDay.set(format(d, 'yyyy-MM-dd'), { t: d.getTime(), peso: Number(b.weight_kg) }); } });
    return Array.from(byDay.values()).sort((a, b) => a.t - b.t).map((x) => ({ date: format(new Date(x.t), 'dd/MM', { locale: ptBR }), peso: x.peso }));
  })();
  const volumeData = sessions.slice(-20).map((s) => ({ date: format(parseISO(s.started_at), 'dd/MM', { locale: ptBR }), volume: Math.round(s.total_volume_kg) }));
  const latest = measurements[measurements.length - 1];
  const prev = measurements[measurements.length - 2];
  const weightDelta = latest?.weight_kg && prev?.weight_kg ? latest.weight_kg - prev.weight_kg : null;
  const totalVolume = sessions.reduce((s, sess) => s + (sess.total_volume_kg ?? 0), 0);
  // M-14: comparar quaisquer duas avaliações (padrão: a mais recente × a anterior)
  const newestBio = bioList[0] ?? null;
  // QW-02: o peso do cabeçalho é o MAIS RECENTE entre bioimpedância, medidas e pesagem manual
  // (empate no mesmo dia → bioimpedância). Sempre com data e origem.
  const latestWeight = (() => {
    const cands: Array<{ kg: number; t: number; day: string; fonte: string; prio: number }> = [];
    if (newestBio?.weight_kg && newestBio.measured_at) { const d = parseISO(newestBio.measured_at); cands.push({ kg: Number(newestBio.weight_kg), t: d.getTime(), day: format(d, 'yyyy-MM-dd'), fonte: 'bioimpedância', prio: 3 }); }
    const lastMeas = [...measurements].reverse().find((m) => m.weight_kg != null);
    if (lastMeas?.weight_kg != null) { const d = parseISO(lastMeas.date); cands.push({ kg: Number(lastMeas.weight_kg), t: d.getTime(), day: format(d, 'yyyy-MM-dd'), fonte: 'medidas', prio: 2 }); }
    const lastLog = weightLogs.find((w) => w.weight_kg != null);
    if (lastLog?.weight_kg != null) { const d = parseISO(lastLog.log_date); cands.push({ kg: Number(lastLog.weight_kg), t: d.getTime(), day: format(d, 'yyyy-MM-dd'), fonte: 'registro manual', prio: 1 }); }
    if (cands.length === 0) return null;
    cands.sort((a, b) => (a.day === b.day ? b.prio - a.prio : a.day < b.day ? 1 : -1));
    return cands[0];
  })();
  const br1 = (v: number) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  // Onda 6: a mesma série de peso (manual + medidas + bio) com data real, para o bloco "4 semanas" e "Seus dados".
  const weightPoints: WeightPoint[] = (() => {
    const byDay = new Map<string, WeightPoint & { prio: number }>();
    const put = (t: number, kg: number, fonte: string, prio: number) => { const k = format(new Date(t), 'yyyy-MM-dd'); const cur = byDay.get(k); if (!cur || prio >= cur.prio) byDay.set(k, { t, kg, fonte, prio }); };
    weightLogs.forEach((w) => { if (w.weight_kg != null && w.log_date) put(parseISO(w.log_date).getTime(), Number(w.weight_kg), 'registro manual', 1); });
    measurements.forEach((m) => { if (m.weight_kg != null) put(parseISO(m.date).getTime(), Number(m.weight_kg), 'medidas', 2); });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bioList.forEach((b: any) => { if (b?.weight_kg != null && b?.measured_at) put(parseISO(b.measured_at).getTime(), Number(b.weight_kg), 'bioimpedância', 3); });
    return Array.from(byDay.values()).map(({ t, kg, fonte }) => ({ t, kg, fonte }));
  })();
  const sessions28Done = sessions.filter((x) => Date.now() - parseISO(x.started_at).getTime() <= 28 * 86400000).length;
  const latestBio = bioList[Math.min(bioA, Math.max(0, bioList.length - 1))] ?? null;
  const prevBio = bioB >= 0 && bioB !== bioA ? (bioList[bioB] ?? null) : null;
  const bioDeviceDiffers = !!(latestBio && prevBio && (latestBio.source ?? '').trim().toLowerCase() !== (prevBio.source ?? '').trim().toLowerCase());
  const delta = (cur: number | null, prev: number | null | undefined, unit = '', invert = false) => {
    if (cur == null || prev == null) return null;
    const d = +(cur - prev).toFixed(1);
    if (d === 0) return <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-edn-warning/15 text-edn-warning">=</span>;
    const good = invert ? d < 0 : d > 0;
    return <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${good ? 'bg-edn-success/15 text-edn-success' : 'bg-edn-danger/15 text-edn-danger'}`}>{d > 0 ? '+' : '−'}{Math.abs(d)}{unit}</span>;
  };

  async function generateReport() {
    setReportLoading(true);
    try {
      const res = await fetch('/api/generate-weekly-report', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erro ao gerar relatorio');
      setReport(data.report);
      setReportGeneratedAt(data.generated_at);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setReportLoading(false);
    }
  }

  const bioChartData = [...bioList].reverse().map((b) => ({
    date: format(parseISO(b.measured_at), 'dd/MM', { locale: ptBR }),
    gordura: b.body_fat_pct,
    musculo: b.skeletal_muscle_mass_kg,
    peso: b.weight_kg,
  }));

  // Calcular meta de gordura corporal baseada no objetivo
  const latestBioForGoal = bioList[0];
  // Meta de gordura: redução de 4pp (meta conservadora para qualquer objetivo)
  const gorduraMeta = latestBioForGoal?.body_fat_pct
    ? Math.max(latestBioForGoal.body_fat_pct - 4, 8)
    : null;

  return (
    <div className="space-y-6 animate-in fade-in-0 duration-300">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Evolução</h1>
          <p className="text-sm text-zinc-500 mt-0.5">{wave6 ? 'Está evoluindo? O que mudou? O que precisa de atenção?' : 'Progresso físico, composição corporal e treino'}</p>
        </div>
        <Button size="sm" onClick={() => uxWave(2) ? setRegisterMenuOpen(true) : (activeTab === 'bioimpedancia' ? setShowBioDialog(true) : setShowMeasDialog(true))} className="gap-1.5" aria-haspopup={uxWave(2) ? 'dialog' : undefined}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Registrar
        </Button>
      </div>

      {wave6 && !showDetails && (
        <EvolutionLevel1
          weightPoints={weightPoints}
          sessions28Done={sessions28Done}
          newestBioAt={newestBio?.measured_at ?? null}
          onRegisterWeight={() => (uxWave(2) ? setWeightSheetOpen(true) : setShowMeasDialog(true))}
          onRegisterBio={() => setShowBioDialog(true)}
          onOpenTab={(tab) => { setActiveTab(tab); setShowDetails(true); }}
        />
      )}
      {wave6 && !showDetails && <div className="mb-3 space-y-2"><SafetyStatusCard /></div>}
      {wave6 && showDetails && (
        <button type="button" onClick={() => setShowDetails(false)} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-edn-primary">
          ← Voltar ao resumo
        </button>
      )}

      {/* Stats row */}
      {!wave6 && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Peso', value: latestWeight ? `${br1(latestWeight.kg)} kg` : '—', source: latestWeight ? `${format(new Date(latestWeight.t), 'dd/MM')} · ${latestWeight.fonte}` : undefined, delta: weightDelta, icon: <Scale className="h-4 w-4" />, color: 'text-edn-primary' },
          { label: 'Gordura', value: newestBio?.body_fat_pct ? `${br1(newestBio.body_fat_pct)}%` : latest?.body_fat_pct ? `${br1(latest.body_fat_pct)}%` : '—', source: newestBio?.body_fat_pct ? `Bioimpedância · ${format(parseISO(newestBio.measured_at), 'dd/MM')}` : undefined, icon: <TrendingUp className="h-4 w-4" />, color: 'text-orange-400' },
          { label: 'Músculo esquelético', value: newestBio?.skeletal_muscle_mass_kg ? `${br1(newestBio.skeletal_muscle_mass_kg)} kg` : '—', source: newestBio?.skeletal_muscle_mass_kg ? `Bioimpedância · ${format(parseISO(newestBio.measured_at), 'dd/MM')}` : undefined, icon: <Dumbbell className="h-4 w-4" />, color: 'text-green-400' },
          { label: 'Sessões', value: sessions.length, source: 'últimas 90', icon: <BarChart2 className="h-4 w-4" />, color: 'text-purple-400' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <div className={cn('mb-2', stat.color)}>{stat.icon}</div>
            <p className="text-xl font-bold text-zinc-100">{stat.value}</p>
            <p className="text-xs text-zinc-500 mt-0.5">{stat.label}</p>
            {'delta' in stat && stat.delta !== undefined && stat.delta !== null && (
              <p className="text-xs mt-1 font-medium text-zinc-300">
                {stat.delta > 0 ? '▲ +' : '▼ '}{stat.delta.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg
              </p>
            )}
            {'source' in stat && stat.source && <p className="mt-2 border-t border-zinc-800 pt-1.5 text-[11px] text-zinc-500">{stat.source}</p>}
          </div>
        ))}
      </div>}

      {!wave6 && <EvolutionIntelligencePanel />}

      {!wave6 && progress?.diagnosis && progress.diagnosis.status !== 'dados_insuficientes' && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-edn-success" />
            <span className="text-base font-extrabold italic text-zinc-100">Estado atual do atleta</span>
            <span className={cn('ml-auto text-[10px] px-2 py-0.5 rounded-full font-bold',
              progress.diagnosis.status === 'perda_muscular' ? 'bg-edn-danger/20 text-edn-danger-soft' :
              progress.diagnosis.status === 'plato' ? 'bg-edn-warning/20 text-[#F5D04C]' : 'bg-edn-success/20 text-edn-success-soft')}>
              {progress.diagnosis.title}
            </span>
          </div>
          {progress.diagnosis.bodyLine && <p className="text-[12px] text-zinc-300"><span aria-hidden="true">📊</span> {progress.diagnosis.bodyLine}</p>}
          <p className="text-[12px] text-zinc-400 leading-relaxed">{progress.diagnosis.message}</p>
          <p className="text-[12px] text-edn-primary font-semibold flex items-start gap-1"><ArrowRight className="h-3.5 w-3.5 shrink-0 mt-0.5" />{progress.diagnosis.nextAdjustment}</p>
          {Array.isArray(progress.projection) && progress.projection.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
              {progress.projection.map((p: any) => (
                <div key={p.day} className="rounded-lg bg-black/30 border border-white/[0.06] p-2 text-center">
                  <p className="text-xs text-zinc-500">em {p.day} dias</p>
                  <p className="text-sm font-black italic text-zinc-100">{p.weightKg} kg</p>
                  {p.bfPct != null && <p className="text-xs text-edn-primary">gordura {p.bfPct}%</p>}
                  {p.leanKg != null && <p className="text-xs text-edn-success-soft">massa magra {p.leanKg} kg</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(!wave6 || showDetails) && timeline.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm font-bold text-zinc-100 mb-2 flex items-center gap-1.5"><Activity className="h-4 w-4 text-edn-success-soft" />Linha do tempo</p>
          <div className="space-y-2">
            {timeline.map((t) => (
              <div key={t.id} className="flex items-start gap-2">
                <span className="text-[10px] text-zinc-500 shrink-0 mt-0.5">{new Date(t.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
                <div className="min-w-0">
                  <p className="text-[12px] text-zinc-200">{t.title}</p>
                  {t.detail && <p className="text-[10px] text-zinc-500">{t.detail}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!wave6 && <div className="mb-3 space-y-2"><SafetyStatusCard /><TwinScenariosCard /></div>}

      {(!wave6 || showDetails) && <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-zinc-900 border border-zinc-800 w-full flex-nowrap overflow-x-auto [scrollbar-width:none]">
          <TabsTrigger value="bioimpedancia">Bioimpedância</TabsTrigger>
          <TabsTrigger value="peso">Peso</TabsTrigger>
          <TabsTrigger value="volume">Volume</TabsTrigger>
          <TabsTrigger value="medidas">Medidas</TabsTrigger>
          <TabsTrigger value="performance" className="gap-1.5"><Dumbbell className="h-3.5 w-3.5" />Performance</TabsTrigger>
          <TabsTrigger value="relatorio" className="gap-1.5"><FileText className="h-3.5 w-3.5" />Relatório</TabsTrigger>
          <TabsTrigger value="inteligencia" className="gap-1.5"><Sparkles className="h-3.5 w-3.5" />Inteligência</TabsTrigger>
          <TabsTrigger value="projecoes" className="gap-1.5"><Target className="h-3.5 w-3.5" />Projeções</TabsTrigger>
        </TabsList>

        {/* ── Inteligência tab (Fases 1-3) ─────────────────── */}
        <TabsContent value="inteligencia" className="mt-4 space-y-4">
          {wave6 && <EvolutionIntelligencePanel />}
          <EvolutionIntelligenceTab />
        </TabsContent>

        {/* ── Bioimpedância tab ────────────────────────────── */}
        <TabsContent value="bioimpedancia" className="mt-4 space-y-4">
          {latestBio ? (
            <>
              {/* Latest measurement card */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                <div className="flex flex-wrap items-end gap-3 mb-4">
                  <div className="space-y-1 w-full min-w-0 sm:w-auto">
                    <Label htmlFor="bio-a" className="text-[11px] text-zinc-500">Avaliação</Label>
                    <select id="bio-a" value={bioA} onChange={(e) => setBioA(Number(e.target.value))} className="h-10 w-full max-w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100 sm:w-auto">
                      {bioList.map((b: any, i: number) => <option key={b.id ?? i} value={i}>{format(parseISO(b.measured_at), 'dd/MM/yyyy')} · {b.source ?? 'Bioimpedância'}</option>)}
                    </select>
                  </div>
                  {bioList.length > 1 && (
                    <div className="space-y-1 w-full min-w-0 sm:w-auto">
                      <Label htmlFor="bio-b" className="text-[11px] text-zinc-500">Comparar com</Label>
                      <select id="bio-b" value={bioB} onChange={(e) => setBioB(Number(e.target.value))} className="h-10 w-full max-w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100 sm:w-auto">
                        <option value={-1}>Sem comparação</option>
                        {bioList.map((b: any, i: number) => i !== bioA && <option key={b.id ?? i} value={i}>{format(parseISO(b.measured_at), 'dd/MM/yyyy')} · {b.source ?? 'Bioimpedância'}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                {bioDeviceDiffers && <p className="mb-3 rounded-lg border border-edn-warning/30 bg-edn-warning/5 px-3 py-2 text-xs text-edn-warning" role="note">Aparelhos diferentes ({latestBio.source} × {prevBio?.source}): a comparação é menos confiável.</p>}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { label: 'Peso', value: latestBio.weight_kg ? `${latestBio.weight_kg} kg` : null, icon: <Scale className="h-3.5 w-3.5" />, color: 'text-zinc-100', badge: null, delta: delta(latestBio.weight_kg, prevBio?.weight_kg, 'kg', true) },
                    { label: 'IMC', value: latestBio.bmi ? `${latestBio.bmi}` : null, icon: <Activity className="h-3.5 w-3.5" />, color: 'text-zinc-100', delta: delta(latestBio.bmi, prevBio?.bmi, '', true), badge: latestBio.bmi !== null ? (() => { const b = latestBio.bmi!; return b < 25 ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-500/15 text-green-400">Meta atingida</span> : <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-yellow-500/15 text-yellow-400">Meta: &lt; 25</span>; })() : null },
                    { label: 'Gordura Corporal', value: latestBio.body_fat_pct ? `${latestBio.body_fat_pct}%` : null, icon: <TrendingUp className="h-3.5 w-3.5" />, color: 'text-edn-primary', delta: delta(latestBio.body_fat_pct, prevBio?.body_fat_pct, '%', true), badge: statusBadge(latestBio.body_fat_pct, { ok: 20, warn: 25 }, ['Normal', 'Alta', 'Muito alta']) },
                    { label: 'Músculo', value: latestBio.skeletal_muscle_mass_kg ? `${latestBio.skeletal_muscle_mass_kg} kg` : null, icon: <Dumbbell className="h-3.5 w-3.5" />, color: 'text-edn-success', badge: null, delta: delta(latestBio.skeletal_muscle_mass_kg, prevBio?.skeletal_muscle_mass_kg, 'kg') },
                    { label: 'Água Corporal', value: latestBio.water_pct ? `${latestBio.water_pct}%` : null, icon: <Droplets className="h-3.5 w-3.5" />, color: 'text-zinc-100', delta: delta(latestBio.water_pct, prevBio?.water_pct, '%'), badge: statusBadge(latestBio.water_pct, { ok: 50, warn: 45 }, ['Normal', 'Baixa', 'Muito baixa'], true) },
                    { label: 'Metabolismo Basal', value: latestBio.basal_metabolic_rate_kcal ? `${latestBio.basal_metabolic_rate_kcal} kcal` : null, icon: <Flame className="h-3.5 w-3.5" />, color: 'text-zinc-100', badge: null, delta: delta(latestBio.basal_metabolic_rate_kcal, prevBio?.basal_metabolic_rate_kcal) },
                    { label: 'Gordura Visceral', value: latestBio.visceral_fat_level ? `Nível ${latestBio.visceral_fat_level}` : null, icon: <Heart className="h-3.5 w-3.5" />, color: 'text-zinc-100', delta: delta(latestBio.visceral_fat_level, prevBio?.visceral_fat_level, '', true), badge: statusBadge(latestBio.visceral_fat_level, { ok: 9, warn: 14 }, ['Normal', 'Alta', 'Muito alta']) },
                    { label: 'Massa Óssea', value: latestBio.bone_mass_kg ? `${latestBio.bone_mass_kg} kg` : null, icon: <Activity className="h-3.5 w-3.5" />, color: 'text-zinc-100', badge: null, delta: delta(latestBio.bone_mass_kg, prevBio?.bone_mass_kg, 'kg') },
                    { label: 'Proteína corporal', value: latestBio.protein_pct ? `${latestBio.protein_pct}%` : null, icon: <Activity className="h-3.5 w-3.5" />, color: 'text-edn-success', delta: delta(latestBio.protein_pct, prevBio?.protein_pct, '%'), badge: latestBio.protein_pct !== null ? (latestBio.protein_pct < 18 ? <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-500/15 text-orange-400">Aumentar proteína</span> : <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-500/15 text-green-400">Normal</span>) : null },
                  ].filter((item) => item.value !== null).map((item: { label: string; value: string | null; icon: React.ReactNode; color: string; badge: React.ReactNode | null; delta?: React.ReactNode | null }) => (
                    <div key={item.label} className="rounded-xl border border-white/[0.07] bg-[#0D1520] p-3 text-center">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500 mb-1">{item.label}</p>
                      <p className={cn("text-2xl font-black leading-none", item.color)}>{String(item.value).replace(/ ?(kg|kcal|%|Nível ?)/g, '')}</p>
                      <p className="text-[10px] text-zinc-500 mt-1">{(String(item.value).match(/kg|kcal|%/) ?? ['' + (item.label === 'Gordura Visceral' ? 'nível' : '')])[0]}</p>
                      {(item.delta ?? item.badge) && <div className="mt-1.5 flex justify-center">{item.delta ?? item.badge}</div>}
                    </div>
                  ))}
                </div>
              </div>

              {/* History */}
              {bioList.length > 1 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
                  <div className="px-4 py-3 border-b border-zinc-800">
                    <h3 className="text-sm font-semibold text-zinc-300">Histórico</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800">
                          {['Data', 'Peso', 'Gordura%', 'Músculo', 'Água%', 'Visceral', ''].map((h) => (
                            <th key={h || 'acoes'} className="relative text-left px-3 py-2.5 text-zinc-500 font-medium whitespace-nowrap">{h || <span className="sr-only">Ações</span>}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {bioList.map((b) => (
                          <tr key={b.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors">
                            <td className="px-3 py-2.5 text-zinc-300 whitespace-nowrap">{format(parseISO(b.measured_at), 'dd/MM/yy')}</td>
                            <td className="px-3 py-2.5 text-zinc-100">{b.weight_kg ? `${b.weight_kg}kg` : '—'}</td>
                            <td className="px-3 py-2.5 text-orange-400">{b.body_fat_pct ? `${b.body_fat_pct}%` : '—'}</td>
                            <td className="px-3 py-2.5 text-green-400">{b.skeletal_muscle_mass_kg ? `${b.skeletal_muscle_mass_kg}kg` : '—'}</td>
                            <td className="px-3 py-2.5 text-cyan-400">{b.water_pct ? `${b.water_pct}%` : '—'}</td>
                            <td className="px-3 py-2.5 text-pink-400">{b.visceral_fat_level ?? '—'}</td>
                            <td className="px-1 py-1"><button type="button" onClick={() => deleteBio(b.id, b.measured_at)} aria-label={`Excluir avaliação de ${format(parseISO(b.measured_at), 'dd/MM/yyyy')}`} className="p-2 text-zinc-500 hover:text-edn-danger"><span aria-hidden="true">✕</span></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Evolution charts */}
              {bioChartData.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-6">
                  <h3 className="text-sm font-semibold text-zinc-300">Evolução</h3>
                  <div>
                    {(() => { const g = seriesTrend(bioChartData, 'gordura'); const mm = seriesTrend(bioChartData, 'musculo'); return (
                      <ChartQA question="Minha composição está melhorando?" answer={
                        (mm.deltaPct != null || g.deltaPct != null)
                          ? `${mm.dir === 'up' ? 'Músculo subindo' : mm.dir === 'down' ? 'Músculo caindo' : 'Músculo estável'}${g.deltaPct != null ? ` e gordura ${g.dir === 'down' ? 'caindo' : g.dir === 'up' ? 'subindo' : 'estável'}` : ''} no período — ${mm.dir === 'up' && g.dir !== 'up' ? 'recomposição positiva.' : g.dir === 'down' ? 'boa direção.' : 'acompanhe as próximas medições.'}`
                          : 'Registre mais medições para ver a tendência.'
                      } />
                    ); })()}
                    <p className="text-xs text-zinc-500 mb-2">Gordura (%) e Músculo (kg)</p>
                    <div role="img" aria-label="Gráfico de linhas: gordura corporal em % (verde-claro) e músculo esquelético em kg (verde-água) por avaliação de bioimpedância"><ResponsiveContainer width="100%" height={200}>
                      <LineChart data={bioChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                        <XAxis dataKey="date" tick={{ fill: '#607D8B', fontSize: 11 }} />
                        <YAxis tick={{ fill: '#607D8B', fontSize: 11 }} domain={['auto', 'auto']} />
                        <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', color: '#F0F4F6', fontSize: 12 }} />
                        <Line type="monotone" dataKey="gordura" name="Gordura%" stroke="#C8FA75" strokeWidth={2} dot={{ r: 3, fill: '#C8FA75' }} connectNulls />
                        <Line type="monotone" dataKey="musculo" name="Músculo kg" stroke="#63D9C5" strokeWidth={2} dot={{ r: 3, fill: '#63D9C5' }} connectNulls />
                        {gorduraMeta !== null && (
                          <ReferenceLine y={gorduraMeta} stroke="#C8FA75" strokeDasharray="4 4" strokeOpacity={0.5} label={{ value: `Meta ${gorduraMeta?.toFixed(1)}%`, fill: '#C8FA75', fontSize: 10, position: 'insideTopRight' }} />
                        )}
                      </LineChart>
                    </ResponsiveContainer></div>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-500 mb-2">Peso (kg)</p>
                    <div role="img" aria-label="Gráfico de linhas: peso em kg por avaliação de bioimpedância"><ResponsiveContainer width="100%" height={160}>
                      <LineChart data={bioChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                        <XAxis dataKey="date" tick={{ fill: '#607D8B', fontSize: 11 }} />
                        <YAxis tick={{ fill: '#607D8B', fontSize: 11 }} domain={['auto', 'auto']} />
                        <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', color: '#F0F4F6', fontSize: 12 }} />
                        <Line type="monotone" dataKey="peso" name="Peso kg" stroke="#C8FA75" strokeWidth={2} dot={{ r: 3, fill: '#C8FA75' }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer></div>
                  </div>
                </div>
              )}

              {/* Nutrition Score histórico */}
              {scoreHist && scoreHist.series.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-zinc-300">Nutrition Score</h3>
                    <span className="text-[10px] bg-edn-success/20 text-edn-success-soft px-2 py-0.5 rounded-full font-bold capitalize">{scoreHist.phase}</span>
                  </div>
                  {(() => { const t = seriesTrend(scoreHist.series as any, 'score'); return (
                    <ChartQA question="Minha aderência à nutrição está melhorando?" answer={t.dir === 'up' ? 'Score subindo — aderência em melhora.' : t.dir === 'down' ? 'Score caindo — atenção à consistência.' : 'Score estável nas últimas semanas.'} />
                  ); })()}
                  <div className="grid grid-cols-3 gap-2">
                    {([['14 dias', scoreHist.windows.d14], ['30 dias', scoreHist.windows.d30], ['60 dias', scoreHist.windows.d60]] as const).map(([label, w]) => (
                      <div key={label} className="rounded-lg bg-black/30 border border-white/[0.06] p-2 text-center">
                        <p className="text-[10px] text-zinc-500">{label}</p>
                        <p className="text-xl font-black italic text-edn-success leading-tight">{w.score}</p>
                        <p className="text-[10px] text-zinc-400">{w.label}</p>
                      </div>
                    ))}
                  </div>
                  <div role="img" aria-label="Gráfico de linhas: histórico da nota geral por avaliação"><ResponsiveContainer width="100%" height={170}>
                    <LineChart data={scoreHist.series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                      <XAxis dataKey="week" tick={{ fill: '#607D8B', fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#607D8B', fontSize: 11 }} />
                      <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', color: '#F0F4F6', fontSize: 12 }} />
                      <ReferenceLine y={60} stroke="#63D9C5" strokeDasharray="4 4" strokeOpacity={0.4} label={{ value: 'Bom', fill: '#63D9C5', fontSize: 10, position: 'insideTopRight' }} />
                      <Line type="monotone" dataKey="score" name="Score" stroke="#63D9C5" strokeWidth={2} dot={{ r: 3, fill: '#63D9C5' }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer></div>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-12 text-center">
              <Activity className="h-10 w-10 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-zinc-300 mb-1">Nenhuma bioimpedância registrada</p>
              <p className="text-xs text-zinc-500 mb-4">Registre os dados do Zepp Life, InBody ou qualquer balança de bioimpedância</p>
              <Button size="sm" onClick={() => setShowBioDialog(true)} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Registrar agora
              </Button>
            </div>
          )}
        </TabsContent>

        {/* Peso tab */}
        <TabsContent value="peso" className="mt-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="font-semibold text-zinc-100 mb-1">Evolução do Peso (kg)</h3>
            {weightData.length >= 2 && (() => { const t = seriesTrend(weightData, 'peso'); return (
              <ChartQA question="Estou caminhando para minha meta de peso?" answer={t.deltaPct != null ? `${t.dir === 'down' ? 'Peso caindo' : t.dir === 'up' ? 'Peso subindo' : 'Peso estável'} ${t.deltaPct != null ? `(${t.deltaPct > 0 ? '+' : ''}${t.deltaPct}%)` : ''} no período registrado.` : 'Poucos dados ainda.'} />
            ); })()}
            {weightData.length < 2 ? (
              <p className="text-sm text-zinc-500 py-8 text-center">Registre pelo menos 2 medições para ver o gráfico</p>
            ) : (
              <div role="img" aria-label="Gráfico de linhas: evolução do peso em kg por data"><ResponsiveContainer width="100%" height={250}>
                <LineChart data={weightData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                  <XAxis dataKey="date" tick={{ fill: '#607D8B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#607D8B', fontSize: 11 }} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', color: '#F0F4F6', fontSize: 12 }} />
                  <Line type="monotone" dataKey="peso" stroke="#C8FA75" strokeWidth={2} dot={{ r: 3, fill: '#C8FA75' }} />
                </LineChart>
              </ResponsiveContainer></div>
            )}
          </div>
        </TabsContent>

        {/* Volume tab */}
        <TabsContent value="volume" className="mt-4 space-y-4">
          {volumeVerdicts.length > 0 && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="font-semibold text-zinc-100 mb-1">Volume inteligente (séries/semana)</h3>
              <p className="text-xs text-zinc-500 mb-3">Por grupo muscular · semana atual vs anterior</p>
              <div className="space-y-2">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {volumeVerdicts.map((v: any) => (
                  <div key={v.muscle} className={cn('rounded-lg border p-2.5',
                    v.status === 'excessivo' ? 'bg-edn-danger/10 border-edn-danger/30' :
                    v.status === 'abaixo' ? 'bg-edn-warning/10 border-edn-warning/30' :
                    v.status === 'alto' ? 'bg-edn-primary/10 border-edn-primary/25' : 'bg-edn-success/10 border-edn-success/25')}>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-zinc-100">{v.muscle}</span>
                      <span className="text-xs text-zinc-400">{v.setsThisWeek} séries{v.changePct != null ? ` · ${v.changePct > 0 ? '+' : ''}${v.changePct}%` : ''} · <span className="uppercase font-semibold">{v.status}</span></span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{v.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="font-semibold text-zinc-100 mb-1">Volume por Sessão (kg)</h3>
            {(() => { const t = seriesTrend(volumeData as any, 'volume'); return (
              <ChartQA question="Estou aumentando o volume de treino?" answer={t.dir === 'up' ? `Volume subindo (${t.deltaPct! > 0 ? '+' : ''}${t.deltaPct}%) — sobrecarga progressiva.` : t.dir === 'down' ? `Volume caindo (${t.deltaPct}%) — verifique recuperação ou consistência.` : 'Volume estável entre as sessões.'} />
            ); })()}
            {volumeData.length === 0 ? (
              <p className="text-sm text-zinc-500 py-8 text-center">Nenhuma sessão registrada ainda</p>
            ) : (
              <div role="img" aria-label="Gráfico de barras: volume de treino em kg por sessão"><ResponsiveContainer width="100%" height={250}>
                <BarChart data={volumeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                  <XAxis dataKey="date" tick={{ fill: '#607D8B', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#607D8B', fontSize: 11 }} />
                  <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', color: '#F0F4F6', fontSize: 12 }} />
                  <Bar dataKey="volume" fill="#C8FA75" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer></div>
            )}
          </div>
        </TabsContent>

        {/* Medidas tab */}
        <TabsContent value="medidas" className="mt-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
            {measurements.length === 0 ? (
              <p className="text-sm text-zinc-500 py-8 text-center">Nenhuma medida registrada ainda</p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm whitespace-nowrap">
                <thead>
                  <tr className="border-b border-zinc-800">
                    {['Data', 'Peso', 'BF%', 'Braço', 'Peito', 'Cintura', 'Coxa'].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-zinc-500 font-medium text-xs">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...measurements].reverse().slice(0, 20).map((m) => (
                    <tr key={m.id} className="border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors">
                      <td className="px-4 py-3 text-zinc-300">{format(parseISO(m.date), 'dd/MM/yy')}</td>
                      <td className="px-4 py-3 text-zinc-100">{m.weight_kg ? `${m.weight_kg}kg` : '—'}</td>
                      <td className="px-4 py-3 text-zinc-400">{m.body_fat_pct ? `${m.body_fat_pct}%` : '—'}</td>
                      <td className="px-4 py-3 text-zinc-400">{m.arm_cm ? `${m.arm_cm}cm` : '—'}</td>
                      <td className="px-4 py-3 text-zinc-400">{m.chest_cm ? `${m.chest_cm}cm` : '—'}</td>
                      <td className="px-4 py-3 text-zinc-400">{m.waist_cm ? `${m.waist_cm}cm` : '—'}</td>
                      <td className="px-4 py-3 text-zinc-400">{m.thigh_cm ? `${m.thigh_cm}cm` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </div>
        </TabsContent>
        {/* Relatorio Semanal tab */}
        <TabsContent value="performance" className="mt-4 space-y-4">
          {(() => {
            if (!perf) return <p className="text-sm text-zinc-500 py-8 text-center">Carregando…</p>;
            if (!perf.exercises?.length) return <p className="text-sm text-zinc-500 py-8 text-center">Sem histórico de treino suficiente ainda.</p>;
            const STATUS: Record<string,{l:string;c:string}> = { progressing:{l:'Evoluindo',c:'text-edn-success-soft'}, stable:{l:'Estável',c:'text-zinc-300'}, plateau:{l:'Platô',c:'text-[#F5D04C]'}, regressing:{l:'Regredindo',c:'text-edn-danger-soft'}, insufficient:{l:'Dados insuficientes',c:'text-zinc-500'} };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const sel = perf.exercises.find((e:any) => e.exerciseId === perfEx) ?? perf.exercises[0];
            const ev = sel.evolution;
            return (<>
              <div className="flex gap-2 flex-wrap">
                {[30,90,180,365].map(d => (
                  <button key={d} onClick={() => setPerfDays(d)} className={cn('text-[11px] px-2.5 py-1 rounded-full border', perfDays===d ? 'bg-edn-primary/15 border-edn-primary/40 text-edn-primary-soft' : 'border-zinc-700 text-zinc-400')}>{d>=365?'1 ano':d+' dias'}</button>
                ))}
              </div>
              <select value={sel.exerciseId} onChange={e => setPerfEx(e.target.value)} aria-label="Exercício" className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100">
                {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                {perf.exercises.map((e:any) => <option key={e.exerciseId} value={e.exerciseId}>{e.name}</option>)}
              </select>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <ExerciseDemo exercise={{ id: sel.exerciseId, name: sel.name }} media={motion.map.get(sel.exerciseId) ?? []} variant="thumb" onOpen={() => setDemo({ id: sel.exerciseId, name: sel.name })} />
                    <p className="truncate text-base font-extrabold italic text-zinc-100">{sel.name}</p>
                  </span>
                  <span className={cn('text-[11px] font-bold', STATUS[ev.status].c)}>{STATUS[ev.status].l}</span>
                </div>
                {ev.current && ev.past ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Top Set atual</p><p className="text-sm font-bold text-zinc-100">{ev.current.topSetKg}kg × {ev.current.topReps}</p></div>
                    <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Há {ev.periodDays} dias</p><p className="text-sm font-bold text-zinc-400">{ev.past.topSetKg}kg × {ev.past.topReps}</p></div>
                    {ev.topSetTrendPct != null && <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Progressão de carga</p><p className={cn('text-sm font-black italic', ev.topSetTrendPct>=0?'text-edn-success-soft':'text-edn-danger-soft')}>{ev.topSetTrendPct>0?'+':''}{ev.topSetTrendPct}%</p></div>}
                    {ev.volumeTrendPct != null && <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5"><p className="text-[10px] text-zinc-500">Volume</p><p className={cn('text-sm font-black italic', ev.volumeTrendPct>=0?'text-edn-success-soft':'text-edn-danger-soft')}>{ev.volumeTrendPct>0?'+':''}{ev.volumeTrendPct}%</p></div>}
                  </div>
                ) : <p className="text-[12px] text-zinc-500">Registre mais sessões deste exercício para a análise.</p>}
              </div>
              {/* Evolução por grupo muscular */}
              {perf.muscles?.length > 0 && (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <p className="text-sm font-bold text-zinc-100 mb-2">Por grupo muscular</p>
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                    {perf.muscles.map((m:any) => (
                      <div key={m.muscle} className={cn('rounded-lg border p-2.5', m.status==='atencao'?'bg-edn-danger/10 border-edn-danger/30':m.status==='boa_evolucao'?'bg-edn-success/10 border-edn-success/25':'bg-black/25 border-white/[0.06]')}>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-zinc-100 capitalize">{m.muscle}</span>
                          <span className="text-[11px] text-zinc-400">{m.exercisesProgressing}/{m.exercisesTotal} evoluindo{m.avgLoadTrendPct!=null?` · carga ${m.avgLoadTrendPct>0?'+':''}${m.avgLoadTrendPct}%`:''}</span>
                        </div>
                        {m.weakPointSignal && <p className="text-[11px] text-edn-danger-soft mt-0.5"><span aria-hidden="true">⚠</span> Possível ponto fraco — progressão baixa e maioria estagnada.</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>);
          })()}
        </TabsContent>

        <TabsContent value="relatorio" className="mt-4 space-y-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-edn-primary/20">
                <Sparkles className="h-5 w-5 text-edn-primary" />
              </div>
              <div>
                <p className="font-semibold text-zinc-100">Relatorio Semanal IA</p>
                <p className="text-xs text-zinc-500">Analise tecnica dos ultimos 7 dias com sugestoes EDN</p>
              </div>
            </div>
            <button
              onClick={generateReport}
              disabled={reportLoading}
              className="w-full py-3 rounded-xl bg-edn-primary hover:bg-edn-primary disabled:opacity-60 text-edn-on-primary font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              {reportLoading ? (
                <><RefreshCw className="h-4 w-4 animate-spin" /> Gerando relatorio...</>
              ) : (
                <><Sparkles className="h-4 w-4" /> {report ? 'Regenerar relatorio' : 'Gerar relatorio da semana'}</>
              )}
            </button>
            {reportGeneratedAt && (
              <p className="text-[10px] text-zinc-600 text-center mt-2">
                Gerado em {new Date(reportGeneratedAt).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>

          {report && (
            <>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: 'Sessoes', value: report.sessions_count, icon: <Dumbbell className="h-4 w-4" />, color: 'text-edn-primary' },
                  { label: 'Volume', value: report.total_volume_kg > 0 ? report.total_volume_kg + 'kg' : '—', icon: <BarChart2 className="h-4 w-4" />, color: 'text-green-400' },
                  { label: 'Cardio', value: report.total_cardio_km > 0 ? report.total_cardio_km + 'km' : '—', icon: <Activity className="h-4 w-4" />, color: 'text-orange-400' },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-center">
                    <div className={cn('flex justify-center mb-1', s.color)}>{s.icon}</div>
                    <p className="text-lg font-bold text-zinc-100">{s.value}</p>
                    <p className="text-[10px] text-zinc-500">{s.label}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-edn-primary/30 bg-edn-primary/10 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="h-4 w-4 text-edn-primary shrink-0" />
                  <p className="text-xs font-semibold text-edn-primary-soft uppercase tracking-wide">{report.period}</p>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed">{report.summary}</p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide mb-2">Avaliacao de Volume</p>
                <p className="text-sm text-zinc-300 leading-relaxed">{report.volume_assessment}</p>
                {report.muscle_groups_trained.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {report.muscle_groups_trained.map((mg: string) => (
                      <span key={mg} className="text-[11px] bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded-full">{mg}</span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Progressao</p>
                {report.progression.positive.map((item: string, i: number) => (
                  <div key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-400 shrink-0 mt-0.5" />
                    <p className="text-sm text-zinc-300">{item}</p>
                  </div>
                ))}
                {report.progression.to_improve.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                    {report.progression.to_improve.map((item: string, i: number) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertCircle className="h-4 w-4 text-yellow-400 shrink-0 mt-0.5" />
                        <p className="text-sm text-zinc-300">{item}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Sugestões de evolução</p>
                {(report.suggestions ?? []).map((s: any, i: number) => {
                  const ps = s.priority === 'alta' ? 'border-red-500/40 bg-red-500/5' : s.priority === 'media' ? 'border-yellow-500/40 bg-yellow-500/5' : 'border-edn-primary/40 bg-edn-primary/5';
                  const pb = s.priority === 'alta' ? 'text-red-400 bg-red-500/10' : s.priority === 'media' ? 'text-yellow-400 bg-yellow-500/10' : 'text-edn-primary bg-edn-primary/10';
                  return (
                    <div key={i} className={cn('rounded-xl border p-4', ps)}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide', pb)}>{s.priority}</span>
                        <span className="text-[10px] text-zinc-500 uppercase tracking-wide">{s.category}</span>
                      </div>
                      <p className="text-sm font-semibold text-zinc-100 mb-1">{s.title}</p>
                      <p className="text-xs text-zinc-400 leading-relaxed">{s.description}</p>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-xl border border-green-600/30 bg-green-600/10 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <ArrowRight className="h-4 w-4 text-green-400 shrink-0" />
                  <p className="text-xs font-semibold text-green-300 uppercase tracking-wide">Foco da Proxima Semana</p>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed">{report.next_week_focus}</p>
              </div>

              <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
                  <p className="text-xs font-semibold text-purple-400 uppercase tracking-wide">Dica do Coach EDN</p>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed italic">&ldquo;{report.edn_tip}&rdquo;</p>
              </div>
            </>
          )}

          {!report && !reportLoading && (
            <div className="rounded-xl border border-dashed border-zinc-700 p-10 text-center">
              <FileText className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm text-zinc-400 mb-1">Nenhum relatorio gerado</p>
              <p className="text-xs text-zinc-600">O Coach EDN vai analisar todos os seus treinos, cardio e biometria da semana</p>
            </div>
          )}
        </TabsContent>

        <TabsContent value="projecoes" className="mt-4 space-y-4">
          {/* E-02: o Twin ("explorar cenários") e a comparação de cenários ficam juntos, no nível 3 */}
          {wave6 && <TwinScenariosCard />}
          <ProjecoesTab />
        </TabsContent>

      </Tabs>}

      {/* Dialog: Medidas Corporais */}
      <Dialog open={showMeasDialog} onOpenChange={setShowMeasDialog}>
        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100 max-w-md">
          <DialogHeader><DialogTitle>Registrar Medidas</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 pt-2">
            {[
              { key: 'weight_kg', label: 'Peso (kg)', placeholder: '75.0' },
              { key: 'body_fat_pct', label: 'Gordura (%)', placeholder: '15' },
              { key: 'arm_cm', label: 'Braço (cm)', placeholder: '38' },
              { key: 'chest_cm', label: 'Peito (cm)', placeholder: '100' },
              { key: 'waist_cm', label: 'Cintura (cm)', placeholder: '80' },
              { key: 'thigh_cm', label: 'Coxa (cm)', placeholder: '58' },
            ].map((field) => (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={`meas-${field.key}`} className="text-xs text-zinc-400">{field.label}</Label>
                <input id={`meas-${field.key}`} type="number" step="0.1" placeholder={field.placeholder}
                  value={measForm[field.key as keyof typeof measForm]}
                  onChange={(e) => setMeasForm((f) => ({ ...f, [field.key]: e.target.value }))}
                  className="flex h-9 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-edn-primary transition-colors"
                />
              </div>
            ))}
          </div>
          <Button className="w-full mt-2" onClick={saveMeasurement}>Salvar</Button>
        </DialogContent>
      </Dialog>

      {/* Dialog: Bioimpedância */}
      <Dialog open={showBioDialog} onOpenChange={setShowBioDialog}>
        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100 max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registrar Bioimpedância</DialogTitle>
            <p className="text-xs text-zinc-500 pt-1">Importe uma foto/PDF ou preencha manualmente</p>
          </DialogHeader>

          {/* Upload area */}
          <label className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 cursor-pointer transition-colors',
            isExtracting ? 'border-edn-primary/50 bg-zinc-950/20 cursor-wait' : 'border-zinc-700 hover:border-edn-primary/60 hover:bg-zinc-800/40'
          )}>
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              disabled={isExtracting}
              onChange={(e) => { if (e.target.files?.[0]) handleFileUpload(e.target.files[0]); }}
            />
            {isExtracting ? (
              <>
                <Loader2 className="h-6 w-6 text-edn-primary animate-spin" />
                <p className="text-xs text-edn-primary font-medium">Extraindo dados da imagem…</p>
              </>
            ) : (
              <>
                <Upload className="h-6 w-6 text-zinc-500" />
                <div className="text-center">
                  <p className="text-xs text-zinc-300 font-medium">Importar foto ou PDF</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">Print do Zepp Life, InBody, etc. — campos preenchidos automaticamente</p>
                </div>
              </>
            )}
          </label>
          {extractError && <p className="text-xs text-red-400 -mt-1">{extractError}</p>}

          <div className="space-y-1.5">
            <Label htmlFor="bio-date" className="text-xs text-zinc-400">Data da medição *</Label>
            <input id="bio-date" type="date" required max={localDateISO()} value={bioForm.measured_at ?? ''}
              onChange={(e) => { setBioDupAck(false); setBioForm((f) => ({ ...f, measured_at: e.target.value })); }}
              aria-describedby="bio-date-hint"
              className={cn('flex h-10 w-full rounded-lg border bg-zinc-900 px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-edn-primary', bioUncertain.includes('measured_at') ? 'border-edn-warning' : 'border-zinc-700')} />
            <p id="bio-date-hint" className={cn('text-[11px]', bioUncertain.includes('measured_at') ? 'text-edn-warning' : 'text-zinc-500')}>
              {bioUncertain.includes('measured_at') ? 'A data não apareceu no relatório — informe o dia em que você fez a medição.' : 'Use a data impressa no relatório. Uma avaliação antiga não vira o seu estado atual.'}
            </p>
          </div>
          {bioDupAck && <p className="text-xs text-edn-warning rounded-lg border border-edn-warning/30 bg-edn-warning/5 px-3 py-2" role="alert">Já existe uma avaliação nesta data com os mesmos valores. Salvar de novo mantém as duas.</p>}

          <div className="space-y-1.5">
            <Label htmlFor="bio-source" className="text-xs text-zinc-400">Dispositivo / App</Label>
            <input id="bio-source" type="text" placeholder="Zepp Life, InBody 270..."
              value={bioForm.source}
              onChange={(e) => setBioForm((f) => ({ ...f, source: e.target.value }))}
              className="flex h-9 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-edn-primary transition-colors"
            />
          </div>


          <div className="border-t border-zinc-800 pt-3">
            <p className="text-xs font-semibold text-zinc-400 mb-3 uppercase tracking-wide">Composição Corporal</p>
            <div className="grid grid-cols-2 gap-3">
              <NumInput label="Peso (kg)" field="weight_kg" placeholder="91.65" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('weight_kg')} invalid={bioOutOfRange.includes('weight_kg')} />
              <NumInput label="IMC" field="bmi" placeholder="30.2" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('bmi')} invalid={bioOutOfRange.includes('bmi')} />
              <NumInput label="Gordura Corporal (%)" field="body_fat_pct" placeholder="31.5" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('body_fat_pct')} invalid={bioOutOfRange.includes('body_fat_pct')} />
              <NumInput label="Músculo esquelético (kg)" field="skeletal_muscle_mass_kg" placeholder="59.56" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('skeletal_muscle_mass_kg')} invalid={bioOutOfRange.includes('skeletal_muscle_mass_kg')} />
              <NumInput label="Massa Magra (kg)" field="lean_mass_kg" placeholder="62.8" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('lean_mass_kg')} invalid={bioOutOfRange.includes('lean_mass_kg')} />
              <NumInput label="Massa de Gordura (kg)" field="fat_mass_kg" placeholder="28.8" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('fat_mass_kg')} invalid={bioOutOfRange.includes('fat_mass_kg')} />
              <NumInput label="Água Corporal (%)" field="water_pct" placeholder="48.8" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('water_pct')} invalid={bioOutOfRange.includes('water_pct')} />
              <NumInput label="Proteína (%)" field="protein_pct" placeholder="16.0" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('protein_pct')} invalid={bioOutOfRange.includes('protein_pct')} />
              <NumInput label="Massa Óssea (kg)" field="bone_mass_kg" placeholder="3.19" form={bioForm} setForm={setBioForm} uncertain={bioUncertain.includes('bone_mass_kg')} invalid={bioOutOfRange.includes('bone_mass_kg')} />
              <NumInput label="Gordura Visceral (1-20)" field="visceral_fat_level" placeholder="12" form={bioForm} setForm={setBioForm} step="1" uncertain={bioUncertain.includes('visceral_fat_level')} invalid={bioOutOfRange.includes('visceral_fat_level')} />
              <NumInput label="Metabolismo Basal (kcal)" field="basal_metabolic_rate_kcal" placeholder="1876" form={bioForm} setForm={setBioForm} step="1" uncertain={bioUncertain.includes('basal_metabolic_rate_kcal')} invalid={bioOutOfRange.includes('basal_metabolic_rate_kcal')} />
            </div>
          </div>

          {/* SF-03g: condições da medição — é o que permite dizer se duas leituras
              são comparáveis entre si. */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label htmlFor="bio-device" className="text-[11px] text-zinc-400">Aparelho</label>
              <input id="bio-device" value={bioForm.device_model} onChange={(e) => setBioForm(p => ({ ...p, device_model: e.target.value }))} placeholder="Ex.: Mi Body Scale 2"
                className="flex h-10 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-edn-primary" />
            </div>
            <div className="space-y-1">
              <label htmlFor="bio-time" className="text-[11px] text-zinc-400">Horário</label>
              <input id="bio-time" type="time" value={bioForm.measured_time} onChange={(e) => setBioForm(p => ({ ...p, measured_time: e.target.value }))}
                className="flex h-10 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-edn-primary" />
            </div>
            <div className="space-y-1 col-span-2">
              <span className="text-[11px] text-zinc-400">Estava em jejum?</span>
              <div className="flex gap-2">
                {[{ v: true, l: 'Sim' }, { v: false, l: 'Não' }].map(o => (
                  <button key={o.l} type="button" aria-pressed={bioFasted === o.v} onClick={() => setBioFasted(bioFasted === o.v ? null : o.v)}
                    className={cn('px-3 py-1.5 rounded-full text-xs font-semibold border', bioFasted === o.v ? 'border-edn-primary bg-edn-primary/15 text-edn-primary' : 'border-zinc-700 text-zinc-400')}>{o.l}</button>
                ))}
              </div>
              <p className="text-[11px] text-zinc-500">Jejum, horário e aparelho mudam a leitura de gordura e água. Sem eles, duas medições não são comparáveis.</p>
            </div>
          </div>

          {bioUncertain.length > 0 && (
            <label className="flex items-start gap-2 rounded-lg border border-edn-warning/40 bg-edn-warning/10 p-3 text-[12px] text-edn-warning">
              <input type="checkbox" checked={bioOcrReviewed} onChange={(e) => setBioOcrReviewed(e.target.checked)} className="mt-0.5" />
              <span>Revisei os {bioUncertain.length} campo(s) destacados — o relatório foi lido com incerteza nesses valores e eles entram como medição sua.</span>
            </label>
          )}

          <p className="text-[11px] text-zinc-500">Músculo esquelético é o músculo; massa magra inclui também água, órgãos e ossos — são medidas diferentes.</p>
          {bioInconsistencies.length > 0 && (
            <div className="rounded-lg border border-edn-warning/40 bg-edn-warning/10 p-3 text-[12px] text-edn-warning">
              <p className="font-medium">Os números não fecham entre si:</p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {bioInconsistencies.map((m) => <li key={m}>{m}</li>)}
              </ul>
              <p className="mt-1.5 text-zinc-400">Confira no relatório — um dígito trocado aqui desalinha meta, treino e evolução.</p>
            </div>
          )}
          <Button className="w-full mt-2" onClick={saveBioimpedance} disabled={bioSaving}>{bioSaving ? 'Salvando…' : bioDupAck ? 'Salvar mesmo assim' : 'Salvar Bioimpedância'}</Button>
        </DialogContent>
      </Dialog>

      {uxWave(2) && (
        <>
          <BottomSheet open={registerMenuOpen} onOpenChange={setRegisterMenuOpen} title="Registrar" description="O que você quer registrar?" size="sm">
            <div className="grid gap-2 pb-2">
              {[
                { label: 'Peso', sub: 'Só o número da balança · 3 toques', icon: <Scale className="h-5 w-5" aria-hidden="true" />, onClick: () => { setRegisterMenuOpen(false); setWeightSheetOpen(true); } },
                { label: 'Medidas', sub: 'Cintura, braço, coxa… e peso opcional', icon: <Activity className="h-5 w-5" aria-hidden="true" />, onClick: () => { setRegisterMenuOpen(false); setShowMeasDialog(true); } },
                { label: 'Bioimpedância', sub: 'Gordura, músculo, água — da balança de bio', icon: <Droplets className="h-5 w-5" aria-hidden="true" />, onClick: () => { setRegisterMenuOpen(false); setShowBioDialog(true); } },
              ].map((o) => (
                <button key={o.label} type="button" onClick={o.onClick} className="flex min-h-[56px] items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 text-left hover:border-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary">
                  <span className="text-edn-primary">{o.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-zinc-100">{o.label}</span>
                    <span className="block text-xs text-zinc-400">{o.sub}</span>
                  </span>
                </button>
              ))}
            </div>
          </BottomSheet>
          <WeightSheet open={weightSheetOpen} onOpenChange={setWeightSheetOpen} onSaved={() => { load(); }} />
        </>
      )}
      <ExerciseDemoSheet open={!!demo} onOpenChange={(o) => { if (!o) setDemo(null); }} exercise={demo} media={demo ? motion.map.get(demo.id) ?? [] : undefined} />
    </div>
  );
}
