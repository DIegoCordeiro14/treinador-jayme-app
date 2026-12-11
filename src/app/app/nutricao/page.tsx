'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  Utensils, Apple, Zap, Droplets, Clock, CheckCircle2, Sparkles,
  RefreshCw, ChevronDown, ChevronUp, TrendingUp, TrendingDown,
  AlertTriangle, Target, Scale, Activity, BarChart2, Plus, X,
  Flame, Info, ArrowRight, Award, Brain, Heart, ChevronRight, SlidersHorizontal, Wrench,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils'; 
import { toast } from 'sonner';
import { logWeight as logWeightShared } from '@/lib/weight/log-weight';
import dynamic from 'next/dynamic';
import { uxWave } from '@/lib/ux-flags';
const WeightSheet = dynamic(() => import('@/components/edn/weight-sheet').then((m) => m.WeightSheet), { ssr: false });
import { analyzeWeight } from '@/lib/edn/weight-intelligence';
import { autoSync, isNativeShell } from '@/lib/integrations/wearable-hub';
import { flushQueue } from '@/lib/offline-queue';
import { MealLogger } from '@/components/edn/meal-logger';
import { TodayMeals } from '@/components/edn/today-meals';
import { MyUtensils } from '@/components/edn/my-utensils';
import { MyRecipes } from '@/components/edn/my-recipes';
import { PortionCorrectionsCard } from '@/components/edn/portion-corrections-card';
import { MealHistory } from '@/components/edn/meal-history';
import { FoodConsistencyCard } from '@/components/edn/food-consistency-card';
import { MetabolicCalibrationCard } from '@/components/edn/metabolic-calibration-card';
import { NutritionDecisionCard } from '@/components/edn/nutrition-decision-card';
import { PendingTargetBanner, type PendingTargets } from '@/components/nutrition/pending-target-banner';
import { TargetMenuSheet } from '@/components/nutrition/target-menu-sheet';
import { MODE_LABEL, SET_BY_LABEL, type TargetMode, type TargetSetBy } from '@/lib/nutrition/target-policy';
import { format, subDays, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { localDateISO } from '@/lib/ui/local-date';
import { getJSON, invalidateJSON } from '@/lib/ui/fetch-cache';

// ── Types ─────────────────────────────────────────────────────────────────────
interface NutritionPlan {
  strategy: string; daily_calories: string;
  protein_g_per_kg: number; carbs_pct: number; fat_pct: number;
  pre_workout: string; post_workout: string; rest_day_strategy: string;
  meals?: Array<{ name: string; time: string; calories_pct: number; focus: string; example: string }>;
  key_tips: string[];
}

interface CoachAnalysis {
  status: 'otimo' | 'bom' | 'atencao' | 'critico';
  headline: string; summary: string;
  sport_agent?: string;
  analysis?: string; interpretation?: string; strategy?: string; action?: string;
  calorie_recommendation: { tdee: number; target: number; surplus_deficit: number; rationale: string };
  macro_targets: { protein_g: number; carbs_g: number; fat_g: number; protein_per_kg: number };
  carb_cycling: { heavy_training: number; light_training: number; rest_day: number; rationale: string };
  alerts: Array<{ type: 'warning' | 'info' | 'danger'; message: string }>;
  plateau_detected: boolean; plateau_reason: string | null;
  weight_projection: { in_30d: number; in_60d: number; in_90d: number };
  nutrient_timing: { pre_workout: string; post_workout: string; rest_day: string; before_bed: string };
  priority_action: string;
  edn_principle: string;
}

interface SmartMacros { tdee: number; target_calories: number; protein_g: number; carbs_g: number; fat_g: number; }

interface WeightLog { id: string; log_date: string; weight_kg: number; body_fat_pct: number | null; }

// ── Helpers ───────────────────────────────────────────────────────────────────
function MacroRing({ pct, color, label, value, labelColor }: { pct: number; color: string; label: string; value?: string; labelColor?: string }) {
  const r = 28; const circ = 2 * Math.PI * r; const dash = Math.min(pct / 100, 1) * circ;
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-16 h-16">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r={r} fill="none" stroke="#2A3B4C" strokeWidth="6" />
          <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="6"
            strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" className={color} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-zinc-100">{pct}%</span>
      </div>
      <span className={`text-[11px] font-bold ${labelColor ?? "text-zinc-400"}`}>{label}</span>
      {value && <span className="text-[10px] text-zinc-500">{value}</span>}
    </div>
  );
}

const STATUS_CONFIG = {
  otimo: { color: 'text-green-400', bg: 'bg-green-400/10 border-green-400/20', icon: <CheckCircle2 className="h-4 w-4" /> },
  bom: { color: 'text-edn-primary', bg: 'bg-edn-primary/10 border-edn-primary/20', icon: <Info className="h-4 w-4" /> },
  atencao: { color: 'text-yellow-400', bg: 'bg-yellow-400/10 border-yellow-400/20', icon: <AlertTriangle className="h-4 w-4" /> },
  critico: { color: 'text-red-400', bg: 'bg-red-400/10 border-red-400/20', icon: <AlertTriangle className="h-4 w-4" /> },
};

// ── Component ─────────────────────────────────────────────────────────────────
export default function NutricaoPage() {
  const supabase = createClient();
  const [plan, setPlan] = useState<NutritionPlan | null>(null);
  const [activeGoal, setActiveGoal] = useState('');
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [coachData, setCoachData] = useState<{ analysis: CoachAnalysis; smart_macros: SmartMacros; current_weight: number | null; target_weight: number | null; weight_trend: number | null; bio: any } | null>(null);
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [bioWeights, setBioWeights] = useState<any[]>([]);
  const [metaWeight, setMetaWeight] = useState<number | null>(null);
  const [gender, setGender] = useState<string | null>(null);
  const [showMeals, setShowMeals] = useState(true);
  const [showWeightModal, setShowWeightModal] = useState(false);
  // Onda 2: a folha única "Registrar peso" substitui o modal local quando a flag está ligada.
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);
  const openWeight = () => (uxWave(2) ? setWeightSheetOpen(true) : setShowWeightModal(true));
  const [weightForm, setWeightForm] = useState({ weight_kg: '', body_fat_pct: '' });
  const [savingWeight, setSavingWeight] = useState(false);
  const [showMealModal, setShowMealModal] = useState(false);
  const [showLogger, setShowLogger] = useState(false);
  const [mealsKey, setMealsKey] = useState(0);
  const [consumedToday, setConsumedToday] = useState<{ kcal: number; p: number; c: number; f: number } | null>(null);
  const loadConsumedToday = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const today = localDateISO(); // dia local (o mesmo que o registro de refeição grava)
    const { data } = await supabase.from('food_logs').select('calories_kcal, protein_g, carbs_g, fat_g').eq('user_id', user.id).eq('log_date', today);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = (data ?? []) as any[];
    if (!rows.length) { setConsumedToday(null); return; }
    setConsumedToday({ kcal: Math.round(rows.reduce((a,r)=>a+(r.calories_kcal??0),0)), p: Math.round(rows.reduce((a,r)=>a+(r.protein_g??0),0)), c: Math.round(rows.reduce((a,r)=>a+(r.carbs_g??0),0)), f: Math.round(rows.reduce((a,r)=>a+(r.fat_g??0),0)) });
  }, [supabase]);
  const [savingMeal, setSavingMeal] = useState(false);
  const [mealForm, setMealForm] = useState({ name: '', time: '', calories_pct: '', focus: '', example: '' });
  const [activeTab, setActiveTab] = useState('coach');

  // ── Plano Nutricional EDN (card unificado) ──
  const [autoNutri, setAutoNutri] = useState<{
    tmbKcal: number; tdeeKcal: number; activityFactor: number; targetKcal: number;
    goalAdjustmentKcal: number; proteinG: number; proteinGPerKg: number; carbsG: number;
    fatG: number; waterMl: number; source: string; explanation: string[];
    phase?: string; phaseLabel?: string; phaseReason?: string; whyThisPlan?: string[];
    dayTypes?: { kind: string; label: string; kcal: number; carbsG: number; proteinG: number; fatG: number; note: string }[];
    trainingAlignment?: string | null;
  } | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [nutriScore, setNutriScore] = useState<{ score: number; label: string; breakdown: { label: string; points: number; max: number }[] } | null>(null);
  const [nutriSignals, setNutriSignals] = useState<{ level: string; title: string; message: string }[]>([]);
  const [nutriConfidence, setNutriConfidence] = useState<{ score: number; level: 'high'|'moderate'|'low'; recommendations: string[] } | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [nutriDecision, setNutriDecision] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [nutriStateObj, setNutriStateObj] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [nutriCondition, setNutriCondition] = useState<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [intel, setIntel] = useState<any>(null);
  const [decisions, setDecisions] = useState<{ id: string; decided_at: string; change_applied: string; reason: string | null; result: string | null }[]>([]);
  const [showWhy, setShowWhy] = useState(false);
  const [showSim, setShowSim] = useState(false);
  // ── UX Evolution · Onda 5: proposta de meta, política (auto/manual/pausada), origem do peso ──
  const wave5 = uxWave(5);
  const [pendingTargets, setPendingTargets] = useState<PendingTargets | null>(null);
  const [targetPolicy, setTargetPolicy] = useState<{ mode: TargetMode; setBy: TargetSetBy | null; setAt: string | null; note: string | null; hasPolicyColumns?: boolean } | null>(null);
  const [weightMeta, setWeightMeta] = useState<{ kg: number | null; source: string | null; measuredAt: string | null; needsConfirmation: boolean; note: string | null } | null>(null);
  const [bioInfo, setBioInfo] = useState<{ usable: boolean; note: string | null } | null>(null);
  const [calculatedKcal, setCalculatedKcal] = useState<number | null>(null);
  const [targetMenuOpen, setTargetMenuOpen] = useState(false);
  const WEIGHT_SRC_PT: Record<string, string> = { manual: 'registro manual', evolution: 'registro manual', bioimpedance: 'balança de bioimpedância', wearable: 'relógio', health_connect: 'Health Connect', profile: 'perfil (sem pesagem)', coach_action: 'Coach', import: 'importação' };
  const [raceDate, setRaceDate] = useState('');
  const [raceName, setRaceName] = useState('');
  const [savingRace, setSavingRace] = useState(false);
  async function saveRace(overrideDate?: string, overrideName?: string) {
    const dateVal = overrideDate !== undefined ? overrideDate : raceDate;
    const nameVal = overrideName !== undefined ? overrideName : raceName;
    setSavingRace(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingRace(false); return; }
    const { error } = await supabase.from('profiles').update({
      target_race_date: dateVal || null,
      target_race_name: nameVal || null,
    }).eq('id', user.id);
    setSavingRace(false);
    if (error) { toast.error('Erro ao salvar prova'); return; }
    toast.success(dateVal ? 'Prova salva — modo endurance ativado.' : 'Prova removida.');
    loadAutopilot();
  }
  const loadAutopilot = useCallback(() => {
    return getJSON('/api/autopilot').then(d => {
      setAutoNutri(d?.nutrition ?? null);
      setNutriScore(d?.nutritionScore ?? null);
      setNutriSignals(d?.nutritionSignals ?? []);
      setNutriConfidence(d?.nutritionConfidence ?? null);
      setNutriDecision(d?.decision ?? null);
      setNutriStateObj(d?.nutritionState ?? null);
      setNutriCondition(d?.conditionAdjustment ?? null);
      setIntel(d?.intelligence ?? null);
      setPendingTargets(d?.pendingTargets ?? null);
      setTargetPolicy(d?.targetPolicy ?? null);
      setWeightMeta({ kg: d?.weightKg ?? null, source: d?.weightSource ?? null, measuredAt: d?.weightMeasuredAt ?? null, needsConfirmation: !!d?.weightNeedsConfirmation, note: d?.weightNote ?? null });
      setBioInfo(d?.bioValidity ?? null);
      setCalculatedKcal(d?.calculatedTargetKcal ?? null);
      if (d?.intelligence?.race) { setRaceDate(d.intelligence.race.date ?? ''); setRaceName(d.intelligence.race.name ?? ''); }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    (async () => {
      // Atualiza HRV/sono do dia (relógio) antes de calcular, no app nativo, 1x/dia
      try {
        if (isNativeShell()) {
          const KEY = 'wearable_autosync_date';
          const today = new Date().toISOString().slice(0, 10);
          if (localStorage.getItem(KEY) !== today) {
            const r = await autoSync();
            if (r.ok) localStorage.setItem(KEY, today);
          }
        }
      } catch { /* ignora — segue com o último dado disponível */ }
      await loadAutopilot();
    })();
    supabase.from('nutrition_decisions').select('id, decided_at, change_applied, reason, result').order('decided_at', { ascending: false }).limit(5)
      .then(({ data }) => { if (data) setDecisions(data); }, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const [{ data: planData }, { data: logs }, { data: bio }, { data: prof }] = await Promise.all([
      supabase.from('workout_plans').select('id, schedule_config, goal').eq('user_id', user.id).eq('is_active', true).maybeSingle(),
      supabase.from('body_weight_logs').select('*').eq('user_id', user.id).order('log_date', { ascending: false }).limit(30),
      supabase.from('bioimpedance_data').select('weight_kg, body_fat_pct, measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(30),
      supabase.from('profiles').select('target_weight_kg, gender, main_goal').eq('id', user.id).maybeSingle(),
    ]);
    setMetaWeight((prof as any)?.target_weight_kg ?? null);
    setGender((prof as any)?.gender ?? null);
    if ((prof as any)?.main_goal) setActiveGoal((prof as any).main_goal);
    setPlan((planData?.schedule_config as any)?.nutrition ?? null);
    setActiveGoal(planData?.goal ?? '');
    setActivePlanId(planData?.id ?? null);
    setWeightLogs((logs as WeightLog[]) ?? []);
    setBioWeights(bio ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadConsumedToday(); }, [loadConsumedToday]);

  async function generateNutrition() {
    setGenerating(true);
    try {
      const res = await fetch('/api/generate-nutrition', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan_id: activePlanId }) });
      invalidateJSON('/api/autopilot');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPlan(data.nutrition);
      toast.success('Plano nutricional atualizado!');
    } catch (err: any) { toast.error(err.message); }
    finally { setGenerating(false); }
  }

  async function runCoachAnalysis() {
    setAnalyzing(true);
    try {
      const res = await fetch('/api/nutrition-coach', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCoachData(data);
      toast.success('Análise do Nutricionista IA concluída!');
    } catch (err: any) { toast.error(err.message); }
    finally { setAnalyzing(false); }
  }

  async function logWeight() {
    if (!weightForm.weight_kg) return;
    setSavingWeight(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // Caminho único de pesagem (Onda 5): insert com hora/origem; modo legado cai sozinho se a UNIQUE não existir.
    const r = await logWeightShared(supabase, user.id, {
      weightKg: parseFloat(weightForm.weight_kg),
      bodyFatPct: weightForm.body_fat_pct ? parseFloat(weightForm.body_fat_pct) : null,
      source: 'manual',
    });
    setSavingWeight(false);
    if (!r.ok) { toast.error(r.message || 'Não foi possível registrar o peso. Tente de novo.'); return; }
    toast.success(r.delivery === 'queued' ? 'Peso salvo offline — será enviado ao reconectar.' : 'Peso registrado!');
    if (r.delivery === 'sent') flushQueue(supabase).catch(() => {});
    setWeightForm({ weight_kg: '', body_fat_pct: '' });
    setShowWeightModal(false);
    load();
  }

  // ── Refeições do plano (schedule_config.nutrition.meals) ──────────────────
  async function persistMeals(newMeals: NonNullable<NutritionPlan['meals']>) {
    if (!activePlanId) { toast.error('Nenhum plano ativo'); return false; }
    const { data: row } = await supabase.from('workout_plans').select('schedule_config').eq('id', activePlanId).maybeSingle();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const cfg = ((row as any)?.schedule_config) ?? {};
    const nutrition = { ...(cfg.nutrition ?? plan ?? {}), meals: newMeals };
    const { error } = await supabase.from('workout_plans').update({ schedule_config: { ...cfg, nutrition } }).eq('id', activePlanId);
    if (error) { toast.error('Erro ao salvar refeição'); return false; }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setPlan(prev => ({ ...((prev ?? {}) as any), meals: newMeals }));
    return true;
  }
  async function addMeal() {
    const name = mealForm.name.trim();
    if (!name) { toast.error('Informe o nome da refeição'); return; }
    setSavingMeal(true);
    const meal = { name, time: mealForm.time.trim() || '—', calories_pct: parseInt(mealForm.calories_pct) || 0, focus: mealForm.focus.trim(), example: mealForm.example.trim() };
    const ok = await persistMeals([...(plan?.meals ?? []), meal]);
    setSavingMeal(false);
    if (ok) { toast.success('Refeição adicionada!'); setMealForm({ name: '', time: '', calories_pct: '', focus: '', example: '' }); setShowMealModal(false); }
  }
  async function deleteMeal(idx: number) {
    const ok = await persistMeals((plan?.meals ?? []).filter((_, i) => i !== idx));
    if (ok) toast.success('Refeição removida');
  }

  // Mockup: hero escuro com borda âmbar para todos os objetivos
  const gradientClass = 'from-[#1A1005] to-[#0D1520] border border-edn-primary/25';

  // Peso unificado: registros manuais + histórico da BIOIMPEDÂNCIA (balança).
  // Bioimpedância tem prioridade no mesmo dia. Evita registrar peso 2x.
  const weightSeries = (() => {
    const byDay = new Map<string, { t: number; peso: number; bf: number | null }>();
    weightLogs.forEach(l => { if (l.weight_kg != null) { const d = parseISO(l.log_date); byDay.set(format(d, 'yyyy-MM-dd'), { t: d.getTime(), peso: l.weight_kg, bf: l.body_fat_pct ?? null }); } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bioWeights.forEach((b: any) => { if (b?.weight_kg != null && b?.measured_at) { const d = parseISO(b.measured_at); byDay.set(format(d, 'yyyy-MM-dd'), { t: d.getTime(), peso: Number(b.weight_kg), bf: b.body_fat_pct != null ? Number(b.body_fat_pct) : null }); } });
    return Array.from(byDay.values()).sort((a, b) => a.t - b.t);
  })();
  const latestWeightEntry = weightSeries.length ? weightSeries[weightSeries.length - 1] : null;
  // Tendência: variação entre a medição mais recente e a anterior mais próxima de ~14 dias
  // atrás (janela tolerante de 7–35 dias). Usa a série mesclada (manual + bioimpedância).
  const weightTrendLocal = (() => {
    if (weightSeries.length < 2 || !latestWeightEntry) return null;
    const target = latestWeightEntry.t - 14 * 86400000;
    let ref = null as (typeof weightSeries)[number] | null;
    let bestDiff = Infinity;
    for (const e of weightSeries) {
      if (e.t >= latestWeightEntry.t) continue;
      const gapDays = (latestWeightEntry.t - e.t) / 86400000;
      if (gapDays < 5 || gapDays > 40) continue;
      const d = Math.abs(e.t - target);
      if (d < bestDiff) { bestDiff = d; ref = e; }
    }
    if (!ref) ref = weightSeries[weightSeries.length - 2];
    return Math.round((latestWeightEntry.peso - ref.peso) * 10) / 10;
  })();
  const weightInsight = latestWeightEntry ? analyzeWeight({
    series: weightSeries,
    targetWeightKg: metaWeight ?? coachData?.target_weight ?? null,
    goal: activeGoal || null,
    gender,
    latestBfPct: latestWeightEntry.bf,
  }) : null;

  // Weight chart data (série unificada)
  const weightChartData = weightSeries.slice(-14).map(x => ({
    date: format(new Date(x.t), 'dd/MM', { locale: ptBR }),
    peso: x.peso,
    bf: x.bf,
  }));

  const currentWeight = latestWeightEntry?.peso ?? coachData?.current_weight ?? null;
  const analysis = coachData?.analysis;
  const smartMacros = coachData?.smart_macros;

  // Card de metas (Onda 5 o move para depois de "Próxima ação"/"Nova meta"; sem a flag fica onde estava)
  const planoCard = (
    <>
      {/* ════ Plano Nutricional EDN — card único ════ */}
      <div className={cn('rounded-2xl bg-gradient-to-br p-4 text-zinc-100', gradientClass)}>
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Utensils className="h-5 w-5 text-edn-primary" />
          <span className="text-base font-extrabold italic">{wave5 ? 'Metas' : 'Plano nutricional'}</span>
          {wave5 && (
            <button type="button" onClick={() => setTargetMenuOpen(true)} aria-label="Opções da meta: ajustar, usar meta calculada ou pausar" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-700 px-3 text-xs font-semibold text-zinc-200 hover:border-edn-primary/60">
              <SlidersHorizontal className="h-4 w-4" aria-hidden /> Meta
            </button>
          )}
          <div className="ml-auto flex flex-wrap gap-1.5 justify-end">
            {autoNutri?.phaseLabel && <span className="text-[10px] bg-edn-success/20 text-edn-success-soft px-2 py-0.5 rounded-full font-bold">Fase: {autoNutri.phaseLabel}</span>}
            {nutriConfidence && (
              <span title={nutriConfidence.recommendations.join(' ')} className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${nutriConfidence.level==='high'?'bg-edn-success/20 text-edn-success-soft':nutriConfidence.level==='moderate'?'bg-edn-warning/20 text-[#F5D04C]':'bg-edn-danger/20 text-edn-danger-soft'}`}>{nutriConfidence.level==='high'?'🟢':nutriConfidence.level==='moderate'?'🟡':'🔴'} Precisão {nutriConfidence.score}%</span>
            )}
            {plan && <span className="text-[10px] bg-edn-primary/15 text-edn-primary px-2 py-0.5 rounded-full font-semibold">{plan.strategy}</span>}
            {autoNutri?.source === 'bioimpedance_tmb' && (
              <span className="text-[10px] text-zinc-500 bg-black/30 px-2 py-0.5 rounded-full">{wave5 ? 'gasto em repouso medido na balança' : 'TMB medida pela bioimpedância'}</span>
            )}
            {wave5 && targetPolicy && targetPolicy.mode !== 'auto' && (
              <span className={cn('text-[10px] px-2 py-0.5 rounded-full font-bold', targetPolicy.mode === 'paused' ? 'bg-edn-warning/20 text-[#F5D04C]' : 'bg-edn-primary/15 text-edn-primary')}>{targetPolicy.mode === 'paused' ? 'Meta pausada' : 'Meta sua'}</span>
            )}
          </div>
        </div>
        {/* Onda 5 · N-10: origem visível — quem definiu a meta, de que peso e de que balança */}
        {wave5 && (autoNutri || weightMeta?.kg != null) && (
          <p className="mb-3 text-xs text-zinc-400 leading-relaxed">
            Meta {MODE_LABEL[targetPolicy?.mode ?? 'auto']}{targetPolicy?.setBy ? ` por ${SET_BY_LABEL[targetPolicy.setBy]}` : ''}{targetPolicy?.setAt ? ` em ${new Date(targetPolicy.setAt).toLocaleDateString('pt-BR')}` : ''}
            {targetPolicy?.note ? ` · ${targetPolicy.note}` : ''}
            {weightMeta?.kg != null ? ` · peso ${weightMeta.kg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg (${WEIGHT_SRC_PT[weightMeta.source ?? ''] ?? weightMeta.source ?? 'sem fonte'}${weightMeta.measuredAt ? `, ${format(new Date(weightMeta.measuredAt), 'dd/MM')}` : ''})` : ''}
            {bioInfo && !bioInfo.usable && bioInfo.note ? <span className="block mt-1 text-edn-warning">{bioInfo.note}</span> : null}
            {weightMeta?.needsConfirmation ? <span className="block mt-1 text-edn-warning">{weightMeta.note ?? 'Duas pesagens recentes não combinam.'} <a href="/app/dados" className="font-semibold text-edn-primary underline-offset-2 hover:underline">Confirmar na Central de dados</a></span> : null}
          </p>
        )}

        {(() => {
          const targetKcal = autoNutri?.targetKcal ?? smartMacros?.target_calories ?? null;
          const tdee = autoNutri?.tdeeKcal ?? smartMacros?.tdee ?? null;
          const proteinG = autoNutri?.proteinG ?? smartMacros?.protein_g ?? null;
          const carbsG = autoNutri?.carbsG ?? smartMacros?.carbs_g ?? null;
          const fatG = autoNutri?.fatG ?? smartMacros?.fat_g ?? null;
          const waterL = autoNutri ? (autoNutri.waterMl / 1000).toFixed(1) : null;
          const pct = (g: number | null, mult: number) =>
            g != null && targetKcal ? Math.round(((g * mult) / targetKcal) * 100) : null;
          // DN-4: g/kg × 4 não é porcentagem; sem meta em kcal a fatia fica sem número
          const pPct = pct(proteinG, 4);
          const cPct = pct(carbsG, 4) ?? plan?.carbs_pct ?? 0;
          const fPct = pct(fatG, 9) ?? plan?.fat_pct ?? 0;

          if (!targetKcal && !plan) {
            return (
              <div className="text-center py-4 opacity-60">
                <p className="text-sm">Nenhum plano gerado</p>
                <p className="text-xs mt-1">Use o Coach IA abaixo</p>
              </div>
            );
          }

          return (
            <>
              {/* Meta de calorias em destaque + anel kcal */}
              <div className="flex items-center justify-between gap-4 mb-3">
                <div className="min-w-0">
                  <p className="text-2xl font-black italic text-zinc-100 leading-none">
                    {targetKcal ?? '—'}<span className="text-sm font-bold text-zinc-400 ml-1">kcal/dia</span>
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1.5">
                    {autoNutri
                      ? wave5
                        ? <>Gasto em repouso {autoNutri.tmbKcal} kcal · gasto diário estimado {autoNutri.tdeeKcal} kcal · {autoNutri.goalAdjustmentKcal === 0 ? 'manutenção' : `${autoNutri.goalAdjustmentKcal > 0 ? '+' : ''}${autoNutri.goalAdjustmentKcal} kcal pelo objetivo`}</>
                        : <>TMB {autoNutri.tmbKcal} kcal · TDEE {autoNutri.tdeeKcal} kcal (×{autoNutri.activityFactor}) · {autoNutri.goalAdjustmentKcal === 0 ? 'manutenção' : `${autoNutri.goalAdjustmentKcal > 0 ? '+' : ''}${autoNutri.goalAdjustmentKcal} kcal pelo objetivo`}</>
                      : <>{wave5 ? 'Gasto diário estimado' : 'TDEE estimado'}: {tdee ?? '—'} kcal</>}
                  </p>
                  {((autoNutri?.whyThisPlan && autoNutri.whyThisPlan.length > 0) || (autoNutri?.explanation && autoNutri.explanation.length > 0)) && (
                    <button onClick={() => setShowWhy(v => !v)} className="mt-2 text-[11px] text-edn-primary hover:text-edn-primary-soft flex items-center gap-1">
                      <ChevronDown className={cn('h-3 w-3 transition-transform', showWhy && 'rotate-180')} />
                      Por que esse plano?
                    </button>
                  )}
                </div>
              </div>

              {showWhy && autoNutri && (
                <div className="mb-3 rounded-lg bg-black/25 border border-white/[0.06] p-3 space-y-2">
                  {autoNutri.whyThisPlan && autoNutri.whyThisPlan.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[10px] uppercase tracking-wide text-edn-success-soft font-bold">Estratégia para você</p>
                      {autoNutri.whyThisPlan.map((e, i) => (
                        <p key={i} className="text-[11px] text-zinc-300 leading-relaxed">{e}</p>
                      ))}
                    </div>
                  )}
                  {autoNutri.explanation && autoNutri.explanation.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-white/[0.06]">
                      <p className="text-[10px] uppercase tracking-wide text-zinc-500 font-bold">Como chegamos nos números</p>
                      {autoNutri.explanation.map((e, i) => (
                        <p key={i} className="text-[11px] text-zinc-400 leading-relaxed">• {e}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Metas do dia (o progresso de consumo fica no card "Hoje"; antes os anéis daqui mostravam
                  a distribuição dos macros e eram confundidos com consumo) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {[
                  { label: 'Proteína', value: proteinG != null ? `${proteinG} g` : '—', sub: autoNutri ? `${autoNutri.proteinGPerKg} g/kg${pPct != null ? ` · ${pPct}% das kcal` : ''}` : pPct != null ? `${pPct}% das kcal` : (plan ? `${plan.protein_g_per_kg} g/kg` : ''), color: 'text-edn-success' },
                  { label: 'Carboidrato', value: carbsG != null ? `${carbsG} g` : '—', sub: `${cPct}% das kcal`, color: 'text-edn-warning' },
                  { label: 'Gordura', value: fatG != null ? `${fatG} g` : '—', sub: `${fPct}% das kcal`, color: 'text-edn-danger' },
                  { label: 'Água', value: waterL ? `${waterL} L` : '—', sub: 'por dia', color: 'text-edn-cardio' },
                ].map(m => (
                  <div key={m.label} className="rounded-lg bg-black/25 border border-white/[0.06] p-2.5">
                    <p className={cn('text-xs font-semibold', m.color)}>{m.label}</p>
                    <p className="text-lg font-bold text-zinc-100 tabular-nums">{m.value}</p>
                    <p className="text-[11px] text-zinc-400">{m.sub}</p>
                  </div>
                ))}
              </div>

              {/* Day types — periodização nutricional */}
              {autoNutri?.dayTypes && autoNutri.dayTypes.length === 3 && (
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {autoNutri.dayTypes.map((d) => (
                    <div key={d.kind} className="rounded-lg bg-black/25 border border-white/[0.06] p-2 text-center">
                      <p className="text-[10px] font-bold text-zinc-300 leading-tight">{d.label}</p>
                      <p className="text-sm font-black italic text-edn-primary mt-1">{d.kcal}<span className="text-[10px] font-bold text-zinc-500"> kcal</span></p>
                      <p className="text-[10px] text-edn-warning mt-0.5">{d.carbsG}g carbo</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Nutrition Score */}
              {nutriScore && (
                <div className="mt-4 rounded-lg bg-black/25 border border-white/[0.06] p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-zinc-300 uppercase tracking-wide">{wave5 ? 'Nota do dia' : 'Nutrition Score'}</span>
                    <span className="text-lg font-black italic text-edn-success">{nutriScore.score}<span className="text-[10px] text-zinc-500 font-bold">/100 · {nutriScore.label}</span></span>
                  </div>
                  <div className="space-y-1.5">
                    {nutriScore.breakdown.map((b, i) => (
                      <div key={i}>
                        <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5"><span>{b.label}</span><span>{b.points}/{b.max}</span></div>
                        <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                          <div className="h-full rounded-full bg-edn-success" style={{ width: `${Math.round((b.points / b.max) * 100)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sinais de ajuste automático (Onda 5: a proposta de meta vive no banner "Nova meta") */}
              {nutriSignals.length > 0 && nutriSignals[0].title !== 'Sem ajustes necessários' && (
                <div className="mt-3 space-y-2">
                  {nutriSignals.map((sig, i) => (
                    <div key={i} className={cn('rounded-lg border p-2.5',
                      sig.level === 'positivo' ? 'bg-edn-success/10 border-edn-success/30' :
                      sig.level === 'atencao' ? 'bg-edn-danger/10 border-edn-danger/30' :
                      'bg-black/25 border-white/[0.06]')}>
                      <p className="text-[11px] font-bold text-zinc-200">{sig.title}</p>
                      <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">{sig.message}</p>
                      {sig.level === 'atencao' && (
                        <a
                          href={`/app/ia?ask=${encodeURIComponent(`Detectei este sinal na minha nutrição: "${sig.title} — ${sig.message}". Considerando meu objetivo e meus dados, o que você recomenda ajustar? Se fizer sentido, pode aplicar a mudança.`)}`}
                          className="inline-flex items-center gap-1 mt-2 text-[11px] font-bold text-edn-primary hover:text-edn-primary-soft"
                        >
                          <Brain className="h-3 w-3" /> Ajustar com o Coach
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}
      </div>

    </>
  );

  return (
    <div className="space-y-5 animate-in fade-in-0 duration-300 pb-6">

      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Nutrição</h1>
          <p className="text-sm text-zinc-400 mt-0.5">{wave5 && weightMeta?.kg != null
            ? `Peso ${weightMeta.kg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg · ${WEIGHT_SRC_PT[weightMeta.source ?? ''] ?? 'sem fonte'}${weightMeta.measuredAt ? ` · ${format(new Date(weightMeta.measuredAt), 'dd/MM')}` : ''}`
            : 'Metas do dia, registro e análise'}</p>
        </div>
        <Button size="sm" variant="outline" onClick={openWeight} className="gap-1.5">
          <Scale className="h-3.5 w-3.5" aria-hidden="true" /> Peso
        </Button>
      </div>

      {/* ── Hoje: consumido × meta (V10 Bloco 30) — a pergunta principal da tela ── */}
      {(() => {
        const tK = autoNutri?.targetKcal ?? smartMacros?.target_calories ?? null;
        const tP = autoNutri?.proteinG ?? smartMacros?.protein_g ?? null;
        const tC = autoNutri?.carbsG ?? smartMacros?.carbs_g ?? null;
        const tF = autoNutri?.fatG ?? smartMacros?.fat_g ?? null;
        const c = consumedToday ?? { kcal: 0, p: 0, c: 0, f: 0 };
        const prog = (v: number, t: number | null) => (t ? Math.min(100, Math.round((v / t) * 100)) : 0);
        const restante = tK != null ? Math.round(tK - c.kcal) : null;
        return (
          <section aria-label="Hoje" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">Hoje</p>
                <p className="text-3xl font-black text-zinc-100 tabular-nums mt-1">
                  {c.kcal.toLocaleString('pt-BR')}<span className="text-base font-semibold text-zinc-400"> {tK != null ? `/ ${Math.round(tK).toLocaleString('pt-BR')} kcal` : 'kcal'}</span>
                </p>
                <p className="text-sm text-zinc-400 mt-0.5">
                  {restante == null ? 'Meta ainda não definida' : restante >= 0 ? `Faltam ${restante.toLocaleString('pt-BR')} kcal` : `${Math.abs(restante).toLocaleString('pt-BR')} kcal acima da meta`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-around gap-y-3">
              <MacroRing pct={prog(c.kcal, tK)} color="text-edn-primary" label="Calorias" labelColor="text-edn-primary" value={tK != null ? `${c.kcal} / ${Math.round(tK)}` : `${c.kcal} kcal`} />
              <MacroRing pct={prog(c.p, tP)} color="text-edn-success" label="Proteína" labelColor="text-edn-success" value={tP != null ? `${c.p} / ${tP} g` : `${c.p} g`} />
              <MacroRing pct={prog(c.c, tC)} color="text-edn-warning" label="Carbo" labelColor="text-edn-warning" value={tC != null ? `${c.c} / ${tC} g` : `${c.c} g`} />
              <MacroRing pct={prog(c.f, tF)} color="text-edn-danger" label="Gordura" labelColor="text-edn-danger" value={tF != null ? `${c.f} / ${tF} g` : `${c.f} g`} />
            </div>
            <TodayMeals refreshKey={mealsKey} onChanged={loadConsumedToday} />
            <button onClick={() => setShowLogger(true)} className="w-full flex items-center justify-center gap-2 min-h-[52px] rounded-xl bg-edn-primary text-edn-on-primary text-base font-bold hover:bg-edn-primary-strong">
              <span aria-hidden="true">＋</span> Registrar refeição
            </button>
          </section>
        );
      })()}
      <MealLogger controlledOpen={showLogger} onClose={() => setShowLogger(false)} onLogged={() => { loadConsumedToday(); setMealsKey((k) => k + 1); }} />

      {wave5 ? (
        <>
          {/* Onda 5 · 14 §4.1: Hoje → Próxima ação → Nova meta → Metas → 7 dias → Ferramentas → Análise avançada */}
          <NutritionDecisionCard decision={nutriDecision} state={nutriStateObj} condition={nutriCondition} onLogMeal={() => setShowLogger(true)} title="Próxima ação" />
          <PendingTargetBanner pending={pendingTargets} onApplied={() => { invalidateJSON('/api/autopilot'); loadAutopilot(); }} />
          {planoCard}
          <MealHistory days={7} />
          <details className="group rounded-xl border border-zinc-800 bg-zinc-900">
            <summary className="flex items-center gap-2 px-4 min-h-[52px] cursor-pointer list-none text-sm font-semibold text-zinc-200">
              <Wrench className="h-4 w-4 text-edn-primary" aria-hidden="true" />
              Ferramentas · utensílios, receitas e correções de porção
              <ChevronRight className="h-4 w-4 ml-auto text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
            </summary>
            <div className="space-y-4 px-3 pb-3">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <MyUtensils />
                <MyRecipes />
              </div>
              <PortionCorrectionsCard />
            </div>
          </details>
        </>
      ) : (
        <>
          <NutritionDecisionCard decision={nutriDecision} state={nutriStateObj} condition={nutriCondition} onLogMeal={() => setShowLogger(true)} />
          {/* NV3 · Onda 4: escala conhecida e receitas próprias */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <MyUtensils />
            <MyRecipes />
          </div>
          <MealHistory days={7} />
          <PortionCorrectionsCard />
        </>
      )}
      {wave5 ? null : planoCard}
      {/* V10 Bloco 33: análises recolhidas — o card "Hoje" e a decisão respondem o essencial */}
      <details className="group rounded-xl border border-zinc-800 bg-zinc-900">
        <summary className="flex items-center gap-2 px-4 min-h-[52px] cursor-pointer list-none text-sm font-semibold text-zinc-200">
          <Activity className="h-4 w-4 text-edn-success" aria-hidden="true" />
          Análise nutricional · momento, demanda e simulador
          <ChevronRight className="h-4 w-4 ml-auto text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
        </summary>
        <div className="space-y-5 px-3 pb-3">
      {/* ════ V7.2 — Seu momento atual ════ */}
      {intel?.moment && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-edn-success" />
            <span className="text-base font-extrabold italic text-zinc-100">Seu momento atual</span>
            {intel.usedWearable && <span className="ml-auto text-[10px] bg-[#4A5D6E] text-[#8FA3AD] px-2 py-0.5 rounded-full font-semibold">⌚ relógio</span>}
            {intel.cycle?.label && <span className={cn("text-[10px] bg-edn-success/20 text-edn-success-soft px-2 py-0.5 rounded-full font-bold", !intel.usedWearable && "ml-auto")}>{intel.cycle.label}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5">
              <p className="text-[10px] text-zinc-500">Fase</p>
              <p className="text-sm font-bold text-zinc-100">{intel.moment.phase}</p>
            </div>
            <div className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5">
              <p className="text-[10px] text-zinc-500">Score · Evolução</p>
              <p className="text-sm font-bold text-edn-success">{intel.moment.score} · {intel.moment.evolution}</p>
            </div>
            {/* limitador e próxima ação ficam só no card "Decisão nutricional" (diagnóstico único) —
                aqui repetiam um limitador diferente (V10) */}
          </div>
          {intel.sport?.agentLabel && <p className="text-[11px] text-edn-success-soft font-semibold"><span aria-hidden="true">🏅</span> {intel.sport.agentLabel}</p>}
          {intel.cycle?.objective && <p className="text-[11px] text-zinc-400"><span aria-hidden="true">🎯</span> {intel.cycle.objective} · <span className="text-zinc-500">{intel.cycle.priority}</span></p>}
          {intel.moment.personalNote && <p className="text-[10px] text-zinc-500">{intel.moment.personalNote}</p>}
        </div>
      )}

      {/* Demanda do treino de hoje */}
      {intel?.todayDemand && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-edn-primary" />
              <span className="text-sm font-bold text-zinc-100">Demanda de hoje{intel.todayLabel ? ` · ${intel.todayLabel}` : intel.isRestDay ? ' · Descanso' : ''}</span>
            </div>
            <span className="text-sm font-black italic text-edn-primary">{intel.todayDemand.score}<span className="text-[10px] text-zinc-500">/100 · {intel.todayDemand.level}</span></span>
          </div>
          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden mb-2">
            <div className="h-full rounded-full bg-gradient-to-r from-edn-success via-edn-warning to-edn-primary" style={{ width: `${intel.todayDemand.score}%` }} />
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">{intel.todayDemand.strategy}</p>
        </div>
      )}

      {/* Recuperação + Endurance */}
      {(intel?.recoveryAdvice?.active || intel?.endurance?.active) && (
        <div className="space-y-2">
          {intel?.recoveryAdvice?.active && (
            <div className="rounded-2xl border border-edn-danger/30 bg-edn-danger/10 p-3">
              <p className="text-[11px] font-bold text-zinc-100 flex items-center gap-1.5"><Heart className="h-3.5 w-3.5 text-edn-danger-soft" />{intel.recoveryAdvice.title}</p>
              <p className="text-[11px] text-zinc-300 leading-relaxed mt-0.5">{intel.recoveryAdvice.message}</p>
            </div>
          )}
          {intel?.endurance?.active && (
            <div className="rounded-2xl border border-edn-success/30 bg-edn-success/10 p-3">
              <p className="text-[11px] font-bold text-zinc-100 flex items-center gap-1.5"><Activity className="h-3.5 w-3.5 text-edn-success-soft" />Endurance · {intel.endurance.phase}</p>
              <p className="text-[11px] text-zinc-300 leading-relaxed mt-0.5">{intel.endurance.note}</p>
            </div>
          )}
        </div>
      )}

      {/* Simulador de ajustes (o diagnóstico único fica no card "Decisão nutricional") */}
      {intel?.simulations?.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm font-bold text-zinc-100 mb-1.5 flex items-center gap-1.5"><BarChart2 className="h-4 w-4 text-edn-success" />Simulador de ajustes</p>
          {intel.simulations?.length > 0 && (
            <>
              <button onClick={() => setShowSim(v => !v)} className="mt-2 text-[11px] text-edn-primary hover:text-edn-primary-soft flex items-center gap-1">
                <ChevronDown className={cn('h-3 w-3 transition-transform', showSim && 'rotate-180')} />
                Simular antes de aplicar
              </button>
              {showSim && (
                <div className="mt-2 space-y-2">
                  {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                  {intel.simulations.map((opt: any) => (
                    <div key={opt.id} className="rounded-lg bg-black/30 border border-white/[0.06] p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-zinc-100">{opt.label}</p>
                        <p className="text-[10px] text-zinc-500">{opt.note}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={cn('text-sm font-black italic', opt.predictedPerWeekKg < 0 ? 'text-edn-success' : opt.predictedPerWeekKg > 0 ? 'text-edn-primary' : 'text-zinc-400')}>
                          {opt.predictedPerWeekKg > 0 ? '+' : ''}{opt.predictedPerWeekKg}<span className="text-[10px] text-zinc-500">kg/sem</span>
                        </p>
                        <a href={`/app/ia?ask=${encodeURIComponent(`Quero simular este ajuste nutricional: "${opt.label}" (previsão ${opt.predictedPerWeekKg}kg/semana). Faz sentido para meu objetivo atual? Se sim, pode aplicar.`)}`} className="text-[10px] font-bold text-edn-primary hover:text-edn-primary-soft">Aplicar com o Coach →</a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Histórico de decisões da IA */}
      {decisions.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <p className="text-sm font-bold text-zinc-100 mb-2 flex items-center gap-1.5"><Brain className="h-4 w-4 text-edn-success-soft" />Decisões da IA</p>
          <div className="space-y-2">
            {decisions.map((dec) => (
              <div key={dec.id} className="flex items-start gap-2">
                <span className="text-[10px] text-zinc-500 shrink-0 mt-0.5">{new Date(dec.decided_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
                <div className="min-w-0">
                  <p className="text-[12px] text-zinc-200">{dec.change_applied}</p>
                  {dec.reason && <p className="text-[10px] text-zinc-500">Motivo: {dec.reason}</p>}
                  {dec.result && <p className="text-[10px] text-edn-success">Resultado: {dec.result}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

        </div>
      </details>
      {wave5 && <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-zinc-500">Análise avançada</h2>}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-zinc-900 border border-zinc-800 w-full flex-nowrap overflow-x-auto [scrollbar-width:none]">
          <TabsTrigger value="coach" className="flex-auto text-xs gap-1"><Brain className="h-3 w-3" />Coach IA</TabsTrigger>
          <TabsTrigger value="plano" className="flex-auto text-xs gap-1"><Utensils className="h-3 w-3" />Plano</TabsTrigger>
          <TabsTrigger value="evolucao" className="flex-auto text-xs gap-1"><TrendingUp className="h-3 w-3" />Evolução</TabsTrigger>
          <TabsTrigger value="timing" className="flex-auto text-xs gap-1"><Clock className="h-3 w-3" />Timing</TabsTrigger>
        </TabsList>

        {/* ═══════════════════════════════════════════════════════
            TAB COACH IA
        ═══════════════════════════════════════════════════════ */}
        <TabsContent value="coach" className="mt-4 space-y-4">

          {/* Analyze button */}
          <Button onClick={runCoachAnalysis} disabled={analyzing} className="w-full gap-2" variant={coachData ? 'outline' : 'default'}>
            {analyzing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}
            {analyzing ? 'Analisando...' : coachData ? 'Reanalisar com Nutricionista IA' : 'Analisar com Nutricionista IA EDN'}
          </Button>

          {analysis && (
            <>
              {/* Status card */}
              {(() => {
                const cfg = STATUS_CONFIG[analysis.status] ?? STATUS_CONFIG.bom;
                return (
                  <div className={cn('rounded-xl border p-4', cfg.bg)}>
                    <div className={cn('flex items-center gap-2 mb-2', cfg.color)}>
                      {cfg.icon}
                      <span className="text-sm font-bold">{analysis.headline}</span>
                    </div>
                    <p className="text-sm text-zinc-300 leading-relaxed">{analysis.summary}</p>
                    {analysis.priority_action && (
                      <div className="flex items-start gap-2 mt-3 pt-3 border-t border-white/10">
                        <ArrowRight className={cn('h-4 w-4 shrink-0 mt-0.5', cfg.color)} />
                        <p className="text-xs text-zinc-300">{analysis.priority_action}</p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* V8 — Estrutura do nutricionista: Análise → Interpretação → Estratégia → Ação */}
              {(analysis.analysis || analysis.interpretation || analysis.strategy || analysis.action) && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-2.5">
                  {analysis.sport_agent && <p className="text-[10px] uppercase tracking-wide text-edn-success-soft font-bold flex items-center gap-1"><Brain className="h-3 w-3" />{analysis.sport_agent}</p>}
                  {analysis.analysis && (<div><p className="text-[10px] uppercase tracking-wide text-zinc-500 font-bold">Análise</p><p className="text-[12px] text-zinc-300 leading-relaxed">{analysis.analysis}</p></div>)}
                  {analysis.interpretation && (<div><p className="text-[10px] uppercase tracking-wide text-zinc-500 font-bold">Interpretação</p><p className="text-[12px] text-zinc-300 leading-relaxed">{analysis.interpretation}</p></div>)}
                  {analysis.strategy && (<div><p className="text-[10px] uppercase tracking-wide text-zinc-500 font-bold">Estratégia</p><p className="text-[12px] text-zinc-300 leading-relaxed">{analysis.strategy}</p></div>)}
                  {analysis.action && (<div><p className="text-[10px] uppercase tracking-wide text-edn-primary font-bold">Ação</p><p className="text-[12px] text-zinc-200 leading-relaxed font-semibold">{analysis.action}</p></div>)}
                </div>
              )}

              {/* Alerts */}
              {analysis.alerts.length > 0 && (
                <div className="space-y-2">
                  {analysis.alerts.map((alert, i) => (
                    <div key={i} className={cn('flex items-start gap-2.5 rounded-xl border p-3.5',
                      alert.type === 'danger' ? 'border-red-500/30 bg-red-500/5' :
                      alert.type === 'warning' ? 'border-yellow-500/30 bg-yellow-500/5' :
                      'border-edn-primary/30 bg-edn-primary/5'
                    )}>
                      <AlertTriangle className={cn('h-4 w-4 shrink-0 mt-0.5',
                        alert.type === 'danger' ? 'text-red-400' :
                        alert.type === 'warning' ? 'text-yellow-400' : 'text-edn-primary'
                      )} />
                      <p className="text-xs text-zinc-300">{alert.message}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Plateau warning */}
              {analysis.plateau_detected && (
                <div className="flex items-start gap-3 rounded-xl border border-edn-warning/30 bg-edn-warning/5 p-4">
                  <Activity className="h-4 w-4 text-edn-warning shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-edn-warning mb-1">Platô detectado</p>
                    <p className="text-xs text-zinc-400">{analysis.plateau_reason}</p>
                  </div>
                </div>
              )}

              {/* Smart calorie & macro targets */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Prescrição de macros</p>
                <div className="grid grid-cols-2 min-[400px]:grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'Calorias', value: analysis.calorie_recommendation.target, unit: 'kcal', color: 'text-orange-400' },
                    { label: 'Proteína', value: analysis.macro_targets.protein_g, unit: 'g', color: 'text-edn-primary' },
                    { label: 'Carbs', value: analysis.macro_targets.carbs_g, unit: 'g', color: 'text-yellow-400' },
                    { label: 'Gordura', value: analysis.macro_targets.fat_g, unit: 'g', color: 'text-pink-400' },
                  ].map(m => (
                    <div key={m.label} className="bg-zinc-800 rounded-lg p-2.5">
                      <p className={cn('text-lg font-black', m.color)}>{m.value}</p>
                      <p className="text-[10px] text-zinc-600">{m.unit}</p>
                      <p className="text-[10px] text-zinc-500">{m.label}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-zinc-500 leading-relaxed">{analysis.calorie_recommendation.rationale}</p>
                {analysis.calorie_recommendation.surplus_deficit !== 0 && (
                  <div className={cn('flex items-center gap-2 text-xs font-semibold',
                    analysis.calorie_recommendation.surplus_deficit > 0 ? 'text-green-400' : 'text-orange-400'
                  )}>
                    {analysis.calorie_recommendation.surplus_deficit > 0
                      ? <><TrendingUp className="h-3.5 w-3.5" /> Superávit de {analysis.calorie_recommendation.surplus_deficit} kcal</>
                      : <><TrendingDown className="h-3.5 w-3.5" /> Déficit de {Math.abs(analysis.calorie_recommendation.surplus_deficit)} kcal</>
                    }
                  </div>
                )}
              </div>

              {/* Carb cycling */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide mb-3">Ciclagem de Carboidratos</p>
                <div className="grid grid-cols-3 gap-2 text-center mb-3">
                  {[
                    { label: 'Treino Pesado', value: analysis.carb_cycling.heavy_training, color: 'text-green-400' },
                    { label: 'Treino Leve', value: analysis.carb_cycling.light_training, color: 'text-yellow-400' },
                    { label: 'Descanso', value: analysis.carb_cycling.rest_day, color: 'text-edn-primary' },
                  ].map(c => (
                    <div key={c.label} className="bg-zinc-800 rounded-lg p-2.5">
                      <p className={cn('text-xl font-black', c.color)}>{c.value}<span className="text-xs font-normal text-zinc-500">g</span></p>
                      <p className="text-[10px] text-zinc-500 mt-0.5">{c.label}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-zinc-500">{analysis.carb_cycling.rationale}</p>
              </div>

              {/* Weight projection */}
              {currentWeight && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide mb-3">Previsão de resultado</p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      { label: '30 dias', value: analysis.weight_projection.in_30d },
                      { label: '60 dias', value: analysis.weight_projection.in_60d },
                      { label: '90 dias', value: analysis.weight_projection.in_90d },
                    ].map(p => (
                      <div key={p.label} className="bg-zinc-800 rounded-lg p-3">
                        <p className="text-lg font-bold text-zinc-100">{p.value} kg</p>
                        <p className={cn('text-[10px] font-semibold',
                          p.value < currentWeight ? 'text-orange-400' : p.value > currentWeight ? 'text-green-400' : 'text-zinc-500'
                        )}>
                          {p.value < currentWeight ? `−${(currentWeight - p.value).toFixed(1)}` : p.value > currentWeight ? `+${(p.value - currentWeight).toFixed(1)}` : '—'} kg
                        </p>
                        <p className="text-[10px] text-zinc-600">{p.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* EDN principle */}
              <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Award className="h-4 w-4 text-purple-400 shrink-0" />
                  <p className="text-xs font-semibold text-purple-400 uppercase tracking-wide">Princípio EDN</p>
                </div>
                <p className="text-sm text-zinc-300 italic">&ldquo;{analysis.edn_principle}&rdquo;</p>
              </div>
            </>
          )}

          {!analysis && !analyzing && (
            <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center">
              <Brain className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm text-zinc-400 mb-1">Nutricionista IA EDN</p>
              <p className="text-xs text-zinc-600">Análise completa: macros, calorias, ciclagem de carbs, detecção de platô e projeção de resultado</p>
            </div>
          )}
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════
            TAB PLANO
        ═══════════════════════════════════════════════════════ */}
        <TabsContent value="plano" className="mt-4 space-y-4">
          <Button onClick={generateNutrition} disabled={generating} className="w-full gap-2" variant={plan ? 'outline' : 'default'}>
            {generating ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4 text-edn-primary" />}
            {plan ? 'Regenerar plano com IA' : 'Gerar plano nutricional com IA'}
          </Button>

          {plan && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button className="flex items-center gap-2 text-sm font-semibold text-zinc-400 uppercase tracking-wide"
                  onClick={() => setShowMeals(v => !v)}>
                  <span>Distribuição de refeições ({plan.meals?.length ?? 0}x/dia)</span>
                  {showMeals ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>

              </div>
              {showMeals && ((plan.meals?.length ?? 0) === 0 ? (
                <p className="text-xs text-zinc-600 text-center py-4 border border-dashed border-zinc-800 rounded-xl">Nenhuma refeição no plano ainda. Gere o plano com o Coach IA na aba Plano.</p>
              ) : (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden divide-y divide-zinc-800">
                  {plan.meals!.map((meal, i) => (
                    <div key={i} className="p-4">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500/20 text-green-400 text-[11px] font-bold">{i + 1}</span>
                          <span className="text-sm font-semibold text-zinc-200">{meal.name}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-zinc-500">
                          <Clock className="h-3 w-3" /><span>{meal.time}</span>
                          <span className="bg-zinc-800 px-1.5 py-0.5 rounded text-zinc-400 font-medium">{meal.calories_pct}%</span>
                          <button onClick={() => deleteMeal(i)} title="Remover" className="p-1 rounded text-zinc-600 hover:text-red-400 hover:bg-red-400/10"><X className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                      <p className="text-xs text-zinc-400 ml-7 mb-0.5">{meal.focus}</p>
                      {meal.example && <p className="text-xs text-zinc-600 ml-7 italic">{meal.example}</p>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {plan && (
            <>
              {/* Macros breakdown */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Macros do Plano</p>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-500">Calorias diárias</span>
                  <span className="text-zinc-200 font-medium">{plan.daily_calories}</span>
                </div>
                {[
                  { label: 'Carboidratos', pct: plan.carbs_pct, color: 'bg-yellow-500' },
                  // DN-4: porcentagem real quando há meta em kcal; senão não inventa número
                  { label: 'Proteínas', pct: autoNutri && autoNutri.targetKcal ? Math.round((autoNutri.proteinG * 4 / autoNutri.targetKcal) * 100) : 0, color: 'bg-edn-primary' },
                  { label: 'Gorduras', pct: plan.fat_pct, color: 'bg-pink-500' },
                ].map(m => (
                  <div key={m.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">{m.label}</span>
                      <span className="text-zinc-300">{m.pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                      <div className={cn('h-full rounded-full', m.color)} style={{ width: `${Math.min(m.pct, 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Key tips */}
              {plan.key_tips?.length > 0 && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
                  <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Dicas do Coach EDN</p>
                  {plan.key_tips.map((tip, i) => (
                    <div key={i} className="flex gap-3">
                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-500/20 text-green-400 text-[11px] font-bold">{i + 1}</div>
                      <p className="text-xs text-zinc-300 leading-relaxed">{tip}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {!plan && !generating && (
            <div className="rounded-xl border border-dashed border-zinc-700 p-10 text-center">
              <Sparkles className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm text-zinc-400 mb-1">Nenhum plano nutricional gerado</p>
              <p className="text-xs text-zinc-600">A IA cria um plano personalizado com base no seu perfil e biometria</p>
            </div>
          )}
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════
            TAB EVOLUCAO
        ═══════════════════════════════════════════════════════ */}
        <TabsContent value="evolucao" className="mt-4 space-y-4">
          <FoodConsistencyCard />
          <MetabolicCalibrationCard />


          {/* Weight log button */}
          <button onClick={openWeight}
            className="w-full flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-4 hover:border-zinc-700 transition-colors">
            <div className="flex items-center gap-3">
              <Scale className="h-5 w-5 text-edn-primary" />
              <div className="text-left">
                <p className="text-sm font-semibold text-zinc-100">Registrar Peso de Hoje</p>
                <p className="text-xs text-zinc-500">Peso + % gordura corporal</p>
              </div>
            </div>
            <Plus className="h-4 w-4 text-zinc-500" />
          </button>

          {/* Current stats */}
          {latestWeightEntry && (
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Peso Atual', value: latestWeightEntry.peso + ' kg', icon: <Scale className="h-4 w-4" />, color: 'text-edn-primary' },
                { label: 'BF Atual', value: latestWeightEntry.bf ? latestWeightEntry.bf + '%' : '—', icon: <Activity className="h-4 w-4" />, color: 'text-orange-400' },
                { label: 'Peso Meta', value: (metaWeight ?? coachData?.target_weight ?? weightInsight?.targetKg) ? (metaWeight ?? coachData?.target_weight ?? weightInsight?.targetKg) + ' kg' + (metaWeight == null && coachData?.target_weight == null && weightInsight?.targetIsSuggested ? '*' : '') : '—', icon: <Target className="h-4 w-4" />, color: 'text-green-400' },
                (() => { const tr = weightTrendLocal ?? coachData?.weight_trend ?? null; return { label: 'Tendência 14d', value: tr != null ? (tr > 0 ? '+' : '') + tr.toFixed(1) + ' kg' : '—', icon: tr != null && tr < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />, color: tr != null && tr < 0 ? 'text-orange-400' : 'text-green-400' }; })(),
              ].map(s => (
                <div key={s.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className={cn('mb-1', s.color)}>{s.icon}</div>
                  <p className="text-xl font-bold text-zinc-100">{s.value}</p>
                  <p className="text-xs text-zinc-500">{s.label}</p>
                </div>
              ))}
            </div>
          )}

          {/* Análise de peso (determinística) */}
          {weightInsight && (weightInsight.message) && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="text-sm font-semibold text-zinc-200 mb-1 flex items-center gap-1.5"><Target className="h-4 w-4 text-edn-success" />Análise de peso</p>
              <p className="text-[12px] text-zinc-300 leading-relaxed">{weightInsight.message}</p>
              <div className="flex flex-wrap gap-3 mt-2 text-[11px] text-zinc-500">
                {weightInsight.weeklyRateKg != null && <span>Ritmo: <strong className="text-zinc-300">{weightInsight.weeklyRateKg > 0 ? '+' : ''}{weightInsight.weeklyRateKg} kg/sem</strong></span>}
                {weightInsight.targetKg != null && <span>Meta{weightInsight.targetIsSuggested ? ' sugerida' : ''}: <strong className="text-zinc-300">{weightInsight.targetKg} kg</strong></span>}
                {weightInsight.etaDateMs != null && weightInsight.etaWeeks ? <span>Previsão: <strong className="text-edn-success-soft">{new Date(weightInsight.etaDateMs).toLocaleDateString('pt-BR')}</strong></span> : null}
              </div>
            </div>
          )}

          {/* Weight chart */}
          {weightChartData.length >= 2 ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="text-sm font-semibold text-zinc-200 mb-1">Evolução do peso</p>
              <p className="text-xs text-zinc-500 mb-4">Últimas {weightChartData.length} medições</p>
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={weightChartData} margin={{ left: -20, right: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2A3B4C" />
                  <XAxis dataKey="date" tick={{ fill: '#607D8B', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#607D8B', fontSize: 10 }} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={{ background: '#101923', border: '1px solid #4A5D6E', borderRadius: 8 }} labelStyle={{ color: '#D7E0E5' }} itemStyle={{ color: '#D9FF9C' }} formatter={(v: number) => [v + ' kg', 'Peso']} />
                  <Line type="monotone" dataKey="peso" stroke="#D9FF9C" strokeWidth={2} dot={{ fill: '#D9FF9C', r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center">
              <Scale className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm text-zinc-400">Registre seu peso diariamente para ver o gráfico de evolução</p>
            </div>
          )}

          {/* Weight log history */}
          {latestWeightEntry && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-800">
                <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">Histórico de Peso</p>
              </div>
              <div className="divide-y divide-zinc-800">
                {[...weightSeries].reverse().slice(0, 7).map((l, i) => (
                  <div key={l.t + '-' + i} className="flex items-center justify-between px-4 py-3">
                    <p className="text-xs text-zinc-500">{format(new Date(l.t), "EEE, dd 'de' MMM", { locale: ptBR })}</p>
                    <div className="flex items-center gap-3 text-sm">
                      <span className="font-semibold text-zinc-100">{l.peso} kg</span>
                      {l.bf != null && <span className="text-xs text-zinc-500">{l.bf}% BF</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════
            TAB TIMING
        ═══════════════════════════════════════════════════════ */}
        <TabsContent value="timing" className="mt-4 space-y-4">

          {/* Nutrient timing from coach */}
          {analysis?.nutrient_timing ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden divide-y divide-zinc-800">
              {[
                { label: 'Pré-treino', value: analysis.nutrient_timing.pre_workout, icon: <Zap className="h-4 w-4 text-yellow-400" />, accent: 'border-l-yellow-500' },
                { label: 'Pós-treino', value: analysis.nutrient_timing.post_workout, icon: <CheckCircle2 className="h-4 w-4 text-green-400" />, accent: 'border-l-green-500' },
                { label: 'Dia de descanso', value: analysis.nutrient_timing.rest_day, icon: <Apple className="h-4 w-4 text-edn-primary" />, accent: 'border-l-edn-primary' },
                { label: 'Antes de dormir', value: analysis.nutrient_timing.before_bed, icon: <Clock className="h-4 w-4 text-purple-400" />, accent: 'border-l-purple-500' },
              ].map(item => (
                <div key={item.label} className={cn('flex gap-3 px-4 py-4 border-l-2', item.accent)}>
                  <div className="shrink-0 mt-0.5">{item.icon}</div>
                  <div>
                    <p className="text-xs font-semibold text-zinc-300 mb-1">{item.label}</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : plan ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden divide-y divide-zinc-800">
              {[
                { label: 'Pré-treino', value: plan.pre_workout, icon: <Zap className="h-4 w-4 text-yellow-400" />, accent: 'border-l-yellow-500' },
                { label: 'Pós-treino', value: plan.post_workout, icon: <CheckCircle2 className="h-4 w-4 text-green-400" />, accent: 'border-l-green-500' },
                { label: 'Dia de descanso', value: plan.rest_day_strategy, icon: <Apple className="h-4 w-4 text-edn-primary" />, accent: 'border-l-edn-primary' },
              ].map(item => (
                <div key={item.label} className={cn('flex gap-3 px-4 py-4 border-l-2', item.accent)}>
                  <div className="shrink-0 mt-0.5">{item.icon}</div>
                  <div>
                    <p className="text-xs font-semibold text-zinc-300 mb-1">{item.label}</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-zinc-700 p-8 text-center">
              <Clock className="h-8 w-8 text-zinc-600 mx-auto mb-3" />
              <p className="text-sm text-zinc-400">Gere um plano nutricional ou use o Coach IA para ver o timing de nutrientes</p>
            </div>
          )}

          {/* Hydration */}
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Droplets className="h-5 w-5 text-cyan-400" />
              <p className="text-sm font-semibold text-zinc-100">Hidratação de alta performance</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-center mb-3">
              {[
                { label: 'Água base', value: '35-40 ml/kg' },
                { label: 'Por hora de treino', value: '+500-750ml' },
                { label: 'Pré-treino', value: '400-600ml' },
                { label: 'Pós-treino', value: '150% perdido' },
              ].map(h => (
                <div key={h.label} className="bg-zinc-800/50 rounded-lg p-2.5">
                  <p className="text-sm font-bold text-cyan-400">{h.value}</p>
                  <p className="text-[10px] text-zinc-500">{h.label}</p>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-zinc-300">Eletrólitos em dias de treino intenso:</p>
              <div className="flex flex-wrap gap-2">
                {['Sódio 500-1000mg', 'Potássio 200-400mg', 'Magnésio 200-400mg'].map(e => (
                  <span key={e} className="text-[10px] bg-zinc-800 text-zinc-400 px-2 py-1 rounded-full">{e}</span>
                ))}
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* ── Weight log modal ──────────────────────────────────── */}
      {showWeightModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-800 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <p className="font-semibold text-zinc-100">Registrar Peso</p>
              <button onClick={() => setShowWeightModal(false)} aria-label="Fechar" className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="weight-kg" className="text-xs text-zinc-400 block mb-1.5">Peso (kg) *</label>
                <input type="number" step="0.1" placeholder="85.5" id="weight-kg" value={weightForm.weight_kg}
                  onChange={e => setWeightForm(f => ({ ...f, weight_kg: e.target.value }))}
                  className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
              </div>
              <div>
                <label htmlFor="weight-bf" className="text-xs text-zinc-400 block mb-1.5">Gordura Corporal (%) — opcional</label>
                <input type="number" step="0.1" placeholder="18.5" id="weight-bf" value={weightForm.body_fat_pct}
                  onChange={e => setWeightForm(f => ({ ...f, body_fat_pct: e.target.value }))}
                  className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
              </div>
              <div className="flex gap-3 pt-1">
                <Button variant="outline" className="flex-1" onClick={() => setShowWeightModal(false)}>Cancelar</Button>
                <Button className="flex-1" onClick={logWeight} disabled={savingWeight || !weightForm.weight_kg}>
                  {savingWeight ? <RefreshCw className="h-4 w-4 animate-spin" /> : 'Salvar'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Add meal modal ──────────────────────────────────── */}
      {showMealModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-800 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <p className="font-semibold text-zinc-100">Nova refeição</p>
              <button onClick={() => setShowMealModal(false)} aria-label="Fechar" className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="meal-name" className="text-xs text-zinc-400 block mb-1.5">Nome *</label>
                <input type="text" placeholder="Ex.: Almoço" id="meal-name" value={mealForm.name}
                  onChange={e => setMealForm(f => ({ ...f, name: e.target.value }))}
                  className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="meal-time" className="text-xs text-zinc-400 block mb-1.5">Horário</label>
                  <input type="text" placeholder="12h30" id="meal-time" value={mealForm.time}
                    onChange={e => setMealForm(f => ({ ...f, time: e.target.value }))}
                    className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
                </div>
                <div>
                  <label htmlFor="meal-pct" className="text-xs text-zinc-400 block mb-1.5">% calorias</label>
                  <input type="number" min="0" max="100" placeholder="30" id="meal-pct" value={mealForm.calories_pct}
                    onChange={e => setMealForm(f => ({ ...f, calories_pct: e.target.value }))}
                    className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
                </div>
              </div>
              <div>
                <label htmlFor="meal-focus" className="text-xs text-zinc-400 block mb-1.5">Foco — opcional</label>
                <input type="text" placeholder="Proteína + carbo complexo" id="meal-focus" value={mealForm.focus}
                  onChange={e => setMealForm(f => ({ ...f, focus: e.target.value }))}
                  className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
              </div>
              <div>
                <label htmlFor="meal-example" className="text-xs text-zinc-400 block mb-1.5">Exemplo de alimentos — opcional</label>
                <input type="text" placeholder="150g frango, arroz, salada" id="meal-example" value={mealForm.example}
                  onChange={e => setMealForm(f => ({ ...f, example: e.target.value }))}
                  className="w-full h-10 rounded-lg bg-zinc-800 border border-zinc-700 px-3 text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-edn-primary" />
              </div>
              <div className="flex gap-3 pt-1">
                <Button variant="outline" className="flex-1" onClick={() => setShowMealModal(false)}>Cancelar</Button>
                <Button className="flex-1" onClick={addMeal} disabled={savingMeal || !mealForm.name.trim()}>
                  {savingMeal ? <RefreshCw className="h-4 w-4 animate-spin" /> : 'Adicionar'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
      {uxWave(2) && <WeightSheet open={weightSheetOpen} onOpenChange={setWeightSheetOpen} onSaved={() => { load(); if (wave5) { invalidateJSON('/api/autopilot'); loadAutopilot(); } }} onTargetApplied={() => { invalidateJSON('/api/autopilot'); loadAutopilot(); }} />}
      {wave5 && (
        <TargetMenuSheet
          open={targetMenuOpen}
          onOpenChange={setTargetMenuOpen}
          current={{ kcal: autoNutri?.targetKcal ?? null, proteinG: autoNutri?.proteinG ?? null, tdee: autoNutri?.tdeeKcal ?? null, bmr: autoNutri?.tmbKcal ?? null, weightKg: weightMeta?.kg ?? currentWeight, gender, calculatedKcal }}
          policy={targetPolicy}
          onChanged={() => { invalidateJSON('/api/autopilot'); loadAutopilot(); }}
        />
      )}
    </div>
  );
}
