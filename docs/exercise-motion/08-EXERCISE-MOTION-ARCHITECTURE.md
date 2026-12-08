# 08 — Arquitetura do Exercise Motion Engine (Fase 24)

> Etapa de **desenho**. Nada aqui foi implementado em `src/`, nenhum DDL foi aplicado.
> Base lida: `src/components/workout/exercise-media-player.tsx` (player atual, iframe do YouTube com
> capa estática), `exercise-card.tsx`, `treinos/[id]/executar/page.tsx`, `public/sw.js`,
> `src/lib/ux-flags.ts`, `src/lib/offline-queue.ts`, migração
> `supabase/migrations/20261201_v14_exercise_media_cleanup.sql` e `docs/apex-v14/07-EXERCISE-MEDIA-STRATEGY.md`
> (cobertura aprovada hoje: **0 / 134**).

---

## 1. Decisões em uma página

| Tema | Decisão | Por quê (resumo) |
|---|---|---|
| Formato principal | **MP4 / H.264 (High, yuv420p), 480p, sem áudio, 2–4 s, loop** | Decodificação por hardware em todo Android WebView, Chrome e Safari; menor custo de CPU/bateria; autoplay muted inline funciona nos três; ~150–300 KB por clipe |
| Fallback | **WebP animado** (poster) → quando `<video>` falhar, e **poster WebP estático** como último degrau | WebP animado toca onde `<video>` é bloqueado (WebView com políticas estranhas, economia de dados do sistema) e não exige JS; o poster estático nunca finge ser animação (tem rótulo "imagem estática") |
| Segundo encode (opcional, fase 2) | WebM / VP9 ou AV1 como `<source>` adicional | Só se o custo de armazenamento justificar; H.264 já cobre 100% do parque |
| Componente | `ExerciseMotionPlayer` universal, três variantes (`thumb`, `mini`, `full`) | Uma máquina de estados, um contrato de dados, uma acessibilidade |
| Dados | Tabela nova `exercise_media` (N por exercício: ângulo × formato × versão). `exercises.youtube_url` e `gif_url` **intactos** | Migração sem corte: o app só troca para animação quando existir mídia **validada** para aquele exercício |
| Fallback de produto | Sem `exercise_media` validada → o app mostra **exatamente o que mostra hoje** (`ExerciseMediaPlayer` com YouTube ou "demonstração em produção") | Nunca publicar substituição incompleta (regra M-08) |
| Flag | `NEXT_PUBLIC_EXERCISE_MOTION` (padrão **desligada**), no padrão de `ux-flags.ts` | Ver `18-ROLLBACK-PLAN.md` |
| Independência | Player nunca bloqueia timer, registro de série, GPS, Health Connect, sync nem fila offline. Falha = estado visual | Seção 7 |

---

## 2. Comparação de formatos

Estimativas para um clipe **em loop de ~3 s, 480p (854×480 ou 480×480), 24–30 fps, sem áudio**, cena de academia com fundo estático e um atleta se movendo. Valores de referência de encodes típicos com ffmpeg (CRF padrão); os números reais serão medidos no pipeline (`09-MEDIA-STORAGE-STRATEGY.md`).

| Formato | Tamanho típico (3 s, 480p) | Android WebView (Chromium ≥ 90) | Chrome desktop | Safari / iOS | Decodificação | CPU / bateria | Autoplay muted inline | Loop perfeito | Velocidade 0,5× | Observações |
|---|---:|---|---|---|---|---|---|---|---|---|
| **MP4 / H.264** | 150–300 KB | Sim, HW | Sim, HW | Sim, HW | Hardware em praticamente todo aparelho desde 2012 | **Baixíssimo** | Sim (`muted playsinline autoplay loop`) | Sim (pode haver micro-salto de 1 frame em alguns WebViews; mitigado com `loop` nativo + GOP fechado) | Sim (`playbackRate`) | Melhor relação suporte × custo. Precisa `yuv420p`, `-movflags +faststart` |
| WebM / VP9 | 100–220 KB (~30 % menor que H.264) | Sim; HW em aparelhos médios/novos, **software em aparelhos fracos** | Sim, HW | Safari 14.1+/iOS 17.4+ (parcial; historicamente problemático) | Mista | Médio em aparelho fraco (decodificação por software aquece e gasta bateria) | Sim | Sim | Sim | Bom segundo `<source>`; não como único formato |
| WebM / AV1 | 80–180 KB | Chromium sim; HW só em SoCs recentes (2021+) | Sim | Safari 17+ só com HW | Software em maioria do parque | **Alto** em aparelho fraco | Sim | Sim | Sim | Fase futura |
| WebP animado | 400–900 KB (lossy q75) | Sim | Sim | Sim (Safari 14+) | Software (decodificador de imagem) | Médio: decodifica frame a frame na thread de imagem; vários simultâneos pesam | Sempre toca (é `<img>`) — não há conceito de autoplay | Sim | **Não** (sem controle de velocidade nem pausa nativa) | Fallback. Não tem pausa; "pausar" = trocar por poster |
| GIF | 1,5–4 MB (256 cores, dithering) | Sim | Sim | Sim | Software | **Alto** (memória: frames descomprimidos em RGBA) | Sempre toca | Sim | Não | **Descartado**: 10× maior, sem controle, qualidade ruim |
| Lottie (JSON vetorial) | 30–150 KB para animação simples; biomecânica realista fica em 300 KB–1 MB e exige produção vetorial dedicada | Sim (lottie-web ~60 KB gz) | Sim | Sim | JS + Canvas/SVG na main thread | Médio-alto em loops contínuos; concorre com a thread do timer | Sim (JS) | Sim | Sim | Exige ilustrador/animador vetorial para 134 exercícios × ângulos; custo de produção alto; qualidade anatômica difícil |
| 3D / Three.js (modelo rigged + clipes) | Modelo + rig 2–8 MB uma vez; clipe de animação 20–60 KB | Sim (WebGL 2) | Sim | Sim | GPU + JS | **Alto** (GPU ligada o tempo todo, aquece); risco de contexto WebGL perdido em background | Sim | Sim | Sim | Troca de ângulo e músculo destacado "de graça", mas custo de produção (rig, animações por exercício) e de execução não cabem numa tela que também roda timer e GPS. Fica como visão de longo prazo |

### 2.1 Recomendação

1. **Principal: MP4/H.264** — `ffmpeg -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p -crf 23 -preset slow -g 48 -keyint_min 48 -an -movflags +faststart`, 480p, 24 fps, duração 2–4 s (um ciclo completo do movimento, com começo e fim na mesma posição para o loop não "pular").
2. **Fallback 1: WebP animado** (`-c:v libwebp_anim -lossless 0 -q:v 70 -loop 0`), 360p para segurar tamanho em ~300–500 KB. Usado quando `<video>` dispara `error`, quando `canPlayType('video/mp4; codecs="avc1.64001E"')` retorna vazio ou quando o aparelho está em **economia de dados** e o usuário optou por "só imagens".
3. **Fallback 2: poster WebP estático** (`thumbnail_url` / `poster_url`), sempre presente. Com rótulo visível "Imagem estática — animação indisponível" (nunca finge ser loop).
4. **Fallback 3: o que existe hoje** (`ExerciseMediaPlayer` com YouTube ou "demonstração em produção").

Velocidade 0,5× e pausa só existem no formato principal (`<video>`). Nos fallbacks o controle some e um texto explica ("Velocidade e pausa disponíveis só na animação em vídeo").

---

## 3. Componente `ExerciseMotionPlayer`

Arquivo proposto: `src/components/workout/exercise-motion-player.tsx` (novo). **Não substitui** `exercise-media-player.tsx`; o seletor fica num wrapper:

```
ExerciseDemo (wrapper)            ← o que as telas importam no futuro
 ├─ flag desligada                → <ExerciseMediaPlayer url={youtube_url} …/>   (hoje)
 ├─ sem exercise_media validada   → <ExerciseMediaPlayer …/>                     (hoje)
 └─ com mídia validada            → <ExerciseMotionPlayer media={…} variant=… />
```

### 3.1 Props

```ts
type MotionVariant = 'thumb' | 'mini' | 'full';

interface ExerciseMotionMedia {           // 1 linha de exercise_media já resolvida (ver §5)
  mediaId: string;
  mediaType: 'video_mp4' | 'video_webm' | 'webp_anim' | 'poster';
  mediaUrl: string;                       // URL versionada por checksum (09)
  posterUrl: string;                      // WebP estático, sempre presente
  thumbnailUrl: string;                   // 160–240 px, para listas
  cameraAngle: 'front' | 'side' | 'back' | 'three_quarter' | 'top';
  durationMs: number;
  fileSize: number;
  resolution: { w: number; h: number };
  offlineAllowed: boolean;
  version: number;
  checksum: string;
  attribution: string | null;             // texto curto obrigatório quando a licença exigir
  license: string;
}

interface ExerciseMotionPlayerProps {
  exerciseId: string;
  name: string;                           // nome em PT-BR para rótulos e alt
  media: ExerciseMotionMedia[];           // todos os ângulos/formatos válidos do exercício (status approved)
  variant?: MotionVariant;                // padrão 'full'
  autoplay?: boolean;                     // padrão: true em 'mini'/'full' quando reduced-motion = false
  loop?: boolean;                         // padrão true
  initialAngle?: ExerciseMotionMedia['cameraAngle'];
  primaryMuscles?: string[];              // já traduzidos pelo chamador
  secondaryMuscles?: string[];
  instructions?: { steps: string[]; tips?: string[]; commonErrors?: string[] };  // bloco expansível
  contextNote?: string;                   // técnica avançada: "Drop set: reduza 20 % e siga sem descanso"
  active?: boolean;                       // 'mini' em lista: só o ativo toca (regra "um loop por vez")
  priority?: 'current' | 'next' | 'idle'; // pré-carregamento (13-PERFORMANCE-PLAN)
  onStateChange?: (s: MotionState) => void;  // telemetria; nunca usado para bloquear nada
  className?: string;
}
```

### 3.2 Estados (máquina única, usada pelas três variantes)

```
                 ┌───────────────────────────────────────────────────────────────┐
                 │  prefers-reduced-motion OU dataSaver OU autoplay=false         │
                 ▼                                                               │
 ┌──────────┐  poster + botão "Tocar"  ┌─────────────┐  toque                    │
 │ no_media │                          │ reduced     │──────────┐                │
 └──────────┘                          └─────────────┘          │                │
   (sem exercise_media aprovada →                               ▼                │
    wrapper nem monta este player)   ┌──────────┐  canplay  ┌─────────┐ pausa ┌─────────┐
                                     │ loading  │──────────▶│ playing │──────▶│ paused  │
                                     │ (poster) │           └─────────┘◀──────└─────────┘
                                     └──────────┘   ▲           │  tocar
                                          │ error   │           │ error / stalled > 4 s
                                          ▼         │           ▼
                                     ┌──────────┐   │     ┌──────────────┐
                                     │ failed   │───┘     │ failed       │ → tenta próximo formato
                                     │ (poster +│ retry   │ (poster +    │   (mp4 → webp → poster)
                                     │  "Tentar │         │  "Imagem     │
                                     │  de novo")│        │  estática")  │
                                     └──────────┘         └──────────────┘
                                          │ offline e não cacheado
                                          ▼
                                     ┌──────────────────┐
                                     │ offline_unavail  │  poster + "Não disponível offline"
                                     └──────────────────┘
```

| Estado | O que o usuário vê | Regras |
|---|---|---|
| `no_media` | Nunca é renderizado por este componente — o wrapper cai para `ExerciseMediaPlayer` | Garantia da regra "nunca substituição incompleta" |
| `loading` | `poster_url` nítido (não blur), skeleton de 1 px na borda, sem spinner | Timeout 6 s em 4G → `failed` silencioso (poster + "Tentar de novo") |
| `playing` | Vídeo em loop, controles sobrepostos somem após 2 s, badge do ângulo | `muted`, `playsinline`, `loop`, `preload="metadata"` fora da tela e `"auto"` quando `priority='current'` |
| `paused` | Último frame + botão "Tocar" grande (44×44 mínimo) | Pausa automática quando `document.hidden`, quando sai do viewport (IntersectionObserver < 50 %) ou quando outro `mini` vira ativo |
| `failed` | Poster + texto "Animação indisponível agora" + "Tentar de novo" | Tentativa automática no próximo formato (mp4 → webp). Nunca mostra erro técnico |
| `offline_unavail` | Poster (se cacheado) ou placeholder cinza + "Não disponível offline" + atalho "Baixar quando estiver no Wi-Fi" | Ver `10-OFFLINE-STRATEGY.md` |
| `reduced` | Poster + botão "Tocar animação" + texto equivalente | `prefers-reduced-motion: reduce` ou preferência do app "Reduzir animações" |

### 3.3 Controles (variante `full`)

- Tocar / pausar (botão e toque na área).
- Velocidade **1×** / **0,5×** (só `video_*`; esconde em `webp_anim`). Persistida em `localStorage` (`edn.motion.rate`).
- Ângulo: chips `Frente · Lado · Costas` — só os ângulos existentes com status aprovado. Troca mantém `currentTime` proporcional e o estado (tocando/pausado).
- Tela cheia: `requestFullscreen()` no container (não no `<video>`, para manter chips e instrução contextual); no Android WebView usa overlay fixo `inset-0` quando a API falhar. Rotação para paisagem **não** é forçada.
- Músculos: faixa abaixo do vídeo — `Primários` em lime, `Secundários` em zinc-300. Toque abre `BottomSheet` com o mapa muscular (tela 7 em `11/12`).
- Instruções expansíveis: `<details>` nativo estilizado (acessível de graça), com passos, dicas e erros comuns já existentes em `exercises.description/tips/common_errors`.
- `contextNote` (técnica avançada) aparece como faixa amarela (`edn-warning` + ícone) acima dos controles, **sem trocar a animação**.
- Atribuição: linha de 11 px abaixo do player quando `attribution` não for nulo.

### 3.4 Variantes

| Variante | Onde | Mídia | Autoplay | Controles | Altura |
|---|---|---|---|---|---|
| `thumb` | listas densas, histórico, chips de "próximo" | `thumbnail_url` (WebP ≤ 240 px) | Nunca | Nenhum; toque abre detalhes | 56–96 px |
| `mini` | cards de biblioteca, substituição, planejamento | `poster_url` → `media_url` só quando **ativo** | Só o card ativo (um por lista) | Tocar/pausar | 16:9 ou 1:1 até 180 px |
| `full` | detalhes, execução, tela cheia, análise muscular | `media_url` | Sim (salvo reduced/data-saver) | Todos | 16:9; em execução mobile, compacto 16:8 |

**Regra "só um loop por vez na lista"**: um `MotionListController` (contexto React por página) guarda `activeId`. Um `mini` vira ativo por (a) ser o mais visível no viewport (IntersectionObserver, maior `intersectionRatio`, com histerese de 300 ms) ou (b) toque explícito. Ao mudar `activeId`, o anterior pausa e libera `src` (`video.removeAttribute('src'); video.load()`) para devolver memória. Em desktop com `hover`, o card sob o ponteiro vira ativo depois de 250 ms.

### 3.5 Cache (em memória e HTTP)

- URL versionada por checksum → `Cache-Control: public, max-age=31536000, immutable` (09). O navegador e o WebView reusam sem revalidar.
- Mapa `exerciseId → ExerciseMotionMedia[]` via TanStack Query (`['exercise-media', exerciseId]`, `staleTime: 24 h`, `gcTime: 7 d`) alimentado por **uma** consulta por tela (lista de ids), nunca uma por card.
- `<link rel="preload" as="video">` **não** é usado (suporte irregular); pré-carregamento é feito criando um `<video preload="auto">` oculto só para `priority='next'` (13).

### 3.6 Offline

Resumo (detalhe em `10-OFFLINE-STRATEGY.md`): o player pergunta ao `motionCache.has(mediaUrl)` (Cache Storage via SW). Se `navigator.onLine === false` e não está cacheado → `offline_unavail`. Se `offline_allowed = false` a mídia **nunca** entra no cache — e o estado explica "Esta demonstração só funciona com internet (licença)".

---

## 4. Decisão de dados

### 4.1 Por que uma tabela nova e não colunas em `exercises`

- Cada exercício terá **N** mídias (2–3 ângulos × 2 formatos × versões). Colunas não escalam.
- Revisão em duas trilhas (metodológica e técnica) precisa de status **por mídia**, com histórico.
- `exercises.youtube_url` continua sendo lida pelo caminho atual até o último exercício migrar; nenhum código existente quebra.

### 4.2 Esquema proposto

Arquivo completo e comentado: [`PROPOSAL_exercise_media.sql`](./PROPOSAL_exercise_media.sql) — **não aplicar**; é proposta para revisão do dono do produto e, depois, migração formal.

Pontos de desenho:

- `media_type` enum: `video_mp4 | video_webm | webp_anim | poster | thumbnail`.
- `source` (origem: `in_house | licensed_vendor | free_exercise_db | everkinetic | other`) + `license` (SPDX ou texto curto) + `attribution` (texto obrigatório quando a licença exigir) + `license_url`.
- `methodology_review_status` e `technical_review_status`: `pending | approved | rejected | needs_changes`, cada um com `*_by`, `*_at`, `*_notes`.
- **Mídia válida** = view `exercise_media_approved`: ambos os status `approved`, `is_active`, `checksum` não nulo, `file_size > 0`. Só essa view chega ao app.
- `version` inteiro + `checksum` SHA-256 → URL `…/{exercise_id}/{camera_angle}/v{version}-{checksum8}.mp4`.
- `offline_allowed boolean not null default false` — padrão conservador: só libera download quando a licença permitir cópia local.
- `primary_muscles`/`secondary_muscles` na mídia (podem diferir do exercício quando o ângulo destaca outra coisa) com fallback para `exercises.primary_muscles`.
- RLS: leitura pública da view aprovada; escrita só para `service_role` (pipeline de ingestão) e revisores (`role in ('admin','reviewer')` via claim).
- Índice único parcial: um `approved` ativo por (`exercise_id`, `camera_angle`, `media_type`).

### 4.3 Regra de fallback (contrato com o app)

```
function pickDemo(exercise, approvedMedia, flagOn):
  if !flagOn                       → YouTube atual (ExerciseMediaPlayer)
  if approvedMedia.length === 0    → YouTube atual (ExerciseMediaPlayer)
  if exercise.motion_disabled      → YouTube atual (kill switch por exercício, 18)
  else                             → ExerciseMotionPlayer(approvedMedia)
```

Em nenhum caso o app mostra um poster "parado" como se fosse a animação final: quando a única mídia aprovada for `poster`, o wrapper ainda prefere o YouTube se existir, e só usa o poster com o rótulo "Imagem estática".

---

## 5. Mapa de integração por tela

Legenda: **T** = `thumb` · **M** = `mini` · **F** = `full` · **—** = sem mídia (texto só).

| Tela / superfície | Arquivo atual (referência) | Variante | Autoplay | Um loop por vez | Observações |
|---|---|---|---|---|---|
| Dashboard (card "treino de hoje") | `src/app/app/dashboard/*` | T (próximo exercício) | Não | n/a | Toque leva ao treino; sem vídeo no dashboard para não competir com widgets |
| Treino de hoje (lista do dia) | `treinos/[id]/page.tsx` | M | Só o ativo | Sim | Primeiro card ativo por padrão |
| Biblioteca de exercícios | `src/app/app/exercicios/page.tsx` + `exercise-card.tsx` | M no grid, F no Dialog de detalhes | Grid: só o ativo; Dialog: sim | Sim | Filtro "só com animação" opcional |
| Detalhes do exercício | Dialog em `exercise-card.tsx` (futuro: rota própria) | F | Sim | n/a | Ângulos, músculos, instruções, atribuição |
| Geração de treino (prévia do plano gerado) | fluxo de geração | T | Não | n/a | Lista pode ter 30 itens; thumb só |
| Edição de treino | editor de dias/exercícios | T; M ao expandir item | Expandido: sim | Sim | Arrastar/ordenar não pode disputar gesto com o player: `mini` só após expandir |
| **Execução** (mobile) | `treinos/[id]/executar/page.tsx` (hoje `compact`) | F compacto (16:8) no topo | Sim | n/a (um por tela) | Registro de séries sempre visível abaixo; colapsável para 56 px (thumb) com um toque |
| **Execução** (desktop ≥ 1024 px) | idem | F à esquerda (col 5/12) | Sim | n/a | Séries à direita (col 7/12); teclado: `K` tocar/pausar, `,`/`.` ângulo |
| Substituição de exercício | sheet de alternativas | M por candidato | Só o ativo | Sim | Mostra ângulo igual ao do exercício atual para comparação |
| Timer de descanso | overlay/sheet em execução | T do **próximo** exercício + nome | Não | n/a | O timer é dono da tela; nenhum vídeo roda durante descanso por padrão; toque "ver demonstração" abre F em sheet sem pausar o timer |
| Próximo exercício (prévia) | rodapé da execução | T | Não | n/a | Pré-carrega `priority='next'` |
| Histórico de treinos | histórico | T | Não | n/a | |
| Evolução de força | gráficos | T no cabeçalho do exercício selecionado | Não | n/a | |
| Análise muscular | mapa de músculos | F + destaque de músculos | Sim | n/a | Chips de músculo filtram exercícios → lista M |
| Coach IA | chat | T inline na mensagem; toque abre F em sheet | Não | n/a | Nunca autoplay dentro do chat |
| Condições / limitações | seleção de exercícios proibidos | T | Não | n/a | |
| Alternativas (sugestões por condição) | lista | M | Só o ativo | Sim | |
| Importados (planilha/terceiros) | lista de mapeamento | T quando mapeado; "—" quando não | Não | n/a | Exercício não mapeado nunca ganha mídia de outro |
| Personalizados (criados pelo usuário) | formulário | — / M se o usuário anexou vídeo próprio (fase futura, exige upload + revisão) | — | — | Hoje: texto + YouTube atual |
| Planejamento semanal | calendário | T | Não | n/a | |

Diretrizes transversais:

- **Nunca mais de um `<video>` com `src` carregado por lista** e **no máximo dois por página** (atual + próximo pré-carregado).
- Em `thumb` a imagem usa `loading="lazy"`, `decoding="async"` e dimensões fixas para não causar layout shift.
- Toda superfície que hoje importa `ExerciseMediaPlayer` passa a importar o wrapper `ExerciseDemo`; a troca é mecânica e reversível.

---

## 6. Dependências entre player e o resto da sessão

| Subsistema | Relação com o player | Garantia |
|---|---|---|
| Timer de descanso / cronômetro de sessão | Nenhuma: o timer roda em estado próprio (e `setInterval`/`Date.now`), o player não chama nada dele | Teste Playwright "timer não desvia > 50 ms com player tocando" (15) |
| Registro de séries (`insertOrQueue`, fila offline) | Nenhuma | Player não usa Supabase; só lê a lista aprovada vinda pela query da tela |
| GPS / Multisport | Nenhuma | Player pausa em `visibilitychange`; não segura wake lock |
| Health Connect / Mi Fitness sync | Nenhuma | |
| Service worker | Só para Cache Storage de mídia (10) | Falha no SW → rede direta; nunca bloqueia |
| Erros | `error`, `stalled`, `abort` → estado visual; `onStateChange` só telemetria | Nunca `throw`, nunca `ErrorBoundary` da página; o player tem boundary próprio que renderiza o poster |

---

## 7. Acessibilidade (bloco 94)

- **`prefers-reduced-motion: reduce`** (media query + preferência interna "Reduzir animações" já prevista no DS): sem autoplay em nenhuma variante; poster + botão "Tocar animação"; `mini` em listas nunca inicia sozinho. Quando o usuário toca, o loop roda normalmente até pausar.
- **Texto equivalente**: cada mídia aprovada tem `alt_text` (campo na tabela) com descrição do movimento em 1–2 frases em PT-BR ("Atleta deitado no banco, barra desce até o peito e sobe até estender os cotovelos"). Usado em `aria-label` do container, `alt` do poster e lido pelo TalkBack. As instruções expandidas são o texto longo (`aria-describedby`).
- **TalkBack / leitores**: o container é `role="group"` com `aria-label="Demonstração: {nome}, ângulo {frente}"`; botões com rótulos em PT-BR ("Pausar demonstração", "Velocidade meio", "Ângulo lateral", "Tela cheia"); `aria-pressed` no botão de velocidade; estado atual anunciado por `aria-live="polite"` só em mudanças iniciadas pelo usuário (não a cada loop).
- **Teclado**: container focável (`tabIndex=0`), `Espaço`/`Enter` tocar/pausar, `←/→` troca ângulo, `F` tela cheia, `Esc` sai, `S` alterna velocidade. Foco visível no padrão do DS (`focus:ring-edn-primary`).
- **Alvos de toque** ≥ 44 × 44 px; contraste de rótulos sobre vídeo garantido com faixa `bg-black/70`.
- **Sem flashes**: transições de poster → vídeo com fade de 150 ms; proibidos efeitos estroboscópicos no conteúdo (checklist de revisão técnica).
- **Legenda de músculos** também em texto (chips), não só no mapa colorido.

---

## 8. Riscos e mitigação

| Risco | Impacto | Mitigação |
|---|---|---|
| Autoplay bloqueado em algum WebView corporativo/economia de bateria | Vídeo não inicia | Estado `reduced` com botão; fallback WebP animado |
| Loop com "pulo" visível | Percepção de baixa qualidade | Clipes produzidos com início = fim; GOP fechado; QA visual no checklist técnico |
| Mídia certa no exercício errado (histórico do catálogo, 07) | Dano de confiança | Revisão dupla por mídia + `check-coverage.ts` + bloqueio da view por status |
| Licença não permite cópia local | Risco jurídico | `offline_allowed` padrão false; cache só quando true |
| Aparelho fraco esquentando com 2 vídeos | Experiência ruim | Um `<video>` por lista, pré-carga só de `next`, 480p/24 fps, `mini` libera `src` ao pausar |
| Flag ligada com cobertura parcial | Mistura de experiências | É aceitável por desenho: cada exercício cai no fallback atual; a cobertura é reportada no painel de revisão |

---

## 9. O que fica fora desta fase

- Upload de vídeo pelo próprio usuário em exercícios personalizados (exige moderação).
- 3D interativo e troca de ângulo contínua.
- Detecção de execução por câmera (fora de escopo e de promessa do produto).
- Áudio ou narração nas animações.
