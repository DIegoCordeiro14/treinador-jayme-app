# 27 — Prompt de implementação (para a próxima etapa, após aprovação)

Use este texto como instrução de trabalho quando autorizar a onda. Preencha os campos entre colchetes.

---

Projeto Coach EDN (`C:\Coach-EDN`, branch `main`, baseline `64dab82`). Implementar a **Onda [N]** de `docs/nutrition-vision-v3/26-IMPLEMENTATION-ROADMAP.md`, exatamente como especificado nos documentos `docs/nutrition-vision-v3/*` referenciados pela onda. Regras:

1. Não reimplementar o que funciona: preservar `food-search.ts` (`queryVariants`, `normalizeOffHit`, `pickBest` com limiar), a consulta paralela base × OFF, a persistência `open_food_facts`, a estimativa rotulada que nunca entra no catálogo, o motor determinístico único (`nutrition-calculation-engine.ts`), o consentimento de foto, a fila offline, o portão de confirmação do Coach e as regras de estabilidade de metas (NU-03..NU-08).
2. Toda mudança de esquema vai para `docs/nutrition-vision-v3/sql/PROPOSAL_*.sql`; **nunca** aplicar DDL; o código tolera coluna/tabela/RPC ausente (try/catch separado por leitura/escrita; fallback explícito).
3. A IA nunca fornece kcal/macros; nunca inventa ids do catálogo; respostas validadas por zod (`14`); texto de rótulo/OCR entra como dado delimitado.
4. Proveniência em cada item (`food_source`, `quantity_method`, faixa, `analysis_id`) quando as colunas existirem; nenhuma estimativa vira alimento oficial; nenhuma correção pessoal altera `public.foods`.
5. Testes: `npm run test:food-search`, `npm run test:nutrition`, `npx tsx scripts/nutrition/test-nutrition-invariants.ts` (GAPs da onda devem virar `ok`), fixtures `fixtures/matching-cases.json` e `fixtures/monster-variants.json` como casos obrigatórios; e2e existentes sem regressão; `tsc` e lint limpos.
6. Benchmark antes de afirmar ganho: `scripts/nutrition/bench-food-search.ts` (busca) e `scripts/nutrition/bench-vision.ts` (dataset `21`); registrar em `bench/` e atualizar `22-BASELINE-VS-PROPOSED.csv`. Nunca declarar melhoria sem número.
7. UI em PT-BR direto, sem promessas; identidade APEX (`docs/apex-v14/08-DESIGN-SYSTEM.md`): estado com ícone + texto, proveniência "fonte · quando · confiança", alvos ≥ 44 px, "—" para ausência.
8. Segurança: nenhuma chave no cliente; `cache_off_food` só com código de barras; RLS própria em tabelas novas.
9. Entregar: diff por onda, resultado dos testes, capturas antes/depois, atualização do checklist `28`, e plano de volta (`29`). Não fazer push, deploy, APK ou OTA sem autorização explícita.

Perguntas em aberto antes de começar: [modelo escolhido para rápido/avançado], [TBCA autorizada?], [IBGE termos confirmados?], [dataset disponível?].
