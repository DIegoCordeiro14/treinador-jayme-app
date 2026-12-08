# 17 — Coach EDN: contexto, formato e ações

## 1. Resumo

O Coach tem o que importa: roteador por intenção, agentes especialistas, portão de confirmação para todas as ações e dupla confirmação para as destrutivas. Mas o roteador está anulado na prática (o cliente sempre envia `agentHint`, inclusive "geral"), os cartões de ação somem ao reabrir uma conversa, o prompt diz que o app "aplica e confirma com ✅" quando na verdade há um portão, e o Coach não é acessível de dentro de Treinos, Cardro ou Evolução. No Início, até cinco "próximas ações" de origens diferentes competem com o Briefing. Erros de infraestrutura ("Configure ANTHROPIC_API_KEY no Vercel", "Sem créditos Anthropic") chegam ao atleta. A proposta: Coach contextual por botão em cada módulo, resposta em três partes (resumo → recomendação → ação com botão), cartões persistidos, uma só "Sua próxima ação" no Início e duas ações novas pelo portão (registrar peso, ajustar meta), estas marcadas como mudança funcional. Roteador, agentes e portão não são refeitos.

## 2. O que existe hoje

| id | Item | Evidência | Situação |
|---|---|---|---|
| C1 | Chat `/app/ia` (SSE) | `src/app/app/ia/page.tsx` | Na barra inferior hoje; na proposta sai da barra (ver `09`) |
| C2 | Cartões Aplicar/Recusar | `components/ai/action-proposals.tsx:48-76` | Funciona; destrutivas pedem 2º toque (`coach-action-preview.ts:73-75`) |
| — | Portão de confirmação | `api/ai-coach/route.ts:235-254`; `coach-action-preview.ts:37-40` | Todas as ações exigem Aplicar, exceto `remember` não físico |
| — | Roteador `routeIntent` + agentes de apoio | `lib/ai-coach/coach-router.ts:32-53` | **Anulado**: cliente envia `agentHint` sempre (`ia/page.tsx:187`); servidor só injeta apoio se `!agentHint` (`route.ts:39, 66`) |
| — | `detectAgent` primeiro-match | `agents.ts:27-55` | Palavra "base" captura "com base em…" (`:30`) |
| — | Tipos de ação | `lib/edn/workout-action-types.ts:2-31` | Treino, calendário, cardio, saúde, `set_goal`, `remember`; **sem peso, sem kcal/proteína** |
| — | Entradas contextuais `?ask=` | `ia/page.tsx:138-145` | Só Nutrição e Início; `?ask` fica na URL e reenvia ao recarregar |
| — | Coach em Treino / Cardio / Evolução | — | **Não existe** |
| — | Cartões ao reabrir conversa | `ia/page.tsx:257` (`setProposalsByMsg({})`) | **Perdidos**; texto salvo diz "aguarda sua confirmação" |
| — | Prompt TRAINING_DIRECTIVE | `agents.ts:94` | Diz "O app aplica e confirma com ✅ Aplicado no app" (contradiz o portão) |
| — | Formato de resposta | `agents.ts:61-62`; `markdown-text.tsx` | Markdown livre, até 6 parágrafos; sem estrutura fixa |
| C3 | `/api/apply-action` legado | `app/api/apply-action/route.ts:13-20` | Sem confirmação no servidor; `add_cardio_goal` não grava; `apply_deload` grava 50 % fixo |
| C4 | Briefing diário | `daily-briefing-panel.tsx`; `api/daily-briefing/route.ts` | `dangerouslySetInnerHTML` (`:99, 106, 135`); fallback "reduza volume 50 %" contradiz o motor de deload |
| C5 | Next Best Action | `next-best-action-engine.ts:40-61`; `athlete-central.tsx:91-104` | Com "limitador", "AOS", `briefLine` e `todayAction`: até 5 ações concorrentes |
| — | Erros de infraestrutura | `ai-coach/route.ts:284-286`; `analyze-meal/route.ts:39` | Chegam ao atleta |
| — | Nutricionista IA estruturado | `nutricao/page.tsx:715-743` | Análise → Interpretação → Estratégia → Ação, **sem botão** |

## 3. Jornadas: atual × proposta

| Jornada | Hoje | Proposta | Redução |
|---|---|---|---|
| Perguntar sobre o exercício que estou fazendo | Sair do treino → Coach → digitar contexto = **3 + digitação** | Botão "Perguntar ao Coach" no exercício → pergunta pré-preenchida → enviar = **2** | −33 %, sem perder o treino |
| Trocar exercício pelo Coach | Coach → digitar "troca X por Y" → esperar → Aplicar = **3 + texto + espera** | Treinos › ⋯ › Trocar (sem IA, ver `12`) ou Coach contextual com proposta pronta = **2–3** | — |
| Confirmar ação proposta ontem | **Impossível** (cartões somem) | Reabrir conversa → cartão ainda lá → Aplicar = **2** | novo |
| "Atualizar meu peso para 85" | Coach responde texto; **nada grava** | Proposta `log_weight` 85 kg → Aplicar = **2** | novo (funcional) |
| Saber qual é a ação do dia | Início: NBA + limitador + AOS + briefing + decisão nutricional = **5 leituras** | Início: 1 bloco "Sua próxima ação" com botão = **1 leitura** | −80 % |
| Entender uma resposta longa | 6 parágrafos Markdown | Resumo (1 frase) → Recomendação (3 linhas) → Ação (botão) → "ver explicação" | leitura 3× menor |

## 4. Wireframes

### 4.1 Resposta do Coach (mobile)

```
┌──────────────────────────────────┐
│ Coach EDN                     ⋯  │
├──────────────────────────────────┤
│ Você: meu ombro incomodou no     │
│ desenvolvimento                  │
│                                  │
│ ┌ Coach ─────────────────────── ┐│
│ │ RESUMO                        ││
│ │ Dor no ombro em empurrar      ││
│ │ acima da cabeça pede ajuste.  ││
│ │                               ││
│ │ RECOMENDAÇÃO                  ││
│ │ Trocar desenvolvimento por    ││
│ │ elevação lateral por 2 sem.;  ││
│ │ anotar o ombro como cuidado.  ││
│ │                               ││
│ │ AÇÕES (nada foi alterado)     ││
│ │ ▢ Trocar exercício no dia B   ││
│ │   [Aplicar] [Recusar]         ││
│ │ ▢ Registrar cuidado: ombro    ││
│ │   [Aplicar] [Recusar]         ││
│ │                               ││
│ │ Por que ▸                     ││
│ └───────────────────────────────┘│
├──────────────────────────────────┤
│ [ Escreva ou fale…           🎙 ]│
└──────────────────────────────────┘
```

Estados: **carregando** três pontos + "pensando com seus dados"; **offline** faixa "Coach precisa de internet" (já existe) com entrada desabilitada; **erro** "Não consegui responder agora. Tentar de novo" (já existe), nunca a causa técnica; **ação falhou** "Não foi possível aplicar. Nada mudou. Tentar de novo".

### 4.2 Entrada contextual (dentro do treino)

```
│ Desenvolvimento com halteres      │
│ 3 × 8–12 · pare com 2 sobrando    │
│ [Perguntar ao Coach sobre este    │
│  exercício]                       │
```

Abre o Coach como folha inferior (não navega para fora do treino) com pergunta sugerida: "Estou no desenvolvimento com halteres, série 2. …". A sessão continua rodando por trás (ActiveSessionBar).

### 4.3 "Sua próxima ação" no Início (coordenar com `10`)

```
│ SUA PRÓXIMA AÇÃO                  │
│ Treino B hoje (peito e ombro).    │
│ Recuperação boa: dia de tentar    │
│ carga.                            │
│ [Iniciar treino]  [Por quê ▸]     │
│ ─ Bom dia, Diego. Ontem você bateu│
│   recorde no supino. (briefing)   │
```

Um só bloco: a ação vem de `computeNextBestAction` (prioridade CRÍTICO > IMPORTANTE > RECOMENDADO > OPCIONAL, já existente); o briefing vira a linha de saudação abaixo; limitador, AOS e `briefLine` ficam em "Por quê" (nível 2).

### 4.4 Desktop

Coach como painel lateral direito de 400 px aberto por ícone no cabeçalho, sobre qualquer tela, mantendo o contexto da tela à esquerda. Mesmas três partes.

## 5. Propostas

**CO-01 · Coach contextual em Treino, Cardio e Evolução**
Problema: sem entrada nesses módulos. Evidência: nenhum `/app/ia` em `treinos/*`, `cardio/*`, `evolucao/*`; `athlete-intelligence-panel.tsx:119` tem link mas o componente não é usado. Causa: entradas só no Início e Nutrição. Solução: botão "Perguntar ao Coach" em exercício, atividade e bloco de evolução; abre folha com contexto (`ask` pré-preenchido, mas **não enviado sozinho**: o usuário vê e toca enviar). Benefício: ajuda sem sair da tarefa. Impacto: alto. Esforço: M. Risco: baixo. Preservado: `/api/ai-coach`, `buildAthleteContext`. Mockup: 22-J40. Aprovação: pergunta contextual em ≤ 2 toques sem perder a sessão.

**CO-02 · Resposta em três partes com ação em botão**
Problema: Markdown livre; ação só em texto. Evidência: `agents.ts:61-62`; `nutricao/page.tsx:715-743` sem botão. Solução: prompt pede estrutura `resumo / recomendacao / explicacao` além das `actions` já estruturadas; o cliente renderiza as três partes e os cartões; explicação recolhida. Nutricionista IA passa a gerar `actions` compatíveis com o portão. Esforço: M (prompt + renderização). Preservado: `sanitizeActions`, tipos de ação. Aprovação: toda resposta com recomendação traz um botão ou diz "nenhuma ação necessária".

**CO-03 · Cartões de ação persistidos**
Problema: somem ao reabrir. Evidência: `ia/page.tsx:257`; `ai-coach/route.ts:254, 266`. Solução: gravar `proposals` junto da mensagem (coluna JSON na tabela de mensagens ou tabela própria) e reidratar ao abrir; estado aplicado/recusado também gravado. **Mudança funcional (exige aprovação)** por criar persistência. Esforço: M. Aprovação: proposta de ontem pode ser aplicada hoje, uma vez só.

**CO-04 · Roteador religado**
Problema: `agentHint` sempre preenchido anula `routeIntent` e os especialistas de apoio. Evidência: `ia/page.tsx:187`; `route.ts:39, 66`. Causa: `detectAgent` devolve `'geral'` em vez de `undefined`. Solução: cliente só envia `agentHint` quando o usuário escolhe um especialista explicitamente; caso contrário `undefined`. **Defeito.** Esforço: P. Risco: respostas mudam de agente (desejado); medir no `27`. Aprovação: pergunta mista recebe apoio de dois agentes.

**CO-05 · Prompt coerente com o portão**
Problema: "O app aplica e confirma com ✅ Aplicado no app". Evidência: `agents.ts:94`. Solução: "O app só aplica depois que o atleta tocar em Aplicar; nunca afirme que algo foi aplicado". **Defeito** de prompt. Esforço: P. Aprovação: nenhuma resposta afirma aplicação antes do clique.

**CO-06 · Uma só "Sua próxima ação" no Início**
Problema: até 5 ações concorrentes. Evidência: `athlete-central.tsx:91-164`; `daily-briefing-panel.tsx:133-136`; `nutrition-decision-card.tsx`. Solução: bloco único (4.3) com NBA como fonte; briefing vira saudação; demais em "Por quê". Esforço: M. Só exibição; os motores seguem. Mockup: 22-J04. Aprovação: um único botão de ação primária na primeira tela do Início. Ajustes de regra (NBA de proteína só após 14 h, `cardioPlannedToday` real, `trainedToday` em fuso local; `athlete-360/route.ts:433-446`) são **mudança funcional pequena (exige aprovação)**.

**CO-07 · Ações novas pelo portão: `log_weight` e `adjust_nutrition_target`**
Problema: "atualizar meu peso para 85" não grava; kcal/proteína só via `set_goal`. **Evidência de usuário (WhatsApp, 2026-12-08 14:06–14:14):** orientado a pedir ao Coach para mudar a meta de 1.964 kcal, o usuário relatou "Ele não muda. Ele só faz lá mesmo": o Coach responde em texto, mas não existe ação que altere a meta. Evidência no código: só `set_goal` em `workout-action-types.ts:2-31`; `agents.ts:66-76`; o legado `/api/apply-action` (que tem `set_calorie_target`) **não é chamado pelo chat**. Solução: dois tipos novos com prévia e Aplicar. Prévia de `adjust_nutrition_target`: "Meta de calorias: **1.964 → 2.200 kcal** · proteína mantida em 160 g · [Aplicar] [Recusar]", com aviso do motor quando o valor sair da faixa segura; ao aplicar, passa pelo mesmo `pendingTargets` e pela política de bloqueio da Nutrição (`14` N-12), gravando origem "definida por você via Coach". Prévia de `log_weight`: "Registrar peso 85,0 kg · hoje 14:10 · [Aplicar] [Recusar]". **Regra de honestidade:** enquanto um tipo de ação não existir ou estiver desabilitado, o Coach responde "Ainda não consigo mudar isso por aqui. Faça em **Nutrição › Ajustar meta**" com link para a tela, e **nunca** redige como se tivesse feito (reforça CO-05). **Mudança funcional (exige aprovação)**: amplia o conjunto de ações e escreve em metas. Esforço: M. Preservado: validações do motor; nada aplicado sem clique. Aprovação: as frases "atualiza meu peso para 85" e "muda minha meta para 2.200" geram cartão aplicável; qualquer pedido sem ação correspondente recebe a resposta com link, não uma afirmação de mudança.

**CO-08 · Mensagens de infraestrutura nunca ao atleta**
Problema: "Configure ANTHROPIC_API_KEY no Vercel", "Sem créditos Anthropic", "API key not configured". Evidência: `ai-coach/route.ts:284-286`; `analyze-meal/route.ts:39, 71`. Solução: servidor devolve código (`ai_unavailable`, `quota`), cliente mostra "O Coach está indisponível agora. Suas outras funções seguem normais." e registra o detalhe em log. Esforço: P. Aprovação: nenhuma string com "API", "key", "Vercel", "Anthropic", "créditos" na interface.

**CO-09 · Aposentar `/api/apply-action` legado ou passá-lo pelo portão**
Problema: aplica sem confirmação do servidor; `add_cardio_goal` stub; `apply_deload` 50 % fixo diverge do motor. Evidência: `apply-action/route.ts:13-20, 62-71, 76-81`. Solução: cards da Evolução passam a gerar propostas pelo `/api/coach-actions/apply`; legado desligado. **Mudança funcional (exige aprovação)**. Esforço: M. Aprovação: nenhuma ação aplicada fora do portão.

**CO-10 · Coach fora da barra inferior, acessível por ícone, botões e "Mais"**
Decisão do `09`: a barra ganha Calendário e Nutrição; o Coach fica no cabeçalho (ícone fixo em todas as telas), nas entradas contextuais e em "Mais". Esforço: P. Aprovação: Coach a 1 toque de qualquer tela.

### Defeitos

| # | Defeito | Evidência | Correção |
|---|---|---|---|
| DCo-1 | Roteador anulado | `ia/page.tsx:187`; `route.ts:39, 66` | CO-04 |
| DCo-2 | Prompt afirma aplicação automática | `agents.ts:94` | CO-05 |
| DCo-3 | `?ask=` reenvia ao recarregar | `ia/page.tsx:138-145` | Limpar query após envio; não enviar sozinho |
| DCo-4 | `dangerouslySetInnerHTML` com texto de IA | `daily-briefing-panel.tsx:99, 106, 135`; `ia/page.tsx:335-336` | Renderizar via `MarkdownText` |
| DCo-5 | "base" em `detectAgent` captura frases genéricas | `agents.ts:30` | Palavra-chave mais específica |
| DCo-6 | Briefing fallback "reduza volume 50 %" ≠ motor de deload | `daily-briefing/route.ts:86` | Usar parâmetros do motor |
| DCo-7 | `add_cardio_goal` responde sucesso sem gravar | `apply-action/route.ts:76-81` | CO-09 |
| DCo-8 | `fetch('/api/decisions/evaluate')` disparado e ignorado | `athlete-central.tsx:60` | Remover ou usar |
| DCo-9 | `athlete-intelligence-panel.tsx` morto | — | Remover |

## 6. Classificação

- **Só visual:** layout das três partes (sem mudar prompt), "Por quê" recolhido.
- **Interação:** CO-01, CO-02 (renderização), CO-06 (exibição), CO-08, CO-10, DCo-3.
- **Defeitos:** DCo-1 a DCo-9 (CO-04, CO-05 incluídos).
- **Mudança funcional (exige aprovação):** CO-02 (mudança de prompt para estrutura), CO-03 (persistência), CO-06 (regras do NBA), CO-07 (ações novas), CO-09 (desligar legado).

## 7. Glossário de termos trocados

| Hoje | Proposto |
|---|---|
| Próxima melhor ação (AOS) · N% confiança | Sua próxima ação |
| Principal limitador | O que mais está segurando seu resultado |
| Especializar com o Coach | Perguntar ao Coach |
| Aplicar próxima ação com o Coach | Ver com o Coach (sem envio automático) |
| sugestão(ões) conflitante(s) suprimida(s) por prioridade | (remover; detalhe em "Por quê") |
| Briefing Diário · Coach EDN | Bom dia / Boa tarde (saudação) |
| pts na liga | pontos da semana |
| Interpreta seus dados; os números vêm dos motores EDN | O Coach lê seus dados; os cálculos são do app |
| 1 alteração aguarda sua confirmação — nada foi aplicado ainda | (manter; está bom) |
| Iniciar semana de deload | Começar semana de recuperação |
| repete (FREQ=WEEKLY;BYDAY=TU) | toda terça |
| RPE | esforço de 1 a 10 |
| Chave de API inválida / Sem créditos Anthropic / API key not configured | O Coach está indisponível agora |

## 8. O que NÃO muda

`routeIntent` e os agentes (só voltam a ser usados), `buildAthleteContext`, `sanitizeActions` e os tipos existentes, `/api/coach-actions/apply`, portão de confirmação e dupla confirmação de destrutivas, `computeNextBestAction` e suas prioridades, `daily-briefing` (geração), modelos e `maxTokens`, memória (`remember`), limites de ação por mensagem. Nenhuma ação passa a ser aplicada sem clique do usuário.
