// src/lib/edn/local-day.ts — dia LOCAL do atleta no SERVIDOR (YYYY-MM-DD).
// `new Date().toISOString().slice(0, 10)` é UTC: depois das 21h no Brasil já é "amanhã" e o jantar caía no dia
// seguinte, enquanto o cliente grava `log_date` pelo relógio do aparelho (src/lib/ui/local-date.ts).
// Sem fuso no perfil, assume o do canal (Brasil). Mesmo critério para "hoje" em todas as rotas de nutrição.
export const DEFAULT_TZ = 'America/Sao_Paulo';

export function localDayISO(d: Date = new Date(), timeZone: string = DEFAULT_TZ): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); // en-CA → YYYY-MM-DD
  } catch {
    return d.toISOString().slice(0, 10);
  }
}
