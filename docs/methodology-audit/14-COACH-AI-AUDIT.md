# 14 — Auditoria do Coach IA

Commit `afdae17`. Arquivos: `src/app/api/ai-coach/route.ts`, `src/lib/ai-coach/{agents,identity,coach-router,index}.ts`, `src/app/api/coach-actions/apply/route.ts`, `src/lib/edn/{workout-actions,coach-action-preview}.ts`, `src/app/api/apply-action/route.ts`.
Classes: identidade/atribuição = **EDN_ENGINEERING** (política do produto, `docs/EDN_SOURCE_REGISTRY.md`); números nos prompts rotulados "EDN" = **UNVERIFIED** ou **CONFLICTING** quando divergem da fonte secundária (**JAYME_INFERRED, a confirmar**).

## 1. Fluxo real de uma mensagem

1. `routeIntent` (palavras-chave) escolhe 1 de 7 agentes; `detectAgent` (outra lista de palavras-chave) é fallback — duas rotas de roteamento.
2. Contexto = `getCachedAthleteContext` (cache 20 min) + `[CONDIÇÕES FÍSICAS]` + `[DESCONFORTO RECORRENTE]` + `[CHECK-IN]` (3 dias) + (só agente `performance`) bloco determinístico de corrida + memória (`athlete_memory`, timeline, decisões).
3. LLM responde; diretiva `@@EDN_ACTIONS@@` é separada da prosa.
4. `remember` aplica direto; o resto vira cartão "Aplicar" → `POST /api/coach-actions/apply` (uma ação por vez, tipo conhecido, posse validada).
5. Resposta sem proposta vai para cache (chave = hash do prompt de sistema + última mensagem).

## 2. Requisitos

| # | Requisito | Estado | Evidência |
|---|---|---|---|
| A1 | Usa o estado canônico | **Incorreto** | Lê `AthleteContext`, que tem pesos/recuperação/TDEE/proteína próprios (IN-05a: 85 kg enquanto metas usam 81,4; IN-06d: recuperação 40 vs 98). Score geral do Coach ≠ EDN 360 da tela. |
| A2 | Consulta os motores | **Parcial** | Usa endurance-engine (só agente `performance`) e `detectRecurringDiscomfort`. **Não** recebe: recovery-engine, AOS/limitador, metas do nutrition-autopilot (com pendência), safety por exercício, ACWR do cardio-intelligence, plano de cardio. |
| A3 | Não inventa métricas | **Parcial** | Instrução existe (`identity.ts`), mas o próprio contexto contém valores fabricados: RIR ausente = 2 (`athlete-context.ts:382`), "PR" = existência de top set (`:384`), TMB = peso×24 sem rótulo (`:353`), meta de cardio 20 km para todos (`:418`), proteína-alvo = peso×2,0 (`:407`), "sono low" derivado do RIR (`:515`). Prompt do Analista: "Sempre forneça projeções numéricas… em 90 dias: X kg, BF Y%" (`agents.ts:229`) sem motor de projeção no contexto. Nutricionista: "Nunca responda com 'depende' — dá números concretos" (`agents.ts:~208`). |
| A4 | Não altera parâmetros sem confirmação | **Implementado-validado** | `needsConfirmation` = tudo exceto `remember` (AI-08a; `test-coach-action-preview.ts` 41/41). `/api/coach-actions/apply` exige toque. Ressalva: `remember` com limitação física entra sem confirmação e volta ao prompt como "[MEMÓRIA DO ATLETA]" (AI-08b). |
| A5 | Ações validadas pelos motores antes de aplicar | **Ausente** | `applyOne` valida posse e faixas genéricas (`clampInt` 1–10 séries, 1–50 reps). Não consulta: safety (AI-02i/j), faixa de reps do exercício, volume semanal/MRV, `plan-change-budget-engine`, objetivo (`create_workout_plan` aceita qualquer `goal`). |
| A6 | Não atribui ao Jayme sem fonte | **Parcial** | `COACH_IDENTITY` ("não é Jayme… não atribui regras ao curso") está só em `treinador` e `geral`; ausente em `nutricionista`, `analista`, `performance`, `recovery`, `periodizacao` (AI-08e). Esses prompts usam "PROTOCOLO EDN"/"METODOLOGIA EDN" com números sem fonte (AI-08f). Fora do Coach: citação "Se o seu treino melhora, o seu físico melhora. — Jayme De Lamadrid" na landing (`src/app/page.tsx:100-104`) sem registro de fonte; campo `jayme_quote` (`workout-builder.ts:427-443`) gera frase exibida entre aspas na tela do treino (`treinos/[id]/page.tsx:650`) — texto do app em formato de citação. |
| A7 | Idempotência / proposta única | **Incorreto** | `proposals[].id = Date.now().toString(36)-i` não é persistido nem verificado; o cartão reenviado reaplica (PR-08c/d). |
| A8 | Sem diagnóstico | **Parcial** | "NUNCA diagnostique" no bloco de condições e no Treinador; sem filtro de saída. |
| A9 | Contexto fresco | **Parcial** | Cache de resposta seguro (chave inclui o prompt com dados); cache de contexto de 20 min não é invalidado por peso/bio/condição nova (só por ações do Coach). |

Placar Coach IA (9): implementado-validado 1 · parcial 5 · incorreto 2 · ausente 1 · não verificável 0.

## 3. Caminhos que aplicam sem passar pelo portão do Coach

| Caminho | Exige toque? | Passa por motor? | Observação |
|---|---|---|---|
| `remember` no `/api/ai-coach` | **Não** | — | Único auto-aplicado; pode registrar limitação física que nunca vira condição. |
| `/api/apply-action` (cartões da Evolução: reduzir calorias, deload, cardio) | Sim (botão) | **Não** | Grava `calorie_target` (−150 kcal, piso 1200, default 2000), proteína 160 g, `deloads` (outra tabela). Fora do portão de descrição/destrutividade e do motor de nutrição. |
| `/api/coach-actions/apply` com payload editado pelo cliente | Sim | Posse sim; segurança não | Servidor aceita qualquer ação bem formada do próprio usuário (não amarra à proposta emitida). Risco baixo de abuso (dados do próprio usuário), alto de inconsistência. |

Nenhum caminho encontrado em que o LLM altere dados **sem** ação humana além de `remember`.

## 4. Prompts: conflitos e riscos

| Trecho | Arquivo:linha | Problema | Classe |
|---|---|---|---|
| "AÇÃO PROATIVA: … aplique o deload diretamente" | `agents.ts:142` | Contradiz o portão; LLM promete "aplicado" e o app mostra "aguarda confirmação". | EDN_ENGINEERING |
| "Deload: reduzir volume 40-50% a cada 4-6 semanas ou quando RIR médio < 1" | `agents.ts` (Treinador) | Fonte secundária: iniciante −10% de carga mantendo séries; inter/avançado −50% de volume mantendo carga, quando a progressão para por 2 microciclos. `create_deload` aplica −40% séries **e** −12% carga para todos. | CONFLICTING (vs JAYME_INFERRED) |
| "Proteína: 1.8-2.4g/kg … (nunca negocie isso)" | `agents.ts:202` | `EDN_SYSTEM_PROMPT` diz 1,6–2,2 g/kg (igual à fonte secundária); contexto usa 2,0 g/kg fixo. Três valores. | CONFLICTING |
| "Déficit seguro: 300-500kcal/dia máximo" / "Superávit 200-300" | Nutricionista | `goalCalorieAdjustment` usa até 500/450/150/350/400 kcal; números do prompt não vêm do motor. | UNVERIFIED |
| "Taxa ideal de ganho muscular: 1-2kg/mês máximo para naturais" | `agents.ts:226` | Alto para treinados; referência a confirmar. Atribuído a "PROTOCOLO EDN". | UNVERIFIED |
| "MEV ~8, faixa 12–18, MRV ~22 séries/semana" | Periodização | Landmarks de literatura de volume (referência a confirmar) apresentados como "PROTOCOLO EDN"; o app tem landmarks individuais (`training-response-profile`) que o Coach não recebe. | UNVERIFIED |
| "Progressão de volume ~+10%/semana; ACWR 0.8-1.3" | Endurance | Regras de corrida populares; referência a confirmar; rotuladas EDN. | UNVERIFIED |
| Mapeamento "déficit impactando performance → recomposition" | `NUTRI_DIRECTIVE` | Troca de objetivo sugerida pelo LLM; `set_goal` não propaga (IN-07c). | EDN_ENGINEERING |

## 5. Correções propostas

1. **P0** — Validar toda ação de treino/cardio no `applyOne` com o portão de segurança (ver 10 §6) e devolver alternativa.
2. **P0** — Idempotência: `coach_proposals` persistido; ações relativas convertidas em absolutas; `create_deload` não reaplica.
3. **P1** — `COACH_IDENTITY` + `COACH_TONE` em todos os agentes; trocar "PROTOCOLO/METODOLOGIA EDN: <números>" por "Referências do app (motor X)" com os valores vindos do contexto; remover "aplique o deload diretamente".
4. **P1** — Coach lê o snapshot canônico (13 §2 E1/E2), com fonte/data/"estimado"/"desconhecido"; incluir AOS, limitador, recovery-engine, metas vigentes e pendentes.
5. **P1** — `remember` com `memoryKind` de limitação física → converter em proposta `add_physical_condition`.
6. **P2** — Migrar os cartões de `/api/apply-action` para ações do portão (ou para propostas do autopilot).
7. **P2** — Landing e `jayme_quote`: registrar fonte em `EDN_SOURCE_REGISTRY` ou remover formato de citação.
