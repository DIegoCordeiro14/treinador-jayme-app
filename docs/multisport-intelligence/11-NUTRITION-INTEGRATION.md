# 11 — Integração com nutrição

## 1. Modelo energético hoje (auditado)

`nutrition-input.ts` monta `cardioNetKcalWeek` com `weeklyCardioNetKcal` (prioridade: calorias do wearable → FC (Keytel) → MET → distância; desconta basal da janela) sobre `cardio_sessions` dos últimos 7 dias com `normalizeModality(type)` (7 valores). `wearable_metrics.calories_kcal` (diário) **não** entra no TDEE hoje — bom, mas também não é usado para calibrar. Força (`weeklyVolumeKg`/`sessionsLast7`) entra no fator de atividade.

Lacunas: lutas/funcional → `other` (MET genérico 7); `energy_kind` não é registrado (não se sabe se a kcal do relógio é ativa ou total — Fitbit/Samsung mandam total); atividades planejadas não existem, logo não há previsão de demanda.

## 2. Quatro tipos de gasto (BLOCO 16)

| Tipo | Fonte | Entra onde |
|---|---|---|
| **Planejado** | `planned_activities` + perfil (MET × duração prevista × intensidade prevista) | previsão da semana ("quinta você tem funcional — dia de carbo mais alto"), `dayTypes` do autopilot; **nunca** no TDEE realizado |
| **Registrado** | `calories_active_kcal` medida (relógio, `energy_kind=measured_active`) ou total menos basal da janela | TDEE da semana (como hoje) |
| **Estimado** | sem calorias medidas: FC (Keytel) → MET por `modality_id` × `sessionType` → duração | TDEE, rotulado `estimated`; confiança menor; aparece na tela com "estimado" |
| **Consolidado** | o que o motor usou por dia depois de escolher a fonte | base da calibração (`nutrition/calibration`) e do diagnóstico |

Regra de escolha por dia: se há `wearable_metrics.calories_kcal` do dia com `energy_kind=measured_total` **e** cobertura de sessões ≥ 80 % → usa o total diário (sessões não somam); senão TMB × fator + Σ sessões líquidas. Nunca os dois. A decisão fica em `nutrition_daily_cycle.energySource` para auditoria.

## 3. Nada de "comer o que o relógio disse"

- Calorias de sessão não mudam a meta do dia automaticamente. Entram no TDEE **semanal** (média), passam pela banda morta/intervalo mínimo (`nutrition-target-stability`) e viram **proposta** (NU-04/05).
- Atleta em corte com +600 kcal de boxe: a resposta é "gasto semanal subiu X; se o ritmo de perda passar de 1 %/semana, proponho +150 kcal" — não "+600 kcal hoje".
- `assessEnergyLoad` (IN-01) recebe `weeklyLoad.internal` e `plannedThisWeek` para avisar carga total alta antes de a semana acontecer.

## 4. Recomendações por modalidade (sem inventar números)

`dayTypes`/`fueling` ganham contexto: sessões longas (> 75 min) ou de alta demanda metabólica (perfil `metabolic ≥ 60`) marcam o dia como `high`; lutas em jejum e natação longa geram nota de carboidrato peri-treino; **valores** continuam vindo do motor (não do perfil).

## 5. Invariantes

- Um dia nunca soma sessão + total diário do relógio.
- Atividade planejada nunca altera `tdeeKcal` realizado.
- Kcal estimada por MET sempre com `energyKind='estimated_met'` e nota.
- Dedup de fontes (`08`) acontece **antes** do cálculo energético.

## Implementado na Fase 2 (2026-12-02)

normalizeModality(type, modality_id); metFromProfile; kcal total do relógio desconta a basal; pickWeeklyEnergySources (dia = relógio OU sessões; energySources na entrada do autopilot). Gasto planejado depende de planned_activities (Fase 3).
