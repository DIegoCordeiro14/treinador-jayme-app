import { parseMotionFlag } from '@/lib/exercise-motion-flag';

describe('exerciseMotionEnabled (18 §2)', () => {
  it('ausente ou vazia → desligada', () => {
    expect(parseMotionFlag(undefined)).toBe(false);
    expect(parseMotionFlag('')).toBe(false);
  });
  it('lista branca liga', () => {
    for (const v of ['1', 'true', 'on', ' TRUE ', 'On']) expect(parseMotionFlag(v)).toBe(true);
  });
  it('qualquer outra coisa desliga (inclusive erro de digitação)', () => {
    for (const v of ['0', 'false', 'off', 'yes', 'sim', 'enabled', '2']) expect(parseMotionFlag(v)).toBe(false);
  });
});
