# 06 — Auditoria do Descanso Adaptativo (Rest Timer)

Commit auditado: `afdae17` (main). Nenhum arquivo de `src/`, `supabase/` ou banco foi alterado.
Lacunas detalhadas: `docs/methodology-audit/_parts/gaps-rest.csv` (RS-01 a RS-24).
Testes: `scripts/methodology-audit/rest/rest-scenarios.ts` · saída real: `scripts/methodology-audit/rest/rest-scenarios.output.txt`.

## 1. Fontes e classificação

| Fonte | O que diz sobre descanso | Classe |
|---|---|---|
| Fonte secundária (skill "treinador-jayme", sem aula/timestamp) | Progressão de densidade (menos descanso) é **última opção** e pode prejudicar a performance por fadiga; rest-pause = falha → pausa **10–20 s** → mais reps com a mesma carga; drop set = redução de carga **sem descanso** | JAYME_INFERRED (fonte secundária, a confirmar) |
| Curso EDN / Instagram | Inacessíveis nesta sessão | — |
| Schoenfeld et al., 2016 (J Strength Cond Res; ensaio randomizado, homens treinados, 8 semanas) | 3 min entre séries gerou ganhos maiores de força e de alguns marcadores de hipertrofia que 1 min | SCIENTIFIC_COMPLEMENT |
| Grgic et al., 2017 (Eur J Sport Sci; revisão sistemática) | Descansos mais longos (> 60 s) parecem favorecer hipertrofia em treinados; evidência limitada para conclusões definitivas | SCIENTIFIC_COMPLEMENT |
| de Salles et al., 2009 (Sports Med; revisão) | Descansos de 3–5 min preservam melhor as repetições em séries múltiplas com carga alta | SCIENTIFIC_COMPLEMENT |
| Singer et al., 2024 (meta-análise bayesiana, Front Sports Act Living) | Pequena vantagem de > 60 s para hipertrofia; pouca diferença acima de ~90 s | SCIENTIFIC_COMPLEMENT — **referência a confirmar** (números e autoria) |
| `REST_RULES` (`src/lib/edn-methodology/rest-rules.ts`) e todos os números do motor | Faixas e incrementos criados para virar algoritmo | EDN_ENGINEERING |

Nenhuma regra de descanso do app tem origem JAYME_EXPLICIT verificável.

## 2. Mapa do fluxo real (quem decide x quem só exibe)

| Peça | Papel | Status |
|---|---|---|
| `adaptive-rest-engine.prescribeRest` | Calcula `recommendedSeconds` | **Decide** (chamado pela execução) |
| `session-rest-integration.prescribeSessionRest` | Monta entradas a partir da tela (tipo, RIR, reps, fadiga = séries efetivas/24, histórico) | **Decide** |
| `rest-response-profile.learnRestPreference` | Aprendizado individual | **Decide** (só a partir de 4 pares comparáveis) |
| `rest-history-repo` + tabela `rest_prescription_history` (migração `20261130_v9_...sql:14`) | Persiste pares descanso → próxima série; RLS só select/insert do dono | Usado (gravado ao finalizar, com fila offline) |
| `rest-timer.tsx` | Contagem por timestamp absoluto, −15 s/+30 s, pular, notificação em 2º plano | Usado; **ajuste não é evento próprio** |
| `executar/page.tsx:562` | Sem timer após aquecimento; `ex.rest_seconds` só como fallback no `catch` | Usado |
| `workout_exercises.rest_seconds` (plano, IA, `workout-intelligence-engine`, `upgrade_training_level`) | Exibido na tela do plano (`treinos/[id]/page.tsx:504`) | **Só exibido** — ignorado na execução |
| `specialization.ts`, `workout-builder.ts`, `progression.densityProgression`, `hooks/useWorkoutSession.ts`, `additional-set-engine.suggested.restSeconds` | Tabelas de descanso próprias | **Código morto / não usado** |

## 3. Requisitos verificados (denominador: 23)

| # | Requisito | Situação | Evidência |
|---|---|---|---|
| R1 | Tipo da série anterior | Parcial | Só separa aquecimento/feeder do resto; top = working = back-off com o mesmo RIR (C2b: 215 s = 215 s) |
| R2 | Tipo da série seguinte | **Incorreto** | `isEffective` só adiciona texto (`adaptive-rest-engine.ts:94-101`); feeder→top = feeder→feeder = 88 s (C3a). `max(mid,60)` nunca atua (mid do feeder ≥ 68) |
| R3 | RIR realizado x planejado | Parcial | Só aumenta; RIR acima do plano não reduz (C5). Tela pré-preenche `rir = plannedRir` (`page.tsx:123,284`) — sem edição, falha real = 215 s vs 300 s (C17) |
| R4 | Proximidade da falha | Parcial | +25 s só se RIR ≤ 0; RIR 0 com plano 1 soma +45 e +25 (dupla contagem, C1); RIR 1 sem ajuste |
| R5 | Faixa de reps | Ausente | `reps` entra e não é usado: 3 reps = 20 reps = 215 s (C6) |
| R6 | Carga relativa | Ausente | `load` não é usado (C6) |
| R7 | Multi x mono | Implementado-validado | Agachamento 215 s x rosca 90 s (C1/C5) |
| R8 | Demanda sistêmica/cardiovascular | Parcial | `systemicDemand` só pesa quando o exercício não é composto; agachamento = remada com mesma dificuldade (C7: 195 s); leg press = remada; FC não entra |
| R9 | Fadiga acumulada | Parcial | Degrau único: 0–16 séries efetivas = 90 s; ≥ 17 = 110 s (C9) |
| R10 | Histórico/resposta individual | Parcial | Funciona para working→working com mesma carga; top nunca aprende (C12); pulo de 3 s entra como dado (C11) |
| R11 | Rest-pause (10–20 s intra-série) | Ausente | Nenhum campo de técnica; modelado como working: 115 s (C8a) |
| R12 | Drop set (sem descanso) | Ausente | 115 s (C8b); tipos desconhecidos viram `working` |
| R13 | Fase do treino / objetivo / deload | Ausente | Nenhuma entrada de fase/mesociclo/deload |
| R14 | Transição para outro exercício | **Incorreto** | Próximo exercício tratado como `working` do exercício atual: rosca → agachamento = 90 s (C13) |
| R15 | Descanso após aquecimento | Ausente | `page.tsx:562` não abre timer; não há registro |
| R16 | Ajuste manual registrado | Parcial | Só implícito em `actual_seconds`; não há evento "+30/−15"; espera após o fim do timer não é medida (`rest-timer.tsx:89-92`) |
| R17 | Ajuste realimenta o perfil | Parcial | Sim, entre sessões (C10a: 215 → 245 s; converge para 275 s em ~5 sessões); não dentro da sessão (observações carregadas uma vez, `page.tsx:279`) |
| R18 | Limites/pisos coerentes | **Incorreto** | "Mínimo decente" de 60 s feeder→efetiva é aplicado antes do aprendizado: 54 s (C15) |
| R19 | Coerência entre fontes de descanso | **Incorreto** | Plano mostra `rest_seconds` (ex.: 45–75 s em cutting pela IA) e o timer usa outro valor; `upgrade_training_level` corta 10 s (`workout-actions.ts:432`) sem efeito real e contra "densidade é última opção" |
| R20 | Rastreabilidade (versão + motivos) | Implementado-validado | `REST_RULE_VERSION` e reason codes gravados em `session_sets` (`page.tsx:654-657`); testes existentes 18/18 e 26/26 |
| R21 | Persistência/RLS do histórico em produção | Não verificável | Sem acesso ao banco nesta etapa |
| R22 | Classificação honesta das regras | **Incorreto** | `rest.contextual_not_fixed` e `rest.not_cut_for_time` = `verified` com origem `engineering_heuristic`; `rest.effort_increases_rest` = `scientific_reference` sem citação |
| R23 | Timer correto em 2º plano / notificação | Não verificável | Código usa timestamp absoluto; precisa de teste em aparelho |

**Contagem:** implementado-validado 2/23 · parcial 8/23 · incorreto 5/23 · ausente 6/23 · não verificável 2/23.

## 4. Valores fixos (todos EDN_ENGINEERING, sem justificativa documentada)

| Parâmetro | Valor | Onde | Observação |
|---|---|---|---|
| Base aquecimento/feeder | 45–90 s (mid 68) | `adaptive-rest-engine.ts:57` | Independe da série seguinte |
| Base composto / demanda ≥ 0,6 | 150–240 s (mid 195) | `:58` | Cobre leg press, remada e agachamento iguais |
| Base isolador | 60–120 s (mid 90) | `:59` | — |
| Base intermediária | 90–150 s | `:60` | Inalcançável: `classifyPattern` nunca devolve `other` (fallback vira horizontal_push ou isolation) |
| Complexidade técnica ≥ 0,7 | +20 s | `:79` | Vem só de `exercise.difficulty` = advanced |
| Esforço acima do plano | +30 + 15·Δ RIR | `:83` | Linear, apesar da exceção "não forçar relação linear" em `rest-rules.ts:457` |
| Falha (RIR ≤ 0) | +25 s | `:88` | Soma com o anterior |
| Queda de rendimento (≥ 2 reps, mesma carga e tipo) | +25 s | `:91`, `session-rest-integration.ts:243` | — |
| Fadiga | +20 s se séries efetivas/24 ≥ 0,7 | `:104`, `session-rest-integration.ts:229` | Degrau em 17 séries |
| Aprendizado | puxa 50 %; n ≥ 4 (medium), n ≥ 8 (high) | `:108-111` | Sem peso por recência/versão |
| Pisos | 30 (aquec/feeder), 45 (isolador), 90 (composto) | `:118` | — |
| Teto | 420 s | `:119` | Caso extremo bate o teto (C15) |
| Faixa preferida | −30 / +45 s | `:123` | Não é exibida |
| Tolerância "manteve" | queda de até 1 rep | `rest-response-profile.ts:359` | — |
| Ajuste do timer | −15 / +30 s; total mínimo 5 s | `rest-timer.tsx:30,161-164` | Permite ficar abaixo do piso sem aviso |
| Fallback | `ex.rest_seconds ?? 90` | `page.tsx:563` | Só no `catch` |

Arredondamento: `Math.round` no ponto médio e no "pull"; sem múltiplos de 5/15 s.

## 5. O objetivo "qualidade da próxima série" é atendido?

Parcialmente. O motor protege a série **depois de esforço alto** (RIR abaixo do plano, falha, queda de reps), mas **não olha a série seguinte**: feeder antes do top recebe o mesmo descanso que feeder antes de outro feeder (88 s), a troca para um exercício pesado herda o descanso do isolador (90 s), e o caso mais comum — usuário que não edita o RIR pré-preenchido — anula o ajuste por esforço (C17). O dado que alimenta o aprendizado é enviesado: termina no fim do timer ou no "pular", não no início real da próxima série.

## 6. Testes rodados

`npx tsx scripts/methodology-audit/rest/rest-scenarios.ts` → 19 checagens: **4 OK, 15 achados**. Cenários: top RIR 0 agachamento (285 s), back-off (215 s), feeder→top (88 s), aquecimento→feeder (sem timer), mono RIR 2 (90 s), rest-pause/drop (115 s), sessão longa (degrau 90→110 s), usuário que sempre estende (215→245→…→275 s), pulo de 3 s (aprende 3 s, recomenda 109 s), top sem aprendizado, transição de exercício, limites.
Testes existentes do repo rodados com `npx tsx`: `scripts/test-adaptive-rest.ts` 18/18, `scripts/test-v9-rest-session.ts` 26/26 (não cobrem os achados acima).

## 7. Proposta de fórmula `v9-rest-2` (NÃO implementada)

Todos os números abaixo são **EDN_ENGINEERING** iniciais, para calibrar com `rest_prescription_history`; nenhum é "número do Jayme".

```
se técnica = drop_set           → 0 s entre reduções (JAYME_INFERRED, a confirmar)
se técnica = rest_pause (intra) → 15 s [10–20] (JAYME_INFERRED, a confirmar)
caso contrário:
  base      = B[classe_exercício][papel_série_concluída]          (tabela versionada)
  esforço   = k_rir · max(0, 3 − RIR_real)   (curva saturada, sem somar "falha" à parte)
  desvio    = k_dev · max(0, RIR_plan − RIR_real)  − k_easy · max(0, RIR_real − RIR_plan)
  reps      = k_reps · zona(reps) (≤5 pesada / 6–12 / >12 metabólica)
  próxima   = N[papel_próxima][classe_próximo_exercício]           (top/efetiva > feeder > aquec.)
  fadiga    = k_fat · séries_efetivas_ponderadas (contínuo, saturado)
  r0        = base + esforço + desvio + reps + próxima + fadiga
  w         = n / (n + k_n)                                          (n = pares comparáveis válidos)
  r1        = (1 − w)·r0 + w·aprendido
  r         = clamp(r1, piso[papel_conc][papel_próx], teto)          (piso aplicado DEPOIS do aprendizado)
  arredonda para múltiplo de 15 s
```

| Parâmetro | Valor inicial | Limite | Justificativa |
|---|---|---|---|
| B composto pesado (top/working) | 180 s | 120–300 | Schoenfeld 2016; de Salles 2009 (3–5 min com cargas altas) |
| B isolador | 90 s | 60–150 | Grgic 2017 (> 60 s parece favorecer hipertrofia) |
| N próxima = top após feeder | piso 120 s (composto) | 90–180 | Regra `rest.preserve_next_effective` |
| k_rir | 15 s/RIR | 0–25 | Engenharia |
| k_easy | 10 s/RIR | 0–15 | Simetria do ajuste |
| k_fat | 2 s/série efetiva, teto 40 s | — | Substitui o degrau único |
| k_n | 6 | 4–10 | Encolhimento bayesiano simples |
| Teto | 360 s | 300–420 | — |
| Observação válida | 20 s ≤ actual ≤ 900 s, com "fim do descanso" = início da próxima série | — | Corrige RS-12 |

**Validação antes de ligar:** (1) replay offline do histórico real comparando `v9-rest-1` x `v9-rest-2` na taxa de "manteve rendimento" por papel de série; (2) testes sintéticos C1–C17 deste relatório viram regressão; (3) revisão com o material EDN quando o curso estiver acessível. **Versão:** `REST_RULE_VERSION = 'v9-rest-2'`, gravar também `methodologyRuleIds` e os parâmetros por versão para não misturar observações de versões diferentes.

## 8. Não verificado

Material oficial EDN (curso/Instagram); dados reais e RLS de `rest_prescription_history` em produção; comportamento do timer/notificação em aparelho Android/iOS; se a IA de geração respeita as faixas de descanso que o prompt pede.
