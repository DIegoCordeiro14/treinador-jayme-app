// Harness mínimo da auditoria MULTISPORT (cópia do de cardio). Sem banco, sem rede.
// Cada check registra se o INVARIANTE metodológico foi respeitado (OK) ou VIOLADO.
// Violação aqui = lacuna confirmada no motor real (não é falha do script).

export interface CheckResult { id: string; cenario: string; invariante: string; ok: boolean; detalhe: string; }
export const results: CheckResult[] = [];

export function check(id: string, cenario: string, invariante: string, ok: boolean, detalhe: string): void {
  results.push({ id, cenario, invariante, ok, detalhe });
  console.log(`${ok ? 'OK      ' : 'VIOLADO '} [${id}] ${cenario} :: ${invariante}\n         → ${detalhe}`);
}

let mark = 0;
export function summary(label: string): void {
  const part = results.slice(mark); mark = results.length;
  const v = part.filter((r) => !r.ok).length;
  console.log(`\n== ${label}: ${part.length} checks · ${part.length - v} OK · ${v} VIOLADO ==\n`);
}

// Relógio fixo para determinismo.
export const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
export const DAY = 86_400_000;

export interface SynthRun { dateMs: number; km: number; durationMin: number; avgHr: number | null; }

/** Gera `weeks` semanas de corridas, `perWeek` por semana, terminando em `endMs`. */
export function genRuns(o: { weeks: number; perWeek: number; km: number; pace: number; avgHr: number | null; endMs?: number; longKm?: number }): SynthRun[] {
  const end = o.endMs ?? NOW;
  const out: SynthRun[] = [];
  for (let w = 0; w < o.weeks; w++) {
    for (let s = 0; s < o.perWeek; s++) {
      const dayOffset = w * 7 + Math.floor((s * 7) / o.perWeek);
      const isLong = o.longKm != null && s === o.perWeek - 1;
      const km = isLong ? (o.longKm as number) : o.km;
      out.push({ dateMs: end - dayOffset * DAY, km, durationMin: Math.round(km * o.pace * 10) / 10, avgHr: o.avgHr });
    }
  }
  return out.sort((a, b) => a.dateMs - b.dateMs);
}

export const fmtPace = (minPerKm: number) => {
  const tot = Math.round(minPerKm * 60);
  return `${Math.floor(tot / 60)}:${String(tot % 60).padStart(2, '0')}/km`;
};
