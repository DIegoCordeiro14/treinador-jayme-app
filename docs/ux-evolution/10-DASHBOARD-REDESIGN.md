# 10 — Redesenho do Início

## 1. Diagnóstico do Início atual

Server Component `force-dynamic` com 11 consultas em 3 rodadas sequenciais (`dashboard/page.tsx:55-83, 112-116, 165-169`), mais cards client-side que buscam sozinhos. Ordem atual e problemas:

| # | Bloco atual | Problema | Evidência |
|---|---|---|---|
| 1 | "Hoje: {treino}" + "Iniciar treino" + "Ver plano" | "hoje" em UTC; "Ver plano" vai para a lista | `page.tsx:127-147, 195, 205` |
| 2 | Chips (sequência, volume, treinos no mês) | informativo, sem ação | `:209-213` |
| 3 | "Primeiros passos" | ok, condicional | `:215-229` |
| 4 | 4 StatsCards (Peso, Sono, Nutrição, Cardio) | **não clicáveis**; peso de 3 fontes | `:232-237`; `stats-card.tsx` sem href |
| 5 | Treino de Hoje / Cardio / Descanso | 2º "Iniciar treino"; "hoje" no fuso local (pode divergir do bloco 1) | `workout-today-client.tsx:7-31` |
| 6 | Semana atual | dias não clicáveis | `weekly-calendar-strip.tsx` |
| 7 | **Central do Atleta — EDN 360** | NBA + limitador + "Seu momento" + **AOS** + qualidade dos dados + ponto fraco: até 4 ações e 3 notas num card; jargão; `<a href>` com recarga total; `.catch(() => null)` | `athlete-central.tsx:88-174` |
| 8 | **Briefing Diário** | mais uma ação (`todayAction`), "pts na liga", `dangerouslySetInnerHTML` | `daily-briefing-panel.tsx:74-143` |
| 9 | Status de treinamento | ok (card clicável) | `safety-status-card.tsx:25` |
| 10 | Composição corporal | peso da bio sem data | `:253-284` |
| 11 | `<details>` Plano ativo e sessões | "Ver plano" (desta vez para o detalhe) | `:288-330` |
| 12 | `<details>` Análise detalhada → painel de 3 camadas | duplo colapso; "Camada 1/2/3"; "Prontidão N/100"; 3 "prescrições" | `:332-339`; `three-layer-panel.tsx` |

Resultado: **6 "próximas ações" e 5 pontuações** concorrendo; 2 CTAs iguais; 2 cálculos de "hoje"; nada clicável onde o usuário quer agir (peso, nutrição).

## 2. Princípios do novo Início

1. **Orientado ao dia:** a primeira dobra responde "o que eu faço hoje?" em uma frase e um botão.
2. **Uma próxima ação.** Um só bloco, escolhido por prioridade, com "por quê" expansível. Os demais motores alimentam esse bloco ou ficam no nível 3.
3. **Cards que fazem alguma coisa.** Tocar em Peso abre a folha de peso; em Nutrição abre registrar; em Sono abre Recuperação; em Cardio abre a semana.
4. **Linguagem natural** no nível 1 e 2; jargão só no nível 3, com glossário.
5. **Carrega visivelmente.** `loading.tsx` com skeleton da mesma forma; erro por bloco com "tentar de novo", nunca card que some.

## 3. Estrutura proposta

```
┌──────────────────────────────────────────── celular ─┐
│ Início                                     🤖  👤   │
├──────────────────────────────────────────────────────┤
│ Bom dia, Diego · quinta, 8 de dezembro               │
│ ┌──────────────────────────────────────────────────┐ │
│ │ HOJE · Treino B — Costas e bíceps · 6 exercícios │ │  ← nível 1
│ │ último treino há 2 dias                          │ │
│ │ [ ▶ Iniciar treino ]          Ver treino ›       │ │
│ └──────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────┐ │
│ │ SUA PRÓXIMA AÇÃO                                 │ │  ← uma só
│ │ Registre o peso: faz 9 dias desde a última vez   │ │
│ │ [ Registrar peso ]            por quê? ▾         │ │
│ └──────────────────────────────────────────────────┘ │
│ ┌────────────┐ ┌────────────┐ ┌───────────┐ ┌──────┐│
│ │ Peso       │ │ Nutrição   │ │ Recupera- │ │Cardio││  ← clicáveis
│ │ 85,0 kg    │ │ 1.240 /    │ │ ção       │ │ 12 km││
│ │ hoje·manual│ │ 2.180 kcal │ │ boa · 7h20│ │semana││
│ │ + registrar│ │ + registrar│ │ ver ›     │ │ ver ›││
│ └────────────┘ └────────────┘ └───────────┘ └──────┘│
│ SEMANA   S  T  Q  Q  S  S  D                         │
│          ✓  ✓  ·  ●  ○  ○  ○    3 de 4 treinos      │  ← dias clicáveis → Calendário
│ ▸ Plano ativo e últimas sessões                      │  ← nível 2
│ ▸ Ver análise completa (EDN 360, prontidão, camadas) │  ← nível 3
└──────────────────────────────────────────────────────┘
```

Desktop (≥ lg): duas colunas. Esquerda (8/12): Hoje, próxima ação, semana, plano/sessões. Direita (4/12): 4 cards em 2×2, Recuperação/Status de treinamento, análise completa recolhida. Mesma ordem de leitura.

## 4. Regra de "Sua próxima ação"

Um único seletor, determinístico, reutilizando `computeNextBestAction` (`lib/edn/next-best-action-engine.ts:40-61`) como fonte principal e os demais como insumos, sem mudar as regras dos motores:

| Prioridade | Fonte | Exemplo de texto (nível 1) | "Por quê" (nível 2) |
|---|---|---|---|
| Crítico | NBA (lesão, recuperação < 35, razão de carga alta) | "Hoje é dia de pegar leve: sua carga da semana subiu demais" | explicação do motor + link para Calendário |
| Importante | NBA (proteína < 85 %, platô) | "Faltam 60 g de proteína hoje" | só após 14h ou com ≥ 1 refeição (corrige H-091) |
| Recomendado | treino/cardio de hoje | some, porque o bloco "Hoje" já cobre | — |
| Opcional | peso há ≥ 7 dias | "Registre o peso: faz 9 dias" | — |
| Sem ação | briefing | frase do dia do briefing, sem botão | briefing completo no nível 3 |

Removidos do nível 1: "Principal limitador → ação", "Próxima melhor ação (AOS) · N % confiança", "Seu momento" (Working −N %, RIR ≥ N, PR), `todayAction` do briefing, as 3 "prescrições" do painel de camadas. Todos continuam existindo em "Ver análise completa", traduzidos (glossário no `19`).

## 5. Cards acionáveis

| Card | Valor (nível 1) | Origem única | Toque | Observação |
|---|---|---|---|---|
| Peso | último peso + "hoje · manual" / "há 3 dias · bioimpedância" | `canonicalWeight` com hora (11 §6.3) | folha "Registrar peso" | nunca mais mostra a bio como "peso" sem data |
| Nutrição | consumido / meta + "faltam X" | `food_logs` + meta confirmada | `MealLogger` | se meta pendente: "nova meta aguarda confirmação ›" |
| Recuperação | "boa / atenção / baixa" + sono | `computeRecoveryState` | Evolução › Recuperação | substitui "Sono" e absorve Status de treinamento quando houver condição ativa |
| Cardio | km da semana / meta | `cardio_sessions` (todas as modalidades, rotulado "atividades") | Cardio e corrida | corrige H-074 na apresentação |

## 6. Estados

| Estado | Comportamento |
|---|---|
| Carregando | `loading.tsx` com skeleton dos 5 blocos (sem spinner); cards client-side com skeleton do mesmo tamanho (sem layout shift) |
| Sem plano | bloco Hoje vira "Vamos montar seu plano" com 1 CTA; próxima ação = concluir anamnese (com o que falta) |
| Dia de descanso | "Hoje: descanso · próximo treino amanhã (Treino C)" + sugestão de cardio leve se o motor indicar |
| Erro em um bloco | o bloco mostra "Não carregou · Tentar de novo"; os outros seguem (hoje: some) |
| Offline | banner "Sem conexão: mostrando dados de {hora}"; registros vão para a fila; cards de IA escondem o "por quê" |
| Sem dados de relógio | Recuperação mostra "sem relógio conectado · conectar ›" (→ Dispositivos) |

## 7. Correções de defeito independentes da reformulação

| # | Defeito | Correção |
|---|---|---|
| DD-1 | "hoje" calculado em UTC no servidor e no fuso local no cliente | um só cálculo, no fuso do aparelho (passar `tzOffset` ou calcular no cliente) |
| DD-2 | dois "Iniciar treino" | um |
| DD-3 | "Ver plano" com dois destinos | "Ver treino" → treino-dia; "Todos os planos" → lista |
| DD-4 | `.catch(() => {})` → `null` | estado de erro por bloco |
| DD-5 | bioimpedância consultada 2× e perfil rebuscado | consolidar consultas (uma rodada) |
| DD-6 | sequência calculada só nas últimas 20 sessões | consultar o necessário |
| DD-7 | `<a href>` em vez de `<Link>` | `Link` |
| DD-8 | `fetch('/api/decisions/evaluate')` disparado e ignorado | remover ou usar |
| DD-9 | `dangerouslySetInnerHTML` com texto de IA | renderizador de markdown seguro já existente (`markdown-text.tsx`) |
| DD-10 | botão do painel sem `aria-expanded`; duplo colapso | um só colapso com `aria-expanded` |

## 8. O que NÃO muda

Os motores (`athlete-360`, `next-best-action-engine`, `daily-briefing`, `athlete-state`, `computeRecoveryState`), suas APIs e caches. Muda o que é mostrado no nível 1, a ordem, a linguagem e a acionabilidade dos cards.

## 9. Critérios de aceitação

1. Primeira dobra no celular (390×844): bloco Hoje + próxima ação + 4 cards visíveis sem rolar.
2. Exatamente **um** botão "Iniciar treino" e **uma** "Sua próxima ação".
3. Os 4 cards abrem a ação correspondente em 1 toque; peso salvo em 3 interações a partir do Início.
4. Nenhum termo do glossário do `19` (AOS, Working, RIR ≥, Camada, Prontidão N/100) aparece fora de "Ver análise completa".
5. Skeleton visível em < 100 ms de navegação; nenhum bloco desaparece em erro.
6. "Hoje" igual no cabeçalho e no card às 23h59 no fuso de Brasília.
7. Mockups: `21`/`22` J01; protótipo `23` tela Início com estados.
