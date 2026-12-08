# 16 — Personal Food Intelligence (aprendizado sem contaminação)

## Hoje
- `user_food_preferences(food_name, usual_quantity, usual_unit, usual_preparation, times_used)` é atualizado **em toda confirmação**, inclusive quando a quantidade era a estimativa da foto aceita sem correção → o "hábito" aprende a própria estimativa (viés circular).
- `user_meal_templates` por assinatura de nomes: útil, mantém.
- Nenhum registro de correção (estimado × corrigido × método).

## Proposta

### Dados (migração 02/03)
- `food_portion_corrections`: `estimated_quantity`, `corrected_quantity`, `method ∈ {scale, package, household, recipe, visual_user}`, `model`, `prompt_version`, `scale_reference`, `utensil_id`.
- `user_food_preferences` ganha `quantity_method`, `n_corrections`, `last_estimated`, `last_corrected`.

### Regras de aprendizado
| Evento | O que aprende | Peso |
|---|---|---|
| atleta **pesou** (balança) ou informou embalagem/receita | mediana pessoal do alimento | 1,0 |
| medida caseira com equivalência do alimento | idem | 0,6 |
| corrigiu visualmente (sem pesar) | idem | 0,3 |
| **aceitou** a estimativa sem mexer | nada em quantidade (só `times_used`, marca, preparo, horário) | 0 |
| trocou o alimento (frango → peixe) | sinônimo pessoal `detectedName → food_id` | 1,0 |
| escolheu variante (zero) para uma marca | preferência marca→variante | 1,0 |

Uso (BLOCO 48): prior pessoal entra no `portion-engine` só com `n ≥ 3` e peso médio ≥ 0,5; blend 60/40 com a foto; nunca força o valor; a UI mostra "você costuma registrar 160 g (3 pesagens)". Horários e combinações alimentam só sugestões de template, nunca cálculo.

### O que nunca acontece (BLOCO 50)
- Correção pessoal não altera `public.foods` (nenhum caminho de escrita; RPC só grava `open_food_facts` com código).
- Composição oficial não muda por porção corrigida.
- Fotos não saem do bucket privado para nenhum treinamento; dataset de avaliação (`21`) só com fotos autorizadas explicitamente pelo atleta, copiadas para pasta própria.

### Métricas de personalização
MAE em gramas dos itens com prior vs. sem prior, por método de confirmação; taxa de aceitação sem correção; drift (prior pessoal afastando-se das pesagens).
