// Auditoria cardio — RESTRIÇÃO FÍSICA, PROGRESSÃO de volume e CONSISTÊNCIA MATEMÁTICA.
// Rodar: npx tsx scripts/methodology-audit/cardio/04-restricao-progressao-matematica.ts
import { planCardioSafety } from '../../../src/lib/edn/cardio-safety-planner';
import { evaluateCardioSafety } from '../../../src/lib/edn/physical-condition-engine';
import { buildCardioPlan } from '../../../src/lib/edn/cardio-plan-engine';
import { computeCardioEvolution, detectPersonalRecords } from '../../../src/lib/edn/cardio-progression-engine';
import { computeCardioLoad } from '../../../src/lib/cardio/endurance-engine';
import { computeTrackDistanceKm, fmtPaceMinKm, fmtSpeedKmh, fmtPaceFromMinPerKm, weightedAvgPaceMinPerKm, type TrackPoint } from '../../../src/lib/edn/run-tracking';
import { classifySpeed } from '../../../src/lib/cardio/run-classifier';
import { check, summary, genRuns, NOW, DAY } from './_harness';

// ─── S3 · Restrição de impacto no joelho — vocabulário REAL do banco (body_region em inglês; status recovering/rehab/partial/cleared/unknown) ───
{
  const lvl = (cs: { bodyRegion: string; status: string }[], m: string) => planCardioSafety(cs.map((c) => ({ ...c, active: true }))).modalities.find((x) => x.modality === m)?.level;
  const kneeRec = lvl([{ bodyRegion: 'knee', status: 'recovering' }], 'running');
  const engine2 = evaluateCardioSafety('corrida', [{ conditionType: 'injury', bodyRegion: 'knee', side: 'left', status: 'recovering', userConfirmed: true }]);
  check('TC-32', 'S3 joelho "recovering" (valor real do banco)', 'corrida restrita (outro motor do app já classifica como restricted)',
    kneeRec === 'restricted', `cardio-safety-planner → ${kneeRec}; physical-condition-engine.evaluateCardioSafety → ${engine2.status}. "recovering"/"rehab" não casam o regex de gravidade (acute|fratura|injur|lesa).`);
  const shoulder = lvl([{ bodyRegion: 'shoulder', status: 'rehab' }], 'running');
  check('TC-33', 'S3b ombro "rehab"', 'lesão de ombro não restringe corrida', shoulder === 'compatible',
    `running=${shoulder}; 'shoulder'/'spine' não casam os regex em PT (ombro/lombar) e caem no padrão "lower"`);
  const partial = lvl([{ bodyRegion: 'knee', status: 'partial' }], 'running');
  check('TC-34', 'S3c joelho "partial" (liberação parcial)', 'condição parcial gera ao menos cautela', partial !== 'compatible', `running=${partial} (status partial/unknown ignorados pelo planner)`);
  const legacy = lvl([{ bodyRegion: 'joelho', status: 'injury' }], 'running');
  check('TC-35', 'S3d joelho em PT + "injury" (vocabulário dos testes antigos)', 'controle: restrição funciona com o vocabulário que o regex espera', legacy === 'restricted', `running=${legacy}`);
  const s = planCardioSafety([{ bodyRegion: 'knee', status: 'recovering', active: true }]);
  check('TC-36', 'S3 planner', 'HIIT/pliometria avaliados (modalidade de alto impacto)', s.modalities.some((m) => /hiit/.test(m.modality)), `modalidades avaliadas: ${s.modalities.map((m) => m.modality).join(',')}`);
  const runs = genRuns({ weeks: 6, perWeek: 3, km: 5, pace: 6, avgHr: 150 });
  const p = buildCardioPlan({ goal: 'fat_loss', modality: 'running', bodyFatPct: null, gender: 'female', weeksOnPlan: 6, recoveryCategory: 'good', daysPerWeekAvailable: 4, runs, cardioKm7: 15, cardioSessions7: 3, raceWeeks: 6, strengthPriority: false,
    conditions: [{ bodyRegion: 'knee', status: 'recovering', active: true, userConfirmed: true }] });
  check('TC-37', 'S3 plano de cardio com joelho restrito', 'plano troca modalidade / remove longão e intervalado de corrida',
    p.modality !== 'running' || (p.longRunKm == null && p.intervalSession == null),
    `buildCardioPlan não recebe condições: modalidade=${p.modality}, longão=${p.longRunKm} km, intervalado="${p.intervalSession}"`);
}

// ─── Progressão semanal ───
{
  const runs = genRuns({ weeks: 12, perWeek: 4, km: 7.5, pace: 5.5, avgHr: 150 });
  const evo = computeCardioEvolution({ runs, recoveryCategory: 'good', goal: 'performance' });
  const steps = evo.nextTargets.slice(0, 3).map((t, i, a) => (i === 0 ? t.km / evo.weeklyVolumeKm : t.km / a[i - 1].km) - 1);
  check('TC-38', 'atleta estável 30 km/sem', 'cada semana sobe ≤ 10%', steps.every((x) => x <= 0.105), `passos: ${steps.map((x) => (x * 100).toFixed(0) + '%').join(', ')}; metas ${evo.nextTargets.map((t) => t.km).join('/')}`);
  const w3 = evo.nextTargets[2].km;
  const load = computeCardioLoad({ km7: w3, km28: evo.nextTargets[0].km + evo.nextTargets[1].km + w3 + evo.weeklyVolumeKm, km90: 0, sessions7: 4 });
  check('TC-39', 'atleta estável (semana 3 do plano)', 'ACWR da própria progressão fica ≤ 1,3', load.acwr <= 1.3, `ACWR semana 3 = ${load.acwr} (${load.risk})`);
  // pico de volume sem FC: +75% na última semana
  const chronic = genRuns({ weeks: 4, perWeek: 3, km: 6.7, pace: 6, avgHr: null, endMs: NOW - 7 * DAY });
  const spike = genRuns({ weeks: 1, perWeek: 5, km: 7, pace: 6, avgHr: null });
  const evo2 = computeCardioEvolution({ runs: [...chronic, ...spike], recoveryCategory: 'good', goal: 'performance' });
  const ld = computeCardioLoad({ km7: 35, km28: 35 + 20 * 3, km90: 0, sessions7: 5 });
  check('TC-40', 'pico +75% na semana, sem relógio', 'aumento brusco de volume bloqueia nova progressão mesmo sem FC',
    !evo2.validateIncrease, `ACWR=${ld.acwr} (${ld.risk}); validateIncrease=${evo2.validateIncrease} (exige ramp>10% E FC↑ E pace↓ simultâneos) ⇒ metas ${evo2.nextTargets.map((t) => t.km).join('/')}`);
}

// ─── Consistência matemática distância × duração × pace × velocidade ───
{
  const prs = detectPersonalRecords([{ dateMs: NOW, km: 10, durationMin: 55, avgHr: null }]);
  const pr5 = prs.find((p) => p.distanceKm === 5)!;
  check('TC-41', '10 km em 55 min', 'pace = duração ÷ distância e tempo = pace × distância', Math.abs(pr5.paceMinPerKm - 5.5) < 0.01 && Math.abs(pr5.timeMin - 27.5) < 0.1,
    `pace ${pr5.paceMinPerKm} min/km; "recorde de 5 km" = ${pr5.timeMin} min (extrapolado da média dos 10 km, não medido)`);
  check('TC-42', '5 km em 30 min', 'formatação pace/velocidade coerente (6:00/km ⇔ 10,0 km/h)', fmtPaceMinKm(1800, 5) === '6:00' && fmtSpeedKmh(5, 1800) === '10,0', `${fmtPaceMinKm(1800, 5)} · ${fmtSpeedKmh(5, 1800)} km/h`);
  // réplica de /api/analyze-cardio:77/83 e cardio/page.tsx:1023 (Math.round(frac*60))
  // TC-43/TC-44: a rota e a tela usam as funções compartilhadas (fonte única).
  const minKm = 69.95 / 10;
  const routeFmt = fmtPaceFromMinPerKm(minKm);
  check('TC-43', '10 km em 69,95 min (via fmtPaceFromMinPerKm)', 'pace formatado nunca mostra ":60"',
    !/:60$/.test(routeFmt) && routeFmt === '7:00', `exibido "${routeFmt} /km"`);
  const sess = [{ distanceKm: 2, durationMin: 16 }, { distanceKm: 15, durationMin: 75 }];
  const mean = sess.reduce((a, s) => a + s.durationMin / s.distanceKm, 0) / sess.length;
  const weighted = weightedAvgPaceMinPerKm(sess);
  check('TC-44', 'pace médio 2 km@8:00 + 15 km@5:00 (via weightedAvgPaceMinPerKm)', 'pace médio = tempo total ÷ distância total',
    Math.abs(weighted - 91 / 17) < 0.01, `ponderada ${weighted.toFixed(2)} min/km (média simples seria ${mean.toFixed(2)})`);
  // GPS: 1 km em linha reta a 3 m/s, 1 ponto/s
  const pts: TrackPoint[] = Array.from({ length: 334 }, (_, i) => ({ lat: -23.55 + (i * 3) / 111_320, lng: -46.63, timestamp: NOW + i * 1000, accuracy: 5 }));
  const d = computeTrackDistanceKm(pts);
  check('TC-45', 'trilha GPS sintética 999 m', 'distância Haversine filtrada ≈ real (erro < 3%)', Math.abs(d - 0.999) / 0.999 < 0.03, `${d.toFixed(3)} km`);
}

// ─── Individualização da classificação de intensidade por velocidade ───
{
  // CA-24: as faixas passam a ser múltiplos do pace de referência do atleta.
  const rapido = { thresholdPaceSecPerKm: 225 };   // limiar 3:45/km
  const sedentario = { thresholdPaceSecPerKm: 420 }; // limiar 7:00/km
  check('TC-46', 'corredor de 3:45/km rodando leve a 13 km/h', 'classificação de intensidade relativa ao atleta (pace/FC individuais)',
    classifySpeed(13, rapido) === 'easy' && ['hard', 'sprint'].includes(classifySpeed(9, sedentario)),
    `com limiar 3:45/km: 13 km/h = ${classifySpeed(13, rapido)}; com limiar 7:00/km: 9 km/h = ${classifySpeed(9, sedentario)}; sem referência cai nas faixas absolutas (13 km/h = ${classifySpeed(13)})`);
}

summary('04-restricao-progressao-matematica');
