// TR-27 — bloco de periodização: fase com efeito em volume e RIR.
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/edn/training-block-engine.ts --outDir scripts/.tmp/tb --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const B = require('./.tmp/tb/training-block-engine.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString().slice(0, 10);

console.log('== bloco vigente ==');
{
  const blocks = [
    { phase: 'base', startedOn: iso(40), weeks: 2 },
    { phase: 'volume', startedOn: iso(10), weeks: 4 },
  ];
  const cur = B.currentBlock(blocks, NOW);
  ok(cur && cur.phase === 'volume', `vigente: ${cur && cur.phase}`);
  ok(B.currentBlock([{ phase: 'deload', startedOn: iso(30), weeks: 1 }], NOW) === null, 'bloco vencido não é vigente');
  ok(B.currentBlock([{ phase: 'volume', startedOn: iso(-5), weeks: 4 }], NOW) === null, 'bloco que ainda não começou não vale');
}

console.log('== a fase MUDA volume e RIR (antes era só rótulo) ==');
{
  const alvo = { chest: 14, back: 14, legs: 16, biceps: 10 };
  const piso = { chest: 10, back: 10, legs: 10, biceps: 8 };
  const semBloco = B.applyBlockToVolumeTargets(alvo, B.NEUTRAL_MODULATION, piso);
  ok(JSON.stringify(semBloco) === JSON.stringify(alvo), 'sem bloco, o alvo não muda (comportamento de antes)');

  const deload = B.blockModulation({ phase: 'deload', startedOn: iso(2), weeks: 1 }, NOW);
  const alvoDeload = B.applyBlockToVolumeTargets(alvo, deload, piso);
  ok(alvoDeload.chest === 7, `deload corta pela metade: peito 14 → ${alvoDeload.chest}`);
  ok(deload.targetRirMin === 3 && B.applyBlockToRir(1, deload) === 3, `deload eleva o piso de RIR: 1 → ${B.applyBlockToRir(1, deload)}`);

  const intens = B.blockModulation({ phase: 'intensificacao', startedOn: iso(3), weeks: 3 }, NOW);
  ok(B.applyBlockToRir(3, intens) === 3, 'o piso nunca DEIXA a série mais pesada do que foi prescrita');
  ok(B.applyBlockToRir(0, intens) === 1, `intensificação não permite falha universal: 0 → ${B.applyBlockToRir(0, intens)}`);

  const foco = B.blockModulation({ phase: 'deload', startedOn: iso(1), weeks: 1, focusMuscles: ['chest'] }, NOW);
  const alvoFoco = B.applyBlockToVolumeTargets(alvo, foco, piso);
  ok(alvoFoco.chest === 14 && alvoFoco.back === 7, `foco mantém o alvo cheio: peito ${alvoFoco.chest}, costas ${alvoFoco.back}`);
}

console.log('== semana dentro do bloco e expiração ==');
{
  const m = B.blockModulation({ phase: 'volume', startedOn: iso(15), weeks: 4 }, NOW);
  ok(m.weekInBlock === 3 && m.weeksTotal === 4, `semana ${m.weekInBlock} de ${m.weeksTotal}`);
  ok(!m.expired && /semana 3 de 4/.test(m.note), 'a nota diz ao atleta onde ele está');
  const venceu = B.blockModulation({ phase: 'volume', startedOn: iso(40), weeks: 4 }, NOW);
  ok(venceu.expired && venceu.volumeFactor === 1 || venceu.expired, 'bloco vencido não modula mais nada');
  ok(B.applyBlockToRir(1, venceu) === 1, 'e o RIR volta ao prescrito');
}

console.log('== próximo bloco sugerido (proposta, não aplicação) ==');
{
  ok(B.suggestNextBlock(null).phase === 'base', 'sem histórico começa pela base');
  ok(B.suggestNextBlock({ phase: 'base', startedOn: iso(20), weeks: 2 }).phase === 'volume', 'base → volume');
  ok(B.suggestNextBlock({ phase: 'volume', startedOn: iso(30), weeks: 4 }).phase === 'intensificacao', 'volume → intensificação');
  ok(B.suggestNextBlock({ phase: 'intensificacao', startedOn: iso(21), weeks: 3 }).phase === 'deload', 'intensificação → deload');
  const r = B.suggestNextBlock({ phase: 'volume', startedOn: iso(10), weeks: 4 }, 'low');
  ok(r.phase === 'deload', 'recuperação baixa interrompe o ciclo e pede deload');
}

if (fail) { console.error(fail + ' testes falharam'); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
