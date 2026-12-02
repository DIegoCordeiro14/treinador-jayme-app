// Cenário 8 — portão de confirmação do Coach, idempotência e caminhos paralelos.
// Rodar: npx tsx scripts/methodology-audit/integration/08-coach-portao-idempotencia.ts
import { needsConfirmation, sanitizeActions, ALL_ACTION_TYPES, limitationToConditionProposal } from '../../../src/lib/edn/coach-action-preview';
import { applyWorkoutActions, parseWorkoutDirective } from '../../../src/lib/edn/workout-actions';
import { AGENT_CONFIGS } from '../../../src/lib/ai-coach/agents';
import { COACH_IDENTITY } from '../../../src/lib/ai-coach/identity';
import { stateVersion } from '../../../src/lib/athlete-os/athlete-state';
import { record, summary, fakeSupabase } from './_lib';

const S = '08-coach-portao-idempotencia';

// 1) Portão: tudo exceto 'remember' pede confirmação.
const auto = ALL_ACTION_TYPES.filter((t) => !needsConfirmation({ type: t }));
record({ id: 'AI-08a', scenario: S, check: 'Ações aplicadas SEM confirmação no /api/ai-coach', observed: auto, expected: "apenas 'remember'", coordinated: auto.length === 1 && auto[0] === 'remember' });

// 2) 'remember' grava "limitação" na memória que volta ao prompt — mas não vira restrição do Safety Engine.
const { clean, actions } = parseWorkoutDirective('Anotado.\n@@EDN_ACTIONS@@ {"actions":[{"type":"remember","memoryKind":"limitacao","memoryContent":"dor no joelho esquerdo ao agachar"}]}');
record({ id: 'AI-08b', scenario: S, check: "'remember' com limitação física: aplicado sem confirmação e sem virar condição",
  observed: { clean, pedeConfirmacao: needsConfirmation(actions[0]), propostaDeCondicao: limitationToConditionProposal(actions[0]) },
  expected: 'limitação física → proposta add_physical_condition (com confirmação)',
  coordinated: needsConfirmation(actions[0]) && limitationToConditionProposal(actions[0])?.type === 'add_physical_condition'
    && limitationToConditionProposal(actions[0])?.bodyRegion === 'knee'
    && limitationToConditionProposal(actions[0])?.side === 'left' });

// A anotação de PREFERÊNCIA continua sem portão (não mexe em saúde nem no plano).
const pref = parseWorkoutDirective('Ok.\n@@EDN_ACTIONS@@ {"actions":[{"type":"remember","memoryKind":"preferencia","memoryContent":"prefiro treinar de manhã"}]}').actions[0];
record({ id: 'AI-08b2', scenario: S, check: 'Anotação de preferência segue sem portão?',
  observed: { pedeConfirmacao: needsConfirmation(pref) }, expected: 'aplicada direto (não altera saúde nem plano)', coordinated: !needsConfirmation(pref) });

// 3) Idempotência: o mesmo create_deload aplicado duas vezes (duplo toque / repetição da proposta).
(async () => {
  const { client, db } = fakeSupabase({
    workout_plans: [{ id: 'p1', user_id: 'u1', is_active: true }],
    workout_days: [{ id: 'd1', plan_id: 'p1' }],
    workout_exercises: [{ id: 'we1', workout_day_id: 'd1', exercise_id: 'ex1', sets: 5, reps_min: 8, reps_max: 12 }],
    session_sets: [],
  });
  const act = sanitizeActions([{ type: 'create_deload', reason: 'fadiga' }]);
  await applyWorkoutActions(client, 'u1', act);
  const after1 = { ...db.workout_exercises[0] };
  await applyWorkoutActions(client, 'u1', act);
  const after2 = { ...db.workout_exercises[0] };
  console.log({ after1, after2 });
  record({ id: 'PR-08c', scenario: S, check: 'create_deload repetido: séries originais preservadas?',
    observed: { original: 5, depois1: { sets: after1.sets, pre: after1.pre_deload_sets }, depois2: { sets: after2.sets, pre: after2.pre_deload_sets } },
    expected: 'segunda aplicação é no-op (deload já ativo); pre_deload_sets continua 5', coordinated: after2.pre_deload_sets === 5 && after2.sets === after1.sets });

  const { client: c2, db: db2 } = fakeSupabase({ workout_plans: [{ id: 'p1', user_id: 'u1', is_active: true }], workout_days: [{ id: 'd1', plan_id: 'p1' }],
    workout_exercises: [{ id: 'we1', workout_day_id: 'd1', exercise_id: 'ex1', sets: 3 }] });
  const adj = sanitizeActions([{ type: 'adjust_volume', dayId: 'd1', setsDelta: 2 }]);
  await applyWorkoutActions(c2, 'u1', adj); await applyWorkoutActions(c2, 'u1', adj);
  record({ id: 'PR-08d', scenario: S, check: 'adjust_volume +2 tocado duas vezes', observed: { sets: db2.workout_exercises[0].sets },
    expected: 'proposta com id único consumida uma vez (5 séries)', coordinated: db2.workout_exercises[0].sets === 5 });

  // 4) Prompts: identidade e números atribuídos a "EDN".
  const noIdentity = Object.values(AGENT_CONFIGS).filter((a) => !a.systemPrompt.includes(COACH_IDENTITY)).map((a) => a.id);
  record({ id: 'AI-08e', scenario: S, check: 'Agentes sem a identidade (não-Jayme, não inventar números)', observed: noIdentity, expected: 'todos os agentes com COACH_IDENTITY', coordinated: noIdentity.length === 0 });
  const eduNumbers = Object.values(AGENT_CONFIGS).flatMap((a) => (a.systemPrompt.match(/PROTOCOLO EDN:[\s\S]*?(?:\n\n|$)|METODOLOGIA EDN:[\s\S]*?(?:\n\n|$)/g) ?? []).map((blk) => `${a.id}: ${(blk.match(/\d[\d.,–-]*\s*(?:%|kg|kcal|g\/kg|x\/semana|séries|semanas|dias)/g) ?? []).slice(0, 6).join('; ')}`));
  // AI-08f: as faixas continuam nos prompts (são o raciocínio do curso), mas o
  // bloco agora diz o que elas são e de onde vêm os números do atleta.
  const semFonte = Object.values(AGENT_CONFIGS).filter((a) => /(METODOLOGIA|PROTOCOLO) EDN:/.test(a.systemPrompt)).map((a) => a.id);
  const comReferencia = Object.values(AGENT_CONFIGS).filter((a) => a.systemPrompt.includes('REFERÊNCIA EDN — faixas do curso')).map((a) => a.id);
  record({ id: 'AI-08f', scenario: S, check: 'Parâmetros numéricos rotulados "EDN" nos prompts (sem fonte)',
    observed: { blocosNumericos: eduNumbers.length, blocosSemFonte: semFonte, blocosMarcadosComoReferencia: comReferencia },
    expected: 'números do motor ou marcados como referência a confirmar',
    coordinated: semFonte.length === 0 && comReferencia.length >= 5 });
  const proactive = /aplique o deload diretamente/i.test(AGENT_CONFIGS.treinador.systemPrompt);
  record({ id: 'AI-08g', scenario: S, check: 'Prompt do Treinador manda "aplicar deload diretamente" (contradiz o portão)?', observed: proactive, expected: 'prompt alinhado ao portão (propor, não aplicar)', coordinated: !proactive });
  const recWithAction = ['nutricionista', 'performance', 'recovery', 'analista'].map((k) => ({ k, conditionsAware: /CONDIÇÕES FÍSICAS|restriç/i.test((AGENT_CONFIGS as any)[k].systemPrompt) }));
  record({ id: 'AI-08h', scenario: S, check: 'Prompts dos especialistas mencionam respeitar condições físicas?', observed: recWithAction,
    expected: 'todos (o bloco [CONDIÇÕES FÍSICAS] é injetado pela rota, mas só o Treinador tem a regra no prompt)', coordinated: recWithAction.every((x) => x.conditionsAware) });

  // 5) Versão de estado: condições físicas não entram no hash → plano gerado antes/depois da lesão tem a mesma versão.
  const base: any = { goal: { main: 'hypertrophy' }, bodyComposition: { weightKg: 80, bodyFatPct: 15 }, edn360: { overall: 80 }, recovery: { category: 'good' }, nutrition: { phase: 'x' }, cardio: { loadRisk: 'ideal' }, weakPoints: [], injuryRisk: 'none', plateauRisk: false, mesocycle: 'acumulo', nextBestAction: null };
  const v1 = stateVersion(base);
  // PR-08i: agora existe campo — a condição física entra no hash do estado.
  const v2 = stateVersion({ ...base, safetyConditions: [{ region: 'knee', side: 'left', status: 'rehab', restricted: ['agachamento'] }], safetyLevel: 'block' });
  record({ id: 'PR-08i', scenario: S, check: 'stateVersion muda quando entra uma restrição física?', observed: { v1, v2, iguais: v1 === v2 },
    expected: 'versão monotônica que inclui condições; planos registram a versão de origem', coordinated: v1 !== v2 });
  summary(S);
})();
