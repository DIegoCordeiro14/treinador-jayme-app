import { pickDemo } from '../pick-demo';
import { media, posterRow } from './fixtures';

describe('pickDemo (08 §4.3)', () => {
  const mp4 = media();
  const poster = media(posterRow());
  const yt = { youtube_url: 'https://www.youtube.com/watch?v=Xyd_fa5zoEU' };

  it('flag off → legado, mesmo com mídia', () => {
    expect(pickDemo(yt, [mp4], false)).toEqual({ kind: 'legacy', reason: 'flag_off' });
  });
  it('sem mídia → legado', () => {
    expect(pickDemo(yt, [], true)).toEqual({ kind: 'legacy', reason: 'no_media' });
    expect(pickDemo(yt, null, true)).toEqual({ kind: 'legacy', reason: 'no_media' });
  });
  it('motion_disabled → legado (kill switch por exercício)', () => {
    expect(pickDemo({ ...yt, motion_disabled: true }, [mp4], true)).toEqual({ kind: 'legacy', reason: 'disabled' });
  });
  it('só poster e existe YouTube → legado', () => {
    expect(pickDemo(yt, [poster], true)).toEqual({ kind: 'legacy', reason: 'poster_only_with_youtube' });
  });
  it('só poster e sem YouTube → poster rotulado estático', () => {
    const d = pickDemo({ youtube_url: null }, [poster], true);
    expect(d.kind).toBe('motion');
    if (d.kind === 'motion') expect(d.staticOnly).toBe(true);
  });
  it('mp4 aprovado → player novo', () => {
    const d = pickDemo(yt, [mp4, poster], true);
    expect(d.kind).toBe('motion');
    if (d.kind === 'motion') expect(d.staticOnly).toBe(false);
  });
});
