'use client';

/**
 * Visão Dia do Calendário (Onda 4, 13 §4.1): faixa de 7 dias com pontos por família, lista única do dia
 * (planejado + realizado, sem duplicidade — C-08), origem legível, menu ⋯ por item (C-05), arrastar com toque
 * longo de 300 ms para outro dia da faixa (C-06), pendentes da fila offline com "aguardando envio" (C-09)
 * e carga da semana em frase (C-10). Só apresentação: as ações sobem por callbacks para a página.
 */
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CloudOff, HelpCircle, MoreHorizontal, Repeat } from 'lucide-react';
import { addDays, format, isSameDay, isToday, parseISO, startOfWeek } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { STATUS_LABEL, type LogicalActivity } from '@/lib/sports/calendar';
import type { WeeklyLoad } from '@/lib/sports/load-engine';
import { FAMILY_LABEL_PT, PRIORITY_PT, familyColor, familyIcon, familyOfRow, originLabel, type PendingCardioRow } from './activity-ui';

export type DayAction = 'edit' | 'move' | 'cancel' | 'complete' | 'reconcile' | 'series';

export interface DayViewProps {
  date: Date;
  onDateChange: (d: Date) => void;
  activities: LogicalActivity[];
  pending: PendingCardioRow[];
  weekLoad: WeeklyLoad | null;
  tablesAvailable: boolean;
  loading: boolean;
  busyKey: string | null;
  onAction: (a: LogicalActivity, action: DayAction) => void;
  /** Soltou um item arrastado em outro dia da faixa (abre a folha de escopo com a data). */
  onDrop: (a: LogicalActivity, newYmd: string) => void;
  onRegister: () => void;
  onSchedule: () => void;
}

const ymd = (d: Date) => format(d, 'yyyy-MM-dd');
const LONG_PRESS_MS = 300;

export function canMove(a: LogicalActivity): boolean {
  return (a.kind === 'planned' || a.kind === 'virtual') && a.status === 'planned' && !a.realized && a.planned?.flexibility !== 'fixed';
}

function realizedOrigin(a: LogicalActivity): string {
  if (a.realized?.table === 'workout_sessions') return 'treino do Coach';
  const p = a.realized?.provider ?? null;
  if (p === 'manual') return 'registro manual';
  return originLabel(p, p === 'manual' ? 'manual' : p === 'strava' ? 'strava' : null);
}

/** C-10 — Nível 1 frase, Nível 2 barras por família em PT, Nível 3 números com explicação. */
export function WeekLoadPhrase({ load }: { load: WeeklyLoad | null }) {
  if (!load || load.counted === 0) return null;
  const r = load.acwr?.internal ?? null;
  const phrase = r == null ? 'Carga da semana registrada; ainda sem base para comparar com o habitual.' : r < 0.8 ? 'Carga da semana abaixo do habitual.' : r <= 1.3 ? 'Carga da semana dentro do esperado.' : 'Carga da semana acima do habitual. Vale observar a recuperação.';
  const fams = Object.entries(load.byFamily as Record<string, number>).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return (
    <section aria-label="Carga da semana" className="rounded-xl border border-zinc-800 bg-zinc-900 p-3">
      <p className="text-sm font-semibold text-zinc-100">{phrase}</p>
      {fams.length > 0 && (
        <>
          <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-zinc-800" aria-hidden>
            {fams.map(([f, v]) => <span key={f} style={{ width: `${Math.max(2, (v / Math.max(1, load.internalAu)) * 100)}%`, background: familyColor(f) }} />)}
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
            {fams.map(([f, v]) => <li key={f} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: familyColor(f) }} aria-hidden />{FAMILY_LABEL_PT[f] ?? f} {Math.round((v / Math.max(1, load.internalAu)) * 100)} %</li>)}
          </ul>
        </>
      )}
      <details className="mt-2 text-xs text-zinc-500">
        <summary className="cursor-pointer select-none text-zinc-400 min-h-[32px] inline-flex items-center">Como isso é calculado</summary>
        <p className="mt-1">Carga interna da semana: {Math.round(load.internalAu)} (duração × esforço de cada atividade feita). {r != null ? `Razão entre a carga recente e a habitual: ${r.toFixed(2)} (entre 0,8 e 1,3 é o esperado).` : 'A razão entre carga recente e habitual aparece depois de algumas semanas.'} Só o que foi feito conta; planejado nunca entra.</p>
      </details>
    </section>
  );
}

export function DayView({ date, onDateChange, activities, pending, weekLoad, tablesAvailable, loading, busyKey, onAction, onDrop, onRegister, onSchedule }: DayViewProps) {
  const weekStart = startOfWeek(date, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const selYmd = ymd(date);
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const pressTimer = useRef<number | null>(null);
  const startPt = useRef<{ x: number; y: number } | null>(null);
  const draggingRef = useRef<LogicalActivity | null>(null);

  // fecha o menu ⋯ com Esc ou toque fora
  useEffect(() => {
    if (!menuKey) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuKey(null); };
    const onDown = (e: PointerEvent) => { const t = e.target as HTMLElement | null; if (!t?.closest('[data-day-menu]')) setMenuKey(null); };
    window.addEventListener('keydown', onKey); window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [menuKey]);

  const dayItems = activities
    .filter((a) => a.day === selYmd && a.status !== 'cancelled')
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const realizedIds = new Set(dayItems.map((a) => a.realized?.id).filter(Boolean) as string[]);
  const pendingToday = pending.filter((p) => ymd(new Date(p.performed_at)) === selYmd && !realizedIds.has(p.id));
  const dotsFor = (d: Date) => {
    const k = ymd(d);
    const fams = new Set<string>();
    for (const a of activities) if (a.day === k && a.status !== 'cancelled') fams.add(a.family);
    for (const p of pending) if (ymd(new Date(p.performed_at)) === k) fams.add(familyOfRow(p).family);
    return [...fams].slice(0, 4);
  };

  // ── arrastar com toque longo (C-06) ──
  function clearPress() { if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } }
  function onItemPointerDown(a: LogicalActivity, e: React.PointerEvent<HTMLElement>) {
    if (!canMove(a) || e.button !== 0) return;
    const el = e.currentTarget;
    startPt.current = { x: e.clientX, y: e.clientY };
    const touchBlock = (ev: TouchEvent) => { if (draggingRef.current) ev.preventDefault(); };
    el.addEventListener('touchmove', touchBlock, { passive: false });
    const cleanup = () => { el.removeEventListener('touchmove', touchBlock); el.removeEventListener('pointerup', cleanup); el.removeEventListener('pointercancel', cleanup); };
    el.addEventListener('pointerup', cleanup); el.addEventListener('pointercancel', cleanup);
    clearPress();
    pressTimer.current = window.setTimeout(() => {
      draggingRef.current = a; setDragKey(a.key); setMenuKey(null);
      try { el.setPointerCapture(e.pointerId); } catch { /* */ }
      try { navigator.vibrate?.(10); } catch { /* */ }
    }, LONG_PRESS_MS);
  }
  function onItemPointerMove(e: React.PointerEvent<HTMLElement>) {
    if (!draggingRef.current) {
      if (startPt.current && (Math.abs(e.clientX - startPt.current.x) > 10 || Math.abs(e.clientY - startPt.current.y) > 10)) clearPress();
      return;
    }
    const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const target = under?.closest('[data-day]') as HTMLElement | null;
    setOverDay(target?.dataset.day ?? null);
  }
  function onItemPointerUp(e: React.PointerEvent<HTMLElement>) {
    clearPress();
    const a = draggingRef.current;
    if (a) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* */ }
      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const target = under?.closest('[data-day]') as HTMLElement | null;
      const newYmd = target?.dataset.day ?? null;
      draggingRef.current = null; setDragKey(null); setOverDay(null);
      if (newYmd && newYmd !== a.day) onDrop(a, newYmd);
    }
    startPt.current = null;
  }
  function onItemPointerCancel() { clearPress(); draggingRef.current = null; setDragKey(null); setOverDay(null); startPt.current = null; }

  return (
    <div className="space-y-3">
      {/* faixa de 7 dias */}
      <section aria-label="Semana" className="rounded-xl border border-zinc-800 bg-zinc-900 p-2">
        <div className="flex items-center justify-between px-1">
          <button type="button" onClick={() => onDateChange(addDays(date, -7))} aria-label="Semana anterior" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-800"><ChevronLeft className="h-5 w-5 text-zinc-300" aria-hidden /></button>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-zinc-100">{format(weekStart, "d 'de' MMM", { locale: ptBR })} – {format(addDays(weekStart, 6), "d 'de' MMM", { locale: ptBR })}</h2>
            {!isToday(date) && <button type="button" onClick={() => onDateChange(new Date())} className="min-h-[36px] rounded-md border border-zinc-700 px-2.5 text-xs font-semibold text-zinc-200">Hoje</button>}
          </div>
          <button type="button" onClick={() => onDateChange(addDays(date, 7))} aria-label="Próxima semana" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-zinc-800"><ChevronRight className="h-5 w-5 text-zinc-300" aria-hidden /></button>
        </div>
        <ol className="mt-1 grid grid-cols-7 gap-1" aria-label="Dias da semana">
          {days.map((d) => {
            const k = ymd(d); const sel = isSameDay(d, date); const today = isToday(d); const dots = dotsFor(d);
            return (
              <li key={k}>
                <button type="button" data-day={k} onClick={() => onDateChange(d)} aria-pressed={sel} aria-label={format(d, "EEEE, d 'de' MMMM", { locale: ptBR }) + (today ? ', hoje' : '')}
                  className={cn('flex min-h-[64px] w-full flex-col items-center justify-center gap-1 rounded-lg border py-1.5 transition-colors', sel ? 'border-edn-primary bg-edn-primary/10' : 'border-transparent hover:bg-zinc-800', overDay === k && dragKey ? 'ring-2 ring-edn-primary bg-edn-primary/20' : '')}>
                  <span className="text-[12px] uppercase text-zinc-400">{format(d, 'EEEEEE', { locale: ptBR })}</span>
                  <span className={cn('grid h-7 w-7 place-items-center rounded-full text-sm font-bold tabular-nums', today ? 'bg-edn-primary text-edn-on-primary' : 'text-zinc-100')}>{format(d, 'd')}</span>
                  <span className="flex h-2 items-center gap-0.5" aria-hidden>{dots.map((f) => <span key={f} className="h-1.5 w-1.5 rounded-full" style={{ background: familyColor(f) }} />)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {dragKey && <p role="status" className="px-1 pt-1 text-xs text-edn-primary">Solte em um dia da faixa para mover.</p>}
      </section>

      <WeekLoadPhrase load={weekLoad} />

      {/* lista do dia */}
      <section aria-label="Atividades do dia" className="rounded-xl border border-zinc-800 bg-zinc-900 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-zinc-100 first-letter:uppercase">{isToday(date) ? 'Hoje' : format(date, "EEEE, d 'de' MMMM", { locale: ptBR })}</h2>
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" className="min-h-[44px] border-zinc-700 text-zinc-200" onClick={onRegister}>Registrar</Button>
            <Button size="sm" className="min-h-[44px] bg-edn-primary text-edn-on-primary hover:bg-edn-primary-strong" onClick={onSchedule}>Agendar</Button>
          </div>
        </div>
        {!tablesAvailable && !loading && <p className="text-xs text-zinc-500">Agendar e repetir atividades ainda não estão disponíveis nesta versão. Registrar já funciona.</p>}
        {loading && dayItems.length === 0 && <p className="text-sm text-zinc-500" role="status">Carregando o dia…</p>}
        {!loading && dayItems.length === 0 && pendingToday.length === 0 && (
          <EmptyState icon={CalendarDays} size="sm" title="Nada hoje." description="Dia de descanso ou de registrar algo." actions={[{ label: 'Registrar atividade', onClick: onRegister, variant: 'outline' }, { label: 'Agendar', onClick: onSchedule }]} />
        )}
        {(dayItems.length > 0 || pendingToday.length > 0) && (
          <ul className="space-y-2">
            {dayItems.map((a) => {
              const Icon = familyIcon(a.family, a.modalityId);
              const realized = a.kind === 'realized' || !!a.realized;
              const done = a.status === 'completed' || a.status === 'partially_completed';
              const movable = canMove(a);
              const hasMenu = (a.kind === 'planned' || a.kind === 'virtual') && !a.realized;
              const sub = realized
                ? `Feita${a.realized?.durationMin != null ? ` · ${a.realized.durationMin} min` : a.durationMin ? ` · ${a.durationMin} min` : ''}${a.realized?.distanceKm ? ` · ${a.realized.distanceKm.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km` : ''} · ${realizedOrigin(a)}`
                : `${format(parseISO(a.startAt), 'HH:mm')} · ${STATUS_LABEL[a.status] ?? a.status}${a.planned?.durationMin ? ` · previsto ${a.planned.durationMin} min` : ''}${a.planned?.priority && a.planned.priority !== 'flexible' ? ` · ${PRIORITY_PT[a.planned.priority] ?? ''}` : ''}${a.kind === 'legacy' ? ' · do plano de treino' : ''}`;
              return (
                <li key={a.key} className={cn('relative rounded-lg bg-zinc-950/40 p-2.5', dragKey === a.key && 'opacity-60 ring-2 ring-edn-primary')} style={{ borderLeft: `4px solid ${familyColor(a.family)}`, touchAction: dragKey === a.key ? 'none' : undefined }}
                  onPointerDown={(e) => onItemPointerDown(a, e)} onPointerMove={onItemPointerMove} onPointerUp={onItemPointerUp} onPointerCancel={onItemPointerCancel} onContextMenu={(e) => { if (movable) e.preventDefault(); }}>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ background: `${familyColor(a.family)}22` }} aria-hidden><Icon className="h-4 w-4" style={{ color: familyColor(a.family) }} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-100">{a.planned?.recurrenceId ? <Repeat className="mr-1 inline h-3.5 w-3.5 text-zinc-400" aria-label="série" /> : null}{a.label}</p>
                      <p className="text-xs text-zinc-400">{sub}</p>
                      {a.status === 'awaiting_confirmation' && <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-edn-warning"><HelpCircle className="h-3.5 w-3.5" aria-hidden />a confirmar</p>}
                      {a.planned?.flexibility === 'fixed' && !realized && <p className="mt-0.5 text-xs text-zinc-500">fixa: não muda de dia</p>}
                    </div>
                    {done && <CheckCircle2 className="h-5 w-5 shrink-0 text-edn-success" aria-label="feita" />}
                    {hasMenu && (
                      <div className="relative" data-day-menu>
                        <button type="button" aria-haspopup="menu" aria-expanded={menuKey === a.key} aria-label={`Opções de ${a.label}`} onClick={(e) => { e.stopPropagation(); setMenuKey(menuKey === a.key ? null : a.key); }} onPointerDown={(e) => e.stopPropagation()}
                          className="grid h-11 w-11 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"><MoreHorizontal className="h-5 w-5" aria-hidden /></button>
                        {menuKey === a.key && (
                          <div role="menu" className="absolute right-0 top-11 z-20 w-52 overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-xl" onPointerDown={(e) => e.stopPropagation()}>
                            {a.suggestion && <MenuItem onClick={() => { setMenuKey(null); onAction(a, 'reconcile'); }}>É a mesma? ({Math.round(a.suggestion.score * 100)} %)</MenuItem>}
                            {!a.suggestion && (a.status === 'planned' || a.status === 'not_completed') && <MenuItem onClick={() => { setMenuKey(null); onAction(a, 'complete'); }} disabled={busyKey === a.key}>Marcar como feita</MenuItem>}
                            {a.status === 'planned' && a.kind !== 'legacy' && <MenuItem onClick={() => { setMenuKey(null); onAction(a, 'edit'); }}>Editar</MenuItem>}
                            {a.status === 'planned' && a.kind !== 'legacy' && <MenuItem onClick={() => { setMenuKey(null); onAction(a, 'move'); }}>Mover</MenuItem>}
                            {a.planned?.recurrenceId && <MenuItem onClick={() => { setMenuKey(null); onAction(a, 'series'); }}>Editar série</MenuItem>}
                            {a.status === 'planned' && a.kind !== 'legacy' && <MenuItem onClick={() => { setMenuKey(null); onAction(a, 'cancel'); }} danger>Cancelar</MenuItem>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
            {pendingToday.map((p) => {
              const fr = familyOfRow(p); const Icon = familyIcon(fr.family, fr.modalityId);
              return (
                <li key={`pending-${p.id}`} className="rounded-lg bg-zinc-950/40 p-2.5" style={{ borderLeft: `4px solid ${familyColor(fr.family)}` }}>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg" style={{ background: `${familyColor(fr.family)}22` }} aria-hidden><Icon className="h-4 w-4" style={{ color: familyColor(fr.family) }} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-100">{p.type}</p>
                      <p className="text-xs text-zinc-400">Feita · {p.duration_min} min{p.distance_km ? ` · ${p.distance_km.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km` : ''} · registro manual</p>
                    </div>
                    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold', p.failed ? 'border-edn-danger/40 text-edn-danger' : 'border-edn-warning/40 text-edn-warning')}><CloudOff className="h-3.5 w-3.5" aria-hidden />{p.failed ? 'não enviada' : 'aguardando envio'}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {dayItems.some(canMove) && <p className="text-xs text-zinc-500">Segure um item para arrastá-lo a outro dia, ou use ⋯ → Mover.</p>}
      </section>
    </div>
  );
}

function MenuItem({ children, onClick, danger, disabled }: { children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return <button type="button" role="menuitem" onClick={onClick} disabled={disabled} className={cn('block min-h-[44px] w-full px-3.5 text-left text-sm hover:bg-zinc-800 disabled:opacity-50', danger ? 'text-edn-danger' : 'text-zinc-100')}>{children}</button>;
}
