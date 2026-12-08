// Busca de alimentos (base + Open Food Facts): normalização, variantes, líquido, ranking. npm run test:food-search
import { normalizeOffHit, queryVariants, isLiquid, rankFoods, pickBest, matchScore, toFoodsRow, offSearchUrl, originFromSource, type FoodHit } from '../src/lib/nutrition/food-search';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };

ok(JSON.stringify(queryVariants('bebida energética monster')) === JSON.stringify(['bebida energética monster', 'monster']), `variantes: frase + só o específico (${queryVariants('bebida energética monster').join(' | ')})`);
ok(queryVariants('arroz branco cozido').length === 1, 'sem palavra genérica: só a consulta original');
ok(offSearchUrl('monster').startsWith('https://search.openfoodfacts.org/search?q=monster&langs=pt%2Cen'), 'URL do endpoint novo (search-a-licious), não o cgi/search.pl (503)');

const monster = normalizeOffHit({ code: '070847811169', product_name: 'monster energy', product_name_pt: 'Monster Energy', brands: ['xx:monster'], quantity: '473 ml', product_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 47.5, proteins_100g: 0, carbohydrates_100g: 12.1478, fat_100g: 0, sugars_100g: 11 } }, 'bebida energética monster');
ok(!!monster && monster.serving_unit === 'ml' && monster.calories === 48 && monster.carbohydrates === 12.1 && monster.brand === 'Monster' && monster.name === 'Monster Energy', `OFF → por 100 ml, kcal inteira, marca sem prefixo (${JSON.stringify(monster)})`);
ok(normalizeOffHit({ product_name: 'Monster Original', brands: ['xx:monster'], nutriments: {} }) === null, 'produto sem kcal não entra (nada inventado)');
ok(normalizeOffHit({ product_name: 'Energia', nutriments: { energy_100g: 836 } })?.calories === 200, 'só kJ → converte para kcal');
ok(isLiquid({ name: 'Suco de laranja' }) && !isLiquid({ name: 'Pão francês', categories_tags: ['en:breads'] }) && isLiquid({ name: 'X', quantity: '1,5l' }), 'detecção de líquido por nome, categoria e quantidade');

const base: FoodHit[] = [
  { id: 'a', name: 'Refrigerante cola', brand: null, serving_size: 100, serving_unit: 'ml', calories: 42, protein: 0, carbohydrates: 10.6, fat: 0, fiber: null, source: 'edn_base', origin: 'edn_base' },
  { id: 'b', name: 'Arroz integral cozido', brand: null, serving_size: 100, serving_unit: 'g', calories: 124, protein: 2.6, carbohydrates: 25.8, fat: 1, fiber: 2.7, source: 'taco', origin: 'taco' },
];
const off: FoodHit[] = [monster!, { ...monster!, name: 'Monster Energy', brand: 'Monster', protein: 0, fiber: null, carbohydrates: 0 }, { ...monster!, name: 'Monster Energy Ultra Zero', calories: 1, carbohydrates: 0.3 }];
const ranked = rankFoods('bebida energética monster', [...base, ...off]);
ok(ranked[0].name === 'Monster Energy' && ranked.filter((f) => f.name === 'Monster Energy').length === 1 && ranked[0].carbohydrates === 12.1, `ranking: Monster primeiro, deduplicado ficando o mais completo (${ranked.map((f) => f.name).join(' > ')})`);
ok(rankFoods('arroz', [...base, ...off])[0].origin === 'taco' && rankFoods('cola', [...base, ...off])[0].origin === 'edn_base', 'base própria antes do online quando casa');
ok(pickBest('bebida energética monster', [...base, ...off])?.name === 'Monster Energy', 'melhor candidato para a IA: o que casa com o pedido');
ok(pickBest('bebida energética monster', base) === null, 'sem casamento mínimo: null (a tela pede escolha, não chuta cola)');
ok(matchScore('frango grelhado', 'Frango, peito, sem pele, grelhado') > 0.9 && matchScore('frango grelhado', 'Carne bovina acém moído cozido') < 0.3, 'pontuação por termos (ordem livre)');
const row = toFoodsRow(monster!, 'bebida energética monster');
ok(row.source === 'open_food_facts' && row.serving_unit === 'ml' && String(row.search_terms).includes('off:070847811169') && String(row.search_terms).includes('monster'), 'linha para gravar na base guarda consulta, marca e código');

// NV3 · TBCA: coluna source → origem; TBCA ranqueia como base verificada (antes do OFF), nunca como estimativa
ok(originFromSource('tbca') === 'tbca' && originFromSource('taco') === 'taco' && originFromSource('open_food_facts') === 'off' && originFromSource(null) === 'edn_base' && originFromSource('edn_base') === 'edn_base', 'originFromSource: tbca/taco/off/base');
const tbcaArroz: FoodHit = { ...base[0], id: 't1', serving_unit: 'g', brand: null, name: 'Arroz polido cozido com óleo e sal', calories: 128, protein: 2.5, carbohydrates: 26.0, fat: 1.2, fiber: 1.0, source: 'tbca', origin: 'tbca' };
ok(rankFoods('arroz cozido', [...off, tbcaArroz]).findIndex((f) => f.origin === 'tbca') === 0, 'TBCA antes do Open Food Facts quando casa com a consulta');

if (fail) { console.error(`${fail} testes falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
