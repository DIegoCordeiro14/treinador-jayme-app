// Multisport Fase 0 — perfis sp-1, métricas derivadas e load engine msl-1 (docs 06, 07 §4, 09; cenários 02, 09; invariantes 4, 5).
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/sports/catalog.ts src/lib/sports/profiles.ts src/lib/sports/derive-metrics.ts src/lib/sports/load-engine.ts --outDir scripts/.tmp/sports --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const C = require('./.tmp/sports/catalog.js');
const P = require('./.tmp/sports/profiles.js');
const D = require('./.tmp/sports/derive-metrics.js');
const L = require('./.tmp/sports/load-engine.js');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const noUndefined = (o) => Object.values(o).every((v) => v !== undefined);

console.log('== perfis sp-1 ==');
{
  const withProfile = C.MODALITIES.filter((m) => m.id !== 'other.unknown' && m.id !== 'other.custom');
  const missing = withProfile.filter((m) => !P.getProfile(m.id));
  ok(missing.length === 0, `toda modalidade (exceto unknown/custom) tem perfil (faltam: ${missing.map((m) => m.id).join(',') || 'nenhuma'})`);
  ok(P.getProfile('other.unknown') === null, 'other.unknown NÃO recebe perfil');
  ok(P.getProfile('other.custom') === null && P.getProfile('other.custom', 'combat.boxing').id === 'combat.boxing', 'custom herda da modalidade-mãe; sem mãe → null');
  ok(P.getProfile('inexistente') === null, 'id fora do catálogo → null');
  const all = P.profiledModalities().map((id) => P.getProfile(id));
  ok(all.every((p) => p.version === 'sp-1' && ['LIT', 'EDN_ENGINEERING'].includes(p.source)), 'todos sp-1; nenhum JAYME_CONFIRMED por conta própria');
  ok(all.every((p) => [p.aerobic, p.anaerobic, p.neuromuscular, p.jointImpact, p.eccentric, p.muscular.upper, p.muscular.lower, p.muscular.core, p.muscular.grip].every((v) => v >= 0 && v <= 100)), 'dimensões em 0–100');
  const swim = P.getProfile('swim.pool'), bjj = P.getProfile('combat.bjj'), run = P.getProfile('cardio.running');
  ok(swim.muscular.upper > swim.muscular.lower && swim.jointImpact === 0, 'natação: upper > lower, impacto 0');
  ok(bjj.muscular.grip >= 90 && P.getProfile('other.climbing').muscular.grip === 100, 'pegada: BJJ ≥ 90, escalada 100');
  ok(run.jointImpact > P.getProfile('cardio.cycling').jointImpact, 'corrida tem mais impacto que bike');
  ok(P.getProfile('other.sedentary').loadFactor === 0 && P.getProfile('other.leisure').loadFactor === 0.2 && run.loadFactor === 1, 'fatores: sem carga 0, lazer 0,2, treino 1 (D7)');
}

console.log('== modulação por sessão: medido manda ==');
{
  const bjj = P.getProfile('combat.bjj');
  const tec = P.modulateBySession(bjj, { sessionType: 'technical', rpe: 4, durationMin: 60 });
  const rola = P.modulateBySession(bjj, { sessionType: 'rolling', rpe: 8, durationMin: 60 });
  ok(tec.anaerobic < rola.anaerobic && tec.neuromuscular < rola.neuromuscular && tec.muscular.grip < rola.muscular.grip && tec.recoveryH.max < rola.recoveryH.max, 'BJJ técnica < BJJ rola em AN, NM, pegada e recuperação');
  ok(rola.muscular.grip >= 85, `cenário 03: rolling → grip ${rola.muscular.grip} ≥ 85`);
  const diverge = P.modulateBySession(bjj, { sessionType: 'technical', hrPctMax: 88 });
  ok(diverge.intensity === 'high' && diverge.intensitySource === 'hr' && diverge.notes.some((n) => /FC indica sessão intensa/.test(n)), 'técnica a 88 % FCmáx → intensidade alta pela FC + aviso de divergência');
  const semNada = P.modulateBySession(bjj, {});
  ok(semNada.intensity === 'moderate' && semNada.intensitySource === 'profile' && semNada.notes.includes('sessionType ausente: perfil médio'), 'sem sessionType/FC/RPE → perfil médio declarado');
  const run = P.getProfile('cardio.running');
  ok(P.modulateBySession(run, { sessionType: 'interval' }).anaerobic > P.modulateBySession(run, { sessionType: 'easy' }).anaerobic, 'corrida intervalada > leve');
  const inter = P.interference(P.modulateBySession(run, {}));
  ok(inter.legs > inter.upperGrip, 'corrida interfere mais em pernas; BJJ mais em superiores/pegada: ' + JSON.stringify(P.interference(rola)));
}

console.log('== métricas derivadas: nada inventado (invariante 4) ==');
{
  const laps = Array.from({ length: 60 }, (_, i) => ({ startedAt: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 48)).toISOString(), endedAt: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 48 + 48)).toISOString(), lengthMeters: 25 }));
  const s = D.deriveSwim({ durationSec: 48 * 60, distanceM: 1500, laps });
  ok(s.pace100mSec === 192 && s.laps === 60 && s.poolLengthM === 25, `cenário 02: 1.500 m em 48 min → ${s.pace100mSec} s/100 m, ${s.laps} piscinas de ${s.poolLengthM} m`);
  ok(s.swolf === null && noUndefined(s), 'sem braçadas → swolf = null, sem chaves undefined');
  const s2 = D.deriveSwim({ durationSec: 48 * 60, distanceM: 1500, laps, strokes: 1200 });
  ok(s2.swolf === 68, `com braçadas → SWOLF ${s2.swolf} (48 s + 20 braçadas por piscina)`);
  const s3 = D.deriveSwim({ durationSec: 1800 });
  ok(!('pace100mSec' in s3) && !('laps' in s3) && s3.swolf === null, 'só duração → sem ritmo, sem piscinas');
  const r = D.deriveRunning({ durationSec: 1500, distanceM: 5000, steps: 4500 });
  ok(r.paceSecPerKm === 300 && r.cadenceSpm === 180, `corrida 5 km/25 min → ${r.paceSecPerKm} s/km, ${r.cadenceSpm} spm`);
  ok(!('paceSecPerKm' in D.deriveRunning({ durationSec: 1500 })), 'sem distância → sem ritmo');
  const segs = [];
  for (let i = 0; i < 8; i++) { const t0 = Date.UTC(2026, 11, 1, 19, 0, i * 240); segs.push({ type: 'round', startedAt: new Date(t0).toISOString(), endedAt: new Date(t0 + 180000).toISOString() }); segs.push({ type: 'rest', startedAt: new Date(t0 + 180000).toISOString(), endedAt: new Date(t0 + 240000).toISOString() }); }
  const cb = D.deriveCombatRounds(segs, 'sparring');
  ok(cb.rounds === 8 && cb.roundSec === 180 && cb.restSec === 60 && cb.sessionType === 'sparring', `8×3 min/1 min → ${JSON.stringify(cb)}`);
  ok(JSON.stringify(D.deriveCombatRounds(null)) === '{"family":"combat"}', 'sem segmentos → só a família');
  const samples = Array.from({ length: 48 * 12 }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 5)).toISOString(), bpm: 150 }));
  const start = new Date(Date.UTC(2026, 11, 1, 7, 0, 0)).toISOString(), end = new Date(Date.UTC(2026, 11, 1, 7, 48, 0)).toISOString();
  ok(D.hrCoveragePct(samples, start, end) === 100 && D.hrCoveragePct(samples.slice(0, 48 * 12 * 0.5), start, end) === 50, 'cobertura de FC por minuto');
  ok(D.hrCoveragePct([], start, end) === null, 'sem amostras → cobertura null (não 0)');
  const q = D.assessDataQuality({ modalityId: 'other.unknown', durationMin: 40, hasHr: false, hrCoveragePct: null, hasDistance: false, hasRpe: false, specificMetrics: null, needsConfirmation: true, energyKind: null });
  ok(q.flags.includes('duration_only') && q.flags.includes('modality_unconfirmed') && q.flags.includes('no_profile'), `cenário 09: flags ${q.flags.join(',')}`);
  const q2 = D.assessDataQuality({ modalityId: 'swim.pool', durationMin: 48, hasHr: true, hrCoveragePct: 90, hasDistance: true, hasRpe: false, specificMetrics: s, needsConfirmation: false, energyKind: 'measured_active' });
  ok(q2.completeness >= 0.4 && q2.completeness < 1 && !q2.flags.includes('duration_only'), `natação com FC/distância/laps mas sem braçadas → completude ${q2.completeness} (parcial, honesta)`);
}

console.log('== load engine msl-1: método pelos dados, nunca soma unidades ==');
{
  const samples = Array.from({ length: 48 * 12 }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 5)).toISOString(), bpm: 150 }));
  const swim = L.computeMultisportLoad({ modalityId: 'swim.pool', durationMin: 48, distanceKm: 1.5, hr: { avgBpm: 150, maxBpm: 165, samples, coveragePct: 90, maxHrRef: 190, restHrRef: 55, sex: 'male' } });
  ok(swim.method === 'trimp_edwards' && swim.internal.confidence === 'high', `cenário 02: FC 90 % → ${swim.method} (${swim.internal.value} au, ${swim.internal.confidence})`);
  ok(swim.dims.muscular.upper > swim.dims.muscular.lower && swim.dims.jointImpact < 5 && swim.runningKm === 0, `natação: upper ${swim.dims.muscular.upper} > lower ${swim.dims.muscular.lower}, impacto ${swim.dims.jointImpact}, km corrida 0`);
  ok(swim.alternatives.some((a) => a.method === 'trimp_banister') && !swim.alternatives.some((a) => a.method === 'trimp_edwards'), 'alternativas guardam Banister, não repetem o escolhido');

  const ban = L.computeMultisportLoad({ modalityId: 'cardio.running', durationMin: 40, distanceKm: 8, hr: { avgBpm: 155, maxHrRef: 190, restHrRef: 55, sex: 'male' } });
  ok(ban.method === 'trimp_banister' && ban.internal.confidence === 'medium' && ban.runningKm === 8, `só FC média → Banister (${ban.internal.value} au), km de corrida 8`);
  ok(ban.dims.muscular.lower > ban.dims.muscular.upper && ban.dims.jointImpact > swim.dims.jointImpact, 'corrida: pernas e impacto acima da natação');

  const tec = L.computeMultisportLoad({ modalityId: 'combat.bjj', sessionType: 'technical', durationMin: 60, rpe: 4 });
  const rola = L.computeMultisportLoad({ modalityId: 'combat.bjj', sessionType: 'rolling', durationMin: 60, rpe: 8 });
  ok(tec.method === 'srpe' && rola.method === 'srpe', 'RPE sem FC → sRPE');
  ok(tec.internal.value < rola.internal.value && tec.dims.neuromuscular < rola.dims.neuromuscular && tec.dims.muscular.grip < rola.dims.muscular.grip, `invariante 09 §6: técnica (${tec.internal.value}) < rola (${rola.internal.value}) em internal/NM/grip`);
  ok(rola.dims.muscular.grip >= 85, `cenário 03: grip ${rola.dims.muscular.grip} ≥ 85`);
  ok(tec.limits.some((l) => /sRPE não calibrado/.test(l)) && tec.limits.some((l) => /sem FC/.test(l)), 'limites declaram calibração pendente e ausência de FC');
  ok(rola.runningKm === 0 && rola.dims.cardiovascular > 0, 'invariante 5: luta contribui 0 km e > 0 au/cardio');
  const cal = L.computeMultisportLoad({ modalityId: 'combat.bjj', sessionType: 'rolling', durationMin: 60, rpe: 8, srpeCalibration: { ratio: 0.5, n: 7 } });
  ok(cal.internal.value === rola.internal.value * 0.5 && cal.internal.confidence === 'high', 'sRPE calibrado (n ≥ 5) aplica a razão e sobe a confiança');

  const box = L.computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60 });
  ok(box.method === 'duration_modality' && box.internal.confidence === 'low' && box.limits.some((l) => /estimada por duração/.test(l)), 'só duração + perfil → duration_modality low');
  ok(JSON.stringify(L.computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60 }).dims) === JSON.stringify(L.computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60 }).dims), 'determinístico');
  const boxTec = L.computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60, sessionType: 'technical' });
  ok(boxTec.internal.value < box.internal.value, 'mudar sessionType muda a carga');

  const unk = L.computeMultisportLoad({ modalityId: 'other.unknown', durationMin: 40 });
  ok(unk.method === 'unknown' && unk.internal.confidence === 'low' && Object.values(unk.dims.muscular).every((v) => v === 0) && unk.dims.cardiovascular === 0 && unk.recoveryHintH === null && unk.profileVersion === null, 'cenário 09: other.unknown → unknown, músculos zero, sem recuperação/perfil');
  ok(unk.dims.systemic > 0 && unk.limits.some((l) => /sem perfil/.test(l)), 'carga só sistêmica, limite declarado');

  const sed = L.computeMultisportLoad({ modalityId: 'other.sedentary', durationMin: 90, rpe: 3 });
  ok(sed.internal.value === 0 && Object.values(sed.dims.muscular).every((v) => v === 0) && sed.dims.cardiovascular === 0, 'D7: xadrez 90 min RPE 3 → 0 au');
  const leisure = L.computeMultisportLoad({ modalityId: 'other.leisure', durationMin: 60, rpe: 5 });
  ok(leisure.internal.value === 60 && leisure.limits.some((l) => /lazer/.test(l)), `D7: boliche 60 min RPE 5 → ${leisure.internal.value} au (fator 0,2)`);

  const unconfirmed = L.computeMultisportLoad({ modalityId: 'combat.other', durationMin: 60, rpe: 6 });
  ok(unconfirmed.limits.some((l) => /a confirmar/.test(l)), 'modalidade de família declara "a confirmar"');
  const tss = L.computeMultisportLoad({ modalityId: 'cardio.cycling', durationMin: 60, powerAvgW: 200, ftpW: 250, rpe: 6 });
  ok(tss.method === 'srpe' && tss.alternatives.some((a) => a.method === 'tss_like' && a.value === 64), 'potência vai para alternatives (tss_like 64), não para internal');
}

console.log('== agregação semanal: só realizado; km só de corrida ==');
{
  const now = '2026-12-02T12:00:00Z';
  const d = (days, h = 8) => new Date(Date.UTC(2026, 11, 2 - days, h)).toISOString();
  const mk = (modalityId, startAt, status, input) => ({ modalityId, startAt, status, load: L.computeMultisportLoad({ modalityId, durationMin: 60, ...input }), distanceKm: input.distanceKm ?? null });
  const acts = [
    mk('cardio.running', d(1), 'completed', { distanceKm: 8, rpe: 6 }),
    mk('combat.boxing', d(2), 'completed', { rpe: 8 }),
    mk('swim.pool', d(3), 'completed', { distanceKm: 1.5, rpe: 6 }),
    mk('cardio.running', d(5), 'planned', { distanceKm: 10, rpe: 6 }),
    mk('cardio.running', d(12), 'completed', { distanceKm: 8, rpe: 6 }),
    mk('cardio.running', d(20), 'completed', { distanceKm: 8, rpe: 6 }),
    mk('cardio.cycling', d(4), 'completed', { distanceKm: 30, rpe: 5 }),
  ];
  const w = L.weeklyLoad(acts, now);
  ok(w.counted === 4 && w.ignoredPlanned === 1, `conta 4 realizadas na semana, ignora 1 planejada (invariante 2)`);
  ok(w.byFamily.combat > 0 && w.byFamily.aquatic > 0 && w.byFamily.cardio > 0, 'carga por família: ' + JSON.stringify(w.byFamily));
  ok(w.acwr.internal > 1 && w.acwr.legacyKm === 1.33, `ACWR interno ${w.acwr.internal} (semana cheia × crônico); km só de corrida: 8 agudo vs 24/4 crônico → ${w.acwr.legacyKm} (bike e natação não entram)`);
  ok(w.byModality['combat.boxing'] > 0 && w.byDim.muscular.grip > 0, 'dimensões agregadas');
}

console.log(`\n== RESULTADO: ${fail ? fail + ' FALHA(S)' : 'tudo OK'} ==`);
process.exit(fail ? 1 : 0);
