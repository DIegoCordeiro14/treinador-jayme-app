# Coach EDN V10 — Checklist do frontend (77 blocos)

> Especificação: `COACH-EDN-V10-FRONTEND-CLAUDE-CODE.md`. Escopo: só apresentação/navegação/acessibilidade/nativo.
> Motores, APIs, banco e regras **não** mudam no V10 — bloqueios de backend vão para a seção própria.
> **Retomar:** leia este arquivo e `docs/FRONTEND-V10-AUDIT-01.md`; suba `npm run build && npx next start`;
> capture com `scripts/v10/capture.mjs` (variáveis `V10_EMAIL`, `V10_PASSWORD`, `V10_PLAN`, `V10_DAY` da conta sintética).
> Legenda: ✅ feito e verificado · 🟡 parcial · ⬜ pendente · ⛔ bloqueado · 📱 exige aparelho físico.

**Etapa atual (Bloco 75): 4 — dashboard, cardio e nutrição entregues. Próximo: etapa 5 (evolução, Coach, calendário, perfil, dados).**

## Bloqueios de backend (fora do V10)
| Item | Arquivo preparado | Status |
|---|---|---|
| Privacidade P0 (perfil/feed/funções) | `supabase/migrations/20261201_v9_p0_privacy_rls.sql` | ✅ aplicada pelo SQL Editor (01/12); RLS testado (logado vê 1 perfil; anon vê 0 feed/ranking/perfis); código no `main` |
| Completude do perfil (linha antiga) | `supabase/migrations/20261201_v10_profile_completion_row.sql` | ✅ aplicada; 0 perfis divergentes |
| Ranking ignora preferência | `supabase/migrations/20261201_v10_ranking_respects_preference.sql` | ✅ aplicada; 0 linhas de quem saiu |
| equipes 500: recursão na política "Team members can view membership" | `supabase/migrations/20261201_v10_team_members_recursion.sql` | ✅ aplicada pelo SQL Editor (01/12); tela sem erro |`n| 406 `user_xp` em perfil/desafios/conquistas | — | ✅ `.maybeSingle()` (sem XP ainda não é erro) |
| EDN 360 com dois valores no dashboard | — | ✅ origem: score antigo calculado no navegador (`useAthleteState`); dashboard usa só o canônico |
| briefing diz "Nenhum treino registrado ainda" com 24 treinos | `athlete-context.ts`, `performance-engine.ts`, `/api/daily-briefing` | ✅ causa: "dias desde o último treino" só via janela de 28 dias → parado há 30+ dias virava "nunca treinou"; agora usa o último treino de todos os tempos e "nunca" só com o sentinela 999; alerta "Há N dias sem treinar" volta a aparecer para quem está parado |
| Central do Atleta: "Perfil: Anamnese 0%" com anamnese em 90% | `/api/athlete-360` | ✅ causa: o select do perfil não trazia `profile_completion_pct` |

| Bloco | Nome | Status | Evidência / próximo passo |
|---|---|---|---|
| 01 | Frontend Audit | ✅ | `docs/FRONTEND-V10-AUDIT-01.md`; 110 capturas; 0 overflow; erros de console mapeados |
| 02 | Product Experience References | ⬜ | |
| 03 | EDN Design System 3.0 | ✅ | tokens `edn-*` (variáveis CSS + Tailwind com alfa) com a **paleta V10** (#FF7A18, #36C98F, #F06464, #F2B84B, #3FA7C4, #A78BFA); texto escuro sobre cores sólidas (contraste 7,25 vs 2,61 do branco); 740 classes + 78 usos em JS/SVG/Leaflet migrados; 0 cores antigas no código ativo; 106/106 testes, build OK, 0 overflow |
| 04 | Canonical UI Components | ⬜ | |
| 05 | Typography & Hierarchy | ⬜ | 165 textos 8–10 px |
| 06 | Mobile-first | 🟡 | 0 overflow em 360/412/768/1280/1440; faltam 320/375/390/430/1024/1920 |
| 07 | Adaptive App Shell | ✅ | barra inferior 5 destinos (Início, Treinos, Coach, Evolução, Mais), alvo 56 px, rótulos 11 px com acento, `aria-current`; navegação única `nav-config.ts` (grupos da spec) na barra lateral e no menu; Histórico e Condições físicas voltam ao menu; largura útil 1152/1280 px em telas largas; e2e `scripts/v10/e2e-shell.mjs` 15/15 |
| 08 | Quick Actions | ⬜ | |
| 09 | Active Session Bar | ✅ | `active-session-bar.tsx` + `lib/ui/active-session.ts` (17/17): treino em andamento em qualquer tela, tempo e séries, Continuar; some na execução; só lê o progresso local |
| 10 | Operational Dashboard | 🟡 | reordenado (hoje → indicadores com contexto → estado do atleta → detalhe recolhido); altura no celular 4729→3118 px (−34%), desktop 3509→2079 px (−41%); primeiros passos corrigidos e só quando há pendência |
| 11 | Athlete Readiness UI | ⬜ | |
| 12 | EDN 360 Experience | 🟡 | um único EDN 360 no dashboard (o canônico de /api/athlete-360); o score antigo calculado no navegador (19 vs 45) saiu do dashboard e do briefing |
| 13 | Training Home | ⬜ | |
| 14 | Workout Plan Builder | ⬜ | |
| 15 | Workout Execution Mode | ✅ | modo imersivo no celular (sem cabeçalho/barra do app); cabeçalho da sessão sempre visível com botões 44 px; cartão "Próxima série" com "Registrar série" na 1ª tela (e2e `scripts/v10/e2e-execucao.mjs` 17/17); técnica e demonstração recolhíveis |
| 16 | Exercise Execution Card | ⬜ | |
| 17 | Set Logger 3.0 | 🟡 | RIR por toque (0–4) no cartão; RIR da tabela só com número; teclado numérico; rótulos acessíveis em todos os campos; concluir 44 px com rótulo; registrar exige reps. Falta: desfazer com aviso, edição pós-registro |
| 18 | Load Suggestion UI | ⬜ | |
| 19 | Adaptive Rest Timer UI | 🟡 | anel e números maiores, "A seguir" (próxima série ou exercício), −15/+30 s com 48 px, botão único "Pular descanso", motivos do motor, cores por token; falta notificação nativa 📱 |
| 20 | In-session Coach | ⬜ | |
| 21 | Muscle Map | ⬜ | |
| 22 | Workout Summary | ✅ | `lib/ui/workout-summary.ts` (14/14): duração, séries efetivas, volume, RIR médio, descanso realizado × recomendado, recordes de carga com histórico, melhor série por exercício; "ainda não salvo"; descartar pede confirmação; ações fixas no rodapé |
| 23–25 | Biblioteca, detalhe, comparação | ⬜ | exercícios = 9,6 telas |
| 26 | Cardio Home | 🟡 | semana e histórico primeiro; plano e análises recolhidos; **meta semanal única** (a do plano de cardio, adaptativa ao histórico) no resumo, na semana e no Cardio Autônomo — antes 13 km × 2 km na mesma tela; sem meta não inventa 20 km; abas com acento; altura no celular −58% |
| 27–29 | Running tracker, detalhe, analytics | ⬜ | |
| 30 | Nutrition Dashboard | 🟡 | card "Hoje": consumido / meta, quanto falta, anéis de progresso do dia (antes mostravam distribuição dos macros e eram lidos como consumo), "Registrar refeição" na 1ª tela; **dia local** no registro e na consulta (em UTC o jantar das 22h caía no dia seguinte); um único "principal limitador"; subtítulo sem falar pela EDN |
| 31–33 | Logger, revisão, tendência | ⬜ | |
| 34–38 | Evolução | ⬜ | |
| 39–42 | Coach | ⬜ | |
| 43–46 | Calendário, perfil, dados | ⬜ | |
| 47–50 | Recuperação e wearables | ⬜ | |
| 51–53 | Gamificação e comunidade | ⬜ | feed 400 (bloqueio) |
| 54–61 | Android nativo | ⬜📱 | |
| 62–64 | Offline | ⬜ | |
| 65–69 | Performance | ⬜ | |
| 70–74 | Acessibilidade e PT-BR | ⬜ | 42 campos sem rótulo; textos sem acento |
| 75 | Sequência de entrega | 🟡 | etapa 1 de 7 |
| 76 | Critérios verificáveis | 🟡 | ferramenta de captura/overflow pronta |
| 77 | Entregáveis | ⬜ | |
