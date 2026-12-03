# 17 — Coach IA multiesportivo

## 1. Contexto canônico novo: `[ATIVIDADES]`

Montado em `athlete-context.ts` a partir de `v_unified_activities` + recorrências (14 dias para trás, 7 para frente), com os números dos motores:

```
[ATIVIDADES] (14d) · carga interna 1.240 au (ACWR 1,1) · por família: luta 540 · força 480 · cardio 220
- 01/12 seg 19:05 · Jiu-Jitsu (rola, 6 rounds) · 62 min · RPE 8 · FC méd 148 · pegada 90 · importado (Zepp) ✓reconciliado com "BJJ seg"
- 02/12 ter 07:10 · Musculação A (peito/tríceps) · 58 min · 14 séries efetivas
- 03/12 qua · Funcional (planejado 19:00, 60 min, fixo) — próxima ocorrência
FADIGA HOJE: pegada 61 · superiores 44 · inferiores 22 · sistêmica 38 (decaimento sp-1)
CONFLITOS: qui funcional 19h × sex perna pesada 07h (<12 h, lower 70) — risco moderado
```

Regras do prompt: números só daqui; "não sei" quando faltar; nunca converter em km ou séries. Substitui o `[CÁRDIO]` em km para não-corredores (corredores mantêm os dois).

## 2. Agentes

- `performance` deixa de ser "Endurance Coach" e vira **Coach de atividades e condicionamento**: gatilhos ganham natação, bike, boxe, luta, jiu, funcional, crossfit, futebol, tênis, "aula", "rola", "sparring", "rounds". O conhecimento específico de corrida permanece como seção.
- `treinador` e `recovery` recebem `[ATIVIDADES]` e `FADIGA HOJE` para responder "posso treinar perna depois do futebol?".
- `nutricionista` recebe gasto planejado × registrado × estimado da semana.

## 3. As oito perguntas do pedido — fonte determinística de cada resposta

| Pergunta | Motor consultado | Ação possível |
|---|---|---|
| Posso fazer musculação depois do funcional? | `fatigueByRegion` do dia + `concurrent` (mesmo dia) + pré-treino | `adjust_volume` / nenhuma |
| Meu Jiu-Jitsu está interferindo na recuperação? | `weeklyLoad.byFamily`, `acwrInternal`, `recovery.factors`, tendência de desempenho | `start_training_block(deload)` |
| Preciso de cardio adicional se já pratiquei boxe? | `12`: cardiovascular semanal vs meta por tipo | `set/remove_cardio_recommendation` |
| Como organizar musculação, natação e corrida? | `proposeConcurrentSchedule` com âncoras fixas | `reschedule_workouts` + `schedule_activity` |
| Funcional ter/qui está alinhado à hipertrofia? | `externalDemand` vs prioridade muscular, `interference` | `adjust_volume`, `increase_muscle_volume` |
| Alimentação adequada à demanda semanal? | `11`: consolidado × ingestão × ritmo de peso | `set_goal` nutricional (já existe) |
| Ajustar perna depois de atividade intensa? | pré-treino + `fatigueByRegion.lower` | `adjust_volume` (dia) |
| Reorganizar a semana após atividade não planejada? | `16` (não planejada registrada) + `proposeConcurrentSchedule` | `reschedule_workouts` |

## 4. Ações novas (todas pelo portão `needsConfirmation`)

| type | payload | efeito |
|---|---|---|
| `log_activity` | `modalityId, startAt, durationMin, rpe?, sessionType?, specificMetrics?, notes?` | cria realizada manual + reconcilia |
| `schedule_activity` | `modalityId, startAt, plannedDurationMin, priority, flexibility, recurrence?` | cria planejada/série |
| `update_planned_activity` | `plannedId, scope: this\|following\|all, patch` | edita conforme `15 §4` |
| `cancel_planned_activity` | `plannedId, scope` | override/cancel |
| `reclassify_activity` | `activityId, modalityId, sessionType?` | confirma modalidade, grava preferência |
| `link_activities` / `unlink_activities` | `activityId, otherId` | mesclar/separar fontes |

Mensagens de resultado em PT-BR direto, dizendo o que mudou e o que **não** mudou ("registrei o boxe; não alterei sua meta de calorias — proponho revisão na semana").

## 5. O que a IA nunca faz

Calcular carga, fadiga, kcal ou recuperação; decidir reconciliação ambígua; reagendar atividade fixa; aplicar sem confirmação (exceto `remember` não-físico). Tudo isso já é regra do portão existente — só se estende às ações novas (teste `test:coach-actions` passa a contar 32 tipos).

## Implementado na Fase 4 (2026-12-02)

`src/lib/sports/coach-context.ts:formatActivitiesBlock` monta o bloco (números só dos motores; `blockNumbersTraceable` é o teste de string da invariante 12). Ações em `workout-action-types.ts`/`coach-action-preview.ts`/`workout-actions.ts` (33 tipos: as 6 da tabela acima mais `unlink_activities` separado). Agente `performance` = Coach de atividades e condicionamento (`src/lib/ai-coach/agents.ts`). O bloco ainda não lista ocorrências planejadas futuras ("próxima ocorrência") nem CONFLITOS do motor concorrente — o campo existe em `ActivitiesContext.conflicts` e fica para quando o contexto do Coach ler a janela do calendário.

