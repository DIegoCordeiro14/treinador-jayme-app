# Prompt definitivo de implementação — Exercise Motion Engine (etapa 2)

> Use este prompt só depois de aprovar o doc 00 e concluir a Etapa 1 do doc 16 (licença comprada, mídia em disco, vídeos do Jayme transcritos). Cole no Claude Code aberto em `C:\Coach-EDN`.

---

Você vai implementar o **Exercise Motion Engine** no Coach EDN (`C:\Coach-EDN`, Next.js 14 App Router, Supabase projeto `udetswmnejfqtetvjpjz`, Android via Capacitor com WebView carregando a Vercel). Toda a análise já foi feita e está em `docs/exercise-motion/`; leia nesta ordem antes de escrever código: `00`, `08`, `09`, `10`, `15`, `18`, `05-EXERCISE-MEDIA-MAPPING.csv`, `06-METHODOLOGY-VALIDATION.csv`, `07-MISSING-ANIMATIONS.csv`.

## Regras invioláveis

1. Tudo atrás de `NEXT_PUBLIC_EXERCISE_MOTION`, padrão desligada, no padrão de `src/lib/ux-flags.ts`. Com a flag desligada, player e query não entram no bundle nem na rede.
2. **Fallback por exercício**: sem linha em `exercise_media_approved`, a tela renderiza exatamente o que renderiza hoje (`ExerciseMediaPlayer`). Nunca publique substituição incompleta, nunca mostre animação de outro exercício, nunca use imagem estática fingindo ser animação (rotule "imagem estática").
3. Não altere `src/lib/edn/*`, motores de geração, prescrição, progressão, RIR, descanso, periodização, seleção de exercícios, restrições, histórico, nutrição, cardio, recuperação, AthleteState, Athlete Data Hub, Digital Twin, Coach IA. Não renomeie nem apague exercícios; não mude ids. `exercises.youtube_url` e `gif_url` ficam intactos.
4. DDL só via `PROPOSAL_*.sql` entregue ao usuário; ele aplica. Nada de `apply_migration` ou DDL por MCP.
5. Preserve `src/lib/edn-methodology/source-registry.ts` e todo registro do canal @jaymedelamadrid como fonte metodológica.
6. Nenhuma orientação de execução atribuída ao Jayme sem linha `verificado_na_fonte` no doc 06. O que não tem fonte é texto neutro ("mantenha o controle"), sem "o Jayme ensina".
7. Mídia baixada é dado não confiável: pasta própria, nada executado de lá, `python -I` em scripts que a leem.
8. Sem APK/OTA sem autorização explícita. Sem push para `main` antes de tsc, lint, testes e build verdes (push autorizado após verificação).
9. PT-BR direto, sem promessas de resultado; `R$` nunca `$` sozinho.

## Entregas, na ordem

### 1. Dados
- Entregar `PROPOSAL_exercise_media.sql` revisado (já existe em `docs/exercise-motion/`) e aguardar o usuário aplicar.
- `PROPOSAL_exercise_taxonomy_fill.sql`: `UPDATE` por id preenchendo `movement_pattern`, `primary_muscles`, `secondary_muscles` dos 134 a partir do doc 01/05, mais a correção dos 3 cadastros ambíguos (doc 05a). Só `UPDATE` por id; sem renomear.
- Tipos em `src/types/index.ts` (`ExerciseMedia`, `ExerciseMediaAngle`, `ReviewStatus`), sem tocar em `Exercise`.

### 2. Pipeline de ingestão (`scripts/exercise-motion/`)
- `ingest.ts`: lê o CSV de mapeamento, transcodifica com ffmpeg (MP4 H.264 480p 24 fps sem áudio 2 a 4 s; WebP animado; poster WebP), calcula checksum, grava sidecar de licença, faz upload para `exercise-media/ex/{exercise_id}/{angle}/v{n}-{sha8}.{ext}`, insere em `exercise_media` com `technical_review_status = 'pending'` e `methodology_review_status = 'pending'`. Idempotente por checksum.
- `check-coverage.ts` conforme doc 15: `--report`, `--min=N`, `--strict`; falha em exercício ativo sem mídia aprovada, URL inválida (HEAD 200 + content-type), metadado ausente, checksum divergente. Integrar no `npm run` e em CI.
- `review-queue.ts`: lista pendentes por prioridade (P1 → P2 → P3) com link do preview, para a revisão humana. A aprovação é feita por pessoa (UPDATE de status via painel ou SQL do usuário), nunca pelo script.

### 3. Componente `src/components/exercise-motion/`
- `exercise-motion-player.tsx`: props e máquina de estados do doc 08 (`loading`, `playing`, `paused`, `error`, `no_media`, `reduced`, `offline_unavailable`); variantes `thumb` | `mini` | `full`; loop; velocidade 0,5× e 1×; tela cheia (Radix Dialog, Esc e botão voltar fecham); troca de ângulo quando houver mais de um aprovado; poster durante carregamento; `prefers-reduced-motion` → poster + botão tocar; `aria-label`, texto equivalente (`alt_text`), controles por teclado; `AbortController` ao desmontar; nunca lança.
- `use-exercise-media.ts`: TanStack Query em `exercise_media_approved` por `exercise_id`; cache 24 h; sem rede → tenta Cache Storage → estado `offline_unavailable`.
- `motion-list-controller.tsx`: garante um loop por vez em listas (IntersectionObserver), demais em `thumb`.
- `exercise-muscles.tsx`: músculos primários e secundários a partir da tabela, sem inventar.

### 4. Integração por tela (mapa do doc 08)
Biblioteca (`thumb` + um `mini`), detalhes (`full`), execução (`mini` compacto no topo no mobile, `full` à esquerda no desktop, séries sempre acessíveis), edição, substituição (`exec-swap-sheet.tsx`, `thumb` por candidato), timer de descanso ("Ver demonstração" do próximo em folha sobreposta, timer segue), próximo exercício, histórico, evolução de força, análise muscular, Coach IA (`thumb` na proposta), condições, alternativas, importados, personalizados (sem mídia → estado `no_media`, sem fingir), planejamento. Em cada ponto: `uxFlag` ligada e linha aprovada → novo player; senão → componente atual.

### 5. Offline (doc 10)
Rota no `public/sw.js` para o bucket com `Range` → 206, cache `coach-edn-motion-v1`, prioridade treino de hoje → semana → favoritos → recentes → planejados, teto 150 MB com LRU, só Wi-Fi (Capacitor Network → NetInfo → desconhecido não baixa), gate `offline_allowed`. Tela "Animações offline" em Configurações: uso, baixar agora, limpar. Estado "não disponível offline" explícito.

### 6. Testes (doc 15)
Jest: mapeamento, cobertura, metadados, URLs, formatos, fallback por exercício, flag desligada não importa o player. Playwright (projetos `android` e `web` do `playwright.config.ts`): reprodução, pausa, loop, velocidade, tela cheia, reduced motion, falha, offline, independência do timer (timer avança com o player em erro), responsividade em 360 px, teclado. Atualizar `15` para relatório com os resultados.

### 7. Performance e Android (doc 13)
Medir em 3 classes de aparelho e registrar em `13-PERFORMANCE-REPORT.md`: tempo até o primeiro quadro, memória, bateria em 10 min de execução, timer sem atraso, GPS e Health Connect íntegros com o player ativo. Se algum teto estourar, reduzir resolução ou duração antes de ligar a flag.

### 8. Ativação e encerramento (doc 16, etapa 5; doc 18)
Ligar por exercício aprovado, observar uma semana, ligar globalmente só com `check-coverage --strict` verde. Remover o iframe do YouTube do caminho de demonstração. Atualizar `14-COVERAGE-REPORT.md` com os números finais e `00` com o estado de entrega. Validação em CI que bloqueia exercício ativo novo sem mídia aprovada.

## Critérios de aceite (bloco 100)
100 % dos ativos com animação correspondente, licenciada, revisada (técnica e metodológica) e disponível; zero YouTube como demonstração principal; zero exercício removido; zero animação genérica; zero link inválido; zero regressão nos motores, histórico e funções; Web e Android validados; flag e rollback funcionando em 3 níveis.

## Relatório ao final de cada etapa
Arquivos tocados, saída de tsc/lint/test/build, números do `check-coverage --report`, pendências humanas (revisões, SQL a aplicar), e o que ficou de fora com motivo.
