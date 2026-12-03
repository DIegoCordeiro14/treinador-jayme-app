/**
 * Back-fill de `modality_id` nas linhas existentes de `cardio_sessions` (docs/multisport-intelligence/07 §6).
 * PURO: recebe as linhas e devolve o plano (o que vira o quê e por quê). O CLI em
 * scripts/multisport/backfill-modality.ts aplica/gera SQL. Nada aqui inventa especificidade: o que não casa
 * fica `other.unknown` e entra na fila de classificação (tela M15).
 */
import { labelOf, type ModalityId } from './catalog';
import { fromLegacyType, type Normalized } from './normalize';

export interface LegacySessionRow {
  id: string;
  type: string | null;
  source_sport_type?: string | null;
  sport_type?: string | null;
  notes?: string | null;
  source_provider?: string | null;
  modality_id?: string | null;
  performed_at?: string | null;
  duration_min?: number | null;
}

export interface BackfillItem {
  id: string;
  from: { type: string | null; sourceSportType: string | null };
  modalityId: ModalityId;
  confidence: Normalized['confidence'];
  needsConfirmation: boolean;
  label: string;
  reason: string;
  skipped: boolean;
}

export interface BackfillPlan {
  items: BackfillItem[];
  total: number;
  skippedAlreadySet: number;
  byModality: Record<string, number>;
  unknown: number;
  needsConfirmation: number;
}

/** Distribuição auditada em produção (01 §1.3): (type, source_sport_type, n). Fixture do --sql sem --in e dos testes. */
export const PRODUCTION_SHAPE: Array<[string, string | null, number]> = [
  ['Corrida', null, 38], ['Bicicleta', null, 33], ['Corrida', 'EXERCISE_TYPE_56', 11], ['Caminhada', 'EXERCISE_TYPE_79', 9],
  ['Eliptico', null, 4], ['Outro', null, 2], ['Esteira', null, 1], ['Natação', 'EXERCISE_TYPE_74', 1], ['Caminhada', null, 1],
];

export function syntheticRows(): LegacySessionRow[] {
  const out: LegacySessionRow[] = [];
  let i = 0;
  for (const [type, sst, n] of PRODUCTION_SHAPE) for (let k = 0; k < n; k++) out.push({ id: `fixture-${++i}`, type, source_sport_type: sst, notes: 'Importado do relógio' });
  return out;
}

export function planBackfill(rows: LegacySessionRow[]): BackfillPlan {
  const items: BackfillItem[] = [];
  const byModality: Record<string, number> = {};
  let skippedAlreadySet = 0, unknown = 0, needsConfirmation = 0;
  for (const r of rows) {
    if (r.modality_id) { skippedAlreadySet++; items.push({ id: r.id, from: { type: r.type, sourceSportType: r.source_sport_type ?? null }, modalityId: r.modality_id, confidence: 'exact', needsConfirmation: false, label: labelOf(r.modality_id), reason: 'já classificada', skipped: true }); continue; }
    // "Importado do relógio" é a nota padrão do importador, não um título de modo
    const title = r.notes && !/^importado do rel[oó]gio/i.test(r.notes) ? r.notes : null;
    const n = fromLegacyType(r.type, r.source_sport_type ?? null, title);
    const mid = n.preferred ?? n.modalityId;
    byModality[mid] = (byModality[mid] ?? 0) + 1;
    if (mid === 'other.unknown') unknown++;
    if (n.needsConfirmation) needsConfirmation++;
    items.push({ id: r.id, from: { type: r.type, sourceSportType: r.source_sport_type ?? null }, modalityId: mid, confidence: n.confidence, needsConfirmation: n.needsConfirmation, label: labelOf(mid), reason: n.reason, skipped: false });
  }
  return { items, total: rows.length, skippedAlreadySet, byModality, unknown, needsConfirmation };
}

/** UPDATEs idempotentes para colar no SQL Editor (depois da migração). Agrupa por (type, source_sport_type). */
export function backfillSql(plan: BackfillPlan): string {
  const groups = new Map<string, { type: string | null; sst: string | null; mid: ModalityId; label: string; n: number }>();
  for (const it of plan.items) {
    if (it.skipped) continue;
    const k = `${it.from.type ?? ''}|${it.from.sourceSportType ?? ''}|${it.modalityId}`;
    const g = groups.get(k) ?? { type: it.from.type, sst: it.from.sourceSportType, mid: it.modalityId, label: it.label, n: 0 };
    g.n++; groups.set(k, g);
  }
  const q = (s: string | null) => s == null ? null : `'${s.replace(/'/g, "''")}'`;
  const lines: string[] = [
    '-- Back-fill de modality_id (gerado por scripts/multisport/backfill-modality.ts). Idempotente: só linhas com modality_id nulo.',
    '-- Rodar DEPOIS de PROPOSAL_multisport_phase1.sql.',
    "update public.cardio_sessions set status = 'completed' where status is null;",
    'update public.cardio_sessions set started_at = performed_at where started_at is null and performed_at is not null;',
    "update public.cardio_sessions set ended_at = performed_at + (duration_min || ' minutes')::interval where ended_at is null and performed_at is not null and duration_min is not null;",
  ];
  for (const g of groups.values()) {
    const where = [`modality_id is null`, g.type == null ? 'type is null' : `type = ${q(g.type)}`, g.sst == null ? 'source_sport_type is null' : `source_sport_type = ${q(g.sst)}`].join(' and ');
    lines.push(`update public.cardio_sessions set modality_id = ${q(g.mid)}, modality_confirmed = false where ${where}; -- ${g.n} linha(s) → ${g.label}`);
  }
  lines.push(`-- provenance mínima para as linhas antigas`);
  lines.push(`update public.cardio_sessions set provenance = jsonb_build_object('provider', coalesce(source_provider, 'manual'), 'transport', coalesce(source_transport, 'manual'), 'backfilled', true) where provenance is null;`);
  return lines.join('\n') + '\n';
}
