import { readFileSync } from 'fs';
import { join } from 'path';

// 15 §1: "flag desligada não importa o player". Sem jsdom no projeto, o contrato é verificado no código-fonte:
// o wrapper importa o player por `next/dynamic` (chunk separado, carregado só quando renderizado) e decide
// com `pickDemo`, que com a flag desligada devolve sempre `legacy`.
const root = join(__dirname, '..', '..', '..', 'components', 'exercise-motion');

describe('ExerciseDemo — contrato de fallback (08 §4.3, 18 §2)', () => {
  const src = readFileSync(join(root, 'exercise-demo.tsx'), 'utf8');
  it('importa o player novo só por next/dynamic', () => {
    expect(src).toMatch(/dynamic\(\(\) => import\('\.\/exercise-motion-player'\)/);
    expect(src).not.toMatch(/^import .*exercise-motion-player/m);
  });
  it('decide pelo pickDemo com a flag e mantém o ExerciseMediaPlayer como legado', () => {
    expect(src).toContain('pickDemo(exercise, approved, EXERCISE_MOTION)');
    expect(src).toContain('<ExerciseMediaPlayer url={exercise.youtube_url}');
  });
  it('thumb sem mídia não renderiza nada (baseline intacto nas telas que hoje não têm mídia)', () => {
    expect(src).toContain("if (variant === 'thumb') return null;");
  });
  it('a query de mídia só é habilitada com a flag ligada', () => {
    const hook = readFileSync(join(root, 'use-exercise-media.ts'), 'utf8');
    expect(hook).toContain('enabled: EXERCISE_MOTION && ids.length > 0');
  });
});
