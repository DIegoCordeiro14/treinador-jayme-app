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
