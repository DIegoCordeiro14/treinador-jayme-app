# 03 — Auditoria metodológica do TREINAMENTO RESISTIDO (Coach EDN)

> Commit auditado: `afdae17` (main). Somente leitura: nenhum arquivo em `src/`, `supabase/`, banco ou config foi alterado.
> Testes isolados: `scripts/methodology-audit/training/t01..t04*.ts` (saídas em `.../training/out/*.log|json`).
> Lacunas: `docs/methodology-audit/_parts/gaps-training.csv` (IDs **TR-xx**). Técnicas: `04-EXECUTION-TECHNIQUES-AUDIT.md`.
> Matriz por exercício: `05-EXERCISE-METHODOLOGY-MATRIX.csv`.

## 1. Fontes e classificação

| Fonte | Acesso | Como foi usada |
|---|---|---|
| Curso EDN (Google Drive) | **inacessível** (login) | — |
| Instagram / YouTube do Jayme | inacessível nesta frente | — |
| Fonte secundária (`SECUNDARIA-skill-treinador-jayme.md`) | lida | Toda regra dela = **JAYME_INFERRED (fonte secundária, a confirmar)** |
| `EDN_SYSTEM_PROMPT` (`src/lib/ai-coach/index.ts:33-48`) | lido | Reproduz as mesmas regras da fonte secundária (aquecimento 2+, feeder 1-2, Top+Back-off, deload iniciante −10% carga / inter-avançado −50% volume). Não é fonte primária. |
| Registro metodológico do repo (`src/lib/edn-methodology/*`, `docs/EDN_RULE_MAPPING.md`) | lido | Nenhuma regra com `origin: 'edn_course'`; todas `pending_review`/`partially_verified` |
| Ciência externa | — | Citada só quando há certeza; senão "referência a confirmar" |

Parâmetros numéricos do app (MEV/MAV/MRV, % de aquecimento, −12% de deload etc.) = **EDN_ENGINEERING**, não "número do Jayme".

## 2. Como o treino é realmente gerado e executado (fluxo verificado no código)

```
Tela do plano (treinos/[id]/page.tsx:261)
  └─ POST /api/generate-workout (route.ts)
       ├─ filtros determinísticos: proibidos (310), condições físicas (325-333)
       ├─ generation-intelligence v2 → snapshot → volume/split/suitability/estagnação → TEXTO p/ IA (449-466)
       ├─ orchestrator v3 → prioridade/orçamento/equilíbrio → TEXTO p/ IA (538-551)
       ├─ IA (LLM) escolhe exercícios, séries, reps, descanso, notes  ← decisão final de volume/seleção
       ├─ reorderPlan (ordem determinística) (662)
       └─ validate v3 (resultado só devolvido; não repara) (676-677)
  └─ confirmAutoPopulate grava workout_exercises com notes:"" (page.tsx:384)   ← RIR/Top/Back-off da IA perdidos
  └─ se a IA falhar: generateFallback no CLIENTE (page.tsx:75)                  ← sem filtro de segurança
Execução (treinos/[id]/executar/page.tsx)
  ├─ autoSetTypes(sets) converte N séries em aquecimento/feeder/top/working (46-56, 120-125)
  ├─ GET /api/prescribe-loads → load-intelligence (carga por tipo) + set-progression (por posição)
  ├─ progression-engine.suggestProgression (feedback pós-exercício, 438)
  └─ grava session_sets (set_type, rir, prescribed_rir, rir_source='user_confirmed' sempre, 649-657)
```

### 2.1 Situação de cada motor do escopo

| Motor | Situação | Evidência |
|---|---|---|
| generation-intelligence, split-generation, suitability, muscle-volume-intelligence, stagnation, exercise-history, rotation | **Decide texto enviado à IA** (a IA pode ignorar) | route.ts:449-466 |
| orchestrator-v3, priority-allocation, priority-budget, effective-volume, balance-guard, movement-pattern, plan-quality-validator | **Texto p/ IA + validação só informativa** | route.ts:538-551, 676-677 |
| plan-postprocess, exercise-order, session-fatigue (só `exerciseFatigueCost`) | **Decide** (ordem) | route.ts:662 |
| load-intelligence, set-progression, deload-expiry | **Decide** (sugestão de carga na execução) | prescribe-loads/route.ts |
| progression-engine | **Decide** (próxima carga no feedback) | executar/page.tsx:438 |
| additional-set-engine | **Decide** (aviso ao adicionar série) | executar/page.tsx:200-204 |
| deload-engine | **Decide** via ação do coach `create_deload` | workout-actions.ts:273-331 |
| training-periodization-engine | **Só exibição** (athlete-360, calendário) | athlete-360/route.ts:281 |
| volume-analysis | **Só exibição** | api/volume-analysis |
| exercise-selector | só `getEffectiveObjective`, `getSexMuscleOrder`, `buildWorkoutRationale`; **`selectExercises` sem chamador** | route.ts:12-18 |
| workout-builder, exercise-role-engine, specialization, specialization-block, priority-response, set-type-engine, rir-rpe-engine, double-progression-engine, pr-engine, progression.ts (exceto XP), `computeSessionFatigue`, `distributeAcrossWeek`, `directSetsNeededForEffectiveTarget` | **Código morto em produção** (só testes) | grep sem chamador em `src/app` |
| `src/lib/edn-methodology/*` | **Sem efeito em produção** (só importado por `set-type-engine`, que é morto) — `docs/EDN_RULE_MAPPING.md` afirma o contrário | set-type-engine.ts:5 |

Consequência central: **o volume, a seleção e a intensidade finais são decididos pela IA**; os motores determinísticos chegam como texto e a validação pós-IA não bloqueia nem repara. Os únicos números que de fato chegam ao atleta deterministicamente são: ordem, tipos de série na execução, cargas sugeridas e deload via ação do coach.

## 3. Requisitos auditados (denominador = 45; técnicas no doc 04)

Legenda: **IV** implementado-validado (teste passou) · **P** parcial · **I** incorreto · **A** ausente · **NV** não verificável.

### 3.1 Princípios

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R01 | Série efetiva como unidade de estímulo (tensão) | P | Resumo conta só working/top/back-off (t02 PASS); gerador e histórico não (TR-01, TR-06) |
| R02 | Relação estímulo × fadiga por sessão | P | Só `exerciseFatigueCost` na ordenação; `computeSessionFatigue` sem chamador (TR-34) |
| R03 | Proximidade da falha por nível | I | RIR 2 padrão para todos, iniciante incluso (TR-05) |
| R04 | Sobrecarga progressiva | P | Dupla progressão funciona (t03 P1/P3), mas 3 motores divergem (TR-14) |
| R05 | Individualização por resposta | NV | `training_response_profiles` lido/gravado (route.ts:436-499), deriva de carga máxima mensal incluindo aquecimentos; efeito real depende de dados do banco |

### 3.2 Volume

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R06 | Alvo semanal por músculo para todo atleta | I | Sem histórico → `volumePlan` vazio (t01 A, E FAIL) (TR-08) |
| R07 | Direto × indireto | P | Motor existe; validador soma só diretas (tríceps 3 direto × 9,2 efetivo) (TR-10) |
| R08 | Aquecimento/feeder fora do volume | I | Histórico conta tudo: 5 vs 2,5 séries/sem (t01) (TR-06) |
| R09 | Sem dupla contagem Top + Back-off | P | `set-type-engine` correto mas morto; resumo da sessão OK (t02) |
| R10 | Séries prescritas = séries efetivas executadas | I | Peito 13 prescritas → 8 efetivas; 4 séries → 2 efetivas (t01/t02) (TR-01) |
| R11 | Priorização muscular determinística | P | Prioridade vira só texto; 3 regras textuais conflitantes (+30%, "40% do volume", "prioridade ≠ volume") (TR-12) |
| R12 | Volume de manutenção para não prioritários | A | Não há conceito; só piso MEV textual |
| R13 | Volume recuperável (MRV) individual | P | Landmarks por músculo × nível; série extra usa MRV fixo 22 (TR-25) |
| R14 | Resposta individual ao volume | NV | Derivação existe; depende do banco |
| R15 | Uma fonte de landmarks | I | 4 fontes divergentes (TR-11) |

### 3.3 Intensidade

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R16 | RIR planejado × realizado distinguíveis | I | RIR pré-preenchido com o planejado e gravado como `user_confirmed` (TR-04) |
| R17 | Falha não indiscriminada | P | Motores determinísticos nunca prescrevem RIR 0 (mín. 1 na última working); texto do avançado pede "RIR 0-2" em tudo (route.ts:381); nada impede RIR 0 em todas as séries |
| R18 | Separar carga × esforço × técnica | A | Não há campo de técnica/amplitude; progressão só olha kg/reps/RIR (TR-13) |
| R19 | RIR alvo por nível/exercício | I | Execução fixa 2 (t02) (TR-05) |
| R20 | RIR alvo do gerador persistido | A | notes descartadas (TR-03) |

### 3.4 Classificação de séries

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R21 | Vocabulário único | I | `aquecimento` (UI/banco) × `warmup` (motores) × `topset` (progression.ts); `set-type-engine` trata `aquecimento` como efetiva (t02) (TR-17) |
| R22 | Gerador prescreve tipos de série | A | Saída da IA só tem `sets` (route.ts:601) |
| R23 | Execução cria tipos coerentes | I | Top Set automático em todo exercício, inclusive isolado de iniciante (TR-05) |
| R24 | Back-off prescrito com carga | A | load-intelligence não emite `backoff`; sugestão por tipo não cobre back-off (TR-19) |

### 3.5 Seleção e substituição

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R25 | Segurança (proibidos/condições) | P | Via IA filtra (route.ts:310, 325-333); via fallback não filtra nada (t04) (TR-02) |
| R26 | Equipamento no ranking | IV | `rankBySuitability` zera fora do equipamento (t04 PASS; t01 E PASS) |
| R27 | Substituto compatível | I | 105/134 (78%) com mesma função; 18 de casa → academia (t04) (TR-21) |
| R28 | Manter exercício que progride | I | Progressão de reps com carga fixa → "plateau 7 semanas" → `replace` (t03) (TR-15) |
| R29 | Orientação técnica + mídia | P | Campos `description/tips/common_errors` só na biblioteca; mídia aprovada 0/134 (ref. 06/07) (TR-31) |

### 3.6 Organização das sessões

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R30 | Ordem composto → isolado, prioritário cedo | P | Correta com `is_compound` preenchido; com nulo, Crucifixo antes de Supino (t01) (TR-22) |
| R31 | Duração estimada | A | `sessionDurationOk` sempre `true` (orchestrator:95); só limite de exercícios/dia (TR-23) |
| R32 | Frequência 2 em grandes grupos (JAYME_INFERRED) | P | split-engine pontua 2x; fallback iniciante 3 dias = 1x/semana (t04) |
| R33 | Uma divisão coerente | I | 4 fontes de split (split-engine/texto, fallback, workout-builder morto, IA) (TR-24) |
| R34 | Fadiga sistêmica por sessão | A | `computeSessionFatigue` sem chamador |

### 3.7 Carga e progressão

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R35 | Carga inicial sem histórico | A | prescribe-loads devolve `noHistory`; não há protocolo de carga inicial |
| R36 | Dupla progressão | IV | P1/P3 coerentes nos 3 motores (t03) |
| R37 | RIR real na decisão | I | RIR nulo sobe carga; +1 rep com RIR 3→0 = "progressão" (t03) (TR-13) |
| R38 | Progresso real × piora técnica/amplitude | A | Sem dado de técnica/ROM |
| R39 | Incremento compatível com equipamento | P | `equipmentStep` nunca é passado; passos genéricos por faixa de carga |
| R40 | PR detectado/registrado | NV | `personal_records` só é escrito por `pr-engine` (morto, sem `user_id`); triggers fora do repo (TR-29) |

### 3.8 Periodização e deload

| # | Requisito | Status | Evidência / achado |
|---|---|---|---|
| R41 | Deload por sinais | P | `deloadSignal` existe; só roda quando o coach dispara `create_deload` |
| R42 | Deload por nível (fonte secundária) | I | Mesmo −40% séries/−12% carga para todos (TR-16) |
| R43 | Deload único e reversível | P | `create_deload` + `plan-maintenance` restauram; banner e `apply_deload` não aplicam nada |
| R44 | Fases do mesociclo modulam prescrição | A | Fase só exibida; regra por `semana % 5` (t03) (TR-27) |
| R45 | Especialização como bloco temporário | A | `specialization-block-engine` sem chamador |

### 3.9 Contagem

| Status | Qtde | % de 45 |
|---|---:|---:|
| Implementado-validado | 2 | 4,4% |
| Parcial | 15 | 33,3% |
| Incorreto | 14 | 31,1% |
| Ausente | 11 | 24,4% |
| Não verificável | 3 | 6,7% |

## 4. Achados principais (detalhe e solução no CSV)

| ID | Prioridade | Achado (resumo) | Prova |
|---|---|---|---|
| TR-01 | P0 | Execução transforma séries prescritas em aquecimento/feeder: 4 → 2 efetivas; peito 13 → 8/semana. O volume que o gerador "conta" não acontece. | t01, t02 |
| TR-02 | P0 | Gerador fallback (quando a IA falha) ignora proibidos, condições físicas e equipamento. | t04 |
| TR-03 | P1 | Plano salvo descarta `notes` da IA (RIR, Top/Back-off) e não cria `workout_exercise_sets`. | page.tsx:384 |
| TR-04 | P1 | RIR planejado pré-preenchido e gravado como relatado (`rir_source='user_confirmed'`). | executar:121-124, 655 |
| TR-05 | P1 | Iniciante recebe RIR 2 e Top Set automático em todo exercício (contradiz o próprio prompt "iniciante RIR 3-4" e `rir.beginner_safety`). | t02 |
| TR-06 | P1 | Histórico de volume conta aquecimento/feeder (2× no teste). | t01 |
| TR-07 | P1 | Volume semanal dividido por 90 dias fixos: 2 semanas de treino viram 0,6 série/sem (real ≈ 4). | t01 |
| TR-08 | P1 | Atleta sem histórico não recebe alvo de volume. | t01 A/E |
| TR-09 | P1 | v3 recebe plano vazio e manda a IA "elevar X para o piso (0 < 10)" e "cobrir padrões ausentes" para todo atleta com histórico. | t01 B/C/D |
| TR-10 | P1 | Validador mede séries diretas contra alvo "efetivo"; resultado não bloqueia/repara. | t01 |
| TR-13 | P1 | Progressão ignora piora de esforço e RIR ausente. | t03 |
| TR-15 | P1 | Ganho de repetições com carga fixa vira "estagnação" e troca de exercício. | t03 |
| TR-16 | P1 | Quatro caminhos de deload com números diferentes; nenhum diferencia nível como a fonte secundária. | t03 |
| TR-21 | P1 | 22% dos substitutos automáticos mudam a função; equipamento ignorado na substituição. | t04 |

## 5. Bloco a bloco — leitura metodológica

**Princípios.** O app tem os conceitos certos espalhados (série efetiva, RIR, fadiga, prioridade ≠ volume), mas eles vivem em motores que não decidem nada ou que a IA pode ignorar. O que chega ao atleta de forma determinística (tipos de série, RIR padrão, cargas) **contradiz** parte desses conceitos.

**Volume.** Não existe uma métrica única de "série efetiva semanal por músculo" usada ponta a ponta. O gerador fala em séries prescritas; o validador em séries diretas; o prompt em "efetivo com indireto"; a execução converte metade em aquecimento; o histórico soma aquecimento. Referência científica de relação dose-resposta entre séries semanais e hipertrofia: Schoenfeld, Ogborn & Krieger (2017, meta-análise, J Sports Sci) — os landmarks MEV/MAV/MRV usados são **EDN_ENGINEERING** (heurística), não fonte.

**Intensidade.** Fonte secundária (JAYME_INFERRED): working sets "aproximam-se e/ou chegam à falha"; aquecimento e feeder longe da falha; RIR como gestão de fadiga. O app não prescreve falha deterministicamente (bom), mas também não gradua RIR por nível/exercício e mistura RIR planejado com relatado — o que invalida qualquer aprendizado posterior a partir do RIR.

**Classificação de séries.** Coerente na tela (rótulos, resumo, descanso), incoerente entre gerador (não classifica), prescrição de carga (7-8 séries para 3-4 linhas) e motores de regra (vocabulário diferente). Back-off, prometido ao avançado no prompt e no `whyText`, não tem carga sugerida.

**Seleção e substituição.** A rotação preserva padrão em multiarticulares (supino → supino, puxada → barra fixa), mas falha em isolados de perna/ombro porque o grupo `legs` mistura quadríceps e posteriores e o classificador de padrão cai em `isolation` genérico (19 exercícios por fallback de nome). Equipamento não entra na substituição.

**Organização.** Ordem boa quando `is_compound` existe; o modo "intercalado" é só rótulo (mesma ordenação). Duração não é estimada (a auditoria estimou 33-41 min para o plano do t01 com 40 s/série + descanso — estimativa da auditoria). O cliente envia `minutesPerSession`/`focusMuscle` que a rota ignora.

**Carga e progressão.** Dupla progressão básica é consistente. Erros: RIR ausente libera aumento de carga; aumento de esforço é lido como progresso; reps na mesma carga não contam como progresso no snapshot (contradiz a fonte secundária, que cita progressão por repetições como progresso — e Plotkin et al., 2022, ensaio randomizado, "Progressive overload without progressing load?").

**Periodização e deload.** Fonte secundária (JAYME_INFERRED): iniciante −10% de carga mantendo séries/reps quando a progressão para por 2 microciclos; intermediário/avançado −50% de volume mantendo a carga. O próprio `EDN_SYSTEM_PROMPT` repete essa regra, mas o motor aplica −40% séries e −12% carga para todos; a prescrição de carga usa −10% do último top e o banner fala −50%/−20%. Fase do mesociclo só é exibida.

## 6. Testes rodados (saída real)

| Arquivo | Invariantes | Resultado |
|---|---:|---|
| t01-generation-volume.ts | 16 | 4 PASS / 12 FAIL |
| t02-set-classification.ts | 12 | 2 PASS / 10 FAIL |
| t03-progression-deload.ts | 10 | 1 PASS / 9 FAIL |
| t04-substitution-matrix.ts | 7 | 2 PASS / 5 FAIL |
| **Total** | **45** | **9 PASS / 36 FAIL** |

FAIL = o código viola a invariante metodológica esperada (é achado, não falha do teste). Fixtures: iniciante hipertrofia 3 d sem histórico; intermediário 4 d com 8 semanas; avançado 5 d com prioridade peito; 2 dias/semana; casa (halteres + peso corporal). Funções de tela (`autoSetTypes`, `defaultSets`, `generateFallback`) foram extraídas do arquivo real e transpiladas — o teste roda o código da tela, não uma cópia.

## 7. Não verificável nesta frente

- Conteúdo real de `is_compound`, `difficulty`, `objective_tags`, `tips`, `common_errors` no banco (CSV do catálogo não traz; não consultei o banco por regra do brief). A ordem e a matriz usam `is_compound` nulo e uma variante heurística.
- O que a IA de fato devolve (volume/RIR) — depende do LLM; só o contrato e o tratamento foram auditados.
- Triggers/funções SQL que possam gravar `personal_records`/`progressions` (só 9 migrações no repo).
- Regras primárias do curso EDN (Drive inacessível): tudo que vem da fonte secundária segue como JAYME_INFERRED.
