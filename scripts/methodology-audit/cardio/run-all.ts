// Roda todos os testes da frente CARDIO e imprime o consolidado.
// npx tsx scripts/methodology-audit/cardio/run-all.ts
import { results } from './_harness';
import './01-prescricao';
import './02-zonas-fc';
import './03-interferencia';
import './04-restricao-progressao-matematica';
import './05-multisport';

const v = results.filter((r) => !r.ok);
console.log(`\n#### CARDIO TOTAL: ${results.length} checks · ${results.length - v.length} OK · ${v.length} VIOLADO`);
console.log('VIOLADOS:', v.map((r) => r.id).join(', '));
