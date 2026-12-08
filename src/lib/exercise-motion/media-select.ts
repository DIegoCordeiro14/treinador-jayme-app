import type { ExerciseMediaAngle, ExerciseMediaType, ExerciseMotionMedia } from '@/types';
import { FORMAT_PREFERENCE } from './constants';

const ANGLE_ORDER: ExerciseMediaAngle[] = ['front', 'side', 'three_quarter', 'back', 'top'];

export interface SelectOptions {
  /** Resultado de `video.canPlayType('video/mp4; codecs="avc1.64001E"')` — vazio pula mp4. */
  canPlayMp4?: boolean;
  canPlayWebm?: boolean;
  initialAngle?: ExerciseMediaAngle;
  /** Formatos a excluir (ex.: já falharam nesta sessão). */
  exclude?: ExerciseMediaType[];
}

/** Ângulos disponíveis em ordem estável (chips, 08 §3.3). Só ângulos com mídia animada ou poster. */
export function availableAngles(media: ExerciseMotionMedia[]): ExerciseMediaAngle[] {
  const set = new Set(media.map((m) => m.cameraAngle));
  return ANGLE_ORDER.filter((a) => set.has(a));
}

/** Escolhe o ângulo: o pedido se existir, senão o primeiro disponível. */
export function pickAngle(media: ExerciseMotionMedia[], initial?: ExerciseMediaAngle): ExerciseMediaAngle | null {
  const angles = availableAngles(media);
  if (!angles.length) return null;
  return initial && angles.includes(initial) ? initial : angles[0];
}

/** Escolhe o formato: mp4 > webm > webp animado > poster, respeitando capacidade e exclusões (15 media-select.test). */
export function pickFormat(media: ExerciseMotionMedia[], angle: ExerciseMediaAngle, opts: SelectOptions = {}): ExerciseMotionMedia | null {
  const forAngle = media.filter((m) => m.cameraAngle === angle);
  const excluded = new Set(opts.exclude ?? []);
  if (opts.canPlayMp4 === false) excluded.add('video_mp4');
  if (opts.canPlayWebm === false) excluded.add('video_webm');
  for (const type of FORMAT_PREFERENCE) {
    if (excluded.has(type)) continue;
    const hit = forAngle.find((m) => m.mediaType === type);
    if (hit) return hit;
  }
  return null;
}

/** Próximo formato na cadeia de fallback depois de uma falha (08 §3.2: mp4 → webp → poster). */
export function nextFormatAfterFailure(media: ExerciseMotionMedia[], angle: ExerciseMediaAngle, failed: ExerciseMediaType[], opts: SelectOptions = {}): ExerciseMotionMedia | null {
  return pickFormat(media, angle, { ...opts, exclude: [...(opts.exclude ?? []), ...failed] });
}

/** Thumb para listas: thumbnail da primeira mídia do ângulo preferido. */
export function pickThumbnail(media: ExerciseMotionMedia[], angle?: ExerciseMediaAngle): string | null {
  const a = pickAngle(media, angle);
  if (!a) return null;
  const m = media.find((x) => x.cameraAngle === a && x.thumbnailUrl) ?? media.find((x) => x.thumbnailUrl);
  return m?.thumbnailUrl ?? null;
}

export function hasAnimated(media: ExerciseMotionMedia[]): boolean {
  return media.some((m) => m.mediaType === 'video_mp4' || m.mediaType === 'video_webm' || m.mediaType === 'webp_anim');
}
