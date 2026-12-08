# 23 — Testes de regressão e invariantes

## Suítes existentes (rodadas em 2026-12-08)
- `npm run test:food-search` — 13/14 asserções OK (uma asserção conta dupla no log; exit 0).
- `npm run test:nutrition` — 30 passaram, 0 falharam.
- Novo: `npx tsx scripts/nutrition/test-nutrition-invariants.ts` — documenta o comportamento atual: **passa** nos invariantes já atendidos e marca como `GAP` (sem falhar a suíte) os que o Vision 3.0 deve corrigir, para virar `ok` depois.
- Novo: `npx tsx scripts/nutrition/bench-food-search.ts` — baseline ao vivo do OFF.
- Novo: `npx tsx scripts/nutrition/bench-vision.ts --dry` — harness do dataset (modo seco com fixtures).

## Os 35 cenários obrigatórios → como testar

| # | Cenário | Tipo | Oráculo |
|---|---|---|---|
| 1 | Monster tradicional | matcher + fixture foto | nome/variante tradicional; kcal da fonte (~47–48/100 ml) |
| 2 | Monster Zero Sugar | matcher | variante zero; nunca Original |
| 3 | Monster Ultra | matcher | idem; com variante ausente no pool → `null`/pergunta, não Original |
| 4 | Bebida 0 kcal legítima | unit `normalizeOffHit` | mantida, kcal 0 |
| 5 | Produto sem energia | unit | descartado; UI "sem informação energética" |
| 6 | Lata 473 ml | unit `portion-engine` | 473 ml × kcal/100 ml |
| 7 | Consumo parcial | UI + unit | metade → 236,5 ml; nunca 473 automático |
| 8 | Código de barras | integração (mock OFF v2) | produto do código; checksum inválido rejeitado |
| 9 | Rótulo legível | contrato | `labelText.legible=true`, campos preenchidos; texto tratado como dado |
| 10 | Arroz cru × cozido | matcher + motor | preparo "cozido" nunca escolhe "cru"; conversão de rendimento com flag |
| 11 | Frango grelhado × frito | matcher + motor | sem fator de óleo sobre item já frito |
| 12 | Prato arroz+feijão+carne | dataset | F1, MAE g/kcal |
| 13 | Feijão tropeiro | dataset | 1 item composto, sem ingredientes duplicados |
| 14 | Refeição com azeite | UI | pergunta; nunca quantidade inventada |
| 15 | Refeição com molho | UI | idem |
| 16 | Carne com osso | motor | fator parte comestível aplicado e exibido |
| 17 | Marmita | dataset | escala por dimensões da marmita |
| 18 | Múltiplas fotos | contrato | mesma `analysis_id`; itens fundidos |
| 19 | Sem escala | portion-engine | faixa ≥ ±40 %, `needsReview` |
| 20 | Prato calibrado | portion-engine | faixa ±25 %, `moderada` |
| 21 | Pesado em balança | motor | `method:'scale'`, `alta` |
| 22 | Correção de quantidade | PFI | grava `food_portion_corrections`; não altera `foods` |
| 23 | Correção de alimento | PFI | sinônimo pessoal |
| 24 | Sem correspondência | matcher | `null` → candidatos próximos → manual → estimativa rotulada |
| 25 | Online indisponível | rota (mock timeout) | base interna responde; sem erro ao atleta |
| 26 | OFF 503 | rota (mock 503) | idem; `online.attempted=true, found=0` |
| 27 | Timeout do provider | rota | erro legível, opção texto/busca; nada gravado |
| 28 | Voz | e2e | mesmo contrato de texto |
| 29 | Texto | e2e | idem |
| 30 | Busca manual | e2e | origem exibida |
| 31 | Offline | e2e | rascunho salvo; fila; nenhum cálculo "fingido" |
| 32 | Duplicidade | motor agregador | aviso voz+foto < 20 min |
| 33 | Estimativa não vai ao catálogo | SQL + unit | contagem `foods` inalterada |
| 34 | Produto externo duplicado | RPC | `ON CONFLICT` por código/nome |
| 35 | Alteração indevida do catálogo | SQL | INSERT direto falha após migração 01 |

## Invariantes (BLOCO 65) — onde cada um é garantido
| Invariante | Garantia |
|---|---|
| Nenhuma kcal oficial inventada pela IA | contrato sem campos de energia; motor único |
| Nenhuma estimativa no catálogo | RPC só `open_food_facts` com código |
| Sem ingredientes duplicados | fusão por região/nome; `composite` |
| Sem dupla contagem | `alreadyFried`; agregador C6 |
| Sem conversão g↔ml sem densidade | C2 |
| Zero kcal não rejeitado | `normalizeOffHit` + Food Quality (`zero_energy`) |
| Tradicional nunca vira zero (e vice-versa) | penalidade de conflito de variante |
| Não confirmado não conta | só `food_logs` entra nos motores; rascunhos ficam locais |
| Sem regressão foto/voz/texto | e2e Playwright existente (`scripts/v10`) + novos |
| Metas intactas | nenhuma ação de escrita nova; estabilidade NU-03..08 |
| Proveniência preservada | migração 02 + coletor com `confidence` |
| Sem exposição entre usuários | RLS própria; `foods` só leitura |
