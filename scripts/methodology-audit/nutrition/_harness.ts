// Harness mínimo para os testes de auditoria de nutrição (sem dependências).
// Rodar: npx tsx scripts/methodology-audit/nutrition/<arquivo>.ts
export type Verdict = 'PASS' | 'FAIL' | 'INFO';
export const results: { id: string; verdict: Verdict; msg: string }[] = [];

export function check(id: string, cond: boolean, msg: string): void {
  results.push({ id, verdict: cond ? 'PASS' : 'FAIL', msg });
  console.log(`${cond ? 'PASS' : 'FAIL'}  [${id}] ${msg}`);
}
export function info(id: string, msg: string): void {
  results.push({ id, verdict: 'INFO', msg });
  console.log(`INFO  [${id}] ${msg}`);
}
export function summary(title: string): void {
  const p = results.filter((r) => r.verdict === 'PASS').length;
  const f = results.filter((r) => r.verdict === 'FAIL').length;
  console.log(`\n== ${title}: ${p} PASS · ${f} FAIL · ${results.filter((r) => r.verdict === 'INFO').length} INFO (de ${p + f} verificações)`);
}
