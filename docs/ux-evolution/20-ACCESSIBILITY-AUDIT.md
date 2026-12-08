# 20 — Auditoria de acessibilidade (WCAG 2.2 AA)

**Resumo.** A base é boa: foco visível global, `prefers-reduced-motion`, zoom liberado e tokens com contraste medido. As falhas estão nos detalhes repetidos: 239 textos de 10 px, dezenas de alvos abaixo de 44 px, controles sem nome (sino, lixeiras, avatar, toggles de senha), seis diálogos caseiros sem `role`/foco/Esc, gaveta "fechada" que continua focável, uma live region atualizada a cada segundo e estado indicado só por cor em vários lugares. Nada disso exige mudar motores; tudo se resolve nos componentes canônicos do `19`. Status por critério: **ok**, **falha**, **não verificado** (precisa de leitor de tela ou aparelho). Auditoria por leitura de código em `main@dd873e5`; nenhuma ferramenta automática foi rodada.

---

## 1. Checklist por critério

| Critério WCAG 2.2 | Status | Evidência | Observação |
|---|---|---|---|
| 1.1.1 Conteúdo não textual | **falha** | ícones lucide sem `aria-hidden` no drawer (`mobile-drawer.tsx:116`); emojis como único indicador (`exercise-card.tsx:24-36`; `safety-status-card` 🟢🟡🔴; `meal-logger.tsx:41, 544`) | Emoji precisa de texto ao lado |
| 1.3.1 Informação e relações | **falha** | labels sem `htmlFor` no reset (`reset-password/page.tsx:134, 146, 152`); input do modal "esqueci a senha" sem label (`login/page.tsx:173-177`); `<nav>` do drawer sem `aria-label` (`mobile-drawer.tsx:93`) | |
| 1.4.1 Uso da cor | **falha** | severidade de desconforto só por cor, sem `aria-pressed` (`executar/page.tsx:1089`); status de treino por cor no calendário celular (pontos, `calendario/page.tsx:463-469`); avisos "Working −N%" na cor da marca (`athlete-central.tsx:142`) | Regra APEX "estado nunca só por cor" não aplicada |
| 1.4.3 Contraste mínimo | **falha parcial** | medalhas bloqueadas `opacity-60` sobre `zinc-400` ≈ 3,9:1 (`conquistas/page.tsx:124`); `.section-label` `#546E7A` sobre Midnight (não medido); tokens principais ok (`globals.css:12-27`) | Medir com axe após DS-01/DS-04 |
| 1.4.4 Redimensionar texto | **ok** | zoom liberado (`layout.tsx:57`) | |
| 1.4.10 Reflow | **não verificado** | layout mobile-first; testar a 320 px e 400 % | |
| 1.4.11 Contraste não textual | **não verificado** | bordas sem token (`19` T6) | |
| 1.4.12 Espaçamento de texto | **falha provável** | 238 `text-[10px]`, 1 `text-[9px]` | 12 px mínimo (`19` DS-05) |
| 2.1.1 Teclado | **falha** | input de upload `className="hidden"` dentro de `<label>` (`condicoes/page.tsx:147-150`); drag-and-drop do calendário sem alternativa por teclado (há "Reagendar", ok) | |
| 2.1.2 Sem armadilha de teclado | **ok** | Radix Dialog gerencia; sheets caseiros não prendem mas também não guiam | |
| 2.4.3 Ordem do foco | **falha** | gaveta fechada com `aria-hidden` mas links focáveis, sem `inert` (`mobile-drawer.tsx:66-75`); foco não vai para a gaveta ao abrir | |
| 2.4.6 Cabeçalhos e rótulos | **falha** | header móvel sempre "Coach EDN", sem título de tela (`header.tsx:33`); "Ver plano" com dois destinos (`dashboard/page.tsx:205, 299`) | `PageHeader` (`19` DS-08) |
| 2.4.7 Foco visível | **ok** | `:focus-visible` 2 px Volt (`globals.css:239-242`) | |
| 2.4.11 Foco não obscurecido | **não verificado** | `ActiveSessionBar` e banner OTA fixos no rodapé (`active-session-bar.tsx:306`; `apk-update-banner.tsx:53`) podem cobrir foco | |
| 2.5.3 Rótulo no nome | **falha** | botões só ícone: excluir plano (`[id]/page.tsx:448-450`), remover exercício (`:509-511`), lixeiras de condições e exames (`condicoes:163`; `medical-exams:103-104`) | |
| 2.5.5 / 2.5.8 Tamanho do alvo (AA 24 px; meta do projeto 44 px) | **falha** | lista em §3 | |
| 3.2.3 Navegação consistente | **falha** | ☰ e "Mais" abrem o mesmo menu (`header.tsx:21`; `bottom-nav.tsx:48`); "voltar" ora para dashboard fixo (`historico/page.tsx:172`), ora `router.back()` | |
| 3.3.1 Identificação de erro | **falha parcial** | erros em toast que somem; validação da refeição só por toast (`activity-sheets.tsx:90-92`); campos obrigatórios sem marcação visual | |
| 3.3.2 Rótulos ou instruções | **falha** | unidades cruas `colher_sopa`, `xicara` (`meal-logger.tsx:555`); "Confirmar refeição" desabilitado sem dizer por quê (`:590`) | |
| 3.3.4 Prevenção de erro | **falha** | remover exercício sem confirmação (`[id]/page.tsx:211-214`); "Substituir" marcado por padrão (`:106`); "Descartar" corrida sem confirmação (`running-tracker.tsx:550`) | `18` §2.4 |
| 4.1.2 Nome, função, valor | **falha** | sino sem `onClick` nem `aria-label` (`header.tsx:39-41`); avatar sem nome (`:42`); toggles de senha sem `aria-label` (`login:112-115`; `register:129-135, 155-161`); botão de colapso sem `aria-expanded` (`three-layer-panel.tsx:32, 82`); X do modal de condição sem `aria-label` (`condicoes:214-219`) | |
| 4.1.3 Mensagens de status | **falha** | `ActiveSessionBar` com `role=status aria-live=polite` atualizada a cada 1 s (`active-session-bar.tsx:39-43, 53-54`); toasts sonner ok | Live region só para eventos, não para cronômetro |
| Diálogos (1.3.1/2.4.3/4.1.2) | **falha** | 6 sheets com `role="dialog"` manual sem focus trap, Esc inconsistente, sem `aria-modal` (`calendario:761`, `cardio:1318`, `ia:459`, `executar:1455`, `activity-sheets:42`, `activity-enrich-sheet:83`); modal de condição sem `role` (`condicoes:214`); Radix Dialog ok em 5 telas (`dialog.tsx:43-45`) | `BottomSheet`/`ConfirmDialog` (`19`) |
| Movimento (2.3.3) | **ok** | `prefers-reduced-motion` 0,01 ms (`globals.css:244-251`) | |
| Leitor de tela (TalkBack/NVDA) | **não verificado** | nenhuma sessão com leitor nesta etapa | Plano em §4 |
| Escala de fonte do Android | **não verificado** | WebView herda escala do sistema; testar a 130 % e 200 % | |

---

## 2. Nomes acessíveis ausentes (lista para correção)

| Controle | Arquivo:linha | Nome proposto |
|---|---|---|
| Sino do header (sem ação) | `header.tsx:39-41` | remover até existir notificação; se ficar, `aria-label="Notificações"` |
| Avatar → Perfil | `header.tsx:42` | `aria-label="Abrir perfil"` |
| Hambúrguer | `header.tsx:21-27` | `aria-label="Abrir menu"`, `aria-expanded` |
| Excluir plano | `treinos/[id]/page.tsx:448-450` | texto "Excluir plano" ou `aria-label` |
| Remover exercício | `[id]/page.tsx:509-511` | "Remover {exercício}" |
| Lixeira condições / exames | `condicoes:163`; `medical-exams:103-104` | "Remover condição {região}" / "Excluir exame" |
| Toggles de senha | `login:112-115`; `register:129-135, 155-161` | "Mostrar senha" / "Ocultar senha" |
| X dos modais | `condicoes:214-219` | "Fechar" |
| Refresh do briefing | `daily-briefing-panel.tsx:89` | "Atualizar briefing" |
| Colapsos | `three-layer-panel.tsx:32, 82` | `aria-expanded`, `aria-controls` |
| Chips de severidade | `executar/page.tsx:1089` | `aria-pressed` |
| Ícones decorativos | `mobile-drawer.tsx:116` e demais | `aria-hidden="true"` |

---

## 3. Alvos de toque abaixo de 44 px

| Controle | Tamanho aproximado | Arquivo:linha |
|---|---|---|
| Sino | ~36 px | `header.tsx:39` |
| Avatar | 32 px | `header.tsx:43` |
| Hambúrguer | ~36 px | `header.tsx:24-30` |
| Logout sidebar/drawer | ~30 px | `sidebar.tsx:90`; drawer `p-2` ícone 14 |
| Refresh briefing | ~34 px | `daily-briefing-panel.tsx:89` |
| "Ver plano" / "Ver todas" | `min-h-[32px]` | `dashboard/page.tsx:299, 326` |
| Links da Central do Atleta | 11 px sem altura mínima | `athlete-central.tsx:130-133` |
| `Button size="sm"` | 32 px | `button.tsx:26` |
| Remover exercício | ícone 3,5 | `[id]/page.tsx:509-511` |
| Lixeira condições | ~32 px | `condicoes/page.tsx:163` |
| "ver original" | `min-h-[32px]` | `condicoes:167` |
| "Registrar condição" | 36 px | `condicoes:197` |
| "Ver"/lixeira exames | 36 px | `medical-exams.tsx:103-104` |
| Botões de desconforto | `py-2 text-xs` | `executar:1089` |
| "Depois"/X banner OTA | pequenos | `apk-update-banner.tsx:70-83` |
| "ver" alerta da fila | `min-h-[32px]` | `offline-queue-flusher.tsx:44` |
| ✕ de série na execução | pequeno | `executar:1346-1348` |

Já em conformidade: barra inferior 56 px; Perfil, Feed, Equipes 44 px.

---

## 4. Plano de correção

| Prioridade | Itens | Critério de verificação | Ferramenta |
|---|---|---|---|
| **A-01 · P0** | Upload inacessível por teclado (`condicoes:147-150`); gaveta focável quando fechada (`mobile-drawer.tsx:66-75`) | Tab percorre só o visível; upload abre com Enter/Espaço | axe (`aria-hidden-focus`), teclado |
| **A-02 · P1** | Nomes acessíveis (§2) | 0 violações `button-name`, `link-name`, `label` | axe, Lighthouse a11y ≥ 95 |
| **A-03 · P1** | Diálogos: migrar 6 sheets + modal de condição para `BottomSheet`/`ConfirmDialog` com `aria-modal`, focus trap, Esc, voltar do Android, `inert` no fundo | Foco entra no diálogo ao abrir e volta ao gatilho ao fechar | teclado, TalkBack |
| **A-04 · P1** | Alvos ≥ 44 px (§3); Button 44/52 | Lighthouse "tap targets" 100 | Lighthouse mobile |
| **A-05 · P1** | Texto ≥ 12 px (239 ocorrências) | 0 `text-[10px]`/`text-[9px]` | grep + revisão visual |
| **A-06 · P1** | Estado não só por cor: `aria-pressed`, ícone/texto em status do calendário, avisos fora da cor da marca | Toda cor de estado tem texto ou ícone | revisão manual, simulação de daltonismo |
| **A-07 · P1** | Live region do cronômetro: `aria-live="off"` no tempo; anunciar só eventos (série concluída, descanso acabou) | TalkBack não repete a cada segundo | TalkBack, NVDA |
| **A-08 · P2** | Contraste: medalhas bloqueadas, `.section-label`, bordas | ≥ 4,5:1 texto, ≥ 3:1 não textual | axe, Contrast Checker |
| **A-09 · P2** | Labels e `htmlFor` nos formulários de auth; unidades legíveis; motivo do botão desabilitado | Todo input com label associado | axe |
| **A-10 · P2** | `PageHeader` com título por tela; `aria-label` no `<nav>`; "voltar" consistente | Título anunciado ao trocar de tela | TalkBack, NVDA |
| **A-11 · P2** | Reflow a 320 px / 400 %; escala de fonte Android 130 % e 200 % | Sem corte horizontal; sem texto sobreposto | Chrome DevTools, aparelho |
| **A-12 · P3** | Ícones decorativos `aria-hidden`; emojis com texto | Leitor não lê emoji solto | TalkBack |

### Rotina de verificação proposta

1. **Automático a cada PR:** axe-core via Playwright nas rotas principais (login, início, treinos, execução, calendário, nutrição, perfil); meta 0 violações sérias/críticas.
2. **Lighthouse mobile** nas mesmas rotas: acessibilidade ≥ 95, tap targets 100.
3. **Manual por onda do roadmap (`28`):** 1 sessão com TalkBack (Android) e 1 com NVDA (desktop) seguindo as 15 tarefas do `25`.
4. **Daltonismo:** simulação (deuteranopia, protanopia) nas telas de calendário e Início.

---

## 5. Propostas numeradas (formato padrão)

| # | Problema | Evidência | Causa | Solução | Benefício | Impacto | Esforço | Risco | Preservado | Mockup | Critério de aprovação |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A-01 | Teclado não alcança upload; gaveta fechada focável | §4 | `display:none` em input; falta `inert` | `sr-only` no input; `inert` + `hidden` na gaveta | Uso por teclado e leitor | Alto | P | Nenhum | fluxo de upload | — | axe sem `aria-hidden-focus` |
| A-02 | Controles sem nome | §2 | ícones sem rótulo | `aria-label` ou texto visível | Leitor de tela funcional | Alto | P | Nenhum | — | 22 §Treino | axe `button-name` 0 |
| A-03 | Diálogos caseiros | §1 | sem componente | `BottomSheet`/`ConfirmDialog` (`19` DS-12) | Foco e Esc previsíveis | Alto | M | Baixo | conteúdo dos sheets | 21/22 §PADRÕES | foco entra/sai corretamente |
| A-04 | Alvos pequenos | §3 | Button 40 px | 44/52 px | Toque em movimento | Alto | M | Baixo (layout) | — | todos | Lighthouse tap targets 100 |
| A-05 | Texto 10 px | `19` T2 | hábito | 12 px mínimo | Leitura | Alto | M | Baixo | — | todos | 0 ocorrências |
| A-06 | Estado só por cor | §1 1.4.1 | design | ícone/texto + `aria-pressed` | Daltonismo e leitor | Médio | P | Nenhum | lógica de status | 22 §Calendário | revisão sem cor passa |
| A-07 | Live region ruidosa | `active-session-bar.tsx:39-54` | `aria-live` no cronômetro | `aria-live="off"` no tempo; anunciar eventos | Leitor usável no treino | Médio | P | Nenhum | cronômetro | — | TalkBack silencioso entre eventos |
| A-08 | Contraste | §1 1.4.3 | opacidade sobre cinza; hex | tokens e opacidade revista | Leitura | Médio | P | Nenhum | — | — | ≥ 4,5:1 |
| A-09 | Formulários sem label/instrução | §1 1.3.1, 3.3.2 | omissões | labels, `htmlFor`, unidades em PT, motivo do desabilitado | Menos erro | Médio | P | Nenhum | validações | 22 §Nutrição | axe `label` 0 |
| A-10 | Sem título por tela | `header.tsx:33` | prop nunca passada | `PageHeader` | Orientação | Alto | P | Nenhum | — | 22 todos | título em todas as telas |
| A-11 | Reflow e escala não testados | — | — | sessão de teste a 320 px/400 % e 200 % Android | Confiança | Médio | P | Nenhum | — | — | sem corte horizontal |
| A-12 | Emojis e ícones lidos pelo leitor | §1 1.1.1 | — | `aria-hidden`, texto ao lado | Leitura limpa | Baixo | P | Nenhum | — | — | TalkBack não lê emoji solto |

## 6. Classificação

**Só visual:** A-05, A-08.
**Interação:** A-03, A-04, A-06, A-10, A-11.
**Defeitos:** A-01, A-02, A-07, A-09, A-12.
**Mudança funcional (exige aprovação):** nenhuma.

## 7. O que NÃO muda

Tokens de cor da marca (só contraste e semântica); lógica dos cronômetros e status; conteúdo dos diálogos; APIs. Tudo aqui é camada de apresentação e atributos ARIA.
