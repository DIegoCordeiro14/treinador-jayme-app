// src/lib/ui/local-date.ts — data LOCAL do aparelho (YYYY-MM-DD).
// `new Date().toISOString().slice(0, 10)` é a data em UTC: depois das 21h no Brasil já é "amanhã",
// e refeições/janelas diárias caíam no dia errado (V10).
export function localDateISO(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
