import { shouldAutoplay } from '../reduced-motion';

describe('reduced-motion (15 §1)', () => {
  it('prefers-reduced-motion → sem autoplay', () => expect(shouldAutoplay({ prefersReducedMotion: true })).toBe(false));
  it('preferência do app idem', () => expect(shouldAutoplay({ appReduceMotion: true })).toBe(false));
  it('saveData → sem autoplay', () => expect(shouldAutoplay({ saveData: true })).toBe(false));
  it('autoplay={false} vence tudo', () => expect(shouldAutoplay({ autoplayProp: false })).toBe(false));
  it('ambiente limpo → autoplay', () => expect(shouldAutoplay({})).toBe(true));
});
