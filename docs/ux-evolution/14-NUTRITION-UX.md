# 14 — Nutrição: registro rápido, revisão e metas

## 1. Resumo

A Nutrição já tem o motor mais completo do app (foto, voz, texto, código de barras, busca com TACO/TBCA/Open Food Facts, receitas, rascunho offline), mas a porta de entrada custa 5 a 7 toques, está fora da barra inferior e o card do Início não é clicável. Há um defeito grave: na segunda abertura do registro, a tela "✅ Refeição registrada" da refeição anterior fica presa e as linhas novas ficam ocultas. A meta recalculada "aguarda sua confirmação" sem nenhum botão para confirmar. O vocabulário (TDEE, TMB, Nutrition Score, Calibração metabólica) e strings sem acento afastam quem só quer registrar o almoço. A proposta reorganiza a tela por prioridade do dia, cria a entrada rápida com recentes e refeição do horário, adiciona fração consumida e data retroativa, e devolve o botão de confirmar meta. Nada da busca, dos motores de cálculo nem do Nutrition Vision 3.0 é refeito.

**Evidência nova (WhatsApp, 2026-12-08 14:06–14:14).** Olhando o card "Hoje 0 / 1.964 kcal", o usuário perguntou: "Como eu apago esse trem? Esses 1900, metas de calorias". Orientado a pedir ao Coach, respondeu: "Ele não muda. Ele só faz lá mesmo" (o Coach responde, mas nada muda). O mesmo print mostra "Decisão nutricional · Dados insuficientes · Balanço calórico: Déficit forte · Próxima ação: Coletar mais dados" com zero refeições registradas. Isso origina a proposta N-12 e o defeito DN-9, e a ação `adjust_nutrition_target` do `17`.

## 2. O que existe hoje

| id | Funcionalidade | Onde | Evidência | Situação |
|---|---|---|---|---|
| N1 | Foto (1–3 ângulos, consentimento, perguntas, ingredientes ocultos) | modal MealLogger | `src/components/edn/meal-logger.tsx:293-326, 481-491, 573-588` | Funciona; 6–7 toques |
| N2 | Voz | idem | `meal-logger.tsx:328-336` | Depende de SpeechRecognition |
| N3 | Texto livre | idem | `meal-logger.tsx:500, 504` | Botão "Texto" fica **acima** do campo; Enter não envia |
| N4 | Busca manual (TACO/TBCA/OFF/receitas) | idem | `meal-logger.tsx:116-132, 507-514` | Funciona; **não refazer** |
| N5 | Recentes (alimentos) | — | — | **Não existe**; só "Refeições habituais" (4 templates, `:91-95, 449-456`) |
| N7 | Favoritos | — | — | **Não existe** |
| N9 | Código de barras | idem | `barcode-input.tsx`, `meal-logger.tsx:170-179` | Funciona; fração inteira/metade/quarto só aqui |
| N10 | Data retroativa / copiar ontem | — | `meal-logger.tsx:362-363` | **Não existe**; `log_date` sempre hoje |
| N11 | Editar/excluir refeição | TodayMeals | `today-meals.tsx:32-55` | Só quantidade e exclusão, só hoje, sem desfazer |
| N12 | Histórico 7 dias | MealHistory | `meal-history.tsx` | Somente leitura |
| N15 | Plano, Nutrition Score, sinais | página | `nutricao/page.tsx:409-566` | Visível; jargão |
| N16 | Análise avançada (momento, demanda, simulador) | `<details>` | `page.tsx:569-692` | Recolhida (bom) |
| N17 | Nutricionista IA | aba padrão "Coach IA" | `page.tsx:127, 704-865` | Aba padrão vazia até clicar "Analisar" |
| N19 | Consistência e Calibração metabólica | aba Evolução | `page.tsx:966-967` | Escondidas na última aba |
| N20 | Registrar peso | botão "Peso" | `page.tsx:358-360, 1135-1166` | 3 toques; não recalcula metas (ver `11`) |
| N21 | Confirmar nova meta (`pendingTargets`) | — | `autopilot-card.tsx:155-167` só em `cardio/page.tsx:1139` | **Sem UI na Nutrição** |
| — | Estado `loading` | página | `page.tsx:98, 221` | Declarado, **nunca renderizado**: mostra "0 kcal" e "Meta ainda não definida" enquanto carrega |
| — | Erros de infraestrutura | toasts | `analyze-meal/route.ts:39, 71`; `meal-logger.tsx:211` | "API key not configured" chega ao atleta |

## 3. Jornadas: atual × proposta

| Jornada | Hoje (toques) | Proposta (toques) | Redução | Como |
|---|---|---|---|---|
| Registrar refeição por foto (mobile) | Mais → Nutrição → Registrar → Foto → câmera → Confirmar = **6–7** | "+" global → Foto (câmera abre direto) → Confirmar = **3** | −55 % | Central de ações com atalho de câmera; refeição do horário pré-selecionada |
| Repetir o café de sempre | Mais → Nutrição → Registrar → chip habitual → Confirmar = **5** | "+" → "Refeição" → tocar no recente → Confirmar = **3** (ou 2 pela aba Nutrição) | −40 % | Recentes/favoritos no topo da folha |
| Registrar por texto | **5 + digitação**, botão fora de ordem | "+" → Refeição → digitar + Enter → Confirmar = **3 + digitação** | −40 % | Campo de texto no topo, Enter envia |
| Confirmar nova meta calculada | **Impossível** | Card "Nova meta sugerida" → Ver comparação → Aplicar = **2** | novo | UI para `pendingTargets` já existente no servidor |
| Registrar refeição de ontem | **Impossível** | Folha → "Quando?" → ontem/hora → Confirmar = **+1** | novo | Campo de data/hora recolhido |
| Comi metade do prato (foto) | **Impossível** | Chip "metade" na revisão = **+1** | novo | Reuso dos chips já usados no código de barras |
| Corrigir refeição já salva | Só quantidade | Tocar na refeição → folha de revisão completa → Salvar = **2** | — | Reabre o MealLogger em modo edição |
| Ver quanto falta no dia | Rolar até o card Hoje (1º lugar, bom) | Card Hoje mantido; também no Início (card Nutrição clicável) | — | Card do Início com link |

Meta de tempo: registro por foto de ~45 s para ~25 s (sem contar análise da IA); por recente de ~30 s para ~10 s. A medição é tarefa do `25`.

## 4. Wireframes

### 4.1 Tela Nutrição (mobile, carregada)

```
┌──────────────────────────────────┐
│ Nutrição                 [Peso ⚖]│
├──────────────────────────────────┤
│ HOJE  ter 8 dez                   │
│  1.640 / 2.300 kcal  faltam 660   │
│  ◔ Prot 98/160g  ◑ Carb  ◕ Gord   │
│  ─ Café  420 kcal ·  Almoço 1.220 │
│  ┌──────────────────────────────┐ │
│  │  ＋ Registrar refeição        │ │  ← CTA 52 px, Volt
│  └──────────────────────────────┘ │
├──────────────────────────────────┤
│ SUA PRÓXIMA AÇÃO                  │
│ Faltam 62 g de proteína. Um jantar│
│ com frango ou ovos resolve.       │
│ [Ver sugestões]  [Perguntar ao Coach]│
├──────────────────────────────────┤
│ NOVA META SUGERIDA        (se houver)│
│ 2.300 → 2.180 kcal/dia            │
│ Motivo: peso em queda há 2 sem.   │
│ [Comparar]            [Aplicar]   │
├──────────────────────────────────┤
│ Suas metas                      ▸ │
│ Últimos 7 dias                  ▸ │
│ Ferramentas (receitas, utensílios)▸│
│ Análise avançada                ▸ │
└──────────────────────────────────┘
```

Nível 1: Hoje + ação. Nível 2: metas, histórico, ferramentas. Nível 3: análise avançada (momento, demanda, simulador, Nutricionista IA, ajuste do gasto real).

### 4.2 Folha "Registrar refeição" (mobile)

```
┌──────────────────────────────────┐
│ ─── Registrar refeição      ✕    │
│ [Café] [Almoço●] [Lanche] [Jantar]│  ← pré-seleção pela hora
│ Quando: hoje 12:40        alterar │
├──────────────────────────────────┤
│ 🔍 Digite ou descreva ("arroz,   │
│    feijão e frango") ⏎           │
├──────────────────────────────────┤
│ [📷 Foto] [🎙 Voz] [▦ Código]     │
├──────────────────────────────────┤
│ RECENTES                          │
│ ↺ Café: pão, ovo, café   420 kcal │
│ ↺ Whey + banana          310 kcal │
│ ★ Marmita frango         640 kcal │
└──────────────────────────────────┘
```

Estados: **vazio** (sem recentes) mostra "Suas refeições frequentes aparecem aqui depois do primeiro registro"; **carregando** mostra skeleton de 3 linhas; **offline** mostra faixa "Sem internet: foto e texto ficam guardados e são analisados quando voltar" com o campo e a busca local ainda ativos; **erro de análise** mantém o alerta atual "Não consegui ler bem a foto" com as três saídas.

### 4.3 Revisão antes de confirmar

```
│ Estimativa — confira as porções   │
│ 640 kcal (faixa 560–720) · 42 g P │
│ Quanto você comeu? [tudo●][¾][½][¼]│  ← novo, para foto/texto
│ ───────────────────────────────── │
│ Arroz branco cozido  150 g  ▾ 🗑  │
│   195 kcal · trocar por…          │
│ Frango grelhado       120 g  ▾ 🗑  │
│ + ingrediente  + azeite  + bebida │
│ ───────────────────────────────── │
│ [Confirmar refeição]              │
│ ⓘ 1 item sem valor: busque na base│  ← motivo do botão desabilitado
```

### 4.4 Desktop (sidebar Principal › Nutrição)

Duas colunas: esquerda com Hoje + ação + nova meta; direita com metas, 7 dias e ferramentas. A folha de registro vira diálogo central de 560 px. Mesmas regras de estado.

## 5. Propostas

**N-01 · Nutrição na barra inferior e card do Início clicável**
Problema: 3 toques mínimos até o CTA; card "Nutrição hoje" sem link. Evidência: `bottom-nav.tsx:11-16`; `dashboard/page.tsx:235`. Causa: escolha de navegação. Solução: aba "Nutrição" na barra (decisão do `09`); StatsCard com `href`. Benefício: 1 toque. Impacto: alto. Esforço: P. Risco: baixo. Preservado: tudo. Mockup: 22-J06. Aprovação: da tela inicial à folha de registro em ≤ 2 toques.

**N-02 · Entrada rápida com recentes, favoritos e refeição do horário**
Problema: padrão sempre "Almoço"; sem recentes de alimentos; templates só aparecem sem linhas. Evidência: `meal-logger.tsx:57, 91-95, 449-456`. Causa: escopo. Solução: pré-seleção por faixa de hora (05–10 café, 11–14 almoço, 15–18 lanche, 19–23 jantar); lista "Recentes" de refeições e itens dos últimos 14 dias (derivada de `food_logs`, sem tabela nova); favorito marcável por estrela (pode usar `user_meal_templates` existente com flag). Benefício: repetição em 2–3 toques. Impacto: alto. Esforço: M. Risco: baixo. Preservado: busca, templates, análise. Mockup: 22-J07. Aprovação: repetir refeição habitual em ≤ 3 toques.

**N-03 · Campo de texto no topo, Enter envia, botão "Texto" removido**
Problema: botão acima do campo, Enter inerte. Evidência: `meal-logger.tsx:500, 504`. Causa: ordem visual. Solução: campo único "digite ou descreva" com `onKeyDown` Enter; busca e descrição no mesmo campo (busca local primeiro, "analisar como descrição" como segunda opção). Esforço: P. Mockup: 22-J07. Aprovação: usuário em teste digita e aperta Enter sem procurar botão.

**N-04 · Fração consumida para qualquer entrada**
Problema: "comi metade" só para embalagem. Evidência: `meal-logger.tsx:568`. Solução: chips tudo/¾/½/¼ aplicados ao total da revisão (multiplica quantidades). Esforço: P. Preservado: cálculo por item. Aprovação: fração reflete em kcal e macros antes de confirmar.

**N-05 · Data e hora da refeição editáveis**
Problema: sempre agora. Evidência: `meal-logger.tsx:362-363`. Solução: linha "Quando: hoje 12:40 · alterar" com seletor; limite de 7 dias para trás (regra a confirmar). Impacto: aderência e calibração ficam corretas. Esforço: P. **Mudança funcional leve** (grava `log_date` diferente de hoje; `food_logs` já tem a coluna). Aprovação: registro de ontem aparece no histórico de ontem.

**N-06 · Edição completa pós-registro e desfazer exclusão**
Problema: só quantidade; sem desfazer. Evidência: `today-meals.tsx:32-55`. Solução: tocar na refeição reabre o MealLogger em modo edição; excluir mostra toast com Desfazer (5 s). Esforço: M. Preservado: `food_logs`. Aprovação: trocar alimento de refeição salva em ≤ 2 toques.

**N-07 · Card "Nova meta sugerida" com Comparar/Aplicar**
Problema: texto "aguarda sua confirmação" sem botão. Evidência: `nutrition-autopilot.ts:500`; `autopilot-card.tsx:155-167` não renderizado na Nutrição. Causa: card removido da tela. Solução: ler `pendingTargets` do GET `/api/autopilot` e exibir card com meta atual × nova, motivo e botões; Aplicar faz o POST já existente. Esforço: P. Preservado: lógica de estabilidade de metas. Mockup: 22-J06. Aprovação: usuário confirma nova meta sem abrir o Coach.

**N-08 · Ordem das seções por prioridade do dia**
Problema: utensílios, receitas, histórico e correções entre a ação e as metas; Calibração na última aba; aba padrão "Coach IA" vazia. Evidência: `page.tsx:402-407, 127, 966-967`. Solução: Hoje → Próxima ação → Nova meta → Metas → 7 dias → Ferramentas → Análise avançada (recolhida, inclui Nutricionista IA e ajuste do gasto real). Esforço: P. Só visual/estrutura. Aprovação: ordem conforme wireframe 4.1.

**N-09 · Uma só fonte de metas na tela**
Problema: card Hoje e Plano usam meta confirmada; aba Coach IA usa `computeNutritionTargets` sem ela e peso padrão 80 kg. Evidência: `nutrition-coach/route.ts:50-56`; `autopilot/route.ts:207-209`. Causa: rota paralela. Solução: Nutricionista IA recebe a meta vigente e o peso canônico como entrada (sem alterar a fórmula). **Mudança funcional (exige aprovação)**. Esforço: M. Aprovação: os três lugares mostram o mesmo número.

**N-10 · Estados de carregamento, erro e offline**
Problema: `loading` nunca renderizado; autopilot falha em silêncio; erros de infraestrutura no toast. Evidência: `page.tsx:98, 182, 221, 381`; `meal-logger.tsx:211`. Solução: skeleton do card Hoje; ErrorState com "Tentar de novo"; mapa de erros do servidor para frases ("A análise está indisponível agora. Use texto ou busca."), nunca o texto cru. Esforço: P–M. Componentes do `19`. Aprovação: nenhum texto com "API", "key", "Vercel", "migração" visível.

**N-11 · Linguagem natural e acentuação**
Ver glossário (§7) e lista de strings sem acento em `page.tsx:769-1125`. Esforço: P. Só visual.

**N-12 · Meta de calorias e macros editável, pausável e explicada**
Problema: o usuário quer "apagar" ou mudar os 1.964 kcal e não encontra como; o Coach também não muda ("Ele só faz lá mesmo"). Evidência: nenhum campo `calorie_target` em nenhuma tela; `pendingTargets` sem botão (`autopilot-card.tsx:155-167` só renderizado em `cardio/page.tsx:1139`); texto "aguarda sua confirmação" em `nutrition-autopilot.ts:500`; Coach só tem `set_goal` (`workout-action-types.ts:2-31`). Causa: a meta é escrita apenas pelo motor; não há superfície de edição nem de pausa. Solução: na linha da meta do card Hoje, menu com três ações: **Ajustar** (editar kcal e proteína, com a faixa segura sugerida pelo motor pré-exibida e aviso ao sair dela: "Abaixo de 1.700 kcal o app não recomenda; quer continuar?"), **Usar meta calculada** (volta ao valor do Autopilot) e **Pausar meta** (oculta o alvo e os anéis sem apagar refeições nem histórico; o card passa a mostrar só o consumido). Benefício: o usuário controla o número que vê; o motor continua como referência. Impacto: alto. Esforço: M. Risco: meta manual fora da faixa; mitigado pelo aviso e pelo registro da origem ("definida por você em dd/mm"). Preservado: cálculo do Autopilot, `pendingTargets`, estabilidade de metas. Mockup: 22-J06. **Mudança funcional (exige aprovação):** escrita em `profiles.calorie_target`/macros a partir da UI e nova política de bloqueio do alvo (meta manual ou pausada não é sobrescrita pelo motor até o usuário voltar a "Usar meta calculada"). Critério de aprovação: usuário altera ou pausa a meta em ≤ 3 toques e a tela reflete na hora, com a origem visível.

### Defeitos (corrigir independentemente da reformulação)

| # | Defeito | Evidência | Correção |
|---|---|---|---|
| DN-1 | **P0** Segunda abertura mostra "✅ Refeição registrada" anterior e esconde linhas novas | `nutricao/page.tsx:398`; `meal-logger.tsx:421-430, 520, 538` | Chamar `reset()` ao fechar e ao reabrir (`useEffect` em `controlledOpen`) |
| DN-2 | Trocar unidade mantém o número (150 g → 150 un); vazio vira 0 | `meal-logger.tsx:553-556` | Converter pela medida caseira quando existir; validar vazio |
| DN-3 | Estado vazio cita "+ Refeição" que não existe; modal morto | `page.tsx:887, 1169-1220` | Remover texto e modal, ou religar ao MealLogger |
| DN-4 | Barra de proteína com `protein_g_per_kg*4` % | `page.tsx:923` | Calcular % das kcal de proteína sobre o total |
| DN-5 | Total some quando um item tem 0 kcal; botão desabilitado sem motivo | `meal-logger.tsx:428, 590` | Mostrar total parcial + aviso "1 item sem valor" |
| DN-6 | Strings sem acento (Prescricao, Previsao, Plato, Superavit, Deficit, Proteina, Tendencia…) | `page.tsx:769-1125` | Corrigir |
| DN-7 | Unidades cruas "colher_sopa", "colher_cha", "xicara", "file" | `meal-logger.tsx:555` | Rótulos "colher de sopa", "colher de chá", "xícara", "filé" |
| DN-8 | Endpoints órfãos `/api/nutrition/log-meal`, `/api/nutrition-diagnosis` | — | Remover ou documentar |
| DN-9 | "Decisão nutricional" mostra "Balanço calórico: Déficit forte" e "Próxima ação: Coletar mais dados" com **zero refeições** e badge "Dados insuficientes" (print de 2026-12-08) | `nutrition-decision-card.tsx:19-29, 49` | Só exibir balanço e diagnóstico com dados mínimos (3 dias de refeições); abaixo disso, estado "Registre 3 dias de refeições para ver o diagnóstico" com botão Registrar. Nunca rotular déficit a partir de ausência de registro |

## 6. Classificação

- **Só visual:** N-08, N-11, DN-6, DN-7.
- **Interação:** N-01, N-02, N-03, N-04, N-06, N-07, N-10.
- **Defeitos:** DN-1 a DN-5, DN-8, DN-9.
- **Mudança funcional (exige aprovação):** N-05 (data retroativa), N-09 (fonte única de metas no Nutricionista IA), N-12 (meta editável/pausável: escrita em `profiles.calorie_target` e política de bloqueio), favoritos se exigirem coluna nova.

## 7. Glossário de termos trocados

| Hoje | Proposto | Onde aparece |
|---|---|---|
| TDEE | gasto calórico diário estimado | `page.tsx:458-459`, `autopilot-card.tsx:151` |
| TMB | gasto em repouso | `page.tsx:421, 458` |
| Nutrition Score | nota do dia (0–100) | `page.tsx:525, 591` |
| Calibração metabólica / Calcular TDEE real | ajuste do gasto real / "Calcular meu gasto real" | `metabolic-calibration-card.tsx:35, 38` |
| Demanda de hoje /100 | quanto seu corpo pede hoje | `page.tsx:609-611` |
| Precisão N% | confiança da estimativa | `page.tsx:417` |
| Superavit/Deficit de | acima da meta / abaixo da meta | `page.tsx:798-799` |
| Principal limitador | o que mais está segurando seu resultado | `nutrition-decision-card.tsx:49` |
| Ciclagem de Carboidratos | mais carboidrato nos dias de treino | `page.tsx:807` |
| BF Atual / % BF | gordura corporal | `page.tsx:988, 1048` |
| Prescricao de Macros | suas metas de proteína, carboidrato e gordura | `page.tsx:777` |
| Open Food Facts · não verificado | rótulo enviado por usuários (não verificado) | `nutrition-sources.tsx:19-25` |
| faixa a–b | entre a e b kcal | `meal-review.tsx:58` |

## 8. O que NÃO muda

Nutrition Vision 3.0 (análise de foto, perguntas, multi-ângulo, consentimento, modelos), busca de alimentos e ranking de fontes (edn_base, TACO, TBCA, OFF, estimativa), fórmulas de TMB/TDEE, Autopilot e estabilidade de metas, Theil–Sen do peso, tabelas `food_logs`, `foods`, `user_recipes`, `user_meal_templates`, fila offline e rascunhos, portão de confirmação de metas (`pendingTargets` só aplica com clique do usuário).
