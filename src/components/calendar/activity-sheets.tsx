'use client';

/**
 * Folhas do calendário esportivo unificado (docs/multisport-intelligence/18):
 * - M04 Registrar atividade realizada → DC-6: encaminha para a `ActivitySheet` da Onda 4 (folha única, sem slider de RPE);
 * - M05/M06 Agendar atividade → encaminha para a `ScheduleSheet` da Onda 4 (mesma assinatura antiga, para o quick-actions);
 * - M07 Edição de recorrência (só esta / esta e próximas / toda a série, com a consequência escrita);
 * - M13 Associação planejado × realizado (É a mesma / São diferentes).
 * Lógica em src/lib/sports/*; aqui só UI + chamadas às rotas /api/planned-activities e /api/activities.
 * Todas as folhas usam o `BottomSheet` padrão (DS-04): nada de `role="dialog"` manual.
 */
import { useMemo, useState } from 'react';
import { Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { MODALITIES, candidatesInFamily, labelOf, type Category, type ModalityId } from '@/lib/sports/catalog';
import { fromProviderString } from '@/lib/sports/normalize';
import type { LogicalActivity } from '@/lib/sports/calendar';
import { ActivitySheet } from './activity-sheet';
import { ScheduleSheet } from './planning-sheets';

const FAMILIES: { id: Category; label: string }[] = [
  { id: 'strength', label: 'Força' }, { id: 'functional', label: 'Funcional' }, { id: 'cardio', label: 'Cardio' }, { id: 'aquatic', label: 'Aquático' },
  { id: 'combat', label: 'Luta' }, { id: 'team', label: 'Coletivo' }, { id: 'racket', label: 'Raquete' }, { id: 'mobility', label: 'Mobilidade' }, { id: 'other', label: 'Outro' },
];

/** Casca das folhas legadas (assinatura `onClose`) sobre o BottomSheet padrão. */
function Sheet({ title, sub, onClose, children, footer }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <BottomSheet open onOpenChange={(o) => { if (!o) onClose(); }} title={title} description={sub} hideClose footer={footer}>
      <div className="space-y-5">{children}</div>
    </BottomSheet>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={cn('px-3 py-1.5 rounded-full text-xs border min-h-[36px]', on ? 'bg-edn-primary text-edn-on-primary border-edn-primary font-semibold' : 'border-zinc-700 text-zinc-300 hover:border-zinc-500')}>{children}</button>;
}

/** Seletor de modalidade por família com busca (passo 1 do M04/M05). */
export function ModalityPicker({ value, onChange }: { value: ModalityId | null; onChange: (m: ModalityId) => void }) {
  const [fam, setFam] = useState<Category>(value ? (MODALITIES.find((m) => m.id === value)?.category ?? 'cardio') : 'cardio');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    if (q.trim()) { const hit = fromProviderString(q, 'manual').modalityId; const byText = MODALITIES.filter((m) => m.labelPt.toLowerCase().includes(q.toLowerCase())).map((m) => m.id); return [...new Set([hit !== 'other.unknown' ? hit : '', ...byText].filter(Boolean))].slice(0, 12); }
    const c = candidatesInFamily(fam); return c.length ? c : MODALITIES.filter((m) => m.category === fam).map((m) => m.id);
  }, [fam, q]);
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar modalidade (ex.: jiu, natação, funcional)" aria-label="Buscar modalidade" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" />
      {!q && <div className="flex flex-wrap gap-1.5">{FAMILIES.map((f) => <Chip key={f.id} on={fam === f.id} onClick={() => setFam(f.id)}>{f.label}</Chip>)}</div>}
      <div className="flex flex-wrap gap-1.5">{list.map((m) => <Chip key={m} on={value === m} onClick={() => onChange(m)}>{labelOf(m)}</Chip>)}</div>
      {value && <p className="text-[11px] text-zinc-500">Selecionada: <span className="text-zinc-300">{labelOf(value)}</span></p>}
    </div>
  );
}

// ─── M04 → Onda 4 (DC-6) ─────────────────────────────────────────────────────
/** Assinatura antiga mantida (quick-actions, calendário legado); o conteúdo é a ActivitySheet da Onda 4. */
export function LogActivitySheet({ defaultDate, onClose, onSaved }: { supabase?: unknown; userId?: string | null; defaultDate: Date; onClose: () => void; onSaved: () => void }) {
  return <ActivitySheet open onOpenChange={(o) => { if (!o) onClose(); }} initialDate={defaultDate} onSaved={() => onSaved()} />;
}

// ─── M05 / M06 → Onda 4 ──────────────────────────────────────────────────────
/** Assinatura antiga mantida; o conteúdo é a ScheduleSheet da Onda 4 (local e objetivo também na série — CD-5). */
export function ScheduleActivitySheet({ defaultDate, onClose, onSaved }: { supabase?: unknown; userId?: string | null; defaultDate: Date; onClose: () => void; onSaved: () => void }) {
  return <ScheduleSheet open onOpenChange={(o) => { if (!o) onClose(); }} initialDate={defaultDate} onSaved={() => onSaved()} />;
}

// ─── M07 ────────────────────────────────────────────────────────────────────
export function EditScopeSheet({ activity, action, onClose, onDone }: { activity: LogicalActivity; action: 'cancel' | 'reschedule'; onClose: () => void; onDone: () => void }) {
  const [scope, setScope] = useState<'this' | 'following' | 'all'>('this');
  const [newDate, setNewDate] = useState(activity.day);
  const [newTime, setNewTime] = useState(activity.startAt.slice(11, 16));
  const [busy, setBusy] = useState(false);
  const isSeries = !!activity.planned?.recurrenceId;
  const consequence: Record<string, string> = {
    this: action === 'cancel' ? 'Só esta ocorrência é cancelada; a série continua.' : 'Só esta ocorrência muda de horário.',
    following: action === 'cancel' ? 'A série é encerrada no dia anterior. Ocorrências já realizadas não mudam.' : 'A série atual é fechada e uma nova começa a partir desta data com o novo horário. Ocorrências já realizadas não mudam.',
    all: action === 'cancel' ? 'A série inteira é desativada. Ocorrências já realizadas continuam no histórico.' : 'Toda a série passa ao novo horário. Ocorrências já realizadas não mudam.',
  };
  async function run() {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { action, scope: isSeries ? scope : 'this', plannedId: activity.planned?.id ?? undefined, recurrenceId: activity.planned?.recurrenceId ?? undefined, occurrenceDate: activity.planned?.occurrenceDate ?? undefined };
      if (action === 'reschedule') body.newStartAt = new Date(`${newDate}T${newTime}:00`).toISOString();
      const res = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error ?? 'Não foi possível alterar.'); return; }
      toast.success(action === 'cancel' ? (isSeries && scope !== 'this' ? 'Série cancelada.' : 'Atividade cancelada.') : (isSeries && scope === 'all' ? 'Toda a série foi reagendada.' : 'Atividade reagendada.'));
      try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type: isSeries ? 'RecurrenceChanged' : 'PlannedActivityChanged' } })); } catch { /* */ }
      onDone(); onClose();
    } finally { setBusy(false); }
  }
  return (
    <Sheet title={action === 'cancel' ? 'Cancelar atividade' : 'Reagendar atividade'} sub={`${activity.label} · ${activity.day}`} onClose={onClose}
      footer={<><Button variant="outline" className="flex-1 border-zinc-700 text-zinc-300" onClick={onClose} disabled={busy}>Voltar</Button><Button className="flex-1 bg-edn-primary hover:bg-edn-primary-strong text-edn-on-primary border-0" onClick={run} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar'}</Button></>}>
      {action === 'reschedule' && (
        <section className="grid grid-cols-2 gap-2">
          <label className="block"><span className="text-xs text-zinc-400">Nova data</span><input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
          <label className="block"><span className="text-xs text-zinc-400">Nova hora</span><input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        </section>
      )}
      {isSeries ? (
        <section className="space-y-2">
          <p className="text-sm font-semibold text-zinc-100">Aplicar a</p>
          {(['this', 'following', 'all'] as const).map((s) => (
            <button key={s} type="button" onClick={() => setScope(s)} className={cn('w-full text-left rounded-xl border p-3 min-h-[44px]', scope === s ? 'border-edn-primary bg-edn-primary/10' : 'border-zinc-800')}>
              <p className="text-sm text-zinc-100 font-medium">{s === 'this' ? 'Só esta' : s === 'following' ? 'Esta e as próximas' : 'Toda a série'}</p>
              <p className="text-[11px] text-zinc-400 mt-0.5">{consequence[s]}</p>
            </button>
          ))}
        </section>
      ) : <p className="text-sm text-zinc-400">{consequence.this}</p>}
    </Sheet>
  );
}

// ─── M13 ────────────────────────────────────────────────────────────────────
export function ReconcileSheet({ activity, onClose, onDone }: { activity: LogicalActivity; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const s = activity.suggestion!;
  async function decide(same: boolean) {
    setBusy(true);
    try {
      let plannedId = activity.planned?.id ?? null;
      if (!plannedId && activity.planned?.recurrenceId) {
        // materializa a ocorrência virtual antes de ligar
        const r = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'edit', scope: 'this', recurrenceId: activity.planned.recurrenceId, occurrenceDate: activity.planned.occurrenceDate, patch: {} }) });
        if (!r.ok) { toast.error('Não foi possível preparar a ocorrência.'); return; }
      }
      if (!same) { if (plannedId) await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reject', plannedId }) }); toast('Mantidas como atividades diferentes.'); onDone(); onClose(); return; }
      if (!plannedId) { toast.error('Ocorrência sem id; tente novamente.'); return; }
      const res = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'confirm', plannedId, realizedId: s.realizedId, realizedTable: s.realizedTable }) });
      if (!res.ok) { toast.error('Não foi possível associar.'); return; }
      toast.success('Associada: uma só atividade, contada uma vez.');
      onDone(); onClose();
    } finally { setBusy(false); }
  }
  return (
    <Sheet title="É a mesma atividade?" sub={`Compatibilidade ${(s.score * 100).toFixed(0)} % — ${s.reasons.join('; ')}`} onClose={onClose}
      footer={<><Button variant="outline" className="flex-1 border-zinc-700 text-zinc-300" onClick={() => decide(false)} disabled={busy}>São diferentes</Button><Button className="flex-1 bg-edn-primary hover:bg-edn-primary-strong text-edn-on-primary border-0" onClick={() => decide(true)} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="h-4 w-4 mr-1" />É a mesma</>}</Button></>}>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-dashed border-zinc-700 p-3"><p className="text-zinc-500">Planejado</p><p className="text-zinc-100 font-semibold mt-1">{activity.label}</p><p className="text-zinc-400">{activity.startAt.slice(11, 16)} · {activity.planned?.durationMin ?? '?'} min</p></div>
        <div className="rounded-xl border border-zinc-700 p-3"><p className="text-zinc-500">Realizado</p><p className="text-zinc-100 font-semibold mt-1">{labelOf(activity.modalityId)}</p><p className="text-zinc-400">{s.realizedTable === 'workout_sessions' ? 'musculação' : 'atividade importada/manual'}</p></div>
      </div>
      <p className="text-[11px] text-zinc-500">Nunca associo sozinho quando há dúvida. Se forem a mesma, a carga conta uma vez e a planejada fica como realizada.</p>
    </Sheet>
  );
}
