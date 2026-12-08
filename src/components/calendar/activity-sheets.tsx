'use client';

/**
 * Folhas do calendário esportivo unificado (docs/multisport-intelligence/18):
 * - M04 Registrar atividade realizada (multiesporte, retroativa, offline pela fila existente);
 * - M05/M06 Agendar atividade (avulsa ou recorrente, prévia das próximas ocorrências, "nada é criado em massa");
 * - M07 Edição de recorrência (só esta / esta e próximas / toda a série, com a consequência escrita);
 * - M13 Associação planejado × realizado (É a mesma / São diferentes).
 * Lógica em src/lib/sports/*; aqui só UI + chamadas às rotas /api/planned-activities e /api/activities.
 */
import { useMemo, useState } from 'react';
import { X, Loader2, Repeat, CalendarPlus, Check } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { MODALITIES, candidatesInFamily, labelOf, type Category, type ModalityId } from '@/lib/sports/catalog';
import { fromProviderString } from '@/lib/sports/normalize';
import { legacySportTypeOf } from '@/lib/sports/legacy-map';
import { expand, describeRRule, parseRRule } from '@/lib/sports/recurrence';
import { newId, insertOrQueue, flushQueue } from '@/lib/offline-queue';
import { probeMultisportSchema } from '@/lib/sports/persist';
import type { LogicalActivity } from '@/lib/sports/calendar';

const FAMILIES: { id: Category; label: string }[] = [
  { id: 'strength', label: 'Força' }, { id: 'functional', label: 'Funcional' }, { id: 'cardio', label: 'Cardio' }, { id: 'aquatic', label: 'Aquático' },
  { id: 'combat', label: 'Luta' }, { id: 'team', label: 'Coletivo' }, { id: 'racket', label: 'Raquete' }, { id: 'mobility', label: 'Mobilidade' }, { id: 'other', label: 'Outro' },
];
const PRIORITY: { id: string; label: string; why: string }[] = [
  { id: 'mandatory', label: 'Obrigatória', why: 'não se move; o resto da semana se organiza em volta' },
  { id: 'priority', label: 'Prioritária', why: 'pode mover só se não houver alternativa' },
  { id: 'flexible', label: 'Flexível', why: 'o planejador pode mover dentro da semana' },
  { id: 'optional', label: 'Opcional', why: 'cai primeiro quando a semana aperta' },
  { id: 'competitive', label: 'Competição', why: 'âncora da semana; o treino é ajustado antes e depois' },
  { id: 'recreational', label: 'Lazer', why: 'conta pouco na carga; nunca gera cobrança' },
];
const FLEX: { id: string; label: string }[] = [{ id: 'fixed', label: 'Fixa' }, { id: 'movable_same_day', label: 'Pode mudar de hora' }, { id: 'movable_week', label: 'Pode mudar de dia' }];
const WD: { id: string; label: string }[] = [{ id: 'MO', label: 'Seg' }, { id: 'TU', label: 'Ter' }, { id: 'WE', label: 'Qua' }, { id: 'TH', label: 'Qui' }, { id: 'FR', label: 'Sex' }, { id: 'SA', label: 'Sáb' }, { id: 'SU', label: 'Dom' }];
const RPE_HINT: Record<number, string> = { 1: 'muito leve', 3: 'leve', 5: 'moderado', 7: 'difícil', 9: 'muito difícil', 10: 'máximo' };

function Sheet({ title, sub, onClose, children, footer }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-zinc-800">
          <div><p className="font-semibold text-zinc-100">{title}</p>{sub && <p className="text-[11px] text-zinc-500 mt-0.5">{sub}</p>}</div>
          <button onClick={onClose} aria-label="Fechar" className="p-2.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-4 overflow-y-auto space-y-5">{children}</div>
        <div className="p-4 border-t border-zinc-800 flex gap-2">{footer}</div>
      </div>
    </div>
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
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar modalidade (ex.: jiu, natação, funcional)" className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" />
      {!q && <div className="flex flex-wrap gap-1.5">{FAMILIES.map((f) => <Chip key={f.id} on={fam === f.id} onClick={() => setFam(f.id)}>{f.label}</Chip>)}</div>}
      <div className="flex flex-wrap gap-1.5">{list.map((m) => <Chip key={m} on={value === m} onClick={() => onChange(m)}>{labelOf(m)}</Chip>)}</div>
      {value && <p className="text-[11px] text-zinc-500">Selecionada: <span className="text-zinc-300">{labelOf(value)}</span></p>}
    </div>
  );
}

// ─── M04 ────────────────────────────────────────────────────────────────────
export function LogActivitySheet({ supabase, userId, defaultDate, onClose, onSaved }: { supabase: any; userId: string; defaultDate: Date; onClose: () => void; onSaved: () => void }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const pad = (n: number) => String(n).padStart(2, '0');
  const [modality, setModality] = useState<ModalityId | null>(null);
  const [date, setDate] = useState(`${defaultDate.getFullYear()}-${pad(defaultDate.getMonth() + 1)}-${pad(defaultDate.getDate())}`);
  const [time, setTime] = useState('19:00');
  const [duration, setDuration] = useState('60');
  const [rpe, setRpe] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [discomfort, setDiscomfort] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!modality) { toast('Escolha a modalidade.'); return; }
    const dur = parseInt(duration) || 0;
    if (dur <= 0) { toast('Informe a duração.'); return; }
    setSaving(true);
    try {
      const performedAt = new Date(`${date}T${time}:00`).toISOString();
      const schemaReady = await probeMultisportSchema(supabase);
      const rpeN = rpe ? parseInt(rpe) : null;
      const base: Record<string, unknown> = {
        id: newId(), user_id: userId, performed_at: performedAt, type: labelOf(modality), sport_type: legacySportTypeOf(modality), duration_min: dur,
        intensity: rpeN != null ? (rpeN >= 8 ? 'alta' : rpeN >= 5 ? 'moderada' : 'leve') : 'moderada', perceived_effort: rpeN,
        notes: [notes.trim(), discomfort.trim() ? `Desconforto: ${discomfort.trim()}` : ''].filter(Boolean).join(' · ') || null,
        source_provider: 'manual', source_transport: 'manual',
      };
      const extra = schemaReady ? {
        modality_id: modality, modality_confirmed: true, status: 'completed', rpe_source: rpeN != null ? 'athlete' : null, confidence: 'low', started_at: performedAt, ended_at: new Date(new Date(performedAt).getTime() + dur * 60000).toISOString(),
        data_quality: { completeness: rpeN != null ? 0.4 : 0.2, hrCoveragePct: null, hasDistance: false, hasRpe: rpeN != null, hasSpecificMetrics: false, flags: [...(rpeN == null ? ['duration_only', 'intensity_estimated'] : []), ...(discomfort.trim() ? ['discomfort_reported'] : [])] },
        provenance: { provider: 'manual', transport: 'manual', dataOrigin: null, device: null, recordingMethod: 'manual', lastModifiedAtSource: null, importedAt: new Date().toISOString(), sourceTypeRaw: null, sourceTitle: labelOf(modality), editedByAthlete: [], normalization: { confidence: 'exact', reason: 'registro manual', preferenceKey: `manual|${modality}|` } },
      } : {};
      const result = await insertOrQueue(supabase, [{ table: 'cardio_sessions', rows: [{ ...base, ...extra }] }], 'Atividade');
      if (result === 'error') { toast.error('Erro ao registrar.'); return; }
      if (result === 'queued') toast.success('Atividade salva offline — será enviada ao reconectar.');
      else {
        toast.success(`${labelOf(modality)} registrada.`);
        flushQueue(supabase).catch(() => {});
        // reconciliação com a planejada do horário (16 §1) — best effort
        try { await fetch('/api/activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activityId: base.id, table: 'cardio_sessions' }) }); } catch { /* */ }
        try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type: 'ActivityLogged' } })); } catch { /* */ }
      }
      onSaved(); onClose();
    } finally { setSaving(false); }
  }

  return (
    <Sheet title="Registrar atividade realizada" sub="Só modalidade e duração são obrigatórias. Nada é inventado: o que você não informar fica em branco." onClose={onClose}
      footer={<><Button variant="outline" className="flex-1 border-zinc-700 text-zinc-300" onClick={onClose} disabled={saving}>Cancelar</Button><Button className="flex-1 bg-edn-primary hover:bg-edn-primary-strong text-edn-on-primary border-0" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Registrar'}</Button></>}>
      <section><p className="text-sm font-semibold text-zinc-100 mb-2">1. Modalidade</p><ModalityPicker value={modality} onChange={setModality} /></section>
      <section className="grid grid-cols-2 gap-2">
        <label className="block"><span className="text-xs text-zinc-400">Data</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <label className="block"><span className="text-xs text-zinc-400">Hora</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <label className="block col-span-2"><span className="text-xs text-zinc-400">Duração (min)</span><input type="number" inputMode="numeric" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
      </section>
      <section>
        <p className="text-sm font-semibold text-zinc-100">Esforço percebido (opcional)</p>
        <div className="flex flex-wrap gap-1.5 mt-2">{Array.from({ length: 10 }, (_, i) => String(i + 1)).map((v) => <button key={v} type="button" onClick={() => setRpe(rpe === v ? '' : v)} className={cn('h-9 w-9 rounded-lg text-xs border', rpe === v ? 'bg-edn-primary text-edn-on-primary border-edn-primary font-bold' : 'border-zinc-700 text-zinc-300')}>{v}</button>)}</div>
        <p className="text-[11px] text-zinc-500 mt-1">{rpe ? `${rpe}/10 — ${RPE_HINT[Number(rpe)] ?? (Number(rpe) % 2 === 0 ? 'entre os dois vizinhos' : '')}` : 'Sem RPE, a carga é estimada só pela duração e o treino não é ajustado por esta atividade.'}</p>
      </section>
      <section className="space-y-2">
        <label className="block"><span className="text-xs text-zinc-400">Observações</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100" /></label>
        <label className="block"><span className="text-xs text-zinc-400">Algum desconforto? (região e o que sentiu)</span><input value={discomfort} onChange={(e) => setDiscomfort(e.target.value)} placeholder="ex.: joelho direito, incômodo leve" className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
      </section>
    </Sheet>
  );
}

// ─── M05 / M06 ──────────────────────────────────────────────────────────────
export function ScheduleActivitySheet({ supabase, userId, defaultDate, onClose, onSaved }: { supabase?: any; userId?: string | null; defaultDate: Date; onClose: () => void; onSaved: () => void }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const pad = (n: number) => String(n).padStart(2, '0');
  const [modality, setModality] = useState<ModalityId | null>(null);
  const [name, setName] = useState('');
  const [date, setDate] = useState(`${defaultDate.getFullYear()}-${pad(defaultDate.getMonth() + 1)}-${pad(defaultDate.getDate())}`);
  const [time, setTime] = useState('19:00');
  const [duration, setDuration] = useState('60');
  const [intensity, setIntensity] = useState<'low' | 'moderate' | 'high' | ''>('');
  const [priority, setPriority] = useState('flexible');
  const [flex, setFlex] = useState('movable_same_day');
  const [location, setLocation] = useState('');
  const [goal, setGoal] = useState('');
  const [recurring, setRecurring] = useState(false);
  const [freq, setFreq] = useState<'WEEKLY' | 'DAILY' | 'MONTHLY'>('WEEKLY');
  const [interval, setInterval_] = useState('1');
  const [days, setDays] = useState<string[]>([]);
  const [endKind, setEndKind] = useState<'never' | 'until' | 'count'>('never');
  const [until, setUntil] = useState('');
  const [count, setCount] = useState('10');
  const [saving, setSaving] = useState(false);

  const rrule = useMemo(() => {
    const parts = [`FREQ=${freq}`];
    if (Number(interval) > 1) parts.push(`INTERVAL=${Number(interval)}`);
    if (freq === 'WEEKLY' && days.length) parts.push(`BYDAY=${days.join(',')}`);
    if (freq === 'MONTHLY') parts.push(`BYMONTHDAY=${Number(date.slice(8, 10))}`);
    if (endKind === 'count') parts.push(`COUNT=${Math.max(1, Number(count) || 1)}`);
    if (endKind === 'until' && until) parts.push(`UNTIL=${until.replace(/-/g, '')}`);
    return parts.join(';');
  }, [freq, interval, days, endKind, count, until, date]);
  const preview = useMemo(() => {
    if (!recurring) return [];
    try {
      const from = new Date(`${date}T00:00:00`).toISOString(); const to = new Date(new Date(from).getTime() + 92 * 86400000).toISOString();
      return expand({ id: 'preview', rrule, dtstart: `${date}T${time}`, tz: 'America/Sao_Paulo' }, from, to).occurrences.slice(0, 6);
    } catch { return []; }
  }, [recurring, rrule, date, time]);

  async function save() {
    if (!modality) { toast('Escolha a modalidade.'); return; }
    setSaving(true);
    try {
      const startAt = new Date(`${date}T${time}:00`).toISOString();
      const body = { modalityId: modality, customName: name.trim() || null, startAt, tz: 'America/Sao_Paulo', plannedDurationMin: parseInt(duration) || null, plannedIntensity: intensity || null, priority, flexibility: recurring && flex === 'movable_same_day' ? 'fixed' : flex, location: location || null, goal: goal || null, recurrence: recurring ? { rrule, until: endKind === 'until' && until ? new Date(`${until}T23:59:59`).toISOString() : null, count: endKind === 'count' ? Number(count) : null } : undefined };
      // Fase 5 (offline): grava direto pela fila existente (RLS do próprio usuário); sem rede fica na outbox e sobe depois.
      if (supabase && userId) {
        if (recurring) { try { parseRRule(rrule); } catch { toast.error('Recorrência inválida.'); return; } }
        const common = { user_id: userId, modality_id: modality, custom_name: body.customName, tz: body.tz, planned_duration_min: body.plannedDurationMin, planned_intensity: body.plannedIntensity, priority: body.priority, flexibility: body.flexibility };
        const row = recurring
          ? { id: newId(), ...common, rrule, dtstart: startAt, until: body.recurrence?.until ?? null, count: body.recurrence?.count ?? null, active: true }
          : { id: newId(), ...common, start_at: startAt, location: body.location, goal: body.goal, status: 'planned', created_by: 'athlete' };
        const result = await insertOrQueue(supabase, [{ table: recurring ? 'activity_recurrences' : 'planned_activities', rows: [row] }], recurring ? 'Série' : 'Agendamento');
        if (result === 'error') { toast.error('Não foi possível agendar agora. Tente de novo mais tarde.'); return; }
        toast.success(result === 'queued' ? 'Agendamento salvo offline — sobe ao reconectar.' : recurring ? `Série criada: ${(() => { try { return describeRRule(rrule, `${date}T${time}`); } catch { return rrule; } })()}. Nada foi criado em massa.` : 'Atividade agendada.');
        if (result === 'sent') flushQueue(supabase).catch(() => {});
      } else {
        const res = await fetch('/api/planned-activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await res.json().catch(() => ({}));
        if (res.status === 503) { toast.error('Agendar ainda não está disponível nesta versão. Registrar a atividade já funciona.'); return; }
        if (!res.ok) { toast.error(j.error ?? 'Não foi possível agendar.'); return; }
        toast.success(recurring ? `Série criada: ${j.description ?? ''}. Nada foi criado em massa.` : 'Atividade agendada.');
      }
      try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type: recurring ? 'RecurrenceChanged' : 'PlannedActivityChanged' } })); } catch { /* */ }
      onSaved(); onClose();
    } finally { setSaving(false); }
  }

  return (
    <Sheet title="Agendar atividade" sub="Planejada nunca conta como realizada. A reconciliação acontece quando a atividade acontece." onClose={onClose}
      footer={<><Button variant="outline" className="flex-1 border-zinc-700 text-zinc-300" onClick={onClose} disabled={saving}>Cancelar</Button><Button className="flex-1 bg-edn-primary hover:bg-edn-primary-strong text-edn-on-primary border-0" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <><CalendarPlus className="h-4 w-4 mr-1" />Agendar</>}</Button></>}>
      <section><p className="text-sm font-semibold text-zinc-100 mb-2">Modalidade</p><ModalityPicker value={modality} onChange={setModality} /></section>
      <section className="grid grid-cols-2 gap-2">
        <label className="block col-span-2"><span className="text-xs text-zinc-400">Nome (opcional)</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: Funcional da academia" className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <label className="block"><span className="text-xs text-zinc-400">{recurring ? 'Primeira data' : 'Data'}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <label className="block"><span className="text-xs text-zinc-400">Hora</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <label className="block"><span className="text-xs text-zinc-400">Duração (min)</span><input type="number" inputMode="numeric" min={5} value={duration} onChange={(e) => setDuration(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <div className="block"><span className="text-xs text-zinc-400">Intensidade prevista</span><div className="flex gap-1.5 mt-1">{(['low', 'moderate', 'high'] as const).map((v) => <Chip key={v} on={intensity === v} onClick={() => setIntensity(intensity === v ? '' : v)}>{v === 'low' ? 'leve' : v === 'moderate' ? 'moderada' : 'alta'}</Chip>)}</div></div>
      </section>
      <section>
        <p className="text-sm font-semibold text-zinc-100">Prioridade</p>
        <div className="flex flex-wrap gap-1.5 mt-2">{PRIORITY.map((p) => <Chip key={p.id} on={priority === p.id} onClick={() => setPriority(p.id)}>{p.label}</Chip>)}</div>
        <p className="text-[11px] text-zinc-500 mt-1">{PRIORITY.find((p) => p.id === priority)?.why}</p>
        <div className="flex flex-wrap gap-1.5 mt-2">{FLEX.map((f) => <Chip key={f.id} on={flex === f.id} onClick={() => setFlex(f.id)}>{f.label}</Chip>)}</div>
      </section>
      <section className="grid grid-cols-2 gap-2">
        <label className="block"><span className="text-xs text-zinc-400">Local</span><input value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
        <label className="block"><span className="text-xs text-zinc-400">Objetivo</span><input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="ex.: condicionamento" className="mt-1 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /></label>
      </section>
      <section>
        <label className="flex items-center gap-2 text-sm text-zinc-200 cursor-pointer"><input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--edn-primary))]" /><Repeat className="h-4 w-4 text-zinc-400" />Repetir</label>
        {recurring && (
          <div className="mt-3 space-y-3 rounded-xl border border-zinc-800 p-3">
            <div className="flex flex-wrap gap-1.5">{(['WEEKLY', 'DAILY', 'MONTHLY'] as const).map((f) => <Chip key={f} on={freq === f} onClick={() => setFreq(f)}>{f === 'WEEKLY' ? 'Semanal' : f === 'DAILY' ? 'Diária' : 'Mensal'}</Chip>)}</div>
            {freq === 'WEEKLY' && <div className="flex flex-wrap gap-1.5">{WD.map((d) => <Chip key={d.id} on={days.includes(d.id)} onClick={() => setDays(days.includes(d.id) ? days.filter((x) => x !== d.id) : [...days, d.id])}>{d.label}</Chip>)}</div>}
            <label className="block"><span className="text-xs text-zinc-400">A cada</span><div className="flex items-center gap-2 mt-1"><input type="number" min={1} max={12} value={interval} onChange={(e) => setInterval_(e.target.value)} className="w-20 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" /><span className="text-xs text-zinc-400">{freq === 'WEEKLY' ? 'semana(s)' : freq === 'DAILY' ? 'dia(s)' : 'mês(es)'}</span></div></label>
            <div>
              <span className="text-xs text-zinc-400">Término</span>
              <div className="flex flex-wrap gap-1.5 mt-1">{(['never', 'until', 'count'] as const).map((k) => <Chip key={k} on={endKind === k} onClick={() => setEndKind(k)}>{k === 'never' ? 'Nunca' : k === 'until' ? 'Em uma data' : 'Após n vezes'}</Chip>)}</div>
              {endKind === 'until' && <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="mt-2 w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" />}
              {endKind === 'count' && <input type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} className="mt-2 w-24 rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 min-h-[44px]" />}
            </div>
            <div className="text-[11px] text-zinc-400">
              <p className="text-zinc-300">{(() => { try { return describeRRule(rrule, `${date}T${time}`); } catch { return rrule; } })()}</p>
              {preview.length > 0 && <p className="mt-1">Próximas: {preview.map((o) => o.occurrenceDate.slice(8, 10) + '/' + o.occurrenceDate.slice(5, 7)).join(' · ')}</p>}
              <p className="mt-1">Nada é criado em massa: as ocorrências aparecem conforme você navega no calendário.</p>
            </div>
          </div>
        )}
      </section>
    </Sheet>
  );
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
