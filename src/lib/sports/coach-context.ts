/**
 * Bloco `[ATIVIDADES]` do contexto do Coach (docs/multisport-intelligence/17 §1) — PURO.
 * Todos os números vêm dos motores (weeklyLoad, loadForRow, fatigue-state); a IA só lê.
 * Separado de athlete-context.ts para ser testável (invariante 12: nenhum número do prompt que não exista nos motores).
 */
export interface ActivitiesContext {
  internalAu7: number; acwrInternal: number | null; byFamily: Record<string, number>;
  items: { at: string | null; label: string; modalityId: string; durationMin: number | null; rpe: number | null; avgHr: number | null; loadAu: number; loadConfidence: string; sessionType: string | null; grip: number; lower: number; upper: number; plannedNote?: string | null }[];
  fatigue: { lower: number; upper: number; core: number | null; grip: number | null; central: number; confidence: string | null } | null;
  conflicts?: { reason: string }[] | null;
  /** Próximas ocorrências planejadas (7 dias): avulsas e séries expandidas — nunca contam como realizadas. */
  upcoming?: { at: string; label: string; modalityId: string; durationMin: number | null; priority: string | null; flexibility: string | null; recurring: boolean; status: string }[] | null;
}

const ddmm = (iso: string | null) => { if (!iso) return '?'; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '?' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };

export function formatActivitiesBlock(a: ActivitiesContext): string[] {
  const fam = Object.entries(a.byFamily).map(([k, v]) => `${k} ${Math.round(v)}`).join(' · ') || 'nenhuma';
  const lines: string[] = [
    `[ATIVIDADES] (14d) · carga interna 7d ${Math.round(a.internalAu7)} au${a.acwrInternal != null ? ` (ACWR interno ${a.acwrInternal.toFixed(2)})` : ''} · por família: ${fam}`,
    ...a.items.map((it) => `- ${ddmm(it.at)} · ${it.label}${it.sessionType ? ` (${it.sessionType})` : ''} · ${it.durationMin ?? '?'} min${it.rpe ? ` · RPE ${it.rpe}` : ''}${it.avgHr ? ` · FC méd ${it.avgHr}` : ''} · carga ${Math.round(it.loadAu)} au (${it.loadConfidence})${it.grip >= 55 ? ` · pegada ${Math.round(it.grip)}` : ''}${it.plannedNote ? ` · ${it.plannedNote}` : ''}`),
    a.fatigue ? `FADIGA HOJE: pernas ${Math.round(a.fatigue.lower)} · superiores ${Math.round(a.fatigue.upper)} · pegada ${a.fatigue.grip != null ? Math.round(a.fatigue.grip) : '?'} · core ${a.fatigue.core != null ? Math.round(a.fatigue.core) : '?'} · central ${Math.round(a.fatigue.central)} (decaimento sp-1${a.fatigue.confidence ? `, confiança ${a.fatigue.confidence}` : ''})` : 'FADIGA HOJE: sem sinal calculado',
  ];
  for (const u of a.upcoming ?? []) lines.push(`- ${ddmm(u.at)} ${u.at.slice(11, 16)} · ${u.label} (planejado${u.durationMin ? ` ${u.durationMin} min` : ''}${u.priority ? `, ${u.priority}` : ''}${u.flexibility === 'fixed' ? ', fixo' : ''}${u.recurring ? ', série' : ''}) — ${u.status === 'awaiting_confirmation' ? 'a confirmar' : 'próxima ocorrência'}`);
  if (a.conflicts?.length) lines.push(`CONFLITOS: ${a.conflicts.map((c) => c.reason).join(' | ')}`);
  lines.push('REGRAS: números só daqui; atividade externa nunca vira km nem séries; "não sei" quando faltar dado; propor ações só pelo portão de confirmação.');
  return lines;
}

/** Todos os números do bloco existem na entrada? (invariante 12 — teste de string). */
export function blockNumbersTraceable(a: ActivitiesContext, lines: string[]): { ok: boolean; untraced: string[] } {
  const pool = new Set<string>();
  const add = (n: number | null | undefined) => { if (n == null || !Number.isFinite(n)) return; pool.add(String(Math.round(n))); pool.add(n.toFixed(2)); pool.add(String(n)); };
  add(a.internalAu7); add(a.acwrInternal); Object.values(a.byFamily).forEach(add);
  for (const it of a.items) { add(it.durationMin); add(it.rpe); add(it.avgHr); add(it.loadAu); add(it.grip); const d = it.at ? new Date(it.at) : null; if (d && !Number.isNaN(d.getTime())) { pool.add(String(d.getDate()).padStart(2, '0')); pool.add(String(d.getMonth() + 1).padStart(2, '0')); } }
  if (a.fatigue) { add(a.fatigue.lower); add(a.fatigue.upper); add(a.fatigue.core); add(a.fatigue.grip); add(a.fatigue.central); }
  for (const u of a.upcoming ?? []) { add(u.durationMin); const d = new Date(u.at); if (!Number.isNaN(d.getTime())) { pool.add(String(d.getDate()).padStart(2, '0')); pool.add(String(d.getMonth() + 1).padStart(2, '0')); } const hm = u.at.slice(11, 16).split(':'); hm.forEach((x) => pool.add(x)); }
  pool.add('14'); pool.add('7'); // janelas fixas do bloco
  const untraced: string[] = [];
  for (const line of lines) {
    if (line.startsWith('REGRAS') || line.startsWith('CONFLITOS')) continue;
    for (const m of line.replace(/sp-1/g, '').matchAll(/\d+(?:\.\d+)?/g)) if (!pool.has(m[0])) untraced.push(m[0]);
  }
  return { ok: untraced.length === 0, untraced };
}
