'use client';

import { useEffect, useMemo, useState } from 'react';
import { NutritionSources } from '@/components/edn/nutrition-sources';
import Link from 'next/link';
import { Save, LogOut, Zap, Bell, Shield, Trash2, Activity, Target, Dumbbell, CalendarClock, HeartPulse, User, ChevronRight, Mail } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AvatarUploader } from '@/components/edn/avatar-uploader';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { uxWave } from '@/lib/ux-flags';
import { EXERCISE_MOTION } from '@/lib/exercise-motion-flag';
const WeightSheet = dynamic(() => import('@/components/edn/weight-sheet').then((m) => m.WeightSheet), { ssr: false });
import { useRouter } from 'next/navigation';
import { xpProgress } from '@/lib/edn/progression';
import { setTrainingReminder } from '@/lib/native/notifications';
import { missingProfileItems, essentialComplete } from '@/lib/profile/completion';
import { PermissionsPanel } from '@/components/edn/first-launch-permissions';
import { clearPwaCaches } from '@/components/pwa-register';
import type { Profile, GenderType, MuscleGroup } from '@/types';
import { getJSON } from '@/lib/ui/fetch-cache';
import {
  MAIN_GOAL_LABELS, AESTHETIC_GOAL_LABELS_MALE, AESTHETIC_GOAL_LABELS_FEMALE,
  EXPERIENCE_LABELS, MUSCLE_GROUP_LABELS, EQUIPMENT_LABELS,
  TRAINING_YEARS_LABELS, SLEEP_HOURS_LABELS, SLEEP_QUALITY_LABELS,
  STRESS_LEVEL_LABELS, WORK_TYPE_LABELS, CARDIO_FREQUENCY_LABELS, CARDIO_TYPE_LABELS,
  TRAINING_LOCATION_LABELS, PREFERRED_TIME_LABELS, LIMITATION_LABELS,
  EDN_PHASE_LABELS, COMPLEXITY_LABELS,
} from '@/types';

// ────────────────────────────────────────────────────────────────────────────
// Perfil e anamnese (APEX V14 · J03) + Configurações e privacidade (J46)
// 5 abas · completude real da anamnese · peso vem da Central de dados (fonte única)
// NADA vem pré-preenchido — o atleta informa tudo ativamente
// ────────────────────────────────────────────────────────────────────────────

type TabKey = 'basico' | 'objetivos' | 'experiencia' | 'rotina' | 'saude';

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: 'basico',      label: 'Básico',      icon: <User className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: 'objetivos',   label: 'Objetivos',   icon: <Target className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: 'experiencia', label: 'Experiência', icon: <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: 'rotina',      label: 'Rotina',      icon: <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: 'saude',       label: 'Saúde',       icon: <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" /> },
];

const PRIORITY_MUSCLES: MuscleGroup[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'glutes', 'abs', 'calves'];

interface ExerciseLite { id: string; name: string; muscle_group: MuscleGroup; }

interface AnamneseForm {
  name: string; age: string; gender: string; weight_kg: string; height_cm: string; target_weight_kg: string;
  main_goal: string; aesthetic_goal: string; athlete_sport: string; priority_muscle_1: string; priority_muscle_2: string;
  experience_level: string; training_years: string;
  has_periodization_exp: boolean; knows_rir: boolean;
  has_used_top_set: boolean; has_used_back_off: boolean; has_used_deload: boolean;
  weekly_frequency: string; session_duration_min: string; preferred_time: string;
  training_location: string; available_equipment: string[];
  sleep_hours: string; sleep_quality: string; stress_level: string; work_type: string;
  cardio_frequency: string; cardio_types: string[];
  limitations: string[]; limitation_description: string;
  favorite_exercises: string[]; disliked_exercises: string[]; forbidden_exercises: string[];
  meals_per_day: string;
  dietary_pattern: string;
  food_restrictions: string[];
}

const SPORT_LABELS: Record<string, string> = {
  musculacao: 'Musculação', corrida_recreativa: 'Corrida recreativa', meia_maratona: 'Meia maratona',
  maratona: 'Maratona', triathlon: 'Triathlon', ciclismo: 'Ciclismo', natacao: 'Natação',
  futebol: 'Futebol', artes_marciais: 'Artes marciais', cross_training: 'Cross training', outro: 'Outro',
};

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Registro manual', profile: 'Perfil', evolution: 'Evolução', bioimpedance: 'Bioimpedância', wearable: 'Relógio',
  health_connect: 'Health Connect', estimated: 'Estimativa', body_measurements: 'Medidas', weight_log: 'Registro de peso',
};

const EMPTY_FORM: AnamneseForm = {
  name: '', age: '', gender: '', weight_kg: '', height_cm: '', target_weight_kg: '',
  main_goal: '', aesthetic_goal: '', athlete_sport: '', priority_muscle_1: '', priority_muscle_2: '',
  experience_level: '', training_years: '',
  has_periodization_exp: false, knows_rir: false,
  has_used_top_set: false, has_used_back_off: false, has_used_deload: false,
  weekly_frequency: '', session_duration_min: '', preferred_time: '',
  training_location: '', available_equipment: [],
  sleep_hours: '', sleep_quality: '', stress_level: '', work_type: '',
  cardio_frequency: '', cardio_types: [],
  limitations: [], limitation_description: '',
  favorite_exercises: [], disliked_exercises: [], forbidden_exercises: [],
  meals_per_day: '',
  dietary_pattern: '',
  food_restrictions: [],
};

// Sincroniza o campo legado `goal` (enum) a partir do main_goal da anamnese
function mainGoalToLegacyGoal(mainGoal: string): string | undefined {
  const map: Record<string, string> = { fat_loss: 'weight_loss', hypertrophy: 'hypertrophy', recomposition: 'definition', performance: 'strength' };
  return map[mainGoal];
}

const br1 = (v: number) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
function agoLabel(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`;
}

const inputCls = 'flex h-11 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary';
const chipCls = (active: boolean) =>
  `inline-flex min-h-[44px] items-center px-3 rounded-full text-xs font-medium border transition-colors ${active ? 'bg-edn-primary/20 text-edn-primary-soft border-edn-primary/40' : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:border-zinc-600'}`;

function SelectField({ id, label, value, onChange, options, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; options: Record<string, string>; placeholder?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11 bg-zinc-800 border-zinc-700 text-zinc-100">
          <SelectValue placeholder={placeholder ?? 'Selecionar…'} />
        </SelectTrigger>
        <SelectContent className="bg-zinc-800 border-zinc-700">
          {Object.entries(options).map(([k, v]) => (
            <SelectItem key={k} value={k} className="text-zinc-100">{v}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function BoolToggle({ label, value, onToggle }: { label: string; value: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={value} onClick={onToggle} className={chipCls(value)}>
      {value ? <span aria-hidden="true">✓ </span> : null}{label}
    </button>
  );
}

function SwitchRow({ label, sub, checked, onChange }: { label: string; sub: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm text-zinc-200">{label}</p>
        <p className="text-xs text-zinc-500">{sub}</p>
      </div>
      <button type="button" onClick={() => onChange(!checked)} role="switch" aria-checked={checked} aria-label={label}
        className="inline-flex min-h-[44px] min-w-[52px] shrink-0 items-center justify-center">
        <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-edn-primary' : 'bg-zinc-700'}`}>
          <span className={`inline-block h-4 w-4 transform rounded-full shadow transition-transform ${checked ? 'translate-x-6 bg-edn-on-primary' : 'translate-x-1 bg-zinc-300'}`} />
        </span>
      </button>
    </div>
  );
}

export default function PerfilPage() {
  const supabase = createClient();
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [xp, setXp] = useState({ xp_total: 0, level: 1 });
  const [email, setEmail] = useState('');
  const [tab, setTab] = useState<TabKey>('basico');
  const [form, setForm] = useState<AnamneseForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [hasBio, setHasBio] = useState(false);
  const [bioSummary, setBioSummary] = useState<string | null>(null);
  const [weightProv, setWeightProv] = useState<{ source: string; measuredAtISO: string | null } | null>(null);
  // Onda 2: folha "Registrar peso" aberta daqui; reloadTick recarrega o perfil depois de salvar.
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [evaluation, setEvaluation] = useState<{ phase?: string; recovery_score?: number; progression_potential?: number; recommended_complexity?: string; profile_completion_pct?: number } | null>(null);
  const [exercises, setExercises] = useState<ExerciseLite[]>([]);
  const [exSearch, setExSearch] = useState('');
  const [showInRanking, setShowInRanking] = useState(true);
  const [notifTraining, setNotifTraining] = useState(true);
  const [notifChallenge, setNotifChallenge] = useState(true);
  const [notifLevel, setNotifLevel] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setEmail(user.email ?? '');

      const [{ data: prof }, { data: xpData }, { data: bio }, { data: exList }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).single(),
        supabase.from('user_xp').select('xp_total, level').eq('user_id', user.id).maybeSingle(),
        supabase.from('bioimpedance_data').select('weight_kg, body_fat_pct, skeletal_muscle_mass_kg, basal_metabolic_rate_kcal, measured_at').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('exercises').select('id, name, muscle_group').order('name'),
      ]);

      if (prof) {
        const p = prof as Profile;
        setProfile(p);
        /* eslint-disable @typescript-eslint/no-explicit-any */
        setShowInRanking((prof as any).show_in_ranking ?? true);
        setNotifTraining((prof as any).notif_training ?? true);
        setNotifChallenge((prof as any).notif_challenge ?? true);
        setNotifLevel((prof as any).notif_level ?? true);
        setForm({
          name: p.name ?? '',
          age: p.age?.toString() ?? '',
          gender: p.gender ?? '',
          weight_kg: p.weight_kg?.toString() ?? '',
          target_weight_kg: (p as any).target_weight_kg?.toString() ?? '',
          height_cm: p.height_cm?.toString() ?? '',
          main_goal: p.main_goal ?? '',
          aesthetic_goal: p.aesthetic_goal ?? '',
          athlete_sport: (p as any).athlete_sport ?? '',
          /* eslint-enable @typescript-eslint/no-explicit-any */
          priority_muscle_1: p.priority_muscle_1 ?? '',
          priority_muscle_2: p.priority_muscle_2 ?? '',
          experience_level: p.experience_level ?? '',
          training_years: p.training_years ?? '',
          has_periodization_exp: p.has_periodization_exp ?? false,
          knows_rir: p.knows_rir ?? false,
          has_used_top_set: p.has_used_top_set ?? false,
          has_used_back_off: p.has_used_back_off ?? false,
          has_used_deload: p.has_used_deload ?? false,
          weekly_frequency: p.weekly_frequency?.toString() ?? '',
          session_duration_min: p.session_duration_min?.toString() ?? '',
          preferred_time: p.preferred_time ?? '',
          training_location: p.training_location ?? '',
          available_equipment: (p.available_equipment as string[]) ?? [],
          sleep_hours: p.sleep_hours ?? '',
          sleep_quality: p.sleep_quality ?? '',
          stress_level: p.stress_level ?? '',
          work_type: p.work_type ?? '',
          cardio_frequency: p.cardio_frequency ?? '',
          cardio_types: (p.cardio_types as string[]) ?? [],
          limitations: (p.limitations as string[]) ?? [],
          limitation_description: p.limitation_description ?? '',
          favorite_exercises: (p.favorite_exercises as string[]) ?? [],
          disliked_exercises: (p.disliked_exercises as string[]) ?? [],
          forbidden_exercises: (p.forbidden_exercises as string[]) ?? [],
          meals_per_day: p.meals_per_day?.toString() ?? '',
          dietary_pattern: (p as { dietary_pattern?: string|null }).dietary_pattern ?? '',
          food_restrictions: (p as { food_restrictions?: string[]|null }).food_restrictions ?? [],
        });
        setEvaluation({
          phase: p.edn_phase ?? undefined,
          progression_potential: p.progression_potential ?? undefined,
          recommended_complexity: p.recommended_complexity ?? undefined,
          profile_completion_pct: p.profile_completion_pct ?? undefined,
        });
      }
      if (xpData) setXp(xpData);
      if (bio) {
        setHasBio(true);
        const parts = [
          bio.weight_kg ? `${br1(bio.weight_kg)} kg` : null,
          bio.body_fat_pct ? `gordura ${br1(bio.body_fat_pct)}%` : null,
          bio.skeletal_muscle_mass_kg ? `músculo ${br1(bio.skeletal_muscle_mass_kg)} kg` : null,
          bio.basal_metabolic_rate_kcal ? `TMB ${br1(bio.basal_metabolic_rate_kcal)} kcal` : null,
        ].filter(Boolean);
        setBioSummary(parts.join(' · '));
      }
      if (exList) setExercises(exList as ExerciseLite[]);

      // Peso canônico (fonte única): o Perfil mostra o MESMO valor que Início/Evolução/Central de dados.
      // Ele é só leitura aqui — atualiza-se registrando peso em Evolução (nada é sobrescrito).
      try {
        const bs = await getJSON('/api/body-state').catch(() => null);
        const cw = bs?.bodyState?.currentWeightKg;
        if (cw?.value != null) {
          setForm((f) => ({ ...f, weight_kg: String(cw.value) }));
          setWeightProv({ source: cw.source, measuredAtISO: cw.measuredAtISO ?? null });
        }
      } catch { /* best-effort */ }
    }
    load();
  }, [reloadTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const completionPct = evaluation?.profile_completion_pct ?? profile?.profile_completion_pct ?? 0;
  const profileReady = completionPct >= 80;
  // QW-17: o que ainda falta na anamnese, pelo mesmo critério da pontuação do servidor
  // (profile_completion_pct). Só leitura do formulário; nada é recalculado no banco.
  // Onda 7: fonte única em src/lib/profile/completion.ts (também usada pelo onboarding).
  const missingItems: Array<{ label: string; href?: string }> = missingProfileItems(
    { ...form, weekly_frequency: form.weekly_frequency, limitations: form.limitations.length ? form.limitations : (profile?.limitations ?? null) },
    { hasBio },
  ).map((m) => ({ label: m.label, href: uxWave(7) ? m.href : (m.key === 'weight_kg' ? '/app/evolucao?tab=peso' : m.key === 'bio' ? '/app/evolucao' : undefined) }));
  const essentialDone = essentialComplete({ ...form, limitations: form.limitations.length ? form.limitations : (profile?.limitations ?? null) });

  const set = (k: keyof AnamneseForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const setInput = (k: keyof AnamneseForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggleBool = (k: keyof AnamneseForm) => setForm((f) => ({ ...f, [k]: !f[k] }));
  const toggleInList = (k: 'available_equipment' | 'cardio_types' | 'limitations' | 'favorite_exercises' | 'disliked_exercises' | 'forbidden_exercises' | 'food_restrictions', value: string) =>
    setForm((f) => {
      const list = f[k] as string[];
      return { ...f, [k]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value] };
    });

  async function saveProfile() {
    if (saving) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }

    if (form.priority_muscle_1 && form.priority_muscle_1 === form.priority_muscle_2) {
      toast.error('As duas prioridades musculares devem ser diferentes');
      setTab('objetivos');
      setSaving(false);
      return;
    }

    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      name: form.name,
      age: form.age ? parseInt(form.age) : null,
      gender: (form.gender as GenderType) || null,
      // peso: espelha o valor canônico (só leitura nesta tela) — não cria medição nova
      weight_kg: form.weight_kg ? parseFloat(form.weight_kg) : null,
      target_weight_kg: form.target_weight_kg ? parseFloat(form.target_weight_kg) : null,
      height_cm: form.height_cm ? parseFloat(form.height_cm) : null,
      main_goal: form.main_goal || null,
      goal: form.main_goal ? mainGoalToLegacyGoal(form.main_goal) : undefined,
      aesthetic_goal: form.aesthetic_goal || null,
      athlete_sport: form.athlete_sport || null,
      priority_muscle_1: form.priority_muscle_1 || null,
      priority_muscle_2: form.priority_muscle_2 || null,
      experience_level: form.experience_level || null,
      training_years: form.training_years || null,
      has_periodization_exp: form.has_periodization_exp,
      knows_rir: form.knows_rir,
      has_used_top_set: form.has_used_top_set,
      has_used_back_off: form.has_used_back_off,
      has_used_deload: form.has_used_deload,
      weekly_frequency: form.weekly_frequency ? parseInt(form.weekly_frequency) : null,
      session_duration_min: form.session_duration_min ? parseInt(form.session_duration_min) : null,
      preferred_time: form.preferred_time || null,
      training_location: form.training_location || null,
      available_equipment: form.available_equipment,
      sleep_hours: form.sleep_hours || null,
      sleep_quality: form.sleep_quality || null,
      stress_level: form.stress_level || null,
      work_type: form.work_type || null,
      cardio_frequency: form.cardio_frequency || null,
      cardio_types: form.cardio_types,
      limitations: form.limitations,
      limitation_description: form.limitation_description || null,
      favorite_exercises: form.favorite_exercises,
      disliked_exercises: form.disliked_exercises,
      forbidden_exercises: form.forbidden_exercises,
      meals_per_day: form.meals_per_day ? parseInt(form.meals_per_day) : null,
      show_in_ranking: showInRanking,
      notif_training: notifTraining,
      notif_challenge: notifChallenge,
      notif_level: notifLevel,
    });

    if (error) { toast.error('Erro ao salvar perfil'); setSaving(false); return; }

    // NU-27: alimentação em UPDATE separado — as colunas são aditivas, e um
    // banco anterior à migração não pode derrubar o resto do perfil.
    try {
      await supabase.from('profiles')
        .update({ dietary_pattern: form.dietary_pattern || null, food_restrictions: form.food_restrictions })
        .eq('id', user.id);
    } catch { /* colunas ainda não existem */ }

    // Lembrete diário de treino no Android (APEX V14 · M-07): no horário habitual do atleta
    const reminderHour = form.preferred_time === 'morning' ? 7 : form.preferred_time === 'afternoon' ? 16 : 18;
    setTrainingReminder(notifTraining, reminderHour).catch(() => {});

    // Avaliação automática EDN
    const { data: evalData, error: evalErr } = await supabase.rpc('evaluate_athlete', { p_user_id: user.id });
    if (!evalErr && evalData) {
      setEvaluation(evalData as typeof evaluation);
      const pct = (evalData as { profile_completion_pct?: number }).profile_completion_pct ?? 0;
      if (pct >= 80) toast.success(`Perfil salvo. Anamnese ${pct}% completa.`);
      else toast.success(`Perfil salvo. Anamnese ${pct}% completa — com 80% ou mais, o gerador e o Coach ficam mais precisos.`);
    } else {
      toast.success('Perfil salvo');
    }
    setSaving(false);
  }

  async function handleDeleteAccount() {
    if (deleteText.trim().toUpperCase() !== 'EXCLUIR') return;
    setDeleting(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setDeleting(false); return; }
    try {
      const res = await fetch('/api/delete-account', { method: 'POST' });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; authDeleted?: boolean; errors?: Record<string, string> };
      // QW-11: só deslogamos quando o login foi de fato apagado. Se a API falhou (500, 401, rede),
      // a conta continua existindo e o atleta precisa saber disso em vez de ser jogado para fora.
      if (!res.ok && res.status !== 207) {
        console.error('[delete-account]', res.status, body);
        toast.error('Não foi possível excluir a conta. Nada foi apagado. Tente de novo ou fale com o treinador.');
        setDeleting(false);
        return;
      }
      if (!body.authDeleted) {
        console.error('[delete-account] auth não excluído', body.errors);
        toast.error('Não foi possível excluir a conta por completo. Seu acesso continua ativo. Tente de novo ou fale com o treinador.');
        setDeleting(false);
        return;
      }
      if (body.ok === false) {
        // 207 com login apagado: purga parcial de dados; o logout é correto porque a conta já não existe.
        console.warn('[delete-account] purga parcial', body.errors);
        toast.success('Conta excluída. Alguns dados podem levar alguns minutos para sumir.');
      } else {
        toast.success('Conta e todos os dados excluídos');
      }
    } catch (e) {
      console.error('[delete-account]', e);
      toast.error('Não foi possível excluir a conta. Verifique a conexão e tente de novo.');
      setDeleting(false);
      return;
    }
    await supabase.auth.signOut();
    router.push('/');
    setDeleting(false);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    // Onda 7 (O-D6): nada do atleta fica no aparelho depois de sair (service worker e caches).
    if (uxWave(7)) await clearPwaCaches();
    router.push('/login');
  }

  const progress = xpProgress(xp.xp_total);
  const aestheticLabels = form.gender === 'female' ? AESTHETIC_GOAL_LABELS_FEMALE : AESTHETIC_GOAL_LABELS_MALE;

  const filteredExercises = useMemo(() => {
    const q = exSearch.trim().toLowerCase();
    if (!q) return [];
    return exercises.filter((e) => e.name.toLowerCase().includes(q)).slice(0, 8);
  }, [exSearch, exercises]);

  const exName = (id: string) => exercises.find((e) => e.id === id)?.name ?? '—';
  const samePriority = !!form.priority_muscle_1 && form.priority_muscle_1 === form.priority_muscle_2;

  const card = 'rounded-xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5';
  const h2 = 'text-sm font-semibold text-zinc-100';

  return (
    <div className="space-y-4 animate-in fade-in-0 duration-300 max-w-5xl pb-10">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-zinc-100">Perfil</h1>
          <p className="text-sm text-zinc-400 mt-0.5">Anamnese {completionPct}% completa. Ela alimenta o gerador de treinos e o Coach.</p>
        </div>
        <button type="button" onClick={saveProfile} disabled={saving}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-edn-primary px-4 text-sm font-bold text-edn-on-primary disabled:opacity-60">
          <Save className="h-4 w-4" aria-hidden="true" />{saving ? 'Salvando…' : 'Salvar'}
        </button>
      </div>

      {/* Completude da anamnese */}
      <section aria-label="Anamnese" className={card}>
        <div className="flex items-center justify-between text-sm">
          <span className="text-zinc-300">Anamnese</span>
          <b className="tabular-nums text-zinc-100">{completionPct}%</b>
        </div>
        <div className="mt-2 h-2 w-full rounded-full bg-zinc-800 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completionPct} aria-label="Completude da anamnese">
          <div className={`h-full rounded-full transition-all ${profileReady ? 'bg-edn-success' : 'bg-edn-warning'}`} style={{ width: `${completionPct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-zinc-500">
          {profileReady ? 'Anamnese suficiente para prescrição personalizada.' : 'Abaixo de 80 %, o app ainda não gera plano de treino; o Coach responde com menos precisão.'}
        </p>
        {uxWave(7) && !essentialDone && (
          <Link href="/app/onboarding" className="mt-2 inline-flex min-h-[44px] items-center gap-1 rounded-full bg-edn-primary px-4 text-xs font-bold text-edn-on-primary">
            Completar os primeiros passos <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
        {!profileReady && missingItems.length > 0 && (
          <div className="mt-2 text-xs text-zinc-400">
            <p className="font-semibold text-zinc-300">O que falta:</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {missingItems.map((it) => (
                <li key={it.label} className="before:mr-1 before:content-['•'] before:text-zinc-600">
                  {it.href ? <Link href={it.href} className="underline underline-offset-2 hover:text-zinc-200">{it.label}</Link> : it.label}
                </li>
              ))}
            </ul>
          </div>
        )}
        {evaluation?.phase && (
          <div className="flex flex-wrap gap-2 mt-3">
            <Badge className="bg-edn-primary/15 text-edn-primary border-edn-primary/30">
              <Activity className="h-3 w-3 mr-1" aria-hidden="true" /> Fase: {EDN_PHASE_LABELS[evaluation.phase as keyof typeof EDN_PHASE_LABELS] ?? evaluation.phase}
            </Badge>
            {typeof evaluation.recovery_score === 'number' && (
              <Badge className="bg-purple-600/15 text-purple-400 border-purple-600/30">Recuperação {evaluation.recovery_score}/100</Badge>
            )}
            {typeof evaluation.progression_potential === 'number' && (
              <Badge className="bg-emerald-600/15 text-emerald-400 border-emerald-600/30">Potencial {evaluation.progression_potential}/100</Badge>
            )}
            {evaluation.recommended_complexity && (
              <Badge className="bg-zinc-600/15 text-zinc-300 border-zinc-600/30">
                Complexidade: {COMPLEXITY_LABELS[evaluation.recommended_complexity as keyof typeof COMPLEXITY_LABELS] ?? evaluation.recommended_complexity}
              </Badge>
            )}
          </div>
        )}
      </section>

      {/* Abas da anamnese */}
      <section aria-label="Anamnese esportiva" className={`${card} space-y-4`}>
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Seções do perfil">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`panel-${t.key}`}
              onClick={() => setTab(t.key)}
              className={`flex min-h-[44px] shrink-0 items-center gap-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${tab === t.key ? 'bg-edn-primary text-edn-on-primary' : 'bg-zinc-800 text-zinc-300 hover:text-zinc-100'}`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {/* ── Básico ── */}
          {tab === 'basico' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-4">
                <AvatarUploader
                  initialUrl={profile?.avatar_url}
                  name={form.name}
                  onChange={(u) => setProfile((p) => (p ? { ...p, avatar_url: u } : p))}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-zinc-100 text-lg truncate">{form.name || 'Atleta'}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <Badge className="bg-edn-primary/15 text-edn-primary border-edn-primary/30">
                      <Zap className="h-3 w-3 mr-1" aria-hidden="true" /> Nível {progress.level}
                    </Badge>
                    <span className="text-xs text-zinc-400 tabular-nums">{xp.xp_total.toLocaleString('pt-BR')} XP</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full max-w-[12rem] rounded-full bg-zinc-800">
                    <div className="h-full rounded-full bg-edn-primary" style={{ width: `${progress.pct}%` }} />
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">{progress.current.toLocaleString('pt-BR')}/{progress.needed.toLocaleString('pt-BR')} XP para o nível {progress.level + 1}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="p-name">Nome</Label>
                  <input id="p-name" value={form.name} onChange={setInput('name')} placeholder="Seu nome" autoComplete="name" className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-age">Idade</Label>
                  <input id="p-age" type="number" inputMode="numeric" value={form.age} onChange={setInput('age')} placeholder="25" min={1} className={inputCls} />
                </div>
                <SelectField id="p-gender" label="Sexo" value={form.gender} onChange={set('gender')} options={{ male: 'Masculino', female: 'Feminino', other: 'Outro' }} />
                <div className="space-y-1.5">
                  <Label htmlFor="p-height">Altura (cm)</Label>
                  <input id="p-height" type="number" inputMode="numeric" value={form.height_cm} onChange={setInput('height_cm')} placeholder="175" min={1} className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-meals">Refeições por dia</Label>
                  <input id="p-meals" type="number" inputMode="numeric" value={form.meals_per_day} onChange={setInput('meals_per_day')} placeholder="3" min={1} className={inputCls} />
                </div>
                {/* NU-27: o motor de nutrição não sabia o que você come — a meta
                    de proteína saía em frango e whey para quem é vegano. */}
                <SelectField id="p-diet" label="Padrão alimentar" value={form.dietary_pattern} onChange={set('dietary_pattern')} options={{ omnivoro: 'Como de tudo', vegetariano: 'Vegetariano', vegano: 'Vegano', outro: 'Outro' }} />
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-medium text-zinc-300">Restrições alimentares</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries({ lactose: 'Lactose', gluten: 'Glúten', ovo: 'Ovo', soja: 'Soja', peixe: 'Peixe', frutos_do_mar: 'Frutos do mar', amendoim: 'Amendoim' }).map(([k, v]) => (
                      <button key={k} type="button" aria-pressed={form.food_restrictions.includes(k)} onClick={() => toggleInList('food_restrictions', k)} className={chipCls(form.food_restrictions.includes(k))}>{v}</button>
                    ))}
                  </div>
                  <p className="text-xs text-zinc-500">As calorias e a proteína não mudam com isso — mudam as fontes sugeridas. Alergia grave ou condição clínica: fale com um profissional de saúde.</p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <span className="text-sm font-medium text-zinc-300">Peso atual</span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2.5">
                    {form.weight_kg
                      ? <b className="tabular-nums text-zinc-100">{br1(parseFloat(form.weight_kg))} kg</b>
                      : <span className="text-sm text-zinc-400">Sem registro de peso</span>}
                    {weightProv && <span className="text-xs text-zinc-500">· {SOURCE_LABELS[weightProv.source] ?? weightProv.source}{weightProv.measuredAtISO ? ` · ${agoLabel(weightProv.measuredAtISO)}` : ''}</span>}
                    <span className="text-xs text-zinc-500">· <Link href="/app/dados" className="underline underline-offset-2 hover:text-zinc-300">Central de dados</Link></span>
                    {uxWave(2) ? (
                      <button type="button" onClick={() => setWeightSheetOpen(true)} className="ml-auto inline-flex min-h-[44px] items-center text-xs font-semibold text-edn-primary hover:underline">
                        {form.weight_kg ? 'Atualizar peso' : 'Registrar peso'}
                      </button>
                    ) : (
                      <Link href="/app/evolucao?tab=peso" className="ml-auto inline-flex min-h-[44px] items-center text-xs font-semibold text-edn-primary hover:underline">
                        {form.weight_kg ? 'Atualizar peso' : 'Registrar peso'}
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              <div className={`rounded-lg border p-4 ${hasBio ? 'border-edn-success/30 bg-edn-success/5' : 'border-zinc-700 bg-zinc-800/50'}`}>
                <p className="text-sm font-semibold text-zinc-100 mb-1">Composição corporal</p>
                {hasBio ? (
                  <>
                    <p className="text-xs text-edn-success">✓ Bioimpedância encontrada — usada pelo gerador e pelo Coach</p>
                    {bioSummary && <p className="text-xs text-zinc-400 mt-1">{bioSummary}</p>}
                  </>
                ) : (
                  <p className="text-xs text-zinc-400">Sem bioimpedância. Importe uma em <Link href="/app/evolucao" className="underline underline-offset-2">Evolução</Link> ou mantenha o peso atualizado.</p>
                )}
              </div>
            </div>
          )}

          {/* ── Objetivos ── */}
          {tab === 'objetivos' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField id="p-goal" label="Objetivo principal" value={form.main_goal} onChange={set('main_goal')} options={MAIN_GOAL_LABELS as Record<string, string>} />
                <SelectField id="p-aesthetic" label="Objetivo estético" value={form.aesthetic_goal} onChange={set('aesthetic_goal')} options={aestheticLabels as Record<string, string>} placeholder={form.gender ? 'Selecionar…' : 'Informe o sexo primeiro'} />
                <SelectField id="p-sport" label="Modalidade esportiva" value={form.athlete_sport} onChange={set('athlete_sport')} options={SPORT_LABELS} />
                <div className="space-y-1.5">
                  <Label htmlFor="p-target">Peso meta (kg)</Label>
                  <input id="p-target" type="number" inputMode="decimal" value={form.target_weight_kg} onChange={setInput('target_weight_kg')} placeholder="ex.: 82" min={1} className={inputCls} />
                </div>
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-zinc-300">Prioridades musculares <span className="text-xs font-normal text-zinc-500">(até 2 — recebem mais frequência e volume)</span></p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <SelectField id="p-pm1" label="Prioridade 1" value={form.priority_muscle_1} onChange={set('priority_muscle_1')} options={Object.fromEntries(PRIORITY_MUSCLES.map((m) => [m, MUSCLE_GROUP_LABELS[m]]))} />
                  <div>
                    <SelectField id="p-pm2" label="Prioridade 2" value={form.priority_muscle_2} onChange={set('priority_muscle_2')} options={Object.fromEntries(PRIORITY_MUSCLES.filter((m) => m !== form.priority_muscle_1).map((m) => [m, MUSCLE_GROUP_LABELS[m]]))} />
                    {samePriority && <p className="mt-1 text-xs text-edn-danger" role="alert">Escolha um grupo diferente da prioridade 1</p>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Experiência ── */}
          {tab === 'experiencia' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField id="p-level" label="Nível" value={form.experience_level} onChange={set('experience_level')} options={EXPERIENCE_LABELS as Record<string, string>} />
                <SelectField id="p-years" label="Tempo de treino" value={form.training_years} onChange={set('training_years')} options={TRAINING_YEARS_LABELS as Record<string, string>} />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium text-zinc-300">Conhecimento técnico</p>
                <div className="flex flex-wrap gap-2">
                  <BoolToggle label="Já treinei com periodização" value={form.has_periodization_exp} onToggle={() => toggleBool('has_periodization_exp')} />
                  <BoolToggle label="Conheço RIR" value={form.knows_rir} onToggle={() => toggleBool('knows_rir')} />
                  <BoolToggle label="Já usei top set" value={form.has_used_top_set} onToggle={() => toggleBool('has_used_top_set')} />
                  <BoolToggle label="Já usei back-off" value={form.has_used_back_off} onToggle={() => toggleBool('has_used_back_off')} />
                  <BoolToggle label="Já fiz deload" value={form.has_used_deload} onToggle={() => toggleBool('has_used_deload')} />
                </div>
              </div>
            </div>
          )}

          {/* ── Rotina ── */}
          {tab === 'rotina' && (
            <div className="space-y-5">
              <h2 className={h2}>Disponibilidade</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <SelectField id="p-freq" label="Treinos por semana" value={form.weekly_frequency} onChange={set('weekly_frequency')} options={{ '2': '2', '3': '3', '4': '4', '5': '5', '6': '6' }} />
                <SelectField id="p-dur" label="Tempo por sessão" value={form.session_duration_min} onChange={set('session_duration_min')} options={{ '30': '30 min', '45': '45 min', '60': '60 min', '75': '75 min', '90': '90 min' }} />
                <SelectField id="p-time" label="Horário habitual" value={form.preferred_time} onChange={set('preferred_time')} options={PREFERRED_TIME_LABELS as Record<string, string>} />
              </div>

              <h2 className={`${h2} pt-1`}>Estrutura disponível</h2>
              <SelectField id="p-loc" label="Onde treina?" value={form.training_location} onChange={set('training_location')} options={TRAINING_LOCATION_LABELS as Record<string, string>} />
              <div className="space-y-2">
                <p className="text-sm font-medium text-zinc-300">Equipamentos disponíveis</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(EQUIPMENT_LABELS).map(([k, v]) => (
                    <button key={k} type="button" aria-pressed={form.available_equipment.includes(k)} onClick={() => toggleInList('available_equipment', k)} className={chipCls(form.available_equipment.includes(k))}>{v}</button>
                  ))}
                </div>
              </div>

              <h2 className={`${h2} pt-1`}>Cardio</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField id="p-cfreq" label="Frequência atual" value={form.cardio_frequency} onChange={set('cardio_frequency')} options={CARDIO_FREQUENCY_LABELS as Record<string, string>} />
                <div className="space-y-2">
                  <p className="text-sm font-medium text-zinc-300">Tipos</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(CARDIO_TYPE_LABELS).map(([k, v]) => (
                      <button key={k} type="button" aria-pressed={form.cardio_types.includes(k)} onClick={() => toggleInList('cardio_types', k)} className={chipCls(form.cardio_types.includes(k))}>{v}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Saúde ── */}
          {tab === 'saude' && (
            <div className="space-y-5">
              <Link href="/app/condicoes" className="flex min-h-[56px] items-center gap-3 rounded-lg border border-edn-cardio/30 bg-edn-cardio/5 px-3 py-2.5 hover:border-edn-cardio/60">
                <Shield className="h-5 w-5 shrink-0 text-edn-cardio" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-zinc-100">Condições físicas e restrições</span>
                  <span className="block text-xs text-zinc-400">Laudos, desconfortos e exames de imagem ficam em Condições.</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
              </Link>

              <h2 className={h2}>Recuperação</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SelectField id="p-sleep" label="Horas de sono" value={form.sleep_hours} onChange={set('sleep_hours')} options={SLEEP_HOURS_LABELS as Record<string, string>} />
                <SelectField id="p-sleepq" label="Qualidade do sono" value={form.sleep_quality} onChange={set('sleep_quality')} options={SLEEP_QUALITY_LABELS as Record<string, string>} />
                <SelectField id="p-stress" label="Nível de estresse" value={form.stress_level} onChange={set('stress_level')} options={STRESS_LEVEL_LABELS as Record<string, string>} />
                <SelectField id="p-work" label="Tipo de trabalho" value={form.work_type} onChange={set('work_type')} options={WORK_TYPE_LABELS as Record<string, string>} />
              </div>

              <h2 className={`${h2} pt-1`}>Limitações</h2>
              <div className="flex flex-wrap gap-2">
                {Object.entries(LIMITATION_LABELS).map(([k, v]) => (
                  <button key={k} type="button" aria-pressed={form.limitations.includes(k)} onClick={() => toggleInList('limitations', k)} className={chipCls(form.limitations.includes(k))}>{v}</button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-limdesc">Descreva sua limitação (opcional)</Label>
                <textarea
                  id="p-limdesc"
                  value={form.limitation_description}
                  onChange={(e) => setForm((f) => ({ ...f, limitation_description: e.target.value }))}
                  placeholder="Ex.: dor no ombro direito ao elevar acima de 90°"
                  rows={2}
                  className="flex w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-edn-primary resize-none"
                />
              </div>

              <h2 className={`${h2} pt-1`}>Preferências de exercícios</h2>
              <div className="space-y-1.5">
                <Label htmlFor="p-exsearch">Buscar exercício na biblioteca</Label>
                <input id="p-exsearch" value={exSearch} onChange={(e) => setExSearch(e.target.value)} placeholder="Ex.: barra fixa, supino…" className={inputCls} />
                {filteredExercises.length > 0 && (
                  <div className="rounded-lg border border-zinc-700 bg-zinc-800 divide-y divide-zinc-700/60 overflow-hidden">
                    {filteredExercises.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between px-3 py-1.5 gap-2">
                        <div className="min-w-0">
                          <p className="text-sm text-zinc-200 truncate">{ex.name}</p>
                          <p className="text-[11px] text-zinc-500">{MUSCLE_GROUP_LABELS[ex.muscle_group]}</p>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <button type="button" aria-label={`Favorito: ${ex.name}`} aria-pressed={form.favorite_exercises.includes(ex.id)} onClick={() => toggleInList('favorite_exercises', ex.id)} className={`min-h-[44px] min-w-[44px] rounded text-xs font-semibold border ${form.favorite_exercises.includes(ex.id) ? 'bg-edn-success/20 text-edn-success border-edn-success/40' : 'bg-zinc-900 text-zinc-400 border-zinc-700'}`}>♥</button>
                          <button type="button" aria-label={`Não gosto: ${ex.name}`} aria-pressed={form.disliked_exercises.includes(ex.id)} onClick={() => toggleInList('disliked_exercises', ex.id)} className={`min-h-[44px] min-w-[44px] rounded text-xs font-semibold border ${form.disliked_exercises.includes(ex.id) ? 'bg-edn-warning/20 text-edn-warning border-edn-warning/40' : 'bg-zinc-900 text-zinc-400 border-zinc-700'}`}>✕</button>
                          <button type="button" aria-label={`Proibido (nunca sugerir): ${ex.name}`} aria-pressed={form.forbidden_exercises.includes(ex.id)} onClick={() => toggleInList('forbidden_exercises', ex.id)} className={`min-h-[44px] min-w-[44px] rounded text-xs font-semibold border ${form.forbidden_exercises.includes(ex.id) ? 'bg-edn-danger/20 text-edn-danger border-edn-danger/40' : 'bg-zinc-900 text-zinc-400 border-zinc-700'}`}>⛔</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {([['favorite_exercises', 'Favoritos', 'text-edn-success'], ['disliked_exercises', 'Não gosto', 'text-edn-warning'], ['forbidden_exercises', 'Proibidos — nunca sugeridos', 'text-edn-danger']] as const).map(([key, label, color]) => (
                (form[key] as string[]).length > 0 && (
                  <div key={key} className="space-y-1.5">
                    <p className={`text-xs font-semibold ${color}`}>{label}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(form[key] as string[]).map((id) => (
                        <button key={id} type="button" aria-label={`Remover ${exName(id)} de ${label}`} onClick={() => toggleInList(key, id)} className="inline-flex min-h-[44px] items-center px-3 rounded-full text-xs bg-zinc-800 text-zinc-300 border border-zinc-700 hover:border-edn-danger/50">
                          {exName(id)} ✕
                        </button>
                      ))}
                    </div>
                  </div>
                )
              ))}
            </div>
          )}
        </div>

        <button type="button" onClick={saveProfile} disabled={saving}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-edn-primary text-sm font-bold text-edn-on-primary disabled:opacity-60">
          <Save className="h-4 w-4" aria-hidden="true" />{saving ? 'Salvando…' : 'Salvar perfil'}
        </button>
      </section>

      {/* Configurações e privacidade (J46) */}
      <h2 className="pt-2 text-lg font-bold text-zinc-100">Configurações</h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section aria-label="Privacidade" className={card}>
            <h3 className={`${h2} mb-1 flex items-center gap-2`}><Shield className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Privacidade</h3>
            <div className="divide-y divide-zinc-800">
              <SwitchRow label="Aparecer no ranking" sub="Outros veem seu score, nunca dados corporais" checked={showInRanking} onChange={setShowInRanking} />
            </div>
          </section>
          <section aria-label="Notificações" className={card}>
            <h3 className={`${h2} mb-1 flex items-center gap-2`}><Bell className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Notificações</h3>
            <div className="divide-y divide-zinc-800">
              <SwitchRow label="Lembrete de treino" sub="Aviso diário no seu horário habitual (Android)" checked={notifTraining} onChange={setNotifTraining} />
              {/* Onda 7 (O-D9): estes dois avisos ainda não são enviados por nenhum código; só aparecem quando existirem. */}
              {!uxWave(7) && <SwitchRow label="Desafio perto do prazo" sub="Quando um desafio vence em até 2 dias" checked={notifChallenge} onChange={setNotifChallenge} />}
              {!uxWave(7) && <SwitchRow label="Subiu de nível" sub="Ao atingir um novo nível de XP" checked={notifLevel} onChange={setNotifLevel} />}
            </div>
          </section>
          <p className="text-xs text-zinc-500">Privacidade e notificações valem depois de tocar em Salvar.</p>
          {uxWave(7) && (
            <section aria-label="Dispositivos e permissões" className={card}>
              <h3 className={`${h2} mb-1 flex items-center gap-2`}><Shield className="h-4 w-4 text-zinc-400" aria-hidden="true" /> Dispositivos e permissões</h3>
              <p className="mb-2 text-xs text-zinc-500">Cada permissão é pedida só quando você usa o recurso. Negou sem querer? Dá para permitir de novo aqui.</p>
              <PermissionsPanel />
              <Link href="/app/dispositivos" className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-edn-primary hover:underline">
                Relógio, Strava e sincronização <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              {/* Fase 24 · Exercise Motion: só aparece com a flag ligada (docs/exercise-motion/10 §5) */}
              {EXERCISE_MOTION && (
                <Link href="/app/perfil/animacoes-offline" className="mt-1 flex min-h-[44px] items-center gap-1 text-xs font-semibold text-edn-primary hover:underline">
                  Animações offline <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </section>
          )}
          <section aria-label="Fontes dos dados nutricionais" className={card}>
            <h3 className={`${h2} mb-2`}>Fontes dos dados nutricionais</h3>
            <NutritionSources />
          </section>
        </div>

        <section aria-label="Conta" className={`${card} h-fit`}>
          <h3 className={`${h2} mb-2`}>Conta</h3>
          <div className="flex items-center gap-3 py-2">
            <Mail className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm text-zinc-200">E-mail</p>
              <p className="text-xs text-zinc-500 truncate">{email}</p>
            </div>
          </div>
          <button type="button" onClick={handleLogout} className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-zinc-700 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair da conta
          </button>
          {!showDeleteConfirm ? (
            <button type="button" onClick={() => setShowDeleteConfirm(true)} className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-edn-danger/40 text-sm font-semibold text-edn-danger hover:bg-edn-danger/10">
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Excluir conta
            </button>
          ) : (
            <div className="mt-3 rounded-lg border border-edn-danger/40 bg-edn-danger/5 p-3 space-y-3" role="alertdialog" aria-label="Excluir conta">
              <p className="text-sm font-semibold text-edn-danger">Excluir conta definitivamente?</p>
              <p className="text-xs text-zinc-400">Apaga treinos, refeições, fotos, documentos médicos e o seu login. Não dá para desfazer.</p>
              <div className="space-y-1.5">
                <Label htmlFor="p-delete">Digite EXCLUIR para confirmar</Label>
                <input id="p-delete" value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoComplete="off" className={inputCls} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setShowDeleteConfirm(false); setDeleteText(''); }} className="flex-1 min-h-[44px] rounded-lg border border-zinc-700 text-sm text-zinc-300 hover:bg-zinc-800">Cancelar</button>
                <button type="button" onClick={handleDeleteAccount} disabled={deleting || deleteText.trim().toUpperCase() !== 'EXCLUIR'} className="flex-1 min-h-[44px] rounded-lg bg-edn-danger text-sm font-semibold text-edn-on-primary flex items-center justify-center gap-1.5 disabled:opacity-50">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> {deleting ? 'Excluindo…' : 'Excluir conta'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
      {uxWave(2) && <WeightSheet open={weightSheetOpen} onOpenChange={setWeightSheetOpen} onSaved={() => setReloadTick((t) => t + 1)} />}
    </div>
  );
}
