# 06a — Notas de evidência metodológica de execução (Fase 24 · animações)

Companheiro de `06-METHODOLOGY-VALIDATION.csv` (175 orientações). Objetivo: dizer, para cada orientação de execução que a animação vai mostrar, se ela foi **lida numa fonte do Jayme**, se existe **só no app** ou se **não há fonte nenhuma**.

Regra aplicada em todas as linhas: nada é atribuído ao Jayme sem ter sido lido numa fonte dele. Texto que só existe na tabela `exercises` ou no código fica como `declarado_no_app_sem_fonte`.

Data da leitura: 2026-12-08. Somente leitura; nenhum código, migração ou dado alterado.

---

## 1. Resumo numérico

| Nível de evidência | Linhas |
|---|---:|
| `verificado_na_fonte` | 37 |
| `declarado_no_app_sem_fonte` | 88 |
| `nao_verificado` | 50 |
| **Total** | **175** |

| Tipo de fonte | Linhas |
|---|---:|
| `tabela_exercises` | 102 |
| `drive_video_nao_transcrito` | 32 |
| `drive_pdf` | 29 |
| `repo_doc` | 6 |
| `skill_local` | 4 |
| `drive_doc` (imagem do glossário) | 2 |

| Impacto na animação | Linhas |
|---|---:|
| define pose/trajetória que a animação PRECISA mostrar | 147 |
| só instrução textual | 14 |
| não afeta a animação | 14 |

**Leitura honesta do resultado:** das 147 orientações que definem pose/trajetória, só ~20 têm fonte do Jayme, e quase todas essas são "qual músculo é o alvo deste padrão de movimento" (apostila *Escolha dos exercícios*). A **única** orientação de gesto escrita pelo Jayme nas apostilas é: *bloquear as escápulas e empurrar com o peitoral* no supino. Todo o resto do detalhe postural (ângulo de banco, pés, cotovelos, amplitude, pegada) vem da tabela `exercises` do app e **não tem rastreio de fonte**.

---

## 2. Inventário das fontes consultadas

### 2.1 Google Drive — pasta "🏋️Escola dos naturais" (`1FiQoW40kG8uDx6DkMsWwYX3pvrFog9Ga`)

Listagem completa: 3 páginas de resultados (~210 itens), 13 subpastas de módulo + "Biblioteca de Execução de Exercicios" (7 subpastas). Conector Google Drive funcionou (leitura de PDF e imagem); vídeos MP4 retornam conteúdo vazio (sem transcrição disponível).

#### PDFs e imagens lidos nesta tarefa

| Id | Título | Tipo | O que contém de execução |
|---|---|---|---|
| `1CTe-i5G2Jcvz3ZFEbOz2CWyOrVLyKIn9` | Escolha dos exercicios.pdf | drive_pdf | **Fonte mais útil.** Padrões de movimento com músculo primário/secundário (empurrão/puxão horizontal e vertical, dominante de joelho/quadril, crucifixos, isoladores). Tipo de exercício × objetivo (livre = força, guiado/mono = hipertrofia). Ordem na sessão. Pontos fracos = dificuldade técnica; menção explícita a "bloquear as escápulas e empurrar com o peitoral". "Pump não é eficiência". |
| `1hKvqWzHdufKFfFq49w3tWlLGvbIheOPt` | Tipo de séries.pdf | drive_pdf | Warm-up/feeder/working/top/back-off. **Única menção a cadência**: 1ª warm-up explosiva a 40%, seguintes mais lentas, pausa opcional no topo da concêntrica. |
| `1a4UG5zTV2-bQLYP5fwRRXZ22V4-DQNjR` | Progressão de Carga (entenda agora) (1).pdf | drive_pdf | Técnica como progresso; 5 modelos de progressão; **pausa isométrica no sticky point** (agachamento, supino); deload −10% / −50%. |
| `1hfV8D8TTPePB2vF4479Zwmiu1bS92szV` | Volume de treino (entenda).pdf | drive_pdf | Volume **qualitativo** (técnica, transferência ao músculo-alvo); 10–20 séries/semana; contagem primário/secundário. |
| `1YxIPHJK5GieZOAyfycZwvtmUCRg_AcRs` | Montando um treino do 0.pdf | drive_pdf | Escada de aquecimento 50/70/80/90 %; tabela reps × RPE por tipo de exercício; RPE↔RIR; "AMRAP com boa técnica". |
| `1Fss8JttsF1b9FeEqe3BiMMweqQF6Fn8a` | Estretégia para a ordem dos exercicios.pdf | drive_pdf | Conteúdo **idêntico** ao anterior (há também a cópia `1WwEZreLUZJVks7M4vf10E4Cueh1Kx58q`). |
| `1F7EgGWHlB-Rx1-RABfWe5vXYC3cSI9rl` | Glossário 1.jpg | drive_doc (imagem) | Ciclos, RIR. Nada de execução. |
| `1v_pUOh8phFMiLobdeQetlaLHBv6wyz-5` | Glossário 2.jpg | drive_doc (imagem) | Dropset, rest-pause, tipos de série, níveis, dupla progressão. |
| `1rcqFcruVef1hfpZBA_FxQJ6VgPXwtpBb` | Glossário 3.jpg | drive_doc (imagem) | Periodização, macros. Nada de execução. |
| `1B0xcLuvbT30Cc4rmwO3myCzkTiI9bZ-d` | Glossário 0.jpg | drive_doc (imagem) | Sem texto extraível (capa). |

PDFs do curso **não relidos** nesta tarefa porque já estão resumidos em `docs/methodology-audit/_parts/evidence-course-notas.md` e a busca `fullText` por *escápula / excêntrica / amplitude / execução / cadência* não os retornou: Divisão de Treino (`1P1fY8L5K6k0cnQ0P22Ec-RVt0KUZORie`), Entrando mais a fundo (`1l_q1mvb7pYNfr9seaM34QpMbL550CzXf`), Periodização (`1oC0-bo_orraCkN3EHy_t-lYfkEF1e_Hg`), Periodização na prática (`1b9zZ5pBIP3fHypFsPT9OvyM8KeFKxnhS`), Quantas vezes treinar na semana (`1b0kLslknSETGBM5TaMDZgHZhx6nvZwQO`), Ser natural x Ser hormonizado (`1rthNokhq-eW0gRuZNV0EwwY1iZH03--g`), O que não te contaram sobre dieta (`1cXF7MKFIyDd6-iFXhVOtDHelWkZa8Dld`), planilha de autoavaliação (`1thsCN5nvI1FP9_NSOnLJavDfp4wmhQ_v`), infográfico "Quando aumentar o volume" (`1seQwB2H5lPFgMIhufdCpsh6fBJQOTo_T`).

Busca por título "Intensidade": só vídeos (não existe apostila "Intensidade" separada; o conteúdo está em *Tipo de séries.pdf*).

### 2.2 Repositório

| Caminho | Uso |
|---|---|
| `docs/EDN_SOURCE_REGISTRY.md`, `src/lib/edn-methodology/source-registry.ts` | Registro de fontes (desatualizado: ainda marca o Drive como `auth_required`; nesta tarefa o Drive estava acessível). |
| `docs/EDN_METHODOLOGY_AUDIT.md`, `docs/EDN_RULE_MAPPING.md` | Conformidade de motores; nada sobre execução. |
| `docs/methodology-audit/01-SOURCE-INVENTORY.md` | Inventário anterior (apostilas + 113 vídeos do YouTube com legenda automática). |
| `docs/methodology-audit/04-EXECUTION-TECHNIQUES-AUDIT.md` | Confirma: 0/9 técnicas de intensidade implementadas; `description/tips/common_errors` só no banco, exibidos só na biblioteca. |
| `docs/methodology-audit/_parts/evidence-{A,B,C,D,course}.csv` e `-notas.md` | Evidências já extraídas. Usadas como `repo_doc`: EV-A-13, EV-A-25, EV-B-04, EV-B-10, EV-B-11, EV-B-26 (legendas automáticas do YouTube — classificadas no repo como JAYME_EXPLICIT, mas **não** são transcrição oficial). |
| `docs/methodology-audit/05-EXERCISE-METHODOLOGY-MATRIX.csv` | Coluna "orientação técnica": confirma que o conteúdo técnico não é verificável no repo. |
| `src/lib/edn/additional-set-engine.ts:70` | "Série corretiva — prioridade em técnica/amplitude" (conceito do app). |
| `src/lib/ai-coach/index.ts:40,46` | Prompt cita isometria no sticky point e isométricos por tempo. |
| Nenhum arquivo em `src/lib/edn/**` ou `src/lib/edn-methodology/**` contém orientações de execução por exercício (grep por escápula/excêntrica/amplitude: só o `additional-set-engine`). |

### 2.3 Tabela `exercises` (Supabase, projeto `udetswmnejfqtetvjpjz`)

SELECT somente leitura: **134 exercícios**. 72 têm `tips`/`common_errors` preenchidos; **62 têm tips e common_errors vazios** (quase todas as variações "na máquina", "na polia", "no smith" e as duplicatas). Nenhuma linha tem `movement_pattern` preenchido (todas `null`). Nenhum campo de origem/fonte.

### 2.4 Skill local `treinador-jayme`

`C:/Users/diego/.claude/skills/synced/1f163eb6-…/treinador-jayme/SKILL.md`. Fonte **secundária** (resumo sem citação de aula). Cobre volume, intensidade, tipos de série, progressão, frequência, divisão, periodização, nutrição. **Não traz nenhuma orientação de execução por exercício.** Os três pontos que coincidem com apostilas (warm-up explosiva/cadência lenta; pausa isométrica em agachamento/supino; melhoria técnica como progresso) estão registrados no CSV como `skill_local` com nota de coincidência.

### 2.5 Não consultado (por regra da tarefa)

Instagram e YouTube não foram raspados. As referências a vídeos do YouTube no CSV vêm exclusivamente dos CSVs já existentes no repo.

---

## 3. Vídeos existentes no Drive, não transcritos

O conector retorna `fileContent: ""` para todos os MP4 (sem faixa de transcrição). Lista para o usuário decidir o que transcrever. **Prioridade = os da Biblioteca de Execução**, que são exatamente as demonstrações que as animações vão substituir.

### 3.1 Biblioteca de Execução de Exercicios (`1bYD_F1o2A_c3xjGTlLRg_oDs4qTx6ITj`) — 38 vídeos

**01 - Peito** (`1OvwonPuJK9U-Gf6IH6UovfQPL-FUI60C`)
- `1C4RQxIl5IwjyoBYCE6lonlfxEhAcfiDu` 01 - CRUCIFIXO NA MAQUINA
- `1GiacVAW0OSBuCPFFVWQAN5aKtXXxgSjG` 02 - SUPINO RETO COM BARRA
- `1KQlPGyrokKsAmbrSLtWVhZXZbUFWUKIi` 03 - CRUCIFIXO COM HALTER
- `1vGKoOuwlbEgVIxbxUmPq0SUN4cTqB1RU` 04 - CROSS OVER NA POLIA
- `16VH3_0uO04Z9AMPKnpXOCAOl8CSlwozZ` 05 - CROSS OVER
- `1VFi0OhtjEV_C5D9mRm88R211S_3WMgFN` 06 - SUPINO COM DEAD STOP
- `1MElHg2Zg343jfYPeBcUrtxXvh7b6jmI4` 07 - SUPINO INCLINADO COM HALTER

**02 - Inferior** (`16Xht8ZmZMSdO1cOlU5rD7pQx3BQeE0jQ`)
- `1EnNq9yBcGhLzlwB9pRTS6dez1Zqwb1rQ` 01 - BULGARO NO SMITH
- `1pJqnM8rOtzQGpdGEvp89ck8uso6jEy0w` 02 - ELEVAÇÃO PELVICA
- `1d4yt1HELpjzaKWCU5P63gL2uRXxyOYbk` 03 - LEG PRESS HORIZONTAL
- `19Lptt6UCjhdPkKK0fUHtdxCBT4srLLno` 04 - AGACHAMENTO LIVRE (PARTE 1)
- `1EmHcQncmW5vktnG84FEo-67LgNMhKVZN` 05 - AGACHAMENTO LIVRE (PARTE 2)
- `1Vz98hcGux6njRH4XdUQIIpnbYg9Lcweq` 06 - STIFF
- `1Rxiu4EHknO5trVPUZBmOc7xE8wEdpq5D` 07 - PANTURRILHA EM PE

**03 - Costas** (`1DIT34WE1sX3Gd_NNDgX5zgfrOrwI8w-N`)
- `1oeLGhFgB1dOqbccz0gwa-5hrDPWesZFf` 01 - REMADA HALTER APOIADO NO BANCO INCLINADO
- `1xbHMmU10h_KpyqhZAd6hEhrN7nDyiL8t` 02- PUXADAS
- `1winBP955JLWoXA07qh2h8Uvcz46ghZPt` 03 - REMADA BAIXA TRADICIONAL
- `14ngAJqc-CelZRvcj79GgNiUG-WT23s1N` 04 - REMADA NA MAQUINA
- `1X42N6xuxjQ_HKU3RFhGjIuwhHyghdJlw` 05 - REMADA CURVADA COM BARRA
- `19NedcNnGACn8VWD0RXRJflI6ckK7Navf` 06 - RACK PULL
- `1hW-nJFdGejTQMBIRb7-1cwNoxeD-ybgT` 07 - PUXADA UNILATERAL
- `1AfjqonxF6igIcG7wagBbZdFdWKyK9QJS` 08 - PULLDOWN
- `1mOk2l0IH8f9HuYvE9U8BnsuMjhKHLlI5` 09 - PUXADA TRIANGULO

**04 - Braços** (`1AHS9kusPYtKAZ6wJ3hzugbNJiGFj0JK7`)
- `1uNeYCwSUPA-cjqiYJllQjs93-FObxXwx` 01 - TRICEPS TESTA
- `1eZN13AKU5sje2JpmHtN7sEcFAmn6NPGU` 02 - ROSCA DIRETA COM BARRA
- `138lQaJy_FiKyf_I-rSeijA_Znc33uwwQ` 03 - ROSCA DIRETA COM BARRA COM PARADA MORTA
- `1KCRzbdaANrTo6VvrNG8NW-WQJpewEiYc` 04 - ROSCA UNILATERAL COM POLIA NA MAQUINA
- `1jAYBDVVTZJpE_w7W32_OH4LE_oOZTg-R` 05 - PARALELA LIVRE
- `1wG7enKUVHeP2P_8HxJJZtH2sqhbDomOj` 06 - ROSCA DIRETO NO BANCO INCLINADO
- `17J8iRREdp8aKYyD62myIPWhQ8ioCkFiV` 07 - PARALELA NA MAQUINA
- `1jpt80SVCX6SlPujRj8exTwxTrqseYzK1` 08 - ROSCA ARANHA
- `1TNYAxfSVzu1HLlEc0Y2MG-pS446VqdZ1` 09 - TRICEPS TESTA NA POLIA

**05 - Ombros** (`1YtU-lZluULDKyIzk5N7UoaX_zfa_OF9b`)
- `1MOYCcjVpl4Qol53yx1pLSMsFVhVcNnfq` 01 - ELEVAÇÃO LATERAL NA POLIA
- `1T_TfhECpTTA0_utPh8LdjYz-oxgTcgeQ` 02 - CRUCIFIXO INVERSO NA MAQUINA
- `1NaoswZsD5LdJz8N1XCVebM9KzcF7HLW9` 03 - ELEVAÇÃO LATERAL COM HALTER
- `1E-tGsA6PkuXbzxbBztpPdrVBDxREcNcN` 04 - PRESS MILITAR COM BARRA
- `1jy2XodxTok6Z2kZpxq3IpvL1zkZwj7BW` 05 - FACE PULL

**06 - Abdomen** (`1FLSmuZLGW1LpRCTd-h5in21qHnQboHYv`)
- `1neH1rKQftCYD1O0ElFPvyXPjl6BFy7Oo` 01 - ABDOMINAL INFRA NA PARALELA
- `1tEvD7UGaNPxmsjerHYLQA5NbhnwpA4Mf` 02 - ABDOMINAL CRUNCH

**07 - Mobilidade - Alongamento** (`1OPA8liCTzHhf7DXS2LazlxEkG1WafH-d`)
- `14nHYo3dhFeaQVG3h_lUbj-0QEnhKxUKI` 01 - SUPERIOR - MOBILIDADE E ALONGAMENTO
- `15DgHhya3nZUOa28ju01eTgxFZnbwpcK1` 02 - INFERIOR - MOBILIDADE E ALONGAMENTO

### 3.2 Aulas teóricas com provável conteúdo de execução

- `1UPIkG-_3dvrogqLGc1tpJamTqppu-llB` 03 - CONEXÃO MENTE E MUSCULO (módulo 02) — **alta prioridade**: é o lugar natural para "como executar".
- `1HAf3d1FRQGV4auZ_XscymD9ewGtn2fBV` 01 - INTENSIDADE NO TREINO (módulo 02)
- `1f0SSg-Yh0WnVUJjdwqGeu9Ap5SaWnKN-` 02 - TECNICAS DE INTENSIDADE (módulo 02)
- `1CDaJjbhlLB1L5SJEEQ5F7bep5_SmXRpy` 04 - TIPO DE SERIES (módulo 02)
- `1VoZLk0Z_1SWmskxkl1PKS15qNY4rn1pw` 05 - CARGA X ESFORÇO (módulo 02)
- `1fuS15ml112d5oPn-TTypo7_DMbWZg7_X` 01 - ESCOLHA DOS EXERCICIOS (módulo 05)

### 3.3 Demais aulas (sem expectativa de execução; listadas para completude)

Módulo 00: INICIO (`1gOJ6UOcMbcoGNpRLKmexDDaQ5NNmlBi1`), COMO FUNCIONA A ESCOLA (`10N3GZH2k7Se-_MEkFHrDmqTW4uKgBe71`), QUEM SOU EU (`1a3oPdfJKy3Pb0Sa2-7H3kBAZBCpUVz3X`), COMUNIDADE (`1U-pkfpzHUAg6j6-GvSzHNyPDaxdSXog6`). Módulo 01: Ser natural x hormonizado (`1rfW_TDAHQo-foYD0eXPp07znH616UwGQ`), VOLUME DE TREINO (`140neEKVmvNXq7sz3f3F2Pps4uqMLiq3d`), QUANTAS VEZES TREINAR (`1t93hDpt6PR4HYgVMNz3iHcspAxOelaA3`). Módulo 03: AUTOAVALIAÇÃO (`1vr61baZtsWXpg7CZlFri22ozlCrrOYp1`). Módulo 04: PROGRESSÃO DE CARGA (`1M_3fwExfBawL8MfGSYseiq8OSfOuZw3J`). Módulo 05: DIVISÃO DE TREINO (`1v8IDi4_UauCkRCwtoYyEhqQtvkNkz5Hq`), ENTRANDO MAIS A FUNDO (`1o9zLmuPW1xTp_1fZ-GKKLlnwXUxuQFG8`), ORDEM DOS EXERCICIOS (`1keeUAOq5pPR9Dnpw3gFfhccfXCg3Lai1`). Módulo 06: PERIODIZAÇÃO 1/2/prática (`1pc5kjXsk4o2X8ma7XMeHDqBk3771_d44`, `1G9vMlGgg3wa_LMVQaOTtb8MrHIcKrjrP`, `1DJQg5qcdMozP0RNmDrSQUdwQucY0Po6p`). Módulo 07: REVISANDO (`1dhLXwDOdwrXL5d8lU9aB2xOTGSll_O-4`). Módulo 08: MONTANDO O TREINO DO ZERO (`1Cg6uJJDkW0m4AtwmMAy8do-uGQRzX2qh`). Módulo 09: dieta (`1fiy5q32Ki4JO-wDkqcRjTaImsCvpnUq7`, `1R7HAl7wIPKAnNYYW2TvSMTQw6zyRdkAe`, `1wTi7XX35lSgZ42TpIQ7RzHAXsRONCrVE`). Módulo 10 (Nutrição – Mandamentos): pasta listada sem arquivos retornados na busca.

---

## 4. Lacunas por família

| Família | Apostilas (gesto) | Apostilas (músculo-alvo) | Vídeo na biblioteca | Tabela `exercises` | Veredito |
|---|---|---|---|---|---|
| Supino barra | **Sim** — bloquear escápulas, empurrar com o peitoral | Sim (peitoral; delt. anterior + tríceps) | Sim (reto; dead stop) | Sim | Única família com gesto verificado. Tudo além das escápulas é app. |
| Supino halteres / inclinado | Não | Sim (inclusive "variações com inclinação") | Sim (inclinado halter) | Sim (ângulo 30–45° é do app) | Ângulo de banco sem fonte. |
| Supino máquina / pegada fechada | Não | Sim (máquinas incluídas no padrão) | Não | Máquina: vazio; fechado: só app | Material não cobre o gesto. |
| Agachamento livre | Não | Sim (quadríceps + glúteo; eretores) | Sim (2 partes) | Sim | Profundidade, pés, joelhos: só app. Sticky point/pausa: verificado. |
| Agachamento frontal | Não | — | Não | **Não existe na tabela** | Material não cobre. |
| Agachamento Smith / búlgaro | Não | Sim (variação de agachamento) | Sim (búlgaro no Smith) | Smith: app; búlgaro halter: app; búlgaro Smith: vazio | Só app. |
| Levantamento terra / stiff | Não | Sim (glúteo, isquios, eretores; retratores da escápula) | Só rack pull e stiff | Sim | Gesto só app. |
| Remada curvada pronada | Não | Sim (região escapular > dorsal) | Sim | Sim (ângulo 45°–paralelo é app) | Gesto só app. |
| Remada curvada supinada | Não | — | Não | **Não existe na tabela** | Material não cobre. |
| Remada unilateral / baixa | Não | Sim | Sim (apoiada no banco inclinado; baixa tradicional; máquina) | Sim | Gesto só app; variante do curso (apoiada) difere da tabela. |
| Puxadas | Não | Sim (grande dorsal) | Sim (4 vídeos) | Frontal/aberta/supinada: app; triângulo/neutra/corda: vazio | Gesto só app. |
| Desenvolvimento | Não | Sim (deltóides; tríceps) | Só press militar barra | Barra/halteres/Smith/Arnold: app; máquina: vazio | Gesto só app. |
| Elevação lateral | Não | Só classificação ("elevações de ombro") | Sim (halter e polia) | Sim; máquina vazio | Gesto só app. |
| Roscas | Não | Só classificação | Direta, parada morta, inclinada, unilateral polia, aranha | Direta/martelo/Scott/inclinada: app; máquinas/polias: vazio | Gesto só app. "Parada morta" não modelada. |
| Tríceps | Não | Só classificação | Testa (barra/polia), paralelas | Corda/testa/pulley/francês/coice: app; máquina/polias: vazio | Gesto só app. |
| Leg press | Não | Sim (dominante de joelho) | Só horizontal | 45°: app; horizontal/unilateral: vazio | Gesto só app. |
| Cadeira extensora / flexora | Não | Sim (quadríceps; isquios) | Não | Sim; unilateral vazio | Gesto só app. |
| Panturrilha | Não | Só classificação | Em pé | Sim; Smith vazio | Gesto só app. |
| Core | **Não** | **Não** (não é padrão listado) | Infra paralela, crunch | Sim | Material não cobre. |
| Respiração (todas) | Não | — | — | Só abdominais/prancha | Material não cobre. |
| Cadência em segundos (todas) | Não (só "mais lenta" no warm-up) | — | — | "2-3 s" em 2 exercícios | Número do app, sem fonte. |

Exercícios da tabela com `tips`/`common_errors` vazios: 62 de 134. Lista completa de ids nas observações do CSV (linhas `nao_verificado` com fonte `tabela_exercises`).

---

## 5. Princípios gerais de execução com fonte (critério de aceite para TODAS as animações)

Só entram aqui princípios **lidos** em fonte do Jayme. Cada um vale como critério de aceite transversal.

1. **Técnica é parte do volume (qualitativo); a animação mostra a técnica que transfere ao músculo-alvo.**
   Fonte: *Volume de treino (entenda).pdf* (`1hfV8D8TTPePB2vF4479Zwmiu1bS92szV`): "A parte qualitativa representa a forma como é levado a cabo esse volume: [...] a técnica realizada [...]"; conclusão: "a sua técnica, a sua transferência ao grupo muscular objetivo". Reforço: *Progressão de Carga.pdf* ("corrigiu a sua técnica" = progresso). Repo: EV-B-11.
   **Aceite:** cada animação destaca o grupo primário do padrão (seção 2 do CSV) e não mostra compensação que transfira o esforço para outro grupo.

2. **Escápulas estáveis nos empurrões (supino): "bloquear as escápulas e empurrar majoritariamente usando o peitoral".**
   Fonte: *Escolha dos exercicios.pdf* (`1CTe-i5G2Jcvz3ZFEbOz2CWyOrVLyKIn9`), seção Pontos fracos. É a única orientação de gesto escrita pelo Jayme; vale para toda a família de empurrão horizontal.
   **Aceite:** em supinos (barra, halteres, inclinado, máquina, fechado) a escápula não se move durante a repetição. Para remadas/terra a apostila cita "retratores da escápula" como músculo envolvido, não como instrução — não extrapolar.

3. **Controle excêntrico e concêntrica intencional contam como progresso.**
   Fonte: repo `evidence-B.csv` EV-B-10 (legenda automática do vídeo KSm4LeXNQ7g, ~14:00): "melhor controle excêntrico e maior tempo sob controle também são progresso". Complemento: *Tipo de séries.pdf* pede "cadência mais lenta" nas warm-ups após a primeira.
   **Aceite:** a animação não mostra excêntrica "em queda"; nenhuma cadência em segundos é prescrita (os "2-3 s" da tabela são do app).

4. **Sticky point identificável em agachamentos e supinos (pausa isométrica como modelo de progressão).**
   Fonte: *Progressão de Carga.pdf* (`1a4UG5zTV2-bQLYP5fwRRXZ22V4-DQNjR`): "Stcicky point é o momento do percorrido onde requere o nosso maior esforço [...] Muito interessante em exercícios multiarticulares como os agachamentos e supinos." Repo EV-B-04 localiza a pausa "na transição entre a concêntrica e excêntrica".
   **Aceite:** animações de agachamento e supino têm um frame de transição excêntrica→concêntrica onde a pausa pode ser exibida (variante opcional de progressão).

5. **Padrão de movimento define articulação principal e músculo destacado.**
   Fonte: *Escolha dos exercicios.pdf*: empurrão horizontal → peitoral; vertical → deltóides; puxão horizontal → região escapular + dorsal; vertical → grande dorsal; dominante de joelho → quadríceps + glúteo; dominante de quadril → glúteo, isquios, eretores; crucifixo → monoarticular no ombro (adução/abdução do úmero).
   **Aceite:** crucifixos/voador/crossover sem flexo-extensão relevante de cotovelo; stiff/terra com o quadril como articulação principal; leg press tratado como dominante de joelho.

6. **Multiarticulares livres longe da falha e com mais carga; guiados/monoarticulares podem ir à falha com segurança.**
   Fonte: *Escolha dos exercicios.pdf*, seção Tipo de exercício e objetivo. Repo EV-A-09 (RIR 1–3 compostos; RIR ≤1 isolados).
   **Aceite:** não afeta a pose; afeta o texto que acompanha a animação (não mostrar "falha" como padrão em agachamento/terra).

7. **AMRAP só com boa técnica; parciais servem para confirmar falha, não são o default.**
   Fonte: *Montando um treino do 0.pdf* ("O máximo de repetições com boa técnica"); repo EV-B-26.
   **Aceite:** a animação padrão é a repetição completa com técnica; parcial, se existir, é variante marcada.

Princípios **que NÃO têm fonte do Jayme** e por isso não podem ser vendidos como "método Jayme" (mesmo que sejam bons conselhos): amplitude completa como regra universal; ângulos de banco (30–45°, 45–60°); pés na largura dos ombros; "excêntrica é onde acontece a hipertrofia" (texto do Crossover no app); respiração (expirar na contração); cadência em segundos; "não travar os joelhos"; "cotovelos a 45°".

---

## 6. Recomendações para a Fase 24

1. **Transcrever primeiro os 38 vídeos da Biblioteca de Execução** (seção 3.1) — são as demonstrações que as animações substituem; sem isso ~85 % das poses ficam sem fonte do Jayme. Depois, "CONEXÃO MENTE E MUSCULO".
2. Enquanto não houver transcrição, rotular na UI/na doc da animação o que é **método Jayme** (seção 5) e o que é **orientação do app** (tabela `exercises`), sem misturar.
3. Preencher `movement_pattern` na tabela (hoje `null` em 134/134) usando os 7 padrões da apostila — isso liga cada animação ao músculo-alvo verificado.
4. Os 62 exercícios com `tips`/`common_errors` vazios não deveriam receber animação "metodológica" antes de ter pelo menos a classificação de padrão + vídeo transcrito.
5. Atualizar `docs/EDN_SOURCE_REGISTRY.md` e `src/lib/edn-methodology/source-registry.ts`: o Drive **está acessível** via conector (status `auth_required` está desatualizado). Fora do escopo desta tarefa (somente leitura).
