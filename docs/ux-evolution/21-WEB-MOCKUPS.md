# 21 — Mockups Web (desktop)

**Fonte das imagens:** `mockups/*-web.png`, capturadas do protótipo `23-CLICKABLE-PROTOTYPE.html` em viewport 1440 px de largura (altura ajustada ao conteúdo), modo Desktop. Abrir o protótipo com `#/<tela>?mode=desktop` reproduz cada captura.

**Limitação declarada.** Nenhuma captura do app atual em produção foi feita nesta sessão (não há login disponível ao agente). Os "antes" desta página são descritos a partir do código em `main@dd873e5`, com arquivo e linha; a comparação visual lado a lado fica para a etapa de implementação, quando houver ambiente de testes com conta de demonstração.

**O que é fixo em todas as telas Web**

```
┌──────────────┬──────────────────────────────────────────────────────────────┐
│ E Coach EDN  │ ‹  Título da tela                                   ✦   🔔  │
│ [+ Registrar]├──────────────────────────────────────────────────────────────┤
│ ⌕ Buscar ⌘K  │                                                              │
│ PRINCIPAL    │   conteúdo (máx. 1040 px)                                    │
│  Início      │                                                              │
│  Treinos     │                                                              │
│  Calendário  │                                                              │
│  Nutrição    │                                                              │
│ ACOMPANHAM.  │                                                              │
│  Evolução    │                                                              │
│  Cardio      │                                                              │
│  Histórico   │                                                              │
│  Condições   │                                                              │
│ INTELIGÊNCIA │                                                              │
│  Coach EDN   │                                                              │
│  Central     │                                                              │
│ COMUNIDADE   │  Feed · Ranking · Equipes · Desafios · Conquistas            │
│ CONFIGURAÇÕES│  Perfil · Dispositivos e sincronização                       │
└──────────────┴──────────────────────────────────────────────────────────────┘
```

- Sidebar de 240 px, 5 grupos por contexto (substitui os 9 grupos de `src/components/layout/nav-config.ts:12-41`). "Atualizações" sai do menu Web (hoje aparece e diz "indisponível").
- "+ Registrar" no topo abre a central de ações rápidas (mesma folha do Android).
- Busca global (Ctrl+K) opcional: telas, exercícios, alimentos e ações em linguagem natural.
- Cabeçalho com título da tela (hoje o header móvel mostra sempre "Coach EDN", `header.tsx:33`), ícone do Coach (contextual) e sino com ação e rótulo acessível (hoje é um controle morto, `header.tsx:39-41`).
- Componentes do design system (`19`): Sidebar, TopBar, QuickActions, Card, StatCard, Button, Chip, Tag, BottomSheet/Dialog, Toast com Desfazer, EmptyState, LoadingSkeleton, ErrorState, OfflineBanner, Kebab menu, Stepper, Tabs, Details.

---

## J01 · Início orientado ao dia
`mockups/J01-inicio-web.png` · estados: `S01-inicio-vazio-web.png`, `S02-inicio-carregando-web.png`, `S03-inicio-erro-web.png`, `S04-inicio-offline-web.png`

```
┌ Hoje: Treino A · Peito e costas          Semana 3 de 4 ┐
│ 5 exercícios · ~55 min · última vez há 3 dias            │
│ [ Iniciar treino ]  [ Ver treino ]                       │
└──────────────────────────────────────────────────────────┘
┌ Sua próxima ação ─────────────────────────────────────────┐
│ Registrar seu peso de hoje  (57 dias)     [ Registrar ]   │
└───────────────────────────────────────────────────────────┘
┌ Peso 89,0 kg ┐┌ Nutrição 1420/2450 ┐┌ Sono 7h12 ┐┌ Cardio 9,4 km ┐
│ 12/10 · bio  ││ Proteína 98/170 g   ││ relógio   ││ 2 atividades  │
│ Atualizar ›  ││ Registrar refeição ›││ Evolução ›││ Ver cardio ›  │
└──────────────┘└─────────────────────┘└───────────┘└───────────────┘
┌ Sua semana  6● 7● [8] 9○ 10 11○ 12         Calendário › ┐
▸ Ver análise completa  (EDN 360, prontidão, camadas)
```

- **Objetivo:** responder "o que eu faço agora?" em uma olhada.
- **Antes (código):** `src/app/app/dashboard/page.tsx` com dois CTAs "Iniciar treino" (`:203` e `workout-today-card.tsx:147`) calculados com fusos diferentes, 4 StatsCards não clicáveis (`:232-237`), Central do Atleta com até 6 "próximas ações" e 5 pontuações (`athlete-central.tsx:88-164`), Briefing, Status, Composição corporal e dois `<details>`.
- **Depois:** um CTA, uma próxima ação com "Por que isso agora?", cards clicáveis com data e origem, análise avançada recolhida (nível 3).
- **Preservado:** EDN 360, prontidão, painel de 3 camadas, briefing (dentro de "Ver análise completa"), status de segurança (vira o aviso no topo quando houver condição ativa), primeiros passos (vira o estado vazio).
- **Estados:** vazio = boas-vindas com 2 ações; carregando = skeletons (hoje não há `loading.tsx`); erro = "Tentar de novo" (hoje cards somem em silêncio); offline = banner com última sincronização.

## J02 · Registrar peso em 3 interações
`mockups/J02-registrar-peso-web.png`

```
┌ Registrar peso ──────────────────────────────────────┐
│ Último: 89,0 kg em 12/10 (bioimpedância). Só o peso; │
│ a composição corporal continua a da bioimpedância.   │
│ ┌──────────────────────────────────────────────────┐ │
│ │                    85,0                          │ │
│ └──────────────────────────────────────────────────┘ │
│ Hoje, 14:18                          [Ajustar data]  │
│ ⚠ Diferença de 4,0 kg em relação ao último registro  │
│ [                 Salvar                           ] │
└──────────────────────────────────────────────────────┘
→ Toast "Peso registrado: 85,0 kg · hoje  [Desfazer]"
→ Folha "Peso registrado": Está correto? · Recalcular metas? [Ver nova meta]
```

- **Antes:** "Atualizar peso" no Perfil abre a Evolução na aba Bioimpedância e o botão "Registrar" abre 11 campos (`perfil/page.tsx:540-542`, `evolucao/page.tsx:301, 601`). Peso manual não recalcula nutrição (`11`).
- **Depois:** card Peso → campo único → Salvar. Confirmação de diferença grande e recálculo de metas com pré-visualização, nunca automático.
- **Preservado:** fluxo completo de bioimpedância (importar foto/PDF, revisar, confirmar), diálogo de Medidas, quebra de tendência (ganha botão de confirmar), autopilot com `pendingTargets`.

## J03 · Central de ações rápidas
`mockups/J03-acoes-rapidas-web.png`

Grade de 7 ações: Peso · Refeição · Atividade feita · Agendar atividade · Bioimpedância · Condição ou exame · Perguntar ao Coach. Cada uma reutiliza o fluxo existente (MealLogger, folha de atividade do calendário, bioimpedância, condições). **Antes:** não existe FAB nem central; cada registro exige navegar até a tela de origem (2–5 toques).

## J04 · Treinos (lista)
`mockups/J04-treinos-web.png`

Plano ativo com os dias como itens clicáveis, "semana de recuperação" no lugar de "deload", menu "⋯" do plano (Renomear, Duplicar, Importar ficha, Arquivar, Excluir), "Outros planos" recolhido. **Antes:** `treinos/page.tsx` com "Editar plano" (`:373`) que leva a uma tela sem edição, sem renomear/duplicar/arquivar, 2º plano nasce inativo. **Preservado:** criar plano, montar com Coach, importar ficha, ativar, bloqueio de perfil incompleto (com lista do que falta).

## J05 · Treino do dia com edição inline
`mockups/J05-treino-dia-edicao-inline-web.png`, `J05b-treino-dia-menu-web.png` · estados: `S05-treino-vazio-web.png`, `S06-treino-erro-web.png`, `S07-treino-offline-web.png`

```
┌ 1. Supino reto com barra                              ⋯ ┐
│ Peito                                                    │
│ Séries [−] 4 [+]   Repetições [8–12]   Descanso [−] 90 [+]│
└──────────────────────────────────────────────────────────┘
   ⋯ → Trocar exercício · Duplicar · Mover ↑ · Mover ↓ · Observação · Remover
[ + Adicionar exercício ]
▸ Progressão sugerida para este treino  [Aplicar no plano]
```

- **Antes:** `treinos/[id]/page.tsx:486-533` card somente leitura; mudar reps = excluir e recriar (9 etapas); lixeira de 3,5 sem rótulo nem confirmação (`:509-511`); "Aplicar" da progressão só mostra toast (`auto-progression-banner.tsx:102-114`).
- **Depois:** campos editáveis no lugar, salvos no plano com versão (`workout_plan_versions`), menu explícito, remoção com confirmação e desfazer.
- **Preservado:** validações de faixa (reps mín ≤ máx, séries ≥ 1), geração por IA com prévia, substituição pelo Coach, restrições de condições.

## J06 · Trocar exercício
`mockups/J06-trocar-exercicio-web.png`

Folha com busca e sugestões compatíveis (mesmo grupo e padrão), séries e reps mantidas. **Antes:** só pelo chat do Coach em linguagem natural (`lib/edn/workout-actions.ts:129-157`). **Preservado:** a ação `substitute_exercise` continua disponível pelo Coach; a folha usa a mesma lógica de compatibilidade.

## J07 · Execução e descanso
`mockups/J07-execucao-web.png`, `J07b-descanso-web.png`

```
‹ Exercício 1 de 5 ▓▓░░░░ ⏱ 12:40 ⏸
┌ Supino reto com barra · Da última vez: 60 × 10,10,9,8 ┐
▸ Como executar
┌ Série 2 de 4                      Sugestão: 60 kg × 10 ┐
│ Carga (kg) [−] 60 [+]      Repetições [−] 10 [+]         │
│ Quantas repetições você ainda conseguiria? 0 1 2 3 4+ ?  │
│ [               Concluir série                        ]  │
└──────────────────────────────────────────────────────────┘
Descanso: 1:30 · por quê? exercício pesado e sobrou 1 rep · −15 s · Pausar · +30 s · Pular
```

- **Antes:** `executar/page.tsx` com "RIR = Repetições em Recâmara" (`:945`, definição errada), "RIR 2" fixo (`:1188`), "Working −N%", "Top Set", técnica só por toque longo, `prevLoads` carregado e não exibido (`:375-391`), timer sem pausar (`rest-timer.tsx`).
- **Depois:** uma série por vez, histórico da última vez visível, pergunta em linguagem natural, descanso com motivo e pausa, trocar exercício durante a sessão.
- **Preservado:** motor de prescrição de carga, descanso adaptativo (motivos vêm de `adaptive-rest-engine.ts`), tipos de série e técnicas (acesso explícito além do toque longo), check-in de prontidão, salvar no plano, desfazer série, resumo e fila offline.

## J08 · Histórico com exclusão de sessão
`mockups/J08-historico-web.png`, `J08b-historico-menu-web.png`

Filtros por tipo, menu "⋯" por sessão (Ver detalhes, Repetir, Corrigir dados, Excluir sessão) com confirmação clara ("sai do histórico e das estatísticas; o plano não muda") e desfazer. **Antes:** `historico/page.tsx` só expande; nenhum `.delete()` em `workout_sessions` no `src`; músculo em inglês (`:269`).

## J09 · Calendário (Mês / Semana / Dia)
`mockups/J09-calendario-mes-web.png` · estado: `S12-calendario-vazio-web.png`

Cores por família de modalidade também nas atividades **feitas** (hoje tudo que vem de `cardio_sessions` aparece em laranja "Cardio feito", `calendario/page.tsx:213-219`), legenda, painel do dia com Registrar/Agendar e menu por item (Marcar como feita, Reagendar, Editar esta atividade, Cancelar com escopo). Visão Dia nova. **Preservado:** reconciliação "É a mesma?", arrastar para reagendar (Web), carga da semana (texto em linguagem natural no lugar de "au/ACWR").

## J10 · Agendar com recorrência
`mockups/J10-agendar-recorrencia-web.png`

Modalidade → dias da semana → hora → frase de confirmação "Funcional toda Ter e Qui às 19:00, a partir de 10/12, sem data de término" → Agendar. Opções avançadas recolhidas. **Antes:** 11–12 toques (`activity-sheets.tsx:146-257`), RRULE crua no Coach ("FREQ=WEEKLY;BYDAY=TU"), "Reagendar → Toda a série" não altera nada (`api/planned-activities/route.ts:144-156`). **Preservado:** RRULE, prioridade e flexibilidade, prévia das próximas datas, escopo só esta / esta e próximas / toda a série.

## J11 · Nutrição e registro de refeição
`mockups/J11-nutricao-web.png`, `J11b-registrar-refeicao-web.png` · estados: `S08-nutricao-vazio-web.png`, `S09-nutricao-carregando-web.png`, `S10-nutricao-erro-web.png`, `S11-nutricao-offline-web.png`

Card "Hoje" primeiro, CTA único, card "Nova meta calculada" com atual × nova e Aplicar / Manter (hoje o texto "aguarda sua confirmação" aparece sem botão, `nutrition-autopilot.ts:500`), refeições com menu, próxima ação, plano e análise recolhidos. Registro: tipo pré-selecionado pelo horário (hoje sempre "Almoço", `meal-logger.tsx:57`), Recentes e Favoritos na entrada, fração consumida para qualquer refeição (hoje só embalagem, `:568`), total sempre visível. **Preservado:** foto multi-ângulo, voz, texto, código de barras, receitas, perguntas e ingredientes ocultos, fontes TACO/TBCA/OFF com selo, rascunhos offline, consentimento de foto.

## J12 · Cardio multimodal e Dispositivos
`mockups/J12-cardio-web.png`, `J12b-dispositivos-web.png`

KPIs por modalidade (hoje "Corrida excluída", "Lendo corridas…" para tudo, `cardio/page.tsx:160, 563, 1274`), origem em cada item, "Confirmar" para modalidade incerta, "⌚ Relógio: sincronizado hoje 06:12" (hoje o sync só vai para `console.info`). Tela "Dispositivos e sincronização": Health Connect, Strava (com desconectar, hoje inexistente), Mi Fitness via Health Connect, pendências (confirmar modalidade, possível duplicidade com "Comparar", hoje sem UI), dados no aparelho. **Preservado:** tracker GPS, importação do relógio, deduplicação, enriquecimento, lixeira com restaurar, análise de corrida.

## J13 · Evolução em 4 perguntas
`mockups/J13-evolucao-web.png`

"Estou evoluindo?", "Quanto?", "O que precisa de atenção?", "Os dados estão atualizados?" no topo; gráfico de peso com origem por ponto; composição corporal com data; projeções recolhidas. **Antes:** `evolucao/page.tsx` com cabeçalho que prefere a bio sem comparar datas (`:610`), 8 abas, 4 motores de projeção visíveis, "Lean Bulk", "BF", "Digital Twin". **Preservado:** todos os motores (evolution-intelligence, progress-intelligence, twin, projeções), correlações com aviso, relatório semanal.

## J14 · Coach contextual
`mockups/J14-coach-contextual-web.png`

Chips de contexto ("Sobre: Treino A de hoje", nutrição, peso), resposta em Resumo → Recomendação → Ação com Aplicar/Recusar e aviso "Nada é alterado até você tocar em Aplicar". Pedido "atualizar meu peso para 85 kg" vira ação (hoje não existe tipo de ação de peso). **Preservado:** portão de confirmação, dupla confirmação para ações destrutivas, roteador por agentes (corrigindo o `agentHint` que o anula, `ia/page.tsx:187`), memória.

## J15 · Perfil e onboarding progressivo
`mockups/J15-perfil-onboarding-web.png`, `J15b-onboarding-passo-web.png`

Três blocos: Obrigatório (idade, altura, sexo, peso), Recomendado, Opcional, com contagem e "Completar peso" direto na folha de peso (hoje o Perfil não deixa digitar peso e a anamnese trava em 75 %, `perfil/page.tsx:533-543`). Passo de onboarding com "Concluir depois". **Preservado:** todos os campos da anamnese em 5 abas, `evaluate_athlete`, gate de 80 % (com lista do que falta), privacidade e notificações.

## J16–J18 · Mais, Central de Dados, Busca global
`mockups/J16-mais-web.png`, `J17-central-dados-web.png`, `J18-busca-global-web.png`

"Mais" agrupa o que saiu da barra (no Web é a própria sidebar). Central de Dados com rótulo "atualizado/desatualizado" por métrica, botão Atualizar no peso e ação "Está correto" para variação fora do esperado (hoje sem botão, `dados/page.tsx:119`). Busca global com telas, ações e alimentos.

---

## Componentes e tokens usados (resumo)

| Componente | Telas | Já existe no código? |
|---|---|---|
| Sidebar agrupada | todas | Sim (`sidebar.tsx`), regrupar |
| QuickActions (folha) | J03 e botão "+ Registrar" | Não |
| StatCard clicável com origem e data | J01, J11, J12 | Parcial (`stats-card.tsx` sem href) |
| NextActionCard | J01, J11 | Não (substitui 6 superfícies) |
| BottomSheet / Dialog único | J02, J03, J06, J10, J11b, confirmações | Não (6 implementações manuais) |
| Toast com Desfazer | todas as ações | Parcial (só cardio) |
| EmptyState / LoadingSkeleton / ErrorState / OfflineBanner | todas | Não |
| Kebab menu com rótulos | J04, J05, J08, J09, J11, J12 | Não |
| Stepper 44/56 px | J05, J07 | Não |
| Glossário inline ("por quê?") | J01, J07, J09, J11 | Não (`ui/tooltip.tsx` existe sem uso) |
