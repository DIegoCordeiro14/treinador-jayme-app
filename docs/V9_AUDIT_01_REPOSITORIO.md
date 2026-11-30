# Coach EDN V9 — Bloco 01: Auditoria integral do repositório

Data: 30/11/2026 · base `main @ c111ff0` (local) / `6879d84` (publicado) · método: leitura do código + consultas
read-only ao Supabase de produção (`udetswmnejfqtetvjpjz`) + advisors do Supabase. Nenhuma escrita em produção.

## 1. Inventário e validação das estimativas do briefing

| Item | Briefing | Medido | Observação |
|---|---|---|---|
| Telas | 21 | **21** em `src/app/app` (+4 auth/landing) | ✅ confere. Há uma 2ª árvore `src/app/(app)` com **17 telas legadas** (ver P2-01). |
| Rotas de API | 45 | **45** | ✅ confere. 13 chamam IA. |
| Motores (`src/lib`) | ~160 | **196** arquivos | edn 131 (+1 teste jest), athlete-data 12, athlete-os 11, cardio 11, edn-methodology 8, wearables 8, ai-coach 5+3 providers, supabase 3, integrations 1, raiz 2. |
| Tabelas | ~56 | **66** (todas com RLS ligado) | 15 funções `public`, 3 buckets (avatars público; meal-photos e medical-docs privados). |
| Suítes de teste | 100 | ver `V9_BASELINE_TESTES.md` | scripts `test:*` + 1 jest. |
| Migrations versionadas | — | **2 arquivos** | o schema de 66 tabelas **não está versionado** no repo (P1-06). |
| Componentes | — | 67 `.tsx` | |
| Nativo | — | Android: 6 `.kt`/manifest de referência; iOS: 3 `.swift` (referência, sem build) | injetados pelo CI `android-build.yml` (único workflow). |

Qualidade (excluindo a árvore legada): **566** usos de `any`, **124** `catch` vazios, **0** rotas com validação Zod,
`next lint` falha por configuração (regra `@typescript-eslint/no-explicit-any` referenciada sem o plugin).

## 2. Achados classificados

### P0 — corrigir antes de qualquer outra onda
| ID | Achado | Evidência | Correção proposta |
|---|---|---|---|
| P0-01 | **Bioimpedância publicada sem login.** Trigger `handle_bio_feed` grava `weight_kg`, `body_fat_pct`, `muscle_kg` em `activity_feed`, cuja política SELECT é `true` para o papel `public` (inclui `anon`). | `pg_get_functiondef(handle_bio_feed)`; `pg_policies.activity_feed_select` | Parar de publicar medidas corporais no feed (ou só com opt-in explícito) + SELECT do feed só para `authenticated` e respeitando `show_in_ranking`/privacidade. **Migração — exige aprovação.** |
| P0-02 | **Perfil de todos legível por qualquer usuário logado**, incluindo `limitations`, `limitation_description`, `forbidden_exercises`, peso, idade, sono, estresse e **`wearable_sync_token`**. | política `Authenticated can view profiles` (`qual = true`) | SELECT do próprio perfil; expor só nome/avatar para social via view/RPC. **Migração — exige aprovação.** |
| P0-03 | **Injeção de dados de wearable em outra conta**: com o token de P0-02, `ingest_wearable_metrics(p_token, p)` (SECURITY DEFINER, executável por `anon`) grava sono/HRV/FC na conta da vítima — dados que alimentam recuperação e prescrição. | advisor `anon_security_definer_function_executable` + definição da função | Corrigir P0-02 e rotacionar todos os tokens. |
| P0-04 | **Rota de IA sem autenticação**: `POST /api/workout-coach` chama a Anthropic sem `getUser()` — qualquer um na internet consome créditos e injeta prompt via `exercise.name`. | `src/app/api/workout-coach/route.ts` | Exigir sessão (feito nesta onda — ver §4). |
| P0-05 | **`award_xp` executável sem login** (SECURITY DEFINER): qualquer um dá XP a qualquer `user_id` → ranking manipulável. Idem `refresh_*leaderboard*`, `handle_new_user`, `handle_session_complete`, `rls_auto_enable` expostos via `/rest/v1/rpc`. | advisor (7 funções) | `revoke execute ... from anon, authenticated` nas funções de trigger/internas. **Migração — exige aprovação.** |

### P1 — alto
| ID | Achado | Evidência |
|---|---|---|
| P1-01 | **Keystore de assinatura do APK commitado em repo público** (senha `android`): terceiros conseguem gerar APK aceito como atualização do Coach EDN. | `.github/coach-edn-debug.keystore`, `android-build.yml:219-232`; repo `visibility=public` |
| P1-02 | **GET que altera dados sem confirmação**: `GET /api/autopilot` sobrescreve `profiles.calorie_target` a cada recálculo (e usa `profiles.weight_kg`, não o peso canônico); `GET /api/prescribe-loads` encerra deload e restaura séries; `GET /api/cardio-intelligence` faz upsert de perfis. | rotas citadas |
| P1-03 | **Erros de cálculo no Athlete 360**: `km90: kmIn(28)` (carga de 90 dias usa 28) e `volumeTrendPct: strengthTrendPct` (tendência de volume = de força). | `athlete-360/route.ts:130,177` |
| P1-04 | **IA personifica Jayme De Lamadrid** e atribui regras sem fonte ("Você é Jayme De Lamadrid", "Fale como o Jayme fala", "cotovelo a 75°"). | `run-briefing:69`, `workout-coach:6,43`, `ai-coach/agents.ts:99,316` |
| P1-05 | **Nenhuma rota valida entrada (Zod = 0/45)**; 13 rotas de IA recebem texto livre. | inventário de rotas |
| P1-06 | **Schema não versionado**: 66 tabelas, 2 migrations no repo → sem rollback/reprodução. | `supabase/migrations`, `database/` |
| P1-07 | **Fatos padrão tratam ausência como “sem risco”**: `aos-facts-engine` inicia `injuryRisk='none'`, `weeksOnPlan=0`. | `aos-facts-engine.ts:39,49` |
| P1-08 | **Valores fixos na execução**: adicionar série usa `estimatedMrv: 22`, `recoveryScore: 70`. | `app/treinos/[id]/executar/page.tsx` |

### P2 — médio
| ID | Achado |
|---|---|
| P2-01 | Árvore legada `src/app/(app)` (17 telas, ~400 KB) **diverge** da `app/app` em 15 de 16 pares e nenhum link/PWA/APK a usa — código morto; o `CLAUDE.md` do repo afirma que são idênticas (falso). |
| P2-02 | Dois event buses (`athlete-data/athlete-events.ts`, `athlete-os/event-bus.ts`). |
| P2-03 | 3 funções SECURITY DEFINER sem `search_path` fixo (`handle_session_complete`, `refresh_*`). |
| P2-04 | Performance do banco: 97 políticas `auth_rls_initplan`, 41 políticas permissivas múltiplas, 26 FKs sem índice, 34 índices não usados. |
| P2-05 | Proteção contra senhas vazadas desligada no Auth. |
| P2-06 | 124 `catch` vazios (11 em `generate-workout`), 566 `any`. |
| P2-07 | Datas em UTC (`toISOString().slice(0,10)`) para decidir fim de deload. |
| P2-08 | `next lint` quebrado por configuração. |

### P3 — baixo
P3-01 `jayme_quote` exibido entre aspas (parece citação) · P3-02 `test:*` com glob quebram no Windows · P3-03 `CLAUDE.md` do repo desatualizado (stack, commit, "dois trees").

## 3. Metodologia (Bloco 02) — situação
- Curso (Drive): **login obrigatório** (302 → accounts.google.com). Não contornado.
- YouTube `@jaymedelamadrid`: página exige JavaScript; sem lista de vídeos/transcrições acessível pela ferramenta.
- Instagram: perfil público visível (bio, destaques "MÉTODO", "RESULTADOS"), reels exigem JavaScript.
- **Conclusão:** nenhuma regra pode ser marcada como "confirmada EDN". Bloqueado até o usuário fornecer o material
  (exportar PDFs/transcrições do curso para uma pasta local ou tornar a pasta legível).

## 4. Corrigido nesta onda (código, sem deploy)
- P0-04: `workout-coach` exige sessão autenticada.
- P1-02 (autopilot e prescribe-loads), P1-03, P1-04, P1-05 (7 rotas de IA), P2-07 — ver `IMPLEMENTATION_REPORT.md` › Onda 01.

## 5. Pendente de aprovação do dono do projeto
Migração única de privacidade/segurança (P0-01, P0-02, P0-03, P0-05, P2-03) em
`supabase/migrations/20261201_v9_p0_privacy_rls.sql` — **preparada, não aplicada**. Troca de assinatura do APK (P1-01).
