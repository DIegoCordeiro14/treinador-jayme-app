// Auditoria metodológica — NUTRIÇÃO: registro de refeição (motor determinístico de cálculo).
// Rodar: npx tsx scripts/methodology-audit/nutrition/meal-calc-checks.ts
import { calculateItem, calculateMeal, compareToTargets, type FoodBaseItem } from '../../../src/lib/edn/nutrition-calculation-engine';
import { analyzeNutritionAdherence } from '../../../src/lib/edn/nutrition-adherence-engine';
import { check, info, summary } from './_harness';

const frango: FoodBaseItem = { name: 'peito de frango grelhado', serving_size: 100, serving_unit: 'g', calories: 159, protein: 32, carbohydrates: 0, fat: 2.5 };
const arroz: FoodBaseItem = { name: 'arroz branco cozido', serving_size: 100, serving_unit: 'g', calories: 128, protein: 2.5, carbohydrates: 28, fat: 0.2 };
const ovo: FoodBaseItem = { name: 'ovo cozido', serving_size: 100, serving_unit: 'g', calories: 146, protein: 13.3, carbohydrates: 0.6, fat: 9.5 };

// 1) determinismo/linearidade
const a = calculateItem({ food: frango, quantity: 150, unit: 'g' });
check('CALC.linear', a.calories_kcal === Math.round(159 * 1.5) && a.protein_g === 48, `150 g frango → ${a.calories_kcal} kcal, ${a.protein_g} g P`);

// 2) fator de preparo multiplica PROTEÍNA e CARBO (óleo só acrescenta gordura)
const fr = calculateItem({ food: frango, quantity: 150, unit: 'g', preparation: 'frito' });
check('CALC.preparo-so-gordura', fr.protein_g === a.protein_g, `frito: proteína ${a.protein_g} → ${fr.protein_g} g; carbo/kcal ×1,35 (kcal ${fr.calories_kcal}, gordura ${fr.fat_g} g)`);
const emp = calculateItem({ food: arroz, quantity: 100, unit: 'g', preparation: 'empanado' });
info('CALC.preparo-empanado', `arroz "empanado": carbo 28 → ${emp.carbs_g} g, proteína 2,5 → ${emp.protein_g} g (fator ×1,5 em todos os macros)`);
// 2b) alimento da base já "frito" + preparo "frito" escolhido → dupla aplicação
const batataFrita: FoodBaseItem = { name: 'batata frita', serving_size: 100, serving_unit: 'g', calories: 312, protein: 3.4, carbohydrates: 41, fat: 15 };
const bf = calculateItem({ food: batataFrita, quantity: 100, unit: 'g', preparation: 'frito' });
check('CALC.sem-dupla-fritura', bf.calories_kcal === 312, `"batata frita" da base + preparo "frito" (IA costuma devolver) → ${bf.calories_kcal} kcal (base 312)`);

// 3) unidades caseiras
const u1 = calculateItem({ food: ovo, quantity: 2, unit: 'un' });
info('CALC.un', `2 "un" de ovo = ${u1.calories_kcal} kcal (assume 50 g/un para qualquer alimento)`);
const u2 = calculateItem({ food: arroz, quantity: 3, unit: 'colher' });
check('CALC.unidade-desconhecida', u2.calories_kcal > 10, `3 "colher" (sem _sopa) de arroz → tratado como 3 g → ${u2.calories_kcal} kcal`);
const u3 = calculateItem({ food: arroz, quantity: 2, unit: 'colher de sopa' });
info('CALC.colher-de-sopa', `"colher de sopa" → chave "colher_de_sopa" → ${u3.calories_kcal} kcal (esperado ~${Math.round(128 * 0.3)})`);
const u4 = calculateItem({ food: frango, quantity: 1, unit: 'xícara' });
info('CALC.xicara-acentuada', `"xícara" → ${u4.calories_kcal} kcal (replace só troca a 1ª ocorrência de ç/í)`);

// 4) entradas inválidas
const neg = calculateItem({ food: arroz, quantity: -200, unit: 'g' });
check('CALC.quantidade-negativa', neg.calories_kcal >= 0, `quantidade −200 g → ${neg.calories_kcal} kcal`);
const huge = calculateItem({ food: arroz, quantity: 5000, unit: 'g' });
check('CALC.quantidade-implausivel', huge.calories_kcal < 3000, `5000 g de arroz numa refeição → ${huge.calories_kcal} kcal sem alerta`);

// 5) consistência 4/4/9 da base (Open Food Facts / base própria não são validados)
const inconsist: FoodBaseItem = { name: 'produto OFF', serving_size: 100, serving_unit: 'g', calories: 50, protein: 20, carbohydrates: 30, fat: 10 };
const inc = calculateItem({ food: inconsist, quantity: 100, unit: 'g' });
const atw = inc.protein_g * 4 + inc.carbs_g * 4 + inc.fat_g * 9;
// Vision 3.0 (C1): a energia da fonte é preservada e a divergência vira FLAG — nunca substituição silenciosa
check('CALC.valida-atwater', inc.calories_kcal === 50 && inc.flags.includes('atwater_mismatch'), `item com kcal ${inc.calories_kcal} e macros somando ${atw} kcal → flags ${inc.flags.join(',')}`);

// 6) incerteza: confiança média, mas totais retornados como número único
const meal = calculateMeal([{ food: frango, quantity: 150, confidence: 0.4 }, { food: arroz, quantity: 200, confidence: 0.5 }]);
check('CALC.incerteza-nos-totais', 'range' in meal.totals || 'uncertainty' in (meal as object), `confiança ${meal.confidenceLevel} (${meal.avgConfidence}) mas totais = ${meal.totals.calories_kcal} kcal sem faixa (a faixa ±15% só existe no componente, p/ foto)`);

// 7) comparação com a meta: proteína acima nunca é alerta, gordura acima/abaixo sem mensagem
const cmp = compareToTargets({ kcal: 2000, protein: 100, carbs: 250, fat: 120 }, { kcal: 2000, protein: 160, carbs: 250, fat: 60 });
info('CALC.compare', `status ${JSON.stringify(cmp.status)} · mensagens: ${cmp.messages.join(' | ')} (gordura 2× a meta sem mensagem)`);

// 8) motor de aderência por macro (separa registrar × seguir) — existe, mas nenhuma rota o chama
const adh = analyzeNutritionAdherence([
  { dateISO: '2026-11-01', calories: 2900, protein: 120, carbs: 350, fat: 110 },
  { dateISO: '2026-11-02', calories: 3000, protein: 110, carbs: 360, fat: 115 },
], { calories: 2000, protein: 180, carbs: 200, fat: 60 }, 'weight_loss', 2);
info('ADH.motor-morto', `analyzeNutritionAdherence: registro ${adh.loggingAdherence}, aderência às metas ${adh.targetAdherence} (${adh.note}) — não importado por nenhuma rota/tela`);

summary('meal-calc-checks');
