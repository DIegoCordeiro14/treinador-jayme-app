# 00 — Sumário executivo

**Auditoria científica, metodológica e de integração do Coach EDN**
Metodologia de referência: Jayme De Lamadrid / Escola dos Naturais. App no commit `afdae17` (`main`).
Esta é a **primeira execução**: auditoria e proposta. **Nenhum motor, dado, migração ou publicação foi alterado.** Toda implementação aguarda aprovação.

---

## Veredito em uma frase

O Coach EDN tem os blocos certos — motores determinísticos, um resolvedor de dados com proveniência, um portão de confirmação no Coach, um motor de segurança — mas **eles não estão ligados entre si nem às rotas que decidem**, e boa parte dos **números que o app apresenta como método não vêm do Jayme**: são escolhas de engenharia, algumas contrariando o curso. As falhas se concentram em **segurança** e em **fidelidade numérica**.

---

## Números da auditoria (com denominador)

| Dimensão | Resultado |
|---|---|
| Fontes identificadas | 4 (curso Drive, YouTube, skill-resumo, Instagram) |
| Fontes efetivamente analisadas | 3 — **curso (14 apostilas PDF)** e **YouTube (113 vídeos)** como primárias; skill como secundária |
| Fontes inacessíveis | Instagram (login); vídeos de aula do curso (sem transcrição) |
| Ensinamentos rastreados (vídeo/página) | **137** — 123 explícitos, 12 contextuais, 2 inferidos (`02-JAYME-EVIDENCE-MATRIX.csv`) |
| Técnicas de execução inventariadas | 9 (drop set, rest-pause, bi-set, parciais, isometria, etc.) |
| Motores mapeados | 48 no `12-ENGINE-DEPENDENCY-MATRIX.csv` (de ~200 arquivos em `src/lib/edn`) |
| **Requisitos avaliados** | **206** |
| — implementado e validado | **20** |
| — implementado parcialmente | **73** |
| — implementado incorretamente | **55** |
| — ausente | **50** |
| — não verificável | **8** |
| Técnicas de execução implementadas | **0 de 9** (existe só texto com o nome) |
| Ensinamentos × app | 15 conferem · 9 parciais · **62 divergem** · 31 ausentes · resto n/d |
| **Lacunas registradas** | **162** — **15 P0**, 71 P1, 60 P2, 16 P3 (`19-FUNCTIONAL-GAPS.csv`) |

Fidelidade e integração são apresentadas **separadamente** (`20-` e `21-`). Não declaramos fidelidade de 100%: o Instagram e os vídeos de aula não foram lidos, e as legendas do YouTube são automáticas.

---

## Os 15 problemas P0 (segurança / inconsistência crítica)

**A. Restrição física não trava nada (o mais grave)**
- `CA-01` / `SF-02` / `SF-06` — o motor de segurança do cardio procura a lesão por palavra em **português** ("joelho"), mas o banco grava em **inglês** (`knee`, `shoulder`, status `recovering`). Resultado: joelho em reabilitação recebe corrida e tiros; ombro/coluna caem no ramo "membro inferior". Os testes antigos passam porque usam "joelho".
- `CA-02` — o plano de cardio nem recebe as condições físicas; a segurança é só exibida.
- `SF-01` — depois do "Aplicar", o Coach trocou leg press por agachamento livre com o joelho restrito (`ok:true`). Nenhuma ação do Coach consulta `physical_conditions`.
- `SF-03` — o pré-treino sugere +2,5% de carga sem ler condições/desconforto.
- `SF-04` — condição com confirmação **nula** é tratada como confirmada (`!== false`, e o POST grava `true` por padrão).
- `SF-05` — há quatro implementações de segurança divergentes; o "portão universal" (`training-safety-gate`) **não é importado por ninguém**.
- `TR-02` — quando a IA falha, o gerador reserva (no cliente) ignora exercícios proibidos, condições e equipamento.

**B. Números inventados ou sem porteiro**
- `CA-03` — o cardio que aparece no calendário é escrito por **LLM**, sem motor, sem checar restrição ou recuperação (o próprio prompt dá "HIIT 15 min após o treino" como exemplo).
- `CA-04` — a FCmáx exibida como "medida" é a **maior FC média ÷ 0,92**; existe `max_hr` real e não é usado. Distorce todas as zonas.
- `NU-01` — a meta calórica **não tem piso**: mulher de 48 kg em corte recebe 996 kcal, abaixo da própria TMB, sem alerta. O curso é explícito: corte drástico come músculo.
- `NU-02` — `/api/generate-nutrition` grava a meta calórica **sem confirmação** e com um TDEE diferente do `/api/autopilot`, furando o portão de confirmação.
- `TR-01` — a tela de execução reclassifica séries prescritas como aquecimento/feeder e **subconta o volume efetivo** (13 → 8 séries de peito). O curso manda contar só as séries de trabalho — mas o app erra para o lado oposto aqui.
- `PR-05` — ações do Coach **não são idempotentes**: aplicar um deload duas vezes corrompe a linha de base (`pre_deload_sets`).

---

## Fidelidade ao método: o que o curso confirmou e o que o app contraria

Com as apostilas (fonte primária) deu para separar o que é Jayme do que é engenharia:

**O app segue o Jayme em:** volume como primeira decisão + dupla progressão; frequência 2 para grupos grandes; estrutura Top Set + Back-off; RIR como linguagem de intensidade; registrar sem obsessão; superávit controlado por objetivo.

**O app diverge do curso (fonte primária) em:**
1. **Landmarks de volume** — o curso usa faixa plana **10–20 séries/grupo/semana** (10 iniciante, 20 avançado). O app usa `MEV 8 / MAV 12–18 / MRV 22`; o **22 não tem base** no curso. *(TR-08/11/25)*
2. **Contagem de volume** — o curso manda contar **só as séries de trabalho**; o app conta aquecimento/feeder. *(TR-01/06)*
3. **Proteína** — curso: **1,6–2,2 g/kg**, sem ganho acima. O app usa **2,4 g/kg** na definição. **Contraria o teto oficial.** *(NU-10)*
4. **Carboidrato** — o app trava alvo **40–50%**; o curso trata carbo como **sobra**, flexível. **Sem fonte.** *(NU-11)*
5. **Avaliação diária × semanal** — o curso prega **saldo semanal**; o app julga por dia e tem a aderência por macro como código morto. *(NU-09)*
6. **Progressão** — o curso conta **+repetições na mesma carga** como progresso; o app chama isso de "platô de 7 semanas" e manda trocar o exercício. *(TR-15)*

**Números que o curso FIXA e o app deveria usar como fonte** (hoje marcados "sem fonte" no código): deload **−10% carga (iniciante) / −50% volume (interm./avançado)**; estagnação = **2 microciclos** sem progredir; superávit por nível **+10–20% / +5–10% / +2,5–5%**; gordura **15–30%**; aquecimento **3–4 séries** em escada 50/70/80/90% (não contam no volume). *(Ver `20-METHODOLOGY-COVERAGE-SCORE.md` e `_parts/evidence-course-notas.md`.)*

**Sem fonte em nenhum lugar (engenharia pura):** toda a parametrização de **cardio** (zonas, 80/20, meta fixa de 20 km, +10%/semana, Karvonen) — o Jayme tem posição **qualitativa** sobre cardio (NEAT primeiro, não emendar cardio intenso após musculação), mas **nenhum número**. RIR fixo por tipo de série, incrementos de carga e os percentuais de feeder também não têm fonte.

---

## Integração entre domínios

Resumo do `21-INTEGRATION-SCORE.md`: os módulos agem como motores isolados. Seis construtores de estado do atleta dão **dois pesos diferentes** para o mesmo atleta; a recuperação é calculada de quatro formas (52 "baixa" no pré-treino × 79 "boa" na Central); um `event-bus` existe mas **não tem assinantes** — nenhuma mudança reavalia o planejamento no servidor; e `decide()` chega a mandar "descansar" e "cortar calorias" ao mesmo tempo, sem uma visão de carga global. Já existe um orquestrador (AOS) com hierarquia — a proposta (`13-`) é **ligar o que existe**, não criar motor novo.

---

## Testes

Cada frente rodou scripts isolados (`scripts/methodology-audit/**`, com `npx tsx`, sem banco e sem rede), chamando os motores reais com dados sintéticos. Os "FAIL" **são as próprias lacunas** (o código viola a invariante), não erros de execução: treino 9/45 ok, descanso 4/19, nutrição 74/110, cardio 12/46, integração 5/50. Os testes que **já existiam** no repo passam (ex.: `test-coach-action-preview` 41/41) — mas cobrem unidades isoladas, não a integração nem os achados acima. Detalhe em `18-TEST-RESULTS.md`.

---

## Recomendação

Tratar como três ondas (detalhe e critérios de aceitação em `22-IMPROVEMENT-ROADMAP.md` e `25-ACCEPTANCE-CRITERIA.md`), **sem tocar no app até você aprovar**:
1. **Onda P0 — segurança:** unificar o vocabulário de condição (inglês/status), fazer **toda** prescrição (treino, cardio, Coach, pré-treino) passar por um único portão de segurança, pôr piso calórico, fechar o portão de confirmação da nutrição, tornar as ações do Coach idempotentes, e nunca mais apresentar número estimado como medido.
2. **Onda P1 — fidelidade e integração:** fonte única de peso/recuperação/objetivo; alinhar os números ao curso (volume 10–20, proteína ≤2,2, carbo flexível, saldo semanal, deload por nível, progressão por reps); registrar no `source-registry` o que é do Jayme e o que é engenharia; ligar os eventos de reavaliação.
3. **Onda P2/P3 — individualização e técnicas:** implementar de verdade as técnicas de intensidade, o descanso específico por série, e a explicação integrada das decisões.

Nada aqui promete views, renda ou resultado clínico; as simulações são sintéticas, não previsões.
