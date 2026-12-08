# 05a — Notas do mapeamento exercício → animação (Fase 24)

> Auditoria somente leitura, **2026-12-08**. Nenhum código, DDL, compra ou commit. Nenhuma mídia baixada:
> só nomes e metadados públicos. Insumos: `01-EXERCISE-INVENTORY.csv` (134 exercícios),
> `03-ANIMATION-PROVIDER-COMPARISON.md`, `04-LICENSE-AUDIT.csv`. Saídas: `05-EXERCISE-MEDIA-MAPPING.csv`
> (134 linhas) e `07-MISSING-ANIMATIONS.csv` (15 linhas).

---

## 1. Método

1. **Lista do catálogo MoveKit.** O site `movekit.com/library` mostra "697 exercises available, Page 1 of 30",
   mas a fonte usada foi o dataset oficial que o próprio MoveKit publica no Hugging Face
   (`movekit/exercise-database`, licença **CC-BY-4.0 para os metadados**, última modificação 2026-12-06):
   arquivo `data/exercises.csv`, **697 linhas**, colunas `id, slug, name, aliases, primaryMuscles,
   secondaryMuscles, equipment, implementsNeeded, movementPattern, difficulty, durationSeconds, packs, url,
   poster, preview`. Cada linha tem a URL pública do exercício (`https://movekit.com/exercises/<slug>`), que é
   a `url_item` do CSV 05. O README do dataset confirma o que o doc 03 já dizia: previews 480p com marca d'água
   só para avaliação; os MP4 limpos vêm com o pacote pago.
2. **Casamento manual, um a um.** Para cada um dos 134 registros traduzi o nome PT-BR (conforme o glossário do
   briefing), usei o campo `equipment` do banco como dimensão **obrigatória**, e procurei no catálogo pelo nome
   canônico e pelos *aliases* (o MoveKit lista 3–5 sinônimos de academia por item, o que resolveu casos como
   "Floor Hip Thrust" = Glute Bridge, "Pec Deck" = Machine Pec Fly, "45-Degree Leg Press" = Machine Leg Press,
   "V-Bar Lat Pulldown" = Neutral-Grip Lat Pulldown). Depois conferi pegada, inclinação, lateralidade e posição.
   Nenhum match foi aceito "pelo primeiro resultado": quando o catálogo tinha mais de um candidato (em pé vs
   sentado, corda vs barra, alternado vs simultâneo) o registro foi rebaixado para `media` e entrou em revisão.
3. **Regra de confiança** (do briefing): `alta` = nome + equipamento + pegada + posição batem; `media` = uma
   dimensão incerta; `baixa` = só o padrão de movimento bate; `sem_correspondencia` = nada equivalente.
   Todo `media`/`baixa`/`sem_correspondencia` tem `requer_revisao_humana = sim`.
4. **Compartilhamento.** Só registros biomecanicamente **iguais** (mesmo movimento, mesmo implemento, mesma
   posição) apontam para a mesma animação (`compartilha_com`). Pares aceitos: Abdução de Quadril na Máquina ↔
   Cadeira abdutora; Agachamento hack ↔ Hack Squat; Coice de glúteo na polia ↔ Glúteo no Cabo (Kickback);
   Desenvolvimento no smith ↔ Desenvolvimento no Smith Machine; Rosca Scott ↔ Rosca Scott na Máquina (ambos
   cadastrados como `machine`), e Rosca Direta na Máquina → Rosca Scott (condicional, `media`). O par declarado
   "Remada cavalinho (T-bar)" (máquina) ↔ "Remada Cavalinho / Remada T" (barra) **não** compartilha: mesmo
   movimento, implemento diferente — recebe dois clipes distintos até alguém unificar o cadastro.
5. **Prioridade:** 1 = usado (planos > 0 ou sessões > 0) e hoje sem mídia útil (`midia_atual = nenhuma` ou
   link de busca); 2 = usado com vídeo do YouTube; 3 = nunca usado.
6. **Validação automática:** o script de geração confere que cada `slug` existe nas 697 linhas, que os 134 ids
   do inventário estão presentes e que todo `compartilha_com` aponta para um id válido.

## 2. Listas de catálogo lidas

| Catálogo | Fonte lida | Data | Itens | Resultado |
|---|---|---|---|---|
| **MoveKit** | `https://huggingface.co/datasets/movekit/exercise-database` → `data/exercises.csv` (oficial, CC-BY-4.0, atualizado 2026-12-06); conferido com `https://movekit.com/library` ("697 exercises", 30 páginas) | 2026-12-08 | **697** | lista completa lida e casada |
| **GymVisual** | `https://gymvisual.com/` e `https://gymvisual.com/search?...` | 2026-12-08 | — | **HTTP 403** para leitura automatizada; buscas `site:gymvisual.com` não retornam páginas do domínio. **Catálogo não acessado.** Nenhum nome de item GymVisual foi inventado: nas lacunas, o CSV 07 indica apenas o **termo de busca em inglês** a usar manualmente na loja. |

Observação sobre o GymVisual: o doc 03 já registrou que a loja bloqueia leitura automatizada; sites terceiros
que redistribuem o acervo GymVisual (ExerciseDB V1, fitwill) usam nomes como "Lever Seated Leg Raise Crunch
(plate loaded)" e "Smith Stiff Legged Deadlift", o que **sugere** que as lacunas existem lá — mas isso é
indício, não verificação. Fica para o gate humano abrir a loja e confirmar.

## 3. Totais

### Por confiança (134 registros)

| Confiança | Qtd | % | Revisão humana |
|---|---|---|---|
| alta | **96** | 71,6 % | não |
| media | **23** | 17,2 % | sim |
| baixa | **9** | 6,7 % | sim |
| sem_correspondencia | **6** | 4,5 % | sim |
| catalogo_nao_acessado | 0 (aplica-se ao GymVisual como um todo, anotado no `motivo` das 15 lacunas) | — | — |

Registros com `requer_revisao_humana = sim`: **38**.

### Por fonte recomendada

| Fonte | Qtd |
|---|---|
| movekit | **119** (alta + media) |
| encomenda (após checar GymVisual manualmente) | **15** (baixa + sem_correspondencia) |
| gymvisual | 0 (não pôde ser recomendado sem acesso ao catálogo) |
| indefinido | 0 |

### Por prioridade

| Prioridade | Qtd | alta | media | baixa | sem_corr. |
|---|---|---|---|---|---|
| 1 — usado, sem mídia hoje | 13 | 10 | 1 | 0 | **2** (Abdominal infra na máquina; Rosca concentrada na polia) |
| 2 — usado, com YouTube | 72 | 54 | 12 | 5 | 1 (Roda Abdominal) |
| 3 — nunca usado | 49 | 32 | 10 | 4 | 3 |

Dos 85 exercícios efetivamente usados (prioridade 1 + 2), **77 (90,6 %)** têm correspondência alta ou média
no MoveKit; 8 ficam em lacuna.

## 4. Animações distintas necessárias

- 119 registros casados → **113 clipes distintos do MoveKit** (6 registros reutilizam a animação de outro,
  pelos pares da seção 1.4).
- 15 registros sem clipe aceitável → **15 encomendas** no pior caso. No cenário realista (aceitar as 9 variantes
  `baixa` com rótulo de ressalva e encomendar só as 6 `sem_correspondencia`), **6 encomendas**.
- Total de animações no app: **119–128** (113 do MoveKit + 6 a 15 encomendadas).

**Achado relevante para a compra:** dos 113 clipes necessários, só **72 estão no pacote Gym (474)**; **41 só
existem no Complete (697)** — entre eles Machine Leg Extension, Barbell Curl, Barbell Incline Bench Press,
Lying Leg Curl, Cable Rope Pushdown, Barbell Hip Thrust, Machine Pec Fly, Seated Leg Curl, Standing Calf Raise
(Machine). Ou seja, a economia de R$ 140 do pacote Gym não existe para o nosso catálogo: **tem que ser o
Complete (R$ 999)**, como o doc 03 já recomendava.

## 5. Estimativa de custo (base: doc 03, câmbio R$ 5,77)

| Item | Valor |
|---|---|
| MoveKit Complete, licença perpétua, 697 clipes | **R$ 999** (one-time) |
| Encomenda das 6 lacunas sem correspondência (US$ 40–100/clipe) | R$ 1.385 – R$ 3.462 (ponto médio US$ 70: **R$ 2.423**) |
| Encomenda também das 9 `baixa`, se o treinador recusar as variantes | + R$ 2.077 – R$ 5.193 (ponto médio **R$ 3.635**) |
| Revisão biomecânica dos 113–128 clipes (profissional de educação física, ~20 h) | interno / não precificado |
| **Total cenário realista (6 encomendas)** | **≈ R$ 3.400** (faixa R$ 2.400 – R$ 4.500) |
| **Total cenário conservador (15 encomendas)** | **≈ R$ 7.050** (faixa R$ 4.460 – R$ 9.650) |

Os dois cenários cabem na faixa prevista no doc 03 para o Cenário A (R$ 1.000 – 12.500). Se o GymVisual tiver
as lacunas em vídeo (US$ 6–10 cada, não verificado), o custo das 15 cai para R$ 520 – R$ 870, mas com mistura
de estilo 2D/3D na mesma tela — decisão de produto, não técnica.

## 6. Os 10 casos mais ambíguos

1. **Rosca Scott / Rosca Scott na Máquina / Rosca Direta na Máquina.** Os três estão cadastrados como `machine`
   e caem no mesmo clipe (Machine Preacher Curl). Se "Rosca Scott" na prática é banco Scott com barra W, o item
   certo é "EZ Bar Preacher Curl"; se "Rosca Direta na Máquina" é máquina articulada de rosca em pé, não há
   item. Corrigir o cadastro antes de fixar a mídia.
2. **Desenvolvimento com Barra / com Halteres / no Smith (×2).** O banco não registra posição (em pé × sentado)
   e o MoveKit tem as duas para cada implemento. Escolhi em pé para barra e sentado para halteres e Smith (uso
   mais comum em academia), tudo `media`. Uma coluna `position` no `exercises` resolveria de vez.
3. **Elevação de Pernas.** Deitado (Lying Straight-Leg Raise) ou suspenso (Hanging Leg Raise)? Escolhi
   deitado por ser `bodyweight/intermediate` e "Abdominal infra" ser outro registro. Revisar.
4. **Oblíquo na Polia.** Pode ser rotação (Cable Wood Chopper) ou flexão lateral (Cable Side Bend); o MoveKit
   tem ambos. Escolhi rotação. O treinador decide.
5. **Pull down na corda.** No Brasil é o pulldown de braços estendidos com corda; o único item do MoveKit se
   chama "Straight Arm Rope Pulldown **(Light)**" — mesmo movimento, nome esquisito. Se o cadastro quis dizer
   "puxada alta com corda", não há item.
6. **Encolhimento na Máquina.** O único encolhimento em máquina do MoveKit é feito na máquina de panturrilha em
   pé. Se a academia usa máquina articulada de trapézio, a imagem destoa.
7. **Rosca Alternada.** O MoveKit não tem rosca supinada alternada (só martelo alternado). Dumbbell Curl é
   simultânea — mesma pegada, lateralidade diferente. Pode-se aceitar com rótulo "alterne os braços".
8. **Hip Thrust com Halter.** Existem três variantes com halter (pés elevados, unilateral, figure-four) e uma
   bilateral com kettlebell — nenhuma é o hip thrust simples com halter. Marcado `baixa`; o Kettlebell Hip
   Thrust é o interino mais honesto.
9. **Puxada Supinada.** Pegada supinada é dimensão essencial e o MoveKit não tem puxada supinada na polia (tem
   chin-up supinado, que é outro exercício). `baixa`, encomenda ou GymVisual.
10. **Remada cavalinho (T-bar) × Remada Cavalinho / Remada T.** O inventário marca como duplicatas, mas um é
    `machine` (Plate-Loaded T-Bar Row) e outro `barbell` (Landmine T-Bar Row). O movimento é igual; o implemento
    não. Mantive dois clipes e `alta` em ambos; se o cadastro for unificado, sobra um.

Menções honrosas: Abdominal Oblíquo (só Bicycle Crunch disponível), Afundo/Avanço (alternado × parado ×
caminhando), Panturrilha Unilateral (clipe segura halter; cadastro é peso corporal), Supino convergente / Puxada
convergente / Remada baixa articulada (máquinas "Hammer Strength" do MoveKit são o equivalente genérico de
"articulada/convergente", mas o ângulo da máquina da academia pode variar).

## 7. Lacunas (resumo do CSV 07)

**Sem correspondência (6):** Abdominal infra na máquina (P1), Rosca concentrada na polia (P1), Roda Abdominal
(P2), Elevação pélvica no smith (P3), Passada no smith (P3), Tríceps testa na polia (P3).

**Só padrão de movimento (9, `baixa`):** Agachamento Sumô (barra), Hip Thrust com Halter, Leg Curl em Pé,
Panturrilha em Pé com Halteres, Puxada Supinada (todos P2); Cadeira flexora unilateral, Rosca de Punho Reversa,
Rosca no cabo unilateral, Stiff no smith (P3).

Padrão das lacunas: **variações no Smith** (3), **variações na polia de exercícios de braço** (3), **máquinas
de abdominal/flexora menos comuns** (3). Confirma a previsão do doc 03 ("faltas prováveis: … panturrilha/
passada/elevação pélvica no Smith"), com uma surpresa boa (Agachamento pendular, Rotação de tronco na máquina,
Panturrilha no Smith e Búlgaro no Smith **existem**) e uma ruim (Roda Abdominal e Puxada Supinada **não**).

## 8. Conclusão objetiva

- **MoveKit cobre 119 de 134 (88,8 %) com confiança alta ou média — acima do critério de ≥ 109 (81 %) do doc
  03 para seguir.** Lacuna de 15 registros, abaixo do teto de 25 que acionaria o plano B GymVisual.
- Contando só o que o app usa hoje (85 exercícios), a cobertura é 77/85 (90,6 %).
- **Comprar o pacote Complete, não o Gym:** 41 dos 113 clipes necessários só existem no Complete.
- Antes de pagar (gates humanos do doc 03, inalterados): licença em nome da PJ; confirmação de "one Licensee"
  para web + Android; preço de *custom order* para as 6 lacunas; abrir o GymVisual manualmente para as 15
  lacunas (termos de busca estão no CSV 07); corrigir o cadastro dos casos 1, 2 e 10 da seção 6.
- Depois da compra, revisar os 38 registros marcados `requer_revisao_humana = sim` com o preview de cada clipe
  antes de ligar a mídia no app (checklist seção 17).
