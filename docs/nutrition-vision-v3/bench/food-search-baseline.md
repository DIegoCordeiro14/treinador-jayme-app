# Baseline da busca de alimentos (Open Food Facts search-a-licious)

Gerado em 2026-12-08T13:35:57.141Z por `scripts/nutrition/bench-food-search.ts`. Node v24.16.0. 24 consultas, 2 rodada(s) sequenciais.

## Latência por rodada

| rodada | p50 ms | p95 ms | max ms | consultas com best válido |
|---|---|---|---|---|
| cold | 254 | 683 | 975 | 24/24 |
| warm | 250 | 262 | 273 | 24/24 |

## Resultado por consulta (rodada warm)

| query | variants | hits | válidos (kcal) | best (nome / marca / kcal por 100) | unit | barcode | score | ms |
|---|---|---|---|---|---|---|---|---|
| bebida energética monster | bebida energética monster ; monster | 14 | 11 | Monster Cookies, Monster / Gregory-s-foods / 130 | ml | sim | 1 | 253 |
| monster zero sugar | monster zero sugar | 10 | 6 | Monster zero sugar / Monster / 11 | ml | sim | 1.3 | 273 |
| monster ultra | monster ultra | 10 | 10 | Monster ultra / Monster / 0 | ml | sim | 1.3 | 250 |
| monster energy zero ultra | monster energy zero ultra | 10 | 6 | Monster Energy Zero Ultra / Monster Energy / 3 | ml | sim | 1.3 | 251 |
| red bull | red bull | 10 | 7 | Red bull / Red Bull / 44 | ml | sim | 1.3 | 258 |
| coca cola zero | coca cola zero | 10 | 9 | Coca cola Zero / Coca-Cola / 0 | ml | sim | 1.3 | 249 |
| coca cola | coca cola | 10 | 8 | Coca Cola / Coke Zero / 43 | ml | sim | 1.3 | 249 |
| pão francês | pão francês | 10 | 9 | Pão francês / Quitanda / 266 | g | sim | 1.3 | 245 |
| feijoada | feijoada | 10 | 8 | Feijoada / Swift / 149 | g | sim | 1.3 | 247 |
| whey protein | whey protein | 10 | 10 | Whey Protein / Shark-pro / 385 | g | sim | 1.3 | 251 |
| arroz branco cozido | arroz branco cozido | 2 | 2 | Arroz Branco Cozido / — / 130 | g | sim | 1.3 | 251 |
| frango grelhado | frango grelhado | 10 | 10 | Miojo Saladaria Frango Grelhado / Nissin / 325 | g | sim | 1 | 245 |
| feijão carioca cozido | feijão carioca cozido | 3 | 3 | Feijão Carioca Temperado Cozido Camil 380g / Camil / 74 | g | sim | 1 | 250 |
| açaí | açaí | 10 | 9 | Açaí / Ruda / 116 | g | sim | 1.3 | 249 |
| pão de queijo | pão de queijo ; pao queijo | 20 | 20 | Pao de queijo / Mineiro / 273 | g | sim | 1.3 | 252 |
| tapioca | tapioca | 10 | 9 | TAPIOCA / Señor rico / 101 | g | sim | 1.3 | 246 |
| iogurte natural | iogurte natural | 10 | 10 | Iogurte Natural / Lano-alto / 149 | g | sim | 1.3 | 254 |
| água com gás | água com gás ; agua gas | 20 | 6 | Água Com Gás / Levity / 0 | g | sim | 1.3 | 255 |
| guaraná antarctica zero | guaraná antarctica zero | 5 | 4 | Guaraná Antarctica Zero / Antarctica / 0 | ml | sim | 1.3 | 260 |
| cerveja heineken | cerveja heineken | 10 | 8 | CERVEJA HEINEKEN LATA 350 ML / Heineken / 147 | ml | sim | 1 | 246 |
| barra de proteína | barra de proteína ; proteina | 20 | 18 | Barra de proteína / Eat-clean / 447 | g | sim | 1.3 | 262 |
| requeijão | requeijão | 10 | 8 | Requeijão / Crioulo / 201 | g | sim | 1.3 | 245 |
| leite integral | leite integral | 10 | 9 | Leite Integral / Camponesa / 58 | ml | sim | 1.3 | 252 |
| banana | banana | 10 | 9 | Banana / Chiquita / 89 | g | sim | 1.3 | 250 |

## Cenário Monster

Status: page_size=10 → 200; page_size=50 → 200.

### Candidatos crus para "monster" (page_size=10, como na rota)

| nome | marca | kcal/100 | quantity | unit | código | entra? |
|---|---|---|---|---|---|---|
| monster | — | — | — | — | 0070847022503 | não |
| Monster Energy | xx:Monster | 47.5352112676056 | 19.2 FL. OZ | ml | 0070847892359 | sim |
| Lemonade - Monster - Monster | xx:Monster Energy | 42 | — | — | 5061013942065 | sim |
| Monster cookie, monster | — | 447 | — | — | 0492860500033 | sim |
| Monster Cookies, Monster | xx:gregory-s-foods | 130 | — | — | 0830825089627 | sim |
| Monster | — | 237 | — | — | 0044205691205 | sim |
| Monster | xx:monster | 2.8169014084507 | — | — | 0070847037712 | sim |
| Monster | xx:monster | 10 | — | — | 0070897896260 | sim |
| monsters | — | — | — | — | 47151857 | não |
| Monster | — | 42 | 500ml | ml | 5056784917770 | sim |

### Válidos em page_size=50 (31)

- Monster Energy — Monster — 48 kcal
- Lemonade - Monster - Monster — Monster Energy — 42 kcal
- Monster cookie, monster — — — 447 kcal
- Monster Cookies, Monster — Gregory-s-foods — 130 kcal
- Monster — — — 237 kcal
- Monster — Monster — 3 kcal
- Monster — Monster — 10 kcal
- Monster — — — 42 kcal
- Monster — Monster — 47 kcal
- monster — MONSTER — 47 kcal
- monster — Mondter — 70 kcal
- Monster — — — 19 kcal
- Monster — — — 35 kcal
- Monster — Monster — 2 kcal
- Monsters — Vantastic-foods — 467 kcal
- Monster — MONSTER — 3 kcal
- Lando Norris zero cukru — Monster Energy — 2 kcal
- Monster — — — 467 kcal
- Monster — Monster — 100 kcal
- Monster — The Cookie Dough Cafe — 393 kcal
- Monster — — — 237 kcal
- Monster — Monster — 221 kcal
- Monsters — — — 511 kcal
- Monster — — — 3 kcal
- Monster — Monster — 2 kcal
- Monster — Monster — 25 kcal
- Monster — Monster-zero — 0 kcal
- Monster — Monster — 3 kcal
- Monster — Mamee — 436 kcal
- Monster — Monster — 7 kcal
- monster — Monster — 2 kcal

### pickBest por consulta de variante

| query | variants | pool | best | kcal | score | risco: Original para pedido de variante? | top5 |
|---|---|---|---|---|---|---|---|
| monster ultra | monster ultra | 10 | Monster ultra / Monster | 0 | 1.30 | não | Monster ultra (0 kcal, 1.3) › Monster ultra (11 kcal, 1.3) › Monster energy ultra (2 kcal, 1) › Monster Ultra - Monster Energy (14 kcal, 1) › Monster Energy Ultra Peachy Keen (3 kcal, 1) |
| monster zero | monster zero | 7 | Monster Absolutely zero / Monster | 3 | 1.00 | não | Monster Absolutely zero (3 kcal, 1) › Monster energy absolutely zero (4 kcal, 1) › Monster Absolutely Zero (13 kcal, 1) › Monster zero sugar (11 kcal, 1) › Monster Alarm Zero (3 kcal, 1) |
| monster zero sugar | monster zero sugar | 6 | Monster zero sugar / Monster | 11 | 1.30 | não | Monster zero sugar (11 kcal, 1.3) › monster zero sugar (3 kcal, 1.3) › Monster Energy Zero Sugar (2 kcal, 1) › Monster Energy Zero Sugar (3 kcal, 1) |
| monster energy zero ultra | monster energy zero ultra | 6 | Monster Energy Zero Ultra / Monster Energy | 3 | 1.30 | não | Monster Energy Zero Ultra (3 kcal, 1.3) › Monster energy zero ultra (2 kcal, 1.3) › Monster Zero açucar (2 kcal, 0.5) |
| bebida energética monster | bebida energética monster ; monster | 11 | Monster Cookies, Monster / Gregory-s-foods | 130 | 1.00 | não | Monster Cookies, Monster (130 kcal, 1) › Monster cookie, monster (447 kcal, 1) › Monster Energy - Ultra Fiesta Mango (3 kcal, 1) › Energético Mango Loco (100 kcal, 1) › Monster Energy (48 kcal, 1) |

## Produtos com 0 kcal (legítimos) e sem kcal

Sintético: kcal=0 explícito → mantido (calories=0); sem kcal → descartado (esperado).

| query | hits | 0 kcal crus | 0 kcal mantidos | sem kcal crus | sem kcal mantidos | best |
|---|---|---|---|---|---|---|
| coca cola zero | 10 | 6 | 6 | 1 | 0 | Coca cola Zero / Coca-Cola / 0 kcal |
| água | 10 | 1 | 1 | 8 | 0 | Água tônica / Ambev / 21 kcal |

## Endpoint legado (cgi/search.pl)

```json
{
  "url": "https://world.openfoodfacts.org/cgi/search.pl?search_terms=monster&json=1",
  "status": 503,
  "ms": 890,
  "content_type": "text/html",
  "is_json": false,
  "count": null,
  "products": null,
  "body_head": "<!DOCTYPE html> <html lang=\"en\"> <head> <meta charset=\"UTF-8\"> <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\"> <title>Page accessible to users with an Open Food Facts account - Open Food Facts</title> <style> * { margin: 0; padd"
}
```
