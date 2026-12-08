/**
 * review-queue.ts — Fase 24 (docs/exercise-motion/17 §2, 09 §3.2).
 * Lista mídias pendentes de revisão (técnica ou metodológica) em ordem de prioridade do mapeamento (05): P1 → P2 → P3.
 * SÓ LEITURA. A aprovação é humana: o script imprime o SQL que o revisor copia; nunca o executa.
 *   npm run motion:review
 *   npm run motion:review -- --sql <media_id> --track technical|methodology --note "loop limpo, ângulo lateral correto"
 * Env: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (pendentes não passam pela RLS de leitura pública).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { approvalSql, loadEnvLocal, mappingByExercise, parseArgs, parseCsv, sortReviewQueue, type PendingMedia } from './lib';

const MAPPING_CSV = 'docs/exercise-motion/05-EXERCISE-MEDIA-MAPPING.csv';

async function main(): Promise<void> {
  loadEnvLocal();
  const { values } = parseArgs(process.argv.slice(2));

  if (values.sql) {
    const track = values.track === 'methodology' ? 'methodology' : values.track === 'technical' ? 'technical' : null;
    if (!track) { console.error('--track precisa ser technical ou methodology'); process.exit(2); }
    console.log('-- Copie e execute no SQL Editor como revisor. Este script não executa nada.');
    console.log(approvalSql(values.sql, track, values.note ?? ''));
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error('review-queue: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY'); process.exit(2); }

  const mapping = mappingByExercise(parseCsv(fs.readFileSync(path.resolve(MAPPING_CSV), 'utf8')));
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb
    .from('exercise_media')
    .select('media_id,exercise_id,media_type,camera_angle,media_url,technical_review_status,methodology_review_status,created_at')
    .eq('is_active', true)
    .or('technical_review_status.in.(pending,needs_changes),methodology_review_status.in.(pending,needs_changes)');
  if (error) {
    console.error(`exercise_media indisponível (${error.message}). Aplicar PROPOSAL_exercise_media.sql antes.`);
    process.exit(1);
  }
  const queue = sortReviewQueue((data ?? []) as PendingMedia[], mapping);
  if (!queue.length) { console.log('Nenhuma mídia pendente de revisão.'); return; }

  console.log(`${queue.length} mídia(s) pendente(s). Ordem: P1 (usado, sem mídia hoje) → P2 → P3.\n`);
  let lastEx = '';
  for (const q of queue) {
    const m = mapping.get(q.exercise_id);
    if (q.exercise_id !== lastEx) {
      lastEx = q.exercise_id;
      console.log(`P${m?.prioridade ?? '?'}  ${m?.name ?? q.exercise_id}  [confiança: ${m?.confianca || '—'}; revisão humana: ${m?.requer_revisao_humana || '—'}]`);
    }
    console.log(`     ${q.camera_angle.padEnd(13)} ${q.media_type.padEnd(10)} téc=${q.technical_review_status.padEnd(13)} met=${q.methodology_review_status.padEnd(13)} ${q.media_url}`);
    console.log(`     id ${q.media_id}`);
  }
  console.log('\nPara aprovar: npm run motion:review -- --sql <media_id> --track technical|methodology --note "..."');
}

main().catch((err) => { console.error(err); process.exit(1); });
