// Auditoria MULTISPORT — COACH IA (Fase 4: invariantes 11 e 12 do 19; cenário 11 em parte; as oito perguntas do 17 §3).
// npx tsx scripts/methodology-audit/multisport/07-coach.ts
import { formatActivitiesBlock, blockNumbersTraceable, type ActivitiesContext } from '../../../src/lib/sports/coach-context';
import { ALL_ACTION_TYPES, needsConfirmation, sanitizeActions } from '../../../src/lib/edn/coach-action-preview';
import { parseWorkoutDirective } from '../../../src/lib/edn/workout-actions';
import { AGENT_CONFIGS } from '../../../src/lib/ai-coach/agents';
import { check, summary } from './_harness';

const NEW = ['log_activity', 'schedule_activity', 'update_planned_activity', 'cancel_planned_activity', 'reclassify_activity', 'link_activities', 'unlink_activities'];
check('MS-90', 'invariante 11 confirmação obrigatória', 'as 7 ações novas do calendário existem no registro e TODAS exigem confirmação (só `remember` não-físico é automático)',
  NEW.every((t) => ALL_ACTION_TYPES.includes(t as never) && needsConfirmation({ type: t as never })) && ALL_ACTION_TYPES.length === 33, `${ALL_ACTION_TYPES.length} tipos`);

const ctx: ActivitiesContext = { internalAu7: 1240, acwrInternal: 1.1, byFamily: { combat: 540, strength: 480, cardio: 220 }, items: [{ at: '2026-12-01T19:05:00-03:00', label: 'Jiu-Jitsu', modalityId: 'combat.bjj', durationMin: 62, rpe: 8, avgHr: 148, loadAu: 496, loadConfidence: 'medium', sessionType: 'rolling', grip: 90, lower: 40, upper: 65 }], fatigue: { lower: 22, upper: 44, core: 30, grip: 61, central: 38, confidence: 'high' } };
const lines = formatActivitiesBlock(ctx);
const tr = blockNumbersTraceable(ctx, lines);
check('MS-91', 'invariante 12 nenhum cálculo só na IA', 'o snapshot [ATIVIDADES] do prompt não contém número que não exista nos motores (teste de string, como AI-08f)',
  tr.ok && lines.some((l) => l.startsWith('FADIGA HOJE')), `não rastreados: ${tr.untraced.join(',') || 'nenhum'}`);

const perf = AGENT_CONFIGS.performance.systemPrompt;
check('MS-92', '17 §3 oito perguntas', 'o agente de atividades responde às oito perguntas apontando o motor e a ação possível de cada uma',
  ['musculação depois do funcional', 'interferindo na recuperação', 'cardio adicional', 'organizar musculação, natação e corrida', 'Funcional ter/qui', 'Alimentação adequada', 'Ajustar perna', 'Reorganizar a semana'].every((q) => perf.includes(q)) && perf.includes('FADIGA HOJE') && perf.includes('ACWR interno'),
  'prompt cobre as oito');
check('MS-93', '17 §5 o que a IA nunca faz', 'prompt proíbe inventar/recalcular números e converter atividade em km/séries; sem FC/RPE não reduz treino',
  /NUNCA inventa nem recalcula/.test(perf) && /NUNCA vira km de corrida nem séries/.test(perf) && /Sem FC\/RPE a atividade não reduz o treino sozinha/.test(perf), 'regras presentes');
const parsed = parseWorkoutDirective('ok @@EDN_ACTIONS@@ {"actions":[{"type":"schedule_activity","modalityId":"functional.general","startAt":"2026-12-08T19:00:00-03:00","recurrence":{"rrule":"FREQ=WEEKLY;BYDAY=TU,TH"}},{"type":"set_goal","goal":"fat_loss"}]}');
const acts = sanitizeActions(parsed.actions);
check('MS-94', 'S11 mudança de objetivo com atividades', 'nenhuma ação é aplicada sem confirmação: schedule_activity e set_goal viram propostas pendentes',
  acts.length === 2 && acts.every((a) => needsConfirmation(a)), acts.map((a) => a.type).join(', '));
check('MS-95', 'texto para o atleta', 'descrição das ações novas em PT-BR direto, sem cifrão solto e sem promessa de resultado',
  !/\$\s?\d/.test(perf) && !/garant|resultado garantido|emagre[cç]a r[aá]pido/i.test(perf), 'ok');

summary('COACH IA (Fase 4)');
