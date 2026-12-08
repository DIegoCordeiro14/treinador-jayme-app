'use client';

/**
 * Folhas de planejamento da Onda 4 (13 §4.4–4.6), todas em BottomSheet:
 * - ScheduleSheet: agendar avulsa ou série em ≤ 6 interações, com a regra em frase (C-04);
 * - OccurrenceEditSheet: ⋯ → Editar (nome, duração, intensidade, local, objetivo, notas) — C-05;
 * - SeriesEditSheet: dias, hora, duração, término, pausar até, cancelar série — C-05 (corte via PATCH `following`);
 * - ScopeSheet: cancelar / mover ("só esta", "esta e as próximas", "toda a série") — C-06;
 * - HowWasItSheet: "Como foi?" antes de marcar como feita (duração e esforço) — C-07;
 * - ReconcileSheet: "É a mesma?" com materialização correta (CD-2, CD-3).
 * Tudo fala com /api/planned-activities (PATCH/POST existentes). Nenhum motor é tocado.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { MODALITIES, candidatesInFamily, familyOf, labelOf, matchKeyword, type Category, type ModalityId } from '@/lib/sports/catalog';
import { fromProviderString } from '@/lib/sports/normalize';
import { expand, parseRRule } from '@/lib/sports/recurrence';
import { newId, insertOrQueue } from '@/lib/offline-queue';
import type { LogicalActivity } from '@/lib/sports/calendar';
import { FAMILY_LABEL_PT, FLEX_PT, INTENSITY_PT, PRIORITY_PT, familyColor, readRecentModalities, rruleToFrase } from './activity-ui';

const input = 'mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 min-h-[44px] focus:outline-none focus:ring-2 focus:ring-edn-primary';
const WD: { id: 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU'; label: string }[] = [{ id: 'MO', label: 'Seg' }, { id: 'TU', label: 'Ter' }, { id: 'WE', label: 'Qua' }, { id: 'TH', label: 'Qui' }, { id: 'FR', label: 'Sex' }, { id: 'SA', label: 'Sáb' }, { id: 'SU', label: 'Dom' }];
const JS_TO_WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;
const FAMILIES: Category[] = ['cardio', 'strength', 'functional', 'aquatic', 'combat', 'team', 'racket', 'mobility', 'other'];
const PRIORITY_IDS = ['flexible', 'priority', 'mandatory', 'optional', 'competitive', 'recreational'];
const FLEX_IDS = ['movable_week', 'movable_same_day', 'fixed'];
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ddmm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const hmOf = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const sortDays = (ds: string[]) => [...ds].sort((a, b) => WD.findIndex((w) => w.id === a) - WD.findIndex((w) => w.id === b));

function Chip({ on, onClick, children, color, small }: { on: boolean; onClick: () => void; children: React.ReactNode; color?: string; small?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn('inline-flex min-h-[44px] items-center gap-1.5 rounded-full border text-sm', small ? 'px-3' : 'px-3.5', on ? 'border-edn-primary bg-edn-primary font-semibold text-edn-on-primary' : 'border-zinc-700 text-zinc-200 hover:border-zinc-500')}>
      {color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden />}{children}
    </button>
  );
}

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-zinc-800 px-3 text-sm font-semibold text-zinc-200">{title}<span className="text-xs font-normal text-zinc-500">{open ? 'ocultar' : 'opcional'}</span></button>
      {open && <div className="mt-3 space-y-3">{children}</div>}
    </section>
  );
}

function ModalityChooser({ value, onChange }: { value: ModalityId | null; onChange: (m: ModalityId) => void }) {
  const [fam, setFam] = useState<Category>(value ? familyOf(value) : 'cardio');
  const [q, setQ] = useState('');
  const recent = useMemo(() => readRecentModalities(), []);
  const list = useMemo<ModalityId[]>(() => {
    const term = q.trim();
    if (term) { const kw = matchKeyword(term); const norm = fromProviderString(term, 'manual').modalityId; const byText = MODALITIES.filter((m) => m.labelPt.toLowerCase().includes(term.toLowerCase())).map((m) => m.id); return [...new Set([kw ?? '', norm !== 'other.unknown' ? norm : '', ...byText].filter(Boolean))].slice(0, 14); }
    const c = candidatesInFamily(fam); return c.length ? c : MODALITIES.filter((m) => m.category === fam).map((m) => m.id);
  }, [fam, q]);
  return (
    <div className="space-y-2">
      {recent.length > 0 && !q && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Recentes">{recent.map((m) => <Chip key={m} on={value === m} onClick={() => { onChange(m); setFam(familyOf(m)); }} color={familyColor(familyOf(m))}>{labelOf(m)}</Chip>)}</div>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar modalidade" aria-label="Buscar modalidade" className={cn(input, 'mt-0')} />
      {!q && <div className="flex flex-wrap gap-1.5" role="group" aria-label="Família">{FAMILIES.map((f) => <Chip key={f} on={fam === f} onClick={() => setFam(f)} color={familyColor(f)} small>{FAMILY_LABEL_PT[f]}</Chip>)}</div>}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Modalidades">{list.map((m) => <Chip key={m} on={value === m} onClick={() => onChange(m)} small>{labelOf(m)}</Chip>)}</div>
    </div>
  );
}

async function patch(body: Record<string, unknown>): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const res = await fetch('/api/planned-activities', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok && json?.ok !== false, status: res.status, json };
}
function emit(type: string) { try { window.dispatchEvent(new CustomEvent('athlete-event', { detail: { type } })); } catch { /* */ } }
/** Mensagem da API só vai para a tela se já for frase (nunca códigos/inglês — CD-11). */
const err = (j: Record<string, unknown>, fallback: string) => (typeof j.error === 'string' && j.error.length > 12 && /[áéíóúãõçÁÉÍÓÚ ]/.test(j.error) ? j.error : fallback);

// ─── Agendar (13 §4.4) ────────────────────────────────────────────────────────
export function ScheduleSheet({ open, onOpenChange, initialDate, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; initialDate?: Date | null; onSaved?: () => void }) {
  const [modality, setModality] = useState<ModalityId | null>(null);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('19:00');
  const [duration, setDuration] = useState('60');
  const [repeat, setRepeat] = useState(false);
  const [days, setDays] = useState<string[]>([]);
  const [every, setEvery] = useState<1 | 2>(1);
  const [endKind, setEndKind] = useState<'never' | 'until' | 'count'>('never');
  const [until, setUntil] = useState('');
  const [count, setCount] = useState('12');
  const [intensity, setIntensity] = useState('');
  const [priority, setPriority] = useState('flexible');
  const [flex, setFlex] = useState('movable_week');
  const [place, setPlace] = useState('');
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const d = initialDate ?? new Date();
    const now = new Date();
    const sameDay = ymd(d) === ymd(now);
    setDate(ymd(sameDay && d.getTime() < now.getTime() ? now : d));
    setTime(sameDay ? (now.getHours() >= 21 ? '19:00' : `${pad(Math.max(now.getHours() + 1, 6))}:00`) : '19:00');
    setModality(readRecentModalities()[0] ?? null); setName(''); setDuration('60'); setRepeat(false); setDays([JS_TO_WD[d.getDay()]]); setEvery(1); setEndKind('never'); setUntil(''); setCount('12'); setIntensity(''); setPriority('flexible'); setFlex('movable_week'); setPlace(''); setGoal('');
  }, [open, initialDate]);

  const rrule = useMemo(() => [`FREQ=WEEKLY`, every > 1 ? `INTERVAL=${every}` : '', days.length ? `BYDAY=${sortDays(days).join(',')}` : '', endKind === 'count' && Number(count) > 0 ? `COUNT=${Number(count)}` : ''].filter(Boolean).join(';'), [days, every, endKind, count]);
  const phrase = useMemo(() => repeat ? rruleToFrase(rrule, { time, durationMin: parseInt(duration, 10) || null, fromYmd: date, untilYmd: endKind === 'until' && until ? until : null, count: endKind === 'count' ? Number(count) || null : null }) : '', [repeat, rrule, time, duration, date, endKind, until, count]);
  const preview = useMemo(() => {
    if (!repeat || !date || !days.length) return [] as string[];
    try {
      const from = new Date(`${date}T00:00:00`); const to = new Date(from.getTime() + 60 * 86400000);
      const ex = expand({ id: 'preview', rrule, dtstart: `${date}T${time}`, tz: 'America/Sao_Paulo', until: endKind === 'until' && until ? until : null, count: endKind === 'count' ? Number(count) || null : null }, from.toISOString(), to.toISOString());
      return ex.occurrences.slice(0, 4).map((o) => ddmm(o.occurrenceDate));
    } catch { return []; }
  }, [repeat, date, days, rrule, time, endKind, until, count]);

  async function save() {
    if (!modality) { toast('Escolha a modalidade.'); return; }
    if (!date || !time) { toast('Confira a data e a hora.'); return; }
    if (repeat && !days.length) { toast('Escolha pelo menos um dia da semana.'); return; }
    if (repeat) { try { parseRRule(rrule); } catch { toast.error('Recorrência inválida. Confira os dias.'); return; } }
    setBusy(true);
    try {
      const startAt = new Date(`${date}T${time}:00`).toISOString();
      const dur = parseInt(duration, 10) || null;
      const body = { modalityId: modality, customName: name.trim() || null, startAt, tz: 'America/Sao_Paulo', plannedDurationMin: dur, plannedIntensity: intensity || null, priority, flexibility: flex, location: place.trim() || null, goal: goal.trim() || null, recurrence: repeat ? { rrule, until: endKind === 'until' && until ? new Date(`${until}T23:59:59`).toISOString() : null, count: endKind === 'count' ? Number(count) || null : null } : undefined };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        // sem rede: a mesma linha que a rota gravaria, pela fila offline (CD-5: local e objetivo também na série)
        const { createClient } = await import('@/lib/supabase/client');
        const sb = createClient(); const { data: { user } } = await sb.auth.getUser(); if (!user) { toast.error('Sua sessão expirou. Entre de novo.'); return; }
        const common = { user_id: user.id, modality_id: modality, custom_name: body.customName, tz: body.tz, planned_duration_min: dur, planned_intensity: body.plannedIntensity, priority, flexibility: flex };
        const row = repeat
          ? { id: newId(), ...common, rrule, dtstart: startAt, until: body.recurrence?.until ?? null, count: body.recurrence?.count ?? null, active: true, location: body.location, goal: body.goal }
          : { id: newId(), ...common, start_at: startAt, location: body.location, goal: body.goal, status: 'planned', created_by: 'athlete' };
        const r = await insertOrQueue(sb, [{ table: repeat ? 'activity_recurrences' : 'planned_activities', rows: [row] }], repeat ? 'Série' : 'Agendamento');
        if (r === 'error') { toast.error('Não foi possível agendar agora. Tente de novo.'); return; }
        toast.success('Agendamento guardado no aparelho. Sobe quando a conexão voltar.');
      } else {
        const res = await fetch('/api/planned-activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (res.status === 503) { toast.error('Agendar ainda não está disponível nesta versão. Registrar a atividade já funciona.'); return; }
        if (!res.ok) { toast.error(err(j, 'Não foi possível agendar.')); return; }
        toast.success(repeat ? `Série criada: ${phrase}.` : `${name.trim() || labelOf(modality)} agendada para ${ddmm(date)} às ${time}.`);
      }
      emit(repeat ? 'RecurrenceChanged' : 'PlannedActivityChanged');
      onSaved?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Agendar atividade" description="Nada é criado em massa: a série vira ocorrências só quando você olha a agenda." hideClose
      footer={<>
        <Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
        <Button className="min-h-[44px] flex-1 border-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong sm:flex-none sm:px-6" onClick={save} disabled={busy || !modality}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : repeat ? 'Criar série' : 'Agendar'}</Button>
      </>}>
      <div className="space-y-5">
        <section><h3 className="mb-2 text-sm font-semibold text-zinc-100">O quê <span className="text-edn-danger" aria-hidden>*</span></h3><ModalityChooser value={modality} onChange={setModality} /></section>
        <section className="grid grid-cols-2 gap-2" aria-label="Quando">
          <label className="block"><span className="text-xs text-zinc-400">{repeat ? 'A partir de' : 'Dia'}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} /></label>
          <label className="block"><span className="text-xs text-zinc-400">Hora</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} /></label>
          <label className="block"><span className="text-xs text-zinc-400">Duração (min)</span><input type="number" inputMode="numeric" min={5} value={duration} onChange={(e) => setDuration(e.target.value)} className={input} /></label>
          <label className="block"><span className="text-xs text-zinc-400">Nome (opcional)</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder={modality ? labelOf(modality) : 'ex.: Jiu-jitsu'} className={input} /></label>
        </section>
        <section className="space-y-2">
          <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-zinc-800 px-3">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100"><Repeat className="h-4 w-4 text-zinc-400" aria-hidden />Repetir toda semana</span>
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="h-5 w-5 accent-edn-primary" />
          </label>
          {repeat && (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">{WD.map((w) => <Chip key={w.id} on={days.includes(w.id)} onClick={() => setDays((d) => d.includes(w.id) ? d.filter((x) => x !== w.id) : [...d, w.id])} small>{w.label}</Chip>)}</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Frequência"><Chip on={every === 1} onClick={() => setEvery(1)} small>Toda semana</Chip><Chip on={every === 2} onClick={() => setEvery(2)} small>A cada 15 dias</Chip></div>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Término">
                <Chip on={endKind === 'never'} onClick={() => setEndKind('never')} small>Sem fim</Chip>
                <Chip on={endKind === 'until'} onClick={() => setEndKind('until')} small>Até uma data</Chip>
                <Chip on={endKind === 'count'} onClick={() => setEndKind('count')} small>Número de vezes</Chip>
                {endKind === 'until' && <input type="date" aria-label="Até" value={until} min={date} onChange={(e) => setUntil(e.target.value)} className={cn(input, 'mt-0 w-auto')} />}
                {endKind === 'count' && <input type="number" aria-label="Quantas vezes" min={1} value={count} onChange={(e) => setCount(e.target.value)} className={cn(input, 'mt-0 w-24')} />}
              </div>
              {phrase && <p className="text-sm text-zinc-100"><span className="font-semibold">{phrase}.</span>{preview.length > 0 && <span className="text-zinc-400"> Próximas: {preview.join(', ')}.</span>}</p>}
            </div>
          )}
        </section>
        <Disclosure title="Prioridade e flexibilidade">
          <div><p className="text-xs text-zinc-400">Prioridade</p><div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Prioridade">{PRIORITY_IDS.map((p) => <Chip key={p} on={priority === p} onClick={() => setPriority(p)} small>{PRIORITY_PT[p]}</Chip>)}</div></div>
          <div><p className="text-xs text-zinc-400">Pode mudar?</p><div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Flexibilidade">{FLEX_IDS.map((f) => <Chip key={f} on={flex === f} onClick={() => setFlex(f)} small>{FLEX_PT[f]}</Chip>)}</div></div>
          <div><p className="text-xs text-zinc-400">Intensidade prevista</p><div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Intensidade">{(['low', 'moderate', 'high'] as const).map((i) => <Chip key={i} on={intensity === i} onClick={() => setIntensity(intensity === i ? '' : i)} small>{INTENSITY_PT[i]}</Chip>)}</div></div>
        </Disclosure>
        <Disclosure title="Local e objetivo">
          <label className="block"><span className="text-xs text-zinc-400">Local</span><input value={place} onChange={(e) => setPlace(e.target.value)} className={input} /></label>
          <label className="block"><span className="text-xs text-zinc-400">Objetivo</span><input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="ex.: condicionamento" className={input} /></label>
        </Disclosure>
      </div>
    </BottomSheet>
  );
}

// ─── Editar ocorrência (C-05) ────────────────────────────────────────────────
export function OccurrenceEditSheet({ activity, open, onOpenChange, onDone }: { activity: LogicalActivity | null; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void }) {
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('');
  const [intensity, setIntensity] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [place, setPlace] = useState('');
  const [goal, setGoal] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || !activity) return;
    setName(activity.planned?.customName ?? ''); setDuration(activity.planned?.durationMin ? String(activity.planned.durationMin) : ''); setIntensity(activity.planned?.intensity ?? '');
    setDate(activity.day); setTime(hmOf(activity.startAt)); setPlace(''); setGoal(''); setNotes('');
  }, [open, activity]);
  if (!activity) return null;
  const isSeries = !!activity.planned?.recurrenceId;
  async function save() {
    if (!activity) return;
    setBusy(true);
    try {
      const p: Record<string, unknown> = { customName: name.trim() || null, plannedDurationMin: parseInt(duration, 10) || null, plannedIntensity: intensity || null };
      if (place.trim()) p.location = place.trim(); if (goal.trim()) p.goal = goal.trim(); if (notes.trim()) p.notes = notes.trim();
      const newStart = new Date(`${date}T${time}:00`).toISOString();
      const moved = newStart !== new Date(activity.startAt).toISOString();
      const base = { plannedId: activity.planned?.id ?? undefined, recurrenceId: activity.planned?.recurrenceId ?? undefined, occurrenceDate: activity.planned?.occurrenceDate ?? undefined, scope: 'this' };
      const r1 = await patch({ ...base, action: 'edit', patch: p });
      if (!r1.ok) { toast.error(err(r1.json, 'Não foi possível salvar a edição.')); return; }
      if (moved) {
        const pid = (typeof r1.json.plannedId === 'string' ? r1.json.plannedId : undefined) ?? activity.planned?.id ?? undefined;
        const r2 = await patch({ ...base, plannedId: pid, action: 'reschedule', newStartAt: newStart });
        if (!r2.ok) toast.error(err(r2.json, 'Dados salvos, mas não foi possível mover o horário.'));
      }
      toast.success(isSeries ? 'Só esta ocorrência foi alterada. A série continua igual.' : 'Atividade atualizada.');
      emit('PlannedActivityChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={isSeries ? 'Editar só esta ocorrência' : 'Editar atividade'} description={`${activity.label} · ${ddmm(activity.day)}`} hideClose
      footer={<><Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button><Button className="min-h-[44px] flex-1 border-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong sm:flex-none sm:px-6" onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : 'Salvar'}</Button></>}>
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2 block"><span className="text-xs text-zinc-400">Nome</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder={labelOf(activity.modalityId)} className={input} /></label>
        <label className="block"><span className="text-xs text-zinc-400">Dia</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} /></label>
        <label className="block"><span className="text-xs text-zinc-400">Hora</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} /></label>
        <label className="block"><span className="text-xs text-zinc-400">Duração (min)</span><input type="number" inputMode="numeric" min={5} value={duration} onChange={(e) => setDuration(e.target.value)} className={input} /></label>
        <div><p className="text-xs text-zinc-400">Intensidade</p><div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Intensidade">{(['low', 'moderate', 'high'] as const).map((i) => <Chip key={i} on={intensity === i} onClick={() => setIntensity(intensity === i ? '' : i)} small>{INTENSITY_PT[i]}</Chip>)}</div></div>
        <label className="block"><span className="text-xs text-zinc-400">Local</span><input value={place} onChange={(e) => setPlace(e.target.value)} className={input} /></label>
        <label className="block"><span className="text-xs text-zinc-400">Objetivo</span><input value={goal} onChange={(e) => setGoal(e.target.value)} className={input} /></label>
        <label className="col-span-2 block"><span className="text-xs text-zinc-400">Notas</span><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={cn(input, 'py-2')} /></label>
      </div>
      {isSeries && <p className="mt-3 text-xs text-zinc-500">Para mudar dias, hora ou duração de todas as próximas, use &quot;Editar série&quot;.</p>}
    </BottomSheet>
  );
}

// ─── Editar série (13 §4.6, C-05) ────────────────────────────────────────────
interface RecRow { id: string; rrule: string; dtstart: string; until: string | null; planned_duration_min: number | null; paused_from: string | null; paused_until: string | null; custom_name: string | null }

export function SeriesEditSheet({ activity, open, onOpenChange, onDone }: { activity: LogicalActivity | null; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void }) {
  const [rec, setRec] = useState<RecRow | null>(null);
  const [days, setDays] = useState<string[]>([]);
  const [every, setEvery] = useState<1 | 2>(1);
  const [time, setTime] = useState('19:00');
  const [duration, setDuration] = useState('60');
  const [endKind, setEndKind] = useState<'never' | 'until'>('never');
  const [until, setUntil] = useState('');
  const [pauseUntil, setPauseUntil] = useState('');
  const [applyFrom, setApplyFrom] = useState<'next' | 'today'>('next');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const recurrenceId = activity?.planned?.recurrenceId ?? null;

  useEffect(() => {
    if (!open || !recurrenceId) return;
    let alive = true; setLoading(true); setRec(null);
    const from = new Date(Date.now() - 400 * 86400000).toISOString(); const to = new Date(Date.now() + 400 * 86400000).toISOString();
    fetch(`/api/planned-activities?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`).then((r) => r.ok ? r.json() : null).then((j) => {
      if (!alive) return;
      const r = ((j?.recurrences ?? []) as RecRow[]).find((x) => x.id === recurrenceId) ?? null;
      setRec(r);
      if (r) {
        try { const pr = parseRRule(r.rrule); setDays(pr.byDay.map((b) => b.day)); setEvery(pr.interval === 2 ? 2 : 1); } catch { setDays([]); }
        setTime(hmOf(r.dtstart));
        setDuration(r.planned_duration_min ? String(r.planned_duration_min) : '60');
        setEndKind(r.until ? 'until' : 'never'); setUntil(r.until ? String(r.until).slice(0, 10) : '');
        setPauseUntil(r.paused_until ? String(r.paused_until).slice(0, 10) : ''); setApplyFrom('next');
      }
    }).catch(() => { if (alive) setRec(null); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, recurrenceId]);

  const rrule = useMemo(() => [`FREQ=WEEKLY`, every > 1 ? `INTERVAL=${every}` : '', days.length ? `BYDAY=${sortDays(days).join(',')}` : ''].filter(Boolean).join(';'), [days, every]);
  if (!activity || !recurrenceId) return null;
  const todayYmd = ymd(new Date());
  const fromYmd = applyFrom === 'today' ? todayYmd : (activity.day > todayYmd ? activity.day : ymd(new Date(Date.now() + 86400000)));
  const phrase = rruleToFrase(rrule, { time, durationMin: parseInt(duration, 10) || null, fromYmd, untilYmd: endKind === 'until' && until ? until : null });
  const paused = !!(rec?.paused_until && String(rec.paused_until).slice(0, 10) >= todayYmd);

  async function saveRule() {
    if (!days.length) { toast('Escolha pelo menos um dia.'); return; }
    setBusy(true);
    try {
      // estratégia de corte: a série atual fecha na véspera de `fromYmd`; a nova nasce com a regra editada (PATCH `following`)
      const r = await patch({ recurrenceId, occurrenceDate: fromYmd, scope: 'following', action: 'edit', patch: { rrule, time, until: endKind === 'until' && until ? until : null, plannedDurationMin: parseInt(duration, 10) || null } });
      if (!r.ok) { toast.error(err(r.json, 'Não foi possível alterar a série.')); return; }
      toast.success(`Série atualizada: ${phrase}. O que já foi feito não muda.`);
      emit('RecurrenceChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }
  async function pause() {
    if (!pauseUntil) { toast('Escolha até quando pausar.'); return; }
    setBusy(true);
    try {
      const r = await patch({ recurrenceId, scope: 'all', action: 'edit', patch: { pausedFrom: todayYmd, pausedUntil: pauseUntil } });
      if (!r.ok) { toast.error(err(r.json, 'Não foi possível pausar a série.')); return; }
      toast.success(`Série pausada até ${ddmm(pauseUntil)}. Volta sozinha depois.`);
      emit('RecurrenceChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }
  async function resume() {
    setBusy(true);
    try {
      const r = await patch({ recurrenceId, scope: 'all', action: 'edit', patch: { pausedFrom: null, pausedUntil: null } });
      if (!r.ok) { toast.error(err(r.json, 'Não foi possível retomar a série.')); return; }
      toast.success('Série retomada.'); emit('RecurrenceChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }
  async function cancelSeries() {
    setBusy(true);
    try {
      const r = await patch({ recurrenceId, scope: 'all', action: 'cancel' });
      if (!r.ok) { toast.error(err(r.json, 'Não foi possível cancelar a série.')); return; }
      toast.success('Série cancelada. O que já foi feito continua no histórico.'); emit('RecurrenceChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }

  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Editar série" description={rec ? rruleToFrase(rec.rrule, { time: hmOf(rec.dtstart), durationMin: rec.planned_duration_min }) : activity.label} hideClose
      footer={<><Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => onOpenChange(false)} disabled={busy}>Fechar</Button><Button className="min-h-[44px] flex-1 border-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong sm:flex-none sm:px-6" onClick={saveRule} disabled={busy || loading || !rec}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : 'Salvar regra'}</Button></>}>
      {loading ? <p className="text-sm text-zinc-400">Carregando a série…</p> : !rec ? <p className="text-sm text-zinc-400">Não encontramos essa série. Ela pode ter sido cancelada.</p> : (
        <div className="space-y-5">
          <section className="space-y-3">
            <div><p className="text-xs text-zinc-400">Dias</p><div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Dias da semana">{WD.map((w) => <Chip key={w.id} on={days.includes(w.id)} onClick={() => setDays((d) => d.includes(w.id) ? d.filter((x) => x !== w.id) : [...d, w.id])} small>{w.label}</Chip>)}</div></div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Frequência"><Chip on={every === 1} onClick={() => setEvery(1)} small>Toda semana</Chip><Chip on={every === 2} onClick={() => setEvery(2)} small>A cada 15 dias</Chip></div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="text-xs text-zinc-400">Hora</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} /></label>
              <label className="block"><span className="text-xs text-zinc-400">Duração (min)</span><input type="number" inputMode="numeric" min={5} value={duration} onChange={(e) => setDuration(e.target.value)} className={input} /></label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Término"><Chip on={endKind === 'never'} onClick={() => setEndKind('never')} small>Sem fim</Chip><Chip on={endKind === 'until'} onClick={() => setEndKind('until')} small>Até uma data</Chip>{endKind === 'until' && <input type="date" aria-label="Até" value={until} onChange={(e) => setUntil(e.target.value)} className={cn(input, 'mt-0 w-auto')} />}</div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Aplicar a partir de"><span className="text-xs text-zinc-400">Aplicar a partir</span><Chip on={applyFrom === 'next'} onClick={() => setApplyFrom('next')} small>da próxima</Chip><Chip on={applyFrom === 'today'} onClick={() => setApplyFrom('today')} small>de hoje</Chip></div>
            <p className="text-sm text-zinc-100"><span className="font-semibold">{phrase}.</span> <span className="text-zinc-400">O que já foi feito não muda.</span></p>
          </section>
          <section className="space-y-2 rounded-xl border border-zinc-800 p-3">
            <p className="text-sm font-semibold text-zinc-100">{paused ? `Pausada até ${ddmm(String(rec.paused_until))}` : 'Pausar a série'}</p>
            {paused ? <Button variant="outline" className="min-h-[44px] w-full border-zinc-700 text-zinc-200" onClick={resume} disabled={busy}>Retomar agora</Button> : (
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" aria-label="Pausar até" min={todayYmd} value={pauseUntil} onChange={(e) => setPauseUntil(e.target.value)} className={cn(input, 'mt-0 w-auto flex-1')} />
                <Button variant="outline" className="min-h-[44px] border-zinc-700 text-zinc-200" onClick={pause} disabled={busy || !pauseUntil}>Pausar até essa data</Button>
              </div>
            )}
            <p className="text-xs text-zinc-500">Enquanto pausada, nada é cobrado nem aparece como não feito.</p>
          </section>
          <button type="button" onClick={cancelSeries} disabled={busy} className="min-h-[44px] w-full rounded-lg border border-edn-danger/40 text-sm font-semibold text-edn-danger hover:bg-edn-danger/10">Cancelar série</button>
        </div>
      )}
    </BottomSheet>
  );
}

// ─── Escopo: cancelar / mover (C-06, 13 §4.5) ────────────────────────────────
export function ScopeSheet({ activity, action, open, onOpenChange, onDone, presetDate }: { activity: LogicalActivity | null; action: 'cancel' | 'reschedule'; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void; presetDate?: string | null }) {
  const [scope, setScope] = useState<'this' | 'following' | 'all'>('this');
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open || !activity) return; setScope('this'); setNewDate(presetDate ?? activity.day); setNewTime(hmOf(activity.startAt)); }, [open, activity, presetDate]);
  if (!activity) return null;
  const isSeries = !!activity.planned?.recurrenceId;
  const consequence: Record<string, string> = {
    this: action === 'cancel' ? 'Só esta ocorrência é cancelada; a série continua.' : 'Só esta ocorrência muda de dia ou hora.',
    following: action === 'cancel' ? 'A série termina na véspera. O que já foi feito não muda.' : 'A série atual fecha e uma nova começa nesta data com o novo horário. O que já foi feito não muda.',
    all: action === 'cancel' ? 'A série inteira é cancelada. O que já foi feito fica no histórico.' : 'Toda a série passa ao novo horário. O que já foi feito não muda.',
  };
  async function run() {
    if (!activity) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = { action, scope: isSeries ? scope : 'this', plannedId: activity.planned?.id ?? undefined, recurrenceId: activity.planned?.recurrenceId ?? undefined, occurrenceDate: activity.planned?.occurrenceDate ?? undefined };
      if (action === 'reschedule') body.newStartAt = new Date(`${newDate}T${newTime}:00`).toISOString();
      const r = await patch(body);
      if (!r.ok) { toast.error(err(r.json, 'Não foi possível alterar.')); return; }
      toast.success(action === 'cancel' ? (isSeries && scope !== 'this' ? 'Série cancelada.' : 'Atividade cancelada.') : `${activity.label} movida para ${ddmm(newDate)} às ${newTime}${isSeries && scope === 'this' ? ' (só esta)' : ''}.`);
      emit(isSeries ? 'RecurrenceChanged' : 'PlannedActivityChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title={action === 'cancel' ? 'Cancelar atividade' : 'Mover atividade'} description={`${activity.label} · ${ddmm(activity.day)}`} size="sm" hideClose
      footer={<><Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => onOpenChange(false)} disabled={busy}>Voltar</Button><Button className={cn('min-h-[44px] flex-1 border-0 sm:flex-none sm:px-6', action === 'cancel' ? 'bg-edn-danger text-edn-on-primary hover:brightness-110' : 'bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong')} onClick={run} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : action === 'cancel' ? 'Cancelar atividade' : 'Mover'}</Button></>}>
      <div className="space-y-4">
        {action === 'reschedule' && (
          <section className="grid grid-cols-2 gap-2">
            <label className="block"><span className="text-xs text-zinc-400">Novo dia</span><input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={input} /></label>
            <label className="block"><span className="text-xs text-zinc-400">Nova hora</span><input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className={input} /></label>
          </section>
        )}
        {isSeries ? (
          <section className="space-y-2" role="radiogroup" aria-label="Aplicar a">
            {(['this', 'following', 'all'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={scope === s} onClick={() => setScope(s)} className={cn('w-full rounded-xl border p-3 text-left min-h-[44px]', scope === s ? 'border-edn-primary bg-edn-primary/10' : 'border-zinc-800')}>
                <p className="text-sm font-medium text-zinc-100">{s === 'this' ? 'Só esta' : s === 'following' ? 'Esta e as próximas' : 'Toda a série'}</p>
                <p className="mt-0.5 text-xs text-zinc-400">{consequence[s]}</p>
              </button>
            ))}
          </section>
        ) : <p className="text-sm text-zinc-400">{consequence.this}</p>}
      </div>
    </BottomSheet>
  );
}

// ─── Como foi? (C-07) ────────────────────────────────────────────────────────
export function HowWasItSheet({ activity, open, onOpenChange, onConfirm }: { activity: LogicalActivity | null; open: boolean; onOpenChange: (o: boolean) => void; onConfirm: (data: { durationMin: number | null; rpe: number | null }) => Promise<void> | void }) {
  const [duration, setDuration] = useState('');
  const [rpe, setRpe] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && activity) { setDuration(activity.planned?.durationMin ? String(activity.planned.durationMin) : ''); setRpe(''); } }, [open, activity]);
  if (!activity) return null;
  async function go() { setBusy(true); try { await onConfirm({ durationMin: parseInt(duration, 10) || null, rpe: rpe ? Number(rpe) : null }); onOpenChange(false); } finally { setBusy(false); } }
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Como foi?" description={`${activity.label} · ${ddmm(activity.day)}. Sem relógio, a confiança da carga é baixa; o esforço ajuda.`} size="sm" hideClose
      footer={<><Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => onOpenChange(false)} disabled={busy}>Voltar</Button><Button className="min-h-[44px] flex-1 border-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong sm:flex-none sm:px-6" onClick={go} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : <><Check className="mr-1 h-4 w-4" aria-hidden />Marcar como feita</>}</Button></>}>
      <div className="space-y-4">
        <label className="block"><span className="text-xs text-zinc-400">Duração (min)</span><input type="number" inputMode="numeric" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} className={input} /></label>
        <div>
          <p className="text-xs text-zinc-400">Esforço (opcional)</p>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Esforço percebido">{Array.from({ length: 10 }, (_, i) => String(i + 1)).map((v) => <button key={v} type="button" aria-pressed={rpe === v} onClick={() => setRpe(rpe === v ? '' : v)} className={cn('h-11 w-11 rounded-lg border text-sm', rpe === v ? 'border-edn-primary bg-edn-primary font-bold text-edn-on-primary' : 'border-zinc-700 text-zinc-300')}>{v}</button>)}</div>
        </div>
      </div>
    </BottomSheet>
  );
}

// ─── É a mesma? (CD-2 / CD-3) ────────────────────────────────────────────────
export function ReconcileSheet({ activity, open, onOpenChange, onDone }: { activity: LogicalActivity | null; open: boolean; onOpenChange: (o: boolean) => void; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!activity || !activity.suggestion) return null;
  const s = activity.suggestion;
  async function decide(same: boolean) {
    if (!activity) return;
    setBusy(true);
    try {
      let plannedId = activity.planned?.id ?? null;
      if (!plannedId && activity.planned?.recurrenceId) {
        // CD-2: materializa a ocorrência virtual e usa o id devolvido
        const r = await patch({ action: 'edit', scope: 'this', recurrenceId: activity.planned.recurrenceId, occurrenceDate: activity.planned.occurrenceDate, patch: {} });
        if (!r.ok || typeof r.json.plannedId !== 'string') { toast.error('Não foi possível preparar a ocorrência. Tente de novo.'); return; }
        plannedId = r.json.plannedId;
      }
      if (!plannedId) { toast.error('Não encontramos a atividade planejada.'); return; }
      if (!same) {
        // CD-3: a decisão "são diferentes" fica gravada (a sugestão não volta a aparecer)
        const r = await patch({ action: 'reject', plannedId });
        if (!r.ok) { toast.error('Não foi possível guardar a decisão.'); return; }
        toast('Mantidas como atividades diferentes.'); emit('PlannedActivityChanged'); onDone?.(); onOpenChange(false); return;
      }
      const r = await patch({ action: 'confirm', plannedId, realizedId: s.realizedId, realizedTable: s.realizedTable });
      if (!r.ok) { toast.error('Não foi possível juntar as duas.'); return; }
      toast.success('Juntadas: uma só atividade, contada uma vez.'); emit('PlannedActivityChanged'); onDone?.(); onOpenChange(false);
    } finally { setBusy(false); }
  }
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="É a mesma atividade?" description={`Parecem a mesma (${Math.round(s.score * 100)} % de compatibilidade). Nunca juntamos sozinhos quando há dúvida.`} size="sm" hideClose
      footer={<><Button variant="outline" className="min-h-[44px] flex-1 border-zinc-700 text-zinc-300 sm:flex-none" onClick={() => decide(false)} disabled={busy}>São diferentes</Button><Button className="min-h-[44px] flex-1 border-0 bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong sm:flex-none sm:px-6" onClick={() => decide(true)} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Salvando" /> : <><Check className="mr-1 h-4 w-4" aria-hidden />É a mesma (juntar)</>}</Button></>}>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-dashed border-zinc-700 p-3"><p className="text-zinc-500">Agendada</p><p className="mt-1 font-semibold text-zinc-100">{activity.label}</p><p className="text-zinc-400">{hmOf(activity.startAt)} · {activity.planned?.durationMin ?? '?'} min</p></div>
        <div className="rounded-xl border border-zinc-700 p-3"><p className="text-zinc-500">Feita</p><p className="mt-1 font-semibold text-zinc-100">{labelOf(activity.modalityId)}</p><p className="text-zinc-400">{s.realizedTable === 'workout_sessions' ? 'treino do Coach' : 'relógio, Strava ou registro'}</p></div>
      </div>
      {s.reasons.length > 0 && <p className="mt-3 text-xs text-zinc-500">Por quê: {s.reasons.join('; ')}.</p>}
      <p className="mt-2 text-xs text-zinc-500">Se forem a mesma, a carga conta uma vez e a agendada fica como feita.</p>
    </BottomSheet>
  );
}
