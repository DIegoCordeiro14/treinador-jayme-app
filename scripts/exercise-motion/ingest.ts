/**
 * ingest.ts — Fase 24 esteira de ingestão (docs/exercise-motion/09 §3.1, 17 §2).
 *   npm run motion:ingest -- --source caminho/master.mp4 --sidecar caminho/master.json [--version 1] [--out .motion-out] [--dry-run]
 * Passos: ffprobe valida → corta 1 ciclo → mp4 H.264 480p 24 fps → anim.webp 360p 15 fps → poster.webp → thumb.webp →
 * mede → tetos de tamanho → sha256 → upload (upsert=false, cache 1 ano) → insert exercise_media (pending/pending).
 * Idempotente por checksum: checksum já existente no banco não gera nova linha.
 * Segurança: a pasta de fontes é dado não confiável — nada é executado de lá; caminhos entram como argumentos
 * (execFile, sem shell). Exige SUPABASE_SERVICE_ROLE_KEY; recusa anon key. Nunca roda pelo app.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ExerciseMediaType } from '@/types';
import { MEDIA_SIZE_LIMITS, MOTION_BUCKET } from '@/lib/exercise-motion/constants';
import { buildObjectPath, EXT_BY_TYPE } from '@/lib/exercise-motion/media-url';
import { loadEnvLocal, parseArgs, validateSidecar, type Sidecar } from './lib';

const run = promisify(execFile);
const LOG_DIR = path.join('logs', 'exercise-motion');

function log(step: string, data: Record<string, unknown>): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), step, ...data });
  console.log(line);
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR, `${new Date().toISOString().slice(0, 10)}.jsonl`), line + '\n');
  } catch { /* log em disco é melhor esforço */ }
}

interface Probe { durationS: number; fps: number; width: number; height: number; hasAudio: boolean }

async function ffprobe(file: string): Promise<Probe> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
  const j = JSON.parse(stdout) as { streams: Array<Record<string, string>>; format: { duration?: string } };
  const v = j.streams.find((s) => s.codec_type === 'video');
  if (!v) throw new Error('fonte sem trilha de vídeo');
  const [n, d] = (v.r_frame_rate ?? '0/1').split('/').map(Number);
  return {
    durationS: Number(j.format.duration ?? v.duration ?? 0),
    fps: d ? n / d : 0,
    width: Number(v.width), height: Number(v.height),
    hasAudio: j.streams.some((s) => s.codec_type === 'audio'),
  };
}

function sha256(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

interface Derivative { type: ExerciseMediaType; file: string; mime: string; size: number; sha: string; w: number; h: number; fps: number | null; durationMs: number | null }

async function transcode(src: string, sc: Sidecar, out: string): Promise<Derivative[]> {
  fs.mkdirSync(out, { recursive: true });
  const ss = (sc.cycle_start_ms / 1000).toFixed(3);
  const t = ((sc.cycle_end_ms - sc.cycle_start_ms) / 1000).toFixed(3);
  const posterAt = (sc.cycle_start_ms / 1000 + (sc.cycle_end_ms - sc.cycle_start_ms) / 1000 * 0.1).toFixed(3);
  const mp4 = path.join(out, 'out.mp4');
  const anim = path.join(out, 'out.anim.webp');
  const poster = path.join(out, 'out.poster.webp');
  const thumb = path.join(out, 'out.thumb.webp');

  // 08 §2.1 / 09 §3.1 — principal
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', ss, '-t', t, '-i', src,
    '-vf', 'scale=854:480:flags=lanczos,fps=24,format=yuv420p',
    '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.0', '-crf', '23', '-preset', 'slow',
    '-g', '48', '-keyint_min', '48', '-sc_threshold', '0', '-an', '-movflags', '+faststart', mp4]);
  log('transcode', { derivative: 'video_mp4', file: mp4 });
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', ss, '-t', t, '-i', src,
    '-vf', 'scale=640:360,fps=15', '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '70', '-loop', '0', '-an', anim]);
  log('transcode', { derivative: 'webp_anim', file: anim });
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', posterAt, '-i', src, '-frames:v', '1',
    '-vf', 'scale=854:480:flags=lanczos', '-c:v', 'libwebp', '-lossless', '0', '-q:v', '80', poster]);
  log('transcode', { derivative: 'poster', file: poster });
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', posterAt, '-i', src, '-frames:v', '1',
    '-vf', 'scale=240:135:flags=lanczos', '-c:v', 'libwebp', '-lossless', '0', '-q:v', '75', thumb]);
  log('transcode', { derivative: 'thumbnail', file: thumb });

  const pm = await ffprobe(mp4);
  const pa = await ffprobe(anim).catch(() => ({ durationS: pm.durationS, fps: 15, width: 640, height: 360, hasAudio: false }));
  const list: Derivative[] = [
    { type: 'video_mp4', file: mp4, mime: 'video/mp4', size: fs.statSync(mp4).size, sha: sha256(mp4), w: pm.width, h: pm.height, fps: Math.round(pm.fps), durationMs: Math.round(pm.durationS * 1000) },
    { type: 'webp_anim', file: anim, mime: 'image/webp', size: fs.statSync(anim).size, sha: sha256(anim), w: pa.width || 640, h: pa.height || 360, fps: 15, durationMs: Math.round(pm.durationS * 1000) },
    { type: 'poster', file: poster, mime: 'image/webp', size: fs.statSync(poster).size, sha: sha256(poster), w: 854, h: 480, fps: null, durationMs: null },
    { type: 'thumbnail', file: thumb, mime: 'image/webp', size: fs.statSync(thumb).size, sha: sha256(thumb), w: 240, h: 135, fps: null, durationMs: null },
  ];
  for (const d of list) {
    const limit = MEDIA_SIZE_LIMITS[d.type];
    log('measure', { derivative: d.type, size: d.size, limit, sha8: d.sha.slice(0, 8) });
    if (limit && d.size > limit) throw new Error(`${d.type}: ${d.size} bytes acima do teto ${limit} (09 §2) — reduzir duração/qualidade antes de ingerir`);
  }
  return list;
}

async function publish(sb: SupabaseClient, sc: Sidecar, version: number, ders: Derivative[], publicBase: string): Promise<void> {
  const url = (d: Derivative) => `${publicBase}/${buildObjectPath(sc.exercise_id, sc.camera_angle, version, d.sha, d.type)}`;
  const posterUrl = url(ders.find((d) => d.type === 'poster')!);
  const thumbUrl = url(ders.find((d) => d.type === 'thumbnail')!);

  for (const d of ders) {
    const { data: existing } = await sb.from('exercise_media').select('media_id').eq('checksum', d.sha).maybeSingle();
    if (existing) { log('skip', { derivative: d.type, reason: 'checksum já existe', media_id: existing.media_id }); continue; }

    const objPath = buildObjectPath(sc.exercise_id, sc.camera_angle, version, d.sha, d.type);
    const up = await sb.storage.from(MOTION_BUCKET).upload(objPath, fs.readFileSync(d.file), { cacheControl: '31536000', contentType: d.mime, upsert: false });
    if (up.error && !/already exists|Duplicate/i.test(up.error.message)) throw new Error(`upload ${objPath}: ${up.error.message}`);
    log('upload', { derivative: d.type, path: objPath, reused: !!up.error });

    const isAnimated = d.type === 'video_mp4' || d.type === 'webp_anim';
    const ins = await sb.from('exercise_media').insert({
      exercise_id: sc.exercise_id,
      media_type: d.type,
      camera_angle: sc.camera_angle,
      media_url: url(d),
      thumbnail_url: isAnimated ? thumbUrl : (d.type === 'thumbnail' ? url(d) : thumbUrl),
      poster_url: isAnimated ? posterUrl : (d.type === 'poster' ? url(d) : posterUrl),
      duration_ms: d.durationMs,
      file_size: d.size,
      resolution_w: d.w,
      resolution_h: d.h,
      fps: d.fps,
      mime_type: d.mime,
      primary_muscles: sc.primary_muscles,
      secondary_muscles: sc.secondary_muscles,
      alt_text: sc.alt_text,
      source: sc.source,
      license: sc.license,
      license_url: sc.license_url,
      attribution: sc.attribution,
      attribution_required: sc.attribution_required ?? !!sc.attribution,
      offline_allowed: sc.offline_allowed,
      methodology_review_status: 'pending',
      technical_review_status: 'pending',
      version,
      checksum: d.sha,
    }).select('media_id').single();
    if (ins.error) throw new Error(`insert ${d.type}: ${ins.error.message}`);
    log('insert', { derivative: d.type, media_id: ins.data.media_id, status: 'pending/pending' });
  }
}

async function main(): Promise<void> {
  loadEnvLocal();
  const { flags, values } = parseArgs(process.argv.slice(2));
  const source = values.source, sidecarPath = values.sidecar;
  if (!source || !sidecarPath) { console.error('uso: --source <arquivo> --sidecar <arquivo.json> [--version N] [--out dir] [--dry-run]'); process.exit(2); }
  const version = Math.max(1, Number(values.version ?? 1) || 1);
  const dry = flags.has('dry-run');
  const out = path.resolve(values.out ?? path.join('.motion-out', path.basename(source, path.extname(source))));

  const raw = JSON.parse(fs.readFileSync(path.resolve(sidecarPath), 'utf8')) as unknown;
  const errs = validateSidecar(raw);
  if (errs.length) { console.error('sidecar recusado:\n- ' + errs.join('\n- ')); process.exit(2); }
  const sc = raw as Sidecar;
  log('start', { source, sidecar: sidecarPath, exercise_id: sc.exercise_id, angle: sc.camera_angle, version, dry });

  const p = await ffprobe(path.resolve(source));
  log('probe', { ...p });
  if (p.durationS < 1.5 || p.durationS > 6) throw new Error(`duração ${p.durationS.toFixed(2)} s fora de 1,5–6 s`);
  if (p.fps < 24) throw new Error(`fps ${p.fps.toFixed(1)} abaixo de 24`);
  if (sc.cycle_end_ms > p.durationS * 1000 + 1) throw new Error('cycle_end_ms além da duração da fonte');

  const ders = await transcode(path.resolve(source), sc, out);
  if (dry) { log('done', { dry: true, derivatives: ders.map((d) => ({ type: d.type, size: d.size, sha8: d.sha.slice(0, 8) })) }); return; }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) { console.error('ingest: exige NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (anon key recusada)'); process.exit(2); }
  const sb = createClient(url, key, { auth: { persistSession: false } });
  await publish(sb, sc, version, ders, `${url.replace(/\/$/, '')}/storage/v1/object/public/${MOTION_BUCKET}`);
  log('done', { exercise_id: sc.exercise_id, angle: sc.camera_angle, version });
}

main().catch((err) => { log('error', { message: (err as Error).message }); process.exit(1); });
