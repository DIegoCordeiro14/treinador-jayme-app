/**
 * Motor de recorrência — subconjunto de RRULE (RFC 5545) sem materialização infinita (docs/multisport-intelligence/15).
 * Suporta FREQ=DAILY|WEEKLY|MONTHLY, INTERVAL, BYDAY (com ordinal: 1MO, -1FR), BYMONTHDAY, UNTIL, COUNT.
 * Ocorrências são VIRTUAIS: `expand` só devolve as da janela pedida (≤ 93 dias) — nunca insere nada (invariante 9).
 * Fuso: `dtstart` é hora LOCAL da série em `tz`; cada ocorrência é convertida para UTC individualmente
 * (horário de verão não desloca a hora local). Sem dependência externa.
 */

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type Weekday = 'SU' | 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA';
const WD: Weekday[] = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export interface RRule { freq: Freq; interval: number; byDay: { day: Weekday; ordinal: number | null }[]; byMonthDay: number[]; until: string | null; count: number | null }

export interface Series {
  id: string;
  rrule: string;
  /** Hora local 'YYYY-MM-DDTHH:mm' (sem offset) no fuso `tz`. */
  dtstart: string;
  tz: string;
  until?: string | null;   // 'YYYY-MM-DD' local (inclusive) — sobrescreve UNTIL do rrule se dado
  count?: number | null;
  pausedFrom?: string | null; pausedUntil?: string | null; // 'YYYY-MM-DD' local, inclusivos
  active?: boolean;
}

export interface Override { recurrenceId: string; originalDate: string; action: 'cancel' | 'reschedule' | 'edit'; newStartAt?: string | null; patch?: Record<string, unknown> | null }

export interface Occurrence {
  recurrenceId: string;
  /** Data local original da ocorrência (chave do override). */
  occurrenceDate: string;
  startLocal: string;        // 'YYYY-MM-DDTHH:mm'
  startAtUtc: string;        // ISO Z
  status: 'virtual' | 'rescheduled' | 'edited';
  patch: Record<string, unknown> | null;
}

export interface ExpandResult { occurrences: Occurrence[]; truncated: boolean; cancelled: number; paused: number; inserts: 0 }

export const MAX_WINDOW_DAYS = 93;
export const MAX_OCCURRENCES = 400;

export function parseRRule(s: string): RRule {
  const r: RRule = { freq: 'WEEKLY', interval: 1, byDay: [], byMonthDay: [], until: null, count: null };
  let freqSeen = false;
  for (const part of s.replace(/^RRULE:/i, '').split(';')) {
    const [k, v] = part.split('=').map((x) => x.trim());
    if (!k || v === undefined) continue;
    switch (k.toUpperCase()) {
      case 'FREQ': if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(v.toUpperCase())) throw new Error(`FREQ não suportado: ${v}`); r.freq = v.toUpperCase() as Freq; freqSeen = true; break;
      case 'INTERVAL': r.interval = Math.max(1, parseInt(v, 10) || 1); break;
      case 'BYDAY': r.byDay = v.split(',').map((d) => { const m = /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/i.exec(d.trim()); if (!m) throw new Error(`BYDAY inválido: ${d}`); return { day: m[2].toUpperCase() as Weekday, ordinal: m[1] ? parseInt(m[1], 10) : null }; }); break;
      case 'BYMONTHDAY': r.byMonthDay = v.split(',').map((x) => parseInt(x, 10)).filter((n) => n >= 1 && n <= 31); break;
      case 'UNTIL': r.until = v.length >= 8 ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : v; break;
      case 'COUNT': r.count = Math.max(1, parseInt(v, 10) || 1); break;
      default: throw new Error(`parâmetro RRULE não suportado: ${k}`);
    }
  }
  if (!freqSeen) throw new Error('RRULE sem FREQ');
  return r;
}

// ── datas locais (sem Date para aritmética de dia) ───────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
function parseYmd(s: string): [number, number, number] { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return [y, m, d]; }
function dayNumber(y: number, m: number, d: number): number { return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000); }
function fromDayNumber(n: number): [number, number, number] { const dt = new Date(n * 86_400_000); return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]; }
function weekdayOf(y: number, m: number, d: number): Weekday { return WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }
function daysInMonth(y: number, m: number): number { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

/** Hora local em `tz` → instante UTC (ISO). Iteração dupla sobre o offset via Intl (cobre transições de horário de verão). */
export function localToUtc(local: string, tz: string): string {
  const [datePart, timePart = '00:00'] = local.split('T');
  const [y, m, d] = parseYmd(datePart); const [hh, mm] = timePart.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm || 0);
  let guess = wall;
  for (let k = 0; k < 2; k++) guess = wall - tzOffsetMs(guess, tz);
  return new Date(guess).toISOString();
}

export function tzOffsetMs(utcMs: number, tz: string): number {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(utcMs))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

function nthWeekdayOfMonth(y: number, m: number, day: Weekday, ordinal: number): number | null {
  const dim = daysInMonth(y, m);
  if (ordinal > 0) { let c = 0; for (let d = 1; d <= dim; d++) if (weekdayOf(y, m, d) === day && ++c === ordinal) return d; return null; }
  let c = 0; for (let d = dim; d >= 1; d--) if (weekdayOf(y, m, d) === day && ++c === -ordinal) return d; return null;
}

/** Datas locais candidatas da série entre [from, to] (inclusive), respeitando INTERVAL, COUNT e UNTIL. Sem overrides/pausa. */
export function* iterateDates(series: Series, toYmd: string): Generator<string> {
  const rule = parseRRule(series.rrule);
  const [sy, sm, sd] = parseYmd(series.dtstart);
  const startN = dayNumber(sy, sm, sd);
  const untilStr = series.until ?? rule.until;
  const untilN = untilStr ? dayNumber(...parseYmd(untilStr)) : Infinity;
  const count = series.count ?? rule.count;
  const endN = Math.min(dayNumber(...parseYmd(toYmd)), untilN);
  let emitted = 0;
  const emit = function* (n: number) { if (n < startN) return; if (n > endN) return; if (count != null && emitted >= count) return; emitted++; yield ymd(...fromDayNumber(n)); };
  if (rule.freq === 'DAILY') {
    for (let n = startN; n <= endN; n += rule.interval) { if (count != null && emitted >= count) return; yield* emit(n); }
    return;
  }
  if (rule.freq === 'WEEKLY') {
    const days = rule.byDay.length ? rule.byDay.map((b) => b.day) : [weekdayOf(sy, sm, sd)];
    // semana começa no domingo (SU) — âncora: início da semana do dtstart
    const startWeek = startN - new Date(Date.UTC(sy, sm - 1, sd)).getUTCDay();
    for (let w = startWeek; w <= endN; w += 7 * rule.interval) {
      for (let i = 0; i < 7; i++) {
        const n = w + i; if (n > endN) break;
        const [y, m, d] = fromDayNumber(n);
        if (days.includes(weekdayOf(y, m, d))) { if (count != null && emitted >= count) return; yield* emit(n); }
      }
    }
    return;
  }
  // MONTHLY
  let y = sy, m = sm;
  while (true) {
    const dim = daysInMonth(y, m);
    const days: number[] = [];
    if (rule.byMonthDay.length) for (const d of rule.byMonthDay) { if (d <= dim) days.push(d); }
    else if (rule.byDay.length) for (const b of rule.byDay) { const d = nthWeekdayOfMonth(y, m, b.day, b.ordinal ?? 1); if (d) days.push(d); }
    else if (sd <= dim) days.push(sd);
    for (const d of days.sort((a, b) => a - b)) { const n = dayNumber(y, m, d); if (n > endN) return; if (count != null && emitted >= count) return; yield* emit(n); }
    m += rule.interval; while (m > 12) { m -= 12; y++; }
    if (dayNumber(y, m, 1) > endN) return;
  }
}

/**
 * Expande a série na janela [fromIso, toIso] (UTC), aplicando pausa e overrides. Janela > 93 dias é truncada (`truncated`).
 * Nunca insere: `inserts` é sempre 0 por construção.
 */
export function expand(series: Series, fromIso: string, toIso: string, overrides: Override[] = []): ExpandResult {
  if (series.active === false) return { occurrences: [], truncated: false, cancelled: 0, paused: 0, inserts: 0 };
  const from = new Date(fromIso).getTime(); let to = new Date(toIso).getTime();
  let truncated = false;
  if (to - from > MAX_WINDOW_DAYS * 86_400_000) { to = from + MAX_WINDOW_DAYS * 86_400_000; truncated = true; }
  const timePart = series.dtstart.split('T')[1] ?? '00:00';
  // margem de 1 dia nas datas locais para cobrir o fuso
  const toLocalYmd = new Date(to + 86_400_000).toISOString().slice(0, 10);
  const ov = new Map(overrides.filter((o) => o.recurrenceId === series.id).map((o) => [o.originalDate, o] as const));
  const occurrences: Occurrence[] = []; let cancelled = 0, paused = 0;
  for (const date of iterateDates(series, toLocalYmd)) {
    if (occurrences.length >= MAX_OCCURRENCES) { truncated = true; break; }
    if (series.pausedFrom && series.pausedUntil && date >= series.pausedFrom && date <= series.pausedUntil) { paused++; continue; }
    const o = ov.get(date);
    if (o?.action === 'cancel') { cancelled++; continue; }
    const startLocal = o?.action === 'reschedule' && o.newStartAt ? o.newStartAt : `${date}T${timePart}`;
    const startAtUtc = localToUtc(startLocal, series.tz);
    const t = new Date(startAtUtc).getTime();
    if (t < from || t > to) continue;
    occurrences.push({ recurrenceId: series.id, occurrenceDate: date, startLocal, startAtUtc, status: o ? (o.action === 'reschedule' ? 'rescheduled' : 'edited') : 'virtual', patch: o?.patch ?? null });
  }
  occurrences.sort((a, b) => a.startAtUtc.localeCompare(b.startAtUtc));
  return { occurrences, truncated, cancelled, paused, inserts: 0 };
}

/**
 * "Esta e as próximas": fecha a série atual em `fromDate − 1` e abre uma nova a partir de `fromDate` com o patch.
 * Ocorrências já realizadas (linhas com completed_activity_id) NÃO são tocadas: ficam fora da expansão por construção.
 */
export function splitSeries(series: Series, fromDate: string, patch: Partial<Series>, newId: string): { closed: Series; opened: Series } {
  const [y, m, d] = parseYmd(fromDate);
  const prev = ymd(...fromDayNumber(dayNumber(y, m, d) - 1));
  const timePart = (patch.dtstart?.split('T')[1]) ?? series.dtstart.split('T')[1] ?? '00:00';
  const closed: Series = { ...series, until: prev };
  const opened: Series = { ...series, ...patch, id: newId, dtstart: `${fromDate}T${timePart}`, until: patch.until ?? null, count: patch.count ?? null, pausedFrom: null, pausedUntil: null };
  return { closed, opened };
}

/** Override de uma única ocorrência (equivalente auditável a EXDATE/RDATE). */
export function makeOverride(series: Series, originalDate: string, action: Override['action'], extra: { newStartAt?: string | null; patch?: Record<string, unknown> | null } = {}): Override {
  return { recurrenceId: series.id, originalDate, action, newStartAt: extra.newStartAt ?? null, patch: extra.patch ?? null };
}

/** Descrição humana da regra, PT-BR (para o cartão da série). */
export function describeRRule(rrule: string, dtstart: string): string {
  const r = parseRRule(rrule);
  const time = dtstart.split('T')[1] ?? '';
  const names: Record<Weekday, string> = { SU: 'dom', MO: 'seg', TU: 'ter', WE: 'qua', TH: 'qui', FR: 'sex', SA: 'sáb' };
  let base: string;
  if (r.freq === 'DAILY') base = r.interval === 1 ? 'todo dia' : `a cada ${r.interval} dias`;
  else if (r.freq === 'WEEKLY') { const ds = r.byDay.map((b) => names[b.day]).join(', '); base = r.interval === 1 ? `toda semana (${ds})` : r.interval === 2 ? `a cada 15 dias (${ds})` : `a cada ${r.interval} semanas (${ds})`; }
  else base = r.byMonthDay.length ? `todo mês no dia ${r.byMonthDay.join(', ')}` : r.byDay.length ? `todo mês (${r.byDay.map((b) => `${b.ordinal ?? 1}ª ${names[b.day]}`).join(', ')})` : 'todo mês';
  const end = r.count ? `, ${r.count} vezes` : r.until ? `, até ${r.until}` : '';
  return `${base}${time ? ` às ${time}` : ''}${end}`;
}
