# Migrações da UX Evolution (propostas)

Nada aqui é aplicado automaticamente. O dono do produto aplica cada arquivo no SQL Editor do
Supabase **antes** de ligar a flag da onda correspondente (`NEXT_PUBLIC_UX_WAVE_n=1` na Vercel ou
default em `src/lib/ux-flags.ts`).

| Onda | Arquivo | Quando aplicar |
|---|---|---|
| 3 | `PROPOSAL_ux_onda3_treinos.sql` | antes de ligar a flag 3 (lixeira de sessões, arquivar plano, substituição na execução) |
| 4 | — (sem migração) | `performed_at`, `paused_from/until` e `strava_connections` já existem |
| 5 | `PROPOSAL_ux_onda5_nutricao_peso.sql` | passo 2 (remover unicidade por dia) junto com a ativação da flag 5 |
| 6 | `PROPOSAL_ux_onda6_coach_evolucao.sql` | antes de ligar a flag 6 |
| 7 | `PROPOSAL_ux_onda7_xp_servidor.sql` (quando existir) | antes de ligar a flag 7 |
| pendências | `PROPOSAL_ux_pendencias_series.sql` | quando quiser: local/objetivo na série (CD-5) e metas por família no perfil (CW-05); o código já tolera a ausência |
