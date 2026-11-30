// src/lib/edn-methodology/types.ts
// ─────────────────────────────────────────────────────────────────────────────
// Coach EDN V9 — Base de Conhecimento Metodológico (Bloco 02).
//
// Camada centralizada e RASTREÁVEL de regras de treinamento. Cada regra declara
// sua ORIGEM e seu STATUS DE VERIFICAÇÃO. Regras cujos parâmetros numéricos NÃO
// foram confirmados nas fontes oficiais da Escola dos Naturais (EDN) são marcadas
// como 'pending_review' e origin 'engineering_heuristic' ou 'scientific_reference'
// — NUNCA como 'edn_course' sem fonte verificada. Determinístico, sem IA.
// ─────────────────────────────────────────────────────────────────────────────

export type VerificationStatus = 'verified' | 'partially_verified' | 'pending_review';

export type RuleOrigin =
  | 'edn_course'                // material oficial do curso (requer sourceId verificado)
  | 'official_public_content'   // conteúdo público oficial (YouTube/Instagram)
  | 'scientific_reference'      // literatura de fisiologia/treinamento
  | 'engineering_heuristic';    // heurística provisória do app (default conservador)

export type RuleCategory =
  | 'set_type' | 'rir_rpe' | 'rest' | 'progression' | 'volume'
  | 'fatigue' | 'exercise' | 'periodization' | 'safety' | 'cardio' | 'nutrition';

export interface MethodologyRule {
  id: string;
  version: string;
  category: RuleCategory;
  description: string;
  sourceId?: string;            // referência em source-registry.ts
  sourceLocator?: string;       // vídeo: URL+timestamp; doc: título/cap/página
  verificationStatus: VerificationStatus;
  origin: RuleOrigin;
  applicability: string[];      // ex.: ['beginner','compound'] | ['all']
  parameters: Record<string, number | string | boolean>;
  exceptions: string[];
}

export interface MethodologySource {
  id: string;
  kind: 'course' | 'video_channel' | 'social' | 'document' | 'scientific';
  title: string;
  url?: string;
  accessStatus: 'accessible' | 'auth_required' | 'not_scrapable' | 'not_provided';
  notes: string;
}

/** Resultado de uma validação metodológica de um parâmetro prescrito. */
export interface MethodologyCheck {
  ruleId: string;
  ok: boolean;
  status: VerificationStatus;
  message: string;
}
