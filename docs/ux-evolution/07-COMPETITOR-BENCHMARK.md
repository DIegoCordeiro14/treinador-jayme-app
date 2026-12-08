# 07 — Benchmark de experiência

**Aviso de método.** Nenhum dos aplicativos abaixo foi instalado e inspecionado nesta sessão. As descrições vêm do conhecimento público consolidado sobre esses produtos até meados de 2026 (lojas, documentação, análises de produto). Trate cada linha como **hipótese de padrão**, não como evidência inspecionada. Antes de copiar um detalhe específico (ex.: largura de um botão), confirmar no produto real. Nada aqui é copiado integralmente; a coluna "Como adaptar" mostra o encaixe no Coach EDN respeitando as capacidades que já existem.

## 1. Padrões por jornada

| Jornada | Padrão observado no mercado (hipótese) | Referências típicas | Como adaptar ao Coach EDN | Status |
|---|---|---|---|---|
| Navegação | 4–5 abas inferiores com verbos/substantivos simples; a aba do meio ou um botão flutuante abre "registrar"; configurações e extras em "Mais/Perfil". | Hevy, Strong, Strava, MyFitnessPal | Manter barra inferior (Início · Treinos · Calendário · Nutrição · Mais) e **botão global de ações rápidas** (Bloco 16/18). Já existe barra inferior; falta a central de ações. | Proposta `09` |
| Registro rápido | Ação principal nunca a mais de 2 toques da tela inicial; o botão "+" abre uma folha com 4–6 ações. | MyFitnessPal (+), Strava (registrar), Yazio | Central de ações reutilizando MealLogger, atualização de peso, registro de atividade, agendamento, bioimpedância, exame, desconforto, Coach. | Proposta `09`/`18` |
| Edição direta de treino | Tocar no exercício abre edição no lugar (séries/reps/carga em linha, arrastar para reordenar, menu "⋯" com trocar/remover/duplicar). Sem tela separada para pequenas alterações. | Hevy, Strong, Fitbod | Edição inline na tela do treino com bottom sheet para trocar exercício; preservar validações e versões de plano (`workout_plan_versions`). | Proposta `12` |
| Exclusão | Ações destrutivas no menu "⋯" do item, com rótulo explícito ("Excluir treino", "Remover exercício"), confirmação curta e desfazer quando reversível. | Hevy, Strong, Google Fit (histórico) | Diferenciar remover exercício / excluir treino / excluir sessão / arquivar plano / cancelar recorrência (Bloco 30). | Proposta `12` |
| Execução de treino | Uma série por vez, campos grandes de carga/reps com ±, botão "concluir série" fixo, timer de descanso em overlay com ±15/30 s, próximo exercício visível. | Hevy, Strong, Fitbod, Freeletics | Já há modo imersivo; padronizar a hierarquia (exercício, mídia recolhida, série, carga, reps, RIR em linguagem simples, concluir). Descanso adaptativo mantém o motor; só a apresentação muda. | Proposta `12` |
| Animações de exercício | Loop curto (3–8 s) com capa, reproduzido dentro do app, controles mínimos, alternativa textual. | Fitbod, MuscleWiki, Muscle & Motion, Nike Training Club | Catálogo ainda sem mídia aprovada (APEX `06`). Até lá: estado "sem demonstração" honesto, nunca abrir o YouTube fora do app durante o treino. | Lacuna documentada |
| Registro de refeição | Entrada única com abas (buscar, foto, voz, código de barras, recentes, favoritos, receitas); recentes em primeiro lugar; confirmação com total visível. | MyFitnessPal, MacroFactor, Yazio, Lifesum, Cronometer | MealLogger já cobre foto/voz/texto/busca/código de barras/receitas; falta "recentes" e "favoritos" na porta de entrada e a refeição do horário pré-selecionada. | Proposta `14` |
| Atualização de peso | Cartão de peso na tela inicial com "+" que abre folha de 1 campo, data = hoje, salva e atualiza gráfico na hora; tendência suavizada separada do peso bruto. | MacroFactor, Yazio, Withings, Samsung Health | Peso em 3 interações a partir do Início (Bloco 24), sem exigir bioimpedância; mostrar "peso atual × composição corporal (data)". | Proposta `11` |
| Calendário | Visão semanal com chips coloridos por modalidade; tocar no dia mostra lista + botão "adicionar"; recorrência com seletor de dias da semana. | Garmin Connect, Strava, Apple Fitness | Calendário unificado já existe; padronizar cores por modalidade e o painel do dia com ações. | Proposta `13` |
| Histórico | Lista cronológica com filtro por tipo, cartão resumido e detalhe sob demanda. | Strava, Garmin Connect, Hevy | Histórico já existe; revisar filtros e ações (repetir treino, ver detalhes, excluir sessão). | Proposta `12` |
| Personalização | Preferências em "Perfil", mas ajustes frequentes (unidades, dias de treino) a um toque; onboarding curto com complementação depois. | Fitbod, Freeletics, Nike Training Club | Onboarding progressivo (Bloco 49) com "concluir depois" onde a regra permitir. | Proposta `18` |
| Feedback visual | Toast curto após salvar, com desfazer; skeletons em vez de spinners; estados vazios com 2–3 ações. | Todos os citados | Padronizar toast/estado vazio/skeleton no design system (Bloco 52–56). | Proposta `19` |
| Onboarding | 3–5 telas, perguntas em linguagem natural, barra de progresso, pular o que não é obrigatório. | Freeletics, Nike Training Club, Yazio | Diferenciar obrigatório/recomendado/opcional na anamnese atual. | Proposta `18` |
| Dados do relógio | Tela "Dispositivos" com estado conectado/última sincronização/erro em linguagem simples e botão "sincronizar agora". | Garmin Connect, Strava, Samsung Health | Health Connect, Strava e Mi Fitness já existem; padronizar o painel de status (Bloco 41). | Proposta `15` |
| Coach/IA contextual | Botão "perguntar" dentro do contexto (treino, refeição) com respostas curtas e ação sugerida. | Fitbod (explicação de ajuste), MacroFactor (explicação da meta) | Coach já tem roteador e portão de ações; expor entradas contextuais e resposta em formato resumo → recomendação → ação. | Proposta `17` |

## 2. O que NÃO adotar

- Trocar a identidade visual (laranja EDN / Volt já decidido no APEX V14) por paletas de concorrentes.
- Esconder módulos avançados (Digital Twin, Autopilot, Central de Dados): no mercado eles não existem; aqui são diferenciais e devem ficar no Nível 3 do progressive disclosure, não sumir.
- Gamificação agressiva (streaks punitivos): o app já tem conquistas e XP; manter sem bloquear fluxos.
- Edição silenciosa de prescrição: concorrentes permitem mudar tudo sem regra; aqui as validações do motor de prescrição e as versões de plano são preservadas.

## 3. Lacunas de referência a confirmar com inspeção real

1. Tempo médio para registrar uma série no Hevy/Strong (meta de referência para o `24`).
2. Fluxo exato de recorrência no Garmin Connect (dias, horário, fim) para calibrar o Bloco 36.
3. Como o MacroFactor apresenta "peso de hoje" × "tendência" sem confundir o usuário (Bloco 27).
