// Fase 4 — Coach IA multiesporte: bloco [ATIVIDADES] rastreável (invariante 12), 6 ações pelo portão (invariante 11),
// agente de atividades cobre as oito perguntas, parser da diretiva aceita as ações novas.
// npm run test:multisport-coach
import { formatActivitiesBlock, blockNumbersTraceable, type ActivitiesContext } from '../src/lib/sports/coach-context';
import { ALL_ACTION_TYPES, needsConfirmation, describeAction, sanitizeActions, isDestructive } from '../src/lib/edn/coach-action-preview';
import { parseWorkoutDirective } from '../src/lib/edn/workout-actions';
import { AGENT_CONFIGS, detectAgent } from '../src/lib/ai-coach/agents';
import type { WorkoutAction } from '../src/lib/edn/workout-action-types';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };

// ── [ATIVIDADES] ──
const ctx: ActivitiesContext = {
  internalAu7: 1240, acwrInternal: 1.1, byFamily: { combat: 540, strength: 480, cardio: 220 },
  items: [
    { at: '2026-12-01T19:05:00-03:00', label: 'Jiu-Jitsu', modalityId: 'combat.bjj', durationMin: 62, rpe: 8, avgHr: 148, loadAu: 496, loadConfidence: 'medium', sessionType: 'rolling', grip: 90, lower: 40, upper: 65 },
    { at: '2026-12-02T07:10:00-03:00', label: 'Musculação A', modalityId: 'strength.gym', durationMin: 58, rpe: null, avgHr: null, loadAu: 480, loadConfidence: 'high', sessionType: null, grip: 30, lower: 20, upper: 60 },
  ],
  fatigue: { lower: 22, upper: 44, core: 30, grip: 61, central: 38, confidence: 'high' },
};
const lines = formatActivitiesBlock(ctx);
ok(lines[0].includes('1240 au') && lines[0].includes('ACWR interno 1.10') && lines[0].includes('combat 540'), 'cabeçalho com carga, ACWR e famílias dos motores');
ok(lines.some((l) => /Jiu-Jitsu \(rolling\) · 62 min · RPE 8 · FC méd 148 · carga 496 au \(medium\) · pegada 90/.test(l)), 'item de luta com tipo de sessão, RPE, FC, carga e pegada');
ok(lines.some((l) => l.startsWith('FADIGA HOJE: pernas 22 · superiores 44 · pegada 61 · core 30 · central 38')), 'FADIGA HOJE por região');
ok(lines[lines.length - 1].startsWith('REGRAS') && /nunca vira km nem séries/.test(lines[lines.length - 1]), 'regras do prompt: nunca km/séries');
const tr = blockNumbersTraceable(ctx, lines);
ok(tr.ok, `invariante 12: todo número do bloco existe nos motores (não rastreados: ${tr.untraced.join(',') || 'nenhum'})`);
ok(!blockNumbersTraceable(ctx, [...lines, '- 03/12 · Boxe · 45 min · carga 999 au (high)']).ok, 'invariante 12: número inventado é detectado');
ok(formatActivitiesBlock({ ...ctx, fatigue: null, items: [], byFamily: {} }).some((l) => l.includes('sem sinal calculado')) && formatActivitiesBlock({ ...ctx, byFamily: {} })[0].includes('nenhuma'), 'sem dados → "sem sinal"/"nenhuma", nunca zero inventado');

// ── ações ──
const NEW = ['log_activity', 'schedule_activity', 'update_planned_activity', 'cancel_planned_activity', 'reclassify_activity', 'link_activities', 'unlink_activities'] as const;
ok(ALL_ACTION_TYPES.length === 33 && NEW.every((t) => ALL_ACTION_TYPES.includes(t)), `33 tipos (26 + 7) — got ${ALL_ACTION_TYPES.length}`);
ok(NEW.every((t) => needsConfirmation({ type: t })), 'invariante 11: todas as ações novas exigem confirmação');
ok(isDestructive({ type: 'cancel_planned_activity' }) && isDestructive({ type: 'unlink_activities' }) && !isDestructive({ type: 'log_activity' }), 'cancelar/separar são destrutivas; registrar não');
const d = describeAction({ type: 'log_activity', modalityId: 'combat.boxing', startAt: '2026-12-02T19:00:00-03:00', durationMin: 60 } as WorkoutAction);
ok(d.title === 'Registrar Boxe realizada' && /sem RPE/.test(d.detail) && /não altera metas nem séries/.test(d.detail), `descrição de log_activity: ${d.title} — ${d.detail}`);
const sc = describeAction({ type: 'schedule_activity', modalityId: 'functional.general', startAt: '2026-12-08T19:00:00-03:00', plannedDurationMin: 60, priority: 'priority', recurrence: { rrule: 'FREQ=WEEKLY;BYDAY=TU,TH' } } as WorkoutAction);
ok(sc.title.includes('Funcional') && sc.detail.includes('prioritária') && sc.detail.includes('FREQ=WEEKLY') && sc.detail.includes('nunca conta como realizada'), 'descrição de schedule_activity');
ok(describeAction({ type: 'reclassify_activity', modalityId: 'combat.bjj', sessionType: 'rolling' } as WorkoutAction).title.includes('Jiu-Jitsu'), 'reclassify usa rótulo do catálogo');
const parsed = parseWorkoutDirective('Registrei. @@EDN_ACTIONS@@ {"actions":[{"type":"log_activity","modalityId":"combat.boxing","durationMin":60,"rpe":8},{"type":"drop_table"}]}');
ok(parsed.clean === 'Registrei.' && sanitizeActions(parsed.actions).length === 1 && sanitizeActions(parsed.actions)[0].type === 'log_activity', 'diretiva com ação nova passa; tipo desconhecido é descartado');

// ── agente ──
ok(detectAgent('fiz uma rola de jiu ontem, posso treinar costas hoje?') === 'performance' || detectAgent('fiz uma rola de jiu ontem, posso treinar costas hoje?') === 'treinador', 'luta roteia para performance/treinador (nunca geral)');
ok(detectAgent('quero agendar funcional toda terça e quinta') === 'performance', 'agendar recorrente roteia para o coach de atividades');
ok(detectAgent('meu boxe está atrapalhando a recuperação?') === 'recovery', 'recuperação continua com o Recovery Coach');
const perf = AGENT_CONFIGS.performance.systemPrompt;
const QUESTIONS = ['musculação depois do funcional', 'Jiu-Jitsu está interferindo na recuperação', 'cardio adicional se já pratiquei boxe', 'organizar musculação, natação e corrida', 'Funcional ter/qui', 'Alimentação adequada', 'Ajustar perna depois de atividade intensa', 'Reorganizar a semana'];
ok(QUESTIONS.every((q) => perf.includes(q)), 'as oito perguntas do pedido estão no prompt com o motor de cada uma');
ok(NEW.every((t) => perf.includes(t)) && perf.includes('[ATIVIDADES]') && perf.includes('FADIGA HOJE') && /NUNCA vira km de corrida nem séries/.test(perf), 'prompt cita as ações novas, os blocos e a regra km/séries');
ok(AGENT_CONFIGS.treinador.systemPrompt.includes('[ATIVIDADES]') && AGENT_CONFIGS.recovery.systemPrompt.includes('ACWR interno') && AGENT_CONFIGS.nutricionista.systemPrompt.includes('comer o que o relógio disse'), 'treinador, recovery e nutricionista recebem as regras multiesporte');
ok(!/\$\s?\d/.test(perf) && !/R\$/.test(perf), 'prompt sem cifrão solto');

if (fail) { console.error(`${fail} testes falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
