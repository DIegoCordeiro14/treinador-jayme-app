/**
 * Perfis fisiológicos por modalidade — versão `sp-1`.
 * Fonte: docs/multisport-intelligence/06-SPORT-PHYSIOLOGICAL-PROFILES.md.
 *
 * Um perfil é um PRIOR ("se só sei que foi 60 min de Jiu-Jitsu, o que é razoável supor?"), nunca uma medida do atleta.
 * Tudo que for medido/informado (FC, RPE, tipo de sessão) sobrescreve o prior em `modulateBySession`.
 * Status: LIT = literatura (Ainsworth 2011, revisões de treinamento concorrente); EDN_ENGINEERING = estimativa para
 * fechar o modelo, a validar com Jayme antes de virar regra; JAYME_CONFIRMED só após validação explícita.
 * `other.unknown` NÃO recebe perfil (getProfile → null): modalidade desconhecida nunca ganha fisiologia inventada.
 */
import { familyOf, getModality, type ModalityId } from './catalog';

export const PROFILE_VERSION = 'sp-1';
export type ProfileSource = 'LIT' | 'EDN_ENGINEERING' | 'JAYME_CONFIRMED';

export interface MuscularDemand { upper: number; lower: number; core: number; grip: number }

export interface SportProfile {
  id: ModalityId;
  version: typeof PROFILE_VERSION;
  aerobic: number;        // 0–100
  anaerobic: number;      // 0–100
  neuromuscular: number;  // 0–100
  jointImpact: number;    // 0–100 (membros inferiores)
  muscular: MuscularDemand;
  eccentric: number;      // 0–100 (DOMS)
  recoveryBaseH: { min: number; max: number }; // meia-vida da fadiga local (prior)
  metBase: { light: number; moderate: number; high: number | null }; // só para estimar energia sem calorias/FC
  /** Multiplicador da carga interna: 1 = treino; 0,2 = lazer; 0 = sem carga física. */
  loadFactor: number;
  source: ProfileSource;
}

type Row = [ae: number, an: number, nm: number, imp: number, up: number, lo: number, co: number, gr: number, ecc: number,
  recMin: number, recMax: number, metL: number, metM: number, metH: number | null, src: ProfileSource, loadFactor?: number];

const R = (...r: Row): Row => r;

// Linhas agrupadas exatamente como na tabela do 06 §3; os ids são expandidos abaixo.
const TABLE: Array<[ModalityId[], Row]> = [
  [['cardio.running'], R(80, 25, 20, 75, 10, 75, 30, 0, 65, 24, 48, 7, 9.8, 12, 'LIT')],
  [['cardio.treadmill'], R(78, 20, 15, 60, 10, 70, 25, 0, 50, 24, 36, 7, 9, 11.5, 'LIT')],
  [['cardio.trail'], R(75, 30, 35, 70, 15, 85, 40, 5, 85, 36, 60, 6, 8.5, 11, 'EDN_ENGINEERING')],
  [['cardio.walking'], R(50, 5, 10, 30, 5, 50, 15, 0, 20, 12, 24, 3, 3.8, 5, 'LIT')],
  [['cardio.cycling', 'cardio.spinning'], R(80, 30, 25, 5, 10, 80, 25, 10, 10, 24, 36, 5.8, 8, 12, 'LIT')],
  [['cardio.mtb'], R(75, 40, 40, 25, 35, 80, 40, 40, 35, 36, 48, 6, 8.5, 14, 'EDN_ENGINEERING')],
  [['cardio.elliptical'], R(70, 15, 15, 15, 25, 65, 25, 5, 15, 12, 24, 4.5, 5.5, 8, 'LIT')],
  [['cardio.stairs'], R(75, 30, 30, 45, 10, 85, 30, 0, 55, 24, 48, 5, 8, 11, 'LIT')],
  [['cardio.rowing', 'cardio.rowing_water'], R(75, 35, 40, 10, 65, 60, 55, 50, 20, 24, 48, 4.8, 7, 12, 'LIT')],
  [['cardio.jump_rope'], R(65, 50, 30, 85, 20, 70, 30, 15, 40, 24, 48, 8.8, 11.8, 12.3, 'LIT')],
  [['cardio.hiit'], R(60, 85, 50, 55, 40, 70, 55, 20, 50, 36, 60, 6, 8, 12, 'EDN_ENGINEERING')],
  [['cardio.other'], R(60, 25, 20, 40, 25, 60, 30, 5, 30, 12, 36, 4.5, 6.5, 9, 'EDN_ENGINEERING')],
  // triatlo: média ponderada nado/bike/corrida — a sessão real deve ser dividida em filhas (D8)
  [['cardio.triathlon'], R(85, 30, 25, 40, 35, 70, 35, 10, 35, 36, 60, 6.5, 9, 12, 'EDN_ENGINEERING')],
  [['swim.pool', 'swim.open_water'], R(80, 30, 30, 0, 80, 35, 50, 25, 10, 24, 36, 6, 8.3, 10, 'LIT')],
  [['aquatic.hydro'], R(45, 10, 15, 0, 40, 40, 30, 10, 5, 12, 12, 3, 5.3, 6.5, 'LIT')],
  [['aquatic.water_polo'], R(70, 55, 40, 0, 75, 55, 50, 35, 15, 24, 48, 7, 10, 12, 'EDN_ENGINEERING')],
  [['aquatic.other'], R(55, 30, 30, 5, 60, 40, 45, 35, 15, 12, 36, 3.5, 6, 9, 'EDN_ENGINEERING')],
  [['combat.boxing'], R(65, 75, 55, 40, 85, 45, 70, 40, 30, 36, 48, 5.5, 7.8, 12.8, 'EDN_ENGINEERING')],
  [['combat.muay_thai', 'combat.kickboxing'], R(65, 75, 60, 55, 75, 65, 70, 35, 45, 36, 60, 5.5, 8, 12.5, 'EDN_ENGINEERING')],
  [['combat.karate', 'combat.taekwondo'], R(55, 65, 60, 55, 50, 65, 60, 20, 40, 24, 48, 5.3, 7.5, 10.3, 'EDN_ENGINEERING')],
  [['combat.bjj'], R(50, 65, 70, 15, 70, 50, 80, 95, 35, 36, 72, 5, 7.5, 10, 'EDN_ENGINEERING')],
  [['combat.judo', 'combat.wrestling'], R(55, 75, 80, 35, 75, 65, 80, 90, 50, 48, 72, 5.3, 8, 11.3, 'EDN_ENGINEERING')],
  [['combat.mma'], R(60, 80, 75, 45, 80, 65, 80, 80, 45, 48, 72, 5.5, 8.5, 12.5, 'EDN_ENGINEERING')],
  [['combat.capoeira'], R(60, 50, 55, 50, 50, 65, 60, 20, 40, 24, 48, 5, 7.3, 9.5, 'EDN_ENGINEERING')],
  // "outra arte marcial": média da família, sem a pegada extrema do BJJ/judô (que exige confirmação)
  [['combat.other'], R(58, 68, 62, 40, 68, 58, 70, 45, 40, 36, 60, 5.3, 7.8, 11, 'EDN_ENGINEERING')],
  [['functional.general', 'functional.circuit'], R(55, 60, 60, 45, 60, 65, 60, 35, 50, 36, 60, 4, 6.5, 9, 'EDN_ENGINEERING')],
  [['functional.crossfit', 'functional.hybrid'], R(60, 80, 80, 50, 70, 75, 70, 55, 60, 48, 72, 5.5, 8, 12, 'EDN_ENGINEERING')],
  // musculação externa sem séries: mapa muscular genérico (quando há sessão do Coach, séries/RIR mandam — o perfil não é usado)
  [['strength.gym', 'strength.general'], R(20, 45, 85, 20, 60, 60, 40, 45, 70, 48, 72, 3.5, 5, 6, 'LIT')],
  [['strength.calisthenics'], R(25, 50, 80, 25, 75, 40, 70, 60, 55, 36, 60, 3.8, 5.5, 8, 'EDN_ENGINEERING')],
  [['strength.powerlifting', 'strength.olympic'], R(10, 55, 95, 20, 70, 85, 70, 70, 60, 48, 96, 3.5, 6, 6, 'LIT')],
  [['team.soccer', 'team.futsal'], R(70, 60, 45, 65, 15, 80, 40, 0, 60, 36, 60, 5, 7, 10, 'LIT')],
  [['team.basketball', 'team.handball', 'team.other'], R(65, 60, 45, 65, 40, 75, 40, 15, 55, 36, 48, 4.5, 6.5, 9.3, 'LIT')],
  [['team.volleyball', 'team.beach_volleyball'], R(50, 55, 50, 70, 50, 70, 40, 10, 60, 24, 48, 3, 4, 8, 'LIT')],
  [['team.rugby', 'other.american_football'], R(65, 75, 70, 60, 60, 75, 60, 40, 60, 48, 72, 6.3, 8.3, 10, 'EDN_ENGINEERING')],
  [['racket.tennis', 'racket.padel', 'racket.beach_tennis'], R(60, 55, 40, 55, 55, 65, 45, 40, 45, 24, 48, 4.5, 7.3, 8, 'LIT')],
  [['racket.badminton', 'racket.squash', 'racket.other'], R(65, 65, 40, 60, 50, 70, 45, 35, 50, 24, 48, 5.5, 7, 9, 'LIT')],
  [['racket.table_tennis'], R(35, 25, 25, 20, 40, 35, 25, 20, 15, 12, 12, 3, 4, 5, 'LIT')],
  [['mobility.yoga', 'mobility.pilates'], R(15, 5, 30, 5, 30, 30, 50, 10, 15, 0, 12, 2.3, 3, 4, 'LIT')],
  [['mobility.stretching', 'mobility.mobility', 'mobility.breathing'], R(5, 0, 10, 0, 10, 10, 15, 0, 5, 0, 0, 2.3, 2.5, null, 'LIT')],
  [['mobility.active_recovery'], R(30, 0, 5, 15, 10, 35, 10, 0, 10, 0, 0, 2.5, 3, null, 'LIT')],
  [['other.dance'], R(60, 35, 30, 45, 30, 65, 40, 5, 35, 12, 24, 3.5, 5, 7.8, 'LIT')],
  [['other.climbing'], R(35, 55, 80, 10, 85, 40, 70, 100, 40, 36, 72, 5, 7.5, 8, 'LIT')],
  [['other.skating'], R(60, 35, 40, 30, 15, 75, 45, 5, 30, 24, 48, 5, 7, 9, 'EDN_ENGINEERING')],
  [['other.golf'], R(30, 10, 25, 15, 45, 35, 40, 25, 10, 0, 12, 3.5, 4.8, 5.5, 'LIT')],
  [['other.gymnastics'], R(35, 55, 85, 55, 80, 65, 80, 60, 55, 36, 72, 3.8, 5.5, 8, 'EDN_ENGINEERING')],
  [['other.winter'], R(65, 45, 50, 35, 40, 80, 50, 20, 50, 24, 48, 5.3, 7, 12.5, 'EDN_ENGINEERING')],
  [['other.frisbee'], R(60, 45, 35, 55, 35, 70, 35, 10, 45, 24, 36, 4, 6, 8, 'EDN_ENGINEERING')],
  [['other.fencing'], R(50, 60, 55, 50, 55, 70, 50, 40, 40, 24, 48, 4, 6, 8, 'EDN_ENGINEERING')],
  [['other.baseball'], R(35, 40, 40, 35, 55, 50, 40, 35, 30, 12, 24, 3.5, 5, 6, 'LIT')],
  [['other.wheelchair'], R(70, 30, 40, 0, 85, 0, 40, 60, 15, 24, 48, 4, 6, 8, 'EDN_ENGINEERING')],
  [['other.equestrian'], R(30, 15, 30, 10, 30, 45, 60, 35, 20, 12, 24, 3, 5.5, 7.3, 'LIT')],
  // lazer/motor: carga baixa (fator 0,2 — D7); sem carga: fator 0
  [['other.motor'], R(25, 10, 15, 5, 30, 20, 30, 30, 5, 0, 12, 2.5, 3.5, 4.5, 'EDN_ENGINEERING', 0.2)],
  [['other.leisure'], R(20, 5, 10, 10, 20, 25, 15, 15, 5, 0, 12, 2, 3, 4, 'EDN_ENGINEERING', 0.2)],
  [['other.sedentary'], R(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.3, 1.5, null, 'EDN_ENGINEERING', 0)],
];

const PROFILES = new Map<ModalityId, SportProfile>();
for (const [ids, r] of TABLE) {
  for (const id of ids) {
    PROFILES.set(id, {
      id, version: PROFILE_VERSION, aerobic: r[0], anaerobic: r[1], neuromuscular: r[2], jointImpact: r[3],
      muscular: { upper: r[4], lower: r[5], core: r[6], grip: r[7] }, eccentric: r[8],
      recoveryBaseH: { min: r[9], max: r[10] }, metBase: { light: r[11], moderate: r[12], high: r[13] },
      loadFactor: r[15] ?? 1, source: r[14],
    });
  }
}

/**
 * Perfil da modalidade. `null` para `other.unknown` (sem fisiologia inventada) e para ids fora do catálogo.
 * `other.custom` herda da modalidade-mãe escolhida pelo atleta (`parentId`); sem mãe → null.
 */
export function getProfile(modalityId: ModalityId | null | undefined, parentId?: ModalityId | null): SportProfile | null {
  if (!modalityId || modalityId === 'other.unknown') return null;
  if (modalityId === 'other.custom') return parentId ? getProfile(parentId) : null;
  if (!getModality(modalityId)) return null;
  return PROFILES.get(modalityId) ?? null;
}

/** Modalidades do catálogo que têm perfil (para auditoria de cobertura). */
export function profiledModalities(): ModalityId[] { return [...PROFILES.keys()]; }

export type Intensity = 'low' | 'moderate' | 'high';

export interface SessionContext {
  sessionType?: string | null;  // technical|drilling|positional|sparring|rolling|bag|pads|class|competition|easy|interval|race|long|training|official|circuit|for_time|amrap|...
  rpe?: number | null;          // 1–10 informado pelo atleta
  hrPctMax?: number | null;     // FC média / FCmáx de referência × 100
  durationMin?: number | null;
  /** Funcional: formato e carga externa influenciam o multiplicador. */
  format?: string | null;
  hasExternalLoad?: boolean | null;
}

export interface SessionDemand {
  profile: SportProfile;
  aerobic: number; anaerobic: number; neuromuscular: number; jointImpact: number; eccentric: number;
  muscular: MuscularDemand;
  recoveryH: { min: number; max: number };
  intensity: Intensity;
  /** De onde veio a intensidade: medida (FC) > informada (RPE) > tipo de sessão > perfil médio. */
  intensitySource: 'hr' | 'rpe' | 'session_type' | 'profile';
  sessionTypeApplied: string | null;
  notes: string[];
}

interface Mult { an: number; nm: number; mus: number; rec: number }
const ONE: Mult = { an: 1, nm: 1, mus: 1, rec: 1 };

/** Tabela 06 §4 — multiplicadores por tipo de sessão (EDN_ENGINEERING, todos). */
function sessionMultiplier(modalityId: ModalityId, ctx: SessionContext): { mult: Mult; applied: string | null; defaultIntensity: Intensity | null } {
  const fam = familyOf(modalityId);
  const st = (ctx.sessionType ?? '').toLowerCase().trim();
  if (fam === 'combat') {
    if (['technical', 'class', 'drilling'].includes(st)) return { mult: { an: 0.5, nm: 0.7, mus: 0.7, rec: 0.6 }, applied: st, defaultIntensity: 'low' };
    if (['positional', 'pads', 'bag'].includes(st)) return { mult: { an: 0.8, nm: 0.9, mus: 0.9, rec: 0.85 }, applied: st, defaultIntensity: 'moderate' };
    if (['sparring', 'rolling'].includes(st)) return { mult: { an: 1.2, nm: 1.2, mus: 1.1, rec: 1.3 }, applied: st, defaultIntensity: 'high' };
    if (st === 'competition') return { mult: { an: 1.4, nm: 1.3, mus: 1.2, rec: 1.6 }, applied: st, defaultIntensity: 'high' };
  }
  if (fam === 'functional' || modalityId === 'cardio.hiit') {
    const fmt = (ctx.format ?? st).toLowerCase();
    const heavy = (ctx.rpe ?? 0) >= 8 || ctx.hasExternalLoad === true;
    if (fmt === 'circuit' && (ctx.rpe ?? 10) <= 5) return { mult: { an: 0.7, nm: 0.8, mus: 0.8, rec: 0.7 }, applied: 'circuit', defaultIntensity: 'low' };
    if ((fmt === 'for_time' || fmt === 'amrap') && heavy) return { mult: { an: 1.2, nm: 1.2, mus: 1.1, rec: 1.3 }, applied: fmt, defaultIntensity: 'high' };
    if (fmt) return { mult: ONE, applied: fmt, defaultIntensity: null };
  }
  if (modalityId === 'cardio.running' || modalityId === 'cardio.treadmill' || modalityId === 'cardio.trail') {
    if (st === 'easy') return { mult: { an: 0.5, nm: 0.8, mus: 1, rec: 0.8 }, applied: st, defaultIntensity: 'low' };
    if (st === 'interval' || st === 'race') return { mult: { an: 1.5, nm: 1.2, mus: 1, rec: 1.3 }, applied: st, defaultIntensity: 'high' };
    if (st === 'long') return { mult: { an: 0.8, nm: 1.1, mus: 1.1, rec: 1.3 }, applied: st, defaultIntensity: 'moderate' };
  }
  if (fam === 'team' || fam === 'racket') {
    if (st === 'official' || st === 'competition') return { mult: { an: 1.3, nm: 1, mus: 1, rec: 1.3 }, applied: st, defaultIntensity: 'high' };
    if (st === 'training' || st === 'friendly') return { mult: ONE, applied: st, defaultIntensity: 'moderate' };
  }
  return { mult: ONE, applied: null, defaultIntensity: null };
}

const clamp100 = (x: number) => Math.max(0, Math.min(100, Math.round(x)));

export function intensityFromHrPct(pct: number): Intensity { return pct >= 85 ? 'high' : pct >= 70 ? 'moderate' : 'low'; }
export function intensityFromRpe(rpe: number): Intensity { return rpe >= 8 ? 'high' : rpe >= 5 ? 'moderate' : 'low'; }

/**
 * Perfil × sessão. O que foi MEDIDO/INFORMADO manda: FC > RPE > tipo de sessão > perfil médio.
 * Quando o tipo de sessão diverge da FC (técnica a 88 % FCmáx), a intensidade medida prevalece e a divergência fica em `notes`.
 */
export function modulateBySession(profile: SportProfile, ctx: SessionContext = {}): SessionDemand {
  const { mult, applied, defaultIntensity } = sessionMultiplier(profile.id, ctx);
  const notes: string[] = [];
  let intensity: Intensity; let intensitySource: SessionDemand['intensitySource'];
  if (ctx.hrPctMax != null && Number.isFinite(ctx.hrPctMax) && ctx.hrPctMax > 0) { intensity = intensityFromHrPct(ctx.hrPctMax); intensitySource = 'hr'; }
  else if (ctx.rpe != null && Number.isFinite(ctx.rpe) && ctx.rpe > 0) { intensity = intensityFromRpe(ctx.rpe); intensitySource = 'rpe'; }
  else if (defaultIntensity) { intensity = defaultIntensity; intensitySource = 'session_type'; }
  else { intensity = 'moderate'; intensitySource = 'profile'; notes.push(applied ? `tipo de sessão "${applied}" sem intensidade medida` : 'sessionType ausente: perfil médio'); }
  if (defaultIntensity && intensitySource !== 'session_type' && defaultIntensity !== intensity) {
    notes.push(`marcada como "${applied}", mas a ${intensitySource === 'hr' ? 'FC' : 'RPE'} indica sessão ${intensity === 'high' ? 'intensa' : intensity === 'low' ? 'leve' : 'moderada'}`);
  }
  // Ajuste por intensidade medida/informada sobre o prior (±30 % na recuperação; anaeróbio segue a intensidade)
  const intAdj = intensity === 'high' ? 1.3 : intensity === 'low' ? 0.7 : 1;
  const anFromIntensity = intensitySource === 'hr' || intensitySource === 'rpe' ? (intensity === 'high' ? 1.25 : intensity === 'low' ? 0.6 : 1) : 1;
  const m = profile.muscular;
  return {
    profile,
    aerobic: clamp100(profile.aerobic),
    anaerobic: clamp100(profile.anaerobic * mult.an * anFromIntensity),
    neuromuscular: clamp100(profile.neuromuscular * mult.nm),
    jointImpact: clamp100(profile.jointImpact),
    eccentric: clamp100(profile.eccentric * (intensity === 'high' ? 1.15 : 1)),
    muscular: { upper: clamp100(m.upper * mult.mus), lower: clamp100(m.lower * mult.mus), core: clamp100(m.core * mult.mus), grip: clamp100(m.grip * mult.mus) },
    recoveryH: { min: Math.round(profile.recoveryBaseH.min * mult.rec * intAdj), max: Math.round(profile.recoveryBaseH.max * mult.rec * intAdj) },
    intensity, intensitySource, sessionTypeApplied: applied, notes,
  };
}

/** Interferência potencial com hipertrofia (06 §2): pernas = lower×aerobic; superiores/pegada = upper+grip. 0–100. */
export function interference(d: SessionDemand): { legs: number; upperGrip: number } {
  return { legs: clamp100((d.muscular.lower * d.aerobic) / 100), upperGrip: clamp100((d.muscular.upper + d.muscular.grip) / 2) };
}
