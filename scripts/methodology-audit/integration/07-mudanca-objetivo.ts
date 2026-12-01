// Cenário 7 — mudança/ambiguidade de objetivo.
// Pergunta: o mesmo objetivo é lido igual por perfil, nutrição, evolução e gerador de treino? a mudança se propaga?
// Rodar: npx tsx scripts/methodology-audit/integration/07-mudanca-objetivo.ts
import { canonicalGoal } from '../../../src/lib/edn/goal';
import { normalizeGoal as nutriGoal } from '../../../src/lib/edn/nutrition-goal-map';
import { normalizeGoal as progressGoal } from '../../../src/lib/edn/goal-progress-engine';
import { getEffectiveObjective } from '../../../src/lib/edn/exercise-selector';
import { applyWorkoutActions } from '../../../src/lib/edn/workout-actions';
import { record, summary, fakeSupabase } from './_lib';

const S = '07-mudanca-objetivo';
const raws = ['strength', 'health', 'running', 'mass_gain', 'maintenance', 'definition', 'cutting', 'recomposition', ''];
const table = raws.map((g) => ({ raw: g || '(vazio)', perfil_coach: canonicalGoal(g), nutricao: nutriGoal(g), evolucao: progressGoal(g), treino: getEffectiveObjective(g || 'hypertrophy' /* rota usa ?? 'hypertrophy' */, 'male', null) }));
console.table(table);
const divergent = table.filter((r) => {
  const fam = (x: string) => ({ fat_loss: 'cut', weight_loss: 'cut', cutting: 'cut', definition: 'def', recomposition: 'recomp', recomp: 'recomp', hypertrophy: 'hyp', mass_gain: 'bulk', lean_bulk: 'bulk', performance: 'perf', strength: 'str', running: 'perf', maintenance: 'maint', health: 'health' } as Record<string, string>)[x] ?? x;
  return new Set([fam(r.perfil_coach), fam(r.nutricao), fam(r.evolucao), fam(r.treino)]).size > 1;
});
record({ id: 'IN-07a', scenario: S, check: 'Quatro normalizadores de objetivo concordam?',
  observed: divergent.map((r) => `${r.raw}: perfil=${r.perfil_coach} nutri=${r.nutricao} evol=${r.evolucao} treino=${r.treino}`),
  expected: 'um único normalizador; força/saúde/corrida como objetivos próprios', coordinated: divergent.length === 0 });

record({ id: 'IN-07b', scenario: S, check: 'Existe objetivo secundário/combinado (ex.: hipertrofia + 10 km)?',
  observed: 'profiles.main_goal (1 valor) + aesthetic_goal (texto); set_goal aceita 7 valores; sem prioridade principal × secundária nem confirmação de conflito',
  expected: 'objetivo principal + secundários com prioridade e conflito explicado/confirmado', coordinated: false });

(async () => {
  const { client, db } = fakeSupabase({
    profiles: [{ id: 'u1', main_goal: 'hypertrophy', calorie_target: 2900 }],
    workout_plans: [{ id: 'p1', user_id: 'u1', is_active: true, goal: 'hypertrophy' }],
  });
  const [r] = await applyWorkoutActions(client, 'u1', [{ type: 'set_goal', goal: 'fat_loss', reason: 'quer secar' }]);
  console.log('set_goal →', r, '| perfil:', db.profiles[0], '| plano:', db.workout_plans[0]);
  record({ id: 'IN-07c', scenario: S, check: 'set_goal (Coach) propaga para metas de calorias e plano de treino?',
    observed: { mensagem: r.message, calorie_target_depois: db.profiles[0].calorie_target, plano_goal_depois: db.workout_plans[0].goal },
    expected: 'recalcular metas (ou deixar pendente explícito) e marcar plano para reavaliação; mensagem fiel ao que foi feito',
    coordinated: db.profiles[0].calorie_target !== 2900 || db.workout_plans[0].goal !== 'hypertrophy' });
  const [r2] = await applyWorkoutActions(client, 'u1', [{ type: 'set_goal', goal: 'strength' }]);
  record({ id: 'IN-07d', scenario: S, check: "set_goal 'strength' (objetivo comum de natural)", observed: r2, expected: 'aceito como objetivo próprio', coordinated: r2.ok });
  summary(S);
})();
