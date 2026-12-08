import { availableAngles, nextFormatAfterFailure, pickAngle, pickFormat, pickThumbnail } from '../media-select';
import { media, posterRow, sideRow, webpRow } from './fixtures';

describe('media-select (15 §1)', () => {
  const mp4 = media();
  const side = media(sideRow());
  const webp = media(webpRow());
  const poster = media(posterRow());

  it('prefere mp4 > webm > webp > poster', () => {
    expect(pickFormat([poster, webp, mp4], 'front')!.mediaType).toBe('video_mp4');
    expect(pickFormat([poster, webp], 'front')!.mediaType).toBe('webp_anim');
    expect(pickFormat([poster], 'front')!.mediaType).toBe('poster');
  });
  it('canPlayType vazio pula mp4', () => {
    expect(pickFormat([mp4, webp], 'front', { canPlayMp4: false })!.mediaType).toBe('webp_anim');
  });
  it('depois de falha vai para o próximo formato', () => {
    expect(nextFormatAfterFailure([mp4, webp, poster], 'front', ['video_mp4'])!.mediaType).toBe('webp_anim');
    expect(nextFormatAfterFailure([mp4, webp, poster], 'front', ['video_mp4', 'webp_anim'])!.mediaType).toBe('poster');
    expect(nextFormatAfterFailure([mp4], 'front', ['video_mp4'])).toBeNull();
  });
  it('initialAngle inexistente cai para o primeiro aprovado; ordem dos chips estável', () => {
    expect(pickAngle([side, mp4], 'back')).toBe('front');
    expect(pickAngle([side], 'back')).toBe('side');
    expect(availableAngles([side, mp4])).toEqual(['front', 'side']);
    expect(pickAngle([], 'front')).toBeNull();
  });
  it('thumbnail segue o ângulo', () => {
    expect(pickThumbnail([mp4, side], 'side')).toContain('/side/');
    expect(pickThumbnail([])).toBeNull();
  });
});
