# Coach EDN V9 — Relatório de Implementação (Onda 1 + início da Onda 2)

## Arquivos criados
- `src/lib/edn-methodology/`: types.ts, source-registry.ts, set-type-rules.ts, rir-rpe-rules.ts, rest-rules.ts, methodology-registry.ts, methodology-validator.ts, index.ts.
- `src/lib/edn/adaptive-rest-engine.ts`, `rest-response-profile.ts`, `set-type-engine.ts`, `rir-rpe-engine.ts`.
- `scripts/test-adaptive-rest.ts` (suíte `test:v9-rest`).
- `docs/`: EDN_SOURCE_REGISTRY, EDN_METHODOLOGY_AUDIT, EDN_RULE_MAPPING, ADAPTIVE_REST_ENGINE, KNOWN_LIMITATIONS, IMPLEMENTATION_REPORT, TEST_REPORT.

## Arquivos alterados
- `package.json` (script `test:v9-rest`).

## Motores reutilizados (não reescritos)
- Mantidos intactos: workout-generation-orchestrator-v3, load-intelligence, muscle-volume-intelligence, physical-condition-engine, nutrition-autopilot, goal.ts, athlete-data/*. Os novos motores são **aditivos** e serão integrados nas próximas ondas.

## Banco de dados
- **Nenhuma migração aplicada** nesta onda (por decisão de segurança — a persistência do descanso virá junto com o religamento do Rest Timer V2, com migração versionada e backfill).

## Correções metodológicas
- Descanso passa a ser contextual por série (motor pronto; UI pendente).
- Warm-up/feeder deixam de contar como estímulo efetivo; Top+Back-off sem dupla contagem.
- RIR relatado ≠ estimado; iniciante em composto nunca perto da falha.

## Referências
- Verificadas: nenhuma fonte EDN oficial acessível (ver KNOWN_LIMITATIONS). Heurísticas baseadas em literatura geral.
- Inacessíveis: Drive (login), YouTube/Instagram (não raspável).

## Testes executados
- `tsc --noEmit` do projeto: **limpo**.
- `npm run test:v9-rest`: **18/18**.

## Riscos / próximos passos
Ver KNOWN_LIMITATIONS. Próxima etapa prioritária: Rest Timer V2 + persistência + integração do RIR realizado na progressão.

---

## Commits adicionais (Onda 2 cont.)
- `double-progression-engine.ts` (Bloco 18) + `training-safety-gate.ts` (Bloco 40) + suíte `test:v9-prog-safety` (13/13).
- Migração **aplicada no Supabase** (Bloco 49): `session_sets.prescribed_*`/`actual_rest_seconds`/`rir_source`/`methodology_version`/`prescription_reason_codes`; tabela `rest_prescription_history` (RLS) — registrada em `supabase/migrations/`.
- `rest-history-repo.ts` (load/record do histórico de descanso).
- `rest-timer.tsx` **V2** (Bloco 16): já usava timestamp absoluto (background/tela bloqueada OK); agora exibe os **motivos** da recomendação, **ajuste manual** (+30s/−15s) e **registra o descanso realizado** (`onRestRecorded`). Props opcionais/retrocompatíveis.

---

## Onda 2 — descanso adaptativo ligado à execução (Blocos 15/16/19/49)
Tela: `src/app/app/treinos/[id]/executar/page.tsx` (a usada pelo app; todos os links apontam para `/app/treinos/...`).

- **Novo** `src/lib/edn/session-rest-integration.ts` (puro): traduz tipo de série da UI → motor; deriva `ExerciseRestMeta` pelo padrão de movimento (`classifyPattern`) + `difficulty`; estima fadiga da sessão (séries efetivas/24, estimativa); chama `prescribeRest` + `learnRestPreference`; fecha o par descanso→próxima série (`closeRestOutcome`) só quando é o **mesmo exercício** e o descanso foi **medido**; classifica rendimento (`maintained/improved/dropped/not_comparable` — carga diferente = não comparável).
- **Execução**: ao concluir uma série (exceto aquecimento, comportamento mantido) o descanso vem do motor, com **motivos** no timer; se o motor falhar, cai no `rest_seconds` do plano. Efeitos tirados do updater do `setState` (não duplicam).
- **Aprendizado**: `loadRestObservationsFor` carrega o histórico do atleta para todos os exercícios do treino numa consulta; o descanso realizado (`onRestRecorded`) fecha o par na série seguinte; os pares sobrevivem a retomada (salvos no progresso local) e são gravados em `rest_prescription_history` **depois** da sessão, por `insertOrQueue` (offline OK, idempotente por id) — falha nessa tabela não derruba o treino.
- **Prescrição × realização** (`session_sets`): `prescribed_load` (sugestão do Load Intelligence, aplicada ou não), `prescribed_reps_min/max`, `prescribed_rir` (RIR da série ao ser montada — novo campo `plannedRir`), `prescribed_rest_seconds`, `actual_rest_seconds`, `rir_source='user_confirmed'`, `methodology_version='v9-rest-1'`, `prescription_reason_codes`.
- **Bloco 19**: série adicionada durante o treino começa **vazia** (antes vinha com carga/reps preenchidas); a sugestão continua no placeholder e no botão ↳.
- `rest-history-repo.ts`: `loadRestObservationsFor`, `toRestHistoryDbRow` (reaproveitado por `recordRestOutcome`).
- `package.json`: `test:v9-rest` sem glob (quebrava no Windows); nova suíte `test:v9-rest-session` (26/26).

## Integração ainda pendente (não declarar como pronta)
- Tela antiga `src/app/(app)/treinos/[id]/executar/page.tsx` **divergiu** da `app/app` (44 KB × 68 KB) e não recebeu a integração — nenhum link do app leva a ela. Decidir: remover ou redirecionar.
- Descanso realizado = tempo até encerrar o timer. Se o timer chega a zero e o atleta descansa mais, o registro fica igual ao prescrito (subestima). Medir pelo início real da próxima série exige um botão "iniciar série" — pendente.
- Validação em aparelho (timer em background, retomada, offline) não executada.
- `set-type-engine`/`rir-rpe-engine`/`double-progression-engine` ainda não foram ligados ao `set-progression`/Load Intelligence em produção (motores prontos e testados; integração pendente).
- `training-safety-gate` criado mas ainda não invocado em TODAS as rotas de ação (universalização pendente — Bloco 40 fase 2).
