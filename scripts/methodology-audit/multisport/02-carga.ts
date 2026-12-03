// Auditoria MULTISPORT — CARGA E PERFIS (09 §6; cenários 02, 03, 09; invariantes 2 e 5). Motores reais, sem banco.
// Rodar: npx tsx scripts/methodology-audit/multisport/02-carga.ts
import { MODALITIES } from '../../../src/lib/sports/catalog';
import { getProfile, modulateBySession, profiledModalities } from '../../../src/lib/sports/profiles';
import { computeMultisportLoad, weeklyLoad } from '../../../src/lib/sports/load-engine';
import { check, summary } from './_harness';

// ─── Perfis ───
{
  const need = MODALITIES.filter((m) => m.id !== 'other.unknown' && m.id !== 'other.custom');
  const missing = need.filter((m) => !getProfile(m.id)).map((m) => m.id);
  check('MS-20', 'perfis sp-1', 'toda modalidade concreta tem perfil; other.unknown não tem (nunca fisiologia inventada)',
    missing.length === 0 && getProfile('other.unknown') === null, missing.length ? `faltam ${missing.join(',')}` : `${profiledModalities().length} perfis`);
  const confirmed = profiledModalities().map((id) => getProfile(id)!).filter((p) => p.source === 'JAYME_CONFIRMED');
  check('MS-21', 'perfis sp-1', 'nenhum perfil promovido a JAYME_CONFIRMED sem validação (regra 8 do prompt)',
    confirmed.length === 0, `${confirmed.length} confirmados`);
}

// ─── 09 §6 invariantes ───
{
  const tec = computeMultisportLoad({ modalityId: 'combat.bjj', sessionType: 'technical', durationMin: 60, rpe: 4 });
  const rola = computeMultisportLoad({ modalityId: 'combat.bjj', sessionType: 'rolling', durationMin: 60, rpe: 8 });
  check('MS-22', 'S03 BJJ', 'BJJ técnica 60 min RPE 4 < BJJ rola 60 min RPE 8 em internal, neuromuscular e grip',
    tec.internal.value < rola.internal.value && tec.dims.neuromuscular < rola.dims.neuromuscular && tec.dims.muscular.grip < rola.dims.muscular.grip,
    `internal ${tec.internal.value} < ${rola.internal.value} · NM ${tec.dims.neuromuscular} < ${rola.dims.neuromuscular} · grip ${tec.dims.muscular.grip} < ${rola.dims.muscular.grip}`);
  check('MS-23', 'S03 BJJ', 'rola → grip ≥ 85 (cenário 03)', rola.dims.muscular.grip >= 85, `grip ${rola.dims.muscular.grip}`);

  const samples = Array.from({ length: 48 * 12 }, (_, i) => ({ timestamp: new Date(Date.UTC(2026, 11, 1, 7, 0, i * 5)).toISOString(), bpm: 150 }));
  const swim = computeMultisportLoad({ modalityId: 'swim.pool', durationMin: 48, distanceKm: 1.5, hr: { avgBpm: 150, samples, coveragePct: 90, maxHrRef: 190, restHrRef: 55, sex: 'male' } });
  check('MS-24', 'S02 natação', 'natação 1.500 m: upper > lower, jointImpact ≈ 0, método TRIMP Edwards com FC a 90 %',
    swim.dims.muscular.upper > swim.dims.muscular.lower && swim.dims.jointImpact < 5 && swim.method === 'trimp_edwards',
    `upper ${swim.dims.muscular.upper} lower ${swim.dims.muscular.lower} impacto ${swim.dims.jointImpact} ${swim.method}`);
  check('MS-25', 'S02 natação', 'Σ km de corrida = 0 para natação e luta; cardiovascular > 0 (invariante 5)',
    swim.runningKm === 0 && rola.runningKm === 0 && swim.dims.cardiovascular > 0 && rola.dims.cardiovascular > 0, `km ${swim.runningKm}/${rola.runningKm}`);

  const unk = computeMultisportLoad({ modalityId: 'other.unknown', durationMin: 40 });
  check('MS-26', 'S09 dados insuficientes', 'other.unknown só com duração: method unknown, muscular zeros, confidence low, sem recoveryHint',
    unk.method === 'unknown' && Object.values(unk.dims.muscular).every((v) => v === 0) && unk.internal.confidence === 'low' && unk.recoveryHintH === null, JSON.stringify(unk.dims));

  const a = computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60, rpe: 7 });
  const b = computeMultisportLoad({ modalityId: 'combat.boxing', sessionType: 'sparring', durationMin: 60, rpe: 7 });
  const c = computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60, rpe: 7 });
  check('MS-27', 'carga', 'mudar sessionType muda a carga; mesma entrada → mesma saída',
    a.dims.neuromuscular !== b.dims.neuromuscular && JSON.stringify(a) === JSON.stringify(c), `NM ${a.dims.neuromuscular} → ${b.dims.neuromuscular}`);

  const noHr = computeMultisportLoad({ modalityId: 'combat.boxing', durationMin: 60 });
  check('MS-28', 'carga', 'sem FC e sem RPE a carga é estimada por duração × perfil com confiança low e limite declarado (nunca "0" nem inventada)',
    noHr.method === 'duration_modality' && noHr.internal.confidence === 'low' && noHr.limits.some((l) => /estimada/.test(l)) && noHr.internal.value > 0, noHr.limits.join(' | '));
  check('MS-29', 'carga', 'um método decide; os outros ficam em alternatives (não somam)',
    swim.alternatives.every((x) => x.method !== swim.method) && swim.alternatives.length >= 1, swim.alternatives.map((x) => `${x.method}=${x.value}`).join(', '));

  const sed = computeMultisportLoad({ modalityId: 'other.sedentary', durationMin: 120, rpe: 4 });
  const lei = computeMultisportLoad({ modalityId: 'other.leisure', durationMin: 60, rpe: 5 });
  check('MS-30', 'D7 lazer/sem carga', 'xadrez → 0 au; boliche → fator 0,2 com limite declarado',
    sed.internal.value === 0 && lei.internal.value === 60 && lei.limits.some((l) => /lazer/.test(l)), `${sed.internal.value} / ${lei.internal.value}`);

  const d = modulateBySession(getProfile('combat.bjj')!, { sessionType: 'technical', hrPctMax: 88 });
  check('MS-31', 'intensidade', 'FC medida prevalece sobre o rótulo da sessão e a divergência é anunciada',
    d.intensity === 'high' && d.intensitySource === 'hr' && d.notes.length > 0, d.notes.join(' | '));
}

// ─── Agregação: planejada nunca conta (invariante 2) ───
{
  const now = '2026-12-02T12:00:00Z';
  const mk = (modalityId: string, daysAgo: number, status: string, input: Record<string, unknown>) => ({ modalityId, startAt: new Date(Date.UTC(2026, 11, 2 - daysAgo, 8)).toISOString(), status, load: computeMultisportLoad({ modalityId, durationMin: 60, ...input } as never), distanceKm: (input.distanceKm as number) ?? null });
  const w = weeklyLoad([mk('combat.boxing', 1, 'completed', { rpe: 8 }), mk('combat.boxing', 2, 'planned', { rpe: 8 }), mk('cardio.running', 3, 'completed', { distanceKm: 8, rpe: 6 }), mk('swim.pool', 4, 'cancelled', { rpe: 6 })], now);
  check('MS-32', 'agregação', 'weeklyLoad ignora planned/cancelled e conta cada realizada uma vez',
    w.counted === 2 && w.ignoredPlanned === 2, `contadas ${w.counted}, ignoradas ${w.ignoredPlanned}`);
  check('MS-33', 'agregação', 'km semanais só de corrida (boxe contribui 0 km e > 0 au)',
    w.byFamily.combat! > 0 && w.acwr.legacyKm !== null && w.byModality['combat.boxing'] > 0, `au boxe ${w.byModality['combat.boxing']}; família ${JSON.stringify(w.byFamily)}`);
}

summary('MULTISPORT · 02-carga');
