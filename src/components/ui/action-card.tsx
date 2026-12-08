'use client';
/**
 * ActionCard — V5.0 Pillar 4
 * Exibe sugestão do Coach EDN com botão de ação aplicável.
 *
 * UX Onda 6 (17 CO-09): com a onda ligada, o cartão não chama mais o legado /api/apply-action
 * (que aplicava sem portão e respondia sucesso sem gravar). A sugestão vira uma PROPOSTA do
 * mesmo portão do chat (/api/coach-actions/apply): prévia → Aplicar/Recusar → motor. Sem
 * equivalente no portão, o cartão diz com honestidade onde fazer, em vez de fingir que fez.
 */
import { useEffect, useState } from 'react';
import { Zap, Check, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { Button } from './button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { ActionPayload } from '@/app/api/apply-action/route';
import type { WorkoutAction } from '@/lib/edn/workout-action-types';
import { describeAction } from '@/lib/edn/coach-action-preview';
import { ProposalCard } from '@/components/ai/action-proposals';
import { uxWave } from '@/lib/ux-flags';
import { createClient } from '@/lib/supabase/client';

interface ActionCardProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action: ActionPayload;
  variant?: 'blue' | 'amber' | 'green' | 'red';
  onApplied?: () => void;
}

const VARIANTS = {
  blue:  { border: 'border-edn-primary/30',  bg: 'bg-edn-primary/5',  icon: 'text-edn-primary',  btn: '' },
  amber: { border: 'border-amber-500/30', bg: 'bg-amber-500/5', icon: 'text-amber-400', btn: 'bg-amber-600 hover:bg-amber-700 text-edn-on-primary border-0' },
  green: { border: 'border-green-600/30', bg: 'bg-green-600/5', icon: 'text-green-400', btn: 'bg-green-600 hover:bg-green-700 text-edn-on-primary border-0' },
  red:   { border: 'border-red-600/30',   bg: 'bg-red-600/5',   icon: 'text-red-400',   btn: 'bg-red-600 hover:bg-red-700 text-edn-on-primary border-0' },
};

/** Mapeia o payload legado para a ação do portão. `null` = não há equivalente (o cartão aponta a tela). */
function toGateAction(a: ActionPayload, current: { kcal: number | null; proteinG: number | null }): { action: WorkoutAction; fallback?: never } | { action?: never; fallback: { text: string; href: string; label: string } } {
  switch (a.type) {
    case 'apply_deload':
      return { action: { type: 'create_deload', reason: a.reason ?? 'estagnação' } };
    case 'reduce_calories':
    case 'increase_calories': {
      if (current.kcal == null) return { fallback: { text: 'Ainda não sei sua meta atual para propor o ajuste por aqui. Faça em', href: '/app/nutricao', label: 'Nutrição › Ajustar meta' } };
      const delta = a.type === 'reduce_calories' ? -(a.value ?? 150) : (a.value ?? 200);
      return { action: { type: 'adjust_nutrition_target', calorieTarget: Math.max(1200, current.kcal + delta), reason: a.reason ?? (delta < 0 ? 'retomar o déficit' : 'aliviar o déficit') } };
    }
    case 'set_calorie_target':
      return { action: { type: 'adjust_nutrition_target', calorieTarget: a.value ?? 2000, reason: a.reason } };
    case 'update_protein_target':
      return { action: { type: 'adjust_nutrition_target', proteinG: a.value ?? 160, reason: a.reason } };
    case 'add_cardio_goal':
      return { action: { type: 'set_cardio_recommendation', cardioType: 'HIIT', cardioDurationMin: 20, cardioIntensity: 'alta', reason: a.reason ?? 'perda de gordura desacelerando' } };
    case 'set_weak_point':
    default:
      return { fallback: { text: 'Ainda não consigo mudar isso por aqui. Faça em', href: '/app/perfil', label: 'Perfil › Ponto fraco' } };
  }
}

function GatedActionCard({ icon, title, description, action, variant = 'blue', onApplied }: ActionCardProps) {
  const v = VARIANTS[variant];
  const [stage, setStage] = useState<'idle' | 'preview'>('idle');
  const [current, setCurrent] = useState<{ kcal: number | null; proteinG: number | null } | null>(null);

  useEffect(() => {
    const needsTarget = ['reduce_calories', 'increase_calories', 'set_calorie_target', 'update_protein_target'].includes(action.type);
    if (!needsTarget) { setCurrent({ kcal: null, proteinG: null }); return; }
    const supabase = createClient();
    supabase.from('profiles').select('calorie_target, target_protein_g').maybeSingle()
      .then(({ data }) => setCurrent({ kcal: data?.calorie_target != null ? Number(data.calorie_target) : null, proteinG: data?.target_protein_g != null ? Number(data.target_protein_g) : null }))
      .then(undefined, () => setCurrent({ kcal: null, proteinG: null }));
  }, [action.type]);

  const mapped = current ? toGateAction(action, current) : null;

  return (
    <div className={cn('rounded-xl border p-4 space-y-3', v.border, v.bg)}>
      <div className="flex items-start gap-3">
        <span className={cn('mt-0.5 shrink-0', v.icon)}>{icon ?? <Zap className="h-4 w-4" aria-hidden="true" />}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-zinc-100">{title}</p>
          <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{description}</p>
        </div>
      </div>
      {mapped?.fallback ? (
        <p className="text-xs text-zinc-300">{mapped.fallback.text} <Link href={mapped.fallback.href} className="font-semibold text-edn-primary underline">{mapped.fallback.label}</Link>.</p>
      ) : stage === 'idle' ? (
        <Button size="sm" className={cn('w-full gap-2', v.btn)} onClick={() => setStage('preview')} disabled={!mapped}>
          {!mapped ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />}
          Ver proposta
        </Button>
      ) : mapped?.action ? (
        <ProposalCard
          p={{ id: `card-${action.type}`, action: mapped.action, ...describeAction(mapped.action, {}, { currentKcal: current?.kcal ?? null, currentProteinG: current?.proteinG ?? null }) }}
          onResolved={(s) => { if (s === 'applied') onApplied?.(); }}
        />
      ) : null}
    </div>
  );
}

export function ActionCard(props: ActionCardProps) {
  if (uxWave(6)) return <GatedActionCard {...props} />;
  return <LegacyActionCard {...props} />;
}

function LegacyActionCard({ icon, title, description, action, variant = 'blue', onApplied }: ActionCardProps) {
  const [applied, setApplied] = useState(false);
  const [loading, setLoading] = useState(false);
  const v = VARIANTS[variant];

  async function apply() {
    setLoading(true);
    try {
      const res = await fetch('/api/apply-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message ?? 'Ação aplicada!');
        setApplied(true);
        onApplied?.();
      } else {
        toast.error(data.error ?? 'Erro ao aplicar ação');
      }
    } catch {
      toast.error('Erro de conexão');
    } finally {
      setLoading(false);
    }
  }

  if (applied) {
    return (
      <div className={cn('rounded-xl border p-4 flex items-center gap-3', 'border-green-600/30 bg-green-600/5')}>
        <Check className="h-4 w-4 text-green-400 shrink-0" />
        <p className="text-sm text-green-300">Aplicado com sucesso.</p>
      </div>
    );
  }

  return (
    <div className={cn('rounded-xl border p-4 space-y-3', v.border, v.bg)}>
      <div className="flex items-start gap-3">
        <span className={cn('mt-0.5 shrink-0', v.icon)}>{icon ?? <Zap className="h-4 w-4" />}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-zinc-100">{title}</p>
          <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">{description}</p>
        </div>
      </div>
      <Button
        size="sm"
        className={cn('w-full gap-2', v.btn)}
        onClick={apply}
        disabled={loading}
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
        {loading ? 'Aplicando...' : 'Aplicar'}
      </Button>
    </div>
  );
}

// ── Preset action cards ────────────────────────────────────────────────────────
export function ReduceCaloriesCard({ kcal = 150, onApplied }: { kcal?: number; onApplied?: () => void }) {
  return (
    <ActionCard
      title={`Reduzir ${kcal}kcal da meta diária`}
      description={`Peso estabilizado. Reduzir ${kcal}kcal reativa o déficit e retoma a perda de gordura.`}
      action={{ type: 'reduce_calories', value: kcal, reason: 'plateau' }}
      variant="amber"
      onApplied={onApplied}
    />
  );
}

export function ApplyDeloadCard({ onApplied }: { onApplied?: () => void }) {
  // Onda 6 (DCo-6): a descrição segue o motor de deload (volume ~40 % e carga ~12 % por 7 dias), não "50 % fixo".
  const gated = uxWave(6);
  return (
    <ActionCard
      title={gated ? 'Começar semana de recuperação' : 'Aplicar Deload esta semana'}
      description={gated
        ? 'Sem recorde há 3+ semanas. O motor lê seu histórico e reduz ~40 % das séries e ~12 % da carga por 7 dias; depois volta ao normal.'
        : 'Sem PR há 3+ semanas. Um deload de volume (50% de séries, mesmas cargas) vai maximizar as próximas 4 semanas.'}
      action={{ type: 'apply_deload', reason: 'stagnation' }}
      variant="blue"
      onApplied={onApplied}
    />
  );
}

export function AddHiitCard({ sessions = 2, onApplied }: { sessions?: number; onApplied?: () => void }) {
  return (
    <ActionCard
      title={`Adicionar ${sessions}x HIIT por semana`}
      description="Perda de gordura desacelerando. HIIT 20-25min acelera o gasto calórico sem interferir no treino de força."
      action={{ type: 'add_cardio_goal', value: sessions * 5 }}
      variant="green"
      onApplied={onApplied}
    />
  );
}
