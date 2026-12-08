// src/lib/api/validate.ts
// Validação de entrada das rotas de API (V9 P1-05 / Blocos 80 e 85).
// Limites de tamanho contêm custo de IA e superfície de injeção de prompt.
import { z } from 'zod';

type Parsed<T> = { ok: true; data: T } | { ok: false; response: Response };

/** Lê o JSON do corpo e valida. Em erro, devolve 400 com os campos inválidos (sem ecoar valores). */
export async function parseJsonBody<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<Parsed<z.infer<S>>> {
  let raw: unknown;
  try { raw = await req.json(); } catch {
    return { ok: false, response: Response.json({ error: 'JSON inválido' }, { status: 400 }) };
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fields = [...new Set(r.error.issues.map(i => i.path.join('.') || '(corpo)'))].slice(0, 10);
    return { ok: false, response: Response.json({ error: 'Entrada inválida', fields }, { status: 400 }) };
  }
  return { ok: true, data: r.data };
}

const num = z.number().finite();
const optNum = num.nullable().optional();
const shortText = (max: number) => z.string().max(max);

// ── Chat do Coach ─────────────────────────────────────────────────────────────
// Só 'user' e 'assistant': o papel 'system' NÃO pode vir do cliente (injeção de instruções).
// O cliente envia o histórico inteiro (o servidor usa só as últimas 8 com a IA e grava o todo):
// limite alto para não travar conversas longas; a última mensagem do usuário é a que custa.
export const aiCoachBody = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: shortText(20000),
  })).min(1).max(400)
    .refine(ms => ms.filter(m => m.role === 'user').slice(-1).every(m => m.content.length <= 4000), 'mensagem do usuário longa demais'),
  conversationId: z.string().uuid().nullable().optional(),
  agentHint: shortText(40).nullable().optional(),
  /** Tela de origem (ex.: `treino`) — o Coach responde sabendo de onde o atleta veio. Opcional. */
  context: shortText(400).nullable().optional(),
});

// ── Coach durante o treino ────────────────────────────────────────────────────
export const workoutCoachBody = z.object({
  mode: z.enum(['tip', 'feedback']),
  exercise: z.object({
    name: shortText(200).min(1),
    muscle_group: shortText(60).nullable().optional(),
    sets: optNum,
    reps_min: optNum,
    reps_max: optNum,
    notes: shortText(2000).nullable().optional(),
  }),
  sets_data: z.array(z.object({ weight_kg: optNum, reps_done: optNum, rir: optNum })).max(30).nullable().optional(),
  target_rir: optNum,
  previous_load: optNum,
  isometric: z.boolean().nullable().optional(),
  avg_hr: optNum,
  prescribed: z.object({ topKg: num, topReps: num, strategy: shortText(1000).nullable().optional() }).nullable().optional(),
  next_suggestion: z.object({ weightKg: num, reps: num }).nullable().optional(),
});

// ── Foto/texto para IA (refeição, bioimpedância, treino, documento) ──────────
// ~7 MB de base64 (o limite de corpo da Vercel é menor; aqui é a defesa da rota).
export const imageOrTextBody = z.object({
  image: z.string().max(7_000_000).regex(/^[A-Za-z0-9+/=\s]*$/, 'base64').nullable().optional(),
  mediaType: shortText(40).nullable().optional(),
  text: shortText(15000).nullable().optional(), // fichas/documentos colados podem ser longos
});

/** Nutrition Vision 3.0: 1–3 fotos rotuladas, texto, OCR/código lido no aparelho, utensílio conhecido e modo. */
export const analyzeMealBody = imageOrTextBody.extend({
  images: z.array(z.object({
    data: z.string().min(1).max(7_000_000).regex(/^[A-Za-z0-9+/=\s]*$/, 'base64'),
    mediaType: shortText(40).nullable().optional(),
    label: shortText(40).nullable().optional(),
  })).max(3).optional(),
  labelText: shortText(2000).nullable().optional(),
  barcode: z.string().regex(/^\d{8,14}$/).nullable().optional(),
  knownUtensil: shortText(120).nullable().optional(),
  mode: z.enum(['fast', 'auto', 'precision']).optional(),
});

export const imageRequiredBody = imageOrTextBody.extend({
  image: z.string().min(1).max(7_000_000).regex(/^[A-Za-z0-9+/=\s]*$/, 'base64'),
});

// ── Agenda semanal ────────────────────────────────────────────────────────────
export const scheduleWorkoutsBody = z.object({
  plan_id: z.string().uuid(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  allow_weekends: z.boolean().optional(),
});
