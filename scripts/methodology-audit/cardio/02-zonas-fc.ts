// Auditoria cardio — ZONAS DE FC, FCmáx e métricas ausentes.
// Rodar: npx tsx scripts/methodology-audit/cardio/02-zonas-fc.ts
import { computeTrainingZones } from '../../../src/lib/cardio/endurance-engine';
import { computeHrZones } from '../../../src/lib/edn/heart-rate-zone-engine';
import { cleanHeartRate } from '../../../src/lib/edn/hr-outlier-engine';
import { processHeartRate } from '../../../src/lib/cardio/import-processing';
import { resolveMaxHr as resolveMaxHrStrength } from '../../../src/lib/wearables/strength-physiology';
import { check, summary } from './_harness';

// ─── S4b · Tem relógio só com FC MÉDIA de corridas leves (sem pico real), 30 anos ───
{
  // réplica de /api/cardio-intelligence:88-93 e /api/ai-coach:142-143
  const avgHrs = [128, 131, 126, 133, 129];
  const maxHrSeen = Math.max(...avgHrs);
  const z = computeTrainingZones({ age: 30, maxHrMeasured: Math.round(maxHrSeen / 0.92), restingHr: null });
  check('TC-13', 'S4b FC média de rodagens leves, 30 anos', 'fonte "medido" só quando há FCmáx realmente medida (pico/teste)',
    z?.source !== 'medido', `FCmáx = maior FC MÉDIA ÷ 0,92 = ${z?.maxHr} bpm rotulada "${z?.source}"; Z2 = ${z?.zones[1].hrLow}–${z?.zones[1].hrHigh} bpm (estimativa por idade daria ${220 - 30})`);
  check('TC-14', 'S4b', 'FCmáx "medida" não pode ser fisiologicamente implausível vs idade (< estimativa − 25 bpm)',
    (z?.maxHr ?? 0) >= 220 - 30 - 25, `FCmáx ${z?.maxHr} vs ~${220 - 30} estimada; corridas leves passam a cair em Z4/Z5`);
}

// ─── S4 · Sem relógio, sem idade ───
{
  const z = computeTrainingZones({ age: null, maxHrMeasured: null, restingHr: null });
  check('TC-15', 'S4 sem FC e sem idade (motor usado na tela)', 'nenhuma zona sem FC base', z === null, `computeTrainingZones → ${JSON.stringify(z)}`);
  const u = computeHrZones({});
  check('TC-16', 'S4 sem FC e sem idade (motor "unificado")', 'nenhuma zona sem FC base',
    u.maxHr === null && u.maxHrSource === 'none' && u.zones.length === 0, `computeHrZones({}) → FCmáx ${u.maxHr}, fonte "${u.maxHrSource}", ${u.zones.length} zonas`);
  const imp = processHeartRate([], null, null);
  check('TC-17', 'S4 importação sem amostras e sem idade', 'sem FC/idade não deve haver FCmáx de referência inventada',
    imp.maxHrRef === null && imp.maxHrRefSource === 'none', `processHeartRate([],null,null).maxHrRef = ${imp.maxHrRef} (fonte "${imp.maxHrRefSource}")`);
}

// ─── Divergência entre as implementações de FCmáx ───
{
  const age = 45, rest = 60;
  const a = computeTrainingZones({ age, maxHrMeasured: null, restingHr: rest });
  const b = computeHrZones({ age, restingHr: rest });
  const c = resolveMaxHrStrength(null, age);
  check('TC-18', `idade ${age}, FCrep ${rest}`, 'uma única FCmáx/zonas para todo o app',
    a?.maxHr === b.maxHr && b.maxHr === c && a?.zones[1].hrLow === b.zones[1].low,
    `endurance-engine=${a?.maxHr} (Z2 ${a?.zones[1].hrLow}–${a?.zones[1].hrHigh}) · heart-rate-zone-engine=${b.maxHr} (Z2 ${b.zones[1].low}–${b.zones[1].high}) · strength-physiology=${c}`);
}

// ─── Outlier: pico espúrio na importação ───
{
  const samples = Array.from({ length: 600 }, (_, i) => ({ tSec: i, bpm: 140 + Math.round(10 * Math.sin(i / 50)) }));
  samples[300] = { tSec: 300, bpm: 224 }; // salto isolado (perda de contato)
  const imp = processHeartRate(samples.map((s) => ({ timestamp: null, bpm: s.bpm })), null, 30);
  const clean = cleanHeartRate(samples);
  check('TC-19', 'importação com 1 pico de 224 bpm', 'FCmáx de referência não pode vir de amostra isolada (motor de outlier existe)',
    (imp.maxHrRef ?? 999) < 200 && imp.reliableMax === clean.reliableMax,
    `import-processing maxHrRef=${imp.maxHrRef} (fonte "${imp.maxHrRefSource}"), reliableMax=${imp.reliableMax}; hr-outlier-engine reliableMax=${clean.reliableMax} (flags: ${(imp.hrFlags ?? []).join('; ')})`);
}

// ─── Karvonen/FC de reserva quando há FC de repouso ───
{
  const z = computeTrainingZones({ age: 30, maxHrMeasured: 190, restingHr: 50 });
  const z2lo = 50 + 0.6 * (190 - 50);
  check('TC-20', 'FCmáx 190, FCrep 50', 'Karvonen aplicado (Z2 baixa = FCrep + 60%·reserva)', z?.zones[1].hrLow === Math.round(z2lo), `Z2 = ${z?.zones[1].hrLow}–${z?.zones[1].hrHigh} (esperado início ${Math.round(z2lo)})`);
}

summary('02-zonas-fc');
