# Roadmap de implementação — Exercise Motion Engine

Pré-requisito: aprovação do Cenário A (doc 00).

**Progresso em 2026-12-08** (ver doc 00 "Estado de entrega"):
- Etapa 0: código e propostas prontos; falta o usuário aplicar `PROPOSAL_exercise_media.sql` e `PROPOSAL_exercise_taxonomy_fill.sql` e revisar as 38 classificações `media` do CSV 01a. Registro de fontes atualizado (Drive acessível pelo conector autorizado).
- Etapa 1: **não iniciada** — compra e transcrição são decisões humanas.
- Etapa 2: scripts de ingestão, revisão e cobertura prontos; aguardam mídia licenciada.
- Etapa 3: componente, wrapper e integração entregues com a flag desligada; build, lint e testes verdes.
- Etapa 4: service worker, gerenciador e tela offline entregues; medição em aparelhos pendente.
- Etapa 5: não iniciada.
 Cada etapa só começa quando a anterior tiver critério de saída cumprido. Tudo atrás da flag `NEXT_PUBLIC_EXERCISE_MOTION` (padrão desligada).

## Etapa 0 — Base de dados sem custo (pode começar antes da compra)

- Preencher `movement_pattern`, `primary_muscles`, `secondary_muscles` nos 134 (hoje vazios) a partir do doc 01 e 05; revisão humana da classificação.
- Corrigir os 3 cadastros ambíguos (Scott/Scott máquina/Direta máquina; desenvolvimento sem posição; par cavalinho).
- Aplicar `PROPOSAL_exercise_media.sql` (tabela, view `exercise_media_approved`, bucket, RLS) **após aprovação do usuário**, vazia. `youtube_url` intacta.
- Criar `scripts/exercise-motion/check-coverage.ts` (doc 15) e rodar em CI em modo `--report`.
- Atualizar `docs/EDN_SOURCE_REGISTRY.md` e `source-registry.ts`: Drive acessível (hoje marcado `auth_required`).
- Saída: colunas preenchidas, tabela criada, script rodando, zero mudança visível ao usuário.

## Etapa 1 — Licença e aquisição

- Gates antes de pagar: licença em nome da PJ; confirmação escrita de "one Licensee" para web + Android; preço e prazo de custom order para as 6 lacunas; arquivar termos, recibo e lista dos 697.
- Comprar MoveKit **Complete**. Baixar os 113 clipes casados para pasta isolada (dados não confiáveis: sem executar nada de lá).
- Abrir GymVisual manualmente para as 15 lacunas (termos de busca no doc 07) e decidir encomenda × compra avulsa.
- Em paralelo: baixar e transcrever os 38 vídeos de execução do Jayme (Whisper local); completar `06-METHODOLOGY-VALIDATION.csv` com as orientações verificadas.
- Saída: mídia licenciada em disco, matriz metodológica com os vídeos incorporados.

## Etapa 2 — Pipeline e revisão

- Pipeline de ingestão (doc 09): ffmpeg → MP4 H.264 480p 24 fps 2 a 4 s loop + WebP animado + poster WebP; checksum; sidecar de licença; upload para `exercise-media/ex/{exercise_id}/{angle}/v{n}-{sha8}.{ext}`; linha em `exercise_media` com `technical_review_status = pending`.
- Revisão técnica (checklist do doc 15): equipamento, pegada, posição, trajetória, amplitude, lateralidade batem com o registro.
- Revisão metodológica: confronto com a matriz do doc 06 (escápulas no supino, músculo-alvo por padrão, excêntrica controlada, sticky point). Reprovado → substituir, adaptar ou encomendar; nunca aprovar "porque o nome é igual".
- Começar pelos 13 de P1, depois P2 por uso, depois P3.
- Saída: `exercise_media_approved` com os aprovados; `check-coverage --report` mostrando o avanço.

## Etapa 3 — Componente e integração

- `ExerciseMotionPlayer` (doc 08) com testes Jest e Playwright (doc 15): estados, loop, velocidade, tela cheia, reduced motion, falha, independência do timer.
- Integração nas 19 superfícies (mapa no doc 08) usando a variante certa por tela; biblioteca com thumb + um loop por vez; execução com player compacto no topo e séries acessíveis; desktop com animação à esquerda.
- Fallback por exercício: sem linha aprovada, renderiza o componente atual.
- `next.config` remotePatterns para o bucket; CSP.
- Saída: build, lint, testes verdes; flag ainda desligada em produção.

## Etapa 4 — Performance, Android e offline

- Medição em 3 classes de Android (protocolo do doc 13): decodificação, memória, bateria, timer sem atraso, GPS e Health Connect íntegros.
- Service worker: rota explícita para o bucket com `Range` → 206, cache `coach-edn-motion-v1`, teto 150 MB, LRU, só Wi-Fi, gate `offline_allowed` (doc 10). Tela "Animações offline" com uso e limpeza.
- Web: Chrome, Edge, Firefox, Safari, PWA, responsivo, teclado, TalkBack.
- Saída: relatórios 13 e 15 convertidos de plano em resultado.

## Etapa 5 — Ativação gradual e encerramento

- Ligar a flag para os exercícios aprovados (por exercício), observar erros e métricas por uma semana.
- Quando `check-coverage --strict` passar (134/134 aprovados, licenciados, disponíveis), ligar globalmente.
- Remover o iframe do YouTube do caminho de demonstração; manter `youtube_url` e o registro metodológico. Validação em CI impede novo exercício ativo sem mídia aprovada.
- APK/OTA: não há mudança nativa prevista; se o service worker ou permissões exigirem, pedir autorização explícita.
- Saída: critérios do bloco 100 atendidos; `14-COVERAGE-REPORT.md` final.

## Prazo e custo de referência

4 a 6 semanas de calendário para o Cenário A, com a revisão humana como caminho crítico (113 a 128 clipes × 2 revisões). Custo direto R$ 3.400 realista, R$ 7.050 conservador (doc 03 e 05a). Nenhuma recorrência.

## Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Clipe do MoveKit mostra variante errada (histórico da V14) | Revisão dupla por mídia; `check-coverage` não aceita URL como prova |
| Autoplay bloqueado em WebView com economia de bateria | Estado `reduced` com poster + botão; medição obrigatória antes de ligar |
| Licença MoveKit contestada (licenciante pessoa física) | Arquivar termos e recibo; plano B GymVisual |
| Orientações sem fonte atribuídas ao Jayme | Matriz do doc 06 é o único insumo; o que não tem fonte vira texto neutro |
| Renomear duplicatas quebra o gerador de fallback | Não renomear; compartilhar mídia entre equivalentes via `exercise_media` |
