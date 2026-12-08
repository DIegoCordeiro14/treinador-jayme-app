# 13 — Relatório de validação da proposta V14

Data: 01/12/2026 · Referência do app: `main` @ `524ccd3`. Ferramentas: Playwright/Chromium local sobre `file://` (nenhuma chamada a serviços reais), scripts em `tools/`.

## O que foi testado e onde

| Ambiente | O que foi validado | Resultado |
|---|---|---|
| **Navegador desktop** (Chromium, 1440×900, 768, 1024, 1920) | 54 telas (51 jornadas + Mais, Design system, Galeria), 196 estados | 0 rolagem horizontal; 0 erro de JavaScript |
| **Emulação móvel** (Chromium, 412×915, 320, 360, 390; sem toque real) | os mesmos 196 estados | 0 rolagem horizontal |
| **Android real** | **não testado** — protótipo é HTML; o app nativo não é alterado nesta etapa | — |

A emulação de navegador **não** é homologação Android. A lista do que exige aparelho está em `10-WEB-ANDROID-PARITY.md` e `12-ACCEPTANCE-CRITERIA.md`.

## Validação automatizada (`tools/capture-v14.mjs` → `validation/report.json`)

| Verificação | Resultado (392 capturas: 196 estados × Android e Web) |
|---|---|
| Rolagem horizontal em 412 e 1440 px | 0 |
| Rolagem horizontal em 320, 360, 390, 768, 1024, 1920 px | 0 em todas |
| Botões/links/switches/rádios/abas sem nome acessível | 0 |
| Campos sem rótulo | 0 |
| Texto visível < 11 px | 0 |
| Alvos de toque < 24 px (fora de links em texto e checkbox dentro de rótulo) | 0 |
| Erros de JavaScript | 0 |
| Imagens da galeria/comparativos que não carregam | 0 (`GAL`, 3 abas) |

Correções feitas a partir da validação, durante o trabalho: tabelas largas roláveis no celular; grade com `minmax(0,1fr)`; semana do calendário empilhada no celular; textos de 10 px → 11 px; ícones sem dimensão; contorno de foco programático; aviso "Sem conexão" que aparecia online; selo do cabeçalho do treino oculto abaixo de 360 px; botão longo com quebra.

## Interações demonstráveis no protótipo
- Navegação lateral (Web) e barra inferior + menu Mais (Android), idênticos à arquitetura real.
- Seletor de estado em cada jornada (`#/J12?state=pausado`, etc.); tema Laranja EDN × Volt.
- Folhas (bottom sheets) que fecham com **voltar do navegador/Android** (`popstate`) e com Esc: desconforto, sair do treino, série extra, adicionar exercício, programar treinos, registro manual de cardio, excluir atividade, conversas, excluir conta, voltar durante a corrida.
- Refeição por foto (`J26`, estado "itens identificados"): porções e preparo editáveis **recalculam** energia e proteína; remover item recalcula.
- Toasts de simulação; nenhum dado sai do navegador.

## Contraste e cor
Medidos por cálculo (fórmula WCAG e ΔE em deuteranopia) — tabelas em `04-UX-UI-AUDIT.md` §3.1 e `08-DESIGN-SYSTEM.md`. Não houve medição automatizada de contraste por elemento renderizado.

## Cobertura funcional do protótipo (verificação independente, item a item)
Fonte: `02b-V14-COVERAGE.csv`, `02c-V14-COVERAGE-SUMMARY.md` (2ª rodada).

| | Quantidade | Denominador | % |
|---|---|---|---|
| Funcionalidades reais **COMPLETAS** no protótipo | 65 | 166 | **39,2%** |
| COMPLETAS + PARCIAIS | 166 | 166 | 100% |
| AUSENTES | 0 | 166 | 0% |
| Propostas do V13 exibidas sem rótulo | 0* | 24 | — |

\* A 2ª rodada encontrou 1 (F-176, seletores "De/Até" em J29) e 5 vazamentos de texto; todos foram rotulados/corrigidos depois (patch final), sem nova rodada de verificação independente.

**Por que não 100% completas:** 101 funcionalidades estão representadas, mas faltam ações secundárias ou estados (ex.: excluir plano e descartar treino usam aviso simples em vez da folha de confirmação real; mostrar/ocultar senha; seletor de distância da projeção de prova; "como chegamos nos números" da nutrição). A lista priorizada está em `02c`, §3. Elas não mudam a arquitetura da proposta e serão fechadas na implementação, contra o código real.

## Limitações
- Protótipo usa dados sintéticos; capturas "atual" vêm da conta de teste sintética (`comparisons/current/`).
- Mídia de exercícios no protótipo é ilustrativa (placeholder), porque **não existe** mídia aprovada (0/134).
- Sem teste com leitor de tela real (TalkBack/NVDA); apenas nomes acessíveis e ordem de foco verificados por script.
