import { buildObjectPath, isMotionMediaRequest, isValidChecksum, isValidMediaUrl, parseMediaUrl } from '../media-url';
import { EX_ID, HOST, SHA } from './fixtures';

const BASE = `https://${HOST}/storage/v1/object/public/exercise-media/ex/${EX_ID}`;

describe('media-url (15 §1)', () => {
  it('aceita URL versionada do bucket', () => {
    const p = parseMediaUrl(`${BASE}/front/v2-3f9a1c2b.mp4`, HOST);
    expect(p).toEqual({ exerciseId: EX_ID, angle: 'front', version: 2, checksum8: '3f9a1c2b', suffix: null, ext: 'mp4' });
  });
  it('rejeita http, host estranho, outro bucket, query string', () => {
    expect(parseMediaUrl(`http://${HOST}/storage/v1/object/public/exercise-media/ex/${EX_ID}/front/v1-3f9a1c2b.mp4`, HOST)).toBeNull();
    expect(parseMediaUrl(`https://evil.example.com/storage/v1/object/public/exercise-media/ex/${EX_ID}/front/v1-3f9a1c2b.mp4`, HOST)).toBeNull();
    expect(parseMediaUrl(`https://${HOST}/storage/v1/object/public/avatars/ex/${EX_ID}/front/v1-3f9a1c2b.mp4`, HOST)).toBeNull();
    expect(parseMediaUrl(`${BASE}/front/v1-3f9a1c2b.mp4?x=1`, HOST)).toBeNull();
  });
  it('exige padrão v{n}-{sha8}', () => {
    expect(parseMediaUrl(`${BASE}/front/supino.mp4`, HOST)).toBeNull();
    expect(parseMediaUrl(`${BASE}/front/v1-3f9a.mp4`, HOST)).toBeNull();
    expect(parseMediaUrl(`${BASE}/diagonal/v1-3f9a1c2b.mp4`, HOST)).toBeNull();
  });
  it('extensão coerente com o tipo', () => {
    expect(isValidMediaUrl(`${BASE}/front/v1-3f9a1c2b.mp4`, 'video_mp4', HOST)).toBe(true);
    expect(isValidMediaUrl(`${BASE}/front/v1-3f9a1c2b.mp4`, 'poster', HOST)).toBe(false);
    expect(isValidMediaUrl(`${BASE}/front/v1-3f9a1c2b.poster.webp`, 'poster', HOST)).toBe(true);
    expect(isValidMediaUrl(`${BASE}/front/v1-3f9a1c2b.thumb.webp`, 'poster', HOST)).toBe(false);
    expect(isValidMediaUrl(`${BASE}/front/v1-3f9a1c2b.anim.webp`, 'webp_anim', HOST)).toBe(true);
    expect(isValidMediaUrl(`${BASE}/front/v1-3f9a1c2b.webm`, 'video_webm', HOST)).toBe(true);
  });
  it('buildObjectPath gera o nome que parseMediaUrl aceita', () => {
    const path = buildObjectPath(EX_ID, 'side', 3, SHA, 'thumbnail');
    expect(path).toBe(`ex/${EX_ID}/side/v3-${SHA.slice(0, 8)}.thumb.webp`);
    expect(isValidMediaUrl(`https://${HOST}/storage/v1/object/public/exercise-media/${path}`, 'thumbnail', HOST)).toBe(true);
  });
  it('checksum: 64 hex', () => {
    expect(isValidChecksum(SHA)).toBe(true);
    expect(isValidChecksum(SHA.toUpperCase())).toBe(false);
    expect(isValidChecksum('abc')).toBe(false);
    expect(isValidChecksum(null)).toBe(false);
  });
  it('isMotionMediaRequest só para o bucket', () => {
    expect(isMotionMediaRequest(new URL(`${BASE}/front/v1-3f9a1c2b.mp4`))).toBe(true);
    expect(isMotionMediaRequest(new URL(`https://${HOST}/rest/v1/exercises`))).toBe(false);
    expect(isMotionMediaRequest(new URL('https://treinador-jayme-app.vercel.app/api/x'))).toBe(false);
  });
});
