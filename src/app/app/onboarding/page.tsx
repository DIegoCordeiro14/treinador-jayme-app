'use client';

/**
 * Onboarding progressivo · Nível 1 (UX Evolution Onda 7 · 18 §2.1, O-01/O-02/O-03).
 * Quatro passos obrigatórios, salvos um a um em `profiles` (retomável). Nenhum campo novo:
 * são os mesmos da anamnese; aqui muda só QUANDO são pedidos. O peso é editável no passo 1 e
 * grava onde a pesagem manual já grava (body_weight_logs + profiles.weight_kg).
 * Níveis 2 (recomendado) e 3 (avançado) continuam no Perfil.
 */

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Check, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { insertOrQueue } from '@/lib/offline-queue';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { LoadingSkeleton, ErrorState } from '@/components/ui/states';
import { missingProfileItems, firstIncompleteStep, estimateCompletionPct } from '@/lib/profile/completion';
import { cn } from '@/lib/utils';
import {
  MAIN_GOAL_LABELS, EXPERIENCE_LABELS, TRAINING_YEARS_LABELS, TRAINING_LOCATION_LABELS,
  EQUIPMENT_LABELS, LIMITATION_LABELS,
} from '@/types';

type Step = 1 | 2 | 3 | 4;
const STEP_TITLES: Record<Step, string> = { 1: 'Sobre você', 2: 'Objetivo e experiência', 3: 'Sua rotina de treino', 4: 'Segurança' };

interface Draft {
  gender: string; age: string; height_cm: string; weight_kg: string;
  main_goal: string; experience_level: string; training_years: string;
  weekly_frequency: string; session_duration_min: string; training_location: string; available_equipment: string[];
  hasLimitations: 'yes' | 'no' | ''; limitations: string[]; limitation_description: string;
}
const EMPTY: Draft = {
  gender: '', age: '', height_cm: '', weight_kg: '', main_goal: '', experience_level: '', training_years: '',
  weekly_frequency: '', session_duration_min: '', training_location: '', available_equipment: [],
  hasLimitations: '', limitations: [], limitation_description: '',
};

const LATER_COOKIE = 'edn_onb_later';

export default function OnboardingPage() {
  return (
    <Suspense fallback={<LoadingSkeleton preset="form" />}>
      <OnboardingInner />
    </Suspense>
  );
}

function OnboardingInner() {
  const supabase = createClient();
  const router = useRouter();
  const params = useSearchParams();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasBio, setHasBio] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setLoadError(false);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { router.replace('/login?redirectTo=/app/onboarding'); return; }
        const [{ data: p, error }, { data: bio }] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
          supabase.from('bioimpedance_data').select('id').eq('user_id', user.id).limit(1).maybeSingle(),
        ]);
        if (error) throw error;
        if (!alive) return;
        setHasBio(!!bio);
        const d: Draft = {
          ...EMPTY,
          gender: p?.gender ?? '', age: p?.age?.toString() ?? '', height_cm: p?.height_cm?.toString() ?? '', weight_kg: p?.weight_kg?.toString() ?? '',
          main_goal: p?.main_goal ?? '', experience_level: p?.experience_level ?? '', training_years: p?.training_years ?? '',
          weekly_frequency: p?.weekly_frequency ? String(p.weekly_frequency) : '', session_duration_min: p?.session_duration_min?.toString() ?? '',
          training_location: p?.training_location ?? '', available_equipment: (p?.available_equipment as string[]) ?? [],
          hasLimitations: p?.limitations == null ? '' : (p.limitations as string[]).length ? 'yes' : 'no',
          limitations: (p?.limitations as string[]) ?? [], limitation_description: p?.limitation_description ?? '',
        };
        setDraft(d);
        const asked = Number(params.get('passo'));
        const first = firstIncompleteStep({ ...p, limitations: p?.limitations ?? null });
        setStep((asked >= 1 && asked <= 4 ? asked : (first ?? 1)) as Step);
      } catch (e) {
        console.error('[onboarding] load', e);
        if (alive) setLoadError(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [reloadTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const pct = useMemo(() => estimateCompletionPct({
    ...draft,
    weekly_frequency: draft.weekly_frequency, limitations: draft.hasLimitations === '' ? null : draft.limitations,
  }, { hasBio }), [draft, hasBio]);

  const set = (k: keyof Draft) => (v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const toggleEquip = (v: string) => setDraft((d) => ({ ...d, available_equipment: d.available_equipment.includes(v) ? d.available_equipment.filter((x) => x !== v) : [...d.available_equipment, v] }));
  const toggleLim = (v: string) => setDraft((d) => ({ ...d, limitations: d.limitations.includes(v) ? d.limitations.filter((x) => x !== v) : [...d.limitations, v] }));

  function stepValid(s: Step): string | null {
    if (s === 1) {
      if (!draft.gender) return 'Escolha o sexo.';
      const age = Number(draft.age); if (!age || age < 12 || age > 100) return 'Idade entre 12 e 100 anos.';
      const h = Number(draft.height_cm); if (!h || h < 100 || h > 250) return 'Altura entre 100 e 250 cm.';
      const w = Number(draft.weight_kg.replace(',', '.')); if (!w || w < 25 || w > 350) return 'Peso entre 25 e 350 kg.';
    }
    if (s === 2) {
      if (!draft.main_goal) return 'Escolha o objetivo principal.';
      if (!draft.experience_level) return 'Escolha o seu nível.';
      if (!draft.training_years) return 'Informe há quanto tempo treina.';
    }
    if (s === 3) {
      const f = Number(draft.weekly_frequency); if (!f || f < 1 || f > 7) return 'Quantos dias por semana (1 a 7)?';
      if (!draft.session_duration_min) return 'Quanto tempo por treino?';
      if (!draft.training_location) return 'Onde você treina?';
      if (!draft.available_equipment.length) return 'Marque pelo menos um equipamento (peso corporal conta).';
    }
    if (s === 4) {
      if (!draft.hasLimitations) return 'Responda se tem alguma dor ou limitação.';
      if (draft.hasLimitations === 'yes' && !draft.limitations.length && !draft.limitation_description.trim()) return 'Marque a região ou descreva a limitação.';
    }
    return null;
  }

  async function saveStep(s: Step): Promise<boolean> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace('/login'); return false; }
    const patch: Record<string, unknown> = {};
    if (s === 1) {
      const kg = Math.round(Number(draft.weight_kg.replace(',', '.')) * 10) / 10;
      Object.assign(patch, { gender: draft.gender, age: Number(draft.age), height_cm: Number(draft.height_cm), weight_kg: kg });
      // Peso: mesma gravação da pesagem manual (Nutrição / folha de peso). Nada novo no banco.
      const today = new Date();
      const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const r = await insertOrQueue(supabase, [{ table: 'body_weight_logs', rows: [{ user_id: user.id, log_date: date, weight_kg: kg }], onConflict: 'user_id,log_date' }], 'Peso');
      if (r === 'error') { toast.error('Não foi possível registrar o peso. Tente de novo.'); return false; }
    }
    if (s === 2) Object.assign(patch, { main_goal: draft.main_goal, experience_level: draft.experience_level, training_years: draft.training_years });
    if (s === 3) Object.assign(patch, { weekly_frequency: Number(draft.weekly_frequency), session_duration_min: Number(draft.session_duration_min), training_location: draft.training_location, available_equipment: draft.available_equipment });
    if (s === 4) Object.assign(patch, {
      // "Não tenho" = array vazio (o servidor pontua `limitations is not null`).
      limitations: draft.hasLimitations === 'yes' ? draft.limitations : [],
      limitation_description: draft.hasLimitations === 'yes' ? (draft.limitation_description.trim() || null) : null,
    });
    const { error } = await supabase.from('profiles').update(patch).eq('id', user.id);
    if (error) { console.error('[onboarding] save', error); toast.error('Não foi possível salvar. Verifique a conexão e tente de novo.'); return false; }
    return true;
  }

  async function next() {
    const err = stepValid(step);
    if (err) { toast.error(err); return; }
    setSaving(true);
    try {
      const ok = await saveStep(step);
      if (!ok) return;
      if (step < 4) { setStep((step + 1) as Step); return; }
      document.cookie = `${LATER_COOKIE}=; Max-Age=0; path=/`;
      toast.success('Pronto! Seu primeiro treino já pode ser montado.');
      router.replace('/app/dashboard');
    } finally { setSaving(false); }
  }

  function later() {
    // Pode interromper e voltar depois: o progresso de cada passo já está salvo.
    document.cookie = `${LATER_COOKIE}=1; Max-Age=${60 * 60 * 24 * 7}; path=/; SameSite=Lax`;
    router.replace('/app/dashboard');
  }

  if (loading) return <LoadingSkeleton preset="form" />;
  if (loadError) return <ErrorState title="Não foi possível abrir o cadastro" onRetry={() => setReloadTick((t) => t + 1)} />;

  const missing = missingProfileItems({ ...draft, limitations: draft.hasLimitations === '' ? null : draft.limitations }, { hasBio }).filter((m) => m.essential);

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Primeiros passos" subtitle={`Passo ${step} de 4 · ${STEP_TITLES[step]}`} />

      <div className="mb-5" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step} aria-label={`Passo ${step} de 4`}>
        <div className="flex gap-1.5">
          {([1, 2, 3, 4] as Step[]).map((s) => (
            <span key={s} className={cn('h-1.5 flex-1 rounded-full', s <= step ? 'bg-edn-primary' : 'bg-zinc-800')} />
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-500">Anamnese estimada: <b className="tabular-nums text-zinc-300">{pct}%</b>. Com 80 % ou mais, o app monta seu plano.</p>
      </div>

      <section aria-labelledby="onb-step" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 space-y-5">
        <h2 id="onb-step" className="text-lg font-bold text-zinc-100">{STEP_TITLES[step]}</h2>

        {step === 1 && (
          <>
            <Choice label="Sexo" value={draft.gender} onChange={set('gender')} options={{ male: 'Masculino', female: 'Feminino', other: 'Outro' }} />
            <div className="grid grid-cols-3 gap-3">
              <Num id="onb-age" label="Idade" unit="anos" value={draft.age} onChange={set('age')} min={12} max={100} />
              <Num id="onb-height" label="Altura" unit="cm" value={draft.height_cm} onChange={set('height_cm')} min={100} max={250} />
              <Num id="onb-weight" label="Peso" unit="kg" value={draft.weight_kg} onChange={set('weight_kg')} min={25} max={350} decimal />
            </div>
            <p className="text-xs text-zinc-500">O peso fica registrado com a data de hoje e entra nas suas metas. Dá para atualizar a qualquer momento no Início.</p>
          </>
        )}

        {step === 2 && (
          <>
            <Choice label="Objetivo principal" value={draft.main_goal} onChange={set('main_goal')} options={MAIN_GOAL_LABELS as Record<string, string>} />
            <Choice label="Seu nível" value={draft.experience_level} onChange={set('experience_level')} options={EXPERIENCE_LABELS as Record<string, string>} />
            <Choice label="Há quanto tempo treina" value={draft.training_years} onChange={set('training_years')} options={TRAINING_YEARS_LABELS as Record<string, string>} />
          </>
        )}

        {step === 3 && (
          <>
            <Choice label="Dias por semana" value={draft.weekly_frequency} onChange={set('weekly_frequency')} options={{ 2: '2', 3: '3', 4: '4', 5: '5', 6: '6' }} />
            <Choice label="Tempo por treino" value={draft.session_duration_min} onChange={set('session_duration_min')} options={{ 30: '30 min', 45: '45 min', 60: '60 min', 75: '75 min', 90: '90 min' }} />
            <Choice label="Onde treina" value={draft.training_location} onChange={set('training_location')} options={TRAINING_LOCATION_LABELS as Record<string, string>} />
            <Multi label="Equipamentos disponíveis" values={draft.available_equipment} onToggle={toggleEquip} options={EQUIPMENT_LABELS as Record<string, string>} />
          </>
        )}

        {step === 4 && (
          <>
            <div className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 text-sm text-zinc-300">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-edn-primary" aria-hidden />
              <p>Isso muda quais exercícios entram no seu plano e o que o app checa antes de cada treino. Respostas honestas deixam o treino mais seguro.</p>
            </div>
            <Choice label="Tem alguma dor, lesão ou limitação?" value={draft.hasLimitations} onChange={(v) => setDraft((d) => ({ ...d, hasLimitations: v as Draft['hasLimitations'], limitations: v === 'no' ? [] : d.limitations, limitation_description: v === 'no' ? '' : d.limitation_description }))} options={{ no: 'Não tenho', yes: 'Sim' }} />
            {draft.hasLimitations === 'yes' && (
              <>
                <Multi label="Onde" values={draft.limitations} onToggle={toggleLim} options={LIMITATION_LABELS} />
                <div className="space-y-1.5">
                  <label htmlFor="onb-lim" className="text-sm font-medium text-zinc-300">Descreva em uma frase (opcional)</label>
                  <textarea id="onb-lim" value={draft.limitation_description} onChange={(e) => set('limitation_description')(e.target.value)} rows={2} className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-base text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" placeholder="ex.: dor no ombro direito ao elevar o braço" />
                </div>
                <p className="text-xs text-zinc-500">Tem laudo ou condição diagnosticada? Depois, registre em <Link href="/app/condicoes" className="underline underline-offset-2">Condições físicas</Link>.</p>
              </>
            )}
          </>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => setStep((Math.max(1, step - 1)) as Step)} disabled={step === 1 || saving} className="min-h-[44px]">
            <ChevronLeft className="h-4 w-4" aria-hidden /> Voltar
          </Button>
          <Button type="button" onClick={next} loading={saving} className="min-h-[44px] min-w-[140px]">
            {step < 4 ? <>Continuar <ChevronRight className="h-4 w-4" aria-hidden /></> : <>Concluir <Check className="h-4 w-4" aria-hidden /></>}
          </Button>
        </div>
      </section>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
        {missing.length > 0 ? <span>Faltam: {missing.map((m) => m.label).join(', ')}.</span> : <span>Tudo essencial preenchido.</span>}
        <button type="button" onClick={later} className="min-h-[44px] underline underline-offset-2 hover:text-zinc-300">Fazer depois</button>
      </div>
    </div>
  );
}

/* ───────────── campos ───────────── */

function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-zinc-300">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(options).map(([k, l]) => {
          const on = value === k;
          return (
            <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={on}
              className={cn('min-h-[44px] rounded-full border px-4 text-sm font-semibold transition-colors', on ? 'border-edn-primary bg-edn-primary/15 text-edn-primary' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800')}>
              {l}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Multi({ label, values, onToggle, options }: { label: string; values: string[]; onToggle: (v: string) => void; options: Record<string, string> }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-zinc-300">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(options).map(([k, l]) => {
          const on = values.includes(k);
          return (
            <button key={k} type="button" onClick={() => onToggle(k)} aria-pressed={on}
              className={cn('min-h-[44px] rounded-full border px-4 text-sm font-semibold transition-colors', on ? 'border-edn-primary bg-edn-primary/15 text-edn-primary' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800')}>
              {on && <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden />}{l}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Num({ id, label, unit, value, onChange, min, max, decimal }: { id: string; label: string; unit: string; value: string; onChange: (v: string) => void; min: number; max: number; decimal?: boolean }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-zinc-300">{label} <span className="text-zinc-500">({unit})</span></label>
      <input id={id} inputMode={decimal ? 'decimal' : 'numeric'} value={value} onChange={(e) => onChange(e.target.value)} min={min} max={max}
        aria-describedby={`${id}-hint`}
        className="h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-base tabular-nums text-zinc-100 outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
      <span id={`${id}-hint`} className="sr-only">Entre {min} e {max} {unit}</span>
    </div>
  );
}
