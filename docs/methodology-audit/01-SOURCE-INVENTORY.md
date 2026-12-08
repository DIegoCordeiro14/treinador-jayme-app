# 01 — Inventário de fontes metodológicas

Auditoria científica e metodológica do Coach EDN · base: metodologia Jayme De Lamadrid / Escola dos Naturais (EDN).
App auditado no commit `afdae17` (branch `main`). Nenhum arquivo de produção, dado ou migração foi alterado nesta etapa.

## Fontes acessadas

| Fonte | Tipo | Acesso | Uso na auditoria |
|---|---|---|---|
| **Curso EDN (Google Drive)** | Apostilas PDF + vídeos de aula | **Acessível** via conector Google Drive (após reconexão pelo usuário) | **Fonte primária.** ~14 apostilas em PDF lidas (ver abaixo). Os vídeos de aula (~60 .mp4) não têm transcrição e não foram assistidos. |
| **YouTube @jaymedelamadrid** | 113 vídeos públicos | **Acessível** (legendas automáticas PT-BR, baixadas com timestamp) | **Fonte primária secundária.** 96 ensinamentos extraídos e citados por vídeo+minuto (`02-JAYME-EVIDENCE-MATRIX.csv`). |
| **Skill `treinador-jayme`** | Resumo da metodologia (sem citação de aula) | Local | **Fonte secundária.** Usada só para orientar a busca; números exclusivos dela ficam como `JAYME_INFERRED` (confiança baixa). |
| **Instagram @jaymedelamadrid** | Reels/posts | **Inacessível** (exige login dinâmico) | Registrado como bloqueio. Não extraído. |
| Literatura científica | Revisões/meta-análises | Público | Complemento (`15-SCIENTIFIC-EVIDENCE.md`), rotulado à parte da metodologia EDN. |

### Apostilas do curso (fonte primária)
Módulos 01–05. Apostilas PDF lidas: Volume de treino; Tipo de séries; Intensidade; Progressão de carga; Quantas vezes treinar na semana; Divisão de treino (+ "Entrando mais a fundo"); Periodização (+ "na prática"); Escolha dos exercícios; Estratégia para a ordem dos exercícios; Montando um treino do zero; Ser natural × ser hormonizado; O que não te contaram sobre dieta para naturais. Planilha: autoavaliação de progresso. Imagens: infográficos (ex.: "quando aumentar o volume").

## Classificação de origem (usada em toda a auditoria)
`JAYME_EXPLICIT` (dito claramente no curso/vídeo) · `JAYME_CONTEXTUAL` (para um contexto/nível específico) · `JAYME_INFERRED` (deduzido ou só na fonte secundária) · `SCIENTIFIC_COMPLEMENT` (ciência externa) · `EDN_ENGINEERING` (parâmetro numérico criado para virar algoritmo) · `UNVERIFIED` · `CONFLICTING`.

Princípio: um número que o app usa só é "do Jayme" quando aparece numa fonte dele. Parâmetros criados para transformar um princípio qualitativo em algoritmo são **decisões de engenharia**, não prescrição do Jayme — e estão marcados como tal.

## Limites desta primeira execução
- Instagram não lido; vídeos de aula do curso não transcritos (só as apostilas).
- Legendas do YouTube são automáticas (erros de transcrição possíveis); nenhuma alegação de fidelidade de 100%.
- Auditoria dos motores feita por leitura de código + testes isolados com dados sintéticos (sem banco de produção e sem rede). Comportamento real em runtime, no app e no Android, não foi validado aqui.
