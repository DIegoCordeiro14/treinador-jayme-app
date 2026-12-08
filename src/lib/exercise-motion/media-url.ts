import { MOTION_PUBLIC_PREFIX } from './constants';
import type { ExerciseMediaType } from '@/types';

/**
 * Validação de URL de mídia (15 §1 media-url.test):
 * só https, só o host do projeto Supabase (quando informado), só o bucket `exercise-media`,
 * nome versionado `v{n}-{sha8}.{ext}` (com sufixo .poster/.thumb/.anim) e extensão coerente com o tipo.
 */
const VERSIONED_RE = /\/ex\/[0-9a-f-]{36}\/(front|side|back|three_quarter|top)\/v(\d+)-([0-9a-f]{8})(\.anim|\.poster|\.thumb)?\.(mp4|webm|webp)$/;

export const EXT_BY_TYPE: Record<ExerciseMediaType, { ext: string; suffix: string | null; mime: string }> = {
  video_mp4: { ext: 'mp4', suffix: null, mime: 'video/mp4' },
  video_webm: { ext: 'webm', suffix: null, mime: 'video/webm' },
  webp_anim: { ext: 'webp', suffix: '.anim', mime: 'image/webp' },
  poster: { ext: 'webp', suffix: '.poster', mime: 'image/webp' },
  thumbnail: { ext: 'webp', suffix: '.thumb', mime: 'image/webp' },
};

export interface ParsedMediaUrl {
  exerciseId: string;
  angle: string;
  version: number;
  checksum8: string;
  suffix: string | null;
  ext: string;
}

export function parseMediaUrl(url: string, expectedHost?: string): ParsedMediaUrl | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (expectedHost && u.host !== expectedHost) return null;
  if (!u.pathname.startsWith(MOTION_PUBLIC_PREFIX)) return null;
  if (u.search || u.hash) return null;
  const m = u.pathname.match(VERSIONED_RE);
  if (!m) return null;
  const exerciseId = u.pathname.slice(MOTION_PUBLIC_PREFIX.length).split('/')[1];
  return { exerciseId, angle: m[1], version: Number(m[2]), checksum8: m[3], suffix: m[4] ?? null, ext: m[5] };
}

/** URL válida para o tipo de mídia (extensão e sufixo coerentes). */
export function isValidMediaUrl(url: string, type: ExerciseMediaType, expectedHost?: string): boolean {
  const p = parseMediaUrl(url, expectedHost);
  if (!p) return false;
  const rule = EXT_BY_TYPE[type];
  return p.ext === rule.ext && p.suffix === rule.suffix;
}

/** Monta o caminho dentro do bucket (09 §2). Usado pelo pipeline e pelos testes. */
export function buildObjectPath(exerciseId: string, angle: string, version: number, sha256: string, type: ExerciseMediaType): string {
  const rule = EXT_BY_TYPE[type];
  return `ex/${exerciseId}/${angle}/v${version}-${sha256.slice(0, 8)}${rule.suffix ?? ''}.${rule.ext}`;
}

/** Checksum completo: 64 hex. */
export function isValidChecksum(c: string | null | undefined): boolean {
  return typeof c === 'string' && /^[0-9a-f]{64}$/.test(c);
}

/** Requisição pertence ao bucket de mídia (rota do service worker, 10 §1). */
export function isMotionMediaRequest(url: URL, expectedHost?: string): boolean {
  if (url.protocol !== 'https:') return false;
  if (expectedHost ? url.host !== expectedHost : !url.hostname.endsWith('.supabase.co')) return false;
  return url.pathname.startsWith(MOTION_PUBLIC_PREFIX);
}
