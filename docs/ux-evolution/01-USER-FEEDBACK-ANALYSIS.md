# 01 — Análise do feedback dos usuários

**Método.** Cada frase recebida foi tratada como evidência qualitativa, não como pedido de funcionalidade. Para cada uma: o que a pessoa provavelmente tentou fazer, onde o app falhou, qual é a causa no código (com arquivo:linha em `main@dd873e5`) e que tipo de problema é. A classificação de causa usa cinco rótulos: **inexistente** (a função não existe), **difícil de achar** (existe, mas escondida), **excesso de etapas**, **sem feedback** (a ação acontece sem o app mostrar), **defeito** (comportamento errado) e **linguagem técnica**.

## 1. Frases recebidas e diagnóstico

### 1.1 "Não tô sabendo"

| Campo | Diagnóstico |
|---|---|
| O que a pessoa tenta | Descobrir o que fazer ao abrir o app. |
| Onde falha | O Início mostra até 6 "próximas ações" concorrentes (NBA, limitador, AOS, briefing, "Seu momento", prescrições do painel de 3 camadas) e 5 pontuações diferentes (EDN 360/100, pts na liga, Prontidão/100, Qualidade dos dados %, % confiança). Sem hierarquia, nenhuma delas é "a" ação. |
| Evidência | `src/components/dashboard/athlete-central.tsx:91-164`, `daily-briefing-panel.tsx:78,133-136`, `three-layer-panel.tsx:53,122-131`. |
| Causa | Vários motores exibidos em paralelo sem curadoria de superfície. |
| Tipo | **Excesso de informação + linguagem técnica** ("AOS", "Working −N%", "RIR ≥", "Camada 1/2/3", "Dados → Interpretação → Prescrição"). |
| Heurística violada | #8 Estética e design minimalista; #2 Correspondência com o mundo real. |

### 1.2 "Muito difícil de mexer"

| Campo | Diagnóstico |
|---|---|
| O que a pessoa tenta | Fazer uma alteração simples: mudar reps, trocar um exercício, registrar peso, achar Nutrição ou Calendário. |
| Onde falha | **Editar um exercício salvo não existe**: séries, reps, descanso, ordem e notas são somente leitura na tela do plano. O caminho real para "mudar reps" é excluir e recriar o exercício: 9 etapas, e ele volta no fim da lista. Trocar exercício só pelo chat do Coach. Nutrição e Calendário ficam a 2 toques dentro de "Mais". |
| Evidência | `src/app/app/treinos/[id]/page.tsx:486-533` (card só leitura + lixeira); nenhum `update` em `workout_exercises` na tela; `nav-config.ts:15,23` vs `bottom-nav.tsx:11-16`. |
| Causa | Edição inline **inexistente**; navegação com Nutrição/Calendário fora da barra inferior. |
| Tipo | **Inexistente + excesso de etapas + difícil de achar.** |
| Heurística | #3 Controle e liberdade; #7 Flexibilidade e eficiência. |

### 1.3 "Não é nada dinâmico"

| Campo | Diagnóstico |
|---|---|
| O que a pessoa tenta | Ver o app reagir ao que acaba de fazer. |
| Onde falha | Salvar peso em Medidas ou Nutrição não recalcula metas nem atualiza o cabeçalho da Evolução. Cards do Início falham em silêncio (`.catch(() => {}) → return null`), sem skeleton, com layout shift. O "Aplicar" da progressão automática só mostra um toast e não grava nada. O botão "Texto" da refeição fica acima do campo e Enter não envia. "Reagendar → Toda a série" responde "Reagendada." e não muda nada. |
| Evidência | `evolucao/page.tsx:379-397` vs `:513-528`; `athlete-central.tsx:46,75`; `auto-progression-banner.tsx:102-114`; `meal-logger.tsx:500,504`; `api/planned-activities/route.ts:144-156`. |
| Causa | Ações sem efeito visível, estados de carregamento ausentes, feedback falso. |
| Tipo | **Sem feedback + defeito.** |
| Heurística | #1 Visibilidade do status do sistema. |

### 1.4 "Dificuldade para editar e excluir treinos"

| Campo | Diagnóstico |
|---|---|
| O que a pessoa tenta | Ajustar o plano ou apagar algo errado. |
| Onde falha | "Editar plano" leva a uma tela que **não edita** nenhum campo. Excluir plano é um ícone sem rótulo nem `aria-label` ao lado de "Montar com Coach EDN". Remover exercício é um ícone de 3,5 unidades, sem confirmação, sem desfazer e sem tratar erro. **Excluir sessão realizada não existe** em lugar nenhum. "Confirmar e adicionar" da IA apaga todos os exercícios de todos os dias porque "Substituir" vem marcado por padrão. No Cardio, o lixo do Histórico só marca a atividade; o modal de confirmação só aparece dentro do detalhe. |
| Evidência | `treinos/page.tsx:373`; `[id]/page.tsx:448-450, 509-511, 211-214, 106, 707-714`; nenhum `.delete()` em `workout_sessions` no `src`; `cardio/page.tsx:995` vs `:557-575`. |
| Causa | Rotulagem enganosa, ações destrutivas sem padrão, exclusão de sessão inexistente, defeito no Cardio. |
| Tipo | **Inexistente + difícil de achar + defeito.** |
| Heurística | #2, #3, #5 Prevenção de erros, #6 Reconhecer em vez de lembrar. |

### 1.5 "Tem que fazer a bioimpedância de novo pra mexer nele"

| Campo | Diagnóstico |
|---|---|
| O que a pessoa tenta | Atualizar o peso. |
| Onde falha | O único rótulo "Atualizar peso" (Perfil) é um link para `/app/evolucao`, que abre na aba **Bioimpedância**, cujo botão "Registrar" abre **"Registrar Bioimpedância"** (11 campos). Os dois caminhos de peso simples (Medidas na Evolução, "Registrar Peso de Hoje" na Nutrição) estão a 4–5 toques, em abas secundárias, e **não recalculam a nutrição**. Só a bioimpedância recalcula. A pessoa conclui, corretamente pela experiência, que o peso "só mexe" pela bioimpedância. |
| Evidência | `perfil/page.tsx:540-542`; `evolucao/page.tsx:301, 601, 513-528`; `nutricao/page.tsx:127, 252-271, 976`. |
| Causa | Descoberta (rota errada) + regra oculta (só bio recalcula). |
| Tipo | **Difícil de achar + excesso de etapas + sem feedback.** Detalhe completo no `11`. |
| Heurística | #2 Correspondência; #5 Prevenção de erros. |

### 1.6 "O app mostra 89 kg, mas eu peso 85 kg"

| Campo | Diagnóstico |
|---|---|
| O que a pessoa vê | Peso antigo em várias telas depois de registrar o novo. |
| Onde falha | O cabeçalho da Evolução dá precedência à bioimpedância **sem comparar datas** e nem lê `body_weight_logs` (onde a Nutrição grava). O card "Composição corporal" do Início mostra sempre a última bio, sem data. No mesmo dia, a bio vence o manual em todos os resolvedores. A TMB da bio não tem prazo de validade, então as calorias quase não mudam. Uma diferença de 4 kg em poucos dias dispara "quebra de tendência", que congela a meta e aparece na Central de Dados como "fora da faixa esperada", crítico, **sem botão para confirmar**. |
| Evidência | `evolucao/page.tsx:610, 365-371, 538-544`; `dashboard/page.tsx:251-260`; `measurement-resolver.ts:113-116`; `nutrition-autopilot.ts:166-169`; `trend-break.ts:32,53`; `data-quality-engine.ts:57`; `dados/page.tsx:119`. |
| Causa | Precedência fixa da bio (defeito), quatro séries de peso diferentes na mesma área, cache descartado como causa (TTL 30 s, dashboard `force-dynamic`). |
| Tipo | **Defeito + sem feedback.** Detalhe completo no `11`. |
| Heurística | #4 Consistência; #1 Visibilidade. |

### 1.7 "Como eu apago esse trem? Esses 1900 — metas de calorias" → "Ele não muda. Ele só faz lá mesmo" (conversa de 2026-12-08, 14:06–14:14)

| Campo | Diagnóstico |
|---|---|
| O que a pessoa tenta | Remover ou mudar a meta de 1.964 kcal mostrada no card "Hoje" da Nutrição. Orientada a "pedir ao Coach para alterar", relata que o Coach "não muda, só faz lá mesmo" (responde, mas nada muda na tela). |
| Onde falha | (a) **Não existe edição manual de kcal ou macros** em nenhuma tela (nenhum campo `calorie_target` na UI). (b) O Coach **não tem ação para meta calórica**: o portão de ações aceita só `set_goal` para nutrição; os tipos legados `set_calorie_target`/`update_protein_target` existem em `/api/apply-action`, mas o chat não os chama. (c) A nova meta calculada pelo motor fica em `pendingTargets` e o único botão que a aplica (`AutopilotCard`) não é renderizado na Nutrição. (d) O card "Decisão nutricional" mostra "Déficit forte" com **0 kcal registradas** e badge "Dados insuficientes": sinal contraditório que reforça a sensação de que o número é arbitrário. |
| Evidência | `src/lib/edn/workout-action-types.ts:2-31` (sem tipo de meta); `src/lib/ai-coach/agents.ts:66-76` (`set_goal` só muda objetivo); `src/app/api/apply-action/route.ts:13-20` (rota legada sem chamador no chat); `src/components/edn/autopilot-card.tsx:155-167` só em `cardio/page.tsx:1139`; `src/lib/edn/nutrition-autopilot.ts:500` ("aguarda sua confirmação" sem botão); `nutrition-decision-card.tsx:19-29,49` (déficit com zero registro). Print: card "Hoje 0 / 1.964 kcal" + "Decisão nutricional · Dados insuficientes · Balanço calórico: Déficit forte". |
| Causa | Edição **inexistente** na UI; ação do Coach **inexistente**; confirmação da meta **sem feedback**; decisão exibida com dados insuficientes. |
| Tipo | **Inexistente + sem feedback + defeito de apresentação.** |
| Heurística | #3 Controle e liberdade; #1 Visibilidade; #2 Correspondência (a meta aparece como um número imposto). |
| Proposta | Na Nutrição: meta com "ajustar" (editar kcal/proteína com faixa segura sugerida pelo motor e aviso quando sair dela), "usar a meta calculada" e "pausar meta" (esconde o alvo sem apagar dados); banner "Nova meta calculada → Aplicar/Manter". No Coach: ações `set_calorie_target` e `set_protein_target` pelo portão de confirmação, com prévia "1.964 → 2.200 kcal". Decisão nutricional só com dados mínimos; antes disso, estado "Registre 3 dias de refeições para o diagnóstico", sem "déficit". Detalhe em `14` e `17`. **Mudança funcional: exige aprovação** (novo tipo de ação e escrita em `profiles.calorie_target`). |

## 2. Padrões que atravessam o feedback

| Padrão | Onde aparece | Frases que explica |
|---|---|---|
| **Promessa sem entrega** | "Editar plano" não edita; "Aplicar" não aplica; "Reagendada." sem reagendar; "Atualizar peso" abre bioimpedância; "+ Refeição" citado em estado vazio mas o botão não existe. | difícil de mexer, não é dinâmico, bioimpedância de novo |
| **Operações básicas inexistentes** | Editar exercício, excluir sessão, renomear plano/dia, reordenar, duplicar, editar ocorrência agendada, favoritos/recentes na refeição, data retroativa de refeição ou cardio. | difícil de mexer, editar/excluir |
| **Ações destrutivas sem padrão** | 11 `window.confirm` nativos, ícones sem rótulo, exclusão de exercício sem confirmação, "Substituir" marcado por padrão, "Descartar corrida" sem confirmação, "Desfazer" só no cardio. | editar/excluir |
| **Várias verdades para o mesmo dado** | Peso: 5 tabelas, 4 séries diferentes; "treino de hoje" calculado com dois fusos; metas de macros em 3 lugares com fórmulas distintas; 2 formulários de registro manual de atividade com catálogos diferentes (13 vs 78). | 89 × 85, não tô sabendo |
| **Jargão** | RIR (com definição errada "Repetições em Recâmara"), AOS, Working, Top Set, Back-off, Feeder, ACWR, au, TDEE, TMB, MRV, Camada 1/2/3, FREQ=WEEKLY;BYDAY=TU, "Importado do Manual via manual", ids em inglês (chest, strength, mandatory). | não tô sabendo |
| **Infraestrutura vazando para a tela** | "aplique PROPOSAL_multisport_phase5_strava.sql", "Configure ANTHROPIC_API_KEY no Vercel", "Sem créditos Anthropic", "API key not configured", `{"error":"Unauthorized"}`, "User denied Geolocation". | não tô sabendo, não é dinâmico |
| **Silêncio do sistema** | Sync de relógio só em `console.info`; cards que somem em erro; `loading` declarado e nunca renderizado (Nutrição, Perfil); dashboard sem `loading.tsx`/`error.tsx`. | não é dinâmico |

## 3. Mapa frase → módulo → entregável

| Frase | Módulos | Onde está a proposta |
|---|---|---|
| Não tô sabendo | Início, navegação, linguagem | `08`, `09`, `10`, `19` (glossário) |
| Muito difícil de mexer | Treinos, navegação, peso | `09`, `11`, `12` |
| Não é nada dinâmico | Feedback global, estados, peso→nutrição | `10`, `11`, `19`, `14` |
| Editar/excluir treinos | Treinos, histórico, cardio | `12`, `15` |
| Bioimpedância de novo | Peso, perfil, evolução | `11`, `16`, `18` |
| 89 × 85 kg | Peso, dados, nutrição | `11`, `14`, `16` |
| Apagar/mudar meta de calorias; Coach não muda | Nutrição, Coach | `14`, `17` |

## 4. O que o feedback NÃO diz (e que a auditoria encontrou)

Itens sem frase de usuário mas com impacto direto nas mesmas jornadas: defeito do segundo registro de refeição (tela "✅ Refeição registrada" anterior fica presa, linhas novas ocultas: `meal-logger.tsx:421-430`), Strava inacessível na web (`cardio/page.tsx:271-273`), rota `/app/debug/health` acessível a qualquer usuário logado sem link, cartões de ação do Coach perdidos ao reabrir conversa (`ia/page.tsx:257`), roteador multiagente anulado pelo `agentHint` sempre preenchido (`ia/page.tsx:187`). Estão no `04` com severidade.

## 5. Limites desta análise

- Nenhum usuário foi entrevistado nesta etapa; as frases vieram transcritas pelo dono do produto. Perguntas de follow-up sugeridas estão no `25`.
- Nenhuma tela foi executada com login real; toda evidência é leitura de código. Achados marcados "confirmar em runtime" no `04` precisam de reprodução antes da correção.
