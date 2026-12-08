# 13 — Plano de performance do Exercise Motion Engine

> Desenho. A regra central: **a animação é acessório; o timer, o registro de séries, o GPS, o Health Connect, o sync e o
> modo offline são o produto.** Qualquer orçamento abaixo que entre em conflito com isso é resolvido a favor do produto.

---

## 1. Orçamento

### 1.1 Por mídia (gates do pipeline, `09 §2`)

| Artefato | Teto | Alvo |
|---|---:|---:|
| mp4 H.264 480p 24 fps, 2–4 s | 400 KB | 250 KB |
| webm VP9 (opcional) | 300 KB | 180 KB |
| WebP animado 360p 15 fps | 600 KB | 450 KB |
| poster WebP 854×480 | 60 KB | 45 KB |
| thumb WebP 240×135 | 12 KB | 8 KB |

O `ingest.ts` falha acima do teto. Sem exceções manuais: se um clipe não cabe, reduz duração ou CRF.

### 1.2 Por tela

| Métrica | Teto | Como se mede |
|---|---:|---|
| `<video>` com `src` carregado | **2** (atual + próximo) em execução; **1** em listas | Contagem no DOM em teste Playwright |
| Bytes de mídia baixados ao abrir a execução (sem cache) | 700 KB (atual mp4 + poster + próximo poster/thumb) | `performance.getEntriesByType('resource')` filtrado pelo bucket |
| Bytes ao abrir a biblioteca (20 cards, sem cache) | 400 KB (20 thumbs + 1 poster + 1 mp4 do ativo) | idem |
| Memória adicional do player (JS heap + buffers de vídeo) | ≤ 30 MB por `<video>` em 480p; ≤ 60 MB por página | `performance.measureUserAgentSpecificMemory()` onde existir; Chrome DevTools Memory no restante |
| Decodificação | 100 % hardware em H.264 (`video.getVideoPlaybackQuality().droppedVideoFrames < 2 %`) | API `getVideoPlaybackQuality` |
| Frames descartados em loop contínuo (60 s) | < 2 % | idem |
| Main thread bloqueada por causa do player (long tasks > 50 ms atribuíveis) | 0 em estado `playing` | `PerformanceObserver('longtask')` + stack atribuído |
| Layout shift causado pelo player (CLS) | 0 (dimensões reservadas por `aspect-ratio`) | `PerformanceObserver('layout-shift')` |
| Tempo poster → primeiro frame (4G simulado, 150 ms RTT) | p75 ≤ 1,5 s | marca `motion:first-frame` |
| Consumo de bateria extra em 30 min de treino com player visível (aparelho médio) | ≤ 3 pontos percentuais vs. mesmo treino com flag desligada | `adb shell dumpsys batterystats` + protocolo manual |
| Aquecimento | sem throttling térmico (`adb shell dumpsys thermalservice`) | protocolo manual |

---

## 2. Táticas

### 2.1 Lazy loading

- `thumb`: `<img loading="lazy" decoding="async" width height>`; nada além disso.
- `mini`: monta só o poster. O `<video>` é criado **apenas** quando o card vira ativo (IntersectionObserver ≥ 50 % + histerese 300 ms, ou toque). Ao deixar de ser ativo: `pause()`, `removeAttribute('src')`, `load()` (devolve buffers), e o elemento é desmontado.
- `full`: `preload="metadata"` por padrão; `preload="auto"` quando `priority='current'`.
- Lista: `content-visibility: auto` nos cards fora da tela para pular layout/paint.

### 2.2 Pré-carregar atual + próximo

- Em execução: ao montar o exercício N, cria-se um `<video preload="auto" muted>` oculto (`display:none`, `aria-hidden`) para N+1 com o mp4 do ângulo padrão. Só **um** "próximo" por vez. Ao avançar, o elemento oculto é promovido (troca de `key`/`ref`, sem nova requisição).
- Durante o timer de descanso, o próximo já está em buffer: abrir "Ver demonstração" é instantâneo.
- Nunca pré-carrega N+2, nem ângulos secundários, nem durante sessão com GPS ativo em dados móveis.

### 2.3 Cancelamento

- Todo `fetch` do gerenciador offline e toda pré-carga usam `AbortController`; o controller é abortado em `unmount`, ao trocar de exercício antes de `canplay`, ao perder visibilidade (`document.hidden`) e ao iniciar `flushQueue` da fila offline.
- Para `<video>`, cancelar = `src = ''` + `load()` (único jeito confiável de interromper o download em Chromium).
- A query TanStack da lista aprovada recebe `signal` e aborta na navegação.

### 2.4 Manter a decodificação barata

- `yuv420p`, Level 4.0, sem B-frames excessivos (`-bf 2`), GOP 48 fechado: o decoder de hardware de aparelhos de 2016+ aceita; seek para o início (loop) não exige buscar keyframe distante.
- `loop` nativo do elemento (não `ended → play()`): evita gap e trabalho no JS.
- Sem filtros CSS (`filter`, `backdrop-filter`) sobre o vídeo; sem `transform` animado contínuo no container.
- `playbackRate = 0.5` mantém decodificação por hardware (é só apresentação); 0,25× fica fora porque alguns WebViews passam a decodificar por software.

### 2.5 Rede

- Cache HTTP de 1 ano + URL versionada (09) → segunda visita custa 0 bytes.
- `Save-Data`/`prefers-reduced-data` → nunca autoplay e nunca pré-carga.
- Um único GET de metadados por tela (lista de `exercise_id`s), com `staleTime` 24 h.

---

## 3. O que NÃO pode degradar (critérios de bloqueio)

| Subsistema | Critério | Como se verifica |
|---|---|---|
| Timer de descanso | Desvio ≤ 50 ms em 90 s com player tocando em `full`; nunca pausa quando o player falha/entra em tela cheia | Playwright com relógio real; comparação `performance.now()` vs. display |
| Cronômetro da sessão | Idem | idem |
| Registro de séries | Tempo de toque em "Concluir" → linha gravada/enfileirada ≤ 100 ms (p95), igual com flag ligada/desligada | Playwright, `performance.mark` em volta do handler |
| Fila offline (`offline-queue.ts`) | `flushQueue` não compete com download de mídia (downloads pausam durante flush) | Teste unitário do gerenciador: `flush em andamento → fila de mídia pausada` |
| GPS / Multisport | Nenhuma pré-carga nem download automático durante sessão com GPS; player pausa em background | Teste de integração manual no aparelho + checagem de flags no código |
| Health Connect / Mi Fitness | Sem relação de código; verificar que o SW de mídia não intercepta rotas `/api/*` | Teste do SW: `/api/health/*` continua network-only |
| Sync em segundo plano | Sem concorrência: fila de mídia é sequencial e de prioridade mínima | Unitário |
| Offline | Com rede desligada, abrir a execução leva o mesmo tempo com flag ligada (poster vem do cache ou estado explícito; sem espera por rede) | Playwright `context.setOffline(true)` |
| Carregamento inicial do app (LCP/TTI) | Sem regressão: o player é `dynamic(() => import(...), { ssr: false })` e não entra no bundle inicial | `next build` + comparação de tamanho do chunk da rota `executar` |

---

## 4. Medição proposta em Android

### 4.1 Dispositivos de referência

| Classe | Exemplo (parque brasileiro) | SoC / RAM | WebView |
|---|---|---|---|
| Fraco | Samsung Galaxy A03 / Moto E13 (2022–2023) | Unisoc/Helio entrada, 3–4 GB | Chromium 110+ |
| Médio | Samsung Galaxy A34 / Moto G73 (2023) | Dimensity 1080 / 930, 6–8 GB | Chromium 120+ |
| Forte | Samsung Galaxy S23 / Pixel 8 (2023) | Snapdragon 8 Gen 2 / Tensor G3, 8–12 GB | Chromium atual |

### 4.2 Protocolo (por aparelho, com e sem a flag)

1. Build de depuração do APK apontando para a web de preview com `NEXT_PUBLIC_EXERCISE_MOTION=1` (e outro run com `0`).
2. Cache limpo (`adb shell pm clear <pacote>`), Wi-Fi, bateria 80–90 %, tela em brilho fixo 50 %.
3. Roteiro de 30 min: abrir biblioteca (rolar 2 telas), abrir detalhes, iniciar treino de 6 exercícios × 3 séries com descanso de 60 s (timer real), substituir 1 exercício, abrir tela cheia 1 vez, finalizar.
4. Repetir o mesmo roteiro em 4G (ou throttling do Chrome DevTools remoto: "Fast 3G/4G").
5. Repetir offline depois de "Baixar treino de hoje".

### 4.3 Métricas e coleta

| Métrica | Ferramenta |
|---|---|
| Frames descartados / decodificação HW | `chrome://inspect` → `media-internals` do WebView; `getVideoPlaybackQuality()` logado pelo player em modo debug |
| CPU e memória do processo do app e do WebView | `adb shell dumpsys meminfo <pacote>`, `adb shell top -m 10 -d 5` durante o roteiro; Android Studio Profiler no APK debug |
| Bateria | `adb shell dumpsys batterystats --reset` antes; `--charged <pacote>` depois; comparar mAh estimado com e sem flag |
| Térmico | `adb shell dumpsys thermalservice` a cada 5 min |
| Jank na UI (rolagem da biblioteca com loop ativo) | `adb shell dumpsys gfxinfo <pacote> framestats` → p90 frame time ≤ 16 ms |
| Rede | `performance.getEntriesByType('resource')` exportado pelo player em debug; `chrome://inspect` Network |
| Timer | Log interno `rest-timer: expected vs actual` já disponível no app em modo debug (se não existir, adicionar na implementação) |

### 4.4 Critérios de aceite por classe

| Classe | Frames descartados | p90 frame UI | Bateria extra (30 min) | Memória extra |
|---|---:|---:|---:|---:|
| Fraco | ≤ 5 % | ≤ 24 ms | ≤ 5 p.p. | ≤ 60 MB |
| Médio | ≤ 2 % | ≤ 16 ms | ≤ 3 p.p. | ≤ 60 MB |
| Forte | ≤ 1 % | ≤ 16 ms | ≤ 2 p.p. | ≤ 60 MB |

Se o aparelho **fraco** falhar em frames ou bateria: a flag continua desligada e o produto define se aceita `mini` sem autoplay nessa classe (detecção por `navigator.hardwareConcurrency ≤ 4 && deviceMemory ≤ 4` → modo "poster + tocar").

---

## 5. Instrumentação no app (mínima, sem dado pessoal)

Eventos agregados emitidos pelo `onStateChange` (amostragem 10 %): `motion_first_frame_ms`, `motion_failed{media_id, step}`, `motion_offline_unavail`, `motion_dropped_pct` (ao desmontar). Enviados ao mesmo coletor já usado pela UX Evolution; nada em tabela de usuário.
