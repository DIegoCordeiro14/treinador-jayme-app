// Escolha de modelo para o reconhecimento (doc 14/15/24). Tudo configurável por variável de ambiente — nenhum id fixo no código
// de produto além do default. Rápido: Haiku (1 foto, bebida/embalagem, texto). Avançado: para prato com muitos itens, foto com
// problemas ou modo Precision (2+ fotos). Se o avançado não existir na conta (not_found), cai no rápido.
export const FAST_MODEL = process.env.NUTRITION_VISION_MODEL_FAST || 'claude-haiku-4-5-20251001';
export const ADVANCED_MODEL = process.env.NUTRITION_VISION_MODEL_ADVANCED || 'claude-sonnet-5-5';
/** '0' desliga a escalada automática (só o modo precision usa o avançado). */
export const ESCALATE = (process.env.NUTRITION_VISION_ESCALATE ?? '1') !== '0';

export type VisionMode = 'fast' | 'auto' | 'precision';

export function initialModel(mode: VisionMode, imageCount: number): { model: string; tier: 'fast' | 'advanced' } {
  if (mode === 'precision' || imageCount >= 2) return { model: ADVANCED_MODEL, tier: 'advanced' };
  return { model: FAST_MODEL, tier: 'fast' };
}

export function isModelNotFound(err: unknown): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const e = err as any;
  return e?.status === 404 || e?.error?.type === 'not_found_error' || /not_found|model/i.test(String(e?.message ?? '')) && e?.status === 400;
}
