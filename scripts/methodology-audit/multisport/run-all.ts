// Roda todos os testes da frente MULTISPORT e imprime o consolidado.
// npx tsx scripts/methodology-audit/multisport/run-all.ts
import { results } from './_harness';
import './01-normalizacao';
import './02-carga';
import './03-calendario';
import './04-importacao';
import './05-integracao';
import './06-calendario-unificado';
import './07-coach';

const v = results.filter((r) => !r.ok);
console.log(`\n#### MULTISPORT TOTAL: ${results.length} checks · ${results.length - v.length} OK · ${v.length} VIOLADO`);
console.log('VIOLADOS:', v.map((r) => r.id).join(', ') || 'nenhum');
if (v.length) process.exit(1);
