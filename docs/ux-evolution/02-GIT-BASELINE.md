# 02 — Linha de base do Git

**Data da auditoria:** 2026-12-08 · **Repositório:** `DIegoCordeiro14/treinador-jayme-app` · **Branch:** `main` · **Commit:** `dd873e5` (feat(nutrition): TBCA como fonte verificada).
Auditoria somente leitura: nada em `src/`, banco, deploy, APK ou OTA foi alterado nesta etapa.

## 1. Estado da árvore de trabalho

| Item | Valor |
|---|---|
| Alterações locais | `.gitignore` modificado (linha `.vercel`, da vinculação local da CLI da Vercel). Preservada, fora do escopo desta auditoria. |
| Arquivos não versionados | `.env.local` e `.vercel/` (gerados pela CLI; já ignorados). Não contêm código. |
| Branches locais | `main`, `fix/p0-seguranca`, `fix/p1-fidelidade`, `v9/p0-privacy` (as três últimas já mescladas no histórico recente). |
| Branches remotas | `origin/main`, `origin/build-apk` (CI de APK), `origin/fix/*`. |
| Tags recentes | `apk-v28`, `apk-v29`, `apk-v30` (builds Android). O APK em uso real é o indicado pela tela `/app/atualizacoes`; esta auditoria não publicou nenhum. |
| Stack | Next.js 14.2, React 18, Supabase JS 2.43, TanStack Query 5.40, Capacitor (Android), Playwright (e2e multisport). |

## 2. Commits recentes (desde 2026-11-25: 92 commits)

| Categoria | Commits | O que entrou |
|---|---|---|
| `ci` / `ci(android)` | 8 | Builds de APK, permissões do Health Connect, plugin de saúde próprio. |
| `nutrition` / `docs(nutrition)` / `nutricao` | 12 | Nutrition Vision 3.0 (Ondas 1–7), busca online Open Food Facts, seeds TACO e TBCA, migrações aplicadas em 2026-12-08. |
| `multisport` | 6 | Fases 0–5: catálogo de modalidades, recorrência RRULE, calendário unificado, Strava OAuth, GPS no plugin próprio, Coach com ações de atividade pelo portão, arrastar para reagendar. |
| `fix(p0-seguranca)` / `fix(p1-fidelidade)` / `feat(p2)` | 13 | Correções da auditoria de metodologia (cinco frentes, 282 verificações). |
| `feat(apex-v14)` | 4 | Ondas 2–4 do APEX V14: tokens e shell por domínio, telas de treino, Cardio/Calendário/Coach/Dados/Perfil/comunidade no padrão dos mockups. |
| `cardio` / `treino` / `integracao` / `descanso` | 9 | Uma FCmáx, um peso, um objetivo; RIR com três respostas; descanso adaptativo distinguindo o que o treino distingue. |

Leitura: o produto passou por três grandes frentes em duas semanas (metodologia, multiesporte, nutrição). A camada de experiência recebeu o shell do APEX V14, mas as jornadas operacionais (editar/excluir treino, atualizar peso) não foram tocadas por nenhuma dessas frentes. É nelas que o feedback do usuário bate.

## 3. Funcionalidades adicionadas recentemente (relevantes para a UX)

| Funcionalidade | Commit | Observação |
|---|---|---|
| Registro de refeição com revisão, faixa de porção, perguntas, multi-foto, utensílio, rascunho offline, histórico de 7 dias e correções de porção | cea7e8d, 8495e2d | Resolve o antigo "confirma sem ver calorias" (APEX 04 §2 item 3). |
| Fontes de dados nutricionais (TACO, TBCA, Open Food Facts) com selo e citação | ebe3568, dd873e5 | Nova tela "Fontes"; vocabulário técnico a revisar. |
| Calendário esportivo unificado com séries recorrentes, reconciliação e arrastar para reagendar | c1dc2e0, 4432ce5 | Base para o Bloco 34–36. |
| Strava OAuth, Health Connect com erro legível | 4432ce5, c29fa7f | Base para o Bloco 41. |
| Coach com portão de ações para atividades | 61726d5 | Verificar se cobre as 25 ações antigas (APEX M-01). |
| Shell por domínio (sidebar agrupada, barra inferior mantida) | ee1c02f | Navegação atual a ser validada no `09`. |

## 4. Propostas ainda não implementadas (encontradas no repositório)

| Proposta | Onde | Situação |
|---|---|---|
| APEX V14 — Onda 1 (segurança: portão do Coach M-01/02, fila offline visível M-06, consentimento M-05, notificações M-07, saneamento de mídia M-08) | `docs/apex-v14/11` | Parcial: o portão existe para ações de atividade; demais itens a verificar na auditoria (`04`, `05`). |
| APEX V14 — Onda 5 (corpo, saúde, coach, dados, social, conta) e Onda 6 (Android, offline, acessibilidade, desempenho) | `docs/apex-v14/11` | Não há commits `feat(apex-v14)` para essas ondas. |
| Mídia de exercícios: `ExerciseMediaPlayer`, tabela `exercise_media`, 0/134 animações aprovadas | `docs/apex-v14/06`, `07` | Aberta; depende de licença/produção. |
| Remoção da árvore legada `src/app/(app)` | APEX M-18 | **Concluída**: a pasta não existe mais. |
| Nutrition Vision 3.0 — dataset real de fotos, e2e em aparelho, APK com mlkit | `docs/nutrition-vision-v3/26` | Pendente do lado do usuário. |
| Migrações `PROPOSAL_*.sql` (multisport fases 1–5, foods online, TACO, nv3 01–05) | `docs/*/migrations`, `docs/nutrition-vision-v3/sql` | **Aplicadas** em produção (tabelas `activity_recurrences`, `planned_activities`, `v_unified_activities`, `user_utensils`, `foods` com 1.108 linhas conferidas em 2026-12-08). |

## 5. Funcionalidades obsoletas ou duplicadas (candidatas, a confirmar no inventário `03`)

- Duas superfícies de recomendação no Início (Daily Briefing e Athlete Intelligence / Next Best Action) que podem concorrer entre si — tratado no `10`.
- Peso em mais de uma tabela (`profiles.weight`, `body_weight_logs`, `bioimpedance_data`, `athlete_measurements`, `body_measurements`) — precedência investigada no `11`.
- Rotas sem entrada de menu (ex.: `/app/debug/health`, `/app/treinos/importar`) — listadas no `08`.
- Componentes, hooks e stores sem uso apontados pelo APEX `01` (14 componentes, 4 hooks, 3 stores) — não removidos nesta etapa.

## 6. Diferenças Web × Android já conhecidas

| Capacidade | Web | Android (Capacitor) |
|---|---|---|
| Health Connect, GPS nativo em segundo plano, mlkit | Não | Sim (plugin próprio) |
| Atualização in-app (OTA/APK) | Não se aplica | Tela `/app/atualizacoes` |
| Navegação | Sidebar agrupada por domínio + barra inferior em telas estreitas | Barra inferior; botão voltar do sistema |
| Notificações locais | Não | Plugin não instalado no build (APEX M-07) — a confirmar |
| Instalação | PWA | APK por CI (`origin/build-apk`) |

## 7. Fontes de verdade usadas nesta auditoria

1. Código em `main@dd873e5` (referência principal).
2. Banco de produção, somente leitura (`information_schema`, contagens): 81 tabelas/views no schema `public`.
3. `docs/apex-v14` (auditoria de 01/12, commit `524ccd3`) como linha de base de inventário e mockups, revalidada contra o código atual onde divergente.
4. Feedback de usuário transcrito no `01`.
