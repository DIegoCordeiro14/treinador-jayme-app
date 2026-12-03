// cardio-safety-planner.ts
// ─────────────────────────────────────────────────────────────────────────────
// Cardio OS §15 — Cardio Safety Planner.
//
// A partir das condições físicas ativas, classifica cada modalidade de cardio como
// restricted / caution / compatible e sugere a alternativa mais segura. NUNCA
// prescreve conduta clínica nem substitui médico. Puro/determinístico.
//
// APEX V14 (SF-02/SF-05/CA-01): deixou de ter lógica própria de região (regex PT).
// Agora DELEGA ao motor canônico `evaluateCardioSafety` (physical-condition-engine +
// condition-mapping), que entende o vocabulário real do banco (knee/shoulder,
// rehab/recovering) e trata reabilitação/recuperação como restritivo. Fonte única.
// ─────────────────────────────────────────────────────────────────────────────

import { evaluateCardioSafety } from './physical-condition-engine';
import { normalizeRegion, type PhysicalCondition, type ConditionStatus } from './condition-mapping';
import { getProfile } from '../sports/profiles';
import { getModality, labelOf } from '../sports/catalog';

export type SafetyLevel = 'restricted' | 'caution' | 'compatible';

export interface PhysicalConditionLite {
  bodyRegion: string;              // ex: knee, shoulder (banco) ou texto livre
  status: string;                  // rehab | recovering | injury | acute | cleared | partial...
  active: boolean;
  userConfirmed?: boolean;
}

export type CardioModalityKey = 'running' | 'walking' | 'cycling' | 'swimming' | 'elliptical' | 'rowing' | 'hiit' | 'stairs';

export interface CardioModalitySafety { modality: CardioModalityKey; level: SafetyLevel; reason: string; }

export interface CardioSafetyResult {
  modalities: CardioModalitySafety[];
  safestAlternatives: CardioModalityKey[];
  hasRestriction: boolean;
  disclaimer: string;
}

// Modalidade → termo em PT que o motor canônico reconhece por região.
const MODALITY_TERM: Record<CardioModalityKey, string> = {
  running: 'corrida', walking: 'caminhada', cycling: 'bicicleta',
  swimming: 'natação', elliptical: 'elíptico', rowing: 'remo',
  hiit: 'hiit', stairs: 'escada',
};

/** Normaliza o status livre do banco para o enum ConditionStatus do motor. */
function normalizeStatus(raw: string | null | undefined): ConditionStatus {
  const s = (raw ?? '').toLowerCase();
  if (/reabil|rehab/.test(s)) return 'rehab';
  if (/recover|recupera/.test(s)) return 'recovering';
  if (/cleared|liberad|alta/.test(s)) return 'cleared';
  if (/partial|parcial/.test(s)) return 'partial';
  // injury | acute | agudo | fratura | entorse | lesão → restritivo (tratado como recovering)
  if (/injur|lesa|lesã|acute|agud|fratura|entorse/.test(s)) return 'recovering';
  return 'unknown';
}

function toCanonical(c: PhysicalConditionLite): PhysicalCondition {
  return {
    conditionType: 'other',
    bodyRegion: normalizeRegion(c.bodyRegion),
    side: 'na',
    status: normalizeStatus(c.status),
    userConfirmed: c.userConfirmed ?? true,
  };
}

export function planCardioSafety(conditions: PhysicalConditionLite[]): CardioSafetyResult {
  const active = (conditions ?? []).filter((c) => c.active).map(toCanonical);

  const modalities: CardioModalitySafety[] = (Object.keys(MODALITY_TERM) as CardioModalityKey[]).map((m) => {
    const r = evaluateCardioSafety(MODALITY_TERM[m], active);
    const level: SafetyLevel = r.status === 'restricted' ? 'restricted' : r.status === 'caution' ? 'caution' : 'compatible';
    const reason = r.reasons[0] ?? 'Sem conflito com as condições ativas.';
    return { modality: m, level, reason };
  });

  const safestAlternatives = modalities.filter((m) => m.level === 'compatible').map((m) => m.modality);
  const hasRestriction = modalities.some((m) => m.level !== 'compatible');
  return {
    modalities, safestAlternatives, hasRestriction,
    disclaimer: 'Sugestão de adaptação, não orientação clínica. Consulte um profissional de saúde antes de retomar.',
  };
}

// ─── Fase 2 (docs/multisport-intelligence/12 §2.6) — segurança para QUALQUER modalidade do catálogo ──────
// Usa as dimensões do perfil sp-1 (impacto articular, pegada, superiores) × região da condição confirmada.
// Nunca prescreve conduta clínica: classifica e explica. O planCardioSafety das 8 modalidades continua igual.

export interface ActivitySafety { modalityId: string; label: string; level: SafetyLevel; reason: string }

const IMPACT_REGIONS = new Set(['knee', 'ankle', 'foot', 'hip']);
const GRIP_REGIONS = new Set(['wrist', 'elbow']);
const UPPER_REGIONS = new Set(['shoulder', 'elbow']);
const SPINE = 'spine';

export function planActivitySafety(conditions: PhysicalConditionLite[], modalityIds: string[]): ActivitySafety[] {
  const active = (conditions ?? []).filter((c) => c.active && (c.userConfirmed ?? true)).map(toCanonical);
  const out: ActivitySafety[] = [];
  for (const mid of [...new Set(modalityIds)]) {
    if (!getModality(mid)) continue;
    const p = getProfile(mid);
    if (!p) { out.push({ modalityId: mid, label: labelOf(mid), level: 'compatible', reason: 'Sem perfil fisiológico — nada a avaliar.' }); continue; }
    let level: SafetyLevel = 'compatible'; const reasons: string[] = [];
    const bump = (to: SafetyLevel, why: string) => { if (to === 'restricted' || (to === 'caution' && level === 'compatible')) level = to; reasons.push(why); };
    for (const c of active) {
      const restrictive = c.status === 'rehab' || c.status === 'recovering';
      if (IMPACT_REGIONS.has(c.bodyRegion) && p.jointImpact >= 40) bump(restrictive && p.jointImpact >= 60 ? 'restricted' : 'caution', `impacto articular ${p.jointImpact}/100 com condição em ${c.bodyRegion} (${c.status})`);
      if (GRIP_REGIONS.has(c.bodyRegion) && p.muscular.grip >= 60) bump(restrictive && p.muscular.grip >= 85 ? 'restricted' : 'caution', `pegada ${p.muscular.grip}/100 com condição em ${c.bodyRegion} (${c.status})`);
      if (UPPER_REGIONS.has(c.bodyRegion) && p.muscular.upper >= 60) bump('caution', `demanda de superiores ${p.muscular.upper}/100 com condição em ${c.bodyRegion}`);
      if (c.bodyRegion === SPINE && (p.eccentric >= 55 || p.jointImpact >= 60)) bump(restrictive ? 'caution' : 'compatible', `carga excêntrica/impacto com condição de coluna (${c.status})`);
    }
    out.push({ modalityId: mid, label: labelOf(mid), level, reason: reasons[0] ?? 'Sem conflito com as condições ativas.' });
  }
  return out;
}
