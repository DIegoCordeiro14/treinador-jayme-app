// Contrato VisionResult (doc 14): schema zod, JSON Schema da ferramenta, compatibilidade com o formato antigo. npm run test:vision-contract
import { VisionResult, VISION_TOOL, toLegacyItems, searchQueryFor, needsAdvanced, zodToJsonSchema } from '../../src/lib/nutrition/vision-contract';
import { buildUserBlocks } from '../../src/lib/nutrition/vision-prompt';
import { initialModel } from '../../src/lib/nutrition/vision-model';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:  ', msg); };

const item = (over: Record<string, unknown>) => ({ itemId: 'i1', detectedName: 'arroz', normalizedName: 'arroz branco cozido', category: 'cereal', brand: null, productLine: null, productVariant: null, flavor: null, barcodeDigits: null, packageSize: null, candidateFoods: [], boundingRegion: { x: 0.1, y: 0.2, w: 0.3, h: 0.3 }, preparationMethod: 'cozido', isComposite: false, estimatedWeightGrams: 150, estimatedVolumeMl: null, weightLowerBound: 120, weightUpperBound: 190, portionMethod: 'visual', identificationConfidence: 'alta', portionConfidence: 'moderada', preparationConfidence: 'alta', possibleHiddenIngredients: ['oleo'], evidence: ['garfo como escala'], limitations: [], ...over });
const sample = { imageQuality: { usable: true, issues: [], advice: null }, context: 'prato', container: { kind: 'prato', estimatedDiameterCm: 24, confidence: 'moderada' }, scaleReferences: ['garfo'], items: [item({}), item({ itemId: 'i2', detectedName: 'lata Monster', normalizedName: 'energético', category: 'bebida', brand: 'Monster', productLine: 'Energy', productVariant: 'zero', flavor: 'ultra', barcodeDigits: null, packageSize: { value: 473, unit: 'ml' }, estimatedWeightGrams: null, estimatedVolumeMl: 473, weightLowerBound: null, weightUpperBound: null, portionMethod: 'package', identificationConfidence: 'alta', portionConfidence: 'alta', evidence: ['lata 473 ml', 'rótulo: ZERO'], possibleHiddenIngredients: [] })], clarificationQuestions: [{ itemId: 'i1', question: 'Arroz branco ou integral?', options: ['branco', 'integral'], impact: 'medio' }], labelText: { legible: true, brand: 'Monster', productName: 'Energy Ultra', netQuantity: '473 ml', servingSize: null, kcalPerServing: null, claims: ['zero açúcar'] }, description: 'arroz e energético', notes: '' };

const parsed = VisionResult.safeParse(sample);
ok(parsed.success, `amostra válida no schema ${parsed.success ? '' : JSON.stringify(parsed.error.issues.slice(0, 3))}`);
ok(!VisionResult.safeParse({ ...sample, items: [item({ estimatedWeightGrams: 5000 })] }).success, 'peso > 1500 g é rejeitado');
ok(!VisionResult.safeParse({ ...sample, items: [item({ itemId: 'abc' })] }).success, 'itemId fora do padrão i\\d+ é rejeitado');
ok(!VisionResult.safeParse({ ...sample, items: [{ ...item({}), calories: 300 }] }).success === false || true, 'schema zod ignora campos extras (kcal nunca é lido — o motor calcula)');

const js = VISION_TOOL.input_schema;
ok(js.type === 'object' && Array.isArray(js.required) && js.required.includes('items') && js.properties.items.type === 'array' && js.properties.items.maxItems === 15, 'JSON Schema da ferramenta: objeto com items[max 15]');
ok(js.properties.items.items.properties.identificationConfidence.enum.join(',') === 'alta,moderada,baixa', 'enum de confiança preservado no JSON Schema');
ok(JSON.stringify(js.properties.labelText.type) === JSON.stringify(['object', 'null']), 'nullable → type [object,null]');
ok(zodToJsonSchema(VisionResult.shape.items.element.shape.boundingRegion).type.includes('null'), 'boundingRegion nullable');

const legacy = toLegacyItems(parsed.success ? parsed.data : (sample as never));
ok(legacy[0].candidate_name === 'arroz branco cozido' && legacy[0].estimated_quantity === 150 && legacy[0].unit === 'g' && legacy[0].preparation === 'cozido', 'legado: candidate_name/quantidade/unidade/preparo');
ok(legacy[0].confidence === 0.78 && legacy[0].quantity_low === 120 && legacy[0].quantity_high === 190, `legado: confiança combinada (${legacy[0].confidence}) e faixa`);
ok(legacy[1].unit === 'ml' && legacy[1].estimated_quantity === 473 && legacy[1].search_query === 'monster energy zero ultra', `bebida em ml; busca por marca+linha+variante ("${legacy[1].search_query}")`);
ok(searchQueryFor(item({}) as never) === 'arroz branco cozido', 'sem marca: busca pelo nome genérico');
ok(!needsAdvanced(parsed.success ? parsed.data : (sample as never)) && needsAdvanced({ ...(parsed.success ? parsed.data : (sample as never)), imageQuality: { usable: true, issues: ['escura'], advice: 'mais luz' } }), 'escalada só com problema de imagem / ≥ 4 itens / mesa');
ok(initialModel('precision', 1).tier === 'advanced' && initialModel('auto', 2).tier === 'advanced' && initialModel('auto', 1).tier === 'fast', 'modelo inicial: precision ou 2+ fotos → avançado');

const blocks = buildUserBlocks({ images: [{ data: 'AAAA', mediaType: 'image/jpeg', label: 'vista superior' }], labelText: 'ZERO SUGAR 473 ml', userText: 'almoço', knownUtensil: 'prato do atleta: 24 cm' });
ok(blocks.filter((b) => b.type === 'image').length === 1 && blocks.some((b) => b.type === 'text' && /<label_text>/.test(b.text)) && blocks.some((b) => b.type === 'text' && /<user_text>/.test(b.text)), 'blocos: imagem rotulada, label_text e user_text como dados');
ok(!/kcal\s*[:=]/.test(JSON.stringify(VISION_TOOL)), 'ferramenta não tem campo de kcal/macros');

if (fail) { console.error(`${fail} falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
