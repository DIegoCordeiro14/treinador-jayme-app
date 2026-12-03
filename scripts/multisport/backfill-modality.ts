/**
 * Back-fill de modality_id em cardio_sessions (Fase 1, docs/multisport-intelligence/07 §6).
 *
 *   npx tsx scripts/multisport/backfill-modality.ts --sql [--in rows.json]   gera SQL para colar (sem banco)
 *   npx tsx scripts/multisport/backfill-modality.ts --dry-run                 lê o banco (service role) e só relata
 *   npx tsx scripts/multisport/backfill-modality.ts --apply                   lê e grava (exige a migração aplicada)
 *
 * Banco: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY no ambiente. Sem a chave, use --sql com --in
 * (JSON exportado do SQL Editor: select id, type, source_sport_type, notes, source_provider from cardio_sessions where deleted_at is null).
 * Sem --in, --sql usa a distribuição real de produção auditada em 01 §1.3 (9 combinações type × source_sport_type).
 */
import { readFileSync, writeFileSync } from 'fs';
import { planBackfill, backfillSql, syntheticRows, type LegacySessionRow } from '../../src/lib/sports/backfill';

const args = new Set(process.argv.slice(2));
const argVal = (k: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };

function report(plan: ReturnType<typeof planBackfill>): void {
  console.log(`linhas: ${plan.total} · já classificadas: ${plan.skippedAlreadySet} · other.unknown: ${plan.unknown} · a confirmar: ${plan.needsConfirmation}`);
  for (const [mid, n] of Object.entries(plan.byModality).sort((a, b) => b[1] - a[1])) console.log(`  ${mid.padEnd(22)} ${n}`);
}

async function main(): Promise<void> {
  const inPath = argVal('--in');
  let rows: LegacySessionRow[];
  let supabase: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (inPath) rows = JSON.parse(readFileSync(inPath, 'utf-8'));
  else if (args.has('--sql') && !process.env.SUPABASE_SERVICE_ROLE_KEY) rows = syntheticRows();
  else {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) { console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY, ou use --sql/--in.'); process.exit(2); }
    const { createClient } = await import('@supabase/supabase-js');
    supabase = createClient(url, key, { auth: { persistSession: false } });
    const sel = 'id, type, source_sport_type, sport_type, notes, source_provider, performed_at, duration_min';
    let data: LegacySessionRow[] | null = null;
    const r1 = await supabase.from('cardio_sessions').select(`${sel}, modality_id`).is('deleted_at', null);
    if (r1.error) { const r2 = await supabase.from('cardio_sessions').select(sel).is('deleted_at', null); if (r2.error) throw r2.error; data = r2.data; console.warn('coluna modality_id ausente: migração ainda não aplicada (só --sql/--dry-run fazem sentido).'); }
    else data = r1.data;
    rows = data ?? [];
  }
  const plan = planBackfill(rows);
  report(plan);
  if (args.has('--sql')) {
    const sql = backfillSql(plan);
    const out = argVal('--out') ?? 'docs/multisport-intelligence/migrations/BACKFILL_modality_phase1.sql';
    writeFileSync(out, sql, 'utf-8');
    console.log(`SQL gravado em ${out}`);
    return;
  }
  if (args.has('--apply')) {
    if (!supabase) { console.error('--apply exige banco (service role).'); process.exit(2); }
    let done = 0, failed = 0;
    for (const it of plan.items) {
      if (it.skipped) continue;
      const { error } = await supabase.from('cardio_sessions').update({ modality_id: it.modalityId, modality_confirmed: false }).eq('id', it.id).is('modality_id', null);
      if (error) { failed++; if (failed === 1) console.error(error.message); } else done++;
    }
    console.log(`aplicado: ${done} · falhas: ${failed}`);
    return;
  }
  console.log('(dry-run) nada gravado. Use --sql para gerar o SQL ou --apply para gravar.');
}

main().catch((e) => { console.error(e); process.exit(1); });
