# Coach EDN V10 — Bloco 01: Auditoria do frontend (baseline)

Data: 30/11/2026 · build local de produção (`next start`) contra o Supabase real · conta **sintética**
"Atleta Teste V10" (plano ABCD, 24 sessões set–out, peso, bioimpedância, refeições, cardio, relógio — tudo fictício).
Capturas: `scripts/v10/capture.mjs` → `.v10-shots/before/<viewport>/` (fora do git). 110 capturas:
21 rotas + modo ativo do treino × 360, android-412 (emulação Pixel 7), 768, 1280, 1440 px.
**Emulação ≠ aparelho físico:** nada aqui valida Android real (Bloco 54+).

## 1. Medições automáticas
| Medida | Resultado |
|---|---|
| Overflow horizontal (5 larguras × 22 telas) | **0** ocorrências ✅ |
| Erros de console | feed **400** (todas as larguras), equipes **500**, perfil/desafios/conquistas **406**, execução ativa 500 (só local: sem chave da IA) |
| Altura no celular (412 px, em "telas") | exercícios 9,6 · **dashboard 5,2** · evolução 3,9 · cardio 2,9 · perfil 2,4 · histórico 2,2 |

## 2. Inventário estático
- 21 telas em `src/app/app` (árvore `(app)` legada, sem uso). 67 componentes. Stack confirmada: Tailwind 3.4, Radix,
  Recharts, Leaflet, lucide 0.378, sonner, Inter (`next/font`).
- **Tokens:** `zinc` do Tailwind redefinido para cinza-azulado (2.183 usos — já é o tema). **Laranja da marca sem token:**
  `#D4853A` escrito à mão **458×**, `#E09B5A` 53×; verdes/vermelhos "terrosos" (`#5A8A6A`, `#8B5A5A`…) também soltos.
  Variáveis CSS shadcn existem (`--primary` 30 65% 52%) mas quase não são usadas.
- **Shell:** desktop com sidebar 240 px e conteúdo preso em `max-w-5xl` (1024 px) → muita área vazia em 1440/1920.
  Celular: header + drawer + **barra inferior com 6 abas** (spec: 5) e rótulos **sem acento** ("INICIO", "CALENDARIO", "NUTRICAO").
- **Acessibilidade (heurística por regex, por tela):** 165 textos de 8–10 px; 42 campos sem rótulo/`id`;
  1 botão só-ícone sem `aria-label` nas páginas (componentes ainda não contados); quase nenhum `aria-*`.
- **PT-BR:** textos sem acento em várias telas ("Demonstracao", "Proximo exercicio", "IA indisponivel", "exercicios", "series").

## 3. Achados por tela (prioridade da spec)
**Execução do treino (P0)** — android-412: miniatura de vídeo + "Coach EDN diz" empurram a tabela de séries para
baixo da dobra (registrar a 1ª série exige rolar); tabela de 5 colunas apertada (seletor de RIR cortado); o cabeçalho
da sessão (cronômetro/pausa, sticky) fica atrás do header fixo do app; botão de concluir série = círculo de 36 px sem rótulo.
**Dashboard (P1)** — 5,2 telas e 8 painéis sobrepostos (briefing, Central do Atleta, composição, Score EDN 360,
"3 camadas", primeiros passos, plano, sessões). **Dados contraditórios na mesma tela:** EDN 360 = 45/100 num card e
19/100 em outro; "Primeiro treino concluído" desmarcado com 24 treinos no histórico; KPIs zerados sem contexto.
**Navegação (P0)** — 6 abas, sem "Mais"; sem barra de sessão ativa ao sair da tela de treino.

## 4. Bloqueios de backend (fora do escopo V10 — registrados, não alterados no frontend)
| Item | Efeito na UI | Correção preparada |
|---|---|---|
| Completude do perfil calculada da linha antiga | Nutrição/Cardio "perfil incompleto" (412) até salvar o perfil de novo | `supabase/migrations/20261201_v10_profile_completion_row.sql` |
| Ranking ignora `show_in_ranking` | quem optou por sair continua aparecendo | `20261201_v10_ranking_respects_preference.sql` |
| Feed 400 (embed `profiles` sem FK) | feed sem itens | migração P0 + branch `v9/p0-privacy` |
| equipes 500, perfil/desafios/conquistas 406 | — | investigar (provável `.single()` sem linha) |
| EDN 360 com dois valores | confusão | origem nos dois cálculos — investigar antes de redesenhar o card |
Status: as três migrações estão em `Downloads/coach-edn-sql-editor-20261201.sql`; as ferramentas de escrita do
Supabase foram recusadas na permissão desta sessão — aplicar pelo SQL Editor.

## 5. Próximo (Blocos 03–07)
Tokens (laranja e semânticas) no Tailwind/CSS, substituição mecânica das cores soltas sem mudar aparência; depois shell
(5 abas + "Mais", largura útil no desktop, barra de sessão ativa) e a execução focada na próxima série.
