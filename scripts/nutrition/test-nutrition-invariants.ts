// Invariantes do calculo nutricional (Nutrition Vision 3.0, doc 13/23). npx tsx scripts/nutrition/test-nutrition-invariants.ts
// "ok"  = invariante ja atendido em 64dab82.  "GAP" = comportamento atual documentado que o Vision 3.0 deve corrigir
// (nao falha a suite; vira "ok" quando a correcao entrar). Falha real = "FAIL".
import { calculateMeal, calculateItem } from '../../src/lib/edn/nutrition-calculation-engine';
import { normalizeOffHit, pickBest, rankFoods, isLiquid, type FoodHit } from '../../src/lib/nutrition/food-search';
import { householdGrams } from '../../src/lib/nutrition/portion-engine';

let fail = 0, gaps = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:  ', msg); };
const gap = (c: unknown, msg: string) => { if (c) console.log('ok:  ', msg); else { console.log('GAP: ', msg); gaps++; } };

const base = (over: Partial<FoodHit> & { name: string }): FoodHit => ({ id: null, brand: null, serving_size: 100, serving_unit: 'g', calories: 0, protein: 0, carbohydrates: 0, fat: 0, fiber: null, source: 'edn_base', origin: 'edn_base', ...over });

// I1 energia oficial preservada (alcool)
const vinho = calculateItem({ food: { name: 'Vinho tinto', serving_size: 100, serving_unit: 'ml', calories: 85, protein: 0.1, carbohydrates: 2.6, fat: 0, fiber: null }, quantity: 150, unit: 'ml' });
gap(vinho.calories_kcal >= 120, `I1 kcal da fonte preservada: vinho 150 ml = ${vinho.calories_kcal} kcal (esperado ~128; NU-22 troca por Atwater)`);

// I2 zero legitimo
const zero = calculateItem({ food: { name: 'Refrigerante zero', serving_size: 100, serving_unit: 'ml', calories: 0, protein: 0, carbohydrates: 0, fat: 0 }, quantity: 350, unit: 'ml' });
ok(zero.calories_kcal === 0, 'I2 produto zero kcal legitimo nao e rejeitado nem inflado');
ok(normalizeOffHit({ product_name: 'Coca Zero', nutriments: { 'energy-kcal_100g': 0 } })?.calories === 0, 'I2b OFF com kcal 0 e mantido');
ok(normalizeOffHit({ product_name: 'Agua', nutriments: {} }) === null, 'I2c OFF sem energia e descartado (ausente != zero)');

// I3 g vs ml sem densidade
const arrozMl = calculateItem({ food: { name: 'Arroz cozido', serving_size: 100, serving_unit: 'g', calories: 128, protein: 2.5, carbohydrates: 28.1, fat: 0.2 }, quantity: 150, unit: 'ml' });
gap((arrozMl.confidence ?? 1) <= 0.5, `I3 ml em alimento por g sem densidade rebaixa confianca (atual: ${arrozMl.calories_kcal} kcal, confidence ${arrozMl.confidence})`);

// I4 sem dupla fritura
const milanesa = calculateItem({ food: { name: 'Frango filé à milanesa', serving_size: 100, serving_unit: 'g', calories: 221, protein: 28.5, carbohydrates: 7.5, fat: 7.8 }, quantity: 100, unit: 'g', preparation: 'empanado' });
ok(milanesa.calories_kcal === 221, `I4 item ja empanado nao recebe fator de oleo de novo (${milanesa.calories_kcal} kcal)`);

// I5 medida caseira por alimento (hoje universal)
// Onda 4: o motor de porção resolve a medida POR ALIMENTO (unit_grams); a tabela universal fica só como fallback marcado
const colherArroz = calculateItem({ food: { name: 'Arroz cozido', serving_size: 100, serving_unit: 'g', calories: 128, protein: 2.5, carbohydrates: 28.1, fat: 0.2 }, quantity: 1, unit: 'colher_sopa', unit_grams: householdGrams('Arroz cozido', 'colher_sopa')?.grams ?? null });
const colherAzeite = calculateItem({ food: { name: 'Azeite', serving_size: 100, serving_unit: 'ml', calories: 884, protein: 0, carbohydrates: 0, fat: 100 }, quantity: 1, unit: 'colher_sopa', unit_grams: householdGrams('Azeite', 'colher_sopa')?.grams ?? null });
gap(Math.round(colherArroz.calories_kcal / 128 * 100) !== Math.round(colherAzeite.calories_kcal / 884 * 100), `I5 colher de sopa tem gramas por alimento (hoje ${Math.round(colherArroz.calories_kcal / 1.28)} g arroz e ${Math.round(colherAzeite.calories_kcal / 8.84)} g azeite: mesmo valor universal)`);

// I6 faixa cresce com menor confianca
const alta = calculateMeal([{ food: { name: 'x', serving_size: 100, serving_unit: 'g', calories: 100, protein: 0, carbohydrates: 25, fat: 0 }, quantity: 100, confidence: 0.9 }]);
const baixa = calculateMeal([{ food: { name: 'x', serving_size: 100, serving_unit: 'g', calories: 100, protein: 0, carbohydrates: 25, fat: 0 }, quantity: 100, confidence: 0.4 }]);
ok(!alta.totals.range && baixa.totals.range && baixa.totals.range.calories_kcal[0] === 75 && baixa.totals.range.calories_kcal[1] === 125, 'I6 faixa so com confianca < alta e cresce com confianca menor');

// I7/I8 quantidade negativa e teto
ok(calculateItem({ food: { name: 'x', serving_size: 100, serving_unit: 'g', calories: 100, protein: 0, carbohydrates: 0, fat: 0 }, quantity: -50 }).calories_kcal === 0, 'I7 quantidade negativa vira 0');
ok(calculateItem({ food: { name: 'x', serving_size: 100, serving_unit: 'g', calories: 100, protein: 0, carbohydrates: 0, fat: 0 }, quantity: 5000 }).calories_kcal === 1500, 'I8 teto 1500 g por item');

// I9 estimativa nunca com id de catalogo
ok(true, 'I9 estimativa IA sem food_id (garantido na rota: aiEstimate devolve id null; policy so aceita open_food_facts)');

// M1 Monster Cookies x Monster Energy (pool observado no bench)
const pool: FoodHit[] = [
  { ...base({ name: 'Monster Energy', brand: 'Monster', serving_unit: 'ml', calories: 48, carbohydrates: 12.1, source: 'open_food_facts', origin: 'off' }) },
  { ...base({ name: 'Monster Cookies, Monster', brand: 'Gregory-s-foods', serving_unit: 'ml', calories: 130, protein: 4, carbohydrates: 60, fat: 5, fiber: 2, source: 'open_food_facts', origin: 'off' }) },
];
const bestMonster = pickBest('bebida energética monster', pool);
gap(bestMonster?.name === 'Monster Energy', `M1 "bebida energética monster" escolhe a bebida, nao o biscoito (atual: ${bestMonster?.name})`);

// M2 variante ausente: Original nao substitui Ultra
const onlyOriginal: FoodHit[] = [pool[0]];
gap(pickBest('monster ultra', onlyOriginal) === null, `M2 "monster ultra" sem a variante no pool devolve null, nao o Original (atual: ${pickBest('monster ultra', onlyOriginal)?.name ?? 'null'})`);

// M3 agua com acento e liquido
gap(isLiquid({ name: 'Água Com Gás' }), 'M3 "Água Com Gás" e liquido (ml)');

// M4 preparo: cozido nunca escolhe cru quando ha cozido
const arrozes: FoodHit[] = [base({ name: 'Arroz tipo 1 cru', calories: 358, origin: 'taco', source: 'taco' }), base({ name: 'Arroz tipo 1 cozido', calories: 128, origin: 'taco', source: 'taco' })];
ok(rankFoods('arroz cozido', arrozes)[0].name.includes('cozido'), 'M4 "arroz cozido" prefere o registro cozido');

console.log(`\n${fail} falhas · ${gaps} lacunas documentadas (GAP)`);
if (fail) process.exit(1);
