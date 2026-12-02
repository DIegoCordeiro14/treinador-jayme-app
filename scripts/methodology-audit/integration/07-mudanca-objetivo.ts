// Cenário 7 — mudança/ambiguidade de objetivo.
// Pergunta: o mesmo objetivo é lido igual por perfil, nutrição, evolução e gerador de treino? a mudança se propaga?
// Rodar: npx tsx scripts/methodology-audit/integration/07-mudanca-objetivo.ts
import { normalizeGoal as nutriGoal } from '../../../src/lib/edn/nutrition-goal-map';
import { normalizeGoal as progressGoal } from '../../../src/lib/edn/goal-progress-engine';
import { getEffectiveObjective } from '../../../src/lib/edn/exercise-selector';
import { applyWorkoutActions } from '../../../src/lib/edn/workout-actions';
import { canonicalGoal, GOAL_VOCABULARY } from '../../../src/lib/edn/goal';
import { reconcileGoals } from '../../../src/lib/edn/goal-combination';
import { record, summary, fakeSupabase } from './_lib';

const S = '07-mudanca-objetivo';
const raws = ['strength', 'health', 'running', 'mass_gain', 'maintenance', 'definition', 'cutting', 'recomposition', 'weight_loss_fast', ''];
// A rota de treino passou a usar o normalizador único (sem `?? 'hypertrophy'`).
const table = raws.map((g) => ({ raw: g || '(vazio)', canonico: canonicalGoal(g), perfil_coach: canonicalGoal(g), nutricao: nutriGoal(g), evolucao: progressGoal(g), treino: getEffectiveObjective(g, 'male', null) }));
console.table(table);

// IN-07a: o contrato não é "as quatro palavras são iguais" — cada motor tem o
// seu vocabulário (nutrição fala 'lean_bulk', evolução fala 'cutting', treino
// fala 'recomp'). O contrato é: TODOS derivam do MESMO objetivo canônico, pela
// tabela publicada em goal.ts, e nenhuma tradução contradiz a outra.
const CUT: string[] = ['fat_loss', 'definition', 'cutting', 'weight_loss'];
const BULK: string[] = ['mass_gain', 'lean_bulk'];
const inconsistent = table.filter((r) => {
  const v = GOAL_VOCABULARY[r.canonico];
  // 1) cada vocabulário é função do canônico (nenhum normalizador decide sozinho)
  if (r.nutricao !== v.nutrition || r.evolucao !== v.progress || r.treino !== v.training) return true;
  // 2) objetivo de corte nunca vira prescrição de ganho (e vice-versa)
  if (CUT.includes(r.canonico) && (BULK.includes(r.nutricao) || BULK.includes(r.evolucao) || r.treino === 'hypertrophy')) return true;
  if (BULK.includes(r.canonico) && (CUT.includes(r.nutricao) || CUT.includes(r.evolucao) || r.treino === 'weight_loss')) return true;
  return false;
});
record({ id: 'IN-07a', scenario: S, check: 'Quatro normalizadores de objetivo concordam?',
  observed: inconsistent.length
    ? inconsistent.map((r) => `${r.raw}: canonico=${r.canonico} nutri=${r.nutricao} evol=${r.evolucao} treino=${r.treino}`)
    : { normalizadorUnico: 'goal.ts/GOAL_VOCABULARY', canonicosCobertos: Object.keys(GOAL_VOCABULARY).length, exemplos: table.map((r) => `${r.raw}→${r.canonico}`) },
  expected: 'um único normalizador; força/saúde/corrida como objetivos próprios', coordinated: inconsistent.length === 0 });

// IN-07b: objetivo principal × secundário com prioridade e conflito explicado.
const conflito = reconcileGoals('fat_loss', 'mass_gain');
const compativel = reconcileGoals('hypertrophy', 'running');
record({ id: 'IN-07b', scenario: S, check: 'Existe objetivo secundário/combinado (ex.: hipertrofia + 10 km)?',
  observed: { conflitoForte: { par: 'fat_loss + mass_gain', conflict: conflito.conflict, recomendacao: conflito.recommendation },
    combinavel: { par: 'hypertrophy + running', conflict: compativel.conflict, nota: compativel.note },
    prioridade: conflito.primary },
  expected: 'objetivo principal + secundários com prioridade e conflito explicado/confirmado',
  coordinated: conflito.conflict === 'strong' && conflito.primary === 'fat_loss' && conflito.recommendation.length > 0
    && compativel.conflict !== 'strong' && compativel.secondary === 'endurance' });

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
