import type { ExerciseMediaRow, ExerciseMotionMedia } from '@/types';
import { toMotionMedia } from '../media-metadata';

export const HOST = 'udetswmnejfqtetvjpjz.supabase.co';
export const EX_ID = '8824120c-333f-41bf-9170-a6ace45f8823';
const BASE = `https://${HOST}/storage/v1/object/public/exercise-media/ex/${EX_ID}`;
export const SHA = 'a'.repeat(56) + '3f9a1c2b';

export function row(partial: Partial<ExerciseMediaRow> = {}): ExerciseMediaRow {
  return {
    media_id: '11111111-1111-4111-8111-111111111111',
    exercise_id: EX_ID,
    media_type: 'video_mp4',
    camera_angle: 'front',
    media_url: `${BASE}/front/v1-3f9a1c2b.mp4`,
    thumbnail_url: `${BASE}/front/v1-3f9a1c2b.thumb.webp`,
    poster_url: `${BASE}/front/v1-3f9a1c2b.poster.webp`,
    duration_ms: 3200,
    file_size: 214532,
    resolution_w: 854,
    resolution_h: 480,
    fps: 24,
    mime_type: 'video/mp4',
    primary_muscles: ['reto abdominal'],
    secondary_muscles: [],
    alt_text: 'Atleta deitado flexiona o tronco e volta controlado.',
    source: 'licensed_vendor',
    license: 'Vendor-Contract-2026-12',
    attribution: null,
    attribution_required: false,
    offline_allowed: true,
    version: 1,
    checksum: SHA,
    updated_at: '2026-12-08T00:00:00Z',
    ...partial,
  };
}

export function media(partial: Partial<ExerciseMediaRow> = {}): ExerciseMotionMedia {
  const m = toMotionMedia(row(partial), HOST);
  if (!m) throw new Error('fixture inválida: ' + JSON.stringify(partial));
  return m;
}

export const posterRow = (angle: ExerciseMediaRow['camera_angle'] = 'front') => row({
  media_id: '22222222-2222-4222-8222-222222222222', media_type: 'poster', camera_angle: angle,
  media_url: `${BASE}/${angle}/v1-c0ffee12.poster.webp`, thumbnail_url: `${BASE}/${angle}/v1-7d1e55aa.thumb.webp`, poster_url: null,
  duration_ms: null, file_size: 45000, mime_type: 'image/webp', checksum: 'b'.repeat(56) + 'c0ffee12',
});

export const webpRow = (angle: ExerciseMediaRow['camera_angle'] = 'front') => row({
  media_id: '33333333-3333-4333-8333-333333333333', media_type: 'webp_anim', camera_angle: angle,
  media_url: `${BASE}/${angle}/v1-9ab0e4d1.anim.webp`, file_size: 450000, mime_type: 'image/webp', checksum: 'c'.repeat(56) + '9ab0e4d1',
  thumbnail_url: `${BASE}/${angle}/v1-7d1e55aa.thumb.webp`, poster_url: `${BASE}/${angle}/v1-c0ffee12.poster.webp`,
});

export const sideRow = () => row({ media_id: '44444444-4444-4444-8444-444444444444', camera_angle: 'side',
  media_url: `${BASE}/side/v1-deadbeef.mp4`, thumbnail_url: `${BASE}/side/v1-deadbeef.thumb.webp`, poster_url: `${BASE}/side/v1-deadbeef.poster.webp`, checksum: 'd'.repeat(56) + 'deadbeef' });
