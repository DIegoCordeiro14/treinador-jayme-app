// src/lib/edn/training-safety-gate.ts
// Coach EDN V9 — Gate de Segurança Universal (Bloco 40). PURO.
// Ponto único chamado por TODA ação de treino (geração, importação, substituição,
// progressão, adição de série, mudança de tipo, cardio, especialização, ações do
// Coach). Hierarquia: segurança > restrições > recuperação > objetivo > preferências
// > performance. NÃO diagnostica; só aplica restrições CONFIRMADAS.
export interface ConfirmedCondition {
  region: string;                 // ombro, joelho, coluna...
  status: string;                 // recovering | rehab | cleared | partial | unknown
  restrictedMovements: string[];  // ex.: ['overhead','agachamento livre']
  confirmed: boolean;
}

export interface SafetyContext {
  conditions: ConfirmedCondition[];
  recurringDiscomfortRegions?: string[];
}

export interface ActionToGate {
  kind: 'exercise' | 'progression' | 'add_set' | 'set_type_change' | 'cardio' | 'specialization';
  movements?: string[];           // padrões/movimentos envolvidos
  bodyRegions?: string[];         // regiões exigidas
  intensityUp?: boolean;          // aumenta carga/esforço?
}

export type SafetyVerdict = 'allow' | 'adapt' | 'block';

export interface SafetyDecision {
  verdict: SafetyVerdict;
  reasonCodes: string[];
  blockedBy: string[];
  requiresAlternative: boolean;
}

const norm = (s: string) => s.toLowerCase().trim();

export function evaluateSafety(ctx: SafetyContext, action: ActionToGate): SafetyDecision {
  const reasons: string[] = [];
  const blockedBy: string[] = [];
  const active = (ctx.conditions ?? []).filter(c => c.confirmed && (c.status === 'recovering' || c.status === 'rehab' || c.status === 'partial'));

  const moves = (action.movements ?? []).map(norm);
  const regions = (action.bodyRegions ?? []).map(norm);

  for (const c of active) {
    const restricted = (c.restrictedMovements ?? []).map(norm);
    const hitMove = moves.some(m => restricted.some(r => m.includes(r) || r.includes(m)));
    const hitRegion = regions.some(rg => norm(c.region) === rg || rg.includes(norm(c.region)));
    if (hitMove) { blockedBy.push(`${c.region}:${c.status}`); reasons.push(`Movimento conflita com restrição confirmada (${c.region}).`); }
    else if (hitRegion && action.intensityUp) { blockedBy.push(`${c.region}:intensity`); reasons.push(`Aumento de intensidade sobre região em ${c.status} (${c.region}).`); }
  }

  // Desconforto recorrente na região → adaptar (não bloquear totalmente)
  const discomfortHit = (ctx.recurringDiscomfortRegions ?? []).map(norm).some(rg => regions.includes(rg));
  if (discomfortHit) reasons.push('Desconforto recorrente na região — preferir adaptação.');

  if (blockedBy.some(b => b.endsWith(':recovering') || b.endsWith(':rehab') || b.includes(':') && !b.endsWith(':intensity'))) {
    // conflito direto de movimento com condição ativa → bloqueia o exercício específico (há alternativa)
    const hardBlock = reasons.some(r => r.startsWith('Movimento conflita'));
    if (hardBlock) return { verdict: 'block', reasonCodes: reasons, blockedBy, requiresAlternative: true };
  }
  if (blockedBy.length > 0 || discomfortHit) return { verdict: 'adapt', reasonCodes: reasons, blockedBy, requiresAlternative: reasons.some(r=>r.startsWith('Movimento')) };
  return { verdict: 'allow', reasonCodes: ['Sem restrições confirmadas conflitantes.'], blockedBy: [], requiresAlternative: false };
}
