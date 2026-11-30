# Coach EDN V9 — Baseline de testes (Bloco 04)

Data: 30/11/2026 · Windows 11, Node local · comando: cada `npm run -s test:*` em sequência (reproduzível suíte a suíte).

**Resultado: 102/102 suítes passando** (1 falhava só por glob `*.ts` no Windows — `test:athlete-data`, corrigido; após a correção: 15/15).

Gates complementares: `npx tsc --noEmit` limpo · `npm run build` OK (com variáveis Supabase fictícias) · `next lint` **quebrado por configuração** (P2-08) · jest: 1 arquivo (`src/lib/edn/__tests__/progression.test.ts`).

| Suíte | Resultado | s |
|---|---|---|
| `test:nutrition` |  24 passaram, 0 falharam == / == RESULTADO: 30 passaram, 0 falharam == | 3 |
| `test:cardio` | == RESULTADO: 23 passaram, 0 falharam == | 3.6 |
| `test:athlete` | == RESULTADO: 10 passaram, 0 falharam == | 3 |
| `test:v81` | == RESULTADO: 18 passaram, 0 falharam == | 4.4 |
| `test:weight` | == RESULTADO: 7 passaram, 0 falharam == | 3 |
| `test:v8vol` | == RESULTADO: 9 passaram, 0 falharam == | 5.4 |
| `test:alerts` | == RESULTADO: 7 passaram, 0 falharam == | 3.3 |
| `test:router` | == RESULTADO: 6 passaram, 0 falharam == | 3.9 |
| `test:cardioprog` | == RESULTADO: 9 passaram, 0 falharam == | 3.3 |
| `test:load` | == RESULTADO: 20 passaram, 0 falharam == | 3.3 |
| `test:aos` | == RESULTADO: 16 passaram, 0 falharam == | 2.7 |
| `test:aos-extras` | == RESULTADO: 13 passaram, 0 falharam == | 2.6 |
| `test:state` | == RESULTADO: 8 passaram, 0 falharam == | 2.5 |
| `test:memory` | R/deload → failed estagnação / == RESULTADO: 7 passaram, 0 falharam == | 2.8 |
| `test:fingerprint` | == RESULTADO: 10 passaram, 0 falharam == | 2.5 |
| `test:import` | == RESULTADO: 12 passaram, 0 falharam == | 2.3 |
| `test:addset` | == RESULTADO: 9 passaram, 0 falharam == | 2.5 |
| `test:reps` | == RESULTADO: 14 passaram, 0 falharam == | 2.4 |
| `test:setprog` | == RESULTADO: 8 passaram, 0 falharam == | 3.6 |
| `test:evolution` | evolution-suite (integração): 5 passaram, 0 falharam | 2.7 |
| `test:physio` | TODOS OS TESTES PASSARAM | 2.3 |
| `test:sporttypes` | TODOS OS TESTES PASSARAM | 2.8 |
| `test:healthbridge` | ok: estado error / TODOS OS TESTES PASSARAM | 2.5 |
| `test:deload` | TODOS OS TESTES PASSARAM | 2.8 |
| `test:adaptive` | TODOS OS TESTES PASSARAM | 3.4 |
| `test:gpsaudit` | TODOS OS TESTES PASSARAM | 3.2 |
| `test:feedback` | TODOS OS TESTES PASSARAM | 3.1 |
| `test:improve` | TODOS OS TESTES PASSARAM | 2.6 |
| `test:qasim` | E QA: TODAS AS VERIFICAÇÕES PASSARAM (assumindo dados reais do device) | 3.1 |
| `test:safety` | TODOS OS TESTES PASSARAM | 3.1 |
| `test:state2` | TODOS OS TESTES PASSARAM | 3.5 |
| `test:alertsev` | TODOS OS TESTES PASSARAM | 3.6 |
| `test:declog` | TODOS OS TESTES PASSARAM | 3.4 |
| `test:twin` | TODOS OS TESTES PASSARAM | 3.2 |
| `test:v9` | TODOS OS TESTES PASSARAM | 3 |
| `test:nutricalc` | TODOS OS TESTES PASSARAM | 3 |
| `test:snapshot` | athlete-training-snapshot: 15 passaram, 0 falharam | 2.9 |
| `test:exhist` | exercise-history + rotation: 20 passaram, 0 falharam | 2.6 |
| `test:volume2` | muscle-volume-intelligence: 13 passaram, 0 falharam | 2.7 |
| `test:split` | split+suitability+stagnation: 19 passaram, 0 falharam | 2.8 |
| `test:respq` | response+quality+preview: 21 passaram, 0 falharam | 2.8 |
| `test:workout-generation` | workout-generation (v2, 10 cenários): 18 passaram, 0 falharam | 2.9 |
| `test:bodyunifier` | body-metrics-unifier: 15 passaram, 0 falharam | 2.9 |
| `test:evosignal` | evolution-signal: 9 passaram, 0 falharam | 2.3 |
| `test:recomp` | recomp+plateau: 11 passaram, 0 falharam | 2.4 |
| `test:goalprog` | goal-progress: 13 passaram, 0 falharam | 3 |
| `test:evointel` | evolution-intelligence + before/after: 18 passaram, 0 falharam | 3.1 |
| `test:muscledev` | muscle-dev + matrix: 14 passaram, 0 falharam | 2.3 |
| `test:recdec` | recovery + decision: 12 passaram, 0 falharam | 3.4 |
| `test:timeline` | timeline + report: 14 passaram, 0 falharam | 3.2 |
| `test:correlation` | correlation: 9 passaram, 0 falharam | 3.3 |
| `test:scenarios` | scenarios + simulation: 14 passaram, 0 falharam | 3.2 |
| `test:evomemory` | evolution-memory: 11 passaram, 0 falharam | 3.3 |
| `test:priority` | priority-allocation: 13 passaram, 0 falharam | 2.9 |
| `test:budget` | priority-budget: 10 passaram, 0 falharam | 2.3 |
| `test:effective-volume` | effective-volume + balance: 11 passaram, 0 falharam | 2.5 |
| `test:balance` | effective-volume + balance: 11 passaram, 0 falharam | 0.9 |
| `test:role` | role + movement: 12 passaram, 0 falharam | 3 |
| `test:fatigue` | fatigue-state: 10 passaram, 0 falharam | 3.1 |
| `test:specialization` | specialization + priority-response: 13 passaram, 0 falharam | 2.3 |
| `test:changebudget` | change-budget + equilibrium: 10 passaram, 0 falharam | 2.5 |
| `test:validator` | complexity + validator: 9 passaram, 0 falharam | 2.3 |
| `test:planresponse` | adherence + plan-response: 9 passaram, 0 falharam | 2.4 |
| `test:orchestrator` | orchestrator-v3: 11 passaram, 0 falharam | 3.1 |
| `test:postprocess` | plan-postprocess: 8 passaram, 0 falharam | 2.4 |
| `test:respderiv` | response-derivation: 9 passaram, 0 falharam | 2.6 |
| `test:explanation` | generation-explanation: 13 passaram, 0 falharam | 3 |
| `test:nutgoalmap` | nutrition-goal-map: 37 passaram, 0 falharam | 3 |
| `test:nutdecision` | nutrition-decision: 16 passaram, 0 falharam | 3.3 |
| `test:nutadherence` | nutrition-adherence: 12 passaram, 0 falharam | 2.7 |
| `test:nutconfidence` | nutrition-confidence: 11 passaram, 0 falharam | 2.8 |
| `test:adaptiveenergy` | adaptive-energy: 9 passaram, 0 falharam | 2.7 |
| `test:calibration` | calibration + demand: 15 passaram, 0 falharam | 2.8 |
| `test:fueling` | fueling + behavior: 15 passaram, 0 falharam | 2.6 |
| `test:nutsim` | simulation + nutrition-state: 12 passaram, 0 falharam | 2.8 |
| `test:nutrition-os` | ncy: 9 passaram, 0 falharam / condition-adjust: 7 passaram, 0 falharam | 26.6 |
| `test:foodconsistency` | food-consistency: 9 passaram, 0 falharam | 2.7 |
| `test:nutcondition` | condition-adjust: 7 passaram, 0 falharam | 2.2 |
| `test:cardioplan` | cardio-plan-engine: 16 passaram, 0 falharam | 2.8 |
| `test:cardiodiag` | cardio-diagnosis: 12 passaram, 0 falharam | 2.6 |
| `test:cardiohr` | hr-outlier + zones: 15 passaram, 0 falharam | 2.5 |
| `test:gpscore` | gps-core: 12 passaram, 0 falharam | 2.6 |
| `test:cardioenergy` | cardio-energy: 9 passaram, 0 falharam | 2.9 |
| `test:cardioresp` | cardio-response-profile: 9 passaram, 0 falharam | 2.5 |
| `test:cardioadh` | adherence + forecast: 13 passaram, 0 falharam | 2.5 |
| `test:concurrent` | impact + concurrent: 14 passaram, 0 falharam | 2.3 |
| `test:sportsafety` | sport + safety: 15 passaram, 0 falharam | 2.4 |
| `test:cardio-os` | fety: 15 passaram, 0 falharam / fatigue-state: 10 passaram, 0 falharam | 24.7 |
| `test:canonicalbody` | canonical-body-state: 13 passaram, 0 falharam | 2.7 |
| `test:aosnba` | aos-facts + next-best-action: 17 passaram, 0 falharam | 2.4 |
| `test:datahealth` | data-health: 10 passaram, 0 falharam | 2.4 |
| `test:athlete-data` | 15 passaram, 0 falharam (após correção do glob) | 2.4 |
| `test:athlete-timeline` | 6 passaram, 0 falharam | 3 |
| `test:metric-catalog` | 14 passaram, 0 falharam | 2.5 |
| `test:data-resolution` | 11 passaram, 0 falharam | 2.5 |
| `test:metrics-collector` | 9 passaram, 0 falharam | 2.7 |
| `test:current-snapshot` | 10 passaram, 0 falharam | 2.6 |
| `test:data-quality` | 9 passaram, 0 falharam | 2.5 |
| `test:cardio-reco` | 6 passaram, 0 falharam | 2.3 |
| `test:v9-rest` | 18 passaram, 0 falharam | 2.5 |
| `test:v9-prog-safety` | 13 passaram, 0 falharam | 2.3 |
| `test:v9-rest-session` | 26 passaram, 0 falharam | 2.5 |

Não coberto (exige dispositivo/integração): Health Connect real, timer em background, OTA, GPS real, E2E por perfil sintético.
