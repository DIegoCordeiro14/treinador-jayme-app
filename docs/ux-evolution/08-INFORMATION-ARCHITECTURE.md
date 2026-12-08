# 08 — Arquitetura de informação

## 1. Como está hoje

**Fonte única do menu:** `src/components/layout/nav-config.ts:12-41` — 9 grupos, 18 itens. Sidebar (`sidebar.tsx`) e gaveta "Mais" (`mobile-drawer.tsx`) leem a mesma lista. Barra inferior fixa em `bottom-nav.tsx:11-16`.

```
Barra inferior (celular):  Início · Treinos · Coach · Evolução · Mais
☰ (cabeçalho) e "Mais" abrem a MESMA gaveta.

Gaveta / Sidebar (9 grupos):
Hoje ............ Início, Calendário
Treino .......... Treinos, Exercícios, Histórico
Endurance ....... Cardio
Nutrição ........ Nutrição
Corpo e evolução  Evolução
Saúde ........... Condições físicas
Coach e dados ... Coach EDN, Central de Dados
Comunidade ...... Feed, Ranking, Equipes, Desafios, Conquistas
Conta ........... Perfil, Atualizações (na web: "indisponível")

Fora do menu: /app/treinos/[id], /app/treinos/[id]/executar, /app/treinos/importar
(acessíveis por links), /app/debug/health (sem link, sem guarda).
```

### Problemas de IA encontrados

| # | Problema | Evidência | Efeito no usuário |
|---|---|---|---|
| IA-1 | As duas ações de registro mais frequentes (refeição, atividade) e o Calendário estão a 2 toques dentro de "Mais"; Coach e Evolução, menos frequentes como destino, ocupam a barra | `bottom-nav.tsx:11-16`; `nav-config.ts:15,23` | "muito difícil de mexer" |
| IA-2 | Nenhum ponto global de "registrar" (sem FAB, sem central de ações); cada registro tem porta própria em tela distinta | ausência confirmada | peso a 5 toques, refeição a 5, atividade a 6–7 |
| IA-3 | Grupos por **domínio técnico** ("Endurance", "Corpo e evolução", "Coach e dados"), não por **tarefa** | `nav-config.ts` | o usuário não sabe onde "peso" mora (Evolução? Nutrição? Perfil?) |
| IA-4 | Duas entradas para o mesmo menu (☰ e Mais); cabeçalho do celular sempre "Coach EDN", sem título da tela | `header.tsx:21-33`; `mobile-nav.tsx:27` | não se sabe onde está |
| IA-5 | "Atualizações" no menu da web, onde não funciona | `nav-config.ts:39`; `update-manager.tsx:70,95` | item que dá erro |
| IA-6 | Rota de diagnóstico interno acessível a qualquer logado | `debug/health/page.tsx:1-14` | expõe estado interno |
| IA-7 | O mesmo conteúdo em lugares diferentes: peso (Perfil, Evolução, Nutrição), metas de macros (Hoje, Plano, Coach IA), próxima ação (6 blocos do Início), registro manual de atividade (Calendário e Cardio com catálogos distintos) | relatórios 11, 14, 10, 13 | várias verdades |
| IA-8 | Conceitos avançados (EDN 360, AOS, camadas, Twin, Autopilot, Calibração) no mesmo nível visual que a tarefa do dia | `dashboard/page.tsx`; `nutricao/page.tsx`; `evolucao/page.tsx` | "não tô sabendo" |

## 2. Princípios da nova arquitetura

1. **Por tarefa, não por motor.** O menu nomeia o que a pessoa quer fazer (treinar, ver o calendário, comer, acompanhar), não o subsistema que calcula.
2. **Três níveis de revelação progressiva** em toda tela: **Nível 1** essencial (o que fazer agora, 1 CTA) · **Nível 2** detalhe (histórico, ajustes, explicações) · **Nível 3** avançado (motores, pontuações, simuladores), sempre acessível, nunca escondido para sempre.
3. **Um lugar para registrar.** Botão global "+" com as 7 ações de registro; cada uma reutiliza o componente já existente.
4. **Uma verdade por dado.** Peso, meta, "hoje", próxima ação: uma fonte de leitura, um lugar de edição, data e origem visíveis.
5. **Nada some.** Todas as 210 funcionalidades do `03` têm endereço na nova IA (`26`). Mudança de lugar, não remoção.
6. **Mesma IA na Web e no Android**, com shell diferente (sidebar × barra inferior).

## 3. Árvore proposta

```
INÍCIO ...................... o dia: Hoje (1 CTA) · Sua próxima ação · 4 cards acionáveis · Semana
                              └ Ver análise completa (N3): EDN 360, prontidão, camadas, briefing completo
TREINOS ..................... Plano ativo (dias) · Outros planos · Biblioteca · Histórico
  ├ Treino-dia .............. exercícios com edição inline · ⋯ (trocar/remover/duplicar/mover) · Iniciar
  ├ Executar ................ modo imersivo
  ├ Biblioteca .............. busca, filtros, favoritos (unificados com 👍/👎)
  ├ Histórico ............... filtros · detalhe · repetir · excluir sessão
  └ Importar ficha / Novo plano / Progressão (N2) / Versões (N3)
CALENDÁRIO .................. Mês · Semana · Dia · painel do dia com ações · Agendar · Registrar
                              └ Carga da semana (N2, linguagem natural) · ACWR (N3)
NUTRIÇÃO .................... Hoje (consumido/meta/restante, refeições, Registrar) · Nova meta? (banner)
  ├ Registrar ............... recentes · favoritos · foto · voz · texto · código · busca · receitas
  ├ Histórico (7 dias, editável) · Metas e plano (N2: ajustar/pausar/usar calculada) 
  └ Análise (N3): decisão, momento, demanda, simulador, calibração ("ajuste do gasto real"), nota do dia
MAIS (Android) / grupos (Web)
  ├ ACOMPANHAMENTO: Evolução (4 perguntas · Recuperação · Projeção única · N3: Twin, matriz)
  │                 Cardio e corrida (multimodal · GPS · análise) · Histórico · Condições físicas (+ exames)
  ├ INTELIGÊNCIA:   Coach EDN (chat + contextual) · Central de Dados (fontes, conflitos, confirmar)
  ├ COMUNIDADE:     Feed · Ranking · Equipes · Desafios · Conquistas
  └ CONFIGURAÇÕES:  Perfil (anamnese progressiva, preferências) · Dispositivos e sincronização
                    (Health Connect, Strava, Mi Fitness, permissões, pendentes) · Atualizações (só Android)
"+" GLOBAL .................. Registrar peso · Registrar refeição · Registrar atividade · Agendar atividade
                              · Bioimpedância · Condição ou exame · Perguntar ao Coach
CABEÇALHO ................... título da tela · ícone Coach (contextual) · sino (só quando houver notificação real)
BUSCA GLOBAL (opcional) ..... Web Ctrl+K / Android em "Mais": telas, exercícios, alimentos, ações do "+"
```

## 4. Onde cada coisa passa a morar (mapa de migração)

| Hoje | Proposta | Nível | Motivo |
|---|---|---|---|
| Coach na barra inferior | Ícone no cabeçalho + botões contextuais ("Perguntar ao Coach sobre este treino") + Mais › Inteligência | 1 (contextual) | Coach é meio, não destino |
| Evolução na barra inferior | Mais › Acompanhamento + cards do Início (Peso, Sono) | 2 | Consulta semanal, não diária |
| Calendário em "Mais" | Barra inferior | 1 | Planejar e registrar é diário |
| Nutrição em "Mais" | Barra inferior | 1 | Registro várias vezes ao dia |
| Peso em Perfil/Evolução/Nutrição | Folha única "Registrar peso" (card do Início, "+", Perfil, Evolução, Nutrição abrem a mesma) | 1 | Uma porta, 3 interações |
| Registro manual (Calendário) e (Cardio) | Folha única "Registrar atividade" (78 modalidades, data/hora, campos por família) | 1 | Dois formulários → um |
| Status do relógio em /app/debug/health | Mais › Configurações › Dispositivos e sincronização | 2 | Visível e recuperável |
| Strava dentro do modal de importação | Dispositivos e sincronização | 2 | Acessível na web |
| EDN 360, AOS, camadas, prontidão | Início › "Ver análise completa" | 3 | Avançado, preservado |
| Briefing diário + NBA + limitador | "Sua próxima ação" (uma) com "por quê" expansível | 1 → 2 | Uma decisão por tela |
| Decisão nutricional, momento, demanda, simulador, calibração | Nutrição › Análise | 3 | Avançado |
| Twin "E se…", matriz, 4 projeções | Evolução › nível 3, com um motor no nível 1 | 3 | Uma resposta primeiro |
| Fontes nutricionais (Perfil) | Link "Fontes" na revisão da refeição + Perfil | 2 | Onde a dúvida surge |
| Exercícios (biblioteca) em Mais | Treinos › Biblioteca | 2 | Pertence a treino |
| Histórico em Mais | Treinos › Histórico (Web: Acompanhamento) | 2 | Pertence a treino |
| Atualizações no menu web | Só Android | — | Não funciona na web |
| /app/debug/health | Restrito (admin/flag) e migrado para Dispositivos | — | Não é tela de usuário |
| Importar ficha (Treinos e chip do Coach) | Treinos › Novo plano › "Importar ficha" | 2 | Mantém as duas entradas |

## 5. Revelação progressiva por tela (resumo)

| Tela | Nível 1 | Nível 2 | Nível 3 |
|---|---|---|---|
| Início | Hoje + CTA · próxima ação · 4 cards · semana | Plano ativo e últimas sessões | EDN 360, prontidão, camadas, briefing completo, qualidade dos dados |
| Treino-dia | Lista de exercícios editável · Iniciar | Progressão sugerida · evolução do treino · notas | Versões do plano · explicação da geração · limites de volume |
| Execução | Série atual · carga/reps · "quantas ainda conseguiria" · concluir · descanso | Última vez · técnica · demonstração · análise do Coach | Prontidão e ajustes do dia (motivo detalhado) |
| Calendário | Mês/Semana/Dia · ações do dia | Carga da semana em linguagem natural · recorrências | Razão de carga aguda × crônica (ACWR), au |
| Nutrição | Hoje · Registrar · Nova meta? | Histórico · Metas e plano · Receitas/utensílios | Análise: decisão, momento, demanda, simulador, calibração, nota |
| Evolução | 4 respostas · peso com data/fonte | Abas (peso, medidas, bio, volume, performance) · Recuperação | Twin · matriz · correlações · outros motores |
| Coach | Pergunta + resposta resumo → recomendação → ação | Histórico de conversas · memória | Agente escolhido, fontes dos números |
| Perfil | Obrigatório (prescrição e segurança) | Recomendado · preferências · notificações | Opcional · exportar dados · excluir conta |

## 6. Regras de nomenclatura

- Rótulos de menu: substantivos simples do dia a dia (Início, Treinos, Calendário, Nutrição, Evolução, Coach, Perfil). Nada de "Endurance", "Corpo e evolução", "Coach e dados".
- Rótulos de ação: verbo + objeto ("Registrar peso", "Excluir sessão", "Trocar exercício"). Nunca só ícone em ação destrutiva.
- Termos de motor só no nível 3, sempre com a forma natural primeiro e a sigla depois: "Razão de carga aguda × crônica (ACWR)". Glossário completo no `19`.
- Título da tela sempre no cabeçalho (celular) e na aba do navegador (web).

## 7. O que esta IA não muda

Rotas existentes (podem ganhar aliases, não somem), tabelas, APIs, motores, portão de confirmação do Coach, RLS. O que muda é `nav-config.ts`, `bottom-nav.tsx`, `header.tsx`, a ordem das seções nas telas e a criação dos pontos de entrada ("+", folhas, Dispositivos). Detalhe de navegação no `09`; Início no `10`; diagramas em `diagrams/`.
