# 12 — Integração com cardio

## 1. Separar o que hoje está misturado

| Conceito | Hoje | Proposta |
|---|---|---|
| Estímulo cardiovascular semanal | km (`computeCardioLoad`) | `weeklyLoad.dims.cardiovascular` (au) + minutos em zona (Z2+/Z4+) de **qualquer** modalidade com FC |
| Treinamento aeróbico estruturado | `schedule_config.cardio` (Z2/HIIT) | continua; passa a ser `planned_activities` geradas pelo motor (`created_by='generator'`), visíveis no calendário unificado |
| Condicionamento específico | não modelado | perfil do esporte do atleta (`athlete_sport`) define o que é "específico" |
| Meta de corrida/distância | `cardioGoalKm` fixo 20 (contexto) / `goal_km` | só para quem tem objetivo de corrida (`endurance` no vocabulário de objetivo, `target_race_date`) |
| Meta de minutos ativos / intensidade | não existe | `cardioGoal = { kind: 'minutes_zone2' | 'sessions' | 'km' | 'race', value }` escolhido pelo objetivo |

## 2. Regras

1. **Boxe não vira km** (BLOCO 17/39). Contribui para `cardiovascular` e `minutes_zone2+`, zero para `km`.
2. **Especificidade preservada**: objetivo "10 km em 55 min" exige corrida; natação/boxe reduzem a **recomendação de cardio complementar** (Z2 genérico), nunca a sessão-chave de corrida.
3. **Prescrição complementar ajustada**: se `cardiovascular` semanal ≥ 60 au-eq por outras modalidades, `set_cardio_recommendation` do gerador cai para "não precisa de cardio adicional esta semana" ou reduz frequência — com confirmação (é mudança de plano).
4. `computeCardioScore`/`cardioState` no Athlete 360: score de **estímulo cardiovascular** (minutos em zona + sessões) para não-corredores; para corredores mantém km + score atual.
5. `analyzeRunPerformance`, zonas, pace: só corrida (certo como está).
6. Segurança: `cardio-safety-planner` recebe o catálogo inteiro; `jointImpact` do perfil × condição física (joelho/tornozelo/pé) → `restricted/caution` para lutas de chute, funcional com salto, corda, futebol; `grip`/punho × condição de punho/cotovelo → BJJ/escalada em `caution`. O motor já existe; muda a lista de modalidades e passa a usar dimensões em vez de termos.

## 3. Invariantes

- Σ km da semana ignora modalidades sem distância.
- Atleta com objetivo de corrida e 3 lutas/semana: sessão-chave de corrida permanece prescrita; cardio Z2 genérico reduz.
- Atleta sem objetivo de corrida: nenhuma meta em km aparece na UI/Coach.

## Implementado na Fase 2 (2026-12-02)

athlete-360.cardioState.stimulus (au por família, ACWR interno); planActivitySafety para o catálogo inteiro; meta em km no contexto do Coach só para objetivo de corrida (F16). Metas por tipo (minutes_zone2/sessions) ficam para a Fase 3 com o calendário.
