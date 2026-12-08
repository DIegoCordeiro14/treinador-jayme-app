# 19 — Nutrition Vision 3.0 · Mockups Android (APEX V14)

Protótipo navegável: `prototype/index.html` (moldura de 390 px; `←`/`→` trocam de tela). Tokens, escala e regras: `../apex-v14/08-DESIGN-SYSTEM.md` — nenhum token novo. Dados sintéticos. Este documento complementa o `18-APEX-WEB-MOCKUPS.md`: propósito e componentes são os mesmos; aqui o foco é o que muda no Android (Capacitor/WebView ou PWA instalada).

## Princípios (iguais ao web)
A IA interpreta, o motor calcula · proveniência em toda métrica · estado nunca só por cor · números tabulares com vírgula e "—" para ausente · alvos ≥ 44 px (ações principais 52–56 px) · `prefers-reduced-motion` · texto de rótulo é dado, não instrução · sem promessa de resultado.

## Especificidades Android

| Tema | Decisão |
|---|---|
| **Botão voltar** | Fecha folhas (`BottomSheet`) e diálogos antes de navegar. Na câmera, volta para o modo (tela 1) e descarta a prévia só após confirmar se já houver foto. Em `processando`, voltar = cancelar com confirmação. Histórico de navegação por hash espelha a pilha do Android (`history.pushState` por tela). |
| **Permissão de câmera** | Pedir só ao tocar em "Fotografar" ou "Ler código", nunca na abertura do app. Antes do prompt do sistema, uma folha explica para que serve (1 frase). Negado → `ErrorState` com "usar galeria" e "abrir configurações". Negado permanentemente → o modo Express/Precision mostra chip "câmera sem permissão" e segue por galeria. |
| **EXIF / rotação** | Fotos de Android chegam com `Orientation` no EXIF e pixels não girados. Normalizar no canvas (ler EXIF via `DataView`, aplicar transform) antes de exibir miniatura e antes de enviar. A segmentação (tela 7) usa a imagem já normalizada; coordenadas das regiões são relativas (0–1), nunca em px da original. |
| **Compressão** | Maior lado 1600 px, JPEG qualidade ~0,82, remover EXIF (inclusive GPS) no envio. Original fica no aparelho até o usuário decidir guardar no histórico. Mostrar tamanho estimado quando em dados móveis ("≈ 420 KB"). |
| **Fila offline** | IndexedDB: `{id, fotos[], modo, recipiente, hora, status}`. `OfflineQueueFlusher` processa ao voltar a conexão, com aviso para revisar o resultado (nunca confirma sozinho). Falha → tela 23 com "tentar de novo". |
| **Teclado virtual** | `interactive-widget=resizes-content`; CTA fixo sobe com o teclado; campos numéricos usam `inputmode="decimal"` ou `"numeric"`; vírgula aceita. |
| **Safe areas** | `viewport-fit=cover`; CTA e barra inferior respeitam `env(safe-area-inset-bottom)`. |
| **Lanterna** | Na câmera e no código de barras, botão de lanterna quando a trilha de vídeo expõe `torch` em `getCapabilities()`. |
| **Haptics** | Vibração curta ao ler código e ao confirmar refeição; desligada com `prefers-reduced-motion`. |
| **Código de barras** | `BarcodeDetector` nativo no Chromium/WebView Android; fallback por digitação. |
| **Gestos** | Arrastar a folha para baixo fecha; arrastar o slider de porção com passo de 5 g; sem gesto exclusivo — toda ação tem botão. |

## Mapa de componentes
Mesmo mapa do documento 18. Reforço Android: `BottomSheet` (Radix Dialog) com `onBack` registrado no `App.addListener('backButton')`; `OfflineQueueFlusher` já existe desde o V10; `ErrorState` ganha ação "abrir configurações" via `App.openSettings`.

---

## Telas

### 1 · `modo` — Modo de registro
- **Layout:** coluna única; cartões 100 % largura; CTA 52 px fixo acima da safe area.
- **Estados:** default (Precision) · offline → Express/Precision/código desabilitados com motivo; "digitar" segue · sem permissão de câmera → chip aviso nos modos com foto.
- **Android:** voltar sai do fluxo de registro; a escolha fica lembrada para a próxima vez.
- **Acessibilidade (TalkBack):** cartões anunciam "botão, selecionado/não selecionado, Precision, precisa de 2 fotos…".

```
┌────────────────────────────┐ 390 px
│ ‹  Modo de registro   1/25 │
│ Como registrar esta        │
│ refeição?                  │
│ ⚠ Modos em avaliação —     │
│   precisão ainda não       │
│   comprovada.              │
│ ┌ 📷 Express       ~10 s ┐ │
│ │ 1 foto, sem referência │ │
│ └────────────────────────┘ │
│ ┌ ✦ Precision ●   ~40 s ┐ │
│ │ 2 ângulos + utensílio  │ │
│ └────────────────────────┘ │
│ ┌ ⚖ Verified    você pesa┐ │
│ │ balança ou código      │ │
│ └────────────────────────┘ │
│ [ Continuar com Precision ]│ 52 px
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━ │ safe area
└────────────────────────────┘
```

### 2 · `camera` — Câmera
- **Layout:** viewfinder ocupa a largura; chips de dica no topo; obturador 72 px centralizado; galeria e trocar câmera 44 px; atalhos código/digitar na base.
- **Estados:** iniciando (skeleton) · pronta · permissão negada (`ErrorState`) · câmera ocupada por outro app → "tentar de novo".
- **Android:** `facingMode: environment`; pausar trilha ao sair do app (`visibilitychange`) e retomar ao voltar; EXIF normalizado na prévia.
- **Acessibilidade:** obturador com `aria-label`; dicas em `aria-live="polite"`; não depender de cor para "luz boa".

### 3 · `enquadramento` — Guia de enquadramento
- **Layout:** overlay sobre o viewfinder com três callouts curtos; "fotografar assim mesmo" sempre disponível.
- **Estados:** 2 de 3 (default) · 3 de 3 → obturador liberado · sensor de luz indisponível → só nitidez e enquadramento.
- **Android:** usar `ImageCapture.getPhotoCapabilities` quando disponível para exposição; medição de nitidez por variância de Laplaciano em canvas reduzido (barato).
- **Acessibilidade:** callouts com fundo próprio (contraste garantido), não texto solto sobre a foto.

### 4 · `multiangulo` — Dois ângulos
- **Layout:** duas miniaturas lado a lado; pill "mesma refeição"; callout "não mova o prato".
- **Estados:** 1 de 2 · 2 de 2 · casamento falhou → aviso e uso da foto de cima.
- **Android:** giroscópio (`DeviceOrientationEvent`) para sugerir "incline ~45°" quando disponível; sem ele, instrução textual.
- **Acessibilidade:** miniatura pendente é botão rotulado; pular tem consequência escrita.

### 5 · `recipiente` — Referência de tamanho
- **Layout:** lista de rádios 56 px; chip de escala à direita.
- **Estados:** default · "meus utensílios" vazio → `EmptyState` com atalho · dados locais funcionam offline.
- **Android:** voltar retorna para multiângulo mantendo fotos.
- **Acessibilidade:** `radiogroup`; ordem de confiança explicada em texto.

### 6 · `processando` — Processando
- **Layout:** stepper vertical + skeleton; cancelar na base.
- **Estados:** em progresso · timeout 30 s → tela 23 · app em segundo plano → continua; notificação local ao terminar (opcional, pede permissão só se o usuário ativar).
- **Android:** voltar = cancelar com confirmação (`ConfirmationDialog`), foto preservada.
- **Acessibilidade:** passo ativo `aria-current="step"`; skeleton sem animação com `prefers-reduced-motion`.

```
┌────────────────────────────┐
│ ‹  Analisando…        6/25 │
│ Analisando a refeição      │
│ Pode levar até 20 s.       │
│ ┌────────────────────────┐ │
│ │ ✓ Validando a foto     │ │
│ │   nitidez e luz ok     │ │
│ │ ✓ Identificando        │ │
│ │   6 regiões            │ │
│ │ ③ Estimando porções    │ │
│ │   prato 26 cm          │ │
│ │ ④ Buscando na base     │ │
│ │ ⑤ Calculando           │ │
│ └────────────────────────┘ │
│ ▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░  │
│ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░  │
│ A IA só identifica e       │
│ estima; quem calcula é a   │
│ base de composição.        │
│ [        Cancelar        ] │
└────────────────────────────┘
```

### 7 · `segmentacao` — Regiões identificadas
- **Layout:** foto 4:3 com regiões e chips numerados; lista 1–6 com cor + número + nome.
- **Estados:** default · região pequena "confira" · nenhuma → tela 23.
- **Android:** toque na região ou na linha abre ajuste; pinça para zoom na foto (sem gesto exclusivo — há botão "ampliar").
- **Acessibilidade:** SVG `role="img"` com descrição; lista reproduz tudo; número redundante à cor.

### 8 · `identificados` — Itens identificados
- **Layout:** cartões empilhados; lápis 44 px; chips de fonte e qualidade.
- **Estados:** default · Estimativa + "confira" · Medido sem faixa · vazio → `EmptyState`.
- **Android:** deslizar cartão para a esquerda revela "remover" com confirmação; sempre há o mesmo comando no menu do lápis.
- **Acessibilidade:** TalkBack lê "Frango, peito, grelhado, 120 gramas, faixa 90 a 150, 190 quilocalorias, fonte TACO, estimativa moderada, botão editar".

### 9 · `alternativas` — Folha de alternativas
- **Layout:** `BottomSheet` com alça; candidatos 56 px; valores por 100 g com fonte.
- **Estados:** default · "nenhum destes" → tela 24.
- **Android:** **voltar fecha a folha** (não navega); arrastar para baixo fecha; foco volta ao chip "É frango ou peixe?".
- **Acessibilidade:** `role="dialog" aria-modal`; fundo `inert`.

```
┌────────────────────────────┐
│ ‹  Itens · 6          9/25 │
│ (lista escurecida atrás)   │
│ ░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│ ┌──────── ▬▬▬ ───────────┐ │
│ │ É frango ou peixe?     │ │
│ │ A imagem não distingue │ │
│ │ com segurança.         │ │
│ │ ◉ Frango, peito, grelh.│ │
│ │   159 kcal·P 32  [TACO]│ │
│ │ ○ Peixe, filé, grelh.  │ │
│ │   122 kcal·P 26,6[TACO]│ │
│ │ ○ Frango, coxa, assada │ │
│ │   215 kcal·P 28  [TACO]│ │
│ │ ○ Nenhum destes     🔍 │ │
│ │ [ Voltar ][Usar frango]│ │
│ │ voltar do Android fecha│ │
│ └────────────────────────┘ │
└────────────────────────────┘
```

### 10 · `porcao` — Ajustar porção
- **Layout:** métrica grande; barra com faixa; slider 44 px de altura; stepper 52 px; seletor g/ml/medida; switch "pesado na balança" 56×44.
- **Estados:** default · pesado → faixa some, chip Medido · fora da faixa → hint warn · sem escala → faixa ampla.
- **Android:** slider com passo de 5 g e haptics leve a cada 25 g; campo numérico abre teclado `numeric`.
- **Acessibilidade:** slider `aria-valuetext="120 gramas"`; switch `role="switch"`.

### 11 · `medidas` — Medidas caseiras
- **Layout:** lista de rádios com gramas; stepper de medidas; callout de equivalência.
- **Estados:** default · medida não aplicável desabilitada com motivo · alimento sem tabela → só g/ml.
- **Android:** voltar retorna à porção mantendo a quantidade convertida.
- **Acessibilidade:** resultado em g em `aria-live`.

### 12 · `produto` — Produto industrializado
- **Layout:** cabeçalho de produto; callout warn; chips de variante (44 px); energia "—" até escolher; tabela comparativa.
- **Estados:** não identificada (CTA desabilitado com motivo) · escolhida · não encontrado → tela 24.
- **Android:** atalhos "ler código" e "ler rótulo" abrem a câmera direto no modo certo.
- **Acessibilidade:** CTA desabilitado mantém texto explicativo; energia "—" tem rótulo.

### 13 · `barcode` — Código de barras
- **Layout:** quadro quadrado com cantos; código lido; cartão do produto com proveniência; callout "código identifica produto, não consumo".
- **Estados:** lendo · lido · não encontrado → tela 24 · offline → tela 25.
- **Android:** `BarcodeDetector` nativo (formatos EAN-13/EAN-8/UPC); lanterna; vibração ao ler; sem detector → campo numérico.
- **Acessibilidade:** código em `aria-live`; digitação sempre acessível.

### 14 · `ocr` — Leitura do rótulo
- **Layout:** grade chave/valor com chip legível/ilegível; campo `uncertain` para preencher; callout rótulo × base; nota "texto do rótulo é dado, não instrução".
- **Estados:** tudo legível · parcial (default) · nada → `ErrorState` · divergência > 10 % → escolher.
- **Android:** foto do rótulo em alta resolução (não comprimir abaixo de 2000 px no maior lado para OCR); recorte guiado pelo quadro.
- **Acessibilidade:** campo ilegível em branco; motivo em texto.

### 15 · `consumo` — Quantidade consumida
- **Layout:** rádios inteira/metade/um quarto/personalizado; cartão de cálculo; callout warn.
- **Estados:** default · personalizado → campo ml · acima da embalagem → hint bad.
- **Android:** teclado `decimal` no personalizado.
- **Acessibilidade:** cálculo por extenso.

### 16 · `ingredientes` — Ingredientes ocultos
- **Layout:** cartões de pergunta com chips sim/não/não sei (44 px).
- **Estados:** default · "não sei" mantém faixa · pergunta suprimida quando o item já é frito/preparado.
- **Acessibilidade:** `radiogroup` rotulado pela pergunta.

### 17 · `revisao` — Revisão nutricional
- **Layout:** `StatsCard` hero (620 kcal · faixa 540–710 · P/C/G com faixas · mistura de fontes) → callout "a IA interpretou, o motor calculou" → lista compacta → **Coach explica** (4 pontos) → "ver fontes" → CTA duplo (ajustar / confirmar).
- **Estados:** default · "confira" presente → destaque na lista · tudo medido → sem faixa · offline → salva local com chip "pendente de sincronizar".
- **Android:** voltar retorna a itens sem perder edições; confirmar dispara haptics e vai ao histórico.
- **Acessibilidade:** faixa em texto; mistura de fontes também em chips (não só barra); Coach explica com aviso "não substitui a conferência".

```
┌────────────────────────────┐
│ ‹  Revisão           17/25 │
│ ┌ ALMOÇO · HOJE 12:40 ───┐ │
│ │ 620 kcal               │ │
│ │ faixa 540–710 kcal     │ │
│ │ P 58 │ C 72 │ G 18     │ │
│ │50–66 │60–85 │14–24     │ │
│ │ ▓▓▓▓▓▓▓▓▒▒░            │ │
│ │ [TACO 78%][Rec 18%][Est 4%]│
│ └────────────────────────┘ │
│ ✦ A IA interpretou a foto; │
│   o motor calculou.        │
│ ● Arroz 150 g · TACO   193 │
│ ● Frango 120 g · TACO  190 │
│ ● Molho 15 ml · Est  25 ⚠  │
│ ┌ ✦ Coach explica ───────┐ │
│ │ 1 O que reconheci      │ │
│ │ 2 Como estimei         │ │
│ │ 3 Composição usada     │ │
│ │ 4 O que está incerto   │ │
│ └────────────────────────┘ │
│ [Ajustar itens][Confirmar] │
└────────────────────────────┘
```

### 18 · `fontes` — Fontes
- **Layout:** cartão por item com `SourceChip`, edição/data, valores por 100, crédito/licença, fator de parte comestível.
- **Estados:** default · OFF com aviso de desatualização · Estimativa "não há fonte · confira".
- **Android:** links abrem no navegador externo (Custom Tabs).
- **Acessibilidade:** links descritivos.

### 19 · `receita` — Receita
- **Layout:** coluna única: ingredientes → peso/rendimento → resultado por 100 g; CTA "Salvar receita".
- **Estados:** default · sem peso depois → faixa ampliada · ingrediente sem fonte → Estimativa.
- **Android:** campos numéricos com teclado `decimal`; voltar pede confirmação se houver alterações não salvas.
- **Acessibilidade:** labels explícitos; resultado com proveniência.

### 20 · `utensilios` — Meus utensílios
- **Layout:** lista + formulário (tipo, diâmetro/capacidade, foto opcional).
- **Estados:** vazio → `EmptyState` · default.
- **Android:** foto do utensílio pede permissão de câmera no toque; galeria como alternativa.
- **Acessibilidade:** hint de como medir.

### 21 · `historico` — Histórico
- **Layout:** chips de filtro; cartões por refeição com miniatura, mistura de fontes, kcal + faixa/método, correções.
- **Estados:** default · vazio → `EmptyState` · filtro ativo.
- **Android:** rolagem infinita com "carregar mais" acessível; puxar para atualizar sincroniza a fila.
- **Acessibilidade:** sem "meta batida" com estimativas; cartões anunciam fonte e faixa.

### 22 · `correcoes` — Correções anteriores
- **Layout:** callout de regra, lista estimado → corrigido com método, tendência.
- **Estados:** default · vazio → `EmptyState`.
- **Acessibilidade:** método em ícone + texto; tendência vira aviso, nunca ajuste automático.

### 23 · `erro` — Erros de reconhecimento
- **Layout:** `EmptyState` com ícone e motivo; três ações (nova foto / texto / busca); CTA "tentar de novo".
- **Estados:** foto escura · sem alimento · timeout (tentativa 1 de 2).
- **Android:** voltar retorna à câmera com a foto anterior disponível; em timeout, a foto já está na fila local.
- **Acessibilidade:** `role="alert"`.

### 24 · `semcorrespondencia` — Sem correspondência
- **Layout:** busca; candidatos próximos (TACO); buscar online; estimativa "confira"; registrar sem valores.
- **Estados:** default · offline → "buscar online" desabilitado com motivo · "sem valores" → "—".
- **Android:** teclado de texto com sugestões desligadas no campo de busca (`autocomplete="off"`).
- **Acessibilidade:** estimativa nunca pré-selecionada.

### 25 · `offline` — Rascunho offline
- **Layout:** pill offline; título; cartão de fila (2 pendentes com hora); switch "processar automaticamente"; callout do que funciona offline.
- **Estados:** offline com fila · reconectou → "processando" · falha → tela 23.
- **Android:** `navigator.onLine` + verificação real (HEAD leve) antes de reprocessar; respeitar economia de dados (`navigator.connection.saveData`) e perguntar antes de subir em dados móveis.
- **Acessibilidade:** status em `role="status"`.

```
┌────────────────────────────┐
│ ‹  Offline           25/25 │
│ ⚡ Sem conexão  desde 12:38│
│ Rascunho salvo no aparelho │
│ A análise por foto precisa │
│ de internet. Fila processa │
│ quando a conexão voltar.   │
│ ┌ Fila      [⏱ 2 pendentes]│
│ │ ▣ Almoço · 2 fotos      │ │
│ │   12:40 · rascunho salvo│ │
│ │ ▤ Código 7898xxxxxxxxx  │ │
│ │   12:41 · consulta pend.│ │
│ └────────────────────────┘ │
│ Processar ao reconectar [●]│
│ ℹ Funciona offline: texto  │
│   com TACO local, medidas, │
│   receitas, utensílios.    │
│ [Registrar texto][Depois]  │
└────────────────────────────┘
```

---

## Checklist de aceite (Android)
- [ ] Voltar fecha folha/diálogo antes de navegar; nunca perde foto sem confirmar.
- [ ] Permissão de câmera pedida no toque, com explicação prévia e alternativa por galeria.
- [ ] EXIF normalizado e removido (inclusive GPS) antes do envio; regiões em coordenadas relativas.
- [ ] Compressão 1600 px / JPEG ~0,82; aviso de tamanho em dados móveis.
- [ ] Fila offline persiste em IndexedDB e nunca confirma refeição sozinha.
- [ ] CTA e folhas respeitam safe area e teclado virtual.
- [ ] Alvos ≥ 44 px (ações principais 52 px); TalkBack lê fonte, faixa e qualidade de cada item.
- [ ] Nenhuma estimativa exibida como medição; nenhum texto promete resultado.
