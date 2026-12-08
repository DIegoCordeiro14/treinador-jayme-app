# 03 — Lacunas funcionais APEX V13 × Coach EDN real

Base: `02-FUNCTIONAL-COVERAGE.csv` (191 linhas: 167 funcionalidades reais F-001…F-167 e 24 propostas do V13 sem código, F-168…F-191). Commit auditado `524ccd3`. Numeração V13 = posição exibida no protótipo (índice do array `D` + 1).

## Resumo

| Classificação | Linhas | Sobre |
|---|---|---|
| COMPLETA | 0 | 167 reais |
| PARCIAL | 109 | 167 reais |
| AUSENTE | 44 | 167 reais |
| INADEQUADA | 10 | 167 reais |
| NÃO VERIFICADA | 3 | 167 reais |
| NÃO APLICÁVEL À PLATAFORMA | 1 | 167 reais |
| NOVA FUNCIONALIDADE PROPOSTA | 24 | linhas de proposta do V13 |

Nenhuma funcionalidade é COMPLETA: todas as 112 jornadas do V13 mostram só o estado "preenchido com dados sintéticos", e todas as ações terminam num toast "demonstrativa". 82 das 112 jornadas (V13-31 a V13-112) usam um de dois templates genéricos (3 cartões + 3 linhas + campos livres). Jornadas do V13 que não têm nenhuma funcionalidade real por trás: V13-20, 43, 50, 51, 53, 81, 82, 83, 84, 85, 90, 94, 100, 109, 110 (15).

## 1. Funcionalidades reais que faltam no V13 (AUSENTE), por domínio

**Acesso e conta**
- Landing pública e redirecionamento de quem já está logado (F-001).
- Google OAuth no login e no cadastro (F-003).
- Página de redefinir senha, com link expirado (F-006).
- Sessão expirada e retorno via `redirectTo` (F-007).
- Sair da conta (F-008).
- Foto de perfil (F-013).

**Navegação**
- Barra de sessão ativa em todas as telas (F-018).
- Modo imersivo da execução (F-019).

**Hoje**
- "Primeiros passos" para usuário novo (F-023).
- Ponto fraco muscular com pedido ao Coach (F-027).
- Análise detalhada recolhível (F-032).

**Força**
- Remover exercício (F-039).
- Excluir plano (F-040).
- Programar/reprogramar treinos no calendário (F-044).

**Execução**: o domínio com mais lacunas.
- Cronômetro com pausar, retomar e encerrar (F-047).
- Desfazer série (F-050).
- Adicionar série dinâmica com recomendação (F-053) e remover série (F-054).
- Salvar a estrutura no plano (F-055).
- Exercício isométrico (F-056).
- FC ao vivo (F-059).
- Retomar o treino após fechar o app (F-060).
- Sair sem perder o progresso (F-065).

**Cardio**
- Registro manual de atividade (F-077).
- Retomar corrida interrompida (F-080).
- Voltar do Android durante a corrida (F-081).
- Replay da rota (F-083).
- Exportar para Story (F-085).
- Projeção de tempo de prova (F-092).

**Nutrição**
- Refeições habituais (F-101).
- Registrar peso (F-103).
- Simulador de ajustes (F-106).
- Nutricionista IA (F-109).
- Plano nutricional (F-110).
- Refeições do plano (F-111).
- Timing de nutrientes (F-113).

**Evolução**
- Medidas corporais (F-120).

**Saúde**
- Remover condição (F-133). A edição existe só na API e no Coach.

**Dados**
- Atualização em tempo real (F-137).

**Coach IA**
- Deep link `?ask=` (F-142).
- Histórico de conversas (F-143).
- Excluir e limpar conversas (F-144).

**Comunidade**
- Criar equipe e convite por código (F-155).

**Sistema**
- PWA instalável e cache de navegação (F-159).

## 2. Funcionalidades que o V13 inventa (NOVA FUNCIONALIDADE PROPOSTA)

Cada item abaixo precisa de decisão de produto e, na maioria, de backend novo antes de entrar no V14. O que já existe parcialmente no backend está indicado.

| ID | Proposta (jornada V13) | O que existe hoje | Decisão necessária |
|---|---|---|---|
| F-168 | Check-in manual de recuperação (V13-20, V13-39) | `recovery_logs` só é lido por APIs; a prontidão pré-treino é automática | Coletar autorrelato? Onde gravar? Como o motor usa? |
| F-169 | Tela de conexões de wearables (V13-23) | Importar no cardio, `autoSync` na nutrição, rota oculta `/app/debug/health` | Promover diagnóstico a tela de usuário |
| F-170…F-175 | Central de exames, captura de raio-X, visualizador, associar laudo, metadados, histórico médico (V13-81…85, 90) | `physical_condition_documents` + bucket privado `medical-docs`, gravados ao criar condição por documento; nenhuma leitura ou URL assinada | Escopo médico, LGPD (dado sensível de saúde), visualização segura |
| F-176 | Comparar bioimpedâncias por datas (V13-94, V13-65) | "Antes vs Depois" automático | Seletor de datas + contrato de API |
| F-177 | Histórico de fotos de refeição (V13-100) | Fotos enviadas a `meal-photos`, nunca lidas | Política de retenção e listagem |
| F-178 | Diário editável de refeições (V13-15/16 implícito) | `food_logs` só é somado | Editar/excluir refeição (backend + recálculo do autopilot) |
| F-179 | Versões do plano (V13-109) | `workout_plan_versions` gravado em `executar` e `workout-actions` | Tela de comparação e restauração |
| F-180 | Editar preferências alimentares (V13-110) | `user_food_preferences` aprendido em silêncio | Expor e permitir correção |
| F-181 | Periodização visível (V13-43) | `training-periodization-engine` sem tela | Definir o que é "bloco" para o usuário |
| F-182, F-183 | Cobertura de mídia e cache offline de demonstrações (V13-50, 51) | Vídeos são links do YouTube; o SW não guarda mídia | Ver `06-EXERCISE-MEDIA-COVERAGE.csv` / `07-EXERCISE-MEDIA-STRATEGY.md` |
| F-184 | Briefing pré-corrida (V13-53) | `run-briefing` roda só após finalizar | Novo endpoint ou reuso pré-corrida |
| F-185 | Parciais por km (V13-14) | Pontos GPS existem; nenhum cálculo de parciais | Cálculo + UI |
| F-186 | Revisar/descartar fila offline (V13-79) | Só contagem | Expor `QueuedTx` e erro por item |
| F-187 | Portão de confirmação das ações do Coach (V13-71) | Ações aplicadas no servidor ao fim do stream | **P0**: segurança de dados do usuário |
| F-188 | Entrega de notificações (V13-108) | Só preferências; plugin LocalNotifications nem é instalado | Local × push; serviço de envio |
| F-189 | Tela de alternativas de exercício (V13-47, V13-10) | Só via Coach (`substitute_exercise`) | Tela própria ou manter no chat |
| F-190 | Histórico/última carga no detalhe do exercício (V13-10) | Dados em `session_sets`, não no dialog | Consulta + UI |
| F-191 | Edição direta do cardio recomendado (V13-103) | Só via Coach | Tela própria ou manter no chat |

## 3. Representações inadequadas no V13 (INADEQUADA)

| ID | Funcionalidade | Por que é inadequada |
|---|---|---|
| F-017 | Navegação principal | A barra inferior do V13 (Hoje, Treinos, Cardio, Coach, Perfil) difere da real (Início, Treinos, Coach, Evolução, Mais). O V13 não tem o menu "Mais" nem os 6 grupos da sidebar. |
| F-046 | Pré-treino | O V13 pede check-in manual. O real calcula a prontidão sozinho e mostra o ajuste (volume, RIR, carga, dia de PR). |
| F-064 | Salvar/descartar treino | A ação principal do V13 é "Ver evolução". No real são "Salvar treino" (com salvamento offline) e "Descartar" (com confirmação). |
| F-068 | Detalhe do exercício | O V13 mostra última carga, histórico e alternativas, que não existem. Também troca o vídeo do YouTube por uma animação esquemática. |
| F-084 | Detalhe da atividade | O V13 mostra parciais por km, que não existem. Omite deriva de FC, análise do Coach, replay e exportação. |
| F-139 | Sincronização do relógio | O V13 tem uma tela de conexões com "Simular sincronização" e HealthKit. No real o sync é automático e invisível, e não há build iOS. |
| F-145 | Importar ficha | O V13 propõe uma revisão estruturada antes de salvar. O real envia a ficha ao chat e o Coach aplica após o usuário confirmar no texto. Os erros aparecem em `alert()`. |
| F-146 | Ações do Coach | O V13 desenha "Confirme antes de aplicar", mas esse portão não existe. |
| F-148, F-149 | Substituir exercício; alterar cardio do calendário | O V13 sugere telas diretas. No real, as duas ações só existem via Coach. |

## 4. Estados ausentes por domínio

Nenhuma jornada do V13 representa estados além do preenchido. A tabela lista os estados que o **código real já trata** (com evidência) e que o V14 precisa mostrar.

| Domínio | Vazio | Carregando | Erro | Offline | Conflito | Permissão negada | Sessão expirada |
|---|---|---|---|---|---|---|---|
| Acesso | — | botões com loading (login/register) | toast de credencial e OAuth | — | — | — | link de redefinição inválido (`reset-password`) |
| Hoje | primeiros passos; sem plano; sem bio | skeletons/`loading` em AthleteCentral e briefing | APIs falham em silêncio (`catch(() => {})`) | — | — | — | — |
| Treinos/plano | sem planos; dia sem exercícios | `Skeleton` | toasts de criar, excluir e adicionar | — | — | gate de perfil <80% | — |
| Execução | sem prescrição (fallback do plano) | `Loader2` inicial, dica "Carregando" | "Dica indisponível (sem IA)"; erro ao salvar | "Treino salvo offline" | séries já salvas (PK idempotente) | sem relógio: FC oculta | `if (!user) return` sem aviso (lacuna) |
| Cardio/corrida | sem atividades; nada a importar | "Adquirindo sinal" | GPS desligado (`ensureGpsEnabled`), toast "Erro ao importar" | "Corrida salva offline" | já importada; excluída por você (tombstone) | permissão de localização (pedida no `addWatcher`) | — |
| Nutrição | nenhum plano; nenhuma refeição no plano | "Analisando" | "Não consegui identificar alimentos" | "Refeição salva offline" | — | voz indisponível | "Sessão expirada" (MealLogger) |
| Evolução | "Nenhuma bioimpedância/medida/sessão"; "Registre pelo menos 2 medições" | "Gerando relatório" | toasts | medidas e bio offline | — | — | — |
| Saúde | "Nenhuma condição cadastrada" | "Analisando" | "Falha ao analisar" | — | — | — | — |
| Dados | "Ainda não há dados suficientes" | "Carregando dados do atleta…" | — | — | **divergência entre fontes** | — | — |
| Coach IA | conversa nova | streaming | "Erro ao conectar com o Coach EDN" | — | — | — | — |
| Comunidade | vazios por lista | — | toasts que revertem a curtida | — | — | oculto do ranking | — |
| Sistema | — | OTA verificando/baixando | OTA erro | banner "Sem conexão · N registros" | — | permissões de primeiro uso; "Agora não" | — |

Lacunas do próprio app, que o V14 deve expor em vez de esconder:
- A fila offline descarta erros permanentes sem aviso.
- Gravações com `user` nulo retornam sem mensagem.
- Várias APIs do dashboard falham em silêncio.

## 5. Jornadas V14 propostas

São 35 jornadas, o conjunto mínimo que cobre as 167 funcionalidades reais. A única fora é F-167 (HealthKit, NÃO APLICÁVEL). As propostas NOVA ficam fora até haver decisão. Cada jornada é uma tela ou fluxo com seus estados, não um template genérico.

| ID | Domínio | Nome | Rotas/componentes reais | Funcionalidades | Estados-chave |
|---|---|---|---|---|---|
| J-01 | Acesso | Entrar e criar conta | `/`, `/login`, `/register`; `registerAction` | F-001–F-005 | credencial inválida, carregando, OAuth cancelado, e-mail de recuperação enviado |
| J-02 | Acesso | Redefinir senha e sessão | `/auth/reset-password`, `middleware.ts` | F-006, F-007 | verificando, link expirado, formulário, sucesso, sessão expirada → login com retorno |
| J-03 | Conta | Perfil e anamnese | `/app/perfil` (5 abas), AvatarUploader, CanonicalBodyCard | F-010–F-014 | <80% completo, prioridades iguais, salvando, avatar inválido |
| J-04 | Conta | Conta, privacidade e notificações | `/app/perfil` (Conta) | F-008, F-009, F-015, F-016 | confirmação de exclusão, exclusão parcial, preferências sem entrega |
| J-05 | Navegação | Shell e status global | Sidebar, BottomNav, MobileDrawer, ActiveSessionBar, OfflineQueueFlusher | F-017–F-019, F-159–F-161 | menu "Mais" com voltar, sessão ativa (andamento/pausada), offline com N pendentes, enviando |
| J-06 | Hoje | Hoje | `/app/dashboard`, AthleteCentral, DailyBriefingPanel, ThreeLayerPanel, WorkoutTodayClient, SafetyStatusCard | F-020–F-032 | usuário novo, sem plano, dia de descanso, treino feito, carregando, API indisponível |
| J-07 | Força | Planos de treino | `/app/treinos` | F-033, F-034 | sem planos, criar bloqueado (<80%), ativar |
| J-08 | Força | Plano e edição | `/app/treinos/[id]`, AutoProgressionBanner, ExercisePreferenceToggle | F-035, F-038–F-043, F-045 | dia vazio, progressão disponível, deload ativo, excluir (confirmação) |
| J-09 | Força | Gerar treino com o Coach | dialog de prévia, GenerationExplanationCard | F-036, F-037, F-134 | gerando, prévia por dia, explicação, cancelado, erro/fallback |
| J-10 | Execução | Pré-treino | `/executar` (fase warmup) | F-046 | prontidão normal, volume reduzido, dia de PR, sem dados |
| J-11 | Execução | Execução série a série | `/executar` (fase active) | F-047–F-060, F-065 | ativo, pausado, retomado, série inválida, série extra não recomendada, IA indisponível, sem relógio |
| J-12 | Execução | Descanso adaptativo | RestTimer | F-061 | contando, últimos 10 s, ajustado ±, pulado, concluído |
| J-13 | Execução | Resumo e salvar treino | `/executar` (fase summary) | F-062–F-064 | não salvo, recorde, salvando, salvo offline, erro, descartar |
| J-14 | Força | Biblioteca de exercícios | `/app/exercicios`, ExerciseCard | F-066–F-068 | sem resultados, favoritos vazios, sem vídeo |
| J-15 | Força | Histórico de força | `/app/historico` | F-069, F-070 | vazio, expandido, carregar mais |
| J-16 | Planejamento | Calendário e programação | `/app/calendario` | F-044, F-071–F-075 | sem plano, dia vazio, programando, interferência |
| J-17 | Cardio | Cardio e atividades | `/app/cardio`, CardioIntelligenceCards, AutopilotCard | F-076, F-077, F-087–F-092 | sem atividades, registro offline, excluída com desfazer, lixeira |
| J-18 | Cardio | Corrida ao vivo | RunningTracker, `src/native/location` | F-078–F-081 | permissão negada, GPS desligado, adquirindo sinal, pausada, interrompida → retomar |
| J-19 | Cardio | Resumo e detalhe da corrida | RunningTracker (finished), RunDetailModal | F-082–F-085 | qualidade GPS baixa, sem rota, analisando, salvo offline, exportando |
| J-20 | Cardio | Importar do relógio | modal Importar, enrichment-queue | F-086, F-093 | indisponível no Web, sem permissão, nada encontrado, já importada, excluída por você |
| J-21 | Nutrição | Nutrição hoje e metas | `/app/nutricao`, NutritionDecisionCard, FoodConsistencyCard, MetabolicCalibrationCard | F-094, F-103–F-108, F-114 | nada registrado, sem meta, nova meta a aplicar, peso offline |
| J-22 | Nutrição | Registrar refeição | MealLogger | F-095–F-102 | analisando, falha de reconhecimento, baixa confiança, voz indisponível, salvo offline |
| J-23 | Nutrição | Plano nutricional e Nutricionista IA | abas Coach IA, Plano, Evolução, Timing | F-109–F-113 | sem plano, gerando, erro, sem refeições |
| J-24 | Evolução | Evolução corporal | `/app/evolucao` (Bioimpedância, Peso, Medidas) | F-116–F-120 | sem medições, extração parcial (revisar), salvo offline |
| J-25 | Evolução | Evolução de treino e relatório | abas Volume, Performance, Relatório | F-115, F-121–F-123 | dados insuficientes, gerando relatório |
| J-26 | Evolução | Inteligência e projeções | EvolutionIntelligencePanel/Tab, PlanResponseCard, ProjectionCompare, TwinScenariosCard | F-124–F-129 | coletando dados, aplicando ação, sem peso |
| J-27 | Saúde | Condições físicas | `/app/condicoes`, SafetyStatusCard | F-030, F-130–F-134 | sem restrições, analisando documento, revisar e confirmar, remover (confirmação) |
| J-28 | Dados | Central de Dados | `/app/dados` | F-135–F-137 | dados insuficientes, divergência, resolvido |
| J-29 | Dados | Relógio e sincronização | `/app/debug/health` (hoje oculta), wearable-hub | F-138, F-139 | indisponível (Web), sem permissão, sincronizando, falha |
| J-30 | Coach IA | Conversa com o Coach | `/app/ia` | F-140–F-145 | nova conversa, streaming, erro de IA, histórico vazio, limpar (confirmação), arquivo >8 MB |
| J-31 | Coach IA | Ações do Coach | ai-coach + workout-actions, ActionCard | F-146–F-149 | aplicada, falha parcial, (decisão: confirmação prévia) |
| J-32 | Comunidade | Feed | `/app/feed` | F-150–F-152 | vazio, curtida revertida |
| J-33 | Comunidade | Ranking, equipes, desafios e conquistas | `/app/ranking`, `/app/equipes`, `/app/desafios`, `/app/conquistas` | F-153–F-158 | oculto do ranking, código inválido, desafio concluído (+XP) |
| J-34 | Sistema | Permissões de primeiro uso (Android) | FirstLaunchPermissions | F-162, F-165 | conceder tudo, agora não, permissão negada |
| J-35 | Sistema | Atualizações do app | ApkUpdateBanner, `/app/atualizacoes` | F-163, F-164 | verificando, atualizado, disponível, baixando, pronto, erro; Web indisponível |

Mapeamento V13 → V14:

| Jornadas V13 | Jornada V14 |
|---|---|
| V13-01 | J-01, J-02 |
| V13-02, 30, 46 | J-03 |
| V13-76, 108 | J-04 |
| V13-79 | J-05 |
| V13-03, 31, 32, 33, 34 | J-06 |
| V13-04 | J-07 |
| V13-05, 41, 42 | J-08 |
| V13-38 | J-09 |
| V13-39 | J-10 |
| V13-06, 40, 112 | J-11 |
| V13-07 | J-12 |
| V13-08 | J-13 |
| V13-09, 10, 49 | J-14 |
| V13-25 | J-15 |
| V13-11, 35, 36 | J-16 |
| V13-12, 52, 54, 55, 104 | J-17 |
| V13-13 | J-18 |
| V13-14, 105 | J-19 |
| V13-56, 106 | J-20 |
| V13-15, 58, 59, 60, 61, 64, 111 | J-21 |
| V13-16, 62, 63, 95, 96, 97, 98, 99 | J-22 |
| V13-17, 19, 91, 92, 93 | J-24 |
| V13-18, 45, 48, 101, 102 | J-25 |
| V13-44, 65, 66, 67, 68, 69, 70, 72 | J-26 |
| V13-24, 75, 86, 87, 88, 89 | J-27 |
| V13-22, 73, 74 | J-28 |
| V13-23, 57, 78 | J-29 |
| V13-21, 37 | J-30 |
| V13-47, 71, 103 | J-31 |
| V13-29, 107 | J-32 |
| V13-26, 27, 28 | J-33 |
| V13-80 | J-34 |
| V13-77 | J-35 |

J-23 não tem jornada V13 de origem.

As jornadas V13 que só têm proposta (V13-20, 43, 50, 51, 53, 81–85, 90, 94, 100, 109, 110) ficam no backlog de produto (seção 2).

## 6. Correspondência com o protótipo V14 (numeração final)

A seção 5 usa a numeração preliminar da auditoria (J-01…J-35). O protótipo navegável (`prototype/index.html`) usa a numeração final **J01…J51**, mais granular (uma jornada por decisão de interface). Correspondência:

| Auditoria | Protótipo V14 | | Auditoria | Protótipo V14 |
|---|---|---|---|---|
| J-01 | J01 | | J-19 | J21 (finalizar), J22 |
| J-02 | J01 (recuperar senha, sessão expirada), J50 | | J-20 | J23 |
| J-03 | J03 | | J-21 | J24, J27, J29 |
| J-04 | J46 | | J-22 | J25, J26 |
| J-05 | shell (`core.js`: barra lateral, barra inferior, menu Mais), J04 "sessão ativa", J49 | | J-23 | J51 |
| J-06 | J04, J05 | | J-24 | J28, J29, J30 |
| J-07 | J07 | | J-25 | J16, J31, J38 |
| J-08 | J10, J15 | | J-26 | J28, J32 |
| J-09 | J08 | | J-27 | J33, J34, J35 |
| J-10 | J11 | | J-28 | J39 |
| J-11 | J12 | | J-29 | J40, J48 |
| J-12 | J13 | | J-30 | J37 |
| J-13 | J14 | | J-31 | J37 (ação proposta / aplicada) |
| J-14 | J18, J19 | | J-32 | J42 |
| J-15 | J17 | | J-33 | J41, J43, J44, J45 |
| J-16 | J06 | | J-34 | J02 |
| J-17 | J20 | | J-35 | J47 |
| J-18 | J21 | | — | J09 (importar ficha com revisão, melhoria M-15), J36 (exames de imagem, **nova**), J49 (offline), J50 (erros) |

Cobertura item a item das 167 funcionalidades pelo protótipo: `02b-V14-COVERAGE.csv` e `02c-V14-COVERAGE-SUMMARY.md`.
