// src/lib/edn/coach-action-preview.ts
// Portão de confirmação das ações do Coach (APEX V14, melhoria M-01/M-02).
// O Coach PROPÕE ações; nada muda no app até o atleta tocar em "Aplicar".
// Aqui ficam só regras puras: quais ações exigem confirmação e como descrevê-las em PT-BR.
import type { WorkoutAction, WorkoutActionType } from './workout-action-types';
import { labelOf } from '../sports/catalog';

export const ALL_ACTION_TYPES: readonly WorkoutActionType[] = [
  'substitute_exercise', 'add_exercise', 'remove_exercise', 'set_day_exercises', 'reschedule_workouts', 'set_goal',
  'adjust_volume', 'create_deload', 'remember', 'create_workout_plan', 'replace_workout_day', 'increase_muscle_volume',
  'upgrade_training_level', 'create_race_preparation', 'adjust_running_goal', 'set_cardio_recommendation',
  'remove_cardio_recommendation', 'soft_delete_cardio_session', 'restore_cardio_session', 'permanently_delete_cardio_session',
  'add_physical_condition', 'update_physical_condition', 'remove_physical_condition', 'set_training_restriction',
  'remove_training_restriction', 'start_training_block',
  // Fase 4 (17 §4): 6 ações do calendário esportivo unificado — todas exigem confirmação (invariante 11)
  'log_activity', 'schedule_activity', 'update_planned_activity', 'cancel_planned_activity', 'reclassify_activity', 'link_activities', 'unlink_activities',
  // UX Onda 6 (17 CO-07): peso e meta de nutrição — sempre pelo portão
  'log_weight', 'adjust_nutrition_target',
] as const;

// AI-08b: "limitação" anotada na memória é informação de SAÚDE, não preferência.
// O Coach gravava "dor no joelho esquerdo ao agachar" direto, sem portão: a frase
// voltava no prompt (e o Coach passava a falar dela), mas nenhuma condição era
// criada — então o gerador de treino continuava prescrevendo agachamento. A
// anotação agora pede confirmação e vem acompanhada da proposta de registrar a
// condição, que é o que de fato muda o treino.
const LIMITATION_KINDS = ['limitacao', 'limitação', 'lesao', 'lesão', 'condicao', 'condição', 'dor'];
const LIMITATION_WORDS = /(dor|dores|doi|lesao|lesão|lesionad|machuc|estalo|travad|hernia|hérnia|tendinit|bursit|condromal|artrose|cirurgia|operad|fisioterap|rompiment|entorse|luxa)/i;

/** A anotação descreve uma limitação física (e não uma preferência)? */
export function isPhysicalLimitationMemory(a: Pick<WorkoutAction, 'type' | 'memoryKind' | 'memoryContent'>): boolean {
  if (a.type !== 'remember') return false;
  const kind = String(a.memoryKind ?? '').toLowerCase();
  if (LIMITATION_KINDS.includes(kind)) return true;
  return LIMITATION_WORDS.test(String(a.memoryContent ?? ''));
}

/** Só anotar na memória do Coach é aplicado sem confirmação (não altera plano, metas, dados ou saúde). */
export function needsConfirmation(a: Pick<WorkoutAction, 'type' | 'memoryKind' | 'memoryContent'>): boolean {
  if (a.type === 'remember') return isPhysicalLimitationMemory(a);
  return true;
}

// Regiões reconhecíveis no texto livre da anotação, para propor a condição já
// com a região certa. Sem casar nada, a proposta vai como 'other' e a tela pede.
const REGION_WORDS: [string, string][] = [
  ['joelho', 'knee'], ['ombro', 'shoulder'], ['lombar', 'spine'], ['coluna', 'spine'], ['costas', 'spine'],
  ['cervical', 'spine'], ['quadril', 'hip'], ['punho', 'wrist'], ['cotovelo', 'elbow'],
  ['tornozelo', 'ankle'], ['pe ', 'foot'], ['pé', 'foot'], ['calcanhar', 'foot'],
];

/**
 * Converte a anotação de limitação na PROPOSTA de condição física que o Safety
 * Engine entende. Não aplica nada — devolve a ação para o portão de confirmação.
 */
export function limitationToConditionProposal(a: Pick<WorkoutAction, 'type' | 'memoryKind' | 'memoryContent' | 'reason'>): WorkoutAction | null {
  if (!isPhysicalLimitationMemory(a)) return null;
  const txt = String(a.memoryContent ?? '');
  const low = txt.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const region = REGION_WORDS.find(([w]) => low.includes(w.normalize('NFD').replace(/[̀-ͯ]/g, '').trim()))?.[1] ?? 'other';
  const side = /esquerd/.test(low) ? 'left' : /direit/.test(low) ? 'right' : /ambos|bilater/.test(low) ? 'bilateral' : 'na';
  return {
    type: 'add_physical_condition',
    conditionType: 'pain',
    bodyRegion: region,
    side,
    conditionTitle: txt.slice(0, 120),
    conditionStatus: 'unknown',
    restrictedMovements: [txt.slice(0, 120)],
    reason: a.reason ?? 'Relatado por você na conversa com o Coach — registrar como condição é o que faz o gerador de treino respeitar.',
  } as WorkoutAction;
}

/** Ações que apagam ou removem algo — pedem confirmação extra na tela. */
export function isDestructive(a: Pick<WorkoutAction, 'type'>): boolean {
  return ['remove_exercise', 'permanently_delete_cardio_session', 'soft_delete_cardio_session', 'remove_physical_condition', 'remove_training_restriction', 'remove_cardio_recommendation', 'replace_workout_day', 'set_day_exercises', 'cancel_planned_activity', 'unlink_activities'].includes(a.type);
}

export type ActionDomain = 'treino' | 'cardio' | 'nutrição' | 'saúde' | 'calendário' | 'memória' | 'corpo';

/** UX Onda 6 · CO-07 — números vigentes que a prévia mostra ("1.964 → 2.200 kcal"). Vêm do contexto do atleta, nunca da IA. */
export interface PreviewContext {
  currentKcal?: number | null;
  currentProteinG?: number | null;
  /** Faixa segura do motor (target-policy.safeRange); fora dela a prévia avisa. */
  safeRange?: { minKcal: number; maxKcal: number } | null;
}

export interface ActionPreview {
  domain: ActionDomain;
  title: string;
  detail: string;
  destructive: boolean;
}

const GOAL_PT: Record<string, string> = {
  fat_loss: 'emagrecimento', definition: 'definição', hypertrophy: 'hipertrofia', mass_gain: 'ganho de massa',
  recomposition: 'recomposição', performance: 'performance', maintenance: 'manutenção',
};
const REGION_PT: Record<string, string> = { shoulder: 'ombro', elbow: 'cotovelo', wrist: 'punho', spine: 'coluna', hip: 'quadril', knee: 'joelho', ankle: 'tornozelo', foot: 'pé', other: 'outra região' };
const SIDE_PT: Record<string, string> = { right: 'direito', left: 'esquerdo', bilateral: 'dos dois lados', na: '' };
const WD = ['', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const PRIORITY_PT: Record<string, string> = { mandatory: 'obrigatória', priority: 'prioritária', flexible: 'flexível', optional: 'opcional', competitive: 'competição', recreational: 'lazer' };
const SCOPE_PT: Record<string, string> = { this: 'só esta ocorrência', following: 'esta e as próximas', all: 'toda a série' };
const fmtWhen = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const reps = (a: WorkoutAction) => (a.sets ? `${a.sets} séries` : '') + (a.repsMin ? ` de ${a.repsMin}${a.repsMax && a.repsMax !== a.repsMin ? `–${a.repsMax}` : ''} reps` : '');
const why = (a: WorkoutAction) => (a.reason ? ` Motivo: ${a.reason}` : '');

/** Descrição legível de uma ação. `names` resolve ids de exercício em nomes quando disponíveis. */
export function describeAction(a: WorkoutAction, names: Record<string, string> = {}, pctx: PreviewContext = {}): ActionPreview {
  const ex = (id?: string) => (id && names[id]) || 'exercício';
  const d = (domain: ActionDomain, title: string, detail = ''): ActionPreview => ({ domain, title, detail: (detail + why(a)).trim(), destructive: isDestructive(a) });
  switch (a.type) {
    case 'substitute_exercise': return d('treino', `Trocar ${ex(a.exerciseId)} por ${ex(a.newExerciseId)}`, 'No dia do plano indicado.');
    case 'add_exercise': return d('treino', `Adicionar ${ex(a.newExerciseId ?? a.exerciseId)} ao treino`, reps(a));
    case 'remove_exercise': return d('treino', `Remover ${ex(a.exerciseId)} do treino`);
    case 'set_day_exercises': return d('treino', 'Refazer a lista de exercícios de um dia', `${a.exercises?.length ?? 0} exercícios substituem os atuais.`);
    case 'replace_workout_day': return d('treino', 'Substituir um dia inteiro do plano', `${a.exercises?.length ?? 0} exercícios.`);
    case 'reschedule_workouts': return d('calendário', 'Reprogramar os dias de treino', a.pattern?.length ? `Dias: ${a.pattern.map((n) => WD[n] ?? n).join(', ')}.` : '');
    case 'set_goal': return d('nutrição', `Mudar o objetivo para ${GOAL_PT[a.goal ?? ''] ?? a.goal ?? '—'}`, 'Metas de nutrição e plano passam a seguir o novo objetivo.');
    case 'adjust_volume': return d('treino', 'Ajustar o volume de treino', a.setsDelta ? `${a.setsDelta > 0 ? '+' : ''}${a.setsDelta} séries.` : reps(a));
    case 'create_deload': return d('treino', 'Iniciar semana de deload', 'Cargas e séries reduzidas temporariamente; voltam ao normal ao fim.');
    case 'remember': return d('memória', 'Anotar na memória do Coach', a.memoryContent ?? '');
    case 'create_workout_plan': return d('treino', `Criar o plano “${a.planName ?? 'novo plano'}”`, `${a.daysPerWeek ?? a.days?.length ?? '?'} dias por semana${a.setActive ? ' · vira o plano ativo' : ''}.`);
    case 'increase_muscle_volume': return d('treino', `Aumentar o volume de ${a.muscleGroup ?? 'um grupo muscular'}`, a.setsDelta ? `+${a.setsDelta} séries por semana.` : '');
    case 'upgrade_training_level': return d('treino', 'Subir o nível de treino', 'Métodos e progressões mais avançados no plano.');
    case 'create_race_preparation': return d('cardio', `Preparação para ${a.raceName ?? 'a prova'}`, a.raceDate ? `Data: ${a.raceDate.split('-').reverse().join('/')}.` : '');
    case 'adjust_running_goal': return d('cardio', 'Ajustar a meta de corrida', a.goalText ?? '');
    case 'set_cardio_recommendation': return d('calendário', 'Mudar o cardio recomendado no calendário', [a.cardioType, a.cardioDurationMin ? `${a.cardioDurationMin} min` : '', a.cardioIntensity].filter(Boolean).join(' · '));
    case 'remove_cardio_recommendation': return d('calendário', 'Remover o cardio recomendado do calendário');
    case 'soft_delete_cardio_session': return d('cardio', 'Mover uma atividade de cardio para a lixeira', 'Pode ser restaurada depois.');
    case 'restore_cardio_session': return d('cardio', 'Restaurar uma atividade de cardio da lixeira');
    case 'permanently_delete_cardio_session': return d('cardio', 'Excluir definitivamente uma atividade de cardio', 'Não dá para desfazer.');
    case 'add_physical_condition': return d('saúde', `Registrar condição: ${a.conditionTitle ?? REGION_PT[a.bodyRegion ?? ''] ?? 'nova condição'}`, [REGION_PT[a.bodyRegion ?? ''], SIDE_PT[a.side ?? ''], a.restrictedMovements?.length ? `evitar: ${a.restrictedMovements.join(', ')}` : ''].filter(Boolean).join(' · ') + '. O gerador de treino passa a respeitar.');
    case 'update_physical_condition': return d('saúde', 'Atualizar uma condição física', a.conditionStatus ? `Novo status: ${a.conditionStatus}.` : '');
    case 'remove_physical_condition': return d('saúde', 'Remover uma condição física', 'As restrições dela deixam de valer no treino.');
    case 'start_training_block': {
      const PH: Record<string, string> = { base: 'Base', volume: 'Acúmulo de volume', intensificacao: 'Intensificação', deload: 'Deload' };
      return d('treino', `Iniciar bloco de ${PH[a.blockPhase ?? 'volume'] ?? a.blockPhase}`,
        `${a.blockWeeks ?? 4} semana(s)${a.blockFocusMuscles?.length ? `, foco em ${a.blockFocusMuscles.join(', ')}` : ''}. Muda o alvo de volume e o RIR mínimo das próximas gerações e prescrições.`);
    }
    // Fase 4 — calendário esportivo unificado (rótulos do catálogo; nunca km nem séries)
    case 'log_activity': return d('calendário', `Registrar ${labelOf(a.modalityId) || 'atividade'} realizada`, [a.startAt ? `em ${fmtWhen(a.startAt)}` : '', a.durationMin ? `${a.durationMin} min` : '', a.rpe ? `RPE ${a.rpe}` : 'sem RPE (carga estimada só pela duração)', a.sessionType ?? ''].filter(Boolean).join(' · ') + '. Entra em carga, fadiga e energia; não altera metas nem séries.');
    case 'schedule_activity': return d('calendário', `Agendar ${a.customName ?? labelOf(a.modalityId) ?? 'atividade'}`, [a.startAt ? fmtWhen(a.startAt) : '', a.plannedDurationMin ? `${a.plannedDurationMin} min` : '', a.priority ? PRIORITY_PT[a.priority] ?? a.priority : '', a.recurrence?.rrule ? `repete (${a.recurrence.rrule})` : ''].filter(Boolean).join(' · ') + '. Planejada nunca conta como realizada.');
    case 'update_planned_activity': return d('calendário', 'Alterar uma atividade agendada', `${SCOPE_PT[a.scope ?? 'this']}${a.patch ? ` · ${Object.keys(a.patch).join(', ')}` : ''}. Ocorrências já realizadas não mudam.`);
    case 'cancel_planned_activity': return d('calendário', 'Cancelar uma atividade agendada', `${SCOPE_PT[a.scope ?? 'this']}. Fica no histórico como cancelada; nunca conta como realizada.`);
    case 'reclassify_activity': return d('cardio', `Reclassificar atividade como ${labelOf(a.modalityId) || '—'}`, (a.sessionType ? `tipo de sessão ${a.sessionType}. ` : '') + 'Confirma a modalidade e grava a preferência para este relógio.');
    case 'link_activities': return d('calendário', 'Associar planejado e realizado', 'Vira uma só atividade, contada uma vez.');
    case 'unlink_activities': return d('calendário', 'Separar planejado e realizado', 'A planejada volta a aguardar; a realizada continua no histórico.');
    // UX Onda 6 · CO-07 — prévias: "Registrar peso 85,0 kg · hoje 14:10" e "Meta de calorias: 1.964 → 2.200 kcal · proteína mantida em 160 g"
    case 'log_weight': {
      const kg = Number(a.weightKg);
      const when = a.measuredAt ? new Date(a.measuredAt) : null;
      const isToday = !when || new Date().toDateString() === when.toDateString();
      const whenTxt = when && !Number.isNaN(when.getTime()) ? `${isToday ? 'hoje' : fmtWhen(when.toISOString()).slice(0, 5)} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` : 'agora';
      return d('corpo', `Registrar peso ${Number.isFinite(kg) ? kg.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—'} kg`, `${whenTxt}${a.bodyFatPct != null ? ` · gordura ${a.bodyFatPct}%` : ''}. Entra na mesma leitura de peso de Início, Nutrição e Evolução.`);
    }
    case 'adjust_nutrition_target': {
      const kcalTxt = (v: number | null | undefined) => v == null ? '—' : Math.round(v).toLocaleString('pt-BR');
      const parts: string[] = [];
      if (a.calorieTarget != null) parts.push(`Meta de calorias: ${kcalTxt(pctx.currentKcal)} → ${kcalTxt(a.calorieTarget)} kcal`);
      if (a.proteinG != null) parts.push(`proteína ${pctx.currentProteinG != null && Math.round(pctx.currentProteinG) === Math.round(a.proteinG) ? `mantida em ${Math.round(a.proteinG)} g` : `${pctx.currentProteinG != null ? `${Math.round(pctx.currentProteinG)} → ` : ''}${Math.round(a.proteinG)} g`}`);
      else if (a.calorieTarget != null && pctx.currentProteinG != null) parts.push(`proteína mantida em ${Math.round(pctx.currentProteinG)} g`);
      const title = a.calorieTarget != null ? parts.shift()! : (a.proteinG != null ? `Meta de proteína: ${pctx.currentProteinG != null ? `${Math.round(pctx.currentProteinG)} → ` : ''}${Math.round(a.proteinG)} g` : 'Ajustar meta de nutrição');
      if (a.proteinG != null && a.calorieTarget == null) parts.length = 0;
      let warn = '';
      if (a.calorieTarget != null && pctx.safeRange) {
        if (a.calorieTarget < pctx.safeRange.minKcal) warn = ` ⚠ Abaixo do piso seguro do motor (${kcalTxt(pctx.safeRange.minKcal)} kcal).`;
        else if (a.calorieTarget > pctx.safeRange.maxKcal) warn = ` ⚠ Acima do teto do motor (${kcalTxt(pctx.safeRange.maxKcal)} kcal).`;
      }
      return d('nutrição', title, `${parts.join(' · ')}${parts.length ? '. ' : ''}Fica registrada como definida por você via Coach; o cálculo automático não sobrescreve.${warn}`);
    }
    case 'set_training_restriction': return d('saúde', 'Adicionar restrição de treino', a.restrictedMovements?.join(', ') ?? '');
    case 'remove_training_restriction': return d('saúde', 'Remover restrição de treino', a.restrictedMovements?.join(', ') ?? '');
    default: return d('treino', 'Ação do Coach');
  }
}

/** Valida o formato recebido do cliente antes de aplicar (tipo conhecido, objeto simples). */
export function sanitizeActions(input: unknown, max = 10): WorkoutAction[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((a): a is WorkoutAction => !!a && typeof a === 'object' && ALL_ACTION_TYPES.includes((a as WorkoutAction).type))
    .slice(0, max);
}
