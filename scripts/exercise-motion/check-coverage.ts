/**
 * check-coverage.ts — Fase 24 (docs/exercise-motion/15 §3, 17 §2).
 * Mede a cobertura de animações aprovadas e a integridade de cada mídia aprovada.
 *   npm run motion:coverage                          # relatório (exit 0, salvo mídia inválida)
 *   npm run motion:coverage -- --min=80 --angles=front,side
 *   npm run motion:coverage -- --strict              # falha se algum exercício ativo ficar sem mídia
 *   npm run motion:coverage -- --fixtures=caminho.json   # sem rede (ou --offline para o fixture padrão)
 *   --json imprime só o JSON; --head faz HEAD em cada media_url (200 + content-type).
 * Env: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (ou NEXT_PUBLIC_SUPABASE_ANON_KEY). Lê .env.local.
 * Só leitura: nunca escreve no banco.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ExerciseMediaRow } from '@/types';
import { EXT_BY_TYPE } from '@/lib/exercise-motion/media-url';
import { computeCoverage, coverageFailures, formatCoverageTable, loadEnvLocal, parseCoverageArgs, type CoverageReport, type ExerciseLite } from './lib';

interface Loaded { exercises: ExerciseLite[]; media: ExerciseMediaRow[]; notes: string[] }

function loadFixtures(p: string): Loaded {
  const abs = path.resolve(p);
  const data = JSON.parse(fs.readFileSync(abs, 'utf8')) as Partial<Loaded>;
  return { exercises: data.exercises ?? [], media: data.media ?? [], notes: [`fonte: fixtures ${abs}`] };
}

async function loadFromDb(sb: SupabaseClient): Promise<Loaded> {
  const notes: string[] = [];
  let exercises: ExerciseLite[] = [];
  const withKill = await sb.from('exercises').select('id,name,youtube_url,is_public,motion_disabled');
  if (withKill.error) {
    // PROPOSAL_exercise_media.sql ainda não aplicado: coluna motion_disabled não existe.
    const plain = await sb.from('exercises').select('id,name,youtube_url,is_public');
    if (plain.error) throw new Error(`exercises: ${plain.error.message}`);
    exercises = (plain.data ?? []).map((e) => ({ ...e, motion_disabled: false }));
    notes.push('coluna exercises.motion_disabled ausente (PROPOSAL_exercise_media.sql não aplicado): kill switch tratado como false');
  } else {
    exercises = withKill.data ?? [];
  }
  // Exercício "ativo" = público. Personalizados (created_by) ficam fora: nunca ganham mídia de outro.
  exercises = exercises.filter((e) => e.is_public !== false);

  let media: ExerciseMediaRow[] = [];
  const m = await sb.from('exercise_media_approved').select('*');
  if (m.error) {
    notes.push(`view exercise_media_approved indisponível (${m.error.message}): cobertura 0 — aplicar PROPOSAL_exercise_media.sql`);
  } else {
    media = (m.data ?? []) as ExerciseMediaRow[];
  }
  return { exercises, media, notes };
}

async function headCheck(media: ExerciseMediaRow[]): Promise<{ media_id: string; status: number | string; content_type: string | null }[]> {
  const bad: { media_id: string; status: number | string; content_type: string | null }[] = [];
  for (const m of media) {
    try {
      const res = await fetch(m.media_url, { method: 'HEAD' });
      const ct = res.headers.get('content-type');
      const expected = EXT_BY_TYPE[m.media_type]?.mime;
      if (res.status !== 200 || !ct || (expected && !ct.startsWith(expected))) bad.push({ media_id: m.media_id, status: res.status, content_type: ct });
    } catch (err) {
      bad.push({ media_id: m.media_id, status: (err as Error).message, content_type: null });
    }
  }
  return bad;
}

async function main(): Promise<void> {
  loadEnvLocal();
  const args = parseCoverageArgs(process.argv.slice(2));
  let loaded: Loaded;
  let host: string | undefined;
  if (args.fixtures) {
    loaded = loadFixtures(args.fixtures);
    host = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host : undefined;
  } else {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
      console.error('check-coverage: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ou NEXT_PUBLIC_SUPABASE_ANON_KEY), ou use --fixtures=arquivo.json');
      process.exit(2);
    }
    host = new URL(url).host;
    loaded = await loadFromDb(createClient(url, key, { auth: { persistSession: false } }));
  }

  const report: CoverageReport & { head_failures?: unknown[] } = computeCoverage(loaded.exercises, loaded.media, args.requireAngles, host, loaded.notes);
  const failures = coverageFailures(report, args.mode, args.minCoverage);
  if (args.head && loaded.media.length) {
    const hf = await headCheck(loaded.media);
    report.head_failures = hf;
    if (hf.length) failures.push(`${hf.length} mídia(s) sem HEAD 200 / content-type coerente`);
  }

  if (args.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(formatCoverageTable(report));
    console.log('');
    console.log(JSON.stringify({ total: report.total, covered: report.covered, coverage_pct: report.coverage_pct, bad_media: report.bad_media.length, orphan_media: report.orphan_media.length, mode: args.mode, min: args.minCoverage }));
  }
  if (failures.length) {
    console.error('\ncheck-coverage FALHOU:\n- ' + failures.join('\n- '));
    process.exit(1);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
