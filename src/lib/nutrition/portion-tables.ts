// Tabelas de porção (Nutrition Vision 3.0 · doc 11 → código). Transcrição revisada de 11-FOOD-DENSITY-MATRIX.csv.
// Fontes: FAO/INFOODS Density Database v2 (densidades), TACO (parte comestível, unidades), IBGE POF 2008-09 "Tabela de
// Medidas Referidas" (medidas caseiras — uso dos valores a confirmar quanto aos termos; até lá, marcados como `ibge_pending`),
// rótulos (latas/scoop) e curadoria EDN (marcados `edn_estimate`, a revisar com pesagens do dataset 21).
// Puro. Nada aqui é "verdade": são equivalências com faixa; o atleta sempre pode corrigir.

export type PortionSource = 'fao_infoods' | 'taco' | 'ibge_pending' | 'label' | 'edn_estimate' | 'physics';
export interface HouseholdEntry { measure: string; rasa_g: number; cheia_g: number; source: PortionSource }
export interface PortionFood { key: string; category: string; density_g_ml: number; densitySource: PortionSource; match: RegExp; household: HouseholdEntry[]; edibleFactor?: number; note?: string }

const H = (measure: string, rasa_g: number, cheia_g: number, source: PortionSource = 'ibge_pending'): HouseholdEntry => ({ measure, rasa_g, cheia_g, source });

export const PORTION_FOODS: PortionFood[] = [
  { key: 'arroz_branco_cozido', category: 'cereal', density_g_ml: 0.80, densitySource: 'fao_infoods', match: /\barroz\b(?!.*integral)/, household: [H('colher_sopa', 20, 25), H('colher_servir', 30, 45), H('escumadeira', 60, 90, 'edn_estimate'), H('xicara', 120, 160, 'edn_estimate')] },
  { key: 'arroz_integral_cozido', category: 'cereal', density_g_ml: 0.78, densitySource: 'fao_infoods', match: /\barroz\b.*integral/, household: [H('colher_sopa', 20, 25), H('colher_servir', 30, 45)] },
  { key: 'feijao_cozido_com_caldo', category: 'leguminosa', density_g_ml: 1.05, densitySource: 'fao_infoods', match: /\bfeij[aã]o\b(?!.*tropeiro)|\blentilha\b|\bgr[aã]o de bico\b/, household: [H('concha', 86, 140), H('colher_sopa', 18, 25, 'edn_estimate')] },
  { key: 'feijao_tropeiro', category: 'preparacao', density_g_ml: 0.75, densitySource: 'edn_estimate', match: /tropeiro/, household: [H('colher_servir', 40, 60, 'edn_estimate')] },
  { key: 'farofa', category: 'preparacao', density_g_ml: 0.55, densitySource: 'edn_estimate', match: /farofa/, household: [H('colher_sopa', 12, 18)] },
  { key: 'macarrao_cozido', category: 'cereal', density_g_ml: 0.65, densitySource: 'fao_infoods', match: /macarr[aã]o|espaguete|penne|talharim|massa\b/, household: [H('pegador', 80, 110, 'edn_estimate'), H('escumadeira', 70, 100, 'edn_estimate')] },
  { key: 'pure_de_batata', category: 'preparacao', density_g_ml: 1.00, densitySource: 'fao_infoods', match: /pur[eê]/, household: [H('colher_sopa', 25, 35)] },
  { key: 'batata_cozida', category: 'tuberculo', density_g_ml: 1.05, densitySource: 'fao_infoods', match: /\bbatata\b(?!.*(frita|doce|pur))/, household: [H('unidade', 90, 120, 'taco')] },
  { key: 'mandioca_cozida', category: 'tuberculo', density_g_ml: 1.10, densitySource: 'fao_infoods', match: /mandioca|aipim|macaxeira/, household: [H('pedaco', 60, 90)] },
  { key: 'carne_bovina_grelhada', category: 'carne', density_g_ml: 1.05, densitySource: 'fao_infoods', match: /\bcarne\b|bife|patinho|alcatra|picanha|contrafil[eé]|fil[eé] mignon|ac[eé]m|cox[aã]o/, household: [H('bife', 100, 130), H('unidade', 100, 130), H('fatia', 30, 45, 'edn_estimate')] },
  { key: 'frango_peito_grelhado', category: 'carne', density_g_ml: 1.05, densitySource: 'fao_infoods', match: /frango(?!.*(coxa|sobrecoxa|asa))|peito de frango/, household: [H('file', 100, 140), H('unidade', 100, 140), H('fatia', 30, 45, 'edn_estimate')] },
  { key: 'frango_coxa_com_osso', category: 'carne', density_g_ml: 1.05, densitySource: 'fao_infoods', match: /coxa|sobrecoxa|asa de frango/, household: [H('unidade', 80, 110, 'taco')], edibleFactor: 0.70, note: 'parte comestível 0,67–0,75 (TACO)' },
  { key: 'carne_moida_refogada', category: 'carne', density_g_ml: 0.95, densitySource: 'fao_infoods', match: /carne mo[ií]da/, household: [H('colher_sopa', 25, 35)] },
  { key: 'ovo_cozido', category: 'ovo', density_g_ml: 1.03, densitySource: 'fao_infoods', match: /\bovo\b|\bovos\b/, household: [H('unidade', 45, 55, 'taco'), H('un', 45, 55, 'taco')], edibleFactor: 0.88, note: 'casca fator 0,88' },
  { key: 'salada_folhas', category: 'hortalica', density_g_ml: 0.20, densitySource: 'fao_infoods', match: /salada|alface|r[uú]cula|agri[aã]o|folhas/, household: [H('pegador', 20, 35), H('prato', 60, 100, 'edn_estimate'), H('xicara', 25, 40, 'edn_estimate')] },
  { key: 'legumes_cozidos', category: 'hortalica', density_g_ml: 0.75, densitySource: 'fao_infoods', match: /legume|cenoura|br[oó]colis|abobrinha|vagem|chuchu|couve|beterraba|ab[oó]bora/, household: [H('colher_sopa', 20, 30), H('colher_servir', 40, 60, 'edn_estimate')] },
  { key: 'molho_tomate', category: 'molho', density_g_ml: 1.03, densitySource: 'fao_infoods', match: /molho/, household: [H('colher_sopa', 15, 20), H('concha', 60, 90, 'edn_estimate')] },
  { key: 'azeite', category: 'gordura', density_g_ml: 0.92, densitySource: 'fao_infoods', match: /azeite|[oó]leo/, household: [H('colher_sopa', 8, 13, 'taco'), H('colher_cha', 3, 5, 'taco'), H('fio', 3, 5, 'edn_estimate')] },
  { key: 'manteiga', category: 'gordura', density_g_ml: 0.95, densitySource: 'fao_infoods', match: /manteiga|margarina/, household: [H('ponta_de_faca', 5, 8), H('colher_cha', 5, 7, 'edn_estimate'), H('colher_sopa', 12, 15, 'edn_estimate')] },
  { key: 'maionese', category: 'molho', density_g_ml: 0.93, densitySource: 'fao_infoods', match: /maionese/, household: [H('colher_sopa', 12, 18)] },
  { key: 'requeijao', category: 'laticinio', density_g_ml: 1.02, densitySource: 'edn_estimate', match: /requeij[aã]o|cream cheese/, household: [H('colher_sopa', 20, 30)] },
  { key: 'iogurte_natural', category: 'laticinio', density_g_ml: 1.03, densitySource: 'fao_infoods', match: /iogurte/, household: [H('copo', 170, 190), H('pote', 170, 170, 'label')] },
  { key: 'leite', category: 'bebida', density_g_ml: 1.03, densitySource: 'fao_infoods', match: /\bleite\b(?!.*condensado)/, household: [H('copo', 190, 200), H('xicara', 150, 200, 'edn_estimate')] },
  { key: 'agua', category: 'bebida', density_g_ml: 1.00, densitySource: 'physics', match: /[aá]gua/, household: [H('copo', 190, 200), H('garrafa', 500, 500, 'label')] },
  { key: 'refrigerante', category: 'bebida', density_g_ml: 1.04, densitySource: 'fao_infoods', match: /refrigerante|coca|guaran[aá]|pepsi|fanta|sprite|soda/, household: [H('lata', 350, 350, 'label'), H('copo', 190, 200), H('garrafa', 600, 600, 'label')] },
  { key: 'energetico', category: 'bebida', density_g_ml: 1.04, densitySource: 'edn_estimate', match: /energ[eé]tico|monster|red bull|\btnt\b/, household: [H('lata', 269, 473, 'label')] },
  { key: 'suco_natural', category: 'bebida', density_g_ml: 1.04, densitySource: 'fao_infoods', match: /suco|vitamina de/, household: [H('copo', 190, 200)] },
  { key: 'cafe', category: 'bebida', density_g_ml: 1.00, densitySource: 'physics', match: /caf[eé]|expresso|espresso/, household: [H('xicara', 50, 60), H('copo', 150, 200, 'edn_estimate')] },
  { key: 'cerveja', category: 'bebida', density_g_ml: 1.01, densitySource: 'fao_infoods', match: /cerveja|chope|chopp/, household: [H('lata', 350, 350, 'label'), H('garrafa', 600, 600, 'label'), H('copo', 300, 300, 'edn_estimate')] },
  { key: 'whey_po', category: 'suplemento', density_g_ml: 0.45, densitySource: 'edn_estimate', match: /whey|prote[ií]na em p[oó]|case[ií]na|albumina/, household: [H('scoop', 28, 32, 'label'), H('colher_sopa', 10, 15, 'edn_estimate')] },
  { key: 'pao_frances', category: 'panificado', density_g_ml: 0.30, densitySource: 'edn_estimate', match: /p[aã]o franc[eê]s|p[aã]o de sal|p[aã]ozinho/, household: [H('unidade', 50, 50, 'taco'), H('un', 50, 50, 'taco')] },
  { key: 'pao_forma', category: 'panificado', density_g_ml: 0.30, densitySource: 'edn_estimate', match: /p[aã]o de forma|p[aã]o integral|torrada/, household: [H('fatia', 25, 30, 'taco'), H('unidade', 25, 30, 'taco')] },
  { key: 'pao_de_queijo', category: 'panificado', density_g_ml: 0.55, densitySource: 'edn_estimate', match: /p[aã]o de queijo/, household: [H('unidade', 25, 45)] },
  { key: 'tapioca_pronta', category: 'preparacao', density_g_ml: 0.60, densitySource: 'edn_estimate', match: /tapioca/, household: [H('unidade', 60, 90)] },
  { key: 'acai_polpa', category: 'fruta', density_g_ml: 1.00, densitySource: 'edn_estimate', match: /a[cç]a[ií]/, household: [H('tigela', 280, 320, 'label'), H('copo', 200, 300, 'label')] },
  { key: 'banana', category: 'fruta', density_g_ml: 0.95, densitySource: 'fao_infoods', match: /banana/, household: [H('unidade', 80, 110, 'taco'), H('un', 80, 110, 'taco')], edibleFactor: 0.65, note: 'casca fator 0,65' },
  { key: 'fruta_media', category: 'fruta', density_g_ml: 0.95, densitySource: 'fao_infoods', match: /ma[cç][aã]|laranja|p[eê]ra|p[eê]ssego|manga|goiaba|kiwi|tangerina|mexerica/, household: [H('unidade', 110, 150, 'taco'), H('un', 110, 150, 'taco'), H('fatia', 40, 60, 'edn_estimate')] },
  { key: 'mamao_melancia', category: 'fruta', density_g_ml: 0.95, densitySource: 'fao_infoods', match: /mam[aã]o|melancia|mel[aã]o|abacaxi/, household: [H('fatia', 100, 170), H('pedaco', 100, 170)] },
  { key: 'cuscuz_milho', category: 'cereal', density_g_ml: 0.70, densitySource: 'edn_estimate', match: /cuscuz/, household: [H('fatia', 80, 120), H('pedaco', 80, 120)] },
  { key: 'granola', category: 'cereal', density_g_ml: 0.45, densitySource: 'fao_infoods', match: /granola/, household: [H('colher_sopa', 10, 15)] },
  { key: 'aveia_flocos', category: 'cereal', density_g_ml: 0.40, densitySource: 'fao_infoods', match: /aveia/, household: [H('colher_sopa', 8, 15)] },
  { key: 'queijo', category: 'laticinio', density_g_ml: 1.05, densitySource: 'edn_estimate', match: /queijo|mussarela|mu[cç]arela|minas/, household: [H('fatia', 15, 30, 'taco')] },
  { key: 'pizza', category: 'preparacao', density_g_ml: 0.70, densitySource: 'edn_estimate', match: /pizza/, household: [H('fatia', 90, 130, 'edn_estimate'), H('pedaco', 90, 130, 'edn_estimate')] },
];

/** Densidades por CATEGORIA (fallback quando o alimento não casa com nenhuma linha). */
export const CATEGORY_DENSITY: Record<string, number> = {
  cereal: 0.75, leguminosa: 1.0, carne: 1.05, peixe: 1.05, ovo: 1.03, laticinio: 1.03, hortalica: 0.5, fruta: 0.95, panificado: 0.35,
  bebida: 1.02, industrializado: 0.8, preparacao: 0.85, gordura: 0.92, molho: 1.0, doce: 1.1, suplemento: 0.5, tuberculo: 1.05, outro: 0.9,
};

/** Rendimento cru → cozido por categoria/alimento (doc 13 C5). Peso cozido = peso cru × fator. */
export const YIELD_RAW_TO_COOKED: { match: RegExp; factor: number; label: string }[] = [
  { match: /\barroz\b/, factor: 2.7, label: 'arroz 1:2,7' },
  { match: /macarr[aã]o|massa\b|espaguete/, factor: 2.2, label: 'macarrão 1:2,2' },
  { match: /\bfeij[aã]o\b|lentilha|gr[aã]o de bico/, factor: 2.4, label: 'feijão 1:2,4' },
  { match: /frango|peru/, factor: 0.75, label: 'frango 0,75' },
  { match: /\bcarne\b|bife|patinho|alcatra|picanha|mo[ií]da|porco|lombo/, factor: 0.70, label: 'carne 0,70' },
  { match: /peixe|salm[aã]o|til[aá]pia|atum fresco|bacalhau/, factor: 0.80, label: 'peixe 0,80' },
  { match: /batata|mandioca|aipim|inhame/, factor: 1.0, label: 'raízes ~1,0' },
  { match: /\bovo\b/, factor: 1.0, label: 'ovo ~1,0' },
  { match: /aveia/, factor: 2.5, label: 'aveia cozida 1:2,5' },
];

/** Fatores de parte comestível por descrição bruta (doc 13 C4). */
export const EDIBLE_FACTORS: { match: RegExp; factor: number; label: string }[] = [
  { match: /coxa|sobrecoxa|asa/, factor: 0.70, label: 'frango com osso 0,70' },
  { match: /costela/, factor: 0.60, label: 'costela com osso 0,60' },
  { match: /banana/, factor: 0.65, label: 'banana com casca 0,65' },
  { match: /laranja|tangerina|mexerica/, factor: 0.70, label: 'cítricos com casca 0,70' },
  { match: /manga/, factor: 0.65, label: 'manga com casca/caroço 0,65' },
  { match: /abacate/, factor: 0.70, label: 'abacate 0,70' },
  { match: /mam[aã]o/, factor: 0.70, label: 'mamão 0,70' },
  { match: /melancia/, factor: 0.55, label: 'melancia 0,55' },
  { match: /\bovo\b/, factor: 0.88, label: 'ovo com casca 0,88' },
  { match: /camar[aã]o/, factor: 0.60, label: 'camarão com casca 0,60' },
];

// medidas caseiras GENÉRICAS (fallback marcado — mesma escala do HOUSEHOLD_GRAMS do motor)
export const GENERIC_HOUSEHOLD: Record<string, [number, number]> = {
  colher_sopa: [12, 18], colher_cha: [4, 6], colher_servir: [30, 45], xicara: [100, 140], copo: [180, 220], concha: [70, 100], escumadeira: [50, 70],
  fatia: [25, 35], unidade: [40, 60], un: [40, 60], prato: [250, 350], file: [100, 140], bife: [100, 130], pegador: [50, 90], lata: [350, 350], garrafa: [500, 600], scoop: [28, 32], pedaco: [50, 90], tigela: [250, 350], pote: [150, 200], ponta_de_faca: [5, 8], fio: [3, 5],
};

export function normalizeFoodKeyText(s: string): string { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

/** Linha da tabela que casa com o nome do alimento (primeira que casar; regex testadas com e sem acento). */
export function portionFoodFor(name: string): PortionFood | null {
  const raw = name.toLowerCase(), plain = normalizeFoodKeyText(name);
  return PORTION_FOODS.find((f) => f.match.test(raw) || f.match.test(plain)) ?? null;
}
