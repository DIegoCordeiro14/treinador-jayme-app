# 04 — Auditoria heurística consolidada

**Base:** código em `main@dd873e5`, lido por seis frentes (navegação/Início/design system; treinos; peso/evolução/dados; nutrição/Coach; calendário/cardio/wearables; acesso/perfil/comunidade/Android/offline/acessibilidade). Nenhuma tela foi executada com login; achados marcados **(runtime)** precisam de reprodução antes da correção.
**Escala:** P0 bloqueia ou corrompe a tarefa principal · P1 impede ou engana em jornada frequente · P2 atrito relevante · P3 polimento.
**Heurísticas (Nielsen):** H1 visibilidade do status · H2 correspondência com o mundo real · H3 controle e liberdade · H4 consistência · H5 prevenção de erros · H6 reconhecer em vez de lembrar · H7 flexibilidade e eficiência · H8 minimalismo · H9 recuperação de erros · H10 ajuda. **A11y** = acessibilidade (WCAG 2.2).
**Causa:** INEX (inexistente) · ACHAR (difícil de achar) · ETAPAS (excesso) · FEEDBACK (sem feedback) · DEFEITO · JARGÃO · INFRA (infraestrutura vazando).

## 1. Totais

| Severidade | Achados | Principais módulos |
|---|---|---|
| P0 | 9 | Treinos (2), Peso (3), Nutrição (1), Acesso (1), Cardio histórico (1), Calendário (1) |
| P1 | 41 | Início, Treinos, Peso, Nutrição, Coach, Calendário, Wearables, Perfil, Offline |
| P2 | 58 | Todos |
| P3 | 34 | Texto, código morto, alvos de toque |

| Causa | Achados P0–P1 | Leitura |
|---|---|---|
| DEFEITO | 19 | O app diz que fez e não fez, ou mostra o dado errado |
| INEX | 9 | Operação básica não existe (editar exercício, excluir sessão, status do relógio, editar ocorrência) |
| FEEDBACK | 8 | Silêncio: sem loading, sem erro, sync invisível |
| ACHAR / ETAPAS | 7 | Função existe mas em aba secundária ou só pelo chat |
| JARGÃO / INFRA | 7 | Linguagem de motor ou de servidor na tela |

## 2. P0

| ID | Achado | Módulo | Heur. | Evidência | Causa | Destino |
|---|---|---|---|---|---|---|
| H-001 | Não dá para editar séries, reps, descanso, notas ou ordem de um exercício salvo; o único caminho é excluir e recriar (9 etapas, perde a ordem e o vínculo com o histórico) | Treinos | H3, H7 | `treinos/[id]/page.tsx:486-533`; sem `update` em `workout_exercises`; `schema.sql:167` on delete set null | INEX | 12 |
| H-002 | Excluir sessão realizada não existe em lugar nenhum | Histórico | H3 | `historico/page.tsx:229-300`; nenhum `.delete()` em `workout_sessions` | INEX | 12 |
| H-003 | Cabeçalho da Evolução dá precedência à bioimpedância sem comparar datas e ignora `body_weight_logs` | Evolução/Peso | H4, H1 | `evolucao/page.tsx:610, 365-371, 538-544` | DEFEITO | 11 |
| H-004 | "Atualizar peso" (Perfil) abre "Registrar Bioimpedância" | Perfil/Peso | H2, H5 | `perfil/page.tsx:540-542`; `evolucao/page.tsx:301, 601` | ACHAR | 11 |
| H-005 | TMB da bioimpedância sem prazo de validade domina as calorias; peso manual não recalcula nutrição (só a bio chama `generate-nutrition`) | Nutrição/Peso | H3, H1 | `nutrition-autopilot.ts:166-172`; `nutricao/page.tsx:252-271`; `evolucao/page.tsx:379-397` vs `:513-528` | DEFEITO (regra ausente) | 11, 14 |
| H-006 | **(runtime)** Segunda abertura de "Registrar refeição" mostra a tela "✅ Refeição registrada" anterior; novas linhas ficam ocultas até "Concluir"; na primeira vez a tela "Como isso se encaixa" nunca é vista | Nutrição | H1, H5 | `nutricao/page.tsx:398`; `meal-logger.tsx:421-430, 520, 538` | DEFEITO | 14 |
| H-007 | **(runtime)** Login com Google sem rota de callback: `redirectTo=/app/dashboard`, middleware descarta o `?code=`; no WebView Android o Google bloqueia OAuth embutido | Acesso | H5, H1 | `login/page.tsx:58-61`; `register/page.tsx:56-61`; `middleware.ts:9-14` | DEFEITO | 18 |
| H-008 | Lixeira no Histórico do Cardio só marca a atividade; o modal de confirmação só é renderizado dentro do detalhe | Cardio | H1, H3 | `cardio/page.tsx:995` vs `:557-575` | DEFEITO | 15 |
| H-009 | "Reagendar → Toda a série" responde "Reagendada." e não muda nada | Calendário | H1, H4 | `api/planned-activities/route.ts:144-156` | DEFEITO | 13 |

## 3. P1

| ID | Achado | Módulo | Heur. | Evidência | Causa | Destino |
|---|---|---|---|---|---|---|
| H-010 | Até 6 "próximas ações" concorrentes no Início (NBA, limitador, AOS, "Seu momento", briefing, prescrições) | Início | H8 | `athlete-central.tsx:91-164`; `daily-briefing-panel.tsx:133-136`; `three-layer-panel.tsx:122-131` | JARGÃO/ETAPAS | 10 |
| H-011 | Cinco pontuações diferentes na mesma tela (EDN 360/100, pts na liga, Prontidão/100, Qualidade dos dados %, % confiança) e "Score EDN" com outra fórmula no Ranking | Início | H4, H2 | `athlete-central.tsx:88,108,153`; `daily-briefing-panel.tsx:78`; `three-layer-panel.tsx:53`; `ranking/page.tsx:108` | JARGÃO | 10, 19 |
| H-012 | Jargão sem explicação: AOS, Working −N%, RIR ≥, PR, Camada 1/2/3, ACWR, au, TDEE; `ui/tooltip.tsx` existe e não é usado | Início/Treino/Nutrição | H2, H10 | `athlete-central.tsx:142-152`; `three-layer-panel.tsx:22,50,88`; `calendario/page.tsx:504`; `nutricao/page.tsx:458` | JARGÃO | 19 |
| H-013 | "Treino de hoje" calculado duas vezes com fusos diferentes (servidor UTC × aparelho local); podem divergir à noite | Início | H4, H1 | `dashboard/page.tsx:127-147,195` vs `workout-today-client.tsx:7-31` | DEFEITO | 10 |
| H-014 | Sino do cabeçalho sem ação nem `aria-label`; notificações não entregues | Shell | H1, H5 | `header.tsx:39-41` | DEFEITO | 09, 19 |
| H-015 | Dashboard sem `loading.tsx`/`error.tsx`, 3 rodadas sequenciais de consultas; nenhuma rota do app tem `loading.tsx`, `error.tsx` ou `not-found.tsx` | Início | H1, H9 | `dashboard/page.tsx:55,112,165`; `src/app` | FEEDBACK | 10, 19 |
| H-016 | Cards do Início falham em silêncio (`.catch(() => {})` → `null`), sem skeleton, com layout shift | Início | H1, H9 | `athlete-central.tsx:46,75`; `daily-briefing-panel.tsx:42,63`; `safety-status-card.tsx:16,18` | FEEDBACK | 10 |
| H-017 | "Editar plano" leva a uma tela sem edição | Treinos | H2, H4 | `treinos/page.tsx:373` | ACHAR | 12 |
| H-018 | Trocar exercício só pelo chat do Coach, em linguagem natural | Treinos | H6, H7 | `workout-actions.ts:129-157`; `action-proposals.tsx` | ACHAR | 12, 17 |
| H-019 | Remover exercício: ícone pequeno sem rótulo, sem confirmação, sem desfazer, erro não verificado | Treinos | H5, H3 | `treinos/[id]/page.tsx:211-214, 509-511` | FEEDBACK | 12 |
| H-020 | "Confirmar e adicionar" da IA apaga todos os exercícios de todos os dias ("Substituir" marcado por padrão), sem aviso destrutivo | Treinos | H5 | `treinos/[id]/page.tsx:106, 359-361, 707-714` | DEFEITO | 12 |
| H-021 | "Aplicar" da progressão automática só mostra toast e não grava | Treinos | H1, H2 | `auto-progression-banner.tsx:102-114` | DEFEITO | 12 |
| H-022 | Excluir plano é só ícone, sem texto nem `aria-label`, ao lado do CTA principal | Treinos | H6, A11y | `treinos/[id]/page.tsx:448-450` | ACHAR | 12 |
| H-023 | Sem renomear plano/dia, sem adicionar/remover dia; plano nasce vazio e o 2º nasce inativo (7–8 etapas até ter exercícios) | Treinos | H3, H7 | `treinos/page.tsx:43-67, 216, 226-243`; `[id]:445, 461-466` | INEX/ETAPAS | 12 |
| H-024 | Card "Composição corporal" do Início mostra peso da bio sem data; dois pesos na mesma tela | Início/Peso | H1, H4 | `dashboard/page.tsx:118-125, 233` vs `:251-260` | DEFEITO | 11, 10 |
| H-025 | Quatro séries de peso diferentes (Evolução, Projeções/Nutrição, Autopilot, Twin) | Peso | H4 | `evolucao/page.tsx:538, 147-150`; `nutricao/page.tsx:305`; `autopilot/route.ts:189`; `twin-scenarios/route.ts:30` | DEFEITO | 11 |
| H-026 | Quebra de tendência rotulada "fora da faixa" (crítico) sem ação de confirmar; meta congela | Dados/Peso | H9 | `data-quality-engine.ts:57`; `nutrition-target-stability.ts:141`; `dados/page.tsx:111,119` | INEX | 11, 16 |
| H-027 | Confirmar conflito na Central grava em `athlete_measurements`, que Início, Evolução, Nutrição e Perfil não leem | Dados | H4, H1 | `measurements/confirm/route.ts:37`; `body-state/route.ts:22-28`; `dashboard/page.tsx:112-116` | DEFEITO | 11 |
| H-028 | No mesmo dia a bioimpedância sempre vence o manual (datas sem hora) | Peso | H3 | `measurement-resolver.ts:113-116`; `metric-catalog.ts:48`; `canonical-body-state.ts:78-79` | DEFEITO (desenho) | 11 |
| H-029 | Metas de macros divergentes: aba Coach IA usa `computeNutritionTargets` sem a meta confirmada e peso padrão 80 kg | Nutrição | H4 | `api/nutrition-coach/route.ts:50-56`; `autopilot/route.ts:207-209` | DEFEITO | 14 |
| H-030 | Nova meta calculada "aguarda sua confirmação" sem botão (AutopilotCard não renderizado na Nutrição) | Nutrição | H3, H1 | `autopilot-card.tsx:155-167`; `nutrition-autopilot.ts:500` | INEX | 14 |
| H-031 | Nutrição e Calendário fora da barra inferior; card "Nutrição hoje" do Início não é link | Navegação | H7 | `bottom-nav.tsx:11-16`; `dashboard/page.tsx:235` | ACHAR | 09 |
| H-032 | Refeição sempre hoje/agora: sem registro retroativo | Nutrição | H3, H5 | `meal-logger.tsx:362-363` | INEX | 14 |
| H-033 | Roteador multiagente e especialistas de apoio nunca atuam vindos do chat (`agentHint` sempre preenchido) | Coach | H4 | `ia/page.tsx:187`; `ai-coach/route.ts:39,66` | DEFEITO | 17 |
| H-034 | Mensagens de infraestrutura ao atleta: "Configure ANTHROPIC_API_KEY no Vercel", "Sem créditos Anthropic", "API key not configured", "aplique PROPOSAL_multisport_phase5_strava.sql", `{"error":"Unauthorized"}`, "User denied Geolocation" | Vários | H9, H2 | `ai-coach/route.ts:284-286`; `analyze-meal/route.ts:39,71`; `strava/sync/route.ts:38`; `planned-activities/route.ts:14`; `strava/connect/route.ts:11-12`; `location/index.ts:130` | INFRA | 19 |
| H-035 | "É a mesma?" em ocorrência virtual de série sempre falha ("Ocorrência sem id"); "São diferentes" não persiste | Calendário | H5 | `activity-sheets.tsx:315-322` | DEFEITO | 13 |
| H-036 | Strava inacessível na web ou sem Health Connect (o modal fecha antes de mostrar o bloco) | Cardio | H7 | `cardio/page.tsx:271-273, 1263` | DEFEITO | 15 |
| H-037 | Registro manual no Cardio sem data nem hora (não registra treino passado) | Cardio | H3 | `cardio/page.tsx:414-430` | INEX | 15 |
| H-038 | Sync do relógio em segundo plano sem feedback; estado do dispositivo só em `/app/debug/health` | Wearables | H1 | `wearable-auto-sync.tsx:24-32`; `cardio/page.tsx:251-258` | FEEDBACK | 15 |
| H-039 | "Descartar" e "Parar" corrida sem confirmação | Cardio | H5 | `running-tracker.tsx:550, 853, 758` | FEEDBACK | 15 |
| H-040 | Sem peso registrado a anamnese trava em 75 % e o Perfil não deixa digitar o peso; gate de 80 % sem listar o que falta | Perfil | H6, H9 | migration `20261201_v10_profile_completion_row.sql:19-23`; `perfil/page.tsx:533-543` | DEFEITO | 18 |
| H-041 | Perfil diz que abaixo de 80 % "as recomendações são menos precisas", mas o gerador bloqueia (412) | Perfil | H4, H2 | `perfil/page.tsx:436` vs `api/generate-workout/route.ts:142-147` | DEFEITO (texto) | 18 |
| H-042 | Exclusão de conta: com 500/401/207 a UI mostra erro e mesmo assim desloga e manda à tela inicial | Conta | H1, H5 | `perfil/page.tsx:374-389`; `api/delete-account/route.ts:88-93` | DEFEITO | 18 |
| H-043 | "Sugerir desafios" desativa os ativos antes de chamar a IA; se falhar, perdem-se | Comunidade | H5 | `api/generate-challenges/route.ts:40-42,104`; `desafios/page.tsx:211-213` | DEFEITO | 18 |
| H-044 | Offline ou sem sessão: `if (!user) return` antes de `setLoading(false)` → skeleton infinito (ranking, equipes, desafios, conquistas, feed, condições) | Comunidade/Saúde | H1, H9 | `ranking:42`; `equipes:47`; `desafios:64`; `conquistas:50`; `feed:100`; `condicoes:66-70` | FEEDBACK | 18 |
| H-045 | Upload de laudo inacessível por teclado (`className="hidden"`); valor não reseta | Saúde | A11y, H7 | `condicoes/page.tsx:147-150` | DEFEITO | 20 |
| H-046 | Desconforto no treino: cada toque em severidade/região insere uma linha nova; erro descartado em silêncio, fora da fila | Execução | H5 | `executar/page.tsx:152-160, 1089, 1093` | DEFEITO | 12 |
| H-047 | Fila offline global, sem escopo de usuário; RLS tratado como retry → pendentes eternos após trocar de conta | Offline | H1 | `lib/offline-queue.ts:9, 83-88, 131` | DEFEITO | 18 |
| H-048 | Confirmações destrutivas com `window.confirm` nativo em 11 lugares; "Desfazer" só no cardio | Vários | H5, H3, H4 | `cardio:1035`; `condicoes:79,127`; `equipes:131`; `evolucao:465`; `ia:278`; `executar:263,998,1347`; `medical-exams:43,66` | INEX (padrão) | 19 |
| H-049 | `/app/debug/health` acessível a qualquer usuário logado, sem link, expõe AthleteState e diagnósticos | Sistema | H5 | `debug/health/page.tsx:1-14` | DEFEITO | 15, 18 |
| H-050b | Meta de calorias não pode ser editada, pausada nem removida em nenhuma tela; o Coach não tem ação de meta (só `set_goal`) e responde sem mudar nada; card "Decisão nutricional" mostra "Déficit forte" com 0 kcal registradas e badge "Dados insuficientes" (feedback real de 2026-12-08: "Como eu apago esse trem?" / "Ele não muda") | Nutrição/Coach | H3, H1, H2 | sem campo `calorie_target` na UI; `workout-action-types.ts:2-31`; `agents.ts:66-76`; `apply-action/route.ts:13-20` sem chamador; `nutrition-decision-card.tsx:19-29,49` | INEX/FEEDBACK | 14, 17 |
| H-050 | Definição errada de RIR na tela ("Repetições em Recâmara") e "RIR 2" fixo no subtítulo | Execução | H2, H4 | `executar/page.tsx:945, 1188 vs 1289` | JARGÃO/DEFEITO | 12 |

## 4. P2

| ID | Achado | Módulo | Heur. | Evidência | Destino |
|---|---|---|---|---|---|
| H-051 | "Aplicar próxima ação com o Coach" envia o prompt sozinho; o rótulo promete aplicar | Início | H3 | `athlete-central.tsx:131-134`; `ia/page.tsx:137-142` | 10 |
| H-052 | Mesmo rótulo "Ver plano" com destinos diferentes (lista × detalhe) | Início | H4 | `dashboard/page.tsx:205` vs `:299` | 10 |
| H-053 | CTA "Iniciar treino" duplicado (cabeçalho e card) | Início | H8 | `dashboard/page.tsx:203`; `workout-today-card.tsx:147` | 10 |
| H-054 | Duplo colapso do painel de 3 camadas; botão sem `aria-expanded` | Início | H8, A11y | `dashboard/page.tsx:332-338`; `three-layer-panel.tsx:32,82` | 10 |
| H-055 | Drawer fechado com `aria-hidden` mas links focáveis; sem focus trap; `<nav>` sem `aria-label` | Shell | A11y | `mobile-drawer.tsx:66-75, 93, 116` | 20 |
| H-056 | Header do celular sempre "Coach EDN"; sem título por tela nem breadcrumbs | Shell | H1, H6 | `header.tsx:33`; `mobile-nav.tsx:27` | 09 |
| H-057 | `orange-*`/`lime-*` remapeados para Volt: avisos ("Working −N%", "Carga −N%") na cor do CTA; hex fixos fora dos tokens | DS | H4 | `tailwind.config.ts:145-157`; `athlete-central.tsx:24,91,142,145` | 19 |
| H-058 | Nutrição declara `loading` e nunca mostra; Perfil sem loading (formulário vazio); Dados só "Carregando…" | Vários | H1 | `nutricao/page.tsx:98,221`; `perfil/page.tsx:176-200`; `dados/page.tsx:91` | 19 |
| H-059 | Alvos de toque < 44 px: sino (~36), avatar (32), logout (~30), refresh do Briefing (~34), "Ver plano"/"Ver todas" (32), Button `sm` (32), lixeiras, "ver original", OTA "Depois"/X | Vários | A11y | ver 20 §3 | 20 |
| H-060 | 238 ocorrências de `text-[10px]` e 1 de `text-[9px]` (mínimo APEX: 12 px) | DS | A11y | busca global | 19, 20 |
| H-061 | "Salvar no plano" grava `target_rir` do RIR relatado e não grava a técnica | Execução | H1, H5 | `executar/page.tsx:171, 622` | 12 |
| H-062 | Técnica (rest-pause/drop set) só por toque longo | Execução | H6, H10 | `executar/page.tsx:1338-1340` | 12 |
| H-063 | "Última vez: 40 kg × 10" não aparece para exercícios com carga (`prevLoads` carregado, não exibido) | Execução | H6 | `executar/page.tsx:375-391, 1215-1233` | 12 |
| H-064 | Sem substituir exercício durante a execução | Execução | H7 | ausente | 12 |
| H-065 | Prévia da IA não editável (aceitar tudo ou cancelar) | Treinos | H3 | `treinos/[id]/page.tsx:716-764` | 12 |
| H-066 | Diálogo de excluir plano diz "todos os seus treinos serão removidos", mas sessões são mantidas | Treinos | H2 | `[id]:611`; `schema.sql:150-151` | 12 |
| H-067 | Sem desfazer em treinos (o cardio tem) | Treinos | H4, H3 | `cardio/page.tsx:160` vs `[id]:213,220` | 12 |
| H-068 | Mídia de exercício: 0 animações, licença 0 %, 35/134 sem vídeo | Exercícios | H10 | `docs/apex-v14/07:13-43` | 12 |
| H-069 | Arrastar para reagendar só com mouse (drag HTML5) | Calendário | H7 | `calendario/page.tsx:361-369, 522, 534` | 13 |
| H-070 | Toda `cardio_sessions` aparece como "Cardio feito" em laranja (luta, funcional, natação) | Calendário | H4 | `calendario/page.tsx:213-219, 465, 488` | 13 |
| H-071 | Mesmo cardio realizado aparece duas vezes no painel do dia | Calendário | H8 | `calendario/page.tsx:344, 604-616` | 13 |
| H-072 | Dois formulários manuais com catálogos diferentes (13 rótulos × 78 modalidades) | Cardio/Calendário | H4 | `cardio/page.tsx:129` vs `activity-sheets.tsx:16` | 13, 15 |
| H-073 | Flexibilidade "Pode mudar de hora" vira "Fixa" sem aviso; local e objetivo perdidos em série | Calendário | H1 | `activity-sheets.tsx:189, 193-196` | 13 |
| H-074 | km de bike e natação entram na meta de corrida; pace ignora Esteira e Trilha | Cardio | H2 | `cardio/page.tsx:463, 467, 518` | 15 |
| H-075 | "Possível duplicidade a revisar" sem tela para revisar | Cardio | H1 | `strava/sync/route.ts:76`; `cardio/page.tsx:240` | 15 |
| H-076 | Bloco "Corrida não finalizada" é código morto; calorias do resumo ≠ salvas | Cardio | H4 | `running-tracker.tsx:106, 733-742, 620, 784 vs 528-530` | 15 |
| H-077 | Calendário e Cardio em "Mais"; painel do dia abaixo da grade sem rolar até ele | Calendário | H7 | layout | 09, 13 |
| H-078 | "Marcar como feita" sem informar duração/RPE reais (a API aceita) | Calendário | H3 | `calendario/page.tsx:583`; `route.ts:93` | 13 |
| H-079 | Itens offline não aparecem nas listas; reconciliação não roda no flush | Offline | H1 | `offline-queue-flusher.tsx` | 18 |
| H-080 | Cartões de ação do Coach somem ao reabrir conversa; o texto salvo diz "aguarda sua confirmação" | Coach | H1, H6 | `ia/page.tsx:257`; `ai-coach/route.ts:254, 266` | 17 |
| H-081 | Prompt do Coach diz "O app aplica e confirma com ✅ Aplicado no app", contradizendo o portão | Coach | H4 | `agents.ts:94` | 17 |
| H-082 | Coach não atualiza peso nem kcal/macros (só `set_goal`) | Coach | H7 | `workout-action-types.ts:2-31` | 17 |
| H-083 | Botão "Texto" acima do campo; Enter não envia | Nutrição | H4, H7 | `meal-logger.tsx:500, 504` | 14 |
| H-084 | Trocar unidade mantém o número (150 g → 150 un); quantidade vazia vira 0 | Nutrição | H5 | `meal-logger.tsx:553-556` | 14 |
| H-085 | Sem fração consumida para foto/texto ("comi metade") | Nutrição | H7 | `meal-logger.tsx:568` | 14 |
| H-086 | Total da revisão some com item a 0 kcal; Confirmar desabilitado sem explicar | Nutrição | H1, H9 | `meal-logger.tsx:428, 590` | 14 |
| H-087 | Tipo de refeição padrão sempre "Almoço" | Nutrição | H5 | `meal-logger.tsx:57` | 14 |
| H-088 | Edição pós-registro só quantidade; histórico 7 dias só leitura; sem desfazer exclusão | Nutrição | H3 | `today-meals.tsx:32-55` | 14 |
| H-089 | Estado vazio manda tocar "+ Refeição", que não existe (modal morto) | Nutrição | H4, H6 | `nutricao/page.tsx:887, 1169-1220` | 14 |
| H-090 | Aba padrão "Coach IA" vazia exige clicar "Analisar…"; a análise traz "Ação" sem botão | Nutrição | H7 | `nutricao/page.tsx:127, 707-743` | 14 |
| H-091 | NBA "Proteína abaixo da meta" dispara de manhã sem refeições; `cardioPlannedToday` fixo em false; `trainedToday` em UTC | Início | H1 | `athlete-360/route.ts:433-446` | 10 |
| H-092 | Briefing em fallback contradiz o motor de deload (50 % × ~40 %/−12 %); `/api/apply-action` grava 50 % fixo | Coach | H4 | `daily-briefing/route.ts:86`; `apply-action/route.ts:63-71` | 17 |
| H-093 | `add_cardio_goal` responde sucesso sem gravar | Coach | H1 | `apply-action/route.ts:76-81` | 17 |
| H-094 | `dangerouslySetInnerHTML` com texto de IA (segurança, não UX) | Início/Coach | — | `daily-briefing-panel.tsx:99,106,135`; `ia/page.tsx:335-336` | 17 |
| H-095 | Projeções mostram taxa ×2 rotulada "kg/semana"; Twin chama massa muscular de `leanKg`; delta do peso da bio calculado de `body_measurements` | Evolução | H2 | `evolucao/page.tsx:165,190,260,548,610`; `twin-scenarios/route.ts:32` | 16 |
| H-096 | `current-snapshot` e `athlete-context` usam `weight_kg` sem selecionar; cache de 30 min do athlete-state nunca invalidado; realtime não assina `body_measurements` | Peso | H1 | `current-snapshot:24,29`; `athlete-context:255,386`; `athlete-state:9`; `realtime-sync:17-21` | 11 |
| H-097 | `/app/atualizacoes` na web oferece "Baixar e instalar" e termina em erro; item no nav da web | Sistema | H4, H5 | `update-manager.tsx:70,95`; `nav-config.ts:39` | 09, 18 |
| H-098 | Toggles "Desafio perto do prazo" e "Subiu de nível" não consumidos | Conta | H2 | `perfil/page.tsx:740-741` | 18 |
| H-099 | Permissões do 1º uso pedidas todas de uma vez; "Agora não" permanente | Android | H3, H10 | `first-launch-permissions.tsx:30,57-60,71` | 18 |
| H-100 | Modal de condição sem role/Esc/voltar/focus trap; sem editar; erros crus do Postgres | Saúde | H3, H9 | `condicoes/page.tsx:214-219,110`; `api/physical-conditions/route.ts:44` | 18 |
| H-101 | Execução não avisa sobre exercício restrito quando o plano já existe | Execução | H5 | `treinos/[id]/page.tsx:265-280`; ausente em `executar` | 12 |
| H-102 | ActiveSessionBar com `aria-live` atualizado a cada 1 s | Shell | A11y | `active-session-bar.tsx:39-43,53-54` | 20 |
| H-103 | Dashboard: bioimpedância buscada 2×; perfil rebuscado; streak só sobre 20 sessões | Início | H7 | `dashboard/page.tsx:55-169` | 10 |
| H-104 | Ranking chama `refresh_leaderboards_now` a cada visita; XP de desafio concedido no cliente; equipes sem loading/pública-privada/dono | Comunidade | H5, H7 | `ranking:47`; `desafios:147-163`; `equipes:91-152` | 18 |
| H-105 | SW pré-cacheia HTML autenticado e não limpa no logout | Sistema | privacidade | `public/sw.js:3-10,45-54,76-86` | 18 |
| H-106 | Cadastro com confirmação de e-mail ligada volta ao login sem mensagem | Acesso | H1 | `register/page.tsx:51` | 18 |
| H-107 | Importação de ficha fixa objetivo "hypertrophy" e descanso 90 s | Treinos | H2 | `importar/page.tsx:68,73` | 12 |
| H-108 | Toast no canto superior direito cobre o cabeçalho no celular | Shell | estética | `app/layout.tsx:80` | 19 |

## 5. P3 (resumo por tipo)

| Tipo | Itens | Evidência |
|---|---|---|
| Texto sem acento | "Eliptico", "Natacao", "Prescricao", "Previsao", "Plato Detectado", "Superavit/Deficit", "Hidratacao", "Proteina", "Tendencia", "Erro ao salvar sessao", "Erro ao gerar relatorio", MUSCLE_PT "Biceps/Gluteos" | `cardio:129`; `nutricao:769-1125`; `executar:108-111,804`; `evolucao:570` |
| Ids crus em inglês | músculo "chest" no histórico; famílias "strength/combat"; prioridade "mandatory/flexible"; `plan.phase`; `confidence low/medium/high`; "Importado do Manual via manual"; "Tipo original: EXERCISE_TYPE_xx" | `historico:269`; `calendario:504,573,574`; `cardio-intelligence-cards:64,103`; `activity-fingerprint:60-61`; `cardio:1321` |
| Código morto | `athlete-intelligence-panel.tsx` (inclui `EdnScore360`, `ProactiveBriefing`), `wearable-metrics-card.tsx`, `canonical-body-card.tsx`, `wearable-auto-sync.tsx` (órfão), `ui/card|tooltip|scroll-area`, card "V3" do plano, modal "+ Refeição", `auditTrack`, `generate-cardio-plan` sem chamador, `/api/nutrition/log-meal`, `/api/nutrition-diagnosis`, React Query (0 usos), framer-motion (0 usos), `fetch('/api/decisions/evaluate')` ignorado | relatórios A/B/E |
| Resquícios de marca | `glow-blue`, `gradient-card`, `pulseRing` com `rgba(212,133,58)`; `.section-label` #546E7A | `tailwind.config.ts:355-376`; `globals.css` |
| Navegação | "Atualizações" no menu web; ☰ e "Mais" abrem o mesmo menu; `<a href>` em vez de `<Link>` (recarga total); ActiveSessionBar `left-[15rem]` com trilho de 76 px | `nav-config:39`; `header:21`; `athlete-central:103,130,169`; `active-session-bar:56` |
| Dados | `body_measurements.date` em UTC; chave da fila errada no debug (`edn_offline_queue` × `_v1`); rascunhos `slice(-5)` silencioso; relatório semanal devolve zeros no catch; Perfil baixa `exercises` inteira; Recharts estático no ranking | `evolucao:382`; `debug/health:55`; `meal-drafts:11-19`; `generate-weekly-report:220-226`; `perfil:186`; `ranking:9` |
| A11y menor | toggles de senha sem aria-label; labels sem `htmlFor`; modal de reset sem role; severidade de desconforto sem `aria-pressed`; medalhas bloqueadas 3,9:1; slider de RPE "—" com barra em 5 | `login:112-177`; `register:129-161`; `reset-password:134-152`; `executar:1089`; `conquistas:124`; `cardio:1419-1423` |
| Favoritos | em localStorage, separados do 👍/👎 (`exercise_preferences`) | `exercicios:44-55` |
| Timer | sem pausar; só 3 motivos; doc ADAPTIVE_REST_ENGINE desatualizado | `rest-timer.tsx:160-183`; `docs/ADAPTIVE_REST_ENGINE.md:26` |

## 6. Leitura por heurística

| Heurística | P0–P1 | Padrão dominante |
|---|---|---|
| H1 Visibilidade do status | 16 | Silêncio: sem loading/erro, sync invisível, toasts que afirmam o que não aconteceu |
| H5 Prevenção de erros | 12 | Destrutivo sem padrão; "Substituir" por padrão; desativar antes de gerar |
| H3 Controle e liberdade | 10 | Sem editar, sem excluir sessão, sem desfazer, sem data retroativa |
| H4 Consistência | 10 | Várias verdades: peso, "hoje", metas, dois formulários |
| H2 Correspondência com o mundo real | 8 | Jargão de motor; definição errada de RIR; rótulos que não entregam |
| H7 Flexibilidade e eficiência | 7 | Funções a 2 toques dentro de "Mais"; só pelo chat |
| H9 Recuperação de erros | 6 | Mensagens de infraestrutura; quebra de tendência sem saída |
| H6, H8, H10 | 6 | Ícones sem rótulo; 6 próximas ações; tooltip não usado |

## 7. O que está bom e deve ser preservado

- Portão de confirmação do Coach com dupla confirmação para ações destrutivas (`coach-action-preview.ts:37-75`; `action-proposals.tsx`).
- Revisão de refeição com faixa, fonte, perguntas e ingredientes ocultos; rascunhos offline; multi-foto (NV3).
- Timer de descanso adaptativo com motivos legíveis (`adaptive-rest-engine.ts:162-285`).
- Recorrência com prévia das próximas datas e aviso "Nada é criado em massa" (`activity-sheets.tsx:247-251`).
- Escopo de edição com consequência escrita (`activity-sheets.tsx:266-270`).
- Importação de bioimpedância com campos incertos em amarelo e "Revisei…" obrigatório.
- Lixeira do cardio com restaurar; toast "Desfazer" no cardio.
- Fila offline visível com recusados e "Tentar enviar de novo".
- Foco visível, reduced-motion, zoom liberado, tokens com contraste medido, barra inferior com 56 px.
- Sidebar agrupada por domínio e trilho de ícones (APEX ondas 2–4).
