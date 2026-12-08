// Motor de porção (doc 10), tabelas (doc 11) e código de barras (doc 08). npm run test:portion-engine
import { estimatePortion, householdGrams, edibleFromGross, yieldConvert, densityFor, priorFromCorrections } from '../../src/lib/nutrition/portion-engine';
import { portionFoodFor } from '../../src/lib/nutrition/portion-tables';
import { calculateItem } from '../../src/lib/edn/nutrition-calculation-engine';
import { isValidBarcode, normalizeBarcode } from '../../src/lib/nutrition/barcode';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:  ', msg); };

ok(portionFoodFor('Arroz, tipo 1, cozido')?.key === 'arroz_branco_cozido' && portionFoodFor('arroz integral cozido')?.key === 'arroz_integral_cozido', 'casamento por nome: arroz branco × integral');
ok(portionFoodFor('Feijão carioca cozido')?.key === 'feijao_cozido_com_caldo' && portionFoodFor('Água com gás')?.key === 'agua', 'casamento com acento');
const colherArroz = householdGrams('arroz branco cozido', 'colher de sopa', 'cheia'), colherAzeite = householdGrams('azeite de oliva', 'colher_sopa', 'cheia');
ok(colherArroz?.grams === 25 && colherAzeite?.grams === 13 && colherArroz.specific && colherAzeite.specific, `I5: colher de sopa por alimento (arroz ${colherArroz?.grams} g, azeite ${colherAzeite?.grams} g)`);
ok(householdGrams('xuxu misterioso', 'colher_sopa')?.specific === false, 'alimento fora da tabela → medida genérica MARCADA');
ok(householdGrams('feijão', 'concha', 'media')?.grams === 113, 'concha média de feijão ≈ 113 g (86–140, IBGE a confirmar)');

// motor usa unit_grams do portion-engine
const arroz = { name: 'Arroz, tipo 1, cozido', serving_size: 100, serving_unit: 'g', calories: 128, protein: 2.5, carbohydrates: 28.1, fat: 0.2 };
const viaEngine = calculateItem({ food: arroz, quantity: 2, unit: 'colher_sopa', unit_grams: colherArroz!.grams });
ok(viaEngine.calories_kcal === Math.round(128 * 0.5) && !viaEngine.flags.includes('household_generic'), `2 colheres cheias de arroz = 50 g → ${viaEngine.calories_kcal} kcal, sem flag genérica`);

ok(edibleFromGross('coxa de frango assada', 150)?.grams === 105 && edibleFromGross('banana prata', 100)?.grams === 65, 'parte comestível: coxa 0,70, banana 0,65');
ok(edibleFromGross('arroz', 100) === null, 'sem fator conhecido → null (não aplica)');
ok(yieldConvert('arroz branco', 100, 'raw', 'cooked')?.grams === 270 && yieldConvert('peito de frango', 200, 'raw', 'cooked')?.grams === 150, 'rendimento cru→cozido: arroz 2,7; frango 0,75');
ok(yieldConvert('frango', 150, 'cooked', 'raw')?.grams === 200, 'cozido→cru inverte o fator');
ok(densityFor('leite integral')?.density === 1.03 && densityFor('coisa estranha', 'cereal')?.density === 0.75 && densityFor('coisa estranha') === null, 'densidade por alimento → categoria → null');

const pesado = estimatePortion({ foodName: 'frango grelhado', measured: { grams: 180, kind: 'scale' } });
ok(pesado.grams === 180 && pesado.method === 'scale' && pesado.confidence === 'alta' && pesado.range![0] === 176, 'pesado: faixa ±2%, alta');
const emb = estimatePortion({ foodName: 'monster energy', measured: { ml: 473, kind: 'package' } });
ok(emb.grams === 492 && emb.method === 'package' && emb.evidence.some((e) => /densidade 1.04/.test(e)), `embalagem 473 ml → ${emb.grams} g via densidade do energético`);
const caseira = estimatePortion({ foodName: 'feijão preto', household: { measure: 'concha', count: 2, fill: 'cheia' } });
ok(caseira.grams === 280 && caseira.method === 'household' && caseira.confidence === 'moderada' && !caseira.needsReview, '2 conchas cheias de feijão = 280 g, moderada');
const geo = estimatePortion({ foodName: 'arroz branco cozido', visual: { areaFraction: 0.25, heightClass: 'media' }, scale: { kind: 'known', plateDiameterCm: 24 } });
ok(geo.method === 'volume_geometric' && geo.grams! > 200 && geo.grams! < 300 && geo.confidence === 'moderada', `geométrico: 25% de prato 24 cm, 3 cm → ${geo.grams} g (${geo.range})`);
const geoApprox = estimatePortion({ foodName: 'arroz branco cozido', visual: { areaFraction: 0.25, heightClass: 'media' }, scale: { kind: 'approximate' } });
ok(geoApprox.confidence === 'baixa' && geoApprox.needsReview && geoApprox.range![1] > geo.range![1], 'escala aproximada: baixa, faixa mais larga, revisar');
const visual = estimatePortion({ foodName: 'salada', modelEstimateG: 60, modelRange: [40, 90], scale: { kind: 'unavailable' } });
ok(visual.method === 'visual_ai' && visual.range![0] === 36 && visual.range![1] === 90 && visual.needsReview, 'visual sem escala: faixa ≥ ±40%, união com a faixa do modelo, revisar');
const blend = estimatePortion({ foodName: 'arroz branco', modelEstimateG: 100, scale: { kind: 'known', plateDiameterCm: 24 }, userPrior: { medianG: 160, n: 4, avgWeight: 0.8 } });
ok(blend.method === 'prior_blend' && blend.grams === 124 && blend.range![1] === 160, `blend 60/40 com histórico (n=4): ${blend.grams} g, faixa até 160`);
ok(estimatePortion({ foodName: 'arroz', modelEstimateG: 100, userPrior: { medianG: 160, n: 2, avgWeight: 1 } }).method === 'visual_ai', 'prior com n<3 não entra');
ok(estimatePortion({ foodName: 'x' }).grams === null && estimatePortion({ foodName: 'x' }).needsReview, 'sem nada → null + revisar');
const prior = priorFromCorrections([{ corrected_quantity: 150, method: 'scale' }, { corrected_quantity: 170, method: 'household' }, { corrected_quantity: 160, method: 'visual_user' }]);
ok(prior?.n === 3 && prior.medianG === 160 && Math.abs(prior.avgWeight - 0.633) < 0.01, `prior das correções: mediana ${prior?.medianG} g, peso médio ${prior?.avgWeight.toFixed(2)}`);
ok(priorFromCorrections([{ corrected_quantity: 150, method: 'scale' }]) === null, 'menos de 3 correções → sem prior');

ok(isValidBarcode('4006381333931') && isValidBarcode('96385074') && !isValidBarcode('4006381333932'), 'EAN-13 e EAN-8 válidos; dígito errado rejeitado');
ok(normalizeBarcode('036000291452') === '0036000291452' && isValidBarcode('036000291452'), 'UPC-A vira EAN-13 com zero à esquerda');
ok(normalizeBarcode('abc') === null && !isValidBarcode('123'), 'texto/curto → inválido');

if (fail) { console.error(`${fail} falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
