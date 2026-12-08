import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ExerciseMediaRow } from '@/types';
import { approvalSql, computeCoverage, coverageFailures, mappingByExercise, parseArgs, parseCoverageArgs, parseCsv, parseEnvFile, sortReviewQueue, validateSidecar } from '../lib';

const HOST = 'udetswmnejfqtetvjpjz.supabase.co';
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '__fixtures__', 'coverage.sample.json'), 'utf8')) as { exercises: Parameters<typeof computeCoverage>[0]; media: ExerciseMediaRow[] };

describe('parseArgs / parseCoverageArgs', () => {
  it('aceita --k=v, --k v e flags', () => {
    const a = parseArgs(['--strict', '--min=80', '--angles', 'front,side', '--json']);
    expect(a.flags.has('strict')).toBe(true);
    expect(a.values.min).toBe('80');
    expect(a.values.angles).toBe('front,side');
    const c = parseCoverageArgs(['--strict', '--min=80', '--angles=front,side']);
    expect(c).toMatchObject({ mode: 'strict', minCoverage: 80, requireAngles: ['front', 'side'] });
  });
  it('padrões: report, min 0, front, sem fixtures', () => {
    expect(parseCoverageArgs([])).toMatchObject({ mode: 'report', minCoverage: 0, requireAngles: ['front'], fixtures: null });
    expect(parseCoverageArgs(['--offline']).fixtures).toContain('coverage.sample.json');
  });
});

describe('parseEnvFile', () => {
  it('ignora comentários e tira aspas', () => {
    expect(parseEnvFile('# c\nA=1\nB="x y"\nexport C=\'z\'\nbad\n')).toEqual({ A: '1', B: 'x y', C: 'z' });
  });
});

describe('computeCoverage', () => {
  it('cobre só exercício com poster + thumb + mp4 no ângulo exigido', () => {
    const r = computeCoverage(fx.exercises, fx.media, ['front'], HOST);
    expect(r.total).toBe(3);
    expect(r.covered).toBe(1);
    expect(r.coverage_pct).toBe(33.3);
    expect(r.uncovered.map((u) => u.fallback).sort()).toEqual(['texto', 'youtube']);
    expect(r.disabled).toEqual(['Abdominal na Máquina']);
    expect(coverageFailures(r, 'report', 0)).toEqual([]);
  });
  it('exigir ângulo side derruba a cobertura', () => {
    expect(computeCoverage(fx.exercises, fx.media, ['front', 'side'], HOST).covered).toBe(0);
  });
  it('mídia inválida e órfã falham em qualquer modo', () => {
    const bad = { ...fx.media[0], checksum: 'xx' };
    const orphan = { ...fx.media[1], media_id: 'o', exercise_id: '99999999-9999-4999-8999-999999999999' };
    const r = computeCoverage(fx.exercises, [bad, orphan], ['front'], HOST);
    expect(r.bad_media.length).toBe(1);
    expect(r.orphan_media.length).toBe(1);
    expect(coverageFailures(r, 'report', 0).length).toBe(2);
  });
  it('--strict falha com descoberto; --min falha abaixo do mínimo', () => {
    const r = computeCoverage(fx.exercises, fx.media, ['front'], HOST);
    expect(coverageFailures(r, 'strict', 0)[0]).toMatch(/sem mídia validada/);
    expect(coverageFailures(r, 'report', 50)[0]).toMatch(/abaixo do mínimo/);
    expect(coverageFailures(r, 'report', 30)).toEqual([]);
  });
  it('sem mídia: cobertura 0 e sem falha em report', () => {
    const r = computeCoverage(fx.exercises, [], ['front'], HOST, ['view ausente']);
    expect(r.coverage_pct).toBe(0);
    expect(r.notes).toEqual(['view ausente']);
    expect(coverageFailures(r, 'report', 0)).toEqual([]);
  });
});

describe('validateSidecar', () => {
  const ok = { exercise_id: '8824120c-333f-41bf-9170-a6ace45f8823', camera_angle: 'front', source: 'licensed_vendor', license: 'Vendor-Contract-2026-12', license_url: null, attribution: null, offline_allowed: true, alt_text: 'Atleta faz crunch.', primary_muscles: ['reto abdominal'], secondary_muscles: [], cycle_start_ms: 0, cycle_end_ms: 3200 };
  it('aceita sidecar completo', () => expect(validateSidecar(ok)).toEqual([]));
  it('recusa campos ausentes ou errados', () => {
    const errs = validateSidecar({ ...ok, exercise_id: 'abc', camera_angle: 'diagonal', offline_allowed: 'sim', alt_text: '', cycle_end_ms: 0 });
    expect(errs.length).toBe(5);
    expect(validateSidecar(null)).toEqual(['sidecar não é um objeto JSON']);
  });
  it('attribution_required exige attribution; ciclo fora da faixa recusa', () => {
    expect(validateSidecar({ ...ok, attribution_required: true })[0]).toMatch(/attribution/);
    expect(validateSidecar({ ...ok, cycle_end_ms: 200 })[0]).toMatch(/500 e 15000/);
  });
});

describe('fila de revisão', () => {
  const csv = 'exercise_id,name,confianca,requer_revisao_humana,prioridade\nA,"Rosca, Scott",media,sim,2\nB,Supino,alta,não,1\nC,Roda,baixa,sim,3\n';
  const mapping = mappingByExercise(parseCsv(csv));
  it('parseCsv lida com aspas e vírgula interna', () => {
    expect(mapping.get('A')).toEqual({ prioridade: 2, confianca: 'media', requer_revisao_humana: 'sim', name: 'Rosca, Scott' });
  });
  it('ordena P1 → P2 → P3 e desconhecido por último', () => {
    const base = { media_type: 'video_mp4', camera_angle: 'front', media_url: '', technical_review_status: 'pending', methodology_review_status: 'pending' };
    const q = sortReviewQueue([
      { ...base, media_id: '1', exercise_id: 'C' }, { ...base, media_id: '2', exercise_id: 'Z' },
      { ...base, media_id: '3', exercise_id: 'A' }, { ...base, media_id: '4', exercise_id: 'B' },
    ], mapping);
    expect(q.map((x) => x.exercise_id)).toEqual(['B', 'A', 'C', 'Z']);
  });
  it('approvalSql escapa aspas e nunca é executado aqui', () => {
    const sql = approvalSql('m1', 'technical', "loop ok, ângulo 'lateral'");
    expect(sql).toContain("technical_review_status = 'approved'");
    expect(sql).toContain("'loop ok, ângulo ''lateral'''");
    expect(sql).toContain("media_id = 'm1'");
  });
});
