# 07 — Estratégia de mídia de demonstração de exercícios (Coach EDN)

> Auditoria do catálogo **completo** (134 exercícios, sem amostragem), feita em 2026-12-01.
> Somente leitura: nenhuma alteração de código, banco ou commit. Planilha por exercício:
> `06-EXERCISE-MEDIA-COVERAGE.csv` (mesma pasta).

---

## 1. Resumo executivo

- **Nenhum exercício tem animação.** A coluna `gif_url` está vazia nos 134 registros. Toda a
  "mídia" atual é um link do YouTube em `youtube_url`.
- **35 dos 134 (26%) não apontam para um vídeo**, e sim para uma página de **busca** do YouTube
  (`/results?search_query=...`). Na prática, esses exercícios não têm mídia.
- Dos 99 links de vídeo: **1 vídeo não existe** (404), **2 bloqueiam incorporação** (401),
  **6 têm suspeita forte/moderada de não corresponder** ao exercício e 5 têm suspeita leve.
- **Licença: não confirmada em 100%.** São vídeos de 50 canais distintos de terceiros, sem autorização
  documentada em lugar nenhum do repositório.
- **Revisão técnica/anatômica: pendente em 100%.**
- **Cobertura aprovada = 0 / 134 = 0,0%.**

---

## 2. Estado atual

### 2.1 Funil (denominador = 134 exercícios elegíveis)

**Elegíveis** = todos os exercícios públicos (`created_by IS NULL`) + exercícios personalizados
usados por alunos. Hoje existem **134 públicos e 0 personalizados**, portanto elegíveis = 134.
Exercícios sem mídia **permanecem** no denominador.

| Etapa | Qtde | % de 134 |
|---|---:|---:|
| Catálogo total | 134 | 100,0% |
| Elegíveis (públicos 134 + personalizados usados 0) | 134 | 100,0% |
| Com alguma URL (`gif_url` ou `youtube_url`) | 134 | 100,0% |
| URL aponta para uma mídia específica (não é busca) | 99 | 73,9% |
| Acessível (HTTP 200 e vídeo existente — miniatura 200) | 98 | 73,1% |
| **Animada (GIF/WebP animado em loop)** | **0** | **0,0%** |
| Sem flag de duplicata/não correspondência | 0 | 0,0% |
| Licença confirmada | 0 | 0,0% |
| Revisão técnica aprovada | 0 | 0,0% |
| **Mídia válida e aprovada** | **0** | **0,0%** |

**Cobertura aprovada** = exercícios com mídia válida E aprovada (animada, acessível,
correspondente, licença confirmada, revisão técnica) / total elegível × 100 = **0 / 134 = 0,0%**.

**Indicador técnico separado (NÃO é cobertura aprovada):**

| Indicador | Qtde | % de 134 |
|---|---:|---:|
| Animação tecnicamente disponível | 0 | 0,0% |
| Vídeo do YouTube incorporável (oEmbed 200) | 96 | 71,6% |
| Incorporável e sem nenhuma suspeita de não correspondência | 85 | 63,4% |
| Incorporável, tolerando apenas suspeitas leves | 90 | 67,2% |

**Recorte de uso real** (para priorizar): 84 exercícios são usados (76 prescritos em ≥ 1 plano;
74 com séries registradas; 3.910 séries no total). Desses 84, 76 têm vídeo incorporável e 70
estão sem suspeita forte/moderada. Os problemas mais caros estão em exercícios muito usados:
Face Pull (3 planos, 117 séries — incorporação bloqueada), Panturrilha em Pé (5 planos,
75 séries — vídeo inexistente), Supino Inclinado (3 planos, 79 séries — vídeo com halteres
em vez de barra), Elevação Pélvica (74 séries — vídeo com barra).

### 2.2 Problemas encontrados (por exercício no CSV)

| Problema | Qtde | Exemplos |
|---|---:|---|
| Link de busca em vez de vídeo | 35 | Crossover alto/baixo, Agachamento hack, Stiff no smith, Pull down na corda (prescrito, 9 séries), Rotação de tronco na máquina (15 séries) |
| Vídeo inexistente (oEmbed 404, miniatura 404) | 1 | Panturrilha em Pé (`-M4-G8p1fCI`) |
| Incorporação bloqueada pelo dono (oEmbed 401) | 2 | Supino Inclinado com Halteres, Face Pull |
| Suspeita forte de não correspondência | 2 | Supino Reto com Halteres → vídeo de supino **inclinado**; Supino Inclinado (barra) → vídeo com **halteres** |
| Suspeita moderada | 4 | Elevação Pélvica (peso corporal → vídeo com barra), Puxada Supinada (título genérico), Barra Fixa (vídeo de progressões), Puxada Aberta (vídeo comparativo) |
| Suspeita leve | 5 | Tríceps Testa e Prancha (vídeos com várias variações), Oblíquo na Polia (wood chopper), Hip Thrust com Halter e Panturrilha em Pé com Halteres (equipamento não confirmado) |
| Mesma URL reutilizada em exercícios diferentes | 0 | — |
| Cadastro duplicado (mesmo exercício com dois nomes) | 6 pares | Desenvolvimento no smith ↔ Desenvolvimento no Smith Machine; Remada cavalinho (T-bar) ↔ Remada Cavalinho / Remada T; Agachamento hack ↔ Hack Squat; Cadeira abdutora ↔ Abdução de Quadril na Máquina; Rosca Scott ↔ Rosca Scott na Máquina; Glúteo no Cabo (Kickback) ↔ Coice de glúteo na polia |
| Divergência seed × banco | — | `database/schema.sql` tem 20 URLs de seed; várias diferem do banco (ex.: Supino Reto, Puxada Frontal, Rosca Direta). O vídeo `1Tq3QdYUuHs` está no seed como "Cadeira Flexora", mas no banco como "Mesa Flexora" (no banco o título "Prone Leg Curl" corresponde à Mesa Flexora — o seed é que estava errado). |

Método da correspondência: título e canal de cada vídeo obtidos pelo endpoint público oEmbed do
YouTube e comparados manualmente ao nome, equipamento e variante do exercício. É heurística:
**não substitui** a revisão profissional.

Método de acesso: Node 24 `fetch` (HEAD, com fallback GET `Range: bytes=0-2047`, timeout 10 s,
concorrência 8, nova tentativa com 20 s para timeouts) na URL cadastrada, no oEmbed e na
miniatura `img.youtube.com/vi/<id>/mqdefault.jpg`. Animação: não se aplica — não há nenhum
arquivo GIF/WebP no catálogo para inspecionar.

### 2.3 Licença

- Fonte única: YouTube, 50 canais distintos de terceiros (mais frequentes: ScottHermanFitness 16,
  LIVESTRONG 6, Cloud Gym 6, Miqueias Alves Personal 4, Overall Team 4).
- Nenhum arquivo do repositório documenta autorização, contrato ou atribuição.
  `src/lib/edn-methodology/source-registry.ts` registra apenas o canal oficial
  `@jaymedelamadrid` como fonte metodológica, e nenhum vídeo do catálogo é desse canal.
- Incorporar pelo player oficial é permitido pelos termos do YouTube enquanto o dono permitir
  incorporação, mas isso **não** é licença para baixar, converter em GIF, recortar, cachear
  offline ou exibir sem o player do YouTube. Portanto: licença = **não confirmada**.

### 2.4 Como a mídia é exibida hoje

| Ponto | Arquivo | Comportamento |
|---|---|---|
| Biblioteca → detalhe do exercício | `src/components/workout/exercise-card.tsx` (l. 198–224), usado por `src/app/app/exercicios/page.tsx` e `src/app/(app)/exercicios/page.tsx` | Dentro do `Dialog`: se a URL contém `watch?v=`, faz `replace("watch?v=", "embed/")` e renderiza `<iframe>` 16:9 com `allowFullScreen`. Senão, mostra botão "Ver vídeo de execução" que abre a busca do YouTube em nova aba. Sem `loading="lazy"`, sem pôster, sem fallback de erro, sem `youtube-nocookie.com`. `gif_url` nunca é lido. |
| Execução do treino | `src/app/app/treinos/[id]/executar/page.tsx` (l. 109–113, 722, 1266–1270) e cópia em `src/app/(app)/treinos/[id]/executar/page.tsx` (l. 82, 448, 706) | Extrai o ID e mostra a **miniatura estática** `mqdefault.jpg` com ícone de play; o clique abre o YouTube em **nova aba** (sai do app). Para os 35 links de busca, a regex não encontra ID e **nada** aparece. Para o vídeo 404, a miniatura quebra (sem fallback). |
| Detalhe do plano | `src/app/app/treinos/[id]/page.tsx` (l. 581) | Só um ícone `PlayCircle` indicando que existe `youtube_url` (inclusive para links de busca). |
| Geração/preview, substituição, descanso | — | Nenhuma mídia. |
| `next.config.mjs` | — | Permite `img.youtube.com`/`i.ytimg.com` em imagens; sem CSP, então nada bloqueia `frame-src`. `Referrer-Policy: strict-origin-when-cross-origin` (envia origem, necessário para o embed). |

Observação: existem **duas árvores de rotas duplicadas** (`src/app/app/...` e
`src/app/(app)/...`) com a mesma lógica de mídia. Qualquer componente novo precisa substituir as
duas ou uma delas deve ser removida.

### 2.5 Offline

`public/sw.js` (cache `treinador-jayme-v3`) **ignora toda requisição cross-origin**
(`url.origin !== self.location.origin → return`). Logo, nenhuma mídia (YouTube, miniatura) é
cacheada. Mesmo que fosse, os termos do YouTube não permitem cache offline do vídeo.
Resultado: **0% disponível offline**. Durante o treino em academia com sinal ruim, a demonstração
some.

### 2.6 Web e Android

- **Web:** 96 iframes devem tocar (oEmbed 200); 2 vão mostrar "vídeo indisponível" (401) e 1 vai
  quebrar (404). Não testado em navegador real nesta auditoria.
- **Android (wrapper Capacitor, ver `native/README.md`):** **não verificada em aparelho.** Riscos
  conhecidos de iframes do YouTube em WebView: exigência de `Referer`/origem válida (erros de
  configuração do player quando a WebView não envia origem), tela cheia que depende de
  `WebChromeClient`, autoplay bloqueado, e links `target="_blank"` saindo para o navegador do
  sistema durante o treino. GIF/WebP em `<img>` ou MP4 em `<video muted playsinline loop>`
  tocam em WebView sem essas dependências.

---

## 3. Comparação de estratégias

### 3.1 Origem do conteúdo

| Critério | Vídeo real próprio (gravado) | Animação 3D própria/encomendada | Catálogo licenciado (ExerciseDB via RapidAPI, MuscleWiki, Muscle & Motion, Gymvisual e similares) | YouTube de terceiros (atual) |
|---|---|---|---|---|
| Qualidade/fidelidade | Alta, se houver padrão de câmera, ângulo e iluminação; mostra a máquina real | Alta e consistente; fácil destacar músculo; pode parecer "genérica" em máquinas específicas | Variável; consistente dentro do catálogo; pode não ter as variantes brasileiras (pendular, cavalinho, Scott máquina) | Inconsistente (estilos, idiomas, cortes, propagandas, vídeos de "5 variações") |
| Custo | Produção (local, executante, edição) por exercício; sobe com o número de variantes | Encomenda por exercício ou pacote; reaproveita rig/modelo para variantes | Assinatura ou licença por uso/por item; **preço não verificado nesta auditoria** | Zero direto, custo alto de risco |
| Licença | Própria, com termo de cessão de imagem do executante | Própria, se o contrato ceder direitos patrimoniais | Exige contrato que cubra: uso comercial em app, redistribuição ao usuário final, cache offline, modificação (corte/compressão/conversão), atribuição obrigatória, vigência e o que acontece ao cancelar | Não licenciada; depende do dono manter o vídeo e a incorporação |
| Armazenamento | Arquivos próprios (MP4/WebM + pôster) em Storage/CDN | Idem; loops curtos e leves | Depende do contrato (hospedar cópia vs. usar CDN/API do fornecedor) | Nenhum (externo) |
| Performance | Ótima se cortado em loop de 3–8 s e comprimido | Ótima (fundo limpo comprime muito bem) | Boa; GIFs de catálogo costumam ser pesados | Ruim: iframe carrega player inteiro, rede, cookies |
| Manutenção | Regravar quando o padrão muda | Reexportar a partir do projeto 3D | Depende do fornecedor; risco de mudança de API/termos | Links quebram sem aviso (já há 1 quebrado e 2 bloqueados) |
| Offline | Sim | Sim | Só se o contrato permitir | Não |
| Alinhamento EDN | Total (pode usar o próprio treinador/metodologia) | Total (roteiro técnico próprio) | Parcial | Nenhum controle |

### 3.2 Formato de entrega

| Formato | Prós | Contras | Uso recomendado |
|---|---|---|---|
| GIF | Toca em qualquer `<img>`, inclusive WebView | Arquivo 5–10× maior que vídeo equivalente, 256 cores, sem pausa/velocidade | Evitar, só como último fallback |
| WebP animado | Menor que GIF, `<img>` simples | Sem controle de pausa/velocidade; suporte de pausa só trocando por pôster | Miniatura animada em listas, se necessário |
| MP4 (H.264) `muted loop playsinline` | Suporte universal, pequeno, pausa, velocidade (`playbackRate`), pôster nativo | Precisa de componente próprio | **Formato principal** |
| WebM (VP9/AV1) | Ainda menor | Suporte desigual em iOS antigo | Fonte alternativa com fallback para MP4 |
| HLS | Bitrate adaptativo | Excesso para loops de 3–8 s; exige player/servidor | Só para vídeos longos explicativos (não para loops) |

---

## 4. Estratégia recomendada

1. **Formato:** loop curto de 3–8 s em **MP4 H.264 (+ WebM opcional)**, sem áudio, 720p máx.,
   alvo ≤ 600 KB por loop, com **pôster WebP** (primeiro quadro representativo). Vídeo
   explicativo longo (YouTube oficial do EDN ou próprio) continua como link opcional "Ver
   explicação completa", fora do caminho crítico do treino.
2. **Origem:** começar pelo conteúdo **próprio** (gravação padronizada ou 3D encomendado com
   cessão de direitos) para os 84 exercícios realmente usados; avaliar catálogo licenciado só se
   o contrato cobrir app comercial + cache offline + modificação, e apenas para cobrir a cauda.
3. **Governança:** toda mídia nasce em `reviewStatus = draft` e só aparece ao aluno após revisão
   técnica de um profissional (CREF) e com licença registrada.
4. **Saneamento imediato (sem mídia nova):** substituir os 35 links de busca por "sem
   demonstração" honesto no UI, corrigir os 3 vídeos quebrados/bloqueados e os 6 com suspeita
   forte/moderada, e unificar os 6 pares de cadastro duplicado.

---

## 5. Especificação do componente `ExerciseMediaPlayer`

Componente reutilizável único (substitui o iframe do `exercise-card.tsx` e a miniatura da
execução nas duas árvores de rotas).

**Props (proposta):** `exerciseId`, `media: ExerciseMedia | null`, `variant: 'thumb' | 'inline' | 'hero'`,
`autoPlay?: boolean`, `context: 'library' | 'detail' | 'preview' | 'execution' | 'substitution' | 'rest'`.

**Comportamento obrigatório:**

1. **Loop** contínuo (`loop muted playsinline`), sem áudio.
2. **Pausar/retomar** por toque; botão acessível com rótulo ("Pausar demonstração").
3. **Tela cheia** quando suportado (`requestFullscreen`; em iOS `webkitEnterFullscreen`);
   esconder o botão quando indisponível.
4. **Velocidade** 0,5× / 1× quando `playbackRate` é suportado (útil para ver a fase excêntrica).
5. **Carregamento progressivo:** renderiza o **pôster** primeiro; só cria/baixa o vídeo quando
   entra na viewport (`IntersectionObserver`) e `preload="none"` até lá.
6. **Fallback de pôster:** se o vídeo falhar (erro de rede, 404, codec), mantém o pôster com
   aviso discreto; se não houver pôster, mostra placeholder "Demonstração indisponível" —
   **nunca** um link de busca.
7. **Movimento reduzido:** com `prefers-reduced-motion: reduce`, não faz autoplay; mostra o pôster
   e exige toque para tocar.
8. **Apenas um tocando:** coordenador global (contexto React ou módulo singleton) pausa o player
   anterior quando outro começa.
9. **Pausa em segundo plano:** pausa em `visibilitychange` (aba oculta), em `pagehide` e, no
   Capacitor, no evento `appStateChange` para `isActive = false`; pausa também quando sai da
   viewport.
10. **Cache seletivo:** apenas a mídia dos exercícios do **plano ativo** é pré-cacheada (cache
    dedicado, ex. `exercise-media-v1`, com limite de tamanho e expiração por `version`), feita em
    idle (`requestIdleCallback`) e só em Wi-Fi/sem `saveData`. Exige ajustar o `sw.js`, que hoje
    ignora cross-origin (ou servir a mídia do mesmo domínio).
11. **Nunca bloquear o registro de séries nem timers:** o player não pode estar na mesma árvore de
    estado do cronômetro (memoizado/isolado), não usa `await` no fluxo de "concluir série", não
    abre nova aba nem navega para fora do app, e falhas de mídia não lançam erro para o pai
    (error boundary local).
12. **Acessibilidade:** `aria-label` com nome do exercício e ângulo; texto alternativo curto com
    a fase do movimento; controles com alvo de toque ≥ 44 px.
13. **Telemetria (sem dados pessoais):** contadores agregados de erro de carregamento por
    `mediaId`, para detectar mídia quebrada antes do aluno reclamar.

## 6. Pontos de integração

| Ponto | Uso do player |
|---|---|
| Biblioteca (lista) | `variant="thumb"`: só pôster; animação apenas ao focar/abrir |
| Detalhe do exercício (`exercise-card.tsx`) | `variant="hero"` com controles completos; link opcional para explicação longa |
| Preview da geração do plano | `thumb` por exercício, para o aluno reconhecer o movimento antes de aceitar o plano |
| Execução (`treinos/[id]/executar`, nas duas árvores) | `inline` no exercício atual, pausado por padrão, sem sair do app; nunca acima dos campos de carga/repetições |
| Substituição de exercício | `thumb` lado a lado (atual × sugerido) para comparar |
| Descanso | prévia do **próximo** exercício (`inline`, toca durante o descanso, pausa quando o timer acaba) |

## 7. Contrato de metadados — PROPOSTA DE BACKEND SEPARADA (exige aprovação)

> Esta seção é **apenas proposta**. Nada foi criado no banco. Precisa de aprovação antes de
> qualquer migração.

Tabela nova `exercise_media` (1 exercício → N mídias; não reaproveitar `gif_url`/`youtube_url`):

| Campo | Tipo | Regra |
|---|---|---|
| `exerciseId` | uuid FK `exercises.id` | obrigatório |
| `mediaId` | uuid PK | obrigatório |
| `kind` | enum `loop_video` \| `poster` \| `animated_image` \| `explainer_video` | obrigatório |
| `url` | text | obrigatório; HTTPS; domínio próprio/CDN aprovado |
| `posterUrl` | text | obrigatório para `loop_video` |
| `angle` | enum `frontal` \| `lateral` \| `posterior` \| `diagonal` \| `superior` | obrigatório |
| `durationSeconds` | numeric | obrigatório para vídeo; 3–8 s para loop |
| `source` | enum `own_recording` \| `own_3d` \| `licensed_catalog` \| `youtube_embed` | obrigatório |
| `license` | text (ex. "cessão total — contrato nº X", "licença comercial fornecedor Y até AAAA-MM-DD") | obrigatório para publicar |
| `attribution` | text | obrigatório quando a licença exigir |
| `reviewStatus` | enum `draft` \| `in_review` \| `approved` \| `rejected` \| `retired` | só `approved` aparece ao aluno |
| `version` | int | incrementa a cada troca de arquivo; chave de cache |

Campos de apoio sugeridos: `reviewedBy` (id do revisor, não exibido), `reviewedAt`, `checksum`,
`bytes`, `width`, `height`, `variantNote`. RLS: leitura pública só de `approved`; escrita só
para papel administrativo. A cobertura passa a ser calculável por SQL
(`approved` + licença preenchida + kind de loop) em vez de auditoria manual.

## 8. Plano para chegar a 100%

| Fase | Entrega | Critério de saída |
|---|---|---|
| 0 — Saneamento (sem mídia nova) | UI deixa de exibir link de busca (mostra "demonstração em produção"); corrige 1 vídeo 404, 2 bloqueados e 6 suspeitas forte/moderada; une os 6 pares de cadastro duplicado (com migração de referências aprovada) | 0 links de busca visíveis; catálogo sem duplicatas |
| 1 — Decisão e contrato | Escolha da origem (própria vs. licenciada), contratos de cessão de imagem/direitos, padrão de gravação (ângulo, fundo, duração, roupa, cadência) | Contrato assinado; guia de produção aprovado |
| 2 — Backend e player | Aprovação e criação de `exercise_media`; `ExerciseMediaPlayer` nas duas árvores de rotas; `sw.js` com cache seletivo do plano ativo | Player em produção atrás de flag |
| 3 — Produção prioritária | Os 84 exercícios usados, começando pelos de maior número de séries (Puxada Frontal, Remada Curvada, Leg Press 45°, Supino Reto, Remada Baixa na Polia…) | 84/84 `approved` |
| 4 — Cauda | Os 50 restantes (menos os duplicados removidos) | 100% dos elegíveis `approved` |
| 5 — Manutenção | Verificação periódica automática (HTTP, tamanho, checksum) e revisão quando o exercício muda | Alertas de mídia quebrada |

**Bloqueios reais:**

1. **Licença:** nenhum dos vídeos atuais pode ser convertido em loop, cacheado ou baixado; 100%
   da mídia precisa ser produzida ou licenciada do zero.
2. **Revisão técnica:** depende de um profissional habilitado com tempo alocado; não há como
   automatizar.
3. **Orçamento** de produção/licença (não estimado aqui; preços de fornecedores não verificados).
4. **Variantes brasileiras** (pendular, cavalinho, Scott máquina, convergente) podem não existir
   em catálogos estrangeiros.
5. **Rotas duplicadas** (`src/app/app` e `src/app/(app)`): o trabalho de integração dobra até
   uma ser removida.
6. **Android:** comportamento em WebView precisa de teste em aparelho real antes de declarar
   pronto.
7. **Aprovação da proposta de backend** (seção 7) antes de qualquer migração.
