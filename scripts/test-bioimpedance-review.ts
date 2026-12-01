import { reviewBioForm, findDuplicate, toNum } from '../src/lib/ui/bioimpedance-review';

let pass = 0, fail = 0;
const t = (n: string, c: boolean, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', n, x); } };
const today = '2026-12-01';

t('sem data é erro', reviewBioForm({ weight_kg: '84,6' }, today).errors.some((e) => e.includes('data')));
t('data futura é erro', reviewBioForm({ measured_at: '2026-12-05', weight_kg: '84' }, today).errors.some((e) => e.includes('futuro')));
t('data antiga é válida', reviewBioForm({ measured_at: '2026-11-20', weight_kg: '84,6' }, today).errors.length === 0);
t('sem valores é erro', reviewBioForm({ measured_at: '2026-11-20' }, today).errors.some((e) => e.includes('pelo menos')));
const r = reviewBioForm({ measured_at: '2026-11-20', weight_kg: '846', body_fat_pct: '17,9' }, today);
t('peso 846 fora da faixa', r.outOfRange.includes('weight_kg') && !r.outOfRange.includes('body_fat_pct'), JSON.stringify(r));
t('vírgula decimal', toNum('17,9') === 17.9);
t('vazio é null', toNum('') === null && toNum(undefined) === null);
const list = [{ measured_at: '2026-11-20', weight_kg: 84.6, body_fat_pct: 17.9 }];
t('duplicata mesma data e valores', !!findDuplicate({ measured_at: '2026-11-20', weight_kg: '84,6', body_fat_pct: '17.9' }, list));
t('mesma data, valores diferentes não é duplicata', !findDuplicate({ measured_at: '2026-11-20', weight_kg: '86', body_fat_pct: '19' }, list));
t('outra data não é duplicata', !findDuplicate({ measured_at: '2026-11-21', weight_kg: '84,6' }, list));
t('measured_at com hora', !!findDuplicate({ measured_at: '2026-11-20', weight_kg: '84.6' }, [{ measured_at: '2026-11-20T00:00:00', weight_kg: 84.6 }]));

console.log(`bioimpedance-review: ${pass} passaram, ${fail} falharam`);
process.exit(fail ? 1 : 0);
