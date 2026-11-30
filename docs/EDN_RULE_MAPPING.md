# EDN — Mapeamento Regra → Código

| Regra (id) | Categoria | Status | Onde é aplicada |
|---|---|---|---|
| set.warmup / set.feeder | set_type | partial/pending | `set-type-engine.computeEffectiveStimulus` (não contam efetivo); `methodology-validator` |
| set.top / set.backoff | set_type | pending | `set-type-engine` (efetivas, sem dupla contagem) |
| rir.beginner_safety | rir_rpe | partial | `rir-rpe-engine.safeTargetRir` |
| rir.estimated_vs_reported | rir_rpe | verified | `rir-rpe-engine.resolveRir` |
| rir.no_hr_inference | rir_rpe | verified | (negativa; nenhum motor infere RIR por FC) |
| rest.contextual_not_fixed | rest | verified | `adaptive-rest-engine.prescribeRest` |
| rest.compound_heavy / isolation_light | rest | pending | `adaptive-rest-engine.baseRange` |
| rest.effort_increases_rest | rest | partial | `adaptive-rest-engine` (RIR realizado < planejado) |
| rest.preserve_next_effective | rest | pending | `adaptive-rest-engine` (feeder→efetiva) |
| rest.not_cut_for_time | rest | verified | `adaptive-rest-engine` (pisos de segurança) |

Regras ainda **sem implementação dedicada** (pendentes de ondas seguintes): progression-rules, volume-rules, fatigue-rules, exercise-rules, periodization-rules — arquivos previstos mas não criados nesta onda (ver KNOWN_LIMITATIONS).
