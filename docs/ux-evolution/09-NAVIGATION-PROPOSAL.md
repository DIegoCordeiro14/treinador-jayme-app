# 09 — Proposta de navegação

## 1. Android (e web estreita, < md)

### 1.1 Barra inferior

```
┌───────────────────────────────────────────────┐
│  🏠 Início   🏋 Treinos   📅 Calendário   🍽 Nutrição   ☰ Mais  │
└──────────────────────┬────────────────────────┘
                       │  botão flutuante "+" (56 px), acima da barra, à direita
```

| Item | Rota | Por quê na barra |
|---|---|---|
| Início | /app/dashboard | o dia |
| Treinos | /app/treinos | tarefa diária principal |
| Calendário | /app/calendario | planejar, registrar, ver a semana |
| Nutrição | /app/nutricao | várias vezes ao dia |
| Mais | gaveta | tudo o mais, agrupado |

**Saem da barra:** Coach (vira ícone no cabeçalho de todas as telas + botões contextuais + "Mais › Inteligência") e Evolução ("Mais › Acompanhamento" + cards do Início). Nenhuma rota é removida.

Alvo de 56 px, rótulo sempre visível (sem só ícone), item ativo com cor Volt e `aria-current="page"`. Mantém `pb-safe`.

### 1.2 Botão global "+" (central de ações rápidas)

Abre um bottom sheet com 7 ações, cada uma reaproveitando um componente existente:

| Ação | Abre | Componente atual reutilizado | Interações até salvar |
|---|---|---|---|
| Registrar peso | folha de 1 campo | novo `WeightSheet` (usa a gravação da Nutrição) | 2 |
| Registrar refeição | `MealLogger` | `components/edn/meal-logger.tsx` | 2 + entrada |
| Registrar atividade | folha única multimodal | `activity-sheets.tsx` (unificada com o formulário do Cardio) | 3 |
| Agendar atividade | folha de agendamento | `activity-sheets.tsx:146-257` | 4 |
| Bioimpedância | diálogo atual | `evolucao/page.tsx:1180-1300` | — |
| Condição ou exame | modal atual | `condicoes/page.tsx` / `medical-exams.tsx` | — |
| Perguntar ao Coach | `/app/ia` com contexto da tela | `ia/page.tsx` | 1 |

Ordem adaptativa: as 3 ações mais usadas pelo usuário sobem (contagem local), o resto fixo. Fecha com voltar do Android, Esc e toque fora. Durante treino em execução, o "+" some (modo imersivo mantido, `mobile-nav.tsx:23`).

### 1.3 Cabeçalho

```
┌───────────────────────────────────────────────┐
│ ‹  Título da tela                 🤖   🔔   👤 │
└───────────────────────────────────────────────┘
```

- **Título da tela** sempre (hoje é fixo "Coach EDN", `header.tsx:33`). Passa a receber `title` de cada página.
- **‹ Voltar** só em telas de detalhe (treino-dia, executar, importar, detalhe de corrida). Vai para a tela anterior real (`router.back()` com fallback), não fixo para o dashboard como em `historico/page.tsx:172`.
- **🤖 Coach** abre o chat com o contexto da tela ("Sobre este treino…"). É a nova porta do Coach.
- **🔔 Sino** só aparece quando houver notificação real; hoje não tem ação (`header.tsx:39-41`). Até existir entrega de notificações, remover.
- **☰** sai do cabeçalho (duplicava o "Mais", `header.tsx:21`).

### 1.4 Gaveta "Mais"

```
ACOMPANHAMENTO   Evolução · Cardio e corrida · Histórico · Condições físicas
INTELIGÊNCIA     Coach EDN · Central de Dados
COMUNIDADE       Feed · Ranking · Equipes · Desafios · Conquistas
CONFIGURAÇÕES    Perfil · Dispositivos e sincronização · Atualizações (Android)
                 Sair
```

Acessibilidade: `role="dialog"`, `aria-modal`, foco vai para o primeiro item ao abrir e volta ao botão ao fechar, `inert` no conteúdo de trás (hoje `aria-hidden` com links focáveis, `mobile-drawer.tsx:66-75`), `<nav aria-label="Mais opções">`. Voltar do Android fecha (já existe, `:28-40`).

### 1.5 Botão voltar do sistema

| Contexto | Comportamento |
|---|---|
| Bottom sheet / gaveta / diálogo aberto | fecha o sheet (já há `pushState` na gaveta; padronizar no `BottomSheet` do `19`) |
| Tela de detalhe | volta à tela anterior |
| Raiz de aba (Início, Treinos…) | volta para Início; em Início, sai do app (padrão Android) |
| Execução de treino | pede confirmação se houver séries registradas (hoje `window.confirm`, `executar:998`) |
| Corrida em andamento | mantém o tratamento atual (`running-tracker.tsx:313`) |

## 2. Web (≥ md)

### 2.1 Sidebar

```
┌ 240 px ───────────────┐
│ ⚡ Coach EDN           │
│ [ + Registrar       ]  │  ← abre a mesma central de ações (popover)
│ [ 🔍 Buscar  Ctrl+K  ] │  ← opcional (fase 2)
│                        │
│ PRINCIPAL              │
│  Início                │
│  Treinos               │
│  Calendário            │
│  Nutrição              │
│ ACOMPANHAMENTO         │
│  Evolução              │
│  Cardio e corrida      │
│  Histórico             │
│  Condições físicas     │
│ INTELIGÊNCIA           │
│  Coach EDN             │
│  Central de Dados      │
│ COMUNIDADE             │
│  Feed · Ranking · Equipes · Desafios · Conquistas
│ CONFIGURAÇÕES          │
│  Perfil                │
│  Dispositivos e sincronização
│                        │
│ 👤 Nome · Sair         │
└────────────────────────┘
```

- Entre `md` e `lg` continua o trilho de 76 px só com ícones (já existe, `sidebar.tsx:33`), com `title` e `sr-only`; o "+ Registrar" vira só ícone.
- "Atualizações" **não aparece** na web (`nav-config` ganha `platforms: ['android']`).
- `ActiveSessionBar` ajusta `left` ao trilho de 76 px (hoje `left-[calc(15rem+…)]`, `active-session-bar.tsx:56`).

### 2.2 Atalhos de teclado (desktop)

| Atalho | Ação |
|---|---|
| Ctrl/⌘ + K | busca global (opcional) |
| Ctrl/⌘ + Shift + N | central de ações |
| G depois I / T / C / N | ir para Início / Treinos / Calendário / Nutrição |
| Esc | fecha sheet, popover, diálogo |

### 2.3 Busca global (opcional, fase posterior)

Índice local: telas e grupos do menu, ações do "+", exercícios (nome e músculo), alimentos (busca já existente em `/api/nutrition/foods`), planos. Resultado agrupado por tipo; Enter abre. Não substitui as buscas locais nem a busca de alimentos recém-melhorada; só as aponta.

## 3. Implementação prevista em `nav-config.ts` (descrição, sem código)

Uma única lista continua sendo a fonte da sidebar, da gaveta e da barra. Cada item ganha: `group` (Principal, Acompanhamento, Inteligência, Comunidade, Configurações), `bottomBar: boolean`, `platforms`, `title` (para o cabeçalho), `parent` (para o "‹" e breadcrumb na web). Rotas antigas continuam válidas. O `header.tsx` passa a ler o `title` da rota ativa.

## 4. Fluxo de navegação (resumo; diagramas completos em `diagrams/`)

```
Atual:    Início ─┬─ Treinos ─ [id] ─ executar
                  ├─ Coach
                  ├─ Evolução
                  └─ Mais ─┬─ Calendário / Cardio / Nutrição / Exercícios / Histórico /
                           │  Condições / Dados / Feed / Ranking / Equipes / Desafios / Conquistas /
                           └─ Perfil ─ "Atualizar peso" → Evolução (aba bio) → Registrar Bioimpedância

Proposto: Início ─┬─ card Peso → folha Peso (3 interações)
                  ├─ Treinos ─ treino-dia (edição inline, ⋯) ─ executar
                  ├─ Calendário ─ dia ─ Registrar / Agendar
                  ├─ Nutrição ─ Registrar (recentes) ─ revisar ─ confirmar
                  ├─ "+" ─ 7 ações (mesmas folhas)
                  ├─ 🤖 ─ Coach com contexto
                  └─ Mais ─ Acompanhamento / Inteligência / Comunidade / Configurações
                             └─ Dispositivos e sincronização (novo endereço do status do relógio)
```

## 5. Critérios de aceitação da navegação

1. Toda tela tem título no cabeçalho (celular) e `<title>` (web).
2. Registrar peso, refeição e atividade a partir de qualquer tela: ≤ 3 interações até salvar (peso) e ≤ 2 até o formulário (as outras).
3. Nenhuma rota do `03` fica sem caminho de menu ou link contextual (exceto `/app/debug/health`, que passa a ser restrita).
4. Gaveta e sheets: fecham com voltar do Android, Esc e toque fora; foco gerenciado; `inert` no fundo.
5. "Atualizações" não aparece na web.
6. Barra inferior some apenas em `/executar` (modo imersivo mantido).
7. Testes de regressão `27` R-03 passam: todas as 18 rotas atuais continuam acessíveis por URL direta.

## 6. Classificação das mudanças

| Tipo | Itens |
|---|---|
| Só visual | título no cabeçalho; rótulos dos grupos; sino oculto |
| Interação | barra inferior nova; "+"; gaveta reagrupada; voltar real; atalhos |
| Defeitos | ☰ duplicado; `aria-hidden` focável; `left` do trilho; Atualizações na web; debug sem guarda |
| Mudança funcional (exige aprovação) | busca global (nova superfície); restrição de acesso ao debug (política) |
