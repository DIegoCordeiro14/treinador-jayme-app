# 18 — Mockups APEX V14 · Multisport

Protótipo navegável: `prototype/index.html` (abrir no navegador; sem build). Alternância **Web / Android** no topo muda moldura, barra inferior e comportamento do voltar; `?state=` troca o estado de cada tela como no protótipo APEX V14. **Base visual: o protótipo APEX V14 (`docs/apex-v14/prototype/`) no tema Volt**, que é a identidade atual do app (logo Anilhas `#C8FA75`, commit `07b4c0e`; site `treinador-jayme-app.vercel.app`). Tokens do `08-DESIGN-SYSTEM.md` em modo Volt: `--bg #0E151D`, `--brand #C8FA75` / `--on-brand #101923`, `--cardio #79B8FF`, `--recovery #B6A2FF`, `--nutrition #5FD38E`, `--success #63D9C5`, texto Ice, bordas `--line-strong`; os mesmos helpers (`sheet()`, `prov()`, `callout()`, `metric()`). O alternador **Volt (atual) / Laranja (anterior)** no topo e `?theme=ember` existem só para comparação; nenhuma tela nova nasce laranja.

Cores de família (novas, com contraste ≥ 4,5 sobre Slate): força `--brand`; cardio `--cardio`; aquático `#5FB8FF`; luta `#FF8A5B`; funcional `#F5D04C`; coletivo/raquete `#36C98F`; mobilidade `--recovery`; desconhecida `--text-3` tracejado. **Estado nunca só por cor**: ícone + texto.

Decisões de UX que valem para todas as telas:
- Toda métrica mostra proveniência (fonte · quando · confiança) — regra APEX 6. Estimativa aparece com `tag-sim`-like "estimado".
- Ausência = "—" ou "sem dados", nunca 0 (regra 3). Métricas que a modalidade não tem **não aparecem** (natação não mostra pace/km de corrida; luta não mostra distância).
- Alvos ≥ 44 px; ações primárias 52–56 px; Android fecha folhas com voltar.
- Nenhuma mudança de plano acontece sem o `.action-card` de confirmação.

## Telas (M01–M18)

| ID | Tela | Rota no protótipo | Estados | O que mostra / decide |
|---|---|---|---|---|
| M01 | Calendário multiesportivo — mês | `#/calendario` | padrão · sem plano · offline | grade com densidade por dia (pontos coloridos por família), realizado cheio × planejado tracejado × a confirmar com ícone; barra de carga semanal (au) no topo |
| M02 | Calendário — semana | `#/calendario?state=semana` | padrão · conflito | colunas por dia com cartões de atividade lógica; faixa de carga por família; chip de conflito "funcional qui 19h × perna sex 07h" |
| M03 | Calendário — dia | `#/calendario?state=dia` | padrão · a confirmar | lista do dia; FAB "Registrar realizada" / "Agendar"; reconciliada mostra "Previsto 60 · Feito 54" |
| M04 | Registrar atividade realizada | `#/registrar` | passo 1 modalidade · passo 2 dados · offline | seletor por família (chips grandes), busca, "personalizada"; campos por família; RPE 1–10 com âncoras verbais; data retroativa; desconforto; nada obrigatório além de modalidade+duração |
| M05 | Agendar atividade | `#/agendar` | avulsa · recorrente | modalidade, nome, data/hora, duração, intensidade prevista, prioridade (6 opções com explicação), flexibilidade, local, objetivo, recorrência (M06) |
| M06 | Configuração de recorrência | `#/recorrencia` | semanal · personalizada · com término | dias da semana, intervalo, término (nunca/data/n vezes), pausa; prévia das próximas 6 ocorrências; aviso "nada é criado em massa" |
| M07 | Edição de recorrência | `#/recorrencia?state=editar` | só esta · esta e próximas · toda a série | folha com as três opções e consequência escrita de cada uma; "ocorrências já realizadas não mudam" |
| M08 | Atividade importada (genérica) | `#/atividade?state=importada` | classificada · a confirmar · dados insuficientes | cabeçalho com origem (app + dispositivo), tipo original preservado, chips de candidatas quando a confirmar; carga por dimensões; "o que o relógio não enviou" |
| M09 | Detalhe — natação | `#/atividade?state=natacao` | piscina · águas abertas · sem laps | distância, voltas, piscina, ritmo/100 m, SWOLF (só se houver braçadas), FC por zona; sem GPS nem pace/km |
| M10 | Detalhe — funcional | `#/atividade?state=funcional` | com exercícios · só duração | formato (AMRAP/EMOM…), rounds, exercícios/carga quando informados, músculos envolvidos → fadiga por região; sem conversão em séries |
| M11 | Detalhe — luta | `#/atividade?state=luta` | técnica · sparring | tipo de sessão (chips), rounds × tempo × descanso, pegada/superiores em destaque, FC; aviso quando FC contradiz "técnica" |
| M12 | Detalhe — outras modalidades | `#/atividade?state=coletivo` | futebol · tênis · yoga | campos mínimos; impacto articular visível quando houver condição física |
| M13 | Associação planejado × realizado | `#/reconciliar` | auto · sugerida · ambígua | cartão duplo "Planejado 19:00 Funcional 60 min" ↔ "Relógio 19:05 Exercise class 54 min · score 0,78"; botões "É a mesma" / "São diferentes"; ambígua lista as 2 candidatas |
| M14 | Revisão de duplicidades | `#/duplicidades` | sugerida · resolvida | par lado a lado com origem de cada campo e o que será mesclado; "Nunca mesclo sozinho quando há dúvida" |
| M15 | Classificação de modalidade | `#/classificar` | categoria genérica · preferência lembrada | "Veio como Artes marciais — qual?" chips BJJ/Judô/Muay Thai/…; toggle "lembrar para este relógio"; tipo original sempre visível |
| M16 | Carga esportiva semanal | `#/carga` | padrão · dados insuficientes | barras empilhadas por família (au), ACWR interno, dimensões (cardiovascular/neuromuscular/pegada…), planejado × realizado; método e confiança por sessão |
| M17 | Interferência entre atividades | `#/interferencia` | sem conflito · moderado · alto | linha do tempo da semana com âncoras fixas; conflitos com gravidade/confiança/resolução; proposta de reorganização como `.action-card` |
| M18 | Planejamento integrado + diagnóstico de sync + histórico | `#/planejamento`, `#/sync`, `#/historico` | — | semana montada em volta das âncoras; última sincronização, permissões faltantes, apps de origem vistos, "o que o HC não entrega"; histórico filtrável por família/origem/estado |

## Android (BLOCO 34) — diferenças implementadas no protótipo
- Barra inferior de 5 itens (Hoje · Treino · **Atividades** · Coach · Perfil); calendário vive em Atividades.
- Folhas (`sheet`) com alça; voltar do sistema fecha a folha antes de navegar.
- Registro rápido: FAB → modalidade recente em um toque → duração por stepper → salvar (3 toques); RPE opcional depois.
- Diagnóstico de sync como primeiro item da aba quando `permission_required`/`error`.
- Indicador de fila offline (`.offline-pill` já existente).

## Web (BLOCO 35)
- Layout de duas colunas (grade à esquerda, detalhe à direita), arrastar para reagendar, filtros persistentes, tabela de histórico exportável.
- Banner fixo "Dados do relógio chegam pelo app Android" quando não há sincronização recente.

## Mockups estáticos
As imagens em `mockups/` do APEX V14 foram geradas por captura automatizada (`docs/apex-v14/tools/capture-v14.mjs`) a partir do protótipo. Para este pacote, as telas vivem no protótipo navegável; a geração das JPGs usa o mesmo script apontando para `docs/multisport-intelligence/prototype/index.html` (comando documentado em `21`). Não foram geradas nesta entrega para não depender de navegador headless nesta sessão.
