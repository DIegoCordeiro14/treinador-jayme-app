# 02 — Auditoria de dependência do YouTube para demonstração de exercício

> Fase 24 "Exercise Motion Engine" · etapa de auditoria, somente leitura (2026-12-08).
> Nenhum código, banco ou commit alterado. Inventário por exercício em `01-EXERCISE-INVENTORY.csv`;
> números-base em `14a-COVERAGE-BASELINE.md` (mesma pasta).
> Fonte dos números: SELECTs no projeto Supabase `udetswmnejfqtetvjpjz` e grep em `src/`, `public/`,
> `database/`, `supabase/migrations/`, `next.config.mjs`.

---

## 1. Resumo

- O YouTube é hoje a **única** mídia de demonstração: 128 dos 134 exercícios têm algo em
  `youtube_url`; `gif_url` está vazia em 100% das linhas.
- Toda a dependência de código passa por **um componente**: `src/components/workout/exercise-media-player.tsx`.
  Ele é importado em exatamente dois lugares (biblioteca e execução). Trocar a demonstração = trocar
  esse componente + a fonte de dados que ele recebe (`youtube_url` → nova mídia).
- Fora dele, o YouTube aparece só como: ícone "tem vídeo" no editor do plano, dois domínios de imagem
  em `next.config.mjs`, 20 URLs de seed em `database/schema.sql`, a migração de saneamento V14 e o
  **registro metodológico** (`source-registry.ts`), que não é demonstração e deve ser preservado.
- Não há CSP (`Content-Security-Policy`) no projeto; nada bloqueia ou libera `frame-src` hoje.
- O service worker ignora qualquer requisição cross-origin: 0% da mídia atual funciona offline.

---

## 2. Contagens (banco, 2026-12-08)

| Métrica | Valor | Como foi medido |
|---|---:|---|
| Exercícios no catálogo | 134 | `count(*) from exercises` |
| Públicos (`is_public = true`) | 134 | — |
| Personalizados (`created_by is not null`) | 0 | — |
| **Ativos** (is_public OU usados em plano/sessão/preferência) | 134 | definição em `14a` |
| Usados de fato (≥ 1 `workout_exercises`, `session_sets` ou `exercise_preferences`) | 85 | 73 em planos; 74 com séries; 4 com preferência |
| Nunca usados | 49 | — |
| `youtube_url` com ID de vídeo válido (11 chars, `watch?v=`) | 93 | regex do próprio player |
| `youtube_url` de **busca** (`/results?search_query=`) | 35 | — |
| `youtube_url` nula (anulada pela migração V14) | 6 | — |
| Shorts (`/shorts/`) | 0 | — |
| ID inválido (URL do YouTube que não casa com a regex e não é busca) | 0 | — |
| `gif_url` preenchida | 0 | — |
| `movement_pattern`, `functional_family`, `primary_muscles`, `secondary_muscles` preenchidos | 0 | colunas existem, estão vazias nos 134 |
| Séries registradas (`session_sets`) | 4.020 | 3.595 (89%) em exercícios com vídeo válido |
| Substituições registradas (`session_sets.substitute_exercise_id`) | 0 | coluna existe, nunca usada |
| Pares de cadastro duplicado (mesmo exercício com dois nomes) | 6 | herdados da auditoria APEX V14; confirmados no banco |

Exercícios **usados** sem demonstração real: 6 com URL nula (Elevação Pélvica, Face Pull, Panturrilha
em Pé, Supino Inclinado, Supino Inclinado com Halteres, Supino Reto com Halteres) + 7 com link de busca
(Abdominal infra na máquina, Cadeira abdutora, Coice de glúteo na polia, Pull down na corda, Puxada com
triângulo, Rosca concentrada na polia, Rotação de tronco na máquina). Juntos somam 20 prescrições em
planos e 425 séries históricas.

---

## 3. Pontos do código que dependem do YouTube

Legenda da coluna "Ação": **SUBSTITUIR** = demonstração principal, alvo da Fase 24;
**AJUSTAR** = não é mídia, mas lê `youtube_url`; **PRESERVAR** = referência metodológica/aula ou
histórico, não mexer.

### 3.1 Componentes de UI

| Arquivo:linha | O que faz | Ação |
|---|---|---|
| `src/components/workout/exercise-media-player.tsx:12-16` | `youtubeVideoId(url)`: extrai ID de 11 chars de `watch?v=`, `embed/`, `shorts/`, `youtu.be/`. Link de busca ou nulo → `null`. | SUBSTITUIR (vira resolvedor de mídia genérico ou é aposentado) |
| `exercise-media-player.tsx:18-30` | Sem ID → caixa "Demonstração em vídeo em produção para este exercício. Siga as instruções em texto." Nunca mostra vídeo de outro exercício. | SUBSTITUIR (manter o comportamento honesto de fallback) |
| `exercise-media-player.tsx:34-42` | Depois do toque: `<iframe src="https://www.youtube-nocookie.com/embed/{id}?autoplay=1&playsinline=1&rel=0&modestbranding=1">`, `allow="autoplay; encrypted-media; picture-in-picture; fullscreen"`, `referrerPolicy="strict-origin-when-cross-origin"`. | SUBSTITUIR |
| `exercise-media-player.tsx:46` | Capa estática antes do toque: `<img src="https://i.ytimg.com/vi/{id}/hqdefault.jpg">` + rótulo "Toca aqui no app · usa dados móveis". | SUBSTITUIR |
| `src/components/workout/exercise-card.tsx:13` e `:198-208` | Diálogo de detalhe na biblioteca: seção "Demonstração" renderiza `<ExerciseMediaPlayer url={exercise.youtube_url} name={exercise.name} />`. | SUBSTITUIR (trocar prop `url` pela nova mídia) |
| `src/app/app/treinos/[id]/executar/page.tsx:21` e `:1561` | Durante a execução, dentro do `<details>` de cada exercício: `<ExerciseMediaPlayer url={ex.exercise.youtube_url} name={...} compact />`, logo abaixo do bloco "Coach EDN diz" e acima de dicas/erros (TR-31). | SUBSTITUIR (ponto de maior valor: é onde o aluno precisa ver o movimento) |
| `src/app/app/treinos/[id]/page.tsx:628` | Diálogo "Adicionar Exercício": `{ex.youtube_url && <PlayCircle .../>}` — ícone indicando "tem vídeo" (inclusive para os 35 links de busca, o que é enganoso). | AJUSTAR (ícone deve refletir a nova mídia) |
| `src/app/app/treinos/[id]/page.tsx:150` e `:272` | `supabase.from("exercises").select("*").eq("is_public", true)` — carrega `youtube_url` junto com tudo. | AJUSTAR (select continua, só muda o campo lido) |
| `src/app/app/exercicios/page.tsx:76-78` e `:283` | Biblioteca: `.from("exercises")...eq("is_public", true)` e renderiza `<ExerciseCard>`; não toca em YouTube diretamente. | nenhuma (indireto via `ExerciseCard`) |
| `src/hooks/useSupabase.ts:95-99` | `getExercises()` → `select("*")` público. | nenhuma |
| `src/components/workout/exec-swap-sheet.tsx:44-50`, `swap-exercise-sheet.tsx:38-43` | Troca de exercício (execução e editor). Não exibem mídia. Candidatos: `exec-swap-sheet` lista por `muscle_group` **sem filtro `is_public`** (40 itens); `swap-exercise-sheet` filtra a biblioteca em memória por `muscle_group` e nome. | nenhuma hoje; oportunidade de mostrar a nova mídia na escolha |
| `src/components/workout/plan-exercise-row.tsx`, `plan-editor.tsx` | Sem mídia (só ícone `Play` de "iniciar treino", não é YouTube). | nenhuma |

Não existe mais a árvore duplicada `src/app/(app)/...` citada pela APEX V14 (removida em M-18);
verificado: `ls src/app/(app)` não existe. Só há **uma** cópia de cada tela.

### 3.2 APIs e motores

| Arquivo:linha | O que faz | Ação |
|---|---|---|
| `src/app/api/*` (todas as 46 rotas) | **Nenhuma rota lê, grava ou valida `youtube_url`/`gif_url`.** `generate-workout/route.ts:453` monta o prompt com `id|name[ADV]`; `:726` e `:734` validam IDs e `is_isometric`. `extract-workout/route.ts:56`, `ai-coach/route.ts:261`, `perfil/page.tsx:195`, `treinos/importar/page.tsx:39` selecionam só `id, name, muscle_group`. | nenhuma |
| `src/lib/edn/athlete-context.ts:311-315` | Biblioteca pública para o gerador: `select('id, name, muscle_group, equipment, difficulty, is_compound, is_metabolic, is_isometric').eq('is_public', true)`. Não lê mídia. | PRESERVAR |
| `src/lib/edn/*` (174 motores) | Zero ocorrências de `youtube`, `gif_url`, `iframe`. Dependem de `id`, `name`, `muscle_group`, `equipment`, `difficulty`, flags `is_*`. | PRESERVAR |

### 3.3 Tipos, config, service worker

| Arquivo:linha | O que faz | Ação |
|---|---|---|
| `src/types/index.ts:110-111` | `Exercise.youtube_url: string \| null; gif_url: string \| null`. | AJUSTAR (adicionar o novo campo/objeto de mídia; manter os antigos até a migração terminar) |
| `next.config.mjs:7-8` | `images.remotePatterns` libera `i.ytimg.com` e `img.youtube.com` (o player usa `<img>` cru, não `next/image`, então hoje isso nem é exercitado). | AJUSTAR (trocar/adicionar o domínio da nova mídia, ex.: Storage do Supabase) |
| `next.config.mjs:28-37` | Headers: `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`. **Não há `Content-Security-Policy`** em nenhum arquivo (`grep -ri content-security-policy src next.config.mjs` vazio; não existe `middleware.ts`). | nenhuma (se um dia houver CSP, incluir `media-src`/`img-src` da nova origem) |
| `public/sw.js:38` | `if (request.method !== 'GET' \|\| url.origin !== self.location.origin) return;` — ignora cross-origin: nem iframe nem miniatura são cacheados. Cache `coach-edn-v5`. | AJUSTAR (se a nova mídia for servida de outra origem, o SW precisa de regra própria para ela; se for same-origin em `/public`, entra como asset estático) |
| `src/app/globals.css:46-47` | `img, video, iframe, canvas, svg, table { max-width: 100% }` — regra genérica, já cobre `<video>`. | nenhuma |

### 3.4 Banco, seeds e migrações

| Arquivo:linha | O que faz | Ação |
|---|---|---|
| `database/schema.sql:87-88` | `youtube_url text, gif_url text` na tabela `exercises`. | PRESERVAR colunas (não dropar: histórico e rollback); nova mídia em coluna/tabela nova |
| `database/schema.sql:772-932` | Seed inicial: 20 exercícios com `youtube_url` fixo (`rT7DgCr-3pg`, `DbFgADa2PL8`, … `-M4-G8p1fCI`). A APEX V14 já apontou que vários **divergem do banco** (ex.: `1Tq3QdYUuHs` está no seed como "Cadeira Flexora" e no banco como "Mesa Flexora", onde está correto). O seed **não** é a fonte de verdade. | AJUSTAR quando a nova mídia existir (ou documentar que o seed está defasado) |
| `supabase/migrations/20261201_v14_exercise_media_cleanup.sql:7-13` | Anulou `youtube_url` de 6 exercícios (3 quebrados/bloqueados: `Fynry-4KKOo` 401, `kYMTJAx_dTM` 401, `-M4-G8p1fCI` 404; 3 de variante errada: `RGeSgQmO1EU`, `G-i3jMIbDmo`, `xDmFkJxPzeM`). Valores antigos nos comentários. | PRESERVAR (histórico; já aplicada) |
| `supabase/migrations/20261201_v9_p0_privacy_rls.sql:48` | Comentário sobre "embeds do PostgREST" — nada a ver com YouTube. | nenhuma |
| `scripts/v10/schema-columns.json:381` | Lista `youtube_url` como coluna conhecida (checagem de selects). | AJUSTAR se a coluna nova entrar no checklist |

### 3.5 Referência metodológica — PRESERVAR

| Arquivo:linha | O que faz | Ação |
|---|---|---|
| `src/lib/edn-methodology/source-registry.ts:15-18` | `edn_youtube`: canal oficial `https://www.youtube.com/@jaymedelamadrid`, `kind: 'video_channel'`, `accessStatus: 'not_scrapable'`. É **fonte da metodologia**, não demonstração de exercício. | **PRESERVAR** |
| `src/lib/edn-methodology/types.ts:16` | `'official_public_content' // conteúdo público oficial (YouTube/Instagram)` — tipo de evidência. | **PRESERVAR** |
| `docs/EDN_SOURCE_REGISTRY.md:6,11`, `docs/KNOWN_LIMITATIONS.md:5` | Registro de que o canal não foi transcrito; regras dependentes ficam `pending_review`. | **PRESERVAR** |
| `docs/methodology-audit/*` (matriz de exercícios, evidências, gaps) | Citam YouTube como fonte de evidência metodológica. | **PRESERVAR** |
| `scripts/methodology-audit/training/t04-substitution-matrix.ts` | Gera a matriz de substituição a partir dos motores; não usa mídia. | nenhuma |

Nenhum dos 93 vídeos do catálogo é do canal `@jaymedelamadrid` (APEX V14, §2.3). Não existe hoje
nenhum ponto no código que mostre "aula/explicação longa" como mídia separada da demonstração; a
estratégia V14 (§4.1) sugere criar esse link opcional fora do caminho crítico, mas não foi implementado.

---

## 4. O que a auditoria APEX V14 já concluiu (`docs/apex-v14/06-EXERCISE-MEDIA-COVERAGE.csv` + `07-EXERCISE-MEDIA-STRATEGY.md`, 2026-12-01)

Planilha com 134 linhas, uma por exercício, separador `;`. Colunas: URL, formato, fonte (canal),
HTTP/oEmbed, animada, duplicada com, suspeita de não correspondência, licença, revisão técnica,
teste Web/Android, offline, status final.

Conclusões que seguem válidas em 2026-12-08:

- **Status final = "Não aprovada" em 134/134.** Cobertura aprovada 0,0%. Critério: mídia animada,
  acessível, correspondente ao exercício, com licença confirmada e revisão técnica (CREF).
- Formato: 99 "vídeo do YouTube (iframe)" + 35 "página de busca do YouTube". Animação: 0.
- HTTP/oEmbed: 96 incorporáveis (oEmbed 200), 2 bloqueados (401), 1 inexistente (404), 35 buscas.
  Os 3 problemáticos e os 3 de variante errada foram anulados pela migração V14 → hoje restam
  **93 vídeos** e todos os 93 eram incorporáveis na data da auditoria (não revalidado agora; ver §6).
- Suspeita de não correspondência: 2 fortes e 4 moderadas (as 6 já tratadas pela migração), 5 leves
  **ainda no ar**: Tríceps Testa e Prancha (vídeos com várias variações), Oblíquo na Polia (wood
  chopper), Hip Thrust com Halter e Panturrilha em Pé com Halteres (equipamento não confirmado).
- Licença: **não confirmada em 100%**. 50 canais de terceiros (ScottHermanFitness 16, LIVESTRONG 6,
  Cloud Gym 6, …). Embed pelo player oficial é tolerado pelos termos do YouTube; baixar, cortar,
  converter em GIF ou cachear offline **não** é.
- Revisão técnica/anatômica: pendente em 100%.
- Offline: 0% (service worker ignora cross-origin; termos do YouTube não permitem cache).
- Android (Capacitor): não verificado em aparelho; riscos de iframe em WebView listados.
- 6 pares de cadastro duplicado (confirmados hoje no banco, ambos os lados ainda existem):
  Desenvolvimento no smith ↔ Desenvolvimento no Smith Machine; Remada cavalinho (T-bar) ↔ Remada
  Cavalinho / Remada T; Agachamento hack ↔ Hack Squat; Cadeira abdutora ↔ Abdução de Quadril na
  Máquina; Rosca Scott ↔ Rosca Scott na Máquina; Glúteo no Cabo (Kickback) ↔ Coice de glúteo na polia.
- Estratégia recomendada (§4): loop curto 3–8 s em MP4 H.264 (+ WebM), sem áudio, ≤ 600 KB, pôster
  WebP; conteúdo próprio (gravação padronizada ou 3D encomendado com cessão de direitos) para os
  exercícios realmente usados; governança `reviewStatus = draft` → publicado só após revisão CREF +
  licença registrada; componente único `ExerciseMediaPlayer` com loop, pausa, tela cheia, 0,5×,
  carregamento progressivo, fallback de pôster, `prefers-reduced-motion`, um player por vez.
- O que a V14 **já entregou** (M-08/M-09): o componente único `exercise-media-player.tsx` com capa
  estática + toque para carregar iframe `youtube-nocookie`, fallback honesto para link de busca, e a
  migração que anulou os 6 links ruins. O que **não** entregou: nenhuma animação, nenhuma licença,
  nenhuma revisão técnica, nenhuma unificação de duplicatas.

Diferença entre o que a V14 mediu e o banco de hoje: a V14 contava 84 exercícios usados (76 em
planos, 74 com séries, 3.910 séries); hoje são 85 usados (73 em planos, 74 com séries, 4.020 séries).
Planos foram editados/removidos e novas séries registradas desde então.

---

## 5. O que NÃO pode mudar

1. **`exercises.id`** (uuid). É chave estrangeira de `workout_exercises`, `session_sets.exercise_id`,
   `session_sets.substitute_exercise_id`, `exercise_preferences`, `personal_records`, `progressions`,
   `rest_prescription_history`, `workout_discomfort_logs`, e aparece em `profiles.favorite_exercises /
   disliked_exercises / forbidden_exercises` (arrays de uuid). Unificar duplicatas = **merge por
   remapeamento de FKs**, nunca apagar e recriar.
2. **`exercises.name`**: os motores casam por nome. `fallback-plan-generator.ts:75-88`
   (`MUSCLE_PRIORITY` com 25 nomes exatos, ex.: "Leg Press 45°", "Rosca Scott", "Cadeira Abdutora");
   `exercise-rotation-engine.ts:47-96` (`classifyPattern` por regex no nome normalizado);
   `exercise-selector.ts:86-103, 165, 251` (blacklist/prefer por palavras-chave de lesão);
   `condition-mapping.ts:26-32` e `movement-taxonomy.ts:36-100` (restrições por região do corpo).
   Renomear um exercício pode silenciosamente tirá-lo do fallback ou mudar sua classificação de padrão.
3. **Motores em `src/lib/edn/*` e `src/lib/edn-methodology/*`**: fora do escopo. Nenhum lê mídia.
   Em especial `source-registry.ts` (canal oficial) é registro metodológico, não demonstração.
4. **Histórico**: `session_sets` (4.020 linhas), `workout_exercises` (190), `rest_prescription_history`
   (72), `personal_records`, `exercise_preferences` (4), `workout_discomfort_logs` (17) não podem ser
   tocados pela troca de mídia.
5. **Colunas `youtube_url` e `gif_url`**: manter até a nova mídia cobrir os exercícios ativos; a
   migração V14 é reversível só porque as colunas existem. Deprecar depois, não antes.
6. **Comportamento de fallback honesto** (`exercise-media-player.tsx:20-30`): nunca mostrar vídeo de
   outro exercício nem abrir busca externa durante o treino. É regra de produto da V14 (M-08).
7. **`is_public`**: 134/134 são públicos e a biblioteca, o gerador (`athlete-context.ts:313`) e o
   editor filtram por isso. Não usar `is_public` como mecanismo de "esconder exercício sem mídia":
   isso tiraria o exercício do gerador e do editor, não só da demonstração.
8. **Dados pessoais**: `created_by` referencia `profiles`. Nenhum arquivo da Fase 24 deve carregar uuid
   de usuário (aqui todos são `null` = sistema).

---

## 6. Limitações desta auditoria

- Não refiz as checagens HTTP/oEmbed dos 93 vídeos (a V14 fez em 2026-12-01). O número "93 válidos"
  significa "URL com ID bem formado", não "vídeo ainda existe e permite embed".
- `usado_pelo_gerador` e `usado_em_substituicoes` no CSV estão como "sim" para todos os 134 porque
  o gerador recebe a biblioteca pública inteira e a troca lista por `muscle_group`; o detalhe de quem
  tem nome fixo no fallback está em `observacoes`.
- Não testei o player em navegador nem no wrapper Android.
- "Quase igual" em `possivel_duplicata_de` usa os 6 pares da V14 + igualdade de nome normalizado;
  variantes legítimas (ex.: "Supino Inclinado" vs "Supino Inclinado com Halteres") não foram marcadas
  como duplicata de propósito.
