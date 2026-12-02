// Auditoria metodológica — NUTRIÇÃO: invariantes dos motores reais com perfis sintéticos.
// Rodar: npx tsx scripts/methodology-audit/nutrition/nutrition-invariants.ts
// Não toca banco nem rede. Importa os motores de src/lib/edn diretamente.
import {
  computeNutritionTargets, withConfirmedTarget, type NutritionAutopilotInput, type NutritionTargets,
} from '../../../src/lib/edn/nutrition-autopilot';
import { decideNutrition, type NutritionDecisionInput } from '../../../src/lib/edn/nutrition-decision-engine';
import { calibrateMetabolism } from '../../../src/lib/edn/metabolic-calibration-engine';
import { computeCardioEnergy, weeklyCardioNetKcal } from '../../../src/lib/edn/cardio-energy-engine';
import { computeAdaptiveEnergy } from '../../../src/lib/edn/adaptive-energy-engine';
import { check, info, summary } from './_harness';

type Prof = NutritionAutopilotInput['profile'];
const baseProfile = (p: Partial<Prof>): Prof => ({
  weight_kg: null, height_cm: null, age: null, gender: 'male', main_goal: null, weekly_frequency: null,
  work_type: 'sedentary', cardio_frequency: 'none', meals_per_day: 4,
  // NU-27: o motor passou a aceitar padrão alimentar e restrições.
  dietary_pattern: null, food_restrictions: null, disliked_foods: null, ...p,
});

function macroKcal(t: { proteinG: number; carbsG: number; fatG: number }) { return t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9; }

function invariants(tag: string, t: NutritionTargets | null, weightKg: number, opts: { leanKg?: number } = {}) {
  check(`${tag}.existe`, t != null, 'motor devolve metas');
  if (!t) return;
  const mk = macroKcal(t);
  const errPct = Math.abs(mk - t.targetKcal) / t.targetKcal * 100;
  check(`${tag}.fecha4-4-9`, errPct <= 5, `P${t.proteinG}·4 + C${t.carbsG}·4 + G${t.fatG}·9 = ${mk} kcal vs meta ${t.targetKcal} (erro ${errPct.toFixed(1)}%)`);
  check(`${tag}.sem-negativos`, [t.targetKcal, t.proteinG, t.carbsG, t.fatG, t.tdeeKcal, t.tmbKcal].every((x) => x >= 0), 'nenhum valor negativo');
  // NU-10: a faixa de 1,6-2,2 g/kg vale sobre o peso de REFERENCIA (total, ou
  // ajustado quando ha BF alto / IMC >= 30). Prescrever 2,2 g/kg sobre o peso
  // total de quem tem obesidade e prescrever proteina para massa que nao demanda
  // proteina -- em 150 kg dava 330 g, 53% das calorias.
  const gkg = t.proteinG / weightKg;
  const gkgRef = t.proteinG / t.proteinRefWeightKg;
  check(`${tag}.proteina-1.6-2.2`, (gkgRef >= 1.6 - 1e-9 && gkgRef <= 2.2 + 0.02) || t.proteinCapped,
    `proteína ${t.proteinG} g = ${gkgRef.toFixed(2)} g/kg de ${t.proteinRefWeightKg} kg (${t.proteinRefBasis}) · ${gkg.toFixed(2)} g/kg de peso total · teto de % das kcal atingido: ${t.proteinCapped}`);
  check(`${tag}.proteina-nao-estoura-kcal`, t.proteinG * 4 / t.targetKcal <= 0.46,
    `proteína ocupa ${(t.proteinG * 4 / t.targetKcal * 100).toFixed(1)}% das calorias da meta (teto 45%)`);
  if (opts.leanKg) info(`${tag}.proteina-por-massa-magra`, `${(t.proteinG / opts.leanKg).toFixed(2)} g/kg de massa magra (${opts.leanKg} kg)`);
  const fatPct = t.fatG * 9 / t.targetKcal * 100, carbPct = t.carbsG * 4 / t.targetKcal * 100, protPct = t.proteinG * 4 / t.targetKcal * 100;
  check(`${tag}.gordura-15-30pct`, fatPct >= 15 && fatPct <= 30.5, `gordura ${fatPct.toFixed(1)}% das kcal (${(t.fatG / weightKg).toFixed(2)} g/kg)`);
  // NU-11 -- DECIDIDO (Diego, 02/12/2026): 40-50% de carboidrato NAO e regra EDN.
  // O carbo segue sendo o resto da conta (proteina na faixa do curso -> gordura
  // 15-30% -> carbo), e o percentual resultante e informativo. Hipertrofia e
  // corredor acima de 50% e definiçao abaixo de 40% sao adequados ao objetivo de
  // cada um; cobrar uma faixa unica exigiria cortar proteina abaixo da prescricao
  // do curso ou mexer na gordura minima. Fica a vigilancia de limites fisicos
  // (carbo nunca negativo, macros fechando na meta), que sao checks proprios.
  info(`${tag}.carbo-pct`, `carbo ${carbPct.toFixed(1)}% das kcal (proteína ${protPct.toFixed(1)}%, gordura ${fatPct.toFixed(1)}%) — faixa informativa, não regra`);
  info(`${tag}.resumo`, `fonte TMB=${t.source} TMB=${t.tmbKcal} AF=${t.activityFactor} TDEE=${t.tdeeKcal} ajuste=${t.goalAdjustmentKcal} (${(t.goalAdjustmentKcal / t.tdeeKcal * 100).toFixed(1)}%) meta=${t.targetKcal} fase=${t.phase}`);
  for (const d of t.dayTypes) {
    const e = Math.abs(macroKcal(d) - d.kcal);
    check(`${tag}.dayType-${d.kind}`, e / d.kcal <= 0.05 && d.carbsG >= 0, `${d.label}: ${d.kcal} kcal (macros somam ${macroKcal(d)})`);
  }
}

// ── Perfil 1: hipertrofia 70 kg, sem bioimpedância ───────────────────────────
const p1 = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 70, height_cm: 175, age: 25, main_goal: 'hypertrophy', weekly_frequency: 4 }) });
invariants('P1-hipertrofia70', p1, 70);
if (p1) check('P1.superavit-controlado', p1.goalAdjustmentKcal > 0 && p1.goalAdjustmentKcal / p1.tdeeKcal <= 0.12, `superávit +${p1.goalAdjustmentKcal} kcal (${(p1.goalAdjustmentKcal / p1.tdeeKcal * 100).toFixed(1)}% do TDEE) — parâmetro EDN_ENGINEERING`);

// ── Perfil 2: redução de gordura 95 kg, BF 32% (bio sem TMB) ─────────────────
const p2 = computeNutritionTargets({ bio: { weight_kg: 95, body_fat_pct: 32, lean_mass_kg: null, basal_metabolic_rate_kcal: null }, profile: baseProfile({ weight_kg: 95, height_cm: 178, age: 40, main_goal: 'fat_loss', weekly_frequency: 3 }) });
invariants('P2-cut95-bf32', p2, 95, { leanKg: 95 * 0.68 });
if (p2) check('P2.katch-usa-massa-magra', p2.source === 'katch_mcardle' && p2.tmbKcal === Math.round(370 + 21.6 * 95 * 0.68), `TMB ${p2.tmbKcal} via ${p2.source}`);
// mesmo perfil com objetivo "definição" (proteína 2.2/2.4 g/kg de peso total)
const p2b = computeNutritionTargets({ bio: { weight_kg: 95, body_fat_pct: 18, lean_mass_kg: null, basal_metabolic_rate_kcal: null }, profile: baseProfile({ weight_kg: 95, height_cm: 178, age: 40, main_goal: 'definition', weekly_frequency: 3 }) });
invariants('P2b-definicao95-bf18', p2b, 95);
// sem bioimpedância e sem BF: definição => 2.4 g/kg sobre o peso TOTAL
const p2c = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 95, height_cm: 178, age: 40, main_goal: 'definition', weekly_frequency: 3 }) });
invariants('P2c-definicao95-semBio', p2c, 95);

// ── Perfil 3: recomposição com bioimpedância (TMB do aparelho) ───────────────
const p3 = computeNutritionTargets({ bio: { weight_kg: 80, body_fat_pct: 20, lean_mass_kg: 64, basal_metabolic_rate_kcal: 1650, measured_at: '2026-11-20' }, profile: baseProfile({ weight_kg: 82, height_cm: 178, age: 32, main_goal: 'recomposition', weekly_frequency: 4 }) });
invariants('P3-recomp-bio', p3, 80, { leanKg: 64 });
if (p3) {
  check('P3.prioriza-TMB-da-bio', p3.source === 'bioimpedance_tmb', `fonte ${p3.source}`);
  info('P3.TMB-bio-vs-Katch', `TMB do aparelho 1650 vs Katch-McArdle com a mesma massa magra ${Math.round(370 + 21.6 * 64)} — o app trata o número do aparelho como "medido"`);
  check('P3.peso-bio-sobre-perfil', p3.proteinG === Math.round(80 * p3.proteinGPerKg), 'usa peso da bio (80) e não do perfil (82)');
}

// ── Perfil 4: corredor 40 km/sem, 70 kg, performance, 2 treinos de força ────
const runnerProfile = baseProfile({ weight_kg: 70, height_cm: 176, age: 30, main_goal: 'performance', weekly_frequency: 2, cardio_frequency: '5x_plus' });
const p4 = computeNutritionTargets({ bio: null, profile: runnerProfile, training: { sessionsLast7: 2, cardioKmThisWeek: 40 } });
invariants('P4-corredor40', p4, 70);
if (p4) {
  const noCardio = computeNutritionTargets({ bio: null, profile: { ...runnerProfile, cardio_frequency: 'none' }, training: { sessionsLast7: 2, cardioKmThisWeek: 0 } })!;
  // NU-13: o gasto de cardio entra em kcal (liquido, do cardio-energy-engine),
  // nao como bonus percentual no fator de atividade.
  const semanaDoCorredor = Array.from({ length: 5 }, () => ({ weightKg: 70, age: 30, gender: 'male', distanceKm: 8, durationMin: 44, modality: 'running' as const, intensity: 'moderada' as const }));
  const net = weeklyCardioNetKcal(semanaDoCorredor, { bmrKcalPerDay: noCardio.tmbKcal });
  const p4net = computeNutritionTargets({ bio: null, profile: runnerProfile, training: { sessionsLast7: 2, cardioKmThisWeek: 40, cardioNetKcalWeek: net.netKcalWeek } })!;
  info('P4.cardio-liquido', `${net.note} ⇒ TDEE ${noCardio.tdeeKcal} (sem cardio) → ${p4net.tdeeKcal} kcal`);
  const cardioDaily = p4net.tdeeKcal - noCardio.tdeeKcal;
  // referência: custo bruto de corrida ≈ 1 kcal/kg/km (aprox. clássica; referência a confirmar) → 40×70 = 2800 kcal/sem = 400/dia
  const refDaily = Math.round(40 * 70 * 1.0 / 7);
  const refNetDaily = Math.round(refDaily - (p4.tmbKcal * 1.0 / 1440) * (40 * 5.5) / 7); // desconta TMB no tempo de corrida (~5,5 min/km)
  info('P4.cardio-no-TDEE', `cardio adiciona ${cardioDaily} kcal/dia ao TDEE (AF +${(p4.activityFactor - noCardio.activityFactor).toFixed(2)}, teto 0,12). Referência bruta ${refDaily} kcal/dia, líquida ≈ ${refNetDaily} kcal/dia`);
  check('P4.cardio-nao-subestima-grosseiramente', cardioDaily >= refNetDaily * 0.7, `cobertura ${(cardioDaily / refNetDaily * 100).toFixed(0)}% do custo líquido estimado`);
  // dupla contagem: km real E frequência do perfil não podem somar juntos
  const both = p4.activityFactor;
  const onlyKm = computeNutritionTargets({ bio: null, profile: { ...runnerProfile, cardio_frequency: 'none' }, training: { sessionsLast7: 2, cardioKmThisWeek: 40 } })!.activityFactor;
  check('P4.sem-dupla-contagem-km+frequencia', both === onlyKm, `AF com km+frequência=${both}, só km=${onlyKm}`);
  // semana-calendário: segunda-feira sem corrida ainda → cai para a frequência do perfil
  const monday0 = computeNutritionTargets({ bio: null, profile: runnerProfile, training: { sessionsLast7: 2, cardioKmThisWeek: 0 } })!;
  const monday8 = computeNutritionTargets({ bio: null, profile: runnerProfile, training: { sessionsLast7: 2, cardioKmThisWeek: 8 } })!;
  // NU-14: registrar cardio nunca pode render MENOS que a frequencia declarada
  check('P4.registro-nao-pune', monday8.activityFactor >= monday0.activityFactor, `AF com 0 km=${monday0.activityFactor}, com 8 km registrados=${monday8.activityFactor}`);
  const fri32 = computeNutritionTargets({ bio: null, profile: runnerProfile, training: { sessionsLast7: 2, cardioKmThisWeek: 32 } })!;
  info('P4.oscilacao-semana', `meta seg. 0 km=${monday0.targetKcal}; seg. após 8 km=${monday8.targetKcal}; sex. 32 km=${fri32.targetKcal}; dom. 40 km=${p4.targetKcal}`);
  check('P4.meta-monotonica-na-semana', monday8.targetKcal >= monday0.targetKcal, 'correr 8 km não deveria REDUZIR a meta do dia (km semana-calendário × frequência do perfil)');
  // carbo para endurance: g/kg
  info('P4.carbo-g-kg', `carbo ${p4.carbsG} g = ${(p4.carbsG / 70).toFixed(1)} g/kg; dia alto ${p4.dayTypes[0].carbsG} g = ${(p4.dayTypes[0].carbsG / 70).toFixed(1)} g/kg`);
  // motores de energia de cardio divergentes (nenhum entra no TDEE)
  const ce = computeCardioEnergy({ weightKg: 70, durationMin: 50, distanceKm: 10, modality: 'running' });
  const ceDist = computeCardioEnergy({ distanceKm: 10, modality: 'running' });
  const ae = computeAdaptiveEnergy([{ id: 'r', dateISO: '2026-11-30', kind: 'cardio', distanceKm: 10, bodyWeightKg: 70 }]);
  info('P4.kcal-10km-por-motor', `cardio-energy MET(bruto)=${ce.kcal}; cardio-energy fallback distância=${ceDist.kcal}; adaptive-energy=${ae.weeklyActivityKcal}; autopilot via AF ≈ ${Math.round(cardioDaily * 7 / 4)} por 10 km`);
}

// ── Perfil 5: baixa aderência ────────────────────────────────────────────────
const dBase: NutritionDecisionInput = {
  goal: 'weight_loss', periodDays: 30, weightTrendKg: 0.1, bodyFatTrendPct: null, leanMassTrendKg: null,
  strengthTrendPct: 0, volumeTrendPct: 0, cardioLoad: 0, recoveryScore: 70, hrvTrend: 'unknown', sleepTrend: 'unknown',
  loggingAdherence: 0.3, targetAdherence: null, dataConfidence: 0.8,
};
const d5 = decideNutrition(dBase);
check('P5.baixo-registro=>low_adherence', d5.state === 'low_adherence' && !d5.adjustmentAllowed, `estado ${d5.state}, ajuste permitido=${d5.adjustmentAllowed}`);
// registra bem mas NÃO segue a meta (come acima) — o motor deveria culpar aderência, não a meta
const d5b = decideNutrition({ ...dBase, loggingAdherence: 0.95, targetAdherence: 0.2 });
check('P5b.registra-mas-nao-segue', d5b.state === 'low_adherence', `estado ${d5b.state} / ação ${d5b.recommendedAction} (targetAdherence=0,2 é ignorado; a rota passa sempre null)`);
const c5 = calibrateMetabolism({ avgDailyIntakeKcal: 1900, loggedDays: 8, periodDays: 28, weightChangeKg: 0, loggingAdherence: 0.29, predictedTdee: 2600 });
check('P5.calibracao-recusa', c5.trend === 'insufficient_data' && !c5.applyAdjustment, `calibração: ${c5.note}`);

// ── Perfil 6: dados insuficientes ────────────────────────────────────────────
const p6 = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: null }) });
check('P6.sem-peso=>null', p6 === null, 'sem peso não há prescrição');
const p6b = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 80, main_goal: 'fat_loss' }) });
if (p6b) {
  const mentions = p6b.explanation.join(' ');
  check('P6b.default-altura-idade-explicito', /175|30 anos|assumid|estimad/i.test(mentions.replace(/Peso corporal assumido.*?reduzida\./, '')), `altura/idade ausentes → Mifflin usa 175 cm/30 anos; explicação: "${p6b.explanation[1]}"`);
  info('P6b.weightConfidence', `weightConfidence=${p6b.weightConfidence}, assumptionUsed=${p6b.assumptionUsed}`);
}
const d6 = decideNutrition({ ...dBase, weightTrendKg: null, strengthTrendPct: null, bodyFatTrendPct: null, loggingAdherence: 0.9 });
check('P6.decisao-insufficient', d6.state === 'insufficient_data', `estado ${d6.state}`);
// periodDays fixo em 30 na rota mesmo quando a série tem 2 pontos com 3 dias de distância
const d6c = decideNutrition({ ...dBase, weightTrendKg: -1.2, loggingAdherence: 0.9, periodDays: 30 });
info('P6c.periodo-fixo-30d', `perda de 1,2 kg em 3 dias reais, rota informa periodDays=30 → estado ${d6c.state} (ritmo lido ${(-1.2 / (30 / 7)).toFixed(2)} kg/sem; real ${(-1.2 / (3 / 7)).toFixed(2)} kg/sem)`);

// ── Perfil 7: restrição alimentar ────────────────────────────────────────────
const inputKeys = Object.keys(baseProfile({}));
check('P7.restricao-alimentar-suportada', inputKeys.some((k) => /restri|diet|veg|aler|intol/i.test(k)), `campos do perfil aceitos pelo motor: ${inputKeys.join(', ')}`);
// NU-27: a conta NÃO muda com o padrão alimentar (um vegano precisa da mesma
// proteína); o que muda são as fontes e o aviso de viabilidade.
const pOmni = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 80, height_cm: 178, age: 30, main_goal: 'hypertrophy', weekly_frequency: 4 }) })!;
const pVegano = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 80, height_cm: 178, age: 30, main_goal: 'hypertrophy', weekly_frequency: 4, dietary_pattern: 'vegano', food_restrictions: ['lactose'] }) })!;
check('P7b.conta-nao-muda-com-padrao', pOmni.proteinG === pVegano.proteinG && pOmni.targetKcal === pVegano.targetKcal,
  `omnívoro ${pOmni.proteinG}g/${pOmni.targetKcal}kcal vs vegano ${pVegano.proteinG}g/${pVegano.targetKcal}kcal`);
check('P7c.fontes-respeitam-padrao-e-restricao',
  pVegano.proteinSources.length > 0
  && !pVegano.proteinSources.some((f) => /frango|carne|peixe|ovo|whey|iogurte|queijo/i.test(f))
  && pVegano.dietaryNotes.length > 0,
  `fontes: ${pVegano.proteinSources.join(', ')} | avisos: ${pVegano.dietaryNotes.length}`);
check('P7d.omnivoro-sem-restricao-mantem-fontes', pOmni.proteinSources.some((f) => /frango/i.test(f)), pOmni.proteinSources.join(', '));

// ── Extremos: metas impossíveis / gordura / carbo ────────────────────────────
const pX = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 150, height_cm: 160, age: 50, gender: 'female', main_goal: 'definition', weekly_frequency: 0 }) });
invariants('PX-150kg-fem-definicao', pX, 150);
const pY = computeNutritionTargets({ bio: null, profile: baseProfile({ weight_kg: 48, height_cm: 155, age: 55, gender: 'female', main_goal: 'fat_loss', weekly_frequency: 0 }) });
invariants('PY-48kg-fem-cut', pY, 48);
if (pY) info('PY.kcal-minima', `meta ${pY.targetKcal} kcal; TMB ${pY.tmbKcal} — meta abaixo da TMB? ${pY.targetKcal < pY.tmbKcal}`);
// meta confirmada antiga baixa + proteína alta → carbo zera e macros estouram a meta
if (pX) {
  const conf = withConfirmedTarget(pX, 1500, null);
  const mk = macroKcal(conf);
  check('PX.withConfirmedTarget-fecha', Math.abs(mk - conf.targetKcal) / conf.targetKcal <= 0.05, `meta vigente 1500 kcal: P${conf.proteinG} C${conf.carbsG} G${conf.fatG} = ${mk} kcal`);
}

summary('nutrition-invariants');
