import { parseJsonBody, analyzeMealBody } from '@/lib/api/validate';
import { NextRequest } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@/lib/supabase/server';
import { VisionResult, VISION_TOOL, PROMPT_VERSION, toLegacyItems, needsAdvanced, type VisionResultT } from '@/lib/nutrition/vision-contract';
import { VISION_SYSTEM, buildUserBlocks } from '@/lib/nutrition/vision-prompt';
import { initialModel, isModelNotFound, FAST_MODEL, ADVANCED_MODEL, ESCALATE, type VisionMode } from '@/lib/nutrition/vision-model';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * POST /api/nutrition/analyze-meal — Nutrition Vision 3.0 (prompt nv3-p1).
 * Identifica alimentos a partir de 1–3 FOTOS e/ou TEXTO/VOZ, lê rótulo, localiza regiões, estima porções com faixa e
 * justificativa, e devolve perguntas de esclarecimento. NÃO retorna calorias/macros e NÃO diagnostica.
 * Saída estruturada (tool_use forçado + validação zod, 1 retry com o erro). Compatível com o formato antigo (`items`).
 * O cálculo é feito depois, deterministicamente (motor + base), após confirmação do atleta.
 */
export async function POST(req: NextRequest) {
  const t0 = Date.now();
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const input = await parseJsonBody(req, analyzeMealBody);
    if (!input.ok) return input.response;
    const b = input.data;
    const supported = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const mt = (m?: string | null) => (supported.includes(m ?? '') ? (m as string) : 'image/jpeg');
    const images = [
      ...(b.image ? [{ data: b.image, mediaType: mt(b.mediaType), label: b.images?.length ? 'vista principal' : undefined }] : []),
      ...((b.images ?? []).map((im) => ({ data: im.data, mediaType: mt(im.mediaType), label: im.label ?? undefined }))),
    ].slice(0, 3);
    const text = b.text ?? undefined;
    if (!images.length && !text) return Response.json({ error: 'Envie uma foto ou uma descrição.' }, { status: 400 });

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) { console.error('[analyze-meal] ANTHROPIC_API_KEY ausente'); return Response.json({ error: 'Análise indisponível no momento. Tente de novo mais tarde.' }, { status: 500 }); }
    const client = new Anthropic({ apiKey });

    const labelText = [b.labelText, b.barcode ? `código de barras: ${b.barcode}` : null].filter(Boolean).join('\n') || null;
    const blocks = buildUserBlocks({ images, labelText, userText: text ?? null, knownUtensil: b.knownUtensil ?? null });
    const mode: VisionMode = b.mode ?? 'auto';

    let { model, tier } = initialModel(mode, images.length);
    let result: VisionResultT | null = null;
    let usedModel = model;
    let escalated = false;

    result = await analyzeWith(client, model, blocks).catch(async (e) => {
      if (tier === 'advanced' && isModelNotFound(e)) { usedModel = FAST_MODEL; tier = 'fast'; return analyzeWith(client, FAST_MODEL, blocks); }
      throw e;
    });
    // inferência adaptativa: foto com problemas, ≥ 4 itens ou mesa com vários → segunda passada no avançado (uma vez)
    if (result && ESCALATE && tier === 'fast' && mode !== 'fast' && images.length > 0 && ADVANCED_MODEL !== FAST_MODEL && needsAdvanced(result) && Date.now() - t0 < 25_000) {
      try { const adv = await analyzeWith(client, ADVANCED_MODEL, blocks); if (adv) { result = adv; usedModel = ADVANCED_MODEL; escalated = true; } } catch { /* fica com o rápido */ }
    }
    if (!result) return Response.json({ error: 'Não foi possível interpretar a refeição.' }, { status: 422 });

    const items = toLegacyItems(result);
    return Response.json({
      items,
      description: result.description ?? '',
      notes: result.notes ?? '',
      vision: result,
      analysis: { prompt_version: PROMPT_VERSION, model: usedModel, mode, escalated, images: images.length, latency_ms: Date.now() - t0 },
      disclaimer: 'Identificação automática — estimativas, não medições. Confirme os itens; os valores nutricionais são calculados pelo sistema após a confirmação.',
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Erro ao analisar refeição' }, { status: 500 });
  }
}

/** Chamada com saída estruturada (tool forçada) + validação zod; 1 retry devolvendo o erro de validação ao modelo. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function analyzeWith(client: Anthropic, model: string, blocks: any[]): Promise<VisionResultT | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const messages: any[] = [{ role: 'user', content: blocks }];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await client.messages.create({
      model, max_tokens: 3000, system: VISION_SYSTEM,
      tools: [VISION_TOOL], tool_choice: { type: 'tool', name: VISION_TOOL.name },
      messages,
    });
    const tool = r.content.find((c) => c.type === 'tool_use');
    const raw = tool && tool.type === 'tool_use' ? tool.input : parseLooseJson(r.content.find((c) => c.type === 'text'));
    const parsed = VisionResult.safeParse(raw);
    if (parsed.success) return parsed.data;
    if (attempt === 1) return salvage(raw);
    // retry: devolve o erro como resultado da ferramenta e pede correção
    const issues = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    messages.push({ role: 'assistant', content: r.content });
    messages.push({ role: 'user', content: [
      ...(tool && tool.type === 'tool_use' ? [{ type: 'tool_result', tool_use_id: tool.id, content: `Validação falhou: ${issues}. Corrija e chame a ferramenta de novo com TODOS os campos.`, is_error: true }] : []),
      { type: 'text', text: `A saída anterior não seguiu o schema (${issues}). Chame report_meal_analysis novamente com todos os campos obrigatórios; use null onde não há evidência.` },
    ] });
  }
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseLooseJson(block: any): unknown {
  const raw = block?.type === 'text' ? String(block.text) : '';
  const m = raw.match(/\{[\s\S]*\}/); if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/** Último recurso: aproveita os itens válidos de uma resposta parcialmente inválida (nunca inventa). */
function salvage(raw: unknown): VisionResultT | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = raw as any; if (!r || !Array.isArray(r.items)) return null;
  const items = r.items.map((it: unknown) => VisionResult.shape.items.element.safeParse(it)).filter((p: { success: boolean }) => p.success).map((p: { data: unknown }) => p.data);
  if (!items.length) return null;
  const base = VisionResult.safeParse({ imageQuality: { usable: true, issues: [], advice: null }, context: 'desconhecido', container: { kind: null, estimatedDiameterCm: null, confidence: 'baixa' }, scaleReferences: [], items, clarificationQuestions: [], labelText: null, description: String(r.description ?? '').slice(0, 160), notes: String(r.notes ?? 'resposta parcial do modelo; itens inválidos descartados').slice(0, 300) });
  return base.success ? base.data : null;
}
