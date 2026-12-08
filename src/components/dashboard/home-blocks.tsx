'use client';

/**
 * Blocos cliente do novo Início (UX Evolution, Onda 2 / 10 §3–§6).
 * - HomeGreeting: saudação e data calculadas no aparelho (DD-1: um só "hoje").
 * - NextActionCard: UMA próxima ação, pelo motor `computeNextBestAction` já existente (10 §4).
 * - ActionStatCard: card que faz alguma coisa ao toque (link ou ação) (10 §5).
 * - WeightStatCard: card Peso que abre a folha "Registrar peso".
 * - RetryBlock: erro por bloco com "Tentar de novo" (recarrega a rota) (10 §6, DD-4).
 */

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronRight, Scale } from 'lucide-react';
import { computeNextBestAction, type NbaInput } from '@/lib/edn/next-best-action-engine';
import { selectTodayWorkout, type SimpleDay, type Schedule } from '@/lib/edn/today-workout';
import { StatsCard } from '@/components/dashboard/stats-card';
import { ErrorState } from '@/components/ui/states';
import { Button } from '@/components/ui/button';
import { cn, getGreeting } from '@/lib/utils';

const WeightSheet = dynamic(() => import('@/components/edn/weight-sheet').then((m) => m.WeightSheet), { ssr: false });

/* ───────────── Saudação (um só "hoje", no fuso do aparelho) ───────────── */

export function HomeGreeting({ firstName }: { firstName: string }) {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    const now = new Date();
    setLabel(`${getGreeting(firstName).replace('!', '')} · ${now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}`);
  }, [firstName]);
  return (
    <p className="text-sm font-semibold text-zinc-400 first-letter:uppercase" aria-live="polite">
      {label ?? `Olá, ${firstName}`}
    </p>
  );
}

/* ───────────── Sua próxima ação ───────────── */

export interface NextActionProps {
  plan: { workout_days?: unknown[] | null; schedule_config?: unknown } | null;
  trainedToday: boolean;
  proteinTodayG: number;
  proteinTargetG: number | null;
  mealsToday: number;
  weightStaleDays: number | null;
  /** O que falta na anamnese, quando não há plano (10 §6 "Sem plano"). */
  profileIncomplete?: boolean;
  onLogWeight: () => void;
}

const PRIORITY_LABEL: Record<string, string> = {
  critical: 'Faça agora',
  important: 'Importante hoje',
  recommended: 'Quando puder',
  optional: 'Opcional',
};

export function NextActionCard(p: NextActionProps) {
  const [why, setWhy] = useState(false);
  const [hasWorkoutToday, setHasWorkoutToday] = useState(false);
  useEffect(() => {
    const days = ((p.plan?.workout_days ?? []) as unknown) as SimpleDay[];
    const schedule = ((p.plan as { schedule_config?: Schedule | null } | null)?.schedule_config) ?? null;
    setHasWorkoutToday(days.length > 0 && !!selectTodayWorkout(days, schedule, new Date().getDay()));
  }, [p.plan]);

  // 10 §4: proteína só conta depois das 14h ou com ≥ 1 refeição (corrige H-091).
  const hour = new Date().getHours();
  const proteinBelow = p.proteinTargetG != null && (hour >= 14 || p.mealsToday >= 1) && p.proteinTodayG < p.proteinTargetG * 0.85;

  const input: NbaInput = {
    injuryRisk: 'none', recoveryScore: null, acwrHigh: false, plateau: false, // insumos do EDN 360 ficam no nível 3 (sem chamada nova)
    proteinBelowTarget: proteinBelow,
    trainedToday: p.trainedToday,
    hasWorkoutToday,
    cardioPlannedToday: false,
    weightStaleDays: p.weightStaleDays,
  };
  const { primary } = computeNextBestAction(input);

  // "Recomendado" (treino/cardio de hoje) some: o bloco Hoje já cobre (10 §4).
  const action = primary && primary.priority !== 'recommended' ? primary : null;

  let title: string; let detail: string; let cta: ReactNode = null; let label = 'Sua próxima ação';
  if (!p.plan) {
    title = p.profileIncomplete ? 'Complete seu perfil para gerar o plano' : 'Vamos montar seu plano de treino';
    detail = p.profileIncomplete ? 'Com 80 % do perfil preenchido o app monta o treino certo para você.' : 'Crie ou importe um plano para começar a registrar treinos.';
    cta = <Button asChild className="min-h-[44px]"><Link href={p.profileIncomplete ? '/app/perfil' : '/app/treinos'}>{p.profileIncomplete ? 'Completar perfil' : 'Montar plano'}</Link></Button>;
  } else if (action?.id === 'weight') {
    title = `Registre o peso: faz ${p.weightStaleDays} dias desde a última vez`;
    detail = 'Com o peso em dia, metas e gráficos ficam mais precisos.';
    cta = <Button type="button" className="min-h-[44px]" onClick={p.onLogWeight}>Registrar peso</Button>;
    label = PRIORITY_LABEL[action.priority];
  } else if (action?.id === 'protein') {
    const falta = Math.max(0, Math.round((p.proteinTargetG ?? 0) - p.proteinTodayG));
    title = `Faltam ${falta} g de proteína hoje`;
    detail = 'Uma refeição com fonte de proteína resolve. Registre o que comer para acompanhar.';
    cta = <Button asChild className="min-h-[44px]"><Link href="/app/nutricao">Registrar refeição</Link></Button>;
    label = PRIORITY_LABEL[action.priority];
  } else if (action) {
    title = action.title; detail = action.detail; label = PRIORITY_LABEL[action.priority] ?? label;
    if (action.href) cta = <Button asChild className="min-h-[44px]"><Link href={action.href}>Ver</Link></Button>;
  } else {
    title = 'Tudo em dia por aqui';
    detail = p.trainedToday ? 'Treino de hoje registrado. Descanse bem e beba água.' : 'Nada pendente além do treino de hoje. A análise completa fica mais abaixo.';
  }

  return (
    <section aria-labelledby="next-action-title" className="rounded-2xl border border-edn-primary/25 bg-edn-primary/[0.06] p-4 md:p-5">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-edn-primary">{label}</p>
      <h2 id="next-action-title" className="mt-1 text-base font-bold leading-snug text-zinc-100 md:text-lg">{title}</h2>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {cta}
        <button type="button" onClick={() => setWhy((v) => !v)} aria-expanded={why} className="inline-flex min-h-[44px] items-center gap-1 text-sm text-zinc-300 hover:text-zinc-100">
          Por quê? <ChevronDown className={cn('h-4 w-4 transition-transform', why && 'rotate-180')} aria-hidden />
        </button>
      </div>
      {why && <p className="mt-2 text-sm text-zinc-400">{detail}</p>}
    </section>
  );
}

/* ───────────── Cards acionáveis ───────────── */

type StatsCardProps = Parameters<typeof StatsCard>[0];

export function ActionStatCard({ href, onClick, action, ...card }: StatsCardProps & { href?: string; onClick?: () => void; action?: string }) {
  const inner = (
    <StatsCard
      {...card}
      source={action ? `${card.source ? `${card.source} · ` : ''}${action} ›` : card.source}
    />
  );
  const cls = 'block w-full rounded-xl text-left transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary';
  if (href) return <Link href={href} className={cls} aria-label={`${card.label}: ${card.value}. ${action ?? 'Abrir'}`}>{inner}</Link>;
  return <button type="button" onClick={onClick} className={cls} aria-label={`${card.label}: ${card.value}. ${action ?? 'Abrir'}`}>{inner}</button>;
}

/** Card Peso + folha. Mantém a lógica "mais recente por data com fonte" vinda do servidor. */
export function WeightStatCard({ value, source, bioLine }: { value: string; source?: string; bioLine?: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <ActionStatCard
        label="Peso"
        value={value}
        hint={bioLine ?? (value === '—' ? 'sem pesagem registrada' : undefined)}
        source={source}
        action={value === '—' ? 'Registrar' : 'Atualizar'}
        icon={<Scale className="h-4 w-4" />}
        color="purple"
        onClick={() => setOpen(true)}
      />
      <WeightSheet open={open} onOpenChange={setOpen} onSaved={() => router.refresh()} />
    </>
  );
}

/** Abre a folha de peso a partir de qualquer botão (usado pela próxima ação). */
export function useWeightSheet() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const sheet = <WeightSheet open={open} onOpenChange={setOpen} onSaved={() => router.refresh()} />;
  return { open: () => setOpen(true), sheet };
}

/** Próxima ação + folha de peso compartilhada (evita duas folhas na tela). */
export function NextActionWithWeight(props: Omit<NextActionProps, 'onLogWeight'>) {
  const { open, sheet } = useWeightSheet();
  return (
    <>
      <NextActionCard {...props} onLogWeight={open} />
      {sheet}
    </>
  );
}

/* ───────────── Erro por bloco ───────────── */

export function RetryBlock({ title, size = 'sm' }: { title: string; size?: 'sm' | 'md' }) {
  const router = useRouter();
  return <ErrorState size={size} title={title} description="Não carregou. Os outros blocos continuam funcionando." onRetry={() => router.refresh()} />;
}

/* ───────────── Colapso acessível (um só nível) ───────────── */

export function Disclosure({ title, icon, children, defaultOpen = false }: { title: string; icon?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[52px] w-full items-center gap-2 px-4 text-left text-sm font-semibold text-zinc-200"
      >
        {icon}
        {title}
        <ChevronRight className={cn('ml-auto h-4 w-4 text-zinc-500 transition-transform', open && 'rotate-90')} aria-hidden />
      </button>
      {open && <div className="px-4 pb-4 space-y-4">{children}</div>}
    </section>
  );
}
