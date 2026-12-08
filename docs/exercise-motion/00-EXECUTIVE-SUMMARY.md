# Exercise Motion Engine — Sumário executivo (Fase 24, etapa 1)

Data: 2026-12-08 · Escopo: auditoria, pesquisa, desenho, protótipo e plano. **Nada foi alterado no app, no banco ou no APK.** A migração definitiva aguarda aprovação (bloco 101).

## Em uma frase

A troca do YouTube por animações é tecnicamente simples (um único componente, nenhum motor lê mídia) e financeiramente pequena (cerca de R$ 3.400 em licenças e encomendas); o trabalho de verdade está em **revisar cada clipe** e em **recuperar a fonte metodológica** das orientações de execução, que hoje quase não têm rastreio.

## Situação de hoje (doc 02, 14a)

| Indicador | Valor |
|---|---|
| Exercícios na biblioteca | 134 (todos públicos, nenhum personalizado) |
| Usados de fato em planos ou sessões | 85 |
| Com vídeo de terceiro no YouTube (id válido) | 93 |
| Com apenas link de busca do YouTube | 35 |
| Sem nenhuma mídia | 6 (todos entre os mais usados: Face Pull, Elevação Pélvica, Supino Inclinado, Panturrilha em Pé, Supino Inclinado c/ Halteres, Supino Reto c/ Halteres) |
| Com animação própria | 0 |
| Cobertura aprovada pelo critério da APEX V14 | 0 % |

Ponto único de substituição: `src/components/workout/exercise-media-player.tsx`, importado em `exercise-card.tsx` (biblioteca) e `treinos/[id]/executar/page.tsx` (execução). As 46 rotas de API e os 174 arquivos de `src/lib/edn/*` não leem `youtube_url`. O que **não pode mudar**: ids e nomes dos exercícios (o gerador de fallback e os motores de rotação e lesão classificam por nome), histórico, motores, e as referências ao canal @jaymedelamadrid como fonte metodológica.

## Recomendação de fonte (doc 03, 04, 05)

**MoveKit Complete** (697 animações 3D em MP4, licença perpétua, pagamento único de US$ 173 ≈ R$ 999, permite CDN própria e offline, sem atribuição). O pacote menor "Gym" **não serve**: 41 dos clipes necessários só existem no Complete.

Casamento item a item (doc 05): 119 de 134 com confiança alta (96) ou média (23); 113 clipes distintos após compartilhar equivalentes; 15 lacunas (6 sem correspondência, 9 só pelo padrão de movimento). Dos 85 exercícios usados de fato, 77 têm correspondência alta ou média.

| Cenário | Custo estimado | Prazo |
|---|---|---|
| **A. MoveKit Complete + 6 a 15 encomendas** (recomendado) | R$ 3.400 realista, R$ 7.050 conservador | 4 a 6 semanas |
| B. Open source (Everkinetic, free-exercise-db) + ~50 produções | R$ 10.400 a R$ 28.900 | 8 a 12 semanas, qualidade inferior |
| C. 3D próprio (Blender/Mixamo + animador) | R$ 32.000 a R$ 85.000 | 12 a 20 semanas, só faz sentido para white-label |

Plano B: GymVisual por item (loja respondeu 403 à leitura automatizada; preços de terceiros). Descartados: ExerciseDB (proíbe armazenamento, cache máximo de 1 h), MuscleWiki, Hevy, Strong, Fitbod, Lyfta, Strength Level (não licenciam), datasets de GIF no GitHub/Kaggle (GymVisual redistribuída sem licença), geração por IA como fonte primária.

## Metodologia (doc 06, 06a) — o achado mais importante

Das 175 orientações de execução levantadas, **37 têm fonte verificada** no material do Jayme, **88 existem só na tabela `exercises`** e **50 não foram verificadas**. A única instrução de gesto escrita nas apostilas é "escápulas bloqueadas e empurrar com o peitoral" (supino). Ângulos de banco, cotovelos a 45°, cadência em segundos e respiração **não têm fonte** hoje e não podem ser atribuídos ao Jayme.

O curso tem uma **Biblioteca de Execução de Exercícios com 38 vídeos do próprio Jayme** (peito, costas, pernas, braços, ombros, abdômen) na pasta do Drive. É a fonte que falta, mas o conector do Drive não lê vídeo: precisa de download e transcrição (lista no doc 06a, seção 3).

## Desenho técnico (doc 08 a 13, 15, 18)

- Componente `ExerciseMotionPlayer` com 7 estados e 3 variantes (thumb, mini loop, completo), um loop por vez em listas, nunca bloqueia timer, GPS, Health Connect ou fila offline.
- Formato: MP4/H.264 480p 24 fps sem áudio, 2 a 4 s em loop (~250 KB) → fallback WebP animado → poster rotulado "imagem estática" → componente atual. GIF descartado.
- Storage: Supabase Storage, bucket `exercise-media`, URL imutável por checksum, cache de 1 ano. 268 clipes ≈ 200 a 250 MB.
- Dados: tabela nova `exercise_media` (PROPOSAL SQL comentada, não aplicada) com licença, revisão técnica e metodológica, versão, checksum, `offline_allowed`. `youtube_url` fica intacta. Só mídia com as duas revisões aprovadas chega ao app.
- Flag `NEXT_PUBLIC_EXERCISE_MOTION` nasce desligada. **Fallback por exercício**: sem animação aprovada, a tela mostra exatamente o que mostra hoje. Nunca se publica substituição incompleta.
- Offline: cache próprio no service worker (o atual ignora cross-origin), prioridade treino de hoje → semana → favoritos → recentes → planejados, teto de 150 MB, só por Wi-Fi, condicionado à licença.
- Protótipo navegável: `prototype/index.html` (abre com duplo clique), mídia free-exercise-db (Unlicense), aviso fixo de "mídia de exemplo".

## Decisões que são suas

1. **Aprovar o Cenário A** e a compra do MoveKit Complete (R$ 999), depois dos gates: licença em nome da PJ, confirmação de que web + Android do mesmo produto é "one Licensee", preço de custom order para as lacunas.
2. **Autorizar o uso dos 38 vídeos do Jayme** no app como demonstração complementar ("veja o Jayme executando"), hospedados em storage próprio. Depende do Jayme. Sem isso, eles servem só como fonte de validação.
3. **Transcrever os 38 vídeos** (download do Drive + Whisper local) para fechar a matriz metodológica antes de aprovar clipes.
4. **Quem faz a revisão técnica e metodológica** de cada um dos 113 a 128 clipes (checklist no doc 15). A IA auxilia na triagem; não aprova sozinha.
5. **Corrigir o cadastro** de 3 casos ambíguos antes do casamento final (Rosca Scott / Scott máquina / Direta máquina todos como `machine`; desenvolvimento sem posição; par cavalinho máquina × barra marcado como duplicata com implementos diferentes).

## O que vem depois da aprovação

Roadmap em 6 etapas no doc 16 e prompt definitivo no doc 17. Etapa 0 (sem custo, sem risco) pode começar antes da compra: preencher `movement_pattern` e `primary_muscles` nos 134, corrigir os 3 cadastros, criar a tabela `exercise_media` vazia e o script de cobertura.

## Observações de entrega

- Os docs 13 e 15 são **planos** (performance e testes), não relatórios, porque nada foi implementado nesta etapa. Viram relatórios na etapa 2.
- Nenhum arquivo contém dados de usuários. `created_by` aparece só como "sistema".
- Preços em R$ pelo câmbio PTAX de 2026-12-08 (R$ 5,77). Valores de GymVisual, Fiverr e Upwork vieram de terceiros e estão marcados assim.
