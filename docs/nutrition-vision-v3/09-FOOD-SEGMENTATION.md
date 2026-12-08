# 09 — Segmentação alimentar e reconhecimento regional

## Pergunta a responder antes de adotar: a segmentação reduz omissões e confusões o suficiente para pagar custo e latência?

## Opções avaliadas

| Opção | Como | Custo/latência | Precisão esperada | Manutenção | Veredito inicial |
|---|---|---|---|---|---|
| A. Multimodal único com **regiões no contrato** | pedir ao modelo `boundingRegion` normalizada (0–1) por item, além do global | +~150 tokens; mesma chamada | boa para localizar, fraca para área exata | nenhuma | **adotar na onda 3** (barato, dá base à revisão interativa e à estimativa de área) |
| B. Multimodal em 2 passos (global → recortes) | recortar regiões de A e reanalisar só as de confiança baixa | 1 chamada extra por região duvidosa (imagem menor) | reduz confusão frango×peixe, molhos | baixa | **adotar condicional**: só quando `identificationConfidence` baixa ou ambiguidade declarada |
| C. Object detection especializado (YOLO food) | serviço próprio ou on-device | infra própria; latência baixa | boa em datasets ocidentais; fraca em pratos brasileiros sem fine-tune | alta | não agora |
| D. Segmentação (SAM 2/3) + classificação multimodal | máscaras precisas → área por alimento | infra GPU ou on-device pesado | melhora área/volume | alta | **piloto offline** no benchmark (não no app) para medir ganho de MAE em gramas |
| E. Profundidade monocular (Depth Anything) | mapa de profundidade relativo | GPU | profundidade relativa, não absoluta sem escala | alta | só no benchmark; conversão a cm exige referência conhecida (`20`) |

## Regras (BLOCO 24)
- Contexto global sempre junto do recorte ("este recorte é a região 3 de um prato com arroz, feijão…") para evitar interpretação isolada.
- Um alimento, uma região: itens com IoU > 0,6 e nome equivalente são fundidos; nunca contar duas vezes.
- Preparações compostas (feijoada, estrogonofe, lasanha) ficam **uma** região com `composite: true`; a decomposição em ingredientes só quando a base não tem a preparação (`35`).
- Alimentos brasileiros prioritários no prompt e nos sinônimos: arroz, feijão (carioca/preto/tropeiro), farofa, mandioca/aipim/macaxeira, purê, bife, frango, carne moída, ovo, pão francês, pão de queijo, tapioca, cuscuz, açaí, marmita, PF.

## Ambiguidades alvo (BLOCO 26) → pergunta de alto impacto
frango×peixe · bovina×suína · batata×mandioca · purê de batata×mandioquinha · arroz branco×integral · frito×assado · queijo×tofu · refrigerante comum×zero · energético tradicional×zero · iogurte×creme · molhos. O modelo devolve `alternatives[]` por item e `clarificationQuestions[]` ordenadas pelo impacto calórico estimado (Δkcal entre alternativas × quantidade).

## Métrica de decisão
Comparar A vs A+B no dataset (`21`): omissões, F1, MAE g e kcal, latência p50/p95, custo/análise. B entra em produção só se reduzir omissões ≥ 20 % relativos sem subir p95 acima de 12 s.
