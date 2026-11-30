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

## Integração ainda pendente (não declarar como pronta)
- **Caller do Rest Timer**: a página de execução (`treinos/[id]/executar`) ainda precisa chamar `prescribeRest(...)` para calcular `durationSeconds` + `reasonCodes` e persistir via `recordRestOutcome`. O componente está V2-ready; a fiação na página de execução é o próximo passo (edição ampla, não testável sem dispositivo).
- `set-type-engine`/`rir-rpe-engine`/`double-progression-engine` ainda não foram ligados ao `set-progression`/Load Intelligence em produção (motores prontos e testados; integração pendente).
- `training-safety-gate` criado mas ainda não invocado em TODAS as rotas de ação (universalização pendente — Bloco 40 fase 2).
