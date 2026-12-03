// Testes do portão de confirmação das ações do Coach (APEX V14 · M-01/M-02).
import { needsConfirmation, isDestructive, describeAction, sanitizeActions, ALL_ACTION_TYPES } from '../src/lib/edn/coach-action-preview';
import type { WorkoutAction } from '../src/lib/edn/workout-action-types';

let pass = 0, fail = 0;
const t = (name: string, cond: boolean, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };

// confirmação
t('remember não exige confirmação', !needsConfirmation({ type: 'remember' }));
for (const ty of ALL_ACTION_TYPES.filter((x) => x !== 'remember')) t(`${ty} exige confirmação`, needsConfirmation({ type: ty }));
// TR-27: entrou 'start_training_block'. Fase 4 (multisport 17 §4): 6 ações do calendário esportivo unificado → 32... mais unlink separado = 33.
t('33 tipos conhecidos', ALL_ACTION_TYPES.length === 33, String(ALL_ACTION_TYPES.length));
for (const ty of ['log_activity', 'schedule_activity', 'update_planned_activity', 'cancel_planned_activity', 'reclassify_activity', 'link_activities', 'unlink_activities'] as const) t(`${ty} passa pelo portão (invariante 11)`, needsConfirmation({ type: ty }));
t('registrar atividade descreve modalidade pelo catálogo e avisa que não altera metas', (() => { const d = describeAction({ type: 'log_activity', modalityId: 'combat.boxing', durationMin: 60, rpe: 8 } as WorkoutAction); return d.domain === 'calendário' && d.title.includes('Boxe') && d.detail.includes('não altera metas'); })());
t('cancelar agendada é destrutivo e nunca vira realizada', isDestructive({ type: 'cancel_planned_activity' }) && describeAction({ type: 'cancel_planned_activity', scope: 'following' } as WorkoutAction).detail.includes('esta e as próximas'));
t('bloco de periodização passa pelo portão', needsConfirmation({ type: 'start_training_block' }));
// destrutivas
t('excluir cardio definitivo é destrutivo', isDestructive({ type: 'permanently_delete_cardio_session' }));
t('remover condição é destrutivo', isDestructive({ type: 'remove_physical_condition' }));
t('adicionar exercício não é destrutivo', !isDestructive({ type: 'add_exercise' }));
// descrições
const names = { a: 'Supino reto', b: 'Supino com halteres' };
const sub = describeAction({ type: 'substitute_exercise', exerciseId: 'a', newExerciseId: 'b', reason: 'dor no ombro' }, names);
t('troca usa nomes', sub.title === 'Trocar Supino reto por Supino com halteres', sub.title);
t('motivo aparece', sub.detail.includes('Motivo: dor no ombro'), sub.detail);
t('objetivo em PT-BR', describeAction({ type: 'set_goal', goal: 'recomposition' }).title.includes('recomposição'));
const cond = describeAction({ type: 'add_physical_condition', bodyRegion: 'knee', side: 'right', restrictedMovements: ['agachamento profundo'] });
t('condição descreve região e restrição', cond.domain === 'saúde' && cond.detail.includes('joelho') && cond.detail.includes('direito') && cond.detail.includes('agachamento profundo'), cond.detail);
t('reprogramação lista dias', describeAction({ type: 'reschedule_workouts', pattern: [1, 3, 5] }).detail.includes('seg, qua, sex'));
t('prova com data BR', describeAction({ type: 'create_race_preparation', raceName: '10K', raceDate: '2027-03-14' }).detail.includes('14/03/2027'));
t('todas as ações têm título', ALL_ACTION_TYPES.every((ty) => describeAction({ type: ty } as WorkoutAction).title.length > 3));
t('sem nome de exercício usa genérico', describeAction({ type: 'remove_exercise', exerciseId: 'zz' }).title === 'Remover exercício do treino');
// validação
t('sanitize descarta tipo desconhecido', sanitizeActions([{ type: 'drop_table' }, { type: 'add_exercise' }]).length === 1);
t('sanitize exige array', sanitizeActions({ type: 'add_exercise' }).length === 0);
t('sanitize limita quantidade', sanitizeActions(Array.from({ length: 30 }, () => ({ type: 'remember' }))).length === 10);
t('sanitize descarta nulos', sanitizeActions([null, 1, 'x', { type: 'create_deload' }]).length === 1);

console.log(`coach-action-preview: ${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
