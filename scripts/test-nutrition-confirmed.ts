import { computeNutritionTargets, withConfirmedTarget } from '../src/lib/edn/nutrition-autopilot';

let pass=0, fail=0;
const ok=(n:string,c:boolean,x='')=>{if(c){pass++;console.log('  ok  '+n);}else{fail++;console.log('FAIL  '+n+(x?'  » '+x:''));}};

const calc = computeNutritionTargets({
  canonicalWeightKg: 80, weightIsAssumed: false, bio: null,
  training: { sessionsLast7: 4, weeklyVolumeKg: 20000, cardioKmThisWeek: 0 },
  profile: { weight_kg: 80, height_cm: 178, age: 30, gender: 'male', main_goal: 'fat_loss', weekly_frequency: 4, work_type: null, cardio_frequency: null, meals_per_day: 4 },
} as any)!;
ok('cálculo existe', !!calc && calc.targetKcal > 0);

const confirmed = calc.targetKcal + 300;
const eff = withConfirmedTarget(calc, confirmed, 2500);
ok('meta vigente = confirmada', eff.targetKcal === confirmed);
ok('proteína preservada (g/kg não depende das kcal)', eff.proteinG === calc.proteinG);
ok('macros somam a meta vigente (±10 kcal)', Math.abs(eff.proteinG * 4 + eff.fatG * 9 + eff.carbsG * 4 - confirmed) <= 10, String(eff.proteinG * 4 + eff.fatG * 9 + eff.carbsG * 4));
ok('mais kcal → mais carbo', eff.carbsG > calc.carbsG);
ok('água confirmada mantida', eff.waterMl === 2500);
ok('dia moderado usa a meta vigente', eff.dayTypes.find(d => d.kind === 'moderate')?.kcal === confirmed);
ok('ajuste recalculado vs TDEE', eff.goalAdjustmentKcal === confirmed - calc.tdeeKcal);
ok('explicação informa a pendência', eff.explanation.some(e => /aguarda sua confirmação/.test(e)));
ok('sem água confirmada → usa a calculada', withConfirmedTarget(calc, confirmed, null).waterMl === calc.waterMl);

console.log(`\n${pass} passaram, ${fail} falharam`);
if (fail) process.exit(1);
