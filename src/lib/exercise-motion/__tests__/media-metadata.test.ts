import { groupMediaByExercise, toMotionMedia, validateMediaRow } from '../media-metadata';
import { HOST, posterRow, row, sideRow } from './fixtures';

describe('media-metadata (15 §1)', () => {
  it('linha completa é válida e vira ExerciseMotionMedia', () => {
    expect(validateMediaRow(row(), HOST)).toEqual([]);
    const m = toMotionMedia(row(), HOST)!;
    expect(m.mediaType).toBe('video_mp4');
    expect(m.posterUrl).toContain('.poster.webp');
    expect(m.offlineAllowed).toBe(true);
  });
  it('duration_ms fora de 500–15000 é inválido', () => {
    expect(validateMediaRow(row({ duration_ms: 200 }), HOST).map((i) => i.field)).toContain('duration_ms');
    expect(validateMediaRow(row({ duration_ms: 20000 }), HOST).map((i) => i.field)).toContain('duration_ms');
  });
  it('file_size acima do teto é inválido', () => {
    expect(validateMediaRow(row({ file_size: 500 * 1024 }), HOST).map((i) => i.field)).toContain('file_size');
    expect(validateMediaRow(row({ file_size: 0 }), HOST).map((i) => i.field)).toContain('file_size');
  });
  it('attribution_required sem attribution é inválido', () => {
    expect(validateMediaRow(row({ attribution_required: true, attribution: null }), HOST).map((i) => i.field)).toContain('attribution');
    expect(validateMediaRow(row({ attribution_required: true, attribution: 'MoveKit' }), HOST)).toEqual([]);
  });
  it('alt_text vazio, checksum ruim, mime incoerente são inválidos', () => {
    expect(validateMediaRow(row({ alt_text: '  ' }), HOST).map((i) => i.field)).toContain('alt_text');
    expect(validateMediaRow(row({ checksum: 'zz' }), HOST).map((i) => i.field)).toContain('checksum');
    expect(validateMediaRow(row({ mime_type: 'video/webm' }), HOST).map((i) => i.field)).toContain('mime_type');
  });
  it('mídia animada sem poster/thumb é inválida; poster sem poster_url é válido', () => {
    expect(validateMediaRow(row({ poster_url: null }), HOST).map((i) => i.field)).toContain('poster_url');
    expect(validateMediaRow(posterRow(), HOST)).toEqual([]);
    expect(toMotionMedia(posterRow(), HOST)!.posterUrl).toContain('.poster.webp');
  });
  it('linha inválida devolve null e é descartada no agrupamento', () => {
    expect(toMotionMedia(row({ alt_text: '' }), HOST)).toBeNull();
    const { byExercise, dropped } = groupMediaByExercise([row(), sideRow(), row({ media_id: 'x', checksum: 'bad' })], HOST);
    expect(dropped).toBe(1);
    expect(byExercise.get(row().exercise_id)!.length).toBe(2);
  });
});
