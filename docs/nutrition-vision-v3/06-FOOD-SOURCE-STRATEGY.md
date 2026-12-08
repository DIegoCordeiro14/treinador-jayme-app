# 06 — Estratégia de fontes nutricionais (licenças verificadas em 2026-12-08)

Pesquisa com URLs em cada linha; "não confirmado" = sem fonte oficial legível. Nada foi importado em massa.

## Fontes e condições de uso

| Fonte | Termos | Uso comercial no app | Atribuição | API / bulk | Cobertura BR | Decisão |
|---|---|---|---|---|---|---|
| **TACO 4ª ed.** (NEPA/UNICAMP 2011) | "permitida a reprodução total ou parcial, desde que citada a fonte" ([PDF p. ii](https://www.cfn.org.br/wp-content/uploads/2017/03/taco_4_edicao_ampliada_e_revisada.pdf)) | permitido com citação; sem licença formal (CC) | "TACO/NEPA-UNICAMP, 4ª ed., 2011" na tela de fontes | sem API; `taco-api` (MIT) licencia só o **código**, não os dados | 597 alimentos, por 100 g de parte comestível | **manter**; concluir seed (590); exibir crédito |
| **TBCA 7.3** (USP/FoRC 2025) | compartilhamento não comercial com citação; **uso comercial exige contato** (tbca.contato@usp.br); proibida reprodução total/parcial ([tbca.net.br](https://www.tbca.net.br/)) | **não** sem autorização escrita | formato próprio | sem download em massa | > 5.700 alimentos, > 4.000 preparações, medidas caseiras | **decisão do responsável (2026-12-08): usar, pois o app não é comercial nesta fase**. Subconjunto curado (~260 preparações/alimentos comuns, `source='tbca'`, `external_source_id` = código TBCA), com citação "TBCA — USP/FoRC, v7.3" na tela de fontes. Antes de qualquer cobrança: pedir autorização por escrito ou remover (`delete from foods where source='tbca'`) |
| **USDA FoodData Central** | CC0 / domínio público ([API guide](https://fdc.nal.usda.gov/api-guide/)) | sim | opcional | REST, chave data.gov, 1.000 req/h/IP | Branded = EUA/NZ; BR ≈ nada | **complementar** só para genéricos sem TACO (ex.: aveia, salmão) e FNDDS porções; não para marcas BR |
| **Open Food Facts** | ODbL 1.0 + DbCL; fotos CC BY-SA ([termos](https://world.openfoodfacts.org/terms-of-use), [licença](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/)) | sim, com atribuição e **share-alike** | "© Open Food Facts contributors" + link ao produto | v2 por código `…/api/v2/product/{code}.json`; limites **15 req/min/IP produto, 10 req/min busca**; User-Agent próprio obrigatório; search-a-licious sem garantia de estabilidade ([doc](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/)) | boa para industrializados BR (Monster BR cadastrado) | **manter**, mas: cache em tabela/`source` **separado e identificado** (já é `source='open_food_facts'`), crédito na tela, exportável sob ODbL se pedido; contato reuse@openfoodfacts.org para formalizar |
| FAO/INFOODS Density DB v2 | publicação FAO ([PDF](https://www.fao.org/4/ap815e/ap815e.pdf)); licença do dataset não confirmada (padrão FAO CC BY-NC-SA IGO) | provável restrição NC | citar | Excel | genérico | usar como **referência curada** (valores transcritos e revisados em `11`), não importar tabela |
| USDA FNDDS Portions & Weights | obra do governo dos EUA / CC0 via FDC | sim | opcional | Excel | porções americanas | complementar para medidas caseiras genéricas |
| IBGE POF 2008-09 "Medidas Referidas" | PDF 545 p. ([liv50000](https://biblioteca.ibge.gov.br/visualizacao/livros/liv50000.pdf)); ~9.980 medidas/1.970 alimentos; reuso com citação é prática, não confirmado formalmente | provável, com citação | citar IBGE | só PDF | **100 % BR**, g/ml por medida caseira | **melhor fonte para `HOUSEHOLD_PORTIONS`**; confirmar termos com o IBGE antes de transcrever em massa; começar por ~80 alimentos mais frequentes |
| Rótulos/fabricante | dado factual de rótulo | sim | citar produto/data | OCR | exato para o produto | fonte `manufacturer`/`label_ocr`, só para a refeição ou via curadoria |
| Fator de parte comestível | TACO/TBCA já são por parte comestível; não há tabela de FC oficial encontrada | — | — | — | — | curadoria própria (coxa com osso 0,67–0,75; banana 0,65; ovo 0,88) com fonte por linha |

## Hierarquia contextual (BLOCO 10) — não é rígida, é por tipo de alimento

| Tipo | Ordem de preferência | Rastro exibido |
|---|---|---|
| alimento natural/preparação brasileira | TACO (verificado) → TBCA (subconjunto curado, uso não comercial) → edn_base curado → USDA genérico → OFF | "TACO 2011 · por 100 g" |
| industrializado | código de barras + país `br` (OFF/base) → marca+variante (OFF `br`) → rótulo lido (OCR) → OFF outro país (aviso) → genérico da categoria (último recurso, com aviso) | "Open Food Facts · rótulo BR · 2026-04" |
| receita caseira | receita pessoal (ingredientes + rendimento) | "sua receita · 4 porções" |
| refeição habitual | template pessoal confirmado | "você registrou 12×" |
| nada encontrado | estimativa rotulada (`ai_estimate`), nunca catálogo | "estimativa — confira" |

## Obrigações a implementar na UI (tela "Fontes")
Crédito TACO; crédito TBCA ("TBCA — USP/FoRC, v7.3, uso não comercial com citação"); "© Open Food Facts contributors" com link ao produto pelo código; data da fonte; "valores por 100 g/ml de parte comestível".

## Riscos jurídicos abertos (para o responsável)
1. TBCA: em uso **não comercial** por decisão do responsável (2026-12-08). Vira bloqueio no dia em que o app cobrar: autorização escrita da USP/FoRC ou remoção das linhas `source='tbca'` (rollback no rodapé de `sql/PROPOSAL_nv3_05_tbca_seed.sql`).
2. OFF share-alike: documentar que `source='open_food_facts'` é um cache derivado e disponibilizar export ODbL se solicitado; formalizar contato.
3. IBGE/FAO: confirmar termos antes de transcrever tabelas inteiras; valores pontuais revisados com citação são de baixo risco.
