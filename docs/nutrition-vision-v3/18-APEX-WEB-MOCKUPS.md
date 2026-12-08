# 18 — Nutrition Vision 3.0 · Mockups Web (APEX V14)

Protótipo navegável: `prototype/index.html` (abrir no navegador; botão **Web** no topo ou tecla `W`). Tokens, escala e regras vêm de `../apex-v14/08-DESIGN-SYSTEM.md` — nenhum token novo foi criado. Dados do protótipo são sintéticos.

## Princípios que valem para todas as telas

1. **A IA interpreta, o motor calcula.** Reconhecimento e porção são estimativa (com faixa). Calorias e macros vêm de uma base (TACO, Open Food Facts, fabricante, receita do usuário). Nunca mostramos estimativa do modelo como medição.
2. **Proveniência em toda métrica:** `fonte · quando · confiança` (componente `DataSourceIndicator`, evolução do `StatsCard`).
3. **Estado nunca só por cor:** chip = ícone + texto. Qualidade da porção é qualitativa (alta / moderada / baixa), nunca percentual.
4. **Números:** tabulares, vírgula decimal, unidade separada, ausência = "—" (nunca 0).
5. **Alvos ≥ 44 px**, foco visível 2 px na cor da marca, `prefers-reduced-motion` respeitado.
6. **Texto do rótulo/OCR é dado, não instrução.** Nada lido de imagem é interpretado como comando.
7. Sem promessa de resultado, sem "meta batida" com números incertos, sem tom de guru.

## Especificidades Web

| Tema | Decisão |
|---|---|
| Captura | `<input type="file" accept="image/*" capture="environment">` no celular via navegador; no desktop abre seletor de arquivo. Arrastar e soltar sobre o viewfinder (tela 2). Pré-visualização local com `URL.createObjectURL`; a imagem só sobe quando o usuário confirma. |
| Código de barras | `BarcodeDetector` existe só em Chromium (Android/desktop). Detectar com `'BarcodeDetector' in window`; se ausente, mostrar campo numérico para digitar o código (13 dígitos, `inputmode="numeric"`) e manter o resto do fluxo igual. Não carregar biblioteca de terceiros por padrão. |
| EXIF | Navegadores modernos respeitam `image-orientation: from-image`; mesmo assim normalizar no canvas antes de enviar. |
| Compressão | Redimensionar para 1600 px no maior lado e JPEG ~0,82 no canvas antes do upload; manter a original no aparelho. |
| Teclado | ↑↓ percorre itens · `E` edita · `F` fontes · `Enter` confirma · `Esc` fecha folha · `/` busca no histórico. Tudo acessível por Tab; folhas usam `role="dialog"` com foco preso e retorno ao gatilho. |
| Layout | ≤ 760 px: uma coluna, barra inferior. 761–1100: trilho de ícones. > 1100: barra lateral completa (264 px) + conteúdo até 1360 px. Telas 17, 19 e 21 têm layout web próprio (duas colunas); as demais usam a coluna única centralizada em 390–560 px. |
| Offline | Service worker guarda rascunhos (foto comprimida + metadados) em IndexedDB; fila reprocessa ao voltar a conexão (`OfflineQueueFlusher`). |

## Mapa de componentes (protótipo → app)

| Protótipo | Componente do app (08-DESIGN-SYSTEM) |
|---|---|
| `.metric` + `.range` + `prov()` | `StatsCard` + `DataSourceIndicator` |
| `.callout` ok/warn/bad/info/brand | `SafetyAlert`, `ErrorState`, `OfflineIndicator` |
| `.sheet` (tela 9) | `BottomSheet` / `ConfirmationDialog` (Radix Dialog) |
| `.card.pick`, `.radio` | `ActionPreview` (escolha com consequência mostrada) |
| `.empty` (tela 23) | `EmptyState` |
| `.skel` + `.vsteps` (tela 6) | `LoadingSkeleton` + stepper de progresso |
| `.input.uncertain` + `.hint.warn` (tela 14) | campo de revisão de extração (mesmo da bioimpedância/laudo) |
| `.offline-pill` (tela 25) | `OfflineQueueFlusher` |
| `.stepper`, `input[type=range]` (tela 10) | stepper de série reaproveitado (`executar/page.tsx`) |
| `.chip` fonte (TACO/OFF/Fabricante/Receita/Estimativa/Medido) | **novo** `SourceChip` (variante do chip canônico, ícone obrigatório) |
| `.card.coach` (tela 17) | `AthleteCentral` → cartão "Coach explica" (texto gerado a partir dos dados, com aviso) |

---

## Telas

Formato de cada tela: **Propósito · Layout · Componentes · Estados · Acessibilidade**.

### 1 · `modo` — Modo de registro
- **Propósito:** escolher Express / Precision / Verified pelo que o usuário tem à mão.
- **Layout:** título + callout de aviso + 3 cartões selecionáveis empilhados; CTA fixo embaixo.
- **Componentes:** `ActionPreview` (cartão com "precisa de" e "resultado"), `SafetyAlert` warn ("modos em avaliação, precisão ainda não comprovada").
- **Estados:** default (Precision pré-selecionado) · loading (n/a) · error (n/a) · empty (n/a) · offline → Express e Precision ficam desabilitados com nota "precisa de internet"; Verified por código também; só texto permanece.
- **Acessibilidade:** cartões são `button[aria-pressed]`; aviso em `role="note"`; CTA descreve o modo escolhido.

```
┌──────────────────────────────────────────────┐
│ Como registrar esta refeição?                │
│ ⚠ Modos em avaliação — precisão ainda não    │
│   comprovada. Valores saem como estimativa.  │
│ ┌ 📷 Express ──────────────────── ~10 s ─┐   │
│ │ 1 foto, sem referência                  │   │
│ │ [Precisa: 1 foto][Escala: indisponível] │   │
│ └─────────────────────────────────────────┘   │
│ ┌ ✦ Precision (selecionado) ───── ~40 s ─┐   │
│ │ 2 ângulos + utensílio conhecido         │   │
│ │ [2 fotos][prato conhecido][✓ escala]    │   │
│ └─────────────────────────────────────────┘   │
│ ┌ ⚖ Verified ─────────────────── você pesa┐   │
│ │ Balança ou código de barras             │   │
│ └─────────────────────────────────────────┘   │
│ [       Continuar com Precision          ]   │
└──────────────────────────────────────────────┘
```

### 2 · `camera` — Câmera
- **Propósito:** capturar a foto com guia de enquadramento e dicas de luz/nitidez.
- **Layout:** viewfinder 3:4 com grade e guia elíptica; chips de dica no topo; obturador 72 px; atalhos para código de barras e digitação.
- **Componentes:** viewfinder (novo), chips de estado (ok/warn com ícone), `iconbtn`.
- **Estados:** default · loading (câmera iniciando: viewfinder com `LoadingSkeleton`) · error (permissão negada → `ErrorState` com "usar arquivo" como alternativa) · empty (n/a) · offline → captura permitida, aviso "análise na fila".
- **Acessibilidade:** obturador `aria-label="Fotografar"`; dicas anunciadas por `aria-live="polite"` quando mudam; sem câmera no desktop, o viewfinder vira zona de soltar arquivo.

### 3 · `enquadramento` — Guia de enquadramento
- **Propósito:** orientar "afaste", "mais luz", "inclua o prato inteiro" antes de disparar.
- **Layout:** viewfinder escurecido + três callouts curtos sobre a imagem; progresso "2 de 3".
- **Componentes:** `callout` ok/warn; chip de progresso.
- **Estados:** default (1 pendente) · todos ok → obturador liberado · "fotografar assim mesmo" sempre disponível (faixa mais ampla, avisada).
- **Acessibilidade:** cada ajuste tem ícone + verbo; contraste do texto sobre overlay garantido pelo fundo do callout (não sobre a foto direta).

### 4 · `multiangulo` — Dois ângulos
- **Propósito:** capturar vista de cima e 45°, marcadas como a mesma refeição.
- **Layout:** título explicando o porquê; pill "mesma refeição"; grade 2×1 de miniaturas (capturada / capturar); callout informativo.
- **Componentes:** miniaturas (`thumb`), chip brand, `callout` info.
- **Estados:** 1 de 2 (default) · 2 de 2 · falha ao casar fotos → warn "voltando a usar só a de cima".
- **Acessibilidade:** miniatura pendente é botão com `aria-label` completo; opção de pular é explícita e descreve a consequência.

### 5 · `recipiente` — Referência de tamanho
- **Propósito:** definir a escala: prato 26 cm / marmita / tigela / copo / meus utensílios / sem referência.
- **Layout:** lista de rádios com chip de escala à direita (conhecida / calibrada / aproximada / indisponível).
- **Componentes:** `radio` (lista), `SourceChip`-like para escala.
- **Estados:** default (prato 26 cm) · "meus utensílios" vazio → `EmptyState` com atalho para tela 20 · offline: igual (dados locais).
- **Acessibilidade:** `role="radiogroup"`; legenda da ordem de confiança em texto, não só por cor.

### 6 · `processando` — Processando
- **Propósito:** mostrar o que está acontecendo e permitir cancelar.
- **Layout:** stepper vertical de 5 passos (validando → identificando → estimando → buscando → calculando) + skeleton do resultado.
- **Componentes:** stepper vertical (novo, derivado de `.stepper`), `LoadingSkeleton`.
- **Estados:** em progresso · timeout > 30 s → tela 23 · cancelado → volta para 2 mantendo foto.
- **Acessibilidade:** passo ativo com `aria-current="step"`; mudança de passo anunciada por `aria-live`; animação do skeleton desliga com `prefers-reduced-motion`.

### 7 · `segmentacao` — Regiões identificadas
- **Propósito:** mostrar 4–6 regiões coloridas e numeradas sobre a foto para o usuário conferir.
- **Layout:** foto 4:3 com regiões e chips numerados; lista 1–6 (cor, número, nome, ação).
- **Componentes:** SVG de regiões (novo), lista `li` clicável.
- **Estados:** default · região pequena → rótulo "confira" · nenhuma região → tela 23 "sem alimento".
- **Acessibilidade:** SVG com `role="img"` e descrição textual; número é redundante à cor; lista reproduz tudo que está na imagem.

```
┌──────────────────────────────────────────────┐
│ O que o app viu                              │
│ ┌──────────────────────────────┐             │
│ │     (3)╭────╮  ╭──(6)─╮      │             │
│ │  ╭────┤arroz├─╮│molho │      │             │
│ │  │(1)         ││      │ (4)  │             │
│ │  ╰─(2)feijão──╯╰(5)far╯salada│             │
│ └──────────────────────────────┘             │
│ ● 1 Arroz branco cozido          toque →    │
│ ● 2 Feijão carioca cozido        toque →    │
│ ● 3 Frango, peito, grelhado      toque →    │
│ ● 4 Salada (alface, tomate)      toque →    │
│ ● 5 Farofa da casa               toque →    │
│ ● 6 Molho (não identificado)  região pequena│
│ Regiões são aproximadas; servem p/ conferir. │
│ [ + Faltou algo ]  [ Confirmar regiões ]     │
└──────────────────────────────────────────────┘
```

### 8 · `identificados` — Itens identificados
- **Propósito:** lista editável: nome · variante · preparo · quantidade (g/ml) · faixa · kcal · P/C/G · fonte · qualidade da estimativa.
- **Layout:** cartão por item com cabeçalho (número, nome, lápis), linha de metadados, linha de valores, linha de chips.
- **Componentes:** `StatsCard` compacto, `SourceChip` (TACO / Open Food Facts / Fabricante / Receita / Estimativa / Medido), chip de qualidade (alta ✓ / moderada ⚠ / baixa ?), chip "confira" (bad).
- **Estados:** default · item sem fonte → chip Estimativa + "confira" · item pesado → chip Medido e sem faixa · lista vazia → `EmptyState` "nada identificado" com ações da tela 23.
- **Acessibilidade:** lápis com `aria-label="Editar <item>"`; valores com unidade separada; qualidade é texto, não barra.

```
┌──────────────────────────────────────────────┐
│ 6 itens identificados                        │
│ ┌ (3) Frango, peito, grelhado          ✎ ┐   │
│ │ sem pele · grelhado · 120 g (90–150 g) │   │
│ │ 190 kcal          P 38,4 · C 0 · G 3,6 │   │
│ │ [📖 TACO][⚠ estimativa moderada]       │   │
│ │ [? É frango ou peixe?]                  │   │
│ └─────────────────────────────────────────┘   │
│ ┌ (6) Molho (não identificado)         ✎ ┐   │
│ │ — · — · 15 ml (10–25 ml)                │   │
│ │ 25 kcal           P 0,2 · C 1,5 · G 2,0 │   │
│ │ [? Estimativa][? estimativa baixa][⚠confira]│
│ └─────────────────────────────────────────┘   │
│ ℹ "alta/moderada/baixa" fala da porção;      │
│   composição por 100 g vem da fonte no chip. │
│ [ Ingredientes ocultos ] [ Revisar totais ]  │
└──────────────────────────────────────────────┘
```

### 9 · `alternativas` — Folha de alternativas
- **Propósito:** desambiguar ("É frango ou peixe?") com candidatos, valores por 100 g e fonte.
- **Layout:** `BottomSheet` sobre a lista; 3 candidatos + "nenhum destes".
- **Componentes:** `BottomSheet` (Radix Dialog), `radio`, `SourceChip`.
- **Estados:** default · busca "nenhum destes" → tela 24 · sem alternativa plausível → folha não abre, chip não aparece.
- **Acessibilidade:** `role="dialog" aria-modal`; foco vai para o título e volta ao chip ao fechar; `Esc` fecha; na web o fundo recebe `inert`.

### 10 · `porcao` — Ajustar porção
- **Propósito:** ajustar quantidade com slider + stepper, unidade g/ml/medida caseira, faixa plausível e "pesado na balança".
- **Layout:** métrica grande, barra com faixa destacada e marcador, slider, stepper + seletor de unidade, cartão de resultado.
- **Componentes:** `.stepper` (reuso da série), `input[type=range]`, `seg`, switch, `StatsCard`.
- **Estados:** default (faixa visível) · pesado → faixa some, chip Medido · fora da faixa → hint warn "fora do que pareceu plausível — tudo bem se você conferiu" · sem escala → faixa mais ampla com nota.
- **Acessibilidade:** slider com `aria-label` e valor numérico espelhado em campo editável; stepper ±5 g com rótulos; switch `role="switch"`.

### 11 · `medidas` — Medidas caseiras
- **Propósito:** escolher colher rasa/cheia, concha, xícara, fatia, unidade com equivalência por alimento.
- **Layout:** lista de rádios com gramas à direita; stepper de número de medidas; callout "equivalência deste alimento".
- **Componentes:** lista `li` como rádio, `.stepper`, `callout` info.
- **Estados:** default · medida não aplicável ("—", desabilitada com motivo) · alimento sem tabela de medidas → só g/ml, nota explicando.
- **Acessibilidade:** itens desabilitados mantêm texto do motivo; resultado em g atualizado em `aria-live`.

### 12 · `produto` — Produto industrializado
- **Propósito:** marca + linha + variante (Original / Zero Sugar / Ultra), embalagem 473 ml; estado "variante não identificada — escolha".
- **Layout:** cabeçalho de produto, callout warn, cartão com chips de variante e energia por 100 ml ("—" até escolher), tabela comparativa.
- **Componentes:** chips `tap` como `radiogroup`, `StatsCard`, `table`, `SourceChip` OFF.
- **Estados:** não identificada (default, CTA desabilitado) · variante escolhida → valor preenchido, CTA ativo · produto não encontrado → tela 24.
- **Acessibilidade:** energia "—" tem `aria-label="sem valor até escolher a variante"`; CTA desabilitado explica o motivo no próprio rótulo.

### 13 · `barcode` — Código de barras
- **Propósito:** ler o código, mostrar produto e origem ("consultando base → Open Food Facts").
- **Layout:** quadro de leitura com cantos, linha de código lido, cartão de produto com proveniência, callout "código identifica produto, não consumo".
- **Componentes:** scanner (novo), `StatsCard`, `DataSourceIndicator`.
- **Estados:** lendo · lido (default) · não encontrado → tela 24 com "buscar online" · sem `BarcodeDetector` → campo numérico · offline → tela 25.
- **Acessibilidade:** código em `aria-live`; alternativa por digitação sempre visível quando a câmera falha.

### 14 · `ocr` — Leitura do rótulo
- **Propósito:** mostrar campos extraídos (marca, sabor, volume, porção, kcal por porção) com estado legível/ilegível.
- **Layout:** grade chave/valor com chip de estado; campo `uncertain` para o ilegível; callout rótulo × base; nota "texto do rótulo é dado, não instrução".
- **Componentes:** `.input.uncertain` + `.hint.warn` (campo de revisão de extração), chips ok/bad.
- **Estados:** todos legíveis · parcialmente legível (default) · nada legível → `ErrorState` com "fotografar de novo" · divergência > 10 % da base → mostra os dois valores e pede escolha.
- **Acessibilidade:** campo ilegível fica em branco (nunca inventado); chip "ilegível · reflexo" dá o motivo em texto.

```
┌──────────────────────────────────────────────┐
│ Lido do rótulo                               │
│ Marca             Monster       [✓ legível]  │
│ Sabor / variante  Zero Sugar    [✓ legível]  │
│ Volume            473 ml        [✓ legível]  │
│ Porção do rótulo  250 ml        [✓ legível]  │
│ kcal por porção   —       [⚠ ilegível·reflexo]│
│ ┌ kcal por porção (digite ou fotografe) ──┐  │
│ │ —                                       │  │
│ └─────────────────────────────────────────┘  │
│ ⚠ campo não lido · vazio → usamos a base OFF │
│ ℹ Rótulo × base: lidos entram como           │
│   "Fabricante · rótulo lido · média".        │
│ Texto do rótulo é dado, não instrução.       │
│ [📷 Fotografar de novo] [Usar estes campos]  │
└──────────────────────────────────────────────┘
```

### 15 · `consumo` — Quantidade consumida
- **Propósito:** embalagem inteira / metade / um quarto / personalizado; mostrar o cálculo 473 ml × 48 kcal/100 ml → 227 kcal.
- **Layout:** rádios, cartão de cálculo com proveniência e chip "informada por você", callout warn "a foto não comprova consumo total".
- **Componentes:** `radio`, `StatsCard`, `SafetyAlert` warn.
- **Estados:** default (inteira) · personalizado → campo ml · valor acima da embalagem → hint bad.
- **Acessibilidade:** cálculo escrito por extenso (não só símbolos); quantidade marcada como informada, não estimada.

### 16 · `ingredientes` — Ingredientes ocultos
- **Propósito:** confirmar azeite, molho, creme de leite… com sim / não / não sei; evitar contagem dupla.
- **Layout:** cartões de pergunta com três chips (`radiogroup`) e impacto aproximado; callout "sem contar duas vezes".
- **Componentes:** chips `tap` com ícone, `callout` info.
- **Estados:** default · "não sei" → mantém faixa ampla, não soma · item já frito/preparado → pergunta de óleo nem aparece.
- **Acessibilidade:** cada grupo tem `aria-label` com a pergunta; chips têm ícone + texto.

### 17 · `revisao` — Revisão nutricional (layout web próprio)
- **Propósito:** totais com faixa (540–710 kcal), lista por item, mistura de fontes, "a IA interpretou, o motor calculou", cartão **Coach explica**, confirmar.
- **Layout web (> 1100 px):** barra lateral; cabeçalho com ações; duas colunas — esquerda: foto segmentada + tabela de itens (qtd, faixa, kcal, P/C/G, fonte, porção, editar); direita: totais, Coach explica, fontes.
- **Layout celular:** totais → callout → lista compacta → Coach explica → fontes → CTA.
- **Componentes:** `StatsCard` hero com `DataSourceIndicator`, barra de mistura (texto redundante em chips), `table`, `AthleteCentral`-style "Coach explica" (4 pontos: reconhecido, quantidade, composição, incerto), `ActionPreview` para confirmar.
- **Estados:** default · item "confira" presente → CTA continua ativo mas lista destaca · tudo medido → faixa some · offline → confirmação salva local, chip "pendente de sincronizar".
- **Acessibilidade:** teclado ↑↓ / E / F / Enter; tabela com cabeçalhos; faixa em texto ("faixa 540–710 kcal"), nunca só barra; Coach explica traz aviso "não substitui a conferência".

```
┌─ barra lateral ─┬────────────────────────────────────────────────────────────┐
│ Hoje            │ Revisão da refeição          [Ajustar itens][Confirmar ⏎]  │
│ Treino          │ Almoço · 12:40 · Precision · prato 26 cm (escala conhecida)│
│ ─ Nutrição ─    │ ┌──── foto segmentada ────┐  ┌ 620 kcal · faixa 540–710 ┐ │
│ Registrar       │ │ (1)(2)(3)(4)(5)(6)      │  │ P 58 (50–66) C 72 G 18   │ │
│ ▸ Revisão       │ └─────────────────────────┘  │ ▓▓▓▓▓▓▓▓░░ TACO 78 %     │ │
│ Histórico       │ # Item      Qtd Faixa kcal F  │ Receita 18 % Estim. 4 %  │ │
│ Receitas        │ 1 Arroz     150 120–180 193 📖 └──────────────────────────┘ │
│ Utensílios      │ 3 Frango    120 90–150  190 📖 ┌ ✦ Coach explica ────────┐ │
│ Fontes          │ 6 Molho      15 10–25    25 ?  │ 1 O que reconheci…       │ │
│                 │ ↑↓ itens · E edita · F fontes  │ 2 Como estimei…          │ │
│                 │ ✦ A IA interpretou a foto; o   │ 3 Composição usada…      │ │
│                 │   motor calculou com as tabelas│ 4 O que está incerto…    │ │
└─────────────────┴────────────────────────────────────────────────────────────┘
```

### 18 · `fontes` — Fontes
- **Propósito:** composição por 100 g/ml, nome da fonte, data, link/crédito, fator de parte comestível.
- **Layout:** cartão por item: nome + `SourceChip`; linha da fonte e edição; valores por 100; crédito/licença; fator aplicado ou não.
- **Componentes:** `DataSourceIndicator` expandido, chip "confira" para estimativa sem base.
- **Estados:** default · fonte colaborativa (OFF) com aviso de possível desatualização · estimativa sem fonte → "não há fonte · confira ou troque".
- **Acessibilidade:** links com texto descritivo ("ver ficha"); datas por extenso curtas (03/2026).

### 19 · `receita` — Receita (layout web próprio)
- **Propósito:** montar receita: ingredientes, peso antes/depois, rendimento, porções, resultado por 100 g.
- **Layout web:** duas colunas iguais — ingredientes | peso/rendimento + resultado; CTA no cabeçalho (`Ctrl+S`).
- **Componentes:** lista `li` com lápis, `.input` numéricos, `StatsCard` resultado com proveniência "calculada com TACO · depende do peso depois".
- **Estados:** default · sem peso depois → usa antes e amplia faixa · ingrediente sem fonte → `SourceChip` Estimativa.
- **Acessibilidade:** Tab percorre ingredientes, Enter no último adiciona; campos aceitam vírgula ou ponto e exibem vírgula.

### 20 · `utensilios` — Meus utensílios
- **Propósito:** listar e adicionar utensílios (tipo, diâmetro/capacidade, foto opcional).
- **Layout:** lista com miniatura + chip calibrado/sem foto; formulário.
- **Componentes:** `li`, `select`, `.input`, botão de foto.
- **Estados:** lista vazia → `EmptyState` · default · salvando.
- **Acessibilidade:** labels explícitos; hint de como medir.

### 21 · `historico` — Histórico (layout web próprio)
- **Propósito:** refeições com foto, mistura de fontes por refeição, correções.
- **Layout web:** tabela (quando, refeição, kcal, faixa/método, fontes, correções, abrir) + coluna lateral com média semanal (com faixa) e mistura de fontes.
- **Componentes:** `table`, `StatsCard`, chips.
- **Estados:** default · vazio → `EmptyState` "registre a primeira refeição" · filtro "só com correção".
- **Acessibilidade:** `/` foca busca; linhas acessíveis por teclado; nenhum "meta batida" com estimativas.

### 22 · `correcoes` — Correções anteriores
- **Propósito:** estimado → corrigido, método (balança / embalagem / visual), "usado como referência, não como regra".
- **Layout:** callout de regra, lista com ícone de método, cartão de tendência observada.
- **Componentes:** `callout` info, `li` com `ico`, chips de método.
- **Estados:** default · sem correções → `EmptyState`.
- **Acessibilidade:** método em texto + ícone; a tendência vira aviso na próxima foto, nunca ajuste automático.

### 23 · `erro` — Erros de reconhecimento
- **Propósito:** foto escura / sem alimento / timeout do provedor com alternativas.
- **Layout:** abas por tipo (no app, aparece só o tipo ocorrido), `EmptyState` com ícone, três ações (nova foto / texto / busca).
- **Componentes:** `ErrorState`/`EmptyState`, chips bad.
- **Estados:** escura · nada · timeout (com tentativa 1 de 2).
- **Acessibilidade:** `role="alert"` no bloco; ações com ícone e verbo.

### 24 · `semcorrespondencia` — Sem correspondência
- **Propósito:** candidatos próximos, buscar online, estimativa rotulada "confira", registrar sem valores.
- **Layout:** campo de busca, dois grupos de rádios.
- **Componentes:** `.input` + `iconbtn`, `radio`, `SourceChip`, chip "confira".
- **Estados:** default · busca online sem internet → opção desabilitada com motivo · "sem valores" → kcal/macros "—".
- **Acessibilidade:** a estimativa do modelo é sempre marcada e nunca selecionada por padrão.

```
┌──────────────────────────────────────────────┐
│ Não achamos "pão de queijo de tapioca"       │
│ [ pão de queijo de tapioca            ] [🔍] │
│ CANDIDATOS PRÓXIMOS                          │
│ ○ Pão de queijo, assado  363 kcal/100 g [TACO]│
│ ○ Biscoito de polvilho   437 kcal/100 g [TACO]│
│ OUTRAS OPÇÕES                                │
│ ○ Buscar online (Open Food Facts)        🌐  │
│ ○ Usar estimativa do modelo  ~340  [⚠confira]│
│ ○ Registrar sem valores  kcal e macros "—"   │
│ [              Continuar                 ]   │
└──────────────────────────────────────────────┘
```

### 25 · `offline` — Rascunho offline
- **Propósito:** fila de pendências, "análise precisa de internet", rascunho salvo, processar depois.
- **Layout:** pill offline, título, cartão de fila (2 pendentes), switch de processamento automático, callout do que funciona offline.
- **Componentes:** `OfflineIndicator`/`.offline-pill`, `OfflineQueueFlusher`, switch.
- **Estados:** offline com fila · reconectou → chips mudam para "processando" · falha ao reprocessar → tela 23.
- **Acessibilidade:** status offline em `role="status"`; fila com hora e descrição textual.

---

## Checklist de aceite (web)
- [ ] Nenhuma métrica sem `fonte · quando · confiança`.
- [ ] Nenhum valor estimado sem faixa ou sem chip Estimativa/"confira".
- [ ] "—" para ausente; nunca 0.
- [ ] Todos os controles ≥ 44 px, inclusive chips clicáveis e switches.
- [ ] Folhas fecham com `Esc` e devolvem o foco.
- [ ] Fluxo completo possível sem câmera (arquivo) e sem `BarcodeDetector` (digitação).
- [ ] Nenhum texto promete resultado, meta ou precisão.
