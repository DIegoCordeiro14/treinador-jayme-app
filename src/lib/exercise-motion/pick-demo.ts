import type { ExerciseMotionMedia } from '@/types';
import { hasAnimated } from './media-select';

export type DemoDecision =
  | { kind: 'legacy'; reason: 'flag_off' | 'no_media' | 'disabled' | 'poster_only_with_youtube' }
  | { kind: 'motion'; media: ExerciseMotionMedia[]; staticOnly: boolean };

export interface DemoExerciseLike {
  youtube_url?: string | null;
  motion_disabled?: boolean | null;
}

/**
 * Contrato de fallback com o app (08 §4.3):
 *   flag off → legado; sem mídia aprovada → legado; kill switch por exercício → legado;
 *   só poster aprovado e existe YouTube → legado (nunca imagem parada fingindo animação);
 *   só poster e sem YouTube → poster rotulado "imagem estática"; mp4/webp aprovado → player novo.
 */
export function pickDemo(exercise: DemoExerciseLike, approvedMedia: ExerciseMotionMedia[] | null | undefined, flagOn: boolean): DemoDecision {
  if (!flagOn) return { kind: 'legacy', reason: 'flag_off' };
  if (exercise.motion_disabled) return { kind: 'legacy', reason: 'disabled' };
  const media = approvedMedia ?? [];
  if (!media.length) return { kind: 'legacy', reason: 'no_media' };
  if (!hasAnimated(media)) {
    if (exercise.youtube_url && exercise.youtube_url.trim()) return { kind: 'legacy', reason: 'poster_only_with_youtube' };
    return { kind: 'motion', media, staticOnly: true };
  }
  return { kind: 'motion', media, staticOnly: false };
}
