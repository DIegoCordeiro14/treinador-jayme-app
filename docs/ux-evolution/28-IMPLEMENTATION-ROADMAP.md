# 28 — Roadmap de implementação

**Regra de ouro:** nenhuma onda começa sem aprovação explícita do dono do produto; nenhuma onda toca motor, banco, contrato, APK ou OTA sem a aprovação específica marcada na coluna "Exige". Cada onda termina com as suítes do `27` verdes e, quando indicado, com a rodada R2 do `25`.

## 0. Quick wins (antes das ondas, 1 PR cada, só correção, sem mudança de contrato)

| # | Item | Arquivo | Achado | Esforço |
|---|---|---|---|---|
| QW-01 | "Atualizar peso" do Perfil abre a aba Peso/Medidas (parâmetro `?tab=peso`), não a bio | `perfil/page.tsx:540`; `evolucao/page.tsx:301` | H-004 | P |
| QW-02 | Cabeçalho da Evolução e card "Composição corporal": usar `canonicalWeight` e mostrar data/origem | `evolucao/page.tsx:610`; `dashboard/page.tsx:251-260` | H-003, H-024 | P |
| QW-03 | Evolução lê `body_weight_logs` no cabeçalho e no gráfico | `evolucao/page.tsx:365-371, 538-544` | H-003 | P |
| QW-04 | "Substituir exercícios existentes" desmarcado por padrão + aviso destrutivo | `treinos/[id]/page.tsx:106` | H-020 | P |
| QW-05 | Lixeira do Histórico do Cardio renderiza o modal fora do ramo `detailRun` | `cardio/page.tsx:557-575, 995` | H-008 | P |
| QW-06 | "Reagendar → Toda a série" atualiza `dtstart` | `api/planned-activities/route.ts:144-156` | H-009 | P |
| QW-07 | Reset do `MealLogger` ao fechar/abrir (`fit`, `rows`) | `meal-logger.tsx:421-430`; `nutricao/page.tsx:398` | H-006 | P |
| QW-08 | Definição de RIR corrigida; subtítulo usa o RIR planejado | `executar/page.tsx:945, 1188` | H-050 | P |
| QW-09 | AutoProgressionBanner: "Aplicar" vira "Ver na execução" até persistir de verdade (sem feedback falso) | `auto-progression-banner.tsx:102-114` | H-021 | P |
| QW-10 | Mensagens de infraestrutura trocadas por texto genérico + log no servidor (14 strings do `19`) | vários | H-034 | P |
| QW-11 | Exclusão de conta não desloga em erro | `perfil/page.tsx:374-389` | H-042 | P |
| QW-12 | Desafios: só desativar os antigos depois da IA responder | `api/generate-challenges/route.ts:40-42` | H-043 | P |
| QW-13 | `setLoading(false)` nos retornos antecipados das telas de comunidade e condições | 6 arquivos | H-044 | P |
| QW-14 | "Atualizações" oculto na web; `/app/debug/health` atrás de flag/role | `nav-config.ts:39`; `debug/health/page.tsx` | H-097, H-049 | P |
| QW-15 | Desconforto: um insert por confirmação, via `insertOrQueue` | `executar/page.tsx:152-160` | H-046 | P |
| QW-16 | Card "Decisão nutricional" só com dados mínimos | `nutrition-decision-card.tsx` | H-050b | P |
| QW-17 | Texto do Perfil coerente com o bloqueio de 80 % + lista do que falta | `perfil/page.tsx:436` | H-040, H-041 | P |
| QW-18 | Strings sem acento e ids em inglês (chest, strength, mandatory, EXERCISE_TYPE) | vários | P3 | P |

## 1. Ondas

### Onda 1 — Fundação do design system e feedback (2 semanas)
**Entrega:** componentes canônicos `BottomSheet`, `ConfirmDialog` (com desfazer), `EmptyState`, `ErrorState`, `LoadingSkeleton`, `Toast` padrão (posição mobile), `PageHeader` (título por tela), `DataSourceIndicator`; `loading.tsx`/`error.tsx` nas 18 rotas; substituição dos 11 `window.confirm` e das 6 sheets manuais; tokens: separar `warning` de `primary` (desfazer o remap de orange/lime), mínimo 12 px, Button ≥ 44 px; glossário aplicado nas strings do nível 1 e 2.
**Docs:** `19`, `20` (A-01..A-06), `04` H-015/016/048/057/060.
**Exige:** nada além de código de UI.
**Verificação:** INV-14, INV-15, axe em todas as telas, R-03.

### Onda 2 — Navegação, "+" e Início (2 semanas)
**Entrega:** `nav-config` com grupos/plataformas/títulos; barra inferior Início · Treinos · Calendário · Nutrição · Mais; botão "+" com as 7 ações (reaproveitando componentes); cabeçalho com título, ícone do Coach, sem ☰ duplicado; gaveta acessível; Início reordenado com uma próxima ação, cards clicáveis, um CTA, um cálculo de "hoje", erro por bloco; **folha "Registrar peso" em 3 interações** gravando onde já se grava hoje (`body_weight_logs`), com data/origem no card.
**Docs:** `08`, `09`, `10`, `11` §6.1–6.2.
**Exige:** decisão sobre sino (remover até haver notificações). Nenhuma mudança de banco nesta onda.
**Verificação:** R-03, R-04; `25` R2 para T01, T02.

### Onda 3 — Treinos: edição inline, exclusões, execução (3 semanas)
**Entrega:** edição inline de séries/reps/descanso/notas; ⋯ com trocar (sheet), remover, duplicar, mover; renomear plano/dia; criar plano com geração na mesma tela e prévia editável; "Excluir plano" rotulado e com texto correto; **excluir sessão** no Histórico; execução com sugestão pré-aplicada, "quantas repetições ainda conseguiria", última vez, técnica por botão, substituir na execução, descanso com pausar; linguagem natural das séries; favoritos unificados.
**Docs:** `12`.
**Exige aprovação:** escrita em `workout_exercises`/`workout_days`/`workout_plans` fora da execução (T-01, T-03), exclusão em `workout_sessions` (T-05), unificação de favoritos (T-10). Motores de prescrição e descanso **não mudam**.
**Verificação:** INV-01, INV-02, INV-04, R-05, R-06, R-07; `25` R2 para T04–T07, T14.

### Onda 4 — Calendário, atividade única e Dispositivos (2 semanas)
**Entrega:** visão Dia; cores por família também no realizado; painel do dia sem duplicatas; **folha única de registro de atividade** (78 modalidades, data/hora, campos por família) usada por Calendário, Cardio e "+"; agendar em 6 interações com frase em linguagem natural; editar/pausar série; arrastar com toque; "É a mesma" corrigida; **tela "Dispositivos e sincronização"** (Health Connect, Strava com desconectar, Mi Fitness, permissões recuperáveis, pendentes); Strava fora do modal; revisão de duplicidade; Cardio multimodal na apresentação; GPS com confirmação ao descartar.
**Docs:** `13`, `15`.
**Exige aprovação:** `performed_at` obrigatório no registro manual (contrato), rota de desconectar Strava, UI de edição/pausa de série (já existe na API), tela nova. Dedup, RRULE e reconciliação **não mudam**.
**Verificação:** INV-09, INV-10, R-08, R-09, R-16; `25` R2 para T08, T09, T12; teste manual no aparelho.

### Onda 5 — Nutrição, metas e peso de ponta a ponta (3 semanas)
**Entrega:** Nutrição com recentes/favoritos, refeição do horário, Enter, fração para foto/texto, unidade com conversão, data retroativa, edição completa pós-registro e no histórico; banner "Nova meta" com Aplicar/Manter; **Ajustar / Usar calculada / Pausar meta**; fonte única de metas (Hoje = Plano = Coach IA); decisão só com dados; **regras de peso do `11` §6.3** (precedência por data e hora, validade da bio, recálculo via `pendingTargets`, confirmação de quebra de tendência na folha e na Central); Central de Dados com método, histórico e "está correto"; leitura de `athlete_measurements` em todas as telas.
**Docs:** `14`, `11`, `16` (parte Dados).
**Exige aprovação (motor e dados):** precedência de peso com hora (possível coluna/alteração de `log_date` → timestamp ou escrita em `athlete_measurements`), validade da TMB da bio em `nutrition-autopilot.ts:166-172`, escrita manual em `profiles.calorie_target`, política de pausa de alvo, data retroativa em `food_logs`, edição de `food_logs` no histórico, recentes/favoritos (nova tabela ou lista local). **Fórmulas não mudam.**
**Verificação:** INV-03, INV-11, INV-12, INV-13, R-10, R-13; `25` R2 para T03, T10, T11.

### Onda 6 — Coach contextual e Evolução (2 semanas)
**Entrega:** entradas contextuais do Coach em Treino, Cardio, Evolução; resposta resumo → recomendação → ação; cartões persistidos; roteador religado (sem `agentHint` forçado); prompt coerente com o portão; ações `log_weight` e `adjust_nutrition_target` pelo portão; resposta honesta quando não pode aplicar; Evolução com 4 respostas, um motor no nível 1, peso com data/fonte, seção Recuperação (com escrita em `recovery_logs` se aprovada), rótulos do Twin e taxa corrigidos.
**Docs:** `17`, `16`.
**Exige aprovação:** novos tipos de ação do Coach (contrato do portão), persistência de propostas (tabela ou coluna), escrita em `recovery_logs`, aposentadoria de `/api/apply-action`.
**Verificação:** INV-04, R-11, R-14; `25` R2 para T13, T14.

### Onda 7 — Onboarding progressivo, Android, offline, acessibilidade final (2 semanas)
**Entrega:** wizard de 4 passos obrigatórios + recomendado/opcional depois; peso editável no passo 1; lista do que falta no gate; permissões em contexto e recuperáveis; fila offline por usuário e pendente por item; SW limpo no logout; skeletons que terminam; login Google com callback (após validação); equipes/desafios/XP corrigidos (XP no servidor se aprovado); auditoria WCAG final (A-07..A-12); performance (consolidar consultas do Início, lazy de Recharts, React Query onde couber); **APK/OTA** só após tudo verde e com aprovação.
**Docs:** `18`, `20`, `19` §performance.
**Exige aprovação:** rota `/auth/callback`, XP no servidor, publicação de APK/OTA.
**Verificação:** todas as INV, R-01, R-02, R-15, R-16; `25` R2 para T15; testes manuais no aparelho.

## 2. Dependências

```
QW ──► Onda 1 ──► Onda 2 ──┬─► Onda 3 ──► Onda 6
                           ├─► Onda 4
                           └─► Onda 5 ──► Onda 6
Onda 7 depois de 2 (shell) e pode correr em paralelo com 4–6.
```

## 3. Decisões que precisam do dono do produto antes de cada onda

| Onda | Decisão |
|---|---|
| 2 | Remover o sino até haver notificações? Busca global entra (sim/não/depois)? |
| 3 | Aprovar escrita de plano fora da execução e exclusão de sessão. Favoritos unificados? |
| 4 | `performed_at` obrigatório; desconectar Strava; tela Dispositivos. |
| 5 | **Regras de peso** (precedência com hora, validade da bio, recálculo por confirmação, histórico sem upsert); meta editável/pausável e faixa segura; retroativo e edição de `food_logs`; onde guardar recentes/favoritos. |
| 6 | Novos tipos de ação do Coach; persistência de propostas; aposentar `/api/apply-action`; escrita em `recovery_logs`. |
| 7 | OAuth callback; XP no servidor; data de APK/OTA. |

## 4. Estimativa total

| Fase | Duração | Observação |
|---|---|---|
| Quick wins | 1 semana | 18 PRs pequenos, sem contrato |
| Ondas 1–7 | 16 semanas | 1 pessoa em tempo integral; ondas 4 e 7 podem ser paralelas com outra pessoa |
| Testes com usuários | R0 antes; R1 após aprovação; R2 ao fim das ondas 2, 3, 5, 7 | 8 participantes |

Sem promessa de resultado de negócio: o que se mede é o do `25`.
