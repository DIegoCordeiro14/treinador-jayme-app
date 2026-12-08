/**
 * Fase 24 · Exercise Motion Engine — helpers puros dos scripts (sem rede, sem ffmpeg).
 * Validação de mídia vem de src/lib/exercise-motion (nunca duplicar aqui).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ExerciseMediaRow, ExerciseMediaAngle, ExerciseMediaSource } from '@/types';
import { validateMediaRow, type MetadataIssue } from '@/lib/exercise-motion/media-metadata';

// ── .env.local (parser simples, sem dependência) ──────────────────────────────
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

export function loadEnvLocal(cwd = process.cwd()): void {
  for (const name of ['.env.local', '.env']) {
    const p = path.join(cwd, name);
    if (!fs.existsSync(p)) continue;
    for (const [k, v] of Object.entries(parseEnvFile(fs.readFileSync(p, 'utf8')))) {
      if (process.env[k] === undefined) process.env[k] = v;
    }
  }
}

// ── argumentos ───────────────────────────────────────────────────────────────
export interface ParsedArgs { flags: Set<string>; values: Record<string, string> }

/** `--strict` vira flag; `--min=80` e `--min 80` viram valores. */
export function parseArgs(argv: string[]): ParsedArgs {
  const flags = new Set<string>();
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const body = a.slice(2);
    const eq = body.indexOf('=');
    if (eq >= 0) { values[body.slice(0, eq)] = body.slice(eq + 1); continue; }
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { values[body] = next; i++; }
    else flags.add(body);
  }
  return { flags, values };
}

export interface CoverageArgs { mode: 'report' | 'strict'; minCoverage: number; requireAngles: ExerciseMediaAngle[]; json: boolean; head: boolean; fixtures: string | null }

export function parseCoverageArgs(argv: string[]): CoverageArgs {
  const { flags, values } = parseArgs(argv);
  const angles = (values.angles ?? 'front').split(',').map((s) => s.trim()).filter(Boolean) as ExerciseMediaAngle[];
  const min = Number(values.min ?? 0);
  return {
    mode: flags.has('strict') ? 'strict' : 'report',
    minCoverage: Number.isFinite(min) ? min : 0,
    requireAngles: angles.length ? angles : ['front'],
    json: flags.has('json'),
    head: flags.has('head'),
    fixtures: values.fixtures ?? (flags.has('offline') ? 'scripts/exercise-motion/__fixtures__/coverage.sample.json' : null),
  };
}

// ── cobertura ────────────────────────────────────────────────────────────────
export interface ExerciseLite { id: string; name: string; youtube_url: string | null; is_public?: boolean | null; motion_disabled?: boolean | null }

export interface CoverageReport {
  total: number;
  covered: number;
  coverage_pct: number;
  require_angles: string[];
  uncovered: { id: string; name: string; fallback: 'youtube' | 'texto' }[];
  bad_media: { media_id: string; exercise_id: string; issues: MetadataIssue[] }[];
  orphan_media: { media_id: string; exercise_id: string }[];
  disabled: string[];
  notes: string[];
}

/** Exercício coberto = poster + thumbnail + 1 video_mp4 por ângulo exigido, tudo aprovado e válido. */
export function computeCoverage(exercises: ExerciseLite[], media: ExerciseMediaRow[], requireAngles: ExerciseMediaAngle[], expectedHost?: string, notes: string[] = []): CoverageReport {
  const exIds = new Set(exercises.map((e) => e.id));
  const bad: CoverageReport['bad_media'] = [];
  const valid: ExerciseMediaRow[] = [];
  for (const m of media) {
    const issues = validateMediaRow(m, expectedHost);
    if (issues.length) bad.push({ media_id: m.media_id, exercise_id: m.exercise_id, issues });
    else valid.push(m);
  }
  const orphan = media.filter((m) => !exIds.has(m.exercise_id)).map((m) => ({ media_id: m.media_id, exercise_id: m.exercise_id }));
  const byEx = new Map<string, ExerciseMediaRow[]>();
  for (const m of valid) byEx.set(m.exercise_id, [...(byEx.get(m.exercise_id) ?? []), m]);
  const covered: ExerciseLite[] = [];
  const uncovered: ExerciseLite[] = [];
  for (const ex of exercises) {
    const ms = byEx.get(ex.id) ?? [];
    const ok = ms.some((m) => m.media_type === 'poster') && ms.some((m) => m.media_type === 'thumbnail')
      && requireAngles.every((a) => ms.some((m) => m.media_type === 'video_mp4' && m.camera_angle === a));
    (ok ? covered : uncovered).push(ex);
  }
  const pct = exercises.length ? (covered.length / exercises.length) * 100 : 0;
  return {
    total: exercises.length,
    covered: covered.length,
    coverage_pct: Number(pct.toFixed(1)),
    require_angles: requireAngles,
    uncovered: uncovered.map((e) => ({ id: e.id, name: e.name, fallback: e.youtube_url ? 'youtube' : 'texto' })),
    bad_media: bad,
    orphan_media: orphan,
    disabled: exercises.filter((e) => e.motion_disabled).map((e) => e.name),
    notes,
  };
}

export function coverageFailures(r: CoverageReport, mode: 'report' | 'strict', minCoverage: number): string[] {
  const f: string[] = [];
  if (r.bad_media.length) f.push(`${r.bad_media.length} mídia(s) aprovada(s) com metadado inválido (URL/checksum/alt_text/tamanho)`);
  if (r.orphan_media.length) f.push(`${r.orphan_media.length} mídia(s) sem exercício correspondente`);
  if (mode === 'strict') {
    if (r.uncovered.length) f.push(`${r.uncovered.length} exercício(s) ativo(s) sem mídia validada`);
  } else if (r.coverage_pct < minCoverage) {
    f.push(`cobertura ${r.coverage_pct.toFixed(1)} % abaixo do mínimo ${minCoverage} %`);
  }
  return f;
}

export function formatCoverageTable(r: CoverageReport): string {
  const lines: string[] = [];
  lines.push('Cobertura de animações (exercise_media_approved)');
  lines.push(`  Exercícios ativos ..... ${r.total}`);
  lines.push(`  Cobertos .............. ${r.covered} (${r.coverage_pct.toFixed(1)} %)  ângulos exigidos: ${r.require_angles.join(', ')}`);
  lines.push(`  Sem mídia aprovada .... ${r.uncovered.length}  (YouTube: ${r.uncovered.filter((u) => u.fallback === 'youtube').length}, só texto: ${r.uncovered.filter((u) => u.fallback === 'texto').length})`);
  lines.push(`  Mídia inválida ........ ${r.bad_media.length}`);
  lines.push(`  Mídia órfã ............ ${r.orphan_media.length}`);
  lines.push(`  motion_disabled ....... ${r.disabled.length}`);
  for (const n of r.notes) lines.push(`  Nota: ${n}`);
  if (r.bad_media.length) {
    lines.push('');
    lines.push('Mídia inválida:');
    for (const b of r.bad_media) lines.push(`  - ${b.media_id} (${b.exercise_id}): ${b.issues.map((i) => `${i.field}: ${i.reason}`).join('; ')}`);
  }
  return lines.join('\n');
}

// ── sidecar do ingest (09 §3.1) ───────────────────────────────────────────────
export const ANGLES: ExerciseMediaAngle[] = ['front', 'side', 'back', 'three_quarter', 'top'];
export const SOURCES: ExerciseMediaSource[] = ['in_house', 'licensed_vendor', 'free_exercise_db', 'everkinetic', 'other'];

export interface Sidecar {
  exercise_id: string;
  camera_angle: ExerciseMediaAngle;
  source: ExerciseMediaSource;
  license: string;
  license_url: string | null;
  attribution: string | null;
  attribution_required?: boolean;
  offline_allowed: boolean;
  alt_text: string;
  primary_muscles: string[];
  secondary_muscles: string[];
  cycle_start_ms: number;
  cycle_end_ms: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Devolve lista de erros; vazia = sidecar aceito. Sem sidecar válido o ingest recusa. */
export function validateSidecar(raw: unknown): string[] {
  const errs: string[] = [];
  if (!raw || typeof raw !== 'object') return ['sidecar não é um objeto JSON'];
  const s = raw as Record<string, unknown>;
  if (typeof s.exercise_id !== 'string' || !UUID_RE.test(s.exercise_id)) errs.push('exercise_id: uuid obrigatório');
  if (!ANGLES.includes(s.camera_angle as ExerciseMediaAngle)) errs.push(`camera_angle: um de ${ANGLES.join('|')}`);
  if (!SOURCES.includes(s.source as ExerciseMediaSource)) errs.push(`source: um de ${SOURCES.join('|')}`);
  if (typeof s.license !== 'string' || !s.license.trim()) errs.push('license: texto obrigatório');
  if (s.license_url != null && typeof s.license_url !== 'string') errs.push('license_url: texto ou null');
  if (s.attribution != null && typeof s.attribution !== 'string') errs.push('attribution: texto ou null');
  if (s.attribution_required === true && !(typeof s.attribution === 'string' && s.attribution.trim())) errs.push('attribution: obrigatório quando attribution_required = true');
  if (typeof s.offline_allowed !== 'boolean') errs.push('offline_allowed: boolean obrigatório (padrão conservador: false)');
  if (typeof s.alt_text !== 'string' || !s.alt_text.trim()) errs.push('alt_text: descrição em PT-BR obrigatória');
  for (const k of ['primary_muscles', 'secondary_muscles']) {
    const v = s[k];
    if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) errs.push(`${k}: lista de textos obrigatória`);
  }
  const a = s.cycle_start_ms, b = s.cycle_end_ms;
  if (typeof a !== 'number' || typeof b !== 'number' || a < 0 || b <= a) errs.push('cycle_start_ms/cycle_end_ms: números com fim > início');
  else if (b - a < 500 || b - a > 15000) errs.push('ciclo deve ter entre 500 e 15000 ms');
  return errs;
}

// ── CSV de mapeamento (05) e fila de revisão ──────────────────────────────────
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cur: string[] = [], field = '', q = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { cur.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; cur.push(field); rows.push(cur); cur = []; field = ''; }
    else field += c;
  }
  if (field.length || cur.length) { cur.push(field); rows.push(cur); }
  const [header, ...body] = rows.filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ''));
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export interface MappingInfo { prioridade: number; confianca: string; requer_revisao_humana: string; name: string }

export function mappingByExercise(rows: Record<string, string>[]): Map<string, MappingInfo> {
  const m = new Map<string, MappingInfo>();
  for (const r of rows) {
    const p = Number(r.prioridade);
    m.set(r.exercise_id, { prioridade: Number.isFinite(p) && p > 0 ? p : 9, confianca: r.confianca ?? '', requer_revisao_humana: r.requer_revisao_humana ?? '', name: r.name ?? '' });
  }
  return m;
}

export interface PendingMedia { media_id: string; exercise_id: string; media_type: string; camera_angle: string; media_url: string; technical_review_status: string; methodology_review_status: string; created_at?: string }

/** Ordena pendentes: P1 → P2 → P3 (desconhecido por último), depois nome, ângulo, tipo. */
export function sortReviewQueue<T extends PendingMedia>(items: T[], mapping: Map<string, MappingInfo>): T[] {
  const prio = (x: T) => mapping.get(x.exercise_id)?.prioridade ?? 9;
  const name = (x: T) => mapping.get(x.exercise_id)?.name ?? x.exercise_id;
  return [...items].sort((a, b) => prio(a) - prio(b) || name(a).localeCompare(name(b), 'pt-BR') || a.camera_angle.localeCompare(b.camera_angle) || a.media_type.localeCompare(b.media_type));
}

export function approvalSql(mediaId: string, track: 'technical' | 'methodology', note: string): string {
  const col = track === 'technical' ? 'technical' : 'methodology';
  const safeNote = note.replace(/'/g, "''");
  return `update public.exercise_media\n   set ${col}_review_status = 'approved',\n       ${col}_reviewed_by = auth.uid(),\n       ${col}_reviewed_at = now(),\n       ${col}_notes = '${safeNote}'\n where media_id = '${mediaId}';`;
}
