import type { ExerciseMediaRow, ExerciseMotionMedia, ExerciseMediaType } from '@/types';
import { MEDIA_DURATION_MAX_MS, MEDIA_DURATION_MIN_MS, MEDIA_SIZE_LIMITS, supabaseHost } from './constants';
import { EXT_BY_TYPE, isValidChecksum, isValidMediaUrl } from './media-url';

const ANIMATED: ReadonlySet<ExerciseMediaType> = new Set(['video_mp4', 'video_webm', 'webp_anim']);

export interface MetadataIssue { field: string; reason: string }

/** Lista os problemas de uma linha da view. Vazio = válida (15 §1 media-metadata.test). */
export function validateMediaRow(row: ExerciseMediaRow, expectedHost: string | undefined = supabaseHost() || undefined): MetadataIssue[] {
  const issues: MetadataIssue[] = [];
  const rule = EXT_BY_TYPE[row.media_type];
  if (!rule) { issues.push({ field: 'media_type', reason: `tipo desconhecido: ${row.media_type}` }); return issues; }
  if (!isValidMediaUrl(row.media_url, row.media_type, expectedHost)) issues.push({ field: 'media_url', reason: 'URL fora do bucket ou sem padrão v{n}-{sha8}' });
  if (ANIMATED.has(row.media_type)) {
    if (!row.poster_url || !isValidMediaUrl(row.poster_url, 'poster', expectedHost)) issues.push({ field: 'poster_url', reason: 'poster obrigatório para mídia animada' });
    if (!row.thumbnail_url || !isValidMediaUrl(row.thumbnail_url, 'thumbnail', expectedHost)) issues.push({ field: 'thumbnail_url', reason: 'thumbnail obrigatório para mídia animada' });
    if (row.duration_ms == null || row.duration_ms < MEDIA_DURATION_MIN_MS || row.duration_ms > MEDIA_DURATION_MAX_MS) issues.push({ field: 'duration_ms', reason: `fora de ${MEDIA_DURATION_MIN_MS}–${MEDIA_DURATION_MAX_MS} ms` });
  }
  if (!(row.file_size > 0)) issues.push({ field: 'file_size', reason: 'deve ser > 0' });
  const limit = MEDIA_SIZE_LIMITS[row.media_type];
  if (limit && row.file_size > limit) issues.push({ field: 'file_size', reason: `acima do teto de ${limit} bytes` });
  if (!(row.resolution_w >= 64 && row.resolution_w <= 1920 && row.resolution_h >= 64 && row.resolution_h <= 1920)) issues.push({ field: 'resolution', reason: 'fora de 64–1920 px' });
  if (row.mime_type !== rule.mime) issues.push({ field: 'mime_type', reason: `esperado ${rule.mime}` });
  if (!isValidChecksum(row.checksum)) issues.push({ field: 'checksum', reason: 'sha256 hex de 64 caracteres' });
  if (!row.alt_text || !row.alt_text.trim()) issues.push({ field: 'alt_text', reason: 'texto equivalente obrigatório' });
  if (row.attribution_required && !(row.attribution && row.attribution.trim())) issues.push({ field: 'attribution', reason: 'licença exige atribuição' });
  if (!(row.version >= 1)) issues.push({ field: 'version', reason: 'versão >= 1' });
  return issues;
}

/** Converte a linha em mídia do player. Devolve null quando inválida: o app nunca monta mídia quebrada. */
export function toMotionMedia(row: ExerciseMediaRow, expectedHost?: string): ExerciseMotionMedia | null {
  if (validateMediaRow(row, expectedHost).length) return null;
  const posterUrl = row.poster_url ?? (row.media_type === 'poster' ? row.media_url : '');
  const thumbnailUrl = row.thumbnail_url ?? (row.media_type === 'thumbnail' ? row.media_url : posterUrl);
  if (!posterUrl) return null;
  return {
    mediaId: row.media_id,
    exerciseId: row.exercise_id,
    mediaType: row.media_type,
    mediaUrl: row.media_url,
    posterUrl,
    thumbnailUrl,
    cameraAngle: row.camera_angle,
    durationMs: row.duration_ms ?? 0,
    fileSize: row.file_size,
    resolution: { w: row.resolution_w, h: row.resolution_h },
    mimeType: row.mime_type,
    primaryMuscles: row.primary_muscles ?? [],
    secondaryMuscles: row.secondary_muscles ?? [],
    altText: row.alt_text,
    offlineAllowed: !!row.offline_allowed,
    version: row.version,
    checksum: row.checksum,
    attribution: row.attribution ?? null,
    license: row.license,
    source: row.source,
  };
}

/** Agrupa linhas válidas por exercício. Linhas inválidas são descartadas (e contadas em `dropped`). */
export function groupMediaByExercise(rows: ExerciseMediaRow[], expectedHost?: string): { byExercise: Map<string, ExerciseMotionMedia[]>; dropped: number } {
  const byExercise = new Map<string, ExerciseMotionMedia[]>();
  let dropped = 0;
  for (const r of rows) {
    const m = toMotionMedia(r, expectedHost);
    if (!m) { dropped++; continue; }
    const list = byExercise.get(m.exerciseId) ?? [];
    list.push(m);
    byExercise.set(m.exerciseId, list);
  }
  return { byExercise, dropped };
}
