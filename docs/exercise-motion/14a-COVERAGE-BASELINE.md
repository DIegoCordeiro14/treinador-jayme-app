# 14a — Linha de base de cobertura de mídia (antes da Fase 24)

> Medido em 2026-12-08 com SELECTs no projeto Supabase `udetswmnejfqtetvjpjz`. Somente leitura.
> Este arquivo é a foto "antes"; a Fase 24 deve ser medida contra ele com as **mesmas definições**.
> Detalhe por exercício: `01-EXERCISE-INVENTORY.csv`. Pontos de código: `02-YOUTUBE-DEPENDENCY-AUDIT.md`.

## 1. Definições

- **Total**: todas as linhas de `exercises`.
- **Ativo**: `is_public = true` **OU** usado em pelo menos um de `workout_exercises.exercise_id`,
  `session_sets.exercise_id`, `session_sets.substitute_exercise_id`, `exercise_preferences.exercise_id`.
  Hoje todos os 134 são públicos, então ativo = total. A definição fica registrada para o dia em que
  houver exercício privado/personalizado em uso.
- **Usado**: subconjunto de ativo com uso real (plano, série registrada ou preferência). É o
  denominador que importa para priorizar produção de mídia.
- **YouTube válido**: `youtube_url` casa com a regex do player
  (`youtube.com/watch?v=|embed/|shorts/` ou `youtu.be/` + 11 chars). "Válido" = bem formado; a
  existência do vídeo e a permissão de embed foram checadas pela V14 em 2026-12-01, não hoje.
- **YouTube inválido/busca**: `youtube_url` preenchida mas sem ID (hoje são todas páginas de busca
  `/results?search_query=`; não há shorts nem URLs malformadas).
- **Sem mídia**: `youtube_url` nula ou vazia **e** `gif_url` nula ou vazia.
- **Personalizado**: `created_by is not null`.
- **Cobertura aprovada** (critério V14, mantido): mídia animada + acessível + correspondente ao
  exercício + licença confirmada + revisão técnica. Hoje nenhum exercício cumpre.

## 2. Números de hoje

| Métrica | Qtde | % de 134 |
|---|---:|---:|
| Total | 134 | 100,0% |
| Ativos | 134 | 100,0% |
| Usados (plano, série ou preferência) | 85 | 63,4% |
| Nunca usados | 49 | 36,6% |
| Personalizados | 0 | 0,0% |
| Com YouTube válido (ID bem formado) | 93 | 69,4% |
| Com YouTube de busca (sem vídeo) | 35 | 26,1% |
| Com YouTube inválido/shorts | 0 | 0,0% |
| Sem mídia (URL nula) | 6 | 4,5% |
| Com `gif_url` | 0 | 0,0% |
| Com animação própria/licenciada | 0 | 0,0% |
| **Cobertura aprovada (critério V14)** | **0** | **0,0%** |

Cobertura por tipo de mídia (o que o aluno vê hoje ao abrir a demonstração):

| O que aparece | Qtde | % de 134 | % dos 85 usados |
|---|---:|---:|---:|
| Capa do YouTube + iframe ao tocar (vídeo de terceiro) | 93 | 69,4% | 72 → 84,7% |
| "Demonstração em vídeo em produção" (link de busca) | 35 | 26,1% | 7 → 8,2% |
| "Demonstração em vídeo em produção" (URL nula) | 6 | 4,5% | 6 → 7,1% |
| Animação (GIF/WebP/MP4) | 0 | 0,0% | 0 → 0,0% |

Logo: **13 dos 85 exercícios usados (15,3%) não têm demonstração nenhuma**, e os outros 72 dependem
de vídeo de terceiro sem licença confirmada. Em séries registradas: 3.595 de 4.020 (89,4%) foram
feitas em exercícios com vídeo; 425 (10,6%) em exercícios sem demonstração.

Recortes de uso: 73 exercícios em ≥ 1 plano (190 linhas de `workout_exercises`); 74 com séries
(4.020 `session_sets`); 4 com preferência (`exercise_preferences`: 2 "liked", 2 "disliked");
0 substituições registradas (`substitute_exercise_id` sempre nulo).

## 3. Os 6 sem mídia (URL anulada pela migração V14 em 2026-12-01)

| id | Exercício | Grupo | Planos | Séries | Motivo da anulação (comentário da migração) |
|---|---|---|---:|---:|---|
| `1fccd2ea-111b-4ef2-ad55-1ceafbc09843` | Face Pull | shoulders | 5 | 121 | vídeo bloqueava incorporação (oEmbed 401) |
| `bef56adf-ce8a-4fd1-9081-0a5829e81ff2` | Elevação Pélvica | glutes | 1 | 80 | cadastro é peso corporal; vídeo mostrava hip thrust com barra |
| `a132bb63-1745-4a33-a3e5-441b968f0c36` | Supino Inclinado | chest | 4 | 79 | cadastro é barra; vídeo mostrava halteres |
| `5e14db5e-a599-4fd6-8400-57435a9a692e` | Panturrilha em Pé | calves | 5 | 75 | vídeo inexistente (404) |
| `40c5f39e-17eb-459f-9d7b-3455514df8df` | Supino Inclinado com Halteres | chest | 2 | 34 | vídeo bloqueava incorporação (oEmbed 401) |
| `5ef90296-9da0-4cde-b80d-2a95f60f0462` | Supino Reto com Halteres | chest | 2 | 12 | vídeo era de supino inclinado |

Todos os 6 são usados (19 prescrições, 401 séries). Quatro deles estão em `MUSCLE_PRIORITY` do
`fallback-plan-generator.ts` (Elevação Pélvica, Supino Inclinado, Panturrilha em Pé) ou são os mais
prescritos do grupo: são os primeiros candidatos a receber animação.

## 4. Os 35 links de busca (sem vídeo específico)

Ordenados por uso; os 7 primeiros são usados hoje, os outros 28 nunca foram prescritos.

| Exercício | Grupo | Planos | Séries |
|---|---|---:|---:|
| Rotação de tronco na máquina | abs | 0 | 15 |
| Pull down na corda | back | 1 | 9 |
| Abdominal infra na máquina | abs | 2 | 0 |
| Cadeira abdutora (duplicata de Abdução de Quadril na Máquina) | legs | 1 | 0 |
| Coice de glúteo na polia (duplicata de Glúteo no Cabo) | glutes | 1 | 0 |
| Puxada com triângulo (pegada neutra) | back | 1 | 0 |
| Rosca concentrada na polia | biceps | 1 | 0 |
| Abdução de quadril na polia | glutes | 0 | 0 |
| Agachamento búlgaro no smith | legs | 0 | 0 |
| Agachamento hack (duplicata de Hack Squat) | legs | 0 | 0 |
| Agachamento pendular na máquina | legs | 0 | 0 |
| Cadeira flexora unilateral | legs | 0 | 0 |
| Crossover alto (polia) | chest | 0 | 0 |
| Crossover baixo (polia) | chest | 0 | 0 |
| Crucifixo inverso na polia | shoulders | 0 | 0 |
| Desenvolvimento no smith (duplicata de Desenvolvimento no Smith Machine) | shoulders | 0 | 0 |
| Elevação frontal na polia | shoulders | 0 | 0 |
| Elevação pélvica no smith | glutes | 0 | 0 |
| Leg press unilateral | legs | 0 | 0 |
| Panturrilha no smith | calves | 0 | 0 |
| Passada no smith | legs | 0 | 0 |
| Puxada neutra na máquina | back | 0 | 0 |
| Remada alta na polia | shoulders | 0 | 0 |
| Remada cavalinho (T-bar) (duplicata de Remada Cavalinho / Remada T) | back | 0 | 0 |
| Remada unilateral na máquina | back | 0 | 0 |
| Rosca de punho na polia | forearms | 0 | 0 |
| Rosca martelo na corda | biceps | 0 | 0 |
| Rosca no cabo unilateral | biceps | 0 | 0 |
| Stiff no smith | legs | 0 | 0 |
| Supino convergente na máquina | chest | 0 | 0 |
| Supino declinado na máquina | chest | 0 | 0 |
| Tríceps coice na polia | triceps | 0 | 0 |
| Tríceps francês na polia | triceps | 0 | 0 |
| Tríceps testa na polia | triceps | 0 | 0 |
| Tríceps unilateral na polia | triceps | 0 | 0 |

Padrão: os 35 são, em grande parte, variantes de polia/smith/máquina/unilateral acrescentadas em lote
(todas com `is_compound = false` e URL no formato `...+execucao`). Quatro são duplicatas de
exercícios que têm vídeo.

## 5. Outros números úteis para a Fase 24

- Colunas de taxonomia já existem e estão **vazias nos 134**: `movement_pattern`, `functional_family`,
  `primary_muscles`, `secondary_muscles`, `objective_tags`. Hoje o padrão de movimento é inferido por
  regex no nome (`exercise-rotation-engine.ts`). Preencher essas colunas é pré-requisito natural para
  reaproveitar uma mesma animação entre variantes.
- Flags: `is_isometric = true` em 1 (Prancha); `is_metabolic = true` em 0; `is_compound = false` em 21.
- Distribuição por grupo (`muscle_group`): legs 22, back 19, shoulders 17, chest 15, triceps 13,
  biceps 12, glutes 11, abs 10, calves 6, forearms 5, full_body 4.
- Equipamento: machine 43, cable 30, dumbbell 21, barbell 18, bodyweight 12, smith_machine 8,
  kettlebell 2.
- Top 10 por séries registradas (todos com vídeo de terceiro hoje): Leg Press 45° 203, Remada Curvada
  203, Supino Reto 193, Puxada Frontal 188, Remada Baixa na Polia 159, Crucifixo 158, Rosca Direta 154,
  Cadeira Extensora 146, Elevação Lateral 143, Face Pull 121 (este sem mídia).

## 6. Meta implícita

Para a Fase 24 "virar o jogo" nestes mesmos indicadores, o mínimo mensurável é: os **85 usados** com
animação própria/licenciada e aprovada (hoje 0), e os 6 sem mídia + 7 de busca usados deixando de
mostrar "em produção". Os 49 nunca usados podem ficar para uma segunda leva. Nada aqui promete prazo,
custo ou resultado; é só a régua.
