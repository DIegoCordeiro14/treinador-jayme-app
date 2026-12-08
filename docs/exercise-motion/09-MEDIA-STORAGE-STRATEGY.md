# 09 — Estratégia de armazenamento e ingestão de mídia

> Desenho, sem aplicar nada. Complementa `08-EXERCISE-MOTION-ARCHITECTURE.md` e `PROPOSAL_exercise_media.sql`.

---

## 1. Opções comparadas

| Critério | **Supabase Storage** (bucket público + Cache-Control longo + URL versionada) | CDN externa (Cloudflare R2 + CDN, Bunny, CloudFront) | Serviço licenciado de mídia (vendor com player/CDN próprios) |
|---|---|---|---|
| Integração com o que já existe | Mesmo projeto, mesma `service_role`, RLS/policies conhecidas, `storage.objects` auditável | Credenciais e domínio novos; mais uma conta para operar | Depende de SDK/iframe do vendor; menos controle de estados e acessibilidade |
| CDN | Sim (edge cache do Supabase na frente do bucket; "Smart CDN" revalida por versão do objeto) | Sim, de primeira linha | Sim |
| Custo em escala do Coach EDN (≈ 150–200 MB, ver §4) | Dentro do plano atual (armazenamento e egress incluídos no Pro; excedente R$ baixo) | R2: armazenamento gratuito até 10 GB e egress zero; mas custo operacional de uma conta a mais | Mensalidade fixa, normalmente em US$; custo proporcional a catálogo, não a uso |
| Licenciamento | Nós controlamos a origem; só entra mídia aprovada | Idem | Licença do vendor costuma **proibir cache local/offline** e exigir marca d'água |
| Versionamento | Por nome de arquivo (`v{n}-{checksum8}`), imutável | Idem | Opaco |
| Risco de bloqueio (Content ID, 401 oEmbed como hoje) | Nenhum (arquivo próprio) | Nenhum | Depende do vendor |
| Offline | Permitido quando `offline_allowed` | Idem | Normalmente não |

**Decisão: Supabase Storage** como origem única nesta fase. CDN externa só se a medição (13) mostrar latência inaceitável fora do Brasil ou se o egress passar de ~10× o estimado. Serviço licenciado fica como **fonte de conteúdo** (pacote de clipes comprados e re-hospedados por nós, se o contrato permitir), nunca como player.

---

## 2. Bucket e estrutura de pastas

Bucket `exercise-media`, **público** (leitura), `file_size_limit = 5 MB`, `allowed_mime_types = video/mp4, video/webm, image/webp`. Escrita só por `service_role` (pipeline). Nenhum objeto contém dado de usuário.

```
exercise-media/
└── ex/
    └── {exercise_id}/                    # uuid de public.exercises
        ├── front/
        │   ├── v1-3f9a1c2b.mp4           # principal, 854×480, 24 fps, H.264
        │   ├── v1-3f9a1c2b.webm          # opcional (VP9) — mesmo checksum base do mp4? NÃO: cada arquivo tem o seu
        │   ├── v1-9ab0e4d1.anim.webp     # fallback animado, 640×360
        │   ├── v1-c0ffee12.poster.webp   # 854×480 estático
        │   └── v1-7d1e55aa.thumb.webp    # 240×135
        ├── side/
        │   └── …
        └── back/
            └── …
```

- `{checksum8}` = primeiros 8 hex do SHA-256 **daquele arquivo** (cada derivado tem o seu). A linha em `exercise_media` guarda o SHA-256 completo.
- Um arquivo nunca é sobrescrito. Nova revisão = `v2-…`. Objetos antigos ficam 90 dias (clientes com cache/offline) e depois vão para a rotina de limpeza.
- Metadados do objeto: `cacheControl: '31536000'` (1 ano) e `contentType` explícito no upload (`supabase.storage.from('exercise-media').upload(path, buf, { cacheControl: '31536000', contentType, upsert: false })`). O Supabase devolve `Cache-Control: public, max-age=31536000` e a camada CDN respeita.
- Tamanhos-alvo por arquivo: mp4 ≤ 400 KB, webm ≤ 300 KB, anim.webp ≤ 600 KB, poster ≤ 60 KB, thumb ≤ 12 KB. O pipeline **falha** se estourar (gate de performance, 13).

---

## 3. Pipeline de ingestão

Ferramentas: Node ≥ 21 (já exigido pelo projeto), `ffmpeg`/`ffprobe` (já usados em outros fluxos), `sharp` ou o próprio ffmpeg para WebP, `crypto` nativo para SHA-256. Scripts propostos em `scripts/exercise-motion/` (não criados nesta fase):

```
scripts/exercise-motion/
├── ingest.ts            # roda a esteira para 1 arquivo-fonte: transcodifica, mede, gera checksum, sobe, insere linha pendente
├── check-coverage.ts    # 15-TEST-PLAN: falha o CI se exercício ativo sem mídia aprovada (quando a flag estiver ligada)
├── review.ts            # CLI para revisor: lista pendentes, aprova/rejeita com nota (grava *_by/_at)
└── gc.ts                # remove objetos aposentados há > 90 dias e sem referência
```

### 3.1 Etapas de `ingest.ts`

```
fonte (mov/mp4 master, 1080p, 2–4 s, 1 ciclo, início = fim)
  │
  ├─ 0. validar entrada: ffprobe → duração 1,5–6 s, sem áudio ou descarta áudio, fps ≥ 24
  ├─ 1. normalizar: trim para 1 ciclo exato (marcadores no nome do arquivo ou sidecar .json), crop/scale para 854×480 (16:9) ou 480×480 (1:1 quando a fonte for vertical)
  ├─ 2. mp4  : ffmpeg -i in -vf "scale=854:480:flags=lanczos,fps=24,format=yuv420p" -c:v libx264 -profile:v high -level 4.0 -crf 23 -preset slow -g 48 -keyint_min 48 -sc_threshold 0 -an -movflags +faststart out.mp4
  ├─ 3. webm : ffmpeg -i in -vf "scale=854:480,fps=24" -c:v libvpx-vp9 -b:v 0 -crf 34 -row-mt 1 -g 48 -an out.webm          (opcional)
  ├─ 4. anim : ffmpeg -i in -vf "scale=640:360,fps=15" -c:v libwebp_anim -lossless 0 -q:v 70 -loop 0 -an out.anim.webp
  ├─ 5. poster: frame em 10 % da duração (posição inicial do movimento) → scale 854×480 → webp q80
  ├─ 6. thumb : mesmo frame → 240×135 → webp q75
  ├─ 7. medir : ffprobe (duração, w×h, fps) + tamanho; abortar se acima do teto (§2)
  ├─ 8. checksum: sha256 de cada derivado → nome final v{n}-{sha8}.{ext}
  ├─ 9. upload : bucket exercise-media, upsert=false, cacheControl 31536000
  └─ 10. insert : exercise_media (status pending/pending) com alt_text vindo do sidecar; log em stdout em JSON
```

Sidecar obrigatório por fonte (`*.json`): `exercise_id`, `camera_angle`, `source`, `license`, `license_url`, `attribution`, `offline_allowed`, `alt_text`, `primary_muscles`, `secondary_muscles`, `cycle_start_ms`, `cycle_end_ms`. Sem sidecar o script recusa — é assim que a licença entra no banco junto com a mídia, nunca depois.

### 3.2 Revisão dupla

- **Metodológica** (equipe EDN): o movimento está correto para o exercício e para a variante (barra vs. halteres — erro que já aconteceu no catálogo); amplitude; o que destacar como erro comum.
- **Técnica** (quem opera o pipeline): loop sem salto, enquadramento, sem flash, poster representativo, tamanho dentro do teto, `alt_text` fiel.
- Só `approved + approved` entra na view. A CLI `review.ts` grava `reviewed_by/at/notes`. Rejeição com nota volta para a fila de produção.

### 3.3 Idempotência e segurança

- Rodar `ingest.ts` duas vezes com a mesma fonte produz o mesmo checksum → o índice único em `checksum` impede duplicar a linha; o upload com `upsert=false` falha sem dano.
- O script só roda com `SUPABASE_SERVICE_ROLE_KEY` em ambiente local/CI protegido. Nunca pela anon key, nunca pelo app.
- Fontes vindas de terceiros são tratadas como dados: `ffprobe` valida antes de qualquer processamento; nada é executado a partir da pasta de fontes.

---

## 4. Custos estimados

Premissas: 134 exercícios × 2 ângulos = **268 clipes**. Por clipe: mp4 ~250 KB, webm ~180 KB (se produzido), anim.webp ~450 KB, poster ~45 KB, thumb ~8 KB.

| Conjunto | Por clipe | 268 clipes | Observação |
|---|---:|---:|---|
| mp4 (obrigatório) | 250 KB | 67 MB | |
| anim.webp (fallback) | 450 KB | 121 MB | É o maior item; pode ficar em 360p/12 fps para reduzir |
| poster + thumb | 53 KB | 14 MB | |
| **Subtotal sem webm** | | **≈ 200 MB** | |
| webm (opcional) | 180 KB | 48 MB | |
| **Total com webm** | | **≈ 250 MB** | |
| 2 versões coexistindo por 90 dias (pior caso) | | ≈ 500 MB | Temporário |

Egress (saída de dados): um atleta ativo vê talvez 8 exercícios por treino × 4 treinos/semana; com cache de 1 ano e `mini` que só carrega o ativo, o consumo real é da ordem de **2–6 MB/semana por usuário** depois da primeira visita. Para 1.000 usuários ativos: ~10–25 GB/mês.

Plano Supabase Pro (referência pública em 2026: 100 GB de armazenamento e 250 GB de egress incluídos; excedentes cobrados em US$ por GB, convertidos na fatura): o cenário acima **cabe no incluso**. Custo marginal da fase: essencialmente zero em infraestrutura; o custo real está na **produção dos 268 clipes** (gravação/animação + revisão), que é decisão de produto e não entra nesta estimativa.

Se a cobertura futura subir para 3 ângulos e 1080p, multiplicar por ~1,5 (ângulos) e por ~3,5 (resolução): ainda abaixo de 2 GB.

---

## 5. Invalidação por versão

- **Nunca** se invalida cache: cada mudança gera um objeto novo com nome novo. O cliente aprende a URL nova pela query `exercise_media_approved` (TanStack `staleTime` 24 h, invalidada por `refetchOnReconnect` e por um `updated_at` máximo que o app compara ao abrir a sessão).
- O service worker (10) guarda por URL; URL nova = entrada nova. A rotina de limpeza do cliente remove entradas cuja URL não aparece mais na lista aprovada.
- Objetos antigos vivem 90 dias no bucket para quem ainda tem o manifesto antigo; `gc.ts` apaga depois.
- Rollback de uma mídia ruim = `update exercise_media set technical_review_status='rejected'` na versão nova. O trigger não reativa a antiga automaticamente (decisão: segurança > conveniência); o revisor reativa a `v{n-1}` explicitamente com `is_active=true` se ela ainda estiver aprovada. Até lá, o exercício cai no fallback (YouTube/texto), que é sempre válido.

---

## 6. Observabilidade mínima

- Tabela/log de ingestão: o JSON de saída do `ingest.ts` vai para `logs/exercise-motion/YYYY-MM-DD.jsonl` no CI (artefato), não no banco.
- No app: `onStateChange` do player envia contadores agregados (`failed` por `media_id`, `offline_unavail`) para o mesmo canal de telemetria já usado (sem dado pessoal). Uma mídia com taxa de falha > 5 % em 7 dias entra em "needs_changes" manualmente.
- Painel de cobertura: consulta simples `count(distinct exercise_id) / 134` sobre a view, exposta na CLI e no relatório do `check-coverage.ts`.
