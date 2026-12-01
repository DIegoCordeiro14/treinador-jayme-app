'use client';

// Cartões de confirmação das ações propostas pelo Coach (APEX V14 · M-01).
// Nada é aplicado sem o toque em "Aplicar"; ações que apagam algo pedem um segundo toque.
import { useState } from 'react';
import { Check, X, AlertTriangle, Loader2, Dumbbell, HeartPulse, CalendarDays, Apple, Footprints, Brain } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorkoutAction } from '@/lib/edn/workout-action-types';

export interface CoachProposal {
  id: string;
  action: WorkoutAction;
  domain: string;
  title: string;
  detail: string;
  destructive: boolean;
}

type Status = 'pending' | 'confirming' | 'applying' | 'applied' | 'rejected' | 'failed';
const ICON: Record<string, typeof Dumbbell> = { treino: Dumbbell, saúde: HeartPulse, calendário: CalendarDays, nutrição: Apple, cardio: Footprints, memória: Brain };

function ProposalCard({ p }: { p: CoachProposal }) {
  const [status, setStatus] = useState<Status>('pending');
  const [msg, setMsg] = useState('');
  const Icon = ICON[p.domain] ?? Dumbbell;

  async function apply() {
    if (p.destructive && status !== 'confirming') { setStatus('confirming'); return; }
    if (status === 'applying') return; // trava duplo toque
    setStatus('applying');
    try {
      const r = await fetch('/api/coach-actions/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: p.action }) });
      const d = await r.json().catch(() => ({}));
      setMsg(d?.message ?? '');
      setStatus(r.ok && d?.ok ? 'applied' : 'failed');
      if (r.ok && d?.ok && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('athlete-event', { detail: { eventType: 'COACH_ACTION_APPLIED' } }));
    } catch { setStatus('failed'); setMsg('Sem conexão. Nada foi alterado.'); }
  }

  return (
    <div className={cn('rounded-xl border p-3 space-y-2', status === 'applied' ? 'border-edn-success/40 bg-edn-success/5' : status === 'rejected' ? 'border-zinc-800 opacity-70' : 'border-edn-primary/40 bg-zinc-900')}>
      <div className="flex items-start gap-2.5">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', p.domain === 'saúde' ? 'bg-edn-danger/10 text-edn-danger' : 'bg-edn-primary/10 text-edn-primary')}><Icon className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-zinc-100">{p.title}</p>
          {p.detail && <p className="text-xs text-zinc-400 mt-0.5">{p.detail}</p>}
        </div>
        {status === 'pending' && <span className="shrink-0 rounded-full bg-edn-warning/15 px-2 py-0.5 text-[11px] font-semibold text-edn-warning">aguardando você</span>}
      </div>

      {status === 'confirming' && (
        <p className="flex items-center gap-1.5 text-xs text-edn-danger-soft" role="alert"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />Isso remove algo do seu app. Toque em “Confirmar” para seguir.</p>
      )}

      {(status === 'pending' || status === 'confirming' || status === 'applying') && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={apply} disabled={status === 'applying'} aria-label={`${status === 'confirming' ? 'Confirmar' : 'Aplicar'}: ${p.title}`}
            className={cn('inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 text-sm font-bold disabled:opacity-60', status === 'confirming' ? 'bg-edn-danger text-edn-on-primary' : 'bg-edn-primary text-edn-on-primary')}>
            {status === 'applying' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
            {status === 'confirming' ? 'Confirmar' : status === 'applying' ? 'Aplicando…' : 'Aplicar'}
          </button>
          <button type="button" onClick={() => setStatus('rejected')} disabled={status === 'applying'} aria-label={`Recusar: ${p.title}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-700 px-3.5 text-sm font-semibold text-zinc-300 hover:bg-zinc-800">
            <X className="h-4 w-4" aria-hidden />Recusar
          </button>
        </div>
      )}

      {status === 'applied' && <p className="flex items-center gap-1.5 text-xs text-edn-success" role="status"><Check className="h-3.5 w-3.5" aria-hidden />Aplicado. {msg}</p>}
      {status === 'rejected' && <p className="text-xs text-zinc-500" role="status">Recusado — nada foi alterado.</p>}
      {status === 'failed' && (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <p className="text-xs text-edn-danger-soft">Não foi possível aplicar. {msg}</p>
          <button type="button" onClick={() => { setStatus('pending'); }} className="text-xs font-semibold text-edn-primary underline">Tentar de novo</button>
        </div>
      )}
    </div>
  );
}

export function ActionProposals({ proposals }: { proposals: CoachProposal[] }) {
  if (!proposals?.length) return null;
  return (
    <div className="mt-3 space-y-2" aria-label="Alterações propostas pelo Coach">
      {proposals.map((p) => <ProposalCard key={p.id} p={p} />)}
    </div>
  );
}
