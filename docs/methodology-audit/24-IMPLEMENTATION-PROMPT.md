# 24 — Prompt de implementação (Onda P0 + esqueleto P1/P2)

Prompt no estilo dos prompts de produção do projeto, para executar a **Onda P0** da auditoria
metodológica. **Não é autorização de execução:** aguarda sua aprovação. Não publica, não sobe APK,
não migra dado sem confirmação.

---

## Contexto

Você vai corrigir o Coach EDN (`C:\Coach-EDN`, branch `main`) seguindo a auditoria em
`docs/methodology-audit/`. O veredito: os motores certos existem, mas **não estão ligados entre si
nem às rotas que decidem**, e há números apresentados como "método" que são engenharia — alguns
contrariando o curso. As falhas se concentram em **segurança** e **consistência**.

Antes de tocar em qualquer arquivo, leia: `00-EXECUTIVE-SUMMARY.md`, `19-FUNCTIONAL-GAPS.csv`
(filtre `prioridade=P0`), `21-INTEGRATION-SCORE.md` (seção 3), `22-IMPROVEMENT-ROADMAP.md` (Onda P0)
e `25-ACCEPTANCE-CRITERIA.md`.

**Regras do projeto que continuam valendo:** engines determinísticos calculam os números; a IA só
interpreta/narra. Reusar a arquitetura existente — **não criar motor novo** onde dá para ligar o que
existe (ex.: ativar o `training-safety-gate` que hoje é código morto). PT-BR direto nas mensagens ao
atleta; R$ nunca `$` sozinho.

---

## Invariantes a garantir (testes de invariantes)

Toda a Onda P0 existe para que estas seis invariantes passem a valer sempre. Cada uma vira teste
(ver `25-`):

1. **Nenhuma prescrição viola restrição confirmada.** Treino, cardio, Coach e pré-treino passam pelo
   **mesmo** portão de segurança antes de prescrever/gravar. (SF-01/02/03/05/06, CA-01/02, TR-02)
2. **Nenhum cálculo usa dado inexistente como válido.** Sem FC/idade/peso recentes → "estimado"/
   confiança baixa, nunca um default silencioso tratado como medido. (CA-04, SF-04c)
3. **Meta energética consistente e com piso.** Uma só entrada de nutrição; `targetKcal ≥
   max(TMB, piso)`; nunca abaixo sem alerta e bloqueio. (NU-01, NU-02)
4. **Sem dupla contagem.** `sets` = só séries de trabalho; aquecimento/feeder à parte, nunca contados
   como volume efetivo. (TR-01)
5. **Nada relevante é persistido sem confirmação.** Meta calórica, troca de exercício, deload,
   mudança de objetivo e condição física só gravam após confirmação; condição com `user_confirmed`
   nulo **não** restringe e aparece como pendente. (NU-02, PR-05, SF-04, AI-08b)
6. **Estimativa nunca é mostrada como medição.** FCmáx, zonas, peso e recuperação carregam fonte
   (medido × estimado) e confiança. (CA-04, PR-05b)

---

## Arquivos prováveis (confirmar antes de editar)

- **Segurança:** `src/lib/edn/physical-condition-engine.ts`, `cardio-safety-planner.ts`,
  `training-safety-gate.ts` (morto — ativar), `condition-mapping.ts` (enum `BodyRegion`/
  `ConditionStatus`), `workout-actions.ts` (`applyOne`).
- **Cardio:** `endurance-engine.ts`, `cardio-plan-engine.ts`, rota `schedule-workouts` (remover
  cardio do prompt do LLM), `hr-outlier-engine.ts` (existe, não é chamado).
- **Nutrição:** `nutrition-autopilot.ts` (`computeNutritionTargets`), rotas `/api/autopilot` e
  `/api/generate-nutrition`, `nutrition-coach`, `calibration` → extrair `buildNutritionInput`.
- **Treino/execução:** gerador `generate-workout`, `generateFallback` (cliente → servidor),
  tela de execução, `load-intelligence` (já calcula aquecimentos/feeders), `set-type-engine`.
- **Idempotência:** `workout-actions.ts`, nova tabela/estado `coach_proposals`.

> Validar cada caminho com `grep`/leitura antes de editar; os nomes acima vêm da auditoria e do
> `12-ENGINE-DEPENDENCY-MATRIX.csv`, mas o repo é a fonte final.

---

## Ordem segura de execução

1. **Vocabulário de condição** (CA-01, SF-06): enum `BodyRegion` + `ConditionStatus`; `rehab`/
   `recovering` = restritivo; apagar os regex PT. *Base de tudo.*
2. **Confirmação de condição** (SF-04): `user_confirmed === true` em todas as leituras; POST sem
   default `true`.
3. **Portão de segurança único** (SF-05, SF-01, SF-03, TR-02, CA-02): ativar/unificar em um
   `evaluateSafety`; chamar em geração, Coach, pré-treino, cardio, progressão; mover fallback p/
   servidor.
4. **Estimado × medido** (CA-04): `max_hr` real via `cleanHeartRate`; remover `÷0,92`; `source`.
5. **Piso calórico** (NU-01) e **entrada única de nutrição** (NU-02): `buildNutritionInput`;
   `clamp` com piso; `generate-nutrition` só lê.
6. **Contagem de volume** (TR-01): contrato `sets` = efetivas; preparatórias à parte; migração de
   planos sem `workout_exercise_sets`.
7. **Cardio determinístico no calendário** (CA-03): `schedule_config.cardio` de `buildCardioPlan` +
   `analyzeConcurrent`; IA só narra.
8. **Idempotência do Coach** (PR-05): `coach_proposals` com status; ações absolutas; guarda
   `deload_active`.

Cada passo **não começa antes de o anterior ter teste verde**. Migrações de dado só com confirmação
explícita e backup.

---

## Saída esperada da Onda P0

- Testes de invariante (1–6) verdes em `scripts/methodology-audit/**` (ver `25-`).
- Os 15 P0 fechados com os critérios do `19-FUNCTIONAL-GAPS.csv`.
- **Nenhuma mudança publicada**: entrega em branch, para revisão humana. Aguardar aprovação.
- Os números oficiais (volume 10–20, proteína ≤2,2 etc.) **permanecem definidos nos engines
  determinísticos** — este prompt não os altera; isso é P1.

---

## Esqueleto da Onda P1 (fidelidade + integração)

Mesma estrutura (contexto → invariantes → arquivos → ordem), a detalhar quando a P0 fechar:
- **Estado canônico** (1 peso/recuperação/objetivo com fonte+data) — base da integração.
- **Alinhar números ao curso:** volume 10–20, RIR por fase, deload por nível, proteína ≤2,2, carbo
  flexível, saldo semanal, progressão por reps.
- **Event-bus com assinantes:** mudança de treino → reavaliar cardio/nutrição; condição →
  `stateVersion` muda.
- **Invariantes P1:** um só peso/recuperação por atleta; nenhum número "do Jayme" sem fonte no
  `source-registry`; reavaliação disparada por evento.

## Esqueleto da Onda P2/P3 (individualização + técnicas)

- Técnicas de execução (0 de 9) com contrato de dados; descanso específico; periodização adaptativa;
  explicação integrada; comparabilidade de medição.
- **Invariantes P2:** técnica anunciada = técnica executável; top ≠ back-off no descanso; nenhuma
  troca de objetivo sem tendência + confirmação.

**Em todas as ondas:** engines determinísticos mantêm os números; IA interpreta; aguardar aprovação;
não publicar.
