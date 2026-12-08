# Relatório de cobertura — Exercise Motion Engine

Data: 2026-12-08 · Fontes: `01-EXERCISE-INVENTORY.csv`, `05-EXERCISE-MEDIA-MAPPING.csv`, `07-MISSING-ANIMATIONS.csv`, `14a-COVERAGE-BASELINE.md`.

## Definições

- **Ativo**: `is_public = true` OU usado em plano, sessão ou preferência. Hoje os 134 são ativos (todos públicos).
- **Usado de fato**: aparece em `workout_exercises`, `session_sets` ou `exercise_preferences`. 85.
- **Animação correspondente**: item de catálogo com confiança `alta` ou `media` no doc 05. Confiança `baixa` e `sem_correspondencia` contam como lacuna.
- **Validada**: só depois da revisão técnica e metodológica humanas (etapa 2). **Hoje: 0.**

## Números

| Métrica | Hoje | Projetado após Cenário A |
|---|---:|---:|
| Total de exercícios | 134 | 134 |
| Total ativos | 134 | 134 |
| Com animação correspondente (catálogo) | 0 | 119 |
| Com animação validada (revisão dupla) | 0 | 0 até a revisão; meta 134 |
| Com licença verificada | 0 | 119 (MoveKit) + encomendas com cessão |
| Sem animação | 134 | 15 (6 sem correspondência + 9 só por padrão) |
| Com correspondência incorreta conhecida | 5 suspeitas da APEX V14 ainda no ar | 0 (removidas pela regra "só aprovada chega ao app") |
| Com mídia indisponível (YouTube nulo ou link de busca) | 41 | 0 quando as 15 lacunas forem produzidas |
| **Cobertura por catálogo** | **0 %** | **88,8 %** (119/134) |
| Cobertura entre os 85 usados de fato | 0 % | 90,6 % (77/85) |
| **Conformidade metodológica** (orientações com fonte verificada) | **21 %** (37/175) | depende da transcrição dos 38 vídeos |

## Por confiança (doc 05)

| Confiança | Qtde | Ação |
|---|---:|---|
| alta | 96 | Revisão humana por amostragem + checklist técnico |
| media | 23 | Revisão humana obrigatória com preview do clipe |
| baixa | 9 | Não usar sem revisão; provável encomenda |
| sem_correspondencia | 6 | Encomenda (briefing no doc 07) |

Clipes distintos necessários: 113 do MoveKit (6 compartilhamentos entre registros equivalentes) + 6 a 15 encomendas = **119 a 128 animações**.

## Por prioridade

| Prioridade | Qtde | alta | media | baixa | sem corr. |
|---|---:|---:|---:|---:|---:|
| P1 usado e sem mídia hoje | 13 | 10 | 1 | 0 | 2 |
| P2 usado com YouTube | 72 | 54 | 12 | 5 | 1 |
| P3 nunca usado | 49 | 32 | 10 | 4 | 3 |

## Lacunas (doc 07)

Sem correspondência: Abdominal infra na máquina (P1), Rosca concentrada na polia (P1), Roda Abdominal (P2), Elevação pélvica no Smith, Passada no Smith, Tríceps testa na polia (P3).
Só por padrão de movimento: Agachamento Sumô com barra, Hip Thrust com Halter, Leg Curl em Pé, Panturrilha em Pé com Halteres, Puxada Supinada (P2); Cadeira flexora unilateral, Rosca de Punho Reversa, Rosca no cabo unilateral, Stiff no Smith (P3).

## Critério de "completo" (bloco 96 e 100)

A cobertura só é completa quando **cada um dos 134** tiver animação correta, disponível, licenciada e com as duas revisões aprovadas. Pelo desenho (doc 08 e 18), a flag só é ligada globalmente quando o script `check-coverage --strict` passar; antes disso, ela pode ser ligada por exercício aprovado, e os demais continuam com o comportamento atual. Nenhum exercício será removido para inflar a cobertura.

## Medição automatizada (etapa 2, 2026-12-08)

`npm run motion:coverage` (somente leitura, banco de produção):

```
Exercícios ativos ..... 134
Cobertos .............. 0 (0.0 %)
Sem mídia aprovada .... 134  (YouTube: 128, só texto: 6)
Nota: coluna exercises.motion_disabled ausente (PROPOSAL não aplicado)
Nota: view exercise_media_approved indisponível → cobertura 0 — aplicar PROPOSAL_exercise_media.sql
```

A cobertura só sai de zero depois de: aplicar `PROPOSAL_exercise_media.sql`, comprar a licença (doc 16 etapa 1), rodar `ingest.ts` e aprovar cada mídia nas duas revisões. O script passa a ser a fonte deste relatório a partir daqui.
