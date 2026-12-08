# 12 — Mockups Android (Capacitor, WebView, 360–412 px de largura) — 12 telas do bloco 97

> Mesmas convenções de `11-WEB-MOCKUPS.md`. Largura de referência 390 px, barra de status do sistema no topo,
> navegação inferior do app (`BottomNav`) quando a tela não é modal. Alvos ≥ 44 px. Gestos: toque = tocar/pausar;
> toque longo = nada (evita conflito com seleção); arrastar vertical sempre rola a página (o player não captura).
> Mesma composição está implementada no protótipo `prototype/index.html`.

---

## 1. Biblioteca

```
┌──────────────────────────────┐
│ 9:41            ▲ ▾ ▮ 87 %   │
│ ‹  Exercícios          🔍 ⚙  │
│ ◉Todos ○Peito ○Costas ○Ombros│ ← chips roláveis
│ ☐ Só com animação            │
│ ┌────────────┐ ┌────────────┐│
│ │╔══════════╗│ │┌──────────┐││
│ │║ M·TOCANDO║│ ││ M·poster │││
│ │║ Lado  ☁✓ ║│ ││   [▶]    │││
│ │╚══════════╝│ │└──────────┘││
│ │Supino Reto │ │Supino Halt.││
│ │Peito·Barra │ │Peito·Halt. ││
│ │♥         › │ │♡         › ││
│ └────────────┘ └────────────┘│
│ ┌────────────┐ ┌────────────┐│
│ │┌──────────┐│ │┌ ─ ─ ─ ─ ┐││
│ ││ M·poster ││ │ 🎬 YouTube ││ ← sem mídia aprovada: igual hoje
│ ││   [▶]  🔒││ │└ ─ ─ ─ ─ ┘││
│ │└──────────┘│ │Face Pull   ││
│ │Agachamento │ │Ombros·Cabo ││
│ └────────────┘ └────────────┘│
│ ┌────────────┐ ┌────────────┐│
│ │ …          │ │ …          ││
├──────────────────────────────┤
│  🏠   📅   🏋   📈   👤       │
└──────────────────────────────┘
Grid 2 colunas, mini 1:1 (≈ 165 px). Só o card mais visível toca; ao rolar, o anterior pausa e solta `src`.
```

## 2. Detalhes (rota própria, rolável)

```
┌──────────────────────────────┐
│ ‹  Supino Reto (barra)   ♥ ⋯ │
│╔════════════════════════════╗│
│║                            ║│
│║        F · loop 16:9       ║│
│║                            ║│
│║[▶] [1×] ◉Frente ○Lado  [⤢]║│
│╚════════════════════════════╝│
│ Fonte: equipe EDN · v2 · ☁✓  │
│                              │
│ Músculos                     │
│ ● Peitoral maior             │
│ ○ Tríceps  ○ Deltoide ant.   │
│ [Ver mapa muscular]          │
│                              │
│ ▾ Como executar              │
│  1. Deite no banco, pés…     │
│  2. Pegada um pouco mais…    │
│  3. Desça controlado até…    │
│ ▸ Dicas                      │
│ ▸ Erros comuns               │
│                              │
│ Alternativas                 │
│ [T] Supino Halt. [T] Máquina │
│                              │
│ [ Adicionar ao treino ]      │
└──────────────────────────────┘
Player "gruda" no topo (sticky) enquanto o texto rola? NÃO: ocuparia 1/3 da tela. Rola junto; botão flutuante
"▲ ver animação" aparece quando o player sai da tela.
```

## 3. Execução — mobile (animação compacta no topo + séries acessíveis)

```
┌──────────────────────────────┐
│ ‹ Treino A   ⏱ 18:42   2/7   │
│╔════════════════════════════╗│
│║      F compacto 16:8       ║│ ← ~195 px de altura; toque = pausar
│║ [▶] ◉Lado ○Frente [⤢]  ︿   ║│ ← ︿ recolhe para thumb de 56 px
│╚════════════════════════════╝│
│ Supino Reto (barra)  Meta 4×8│
│ ● Peitoral ○ Tríceps  ▸ Instr│
│ ┌────┬────────┬───────┬─────┐│
│ │Sér │Anterior│ Carga │Reps ││
│ ├────┼────────┼───────┼─────┤│
│ │ 1  │60×10   │[62,5 ]│[10 ]│✓│
│ │ 2  │60×9    │[62,5 ]│[ 9 ]│✓│
│ │ 3  │60×8    │[     ]│[   ]│○│ ← linha atual, destacada
│ │ 4  │—       │[     ]│[   ]│○│
│ └────┴────────┴───────┴─────┘│
│ [+ Série extra]  [Substituir]│
│                              │
│ Próximo: [T] Crucifixo incl. │
├──────────────────────────────┤
│ [     ✓ Concluir série 3    ]│ ← fixo no rodapé, 56 px, acima do teclado
└──────────────────────────────┘
Recolhido:
┌──────────────────────────────┐
│ ‹ Treino A   ⏱ 18:42   2/7   │
│ [T 56] Supino Reto (barra) ﹀ │ ← thumb + nome; ﹀ expande
│ ┌────┬────────┬───────┬─────┐│
│ …                            │
Regras: teclado numérico aberto → player recolhe sozinho (viewport reduz) e volta ao fechar. O timer de
descanso dispara ao concluir e não espera nada do player.
```

## 4. Edição de treino

```
┌──────────────────────────────┐
│ ‹ Editar Treino A    [Salvar]│
│ ⋮⋮ [T] Supino Reto   4×8  › │
│ ⋮⋮ [T] Crucifixo     3×12 ﹀ │
│   ┌────────────────────────┐ │
│   │ ┌──────────┐ Séries [3]│ │
│   │ │ M·poster │ Reps  [12]│ │
│   │ │   [▶]    │ Desc. [60]│ │
│   │ └──────────┘ Técnica ▾ │ │
│   │ Obs. do coach: _______ │ │
│   │ [Substituir] [Remover] │ │
│   └────────────────────────┘ │
│ ⋮⋮ [T] Tríceps corda 3×12 › │
│ [+ Adicionar exercício]      │
└──────────────────────────────┘
Arrastar pela alça ⋮⋮; o mini só existe no item expandido e nunca inicia sozinho durante um arraste.
```

## 5. Substituição (BottomSheet)

```
┌──────────────────────────────┐
│ (execução ao fundo, escura)  │
│┌────────────────────────────┐│
││ ──                          ││ ← alça
││ Substituir Supino Reto  ✕   ││
││ Mesmo grupo · mesmo padrão  ││
││ ┌────────────────────────┐  ││
││ │╔══════╗ Supino Halteres│  ││
││ │║M·ATV ║ Peito·Halt.·★  │  ││
││ │║ Lado ║ [  Escolher  ] │  ││
││ │╚══════╝                │  ││
││ ├────────────────────────┤  ││
││ │┌──────┐ Supino Máquina │  ││
││ ││M·pos.│ Peito·Máq.·★   │  ││
││ ││ [▶]  │ [  Escolher  ] │  ││
││ │└──────┘                │  ││
││ ├────────────────────────┤  ││
││ │┌ ─ ─ ┐ Flexão de braço │  ││
││ │ 🎬     Peito·Corpo·★    │  ││
││ │└ ─ ─ ┘ [  Escolher  ] │  ││
││ └────────────────────────┘  ││
││ Motivo ○Dor ○Ocupado ○Outro ││
│└────────────────────────────┘│
└──────────────────────────────┘
Sheet a 85 % da altura; o player da execução pausa ao abrir e retoma (se estava tocando) ao fechar.
```

## 6. Timer de descanso com próximo exercício

```
┌──────────────────────────────┐
│          DESCANSO            │
│                              │
│         ╭────────╮           │
│        ╱  01:12   ╲          │ ← anel de progresso lime
│        ╲          ╱          │
│         ╰────────╯           │
│   [-15 s]  [Pular]  [+15 s]  │
│                              │
│ Próximo                      │
│ ┌──────┐ Crucifixo inclinado │
│ │T 72px│ 3 × 12 · ant. 14 kg │
│ └──────┘ [Ver demonstração ▸]│
│                              │
│ ⓘ O descanso continua contando│
│   enquanto a demonstração    │
│   estiver aberta.            │
└──────────────────────────────┘
"Ver demonstração" abre BottomSheet com F (autoplay). O timer segue no cabeçalho da sheet: "Descanso 00:58".
```

## 7. Visualização muscular

```
┌──────────────────────────────┐
│ ‹ Análise muscular           │
│╔════════════════════════════╗│
│║      F · loop ◉Frente ○Lado║│
│╚════════════════════════════╝│
│ ● Peitoral maior             │
│ ○ Tríceps ○ Deltoide ant.    │
│   ┌────────┐  ┌────────┐     │
│   │ ██ ██  │  │        │     │
│   │ ░░     │  │        │     │
│   │ frente │  │ costas │     │
│   └────────┘  └────────┘     │
│ ██ primário  ░░ secundário   │
│ Toque num músculo → lista    │
│ ┌────────────────────────┐   │
│ │ [M·ativo] Supino Halt. │   │
│ │ [M·poster] Crucifixo   │   │
│ └────────────────────────┘   │
└──────────────────────────────┘
```

## 8. Técnica avançada (drop set / rest-pause)

```
┌──────────────────────────────┐
│ ‹ Treino A   ⏱ 24:10   3/7   │
│╔════════════════════════════╗│
│║     F compacto (a mesma)   ║│
│╚════════════════════════════╝│
│ ┌──────────────────────────┐ │
│ │ ⚠ Drop set: ao falhar,   │ │ ← edn-warning + ícone, contextNote
│ │ reduza ~20 % e continue  │ │
│ │ sem descanso. Máx. 2.    │ │
│ └──────────────────────────┘ │
│ Supino Reto (barra)          │
│ ┌────┬───────┬───────┬─────┐ │
│ │ 3  │62,5×8 │[62,5 ]│[ 8 ]│✓│
│ │3↓1 │       │[ 50  ]│[ 6 ]│○│
│ │3↓2 │       │[ 40  ]│[   ]│○│
│ └────┴───────┴───────┴─────┘ │
├──────────────────────────────┤
│ [   ✓ Concluir redução 1    ]│
└──────────────────────────────┘
Rest-pause: faixa "Pause 15 s e repita com a mesma carga" + contador 15 s inline na faixa (independente do player).
```

## 9. Tela cheia (retrato e paisagem)

```
Retrato (não força rotação):          Paisagem (se o usuário girar):
┌──────────────────────────────┐      ┌───────────────────────────────────────────────┐
│ ✕          Supino · Lado  ⚠  │      │ ✕  Supino Reto · Lado                     ⚠   │
│                              │      │ ╔═══════════════════════════════════════════╗ │
│                              │      │ ║                                           ║ │
│╔════════════════════════════╗│      │ ║            vídeo 16:9 cheio               ║ │
│║                            ║│      │ ║                                           ║ │
│║       vídeo 16:9           ║│      │ ╚═══════════════════════════════════════════╝ │
│║                            ║│      │ [▶] [0,5×] ◉Frente ○Lado ○Costas  ● Peitoral   │
│╚════════════════════════════╝│      └───────────────────────────────────────────────┘
│                              │
│ [▶] [0,5×]                   │
│ ◉Frente ○Lado ○Costas        │
│ ● Peitoral ○Tríceps ○Deltoide│
│ Fonte: equipe EDN            │
│ ⏱ Descanso 00:41 (toast)     │
└──────────────────────────────┘
Overlay `fixed inset-0 z-50` (fallback quando `requestFullscreen` falha no WebView). Botão voltar do Android fecha
a tela cheia (listener do Capacitor `backButton`) sem sair da execução.
```

## 10. Gerenciamento offline

```
┌──────────────────────────────┐
│ ‹ Demonstrações offline      │
│ ████████████░░░░░ 87/150 MB  │
│ 42 exercícios offline        │
│ Teto   ○50 ◉150 ○300 MB      │
│ Baixar ◉Só Wi-Fi ○Sempre ○Nunca│
│──────────────────────────────│
│ Treino de hoje   8 · 2,4 MB  │
│ ✓ completo        [Remover]  │
│──────────────────────────────│
│ Semana          31 · 9,8 MB  │
│ ⟳ 22/31 (Wi-Fi)   [Pausar]   │
│──────────────────────────────│
│ Favoritos       12 · 3,6 MB  │
│ ✓ completo        [Remover]  │
│──────────────────────────────│
│ Recentes        19 · 5,1 MB  │
│ ○ aguardando Wi-Fi           │
│   [Baixar agora ⚠ dados]     │
│──────────────────────────────│
│ Planejados       6 · 1,8 MB  │
│ ○ aguardando Wi-Fi           │
│──────────────────────────────│
│ 🔒 3 só com internet (licença)│
│ [ Limpar tudo ]              │
└──────────────────────────────┘
Estado de rede no topo quando relevante: "📶 Dados móveis — downloads pausados".
```

## 11. Carregando

```
┌──────────────────────────────┐
│╔════════════════════════════╗│
│║ poster nítido              ║│
│║                            ║│
│║▁▁▁▁▁▁▁▁▁▁▁▁ (2 px lime)    ║│
│╚════════════════════════════╝│
│ Supino Reto (barra)          │
│ ▭▭▭▭▭▭ ▭▭▭▭ (skeleton chips) │
│ ▭▭▭▭▭▭▭▭▭▭▭▭▭▭▭              │
└──────────────────────────────┘
Controles só aparecem em `canplay`. 6 s sem resposta → Falha.
```

## 12. Falha e estados vizinhos

```
FALHA                      REDUCED MOTION             OFFLINE SEM CACHE          SEM MÍDIA (hoje)
┌────────────────────┐     ┌────────────────────┐     ┌────────────────────┐     ┌────────────────────┐
│╔══════════════════╗│     │╔══════════════════╗│     │╔══════════════════╗│     │┌ ─ ─ ─ ─ ─ ─ ─ ─ ┐│
│║ poster           ║│     │║ poster           ║│     │║ cinza  ☁⃠         ║│     │  🎬 capa YouTube   │
│║ ⓘ Animação       ║│     │║ [▶ Tocar         ║│     │║ Não disponível   ║│     │  [▶]               │
│║  indisponível    ║│     │║   animação]      ║│     │║ offline          ║│     │  Toca aqui no app ·│
│║ [Tentar de novo] ║│     │║ Imagem estática ·║│     │║ [Baixar no Wi-Fi]║│     │  usa dados móveis  │
│║ Imagem estática  ║│     │║ mov. reduzido    ║│     │║                  ║│     │└ ─ ─ ─ ─ ─ ─ ─ ─ ┘│
│╚══════════════════╝│     │╚══════════════════╝│     │╚══════════════════╝│     │ (ou "em produção") │
└────────────────────┘     └────────────────────┘     └────────────────────┘     └────────────────────┘
TalkBack lê, respectivamente: "Demonstração indisponível agora, imagem estática. Botão: tentar de novo." /
"Imagem estática, movimento reduzido ativo. Botão: tocar animação." / "Demonstração não disponível offline.
Botão: baixar quando estiver no Wi-Fi." Em todos: o registro de séries e o timer seguem normais.
```
