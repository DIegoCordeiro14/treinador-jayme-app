# 00 — Sumário executivo · UX Evolution V1.0

**Data:** 2026-12-08 · **Base:** `main@dd873e5` · **Etapa:** auditoria, diagnóstico, proposta, mockups, protótipo, roadmap. **Nada foi implementado.** Nenhum arquivo em `src/`, banco, deploy, APK ou OTA foi alterado. Todos os entregáveis estão em `docs/ux-evolution/` (32 documentos, 72 capturas, 1 protótipo HTML, 2 diagramas).

## 1. Resposta em uma frase

O Coach EDN é inteligente e difícil de usar pelas mesmas razões: os motores estão expostos no nível errado, as operações básicas (editar, excluir, atualizar peso, mudar meta) não existem ou estão escondidas, e o app diz "feito" quando não fez. A proposta reorganiza por tarefa, põe uma decisão por tela e dá ao usuário as operações que faltam, sem tocar nos cálculos.

## 2. O que o feedback real revelou (detalhe no `01`)

| Frase do usuário | Causa verificada no código |
|---|---|
| "Não tô sabendo" | Início com até 6 "próximas ações" e 5 pontuações; jargão (AOS, Working, RIR ≥, Camada 1/2/3) |
| "Muito difícil de mexer" | editar exercício não existe (9 etapas por exclusão/recriação); Nutrição e Calendário a 2 toques em "Mais"; trocar exercício só pelo chat |
| "Não é nada dinâmico" | sem skeleton/erro; cards somem; "Aplicar" que não grava; "Reagendada." sem reagendar; peso manual não recalcula nada |
| "Difícil editar e excluir treinos" | "Editar plano" não edita; excluir sessão não existe; ícones sem rótulo e sem confirmação; "Substituir" apaga tudo por padrão |
| "Tem que fazer a bioimpedância de novo" | o único "Atualizar peso" abre "Registrar Bioimpedância"; só a bio recalcula a nutrição |
| "Mostra 89 kg, eu peso 85" | Evolução e card "Composição corporal" dão precedência fixa à bio, sem data; 5 tabelas e 4 séries de peso; no mesmo dia a bio vence; quebra de tendência congela a meta sem botão de confirmar. **Não é cache.** |
| "Como eu apago essa meta de calorias? O Coach não muda" | meta não editável/pausável em nenhuma tela; Coach sem ação de meta (só `set_goal`); confirmação da nova meta sem botão na Nutrição; "Déficit forte" com 0 kcal registradas |

## 3. Números da auditoria

| Item | Valor |
|---|---|
| Funcionalidades inventariadas (`03`) | 210 (191 do APEX V14 revalidadas + 19 novas desde 01/12) |
| Preservadas na proposta (`26`) | **210 de 210** (121 sem mudança, 39 correções de defeito, 36 mudanças de interação/arquitetura, 14 mudanças funcionais que exigem aprovação) |
| Achados heurísticos (`04`) | 9 P0 · 42 P1 · 58 P2 · 34 P3 |
| Causa dominante nos P0–P1 | defeito (19) e operação inexistente (9) |
| Atritos priorizados (`06`) | 46, 21 marcados como quick win |
| Jornadas auditadas (`05`, `24`) | 15; redução média de etapas prevista **−47 %** (meta −40 %); peso em **3** interações (meta ≤ 3); edição em **2** (meta ≤ 2) |
| Mockups (`21`, `22`, `mockups/`) | 18 jornadas × 2 plataformas + 12 estados = 72 capturas |
| Protótipo (`23`) | 19 telas, 5 estados por tela, celular e desktop, dados fictícios |

## 4. A proposta em 10 linhas

1. **Navegação por tarefa** (`08`, `09`): barra Início · Treinos · Calendário · Nutrição · Mais; botão global "+" com 7 registros; Coach por ícone e botões contextuais; Web com grupos Principal / Acompanhamento / Inteligência / Comunidade / Configurações; título em toda tela.
2. **Início orientado ao dia** (`10`): um CTA, **uma** próxima ação, 4 cards que abrem ações, análise completa recolhida.
3. **Peso em 3 interações** (`11`): folha única a partir do card, data e origem sempre visíveis, bio rotulada como bio, aviso de diferença com "está correto?", recálculo de metas só com confirmação.
4. **Treinos** (`12`): edição inline, menu ⋯ (trocar/remover/duplicar/mover), exclusões rotuladas com desfazer, excluir sessão, execução em 2 toques por série com linguagem natural, descanso com pausar.
5. **Calendário** (`13`): visão Dia, cores por modalidade, recorrência em frase, um formulário de atividade com data/hora, correções dos defeitos de série.
6. **Nutrição** (`14`): recentes/favoritos, refeição do horário, fração, retroativo, edição completa, nova meta com Aplicar/Manter, **meta ajustável/pausável**.
7. **Cardio e Dispositivos** (`15`): tela de sincronização com estado em frases, Strava na web e desconectar, Cardio multimodal, lixeira funcional.
8. **Evolução e Recuperação** (`16`): 4 respostas no topo, um motor de projeção visível, Central de Dados com "está correto".
9. **Coach** (`17`): contextual, resumo → recomendação → ação, cartões persistidos, roteador religado, honesto quando não pode aplicar, novas ações pelo portão.
10. **Onboarding, design system, acessibilidade** (`18`, `19`, `20`): 4 passos obrigatórios sem remover dados de prescrição, componentes únicos (sheet, confirmação com desfazer, vazio, erro, skeleton), glossário aplicado, WCAG 2.2 AA.

Identidade Volt preservada. Motores, fórmulas, RLS, contratos e metodologia **intocados** até aprovação item a item.

## 5. Quick wins (18 PRs pequenos, sem contrato, `28` §0)

Os que mais mudam a percepção: "Atualizar peso" abrindo o peso (QW-01), Evolução e Início mostrando o peso mais recente com data (QW-02/03), "Substituir" desmarcado (QW-04), lixeira do Cardio (QW-05), "toda a série" reagendando (QW-06), reset do registro de refeição (QW-07), definição de RIR (QW-08), fim do "Aplicar" falso (QW-09), mensagens de infraestrutura fora da tela (QW-10), exclusão de conta sem falso sucesso (QW-11), desafios preservados (QW-12), decisão nutricional só com dados (QW-16).

## 6. O que exige sua aprovação (`28` §3, `29` §0)

- **Onda 3:** escrever no plano fora da execução; excluir sessão (soft delete); favoritos unificados.
- **Onda 4:** `performed_at` obrigatório; desconectar Strava; tela Dispositivos; editar/pausar série.
- **Onda 5 (a mais sensível):** precedência de peso por data e hora; validade da TMB da bioimpedância; recálculo de metas via confirmação; histórico de peso sem upsert; meta editável/pausável com faixa segura; refeição retroativa e edição no histórico; onde guardar recentes/favoritos.
- **Onda 6:** novas ações do Coach (`log_weight`, `adjust_nutrition_target`); persistir propostas; aposentar `/api/apply-action`; escrita em `recovery_logs`.
- **Onda 7:** rota `/auth/callback`; XP no servidor; data de APK/OTA.
- Decisões menores: remover o sino até haver notificações; busca global.

## 7. Riscos e limites desta etapa

- **Sem execução real:** toda evidência é leitura de código. Três achados P0 estão marcados "confirmar em runtime" (login Google sem callback, segundo registro de refeição, e o cenário exato do 89 × 85). As capturas do app atual em produção não foram feitas; os "antes" são descritos.
- **Benchmark (`07`)** é hipótese de padrão de mercado, não inspeção dos produtos.
- **Métricas (`25`)** são metas; nenhum resultado de teste foi inventado. Recomenda-se a rodada R0 com o app atual antes de codar, para ter o "antes" medido.
- **Mídia de exercícios** continua 0/134 aprovadas; a proposta trata com estado honesto, não resolve a produção de conteúdo.

## 8. Próximos passos sugeridos

1. Ler `01`, `11`, `24` e abrir `23-CLICKABLE-PROTOTYPE.html` no celular e no desktop.
2. Marcar as aprovações da seção 0 do `29`.
3. Autorizar os quick wins (podem sair antes de qualquer decisão de arquitetura).
4. Rodar o teste R0 do `25` com 3–5 alunos no app atual.
5. Iniciar a Onda 1 com o `29` como prompt.

## 9. Índice

| # | Documento | # | Documento |
|---|---|---|---|
| 01 | Análise do feedback | 17 | Coach |
| 02 | Linha de base do Git | 18 | Onboarding |
| 03 | Inventário funcional (CSV, 210) | 19 | Design system e glossário |
| 04 | Auditoria heurística | 20 | Acessibilidade |
| 05 | Jornadas atual × proposta | 21 | Mockups Web |
| 06 | Matriz de atritos (CSV) | 22 | Mockups Android |
| 07 | Benchmark | 23 | Protótipo navegável (HTML) |
| 08 | Arquitetura de informação | 24 | Antes × depois |
| 09 | Navegação | 25 | Plano de teste de usabilidade |
| 10 | Início | 26 | Matriz de preservação (CSV) |
| 11 | Auditoria do peso (89 × 85) | 27 | Regressão e invariantes |
| 12 | Treinos | 28 | Roadmap (quick wins + 7 ondas) |
| 13 | Calendário | 29 | Prompt de implementação |
| 14 | Nutrição | 30 | Critérios de aceitação |
| 15 | Cardio e dispositivos | 31 | Plano de reversão |
| 16 | Evolução e recuperação | — | `mockups/` (72 PNG) · `diagrams/` (Mermaid) |
