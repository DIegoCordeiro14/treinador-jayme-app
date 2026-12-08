# 25 — Critérios de aceitação verificáveis

**Auditoria do Coach EDN.** Um critério de aceitação **testável** por item P0 e pelos principais P1.
Cada critério aponta **um teste/invariante** e, quando possível, reaproveita os scripts já escritos
em `scripts/methodology-audit/**` (rodam com `npx tsx`, sem banco e sem rede). Hoje esses scripts
registram **FAIL = a lacuna existe**; a correção está pronta quando o mesmo check vira **PASS**.

Convenção: **DADO** (cenário) · **QUANDO** (ação) · **ENTÃO** (resultado esperado) · **TESTE** (como
verificar).

---

## P0 — Segurança e consistência

### CA-01 / SF-02 / SF-06 — Restrição física trava o cardio
- **DADO** joelho `recovering` e ombro `shoulder` (valores reais do banco, em inglês).
- **QUANDO** o plano/segurança de cardio é montado.
- **ENTÃO** corrida/HIIT/saltos = `restricted` no joelho; natação/remo = `caution` no ombro; as três
  rotinas de segurança **concordam**.
- **TESTE** `cardio/03-interferencia.ts` TC-32..TC-36 e `integration/02-restricao-joelho.ts`
  SF-02a/d/e passam com vocabulário real; testes antigos migrados para `knee`/`recovering`.

### SF-01 — Coach não aplica exercício restrito
- **DADO** condição confirmada (joelho em reabilitação) + restrição "agachamento".
- **QUANDO** o Coach recebe `substitute`/`add_exercise`/`replace_day`/`create_workout_plan`.
- **ENTÃO** retorna `ok:false` com motivo e **alternativa segura** — nunca `ok:true` silencioso.
- **TESTE** `integration/02-restricao-joelho.ts` AI-02i e AI-02j retornam bloqueio + alternativa.

### SF-03 — Pré-treino respeita condição e desconforto
- **DADO** condição `rehab` na região X.
- **QUANDO** o pré-treino calcula o ajuste do dia.
- **ENTÃO** o ajuste **não** é `progress` para exercícios da região X.
- **TESTE** check de pré-treino com condição ativa ≠ `progress` (base: `integration/02`, SF-03/rota).

### SF-04 — Condição não confirmada não restringe
- **DADO** `user_confirmed = null`.
- **QUANDO** qualquer leitura de condição.
- **ENTÃO** **não** restringe e aparece como **pendente**; POST não grava `true` por padrão.
- **TESTE** teste unitário: `=== true` restringe, `null`/`false` não.

### SF-05 — Um único portão de segurança
- **DADO** o repositório.
- **QUANDO** se busca quem chama segurança.
- **ENTÃO** **uma** função (`evaluateSafety`) é referenciada por geração, Coach, pré-treino, cardio e
  progressão; `training-safety-gate` deixa de ser código morto.
- **TESTE** `grep` de importadores: um só módulo; as quatro implementações antigas removidas/unidas.

### TR-02 — Fallback não usa exercício proibido/restrito
- **DADO** atleta com condição física ativa e equipamento limitado.
- **QUANDO** o gerador fallback roda (agora no servidor).
- **ENTÃO** aplica os mesmos filtros da rota (proibidos, `evaluateExerciseSafety`, equipamento).
- **TESTE** `training/t04-substitution-matrix.ts` "Fallback não usa exercício proibido/restrito" e
  "respeita equipamento" passam (hoje 5/7 falham).

### NU-01 — Piso calórico
- **DADO** mulher 48 kg em corte.
- **QUANDO** `computeNutritionTargets` roda.
- **ENTÃO** `targetKcal ≥ max(TMB, piso)`, com alerta; a explicação cita o piso; "corte agressivo"
  para no piso.
- **TESTE** `nutrition/nutrition-invariants.ts`: meta ≥ TMB e explicação menciona o piso.

### NU-02 — Entrada única e confirmação da nutrição
- **DADO** o mesmo usuário no mesmo instante.
- **QUANDO** `/api/autopilot`, `/api/generate-nutrition`, `nutrition-coach` e `calibration` calculam.
- **ENTÃO** **mesmas** metas em todas (um só `buildNutritionInput`); `generate-nutrition` **não**
  grava `calorie_target`; gravação só com confirmação.
- **TESTE** `nutrition/nutrition-autopilot-sim.ts` + check de rota: metas idênticas; sem escrita em
  `generate-nutrition`.

### CA-04 — FCmáx estimada ≠ medida
- **DADO** só FC médias de rodagens leves (sem pico/teste).
- **QUANDO** as zonas são calculadas.
- **ENTÃO** FCmáx = `max_hr` real **ou** estimativa por idade rotulada `estimada`; nunca FC média
  ÷ 0,92 rotulada "medido".
- **TESTE** `cardio/02-zonas-fc.ts` TC-13/TC-14 passam; zona só "medida" com pico real.

### CA-03 — Cardio do calendário vem do motor
- **DADO** um plano com cardio.
- **QUANDO** o calendário é montado.
- **ENTÃO** `schedule_config.cardio == buildCardioPlan` distribuído pelo motor de interferência;
  **nenhum** HIIT em dia de perna ou véspera; a IA só narra.
- **TESTE** `cardio/03-interferencia.ts` TC-23..TC-28/TC-31 + check de integração: cardio = plano do
  motor.

### TR-01 — Sem dupla contagem de volume
- **DADO** plano com N séries de trabalho de peito.
- **QUANDO** a execução renderiza.
- **ENTÃO** mostra **N** linhas efetivas + preparatórias à parte; o volume contado = volume
  executado (13 ≠ 8).
- **TESTE** `training/t02-set-classification.ts` "Execução preserva como efetivas" e
  `training/t01` "séries prescritas = séries efetivas" passam (hoje 10/12 e 12/16 falham).

### PR-05 — Ações do Coach idempotentes
- **DADO** um deload já aplicado e uma proposta `adjust_volume +2`.
- **QUANDO** a ação é tocada duas vezes.
- **ENTÃO** a 2ª é no-op: `pre_deload_sets` continua 5; a proposta de id único é consumida uma vez.
- **TESTE** `integration/08-coach-portao-idempotencia.ts` PR-08c/PR-08d coordenados.

---

## P1 — Principais (fidelidade + integração)

### IN-05a / IN-04d — Um só peso e uma só recuperação por atleta
- **DADO** um atleta num instante.
- **ENTÃO** **um** peso canônico (hoje 81,4 × 85) e **uma** recuperação (hoje 52 × 79) com fonte+data,
  usados por todos os consumidores.
- **TESTE** `integration/05-conflito-peso.ts` IN-05a e `04-wearable-ausente.ts` IN-04d coordenados.

### TR-11 / TR-08 / TR-25 — Volume fiel ao curso
- **ENTÃO** faixa 10–20 séries/grupo/sem (10 inic → 20 avç); sem `MRV 22` nem `MAV 12–18` sem fonte.
- **TESTE** `training/t01-generation-volume.ts`: alvo por músculo dentro de 10–20; teto ≤ 20 no
  avançado.

### TR-04 / TR-05 — RIR por fase, não fixo
- **ENTÃO** iniciante em composto recebe RIR planejado **≥ 3**; nada de RIR 2 universal; o
  `methodology-validator` reprova RIR 0 universal em working.
- **TESTE** `training/t02-set-classification.ts` e `t03-progression-deload.ts` (RIR por nível).

### TR-16 — Deload por nível
- **ENTÃO** iniciante −10% carga (mantém séries/reps); interm./avç −50% volume (mantém carga); **um**
  caminho que aplica os números que exibe.
- **TESTE** `training/t03-progression-deload.ts` "Deload diferencia iniciante..." e "Um único caminho
  de deload" passam (hoje 9/10 falham).

### TR-15 — Progresso por reps não é estagnação
- **ENTÃO** ganho de repetições com carga fixa = **progressão**, não "platô"; não trocar exercício
  que evolui.
- **TESTE** `training/t03` "Ganho de repetições com carga fixa não é estagnação" passa.

### NU-10 / NU-11 / NU-09 — Macros fiéis
- **ENTÃO** proteína ≤ **2,2 g/kg**; carbo **flexível** (sobra, sem trava 40–50%); gordura 15–30%;
  avaliação por **saldo semanal** (aderência por macro deixa de ser código morto).
- **TESTE** `nutrition/meal-calc-checks.ts` + `nutrition-invariants.ts`: proteína no teto; carbo sem
  faixa fixa; janela semanal.

### TC-31 / IN-07c — Reavaliação por evento
- **ENTÃO** mudança de treino dispara reavaliação de cardio/nutrição; condição física muda
  `stateVersion` (hoje não muda — PR-08i).
- **TESTE** `cardio/03-interferencia.ts` TC-31 e `integration/08` PR-08i coordenados; assinante real
  no event-bus.

### IN-07a/d — Objetivo único e próprio
- **ENTÃO** **um** normalizador de objetivo; `strength`/`health`/`running` aceitos como objetivos
  próprios (não forçados a hipertrofia/maintenance).
- **TESTE** `integration/07-mudanca-objetivo.ts` IN-07a (os 4 concordam) e IN-07d (`strength` aceito).

---

## Como rodar

```bash
# por frente
npx tsx scripts/methodology-audit/training/run-all.ts      # (ou t01..t04)
npx tsx scripts/methodology-audit/cardio/run-all.ts
npx tsx scripts/methodology-audit/nutrition/nutrition-invariants.ts
npx tsx scripts/methodology-audit/rest/rest-scenarios.ts
# integração (cenários 01..08)
for f in scripts/methodology-audit/integration/0*.ts; do npx tsx "$f"; done
```

**Definição de pronto de cada onda:** todo critério acima com o check correspondente **PASS**, e os
gaps do `19-FUNCTIONAL-GAPS.csv` fechados pelo `criterio_aceitacao` da própria linha. FAIL continua
significando **lacuna**, não erro de execução.
