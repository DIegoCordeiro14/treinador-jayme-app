# scripts/exercise-motion — pipeline de mídia da Fase 24

Esteira que leva um clipe-fonte licenciado até uma linha **pendente** em `exercise_media`, mede a cobertura aprovada e organiza a fila de revisão. Desenho em `docs/exercise-motion/09`, `15 §3` e `17 §2`. Nada aqui aprova mídia: aprovação é humana.

## Pré-requisitos

- `PROPOSAL_exercise_media.sql` aplicado pelo dono do produto (tabela, view `exercise_media_approved`, bucket `exercise-media`). Antes disso, `check-coverage` reporta cobertura 0 com nota; `ingest` e `review-queue` falham com mensagem clara.
- `ffmpeg` e `ffprobe` no PATH (só para `ingest`).
- Variáveis em `.env.local` (lido automaticamente, nunca versionado):
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY` — obrigatória para `ingest` e `review-queue`; `check-coverage` aceita `NEXT_PUBLIC_SUPABASE_ANON_KEY` (só lê a view aprovada).

## Comandos

```bash
npm run motion:coverage                       # relatório; exit 1 só com mídia aprovada inválida/órfã
npm run motion:coverage -- --min=80 --angles=front,side
npm run motion:coverage -- --strict           # exige 100 % dos ativos cobertos (fase 5 do roadmap)
npm run motion:coverage -- --json --head      # JSON puro; HEAD em cada URL (200 + content-type)
npm run motion:coverage -- --offline          # usa scripts/exercise-motion/__fixtures__/coverage.sample.json
npm run motion:coverage -- --fixtures=meu.json

npm run motion:ingest -- --source fontes/supino-side.mp4 --sidecar fontes/supino-side.json --dry-run
npm run motion:ingest -- --source fontes/supino-side.mp4 --sidecar fontes/supino-side.json --version 1

npm run motion:review                         # pendentes por prioridade P1 → P2 → P3 (CSV 05)
npm run motion:review -- --sql <media_id> --track technical --note "loop sem salto"
```

"Coberto" = poster + thumbnail + um `video_mp4` por ângulo exigido, tudo aprovado nas duas revisões e com metadado válido (`validateMediaRow` de `src/lib/exercise-motion`).

## Sidecar (obrigatório no ingest)

JSON ao lado da fonte. Sem ele, o script recusa: é assim que a licença entra no banco junto com a mídia.

```json
{
  "exercise_id": "uuid de public.exercises",
  "camera_angle": "front | side | back | three_quarter | top",
  "source": "in_house | licensed_vendor | free_exercise_db | everkinetic | other",
  "license": "Vendor-Contract-2026-12",
  "license_url": null,
  "attribution": null,
  "attribution_required": false,
  "offline_allowed": false,
  "alt_text": "Atleta deitado no banco, barra desce até o peito e sobe até estender os cotovelos.",
  "primary_muscles": ["peitoral"],
  "secondary_muscles": ["tríceps", "deltoide anterior"],
  "cycle_start_ms": 0,
  "cycle_end_ms": 3200
}
```

O ingest gera 4 derivados (mp4 854×480 24 fps, anim.webp 640×360 15 fps, poster.webp, thumb.webp), falha se algum passar do teto (`MEDIA_SIZE_LIMITS`), nomeia por `v{n}-{sha8}`, sobe com `upsert=false` e cache de 1 ano, e insere cada derivado como linha `pending/pending`. Rodar duas vezes com a mesma fonte não duplica: checksum já existente é pulado. Log JSON em stdout e em `logs/exercise-motion/AAAA-MM-DD.jsonl` (pasta ignorada pelo git).

## Segurança

- A pasta de fontes é dado não confiável: os scripts só passam caminhos como argumentos (`execFile`, sem shell) e nunca executam nada vindo de lá. Mantenha fontes fora do repositório.
- `ingest` recusa anon key. A service role fica só em `.env.local` ou no segredo do CI, nunca no app.
- `review-queue` é só leitura: imprime o SQL de aprovação para o revisor copiar, não o executa.
- Nenhum script toca `exercises.youtube_url`, `gif_url`, nomes ou ids.
