# EDN — Auditoria de Conformidade Metodológica (V9)

Matriz motor × regra × conformidade. Classificações: COMPLIANT / PARTIALLY_COMPLIANT / NON_COMPLIANT / NOT_VERIFIABLE / NOT_APPLICABLE.

> **Aviso:** como as fontes oficiais da EDN estão inacessíveis (ver EDN_SOURCE_REGISTRY), a conformidade é medida contra **heurísticas conservadoras documentadas**, não contra parâmetros EDN confirmados. Nada aqui declara conformidade EDN integral.

| Motor | Função | Regra aplicada | Conformidade | Divergência | Correção |
|---|---|---|---|---|---|
| `rest-timer` (comp.) | Descanso entre séries | Antes: fixo por exercício | **NON_COMPLIANT** → corrigido no motor | Descanso não contextual | Novo `adaptive-rest-engine` (contextual por série) — **falta religar o componente** |
| `adaptive-rest-engine` (novo) | Prescrição de descanso | REST_RULES (heurística) | **PARTIALLY_COMPLIANT** | Faixas numéricas pendentes de validação EDN | Validar faixas quando o curso estiver disponível |
| `set-progression-engine` | Progressão por série | Dupla progressão | **PARTIALLY_COMPLIANT** | RIR realizado nem sempre realimenta | Integrar `rir-rpe-engine` + double-progression condicionada |
| `muscle-volume-intelligence` | Volume efetivo | Contagem de séries | **PARTIALLY_COMPLIANT** | Warm-up/feeder podiam contar | Novo `set-type-engine` separa efetivo/preparatório/indireto |
| `workout-generation-orchestrator-v3` | Geração | 31 blocos | **PARTIALLY_COMPLIANT** | Falta validação metodológica determinística final | `methodology-validator` (novo) + Workout Gen V4 (pendente) |
| `physical-condition-engine` | Segurança | Gate | **PARTIALLY_COMPLIANT** | Gate não universal em todas as ações | Universalizar (Bloco 40 — pendente) |
| `nutrition-autopilot` | Nutrição | Peso canônico | **COMPLIANT** (fonte única) | — | — |
| `goal.ts` | Objetivo oficial | `profiles.main_goal` | **COMPLIANT** | — | — |
| `rir-rpe-engine` (novo) | RIR/RPE | Fonte única | **COMPLIANT** (contrato) | Faixas-alvo EDN pendentes | Validar com curso |

**Prioridades auditadas (Bloco 03):** Workout Generation, Load Intelligence, Set Progression, Muscle Volume, Exercise Selection/Order, Session Fatigue, Deload, Recovery, Rest Timer, Workout Complexity, Periodization, Adaptive Session, Nutrition Training Demand, Concurrent Training → ver mapeamento em EDN_RULE_MAPPING.

**Conclusão:** NÃO há conformidade metodológica integral declarada — há regras essenciais (descanso, RIR, periodização, deload) ainda sem fonte EDN verificada. Status geral: **PARTIALLY_COMPLIANT com parâmetros pendentes**.
