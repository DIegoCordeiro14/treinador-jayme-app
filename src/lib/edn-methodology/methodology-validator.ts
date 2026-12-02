// Validador metodológico (Bloco 03/54). Puro. Verifica se uma prescrição respeita
// as regras conhecidas; devolve checagens rastreáveis (com status de verificação).
import type { MethodologyCheck } from './types';
import { getRule } from './methodology-registry';

export interface PrescriptionToValidate {
  setType: 'warmup' | 'feeder' | 'working' | 'top' | 'backoff' | 'corrective';
  countsAsEffective: boolean;
  targetRir: number | null;
  experience: 'beginner' | 'intermediate' | 'advanced' | null;
  isCompound: boolean;
  restSeconds: number | null;
}

export function validatePrescription(p: PrescriptionToValidate): MethodologyCheck[] {
  const out: MethodologyCheck[] = [];
  const add = (ruleId: string, ok: boolean, message: string) => {
    const r = getRule(ruleId);
    out.push({ ruleId, ok, status: r?.verificationStatus ?? 'pending_review', message });
  };

  // Warm-up/Feeder não podem contar como efetivas
  if ((p.setType === 'warmup' || p.setType === 'feeder') && p.countsAsEffective) {
    add(p.setType === 'warmup' ? 'set.warmup' : 'set.feeder', false, `${p.setType} não deve contabilizar como série efetiva de hipertrofia.`);
  } else if (p.setType === 'warmup' || p.setType === 'feeder') {
    add(p.setType === 'warmup' ? 'set.warmup' : 'set.feeder', true, 'Série preparatória tratada corretamente (não efetiva).');
  }

  // Iniciante não próximo da falha em composto
  if (p.experience === 'beginner' && p.isCompound && p.targetRir != null && p.targetRir < 3) {
    add('rir.beginner_safety', false, 'Iniciante em exercício complexo não deve receber RIR alvo < 3.');
  }
  // RIR 0 universal — TR-18: o booleano estava invertido (ok:true), então a
  // checagem NUNCA reprovava: prescrever falha em série de trabalho passava com
  // a mensagem "revisar" e nenhum efeito.
  if (p.targetRir === 0 && p.setType !== 'top') {
    add('rir.no_universal_failure', false, 'RIR 0 (falha) não é meta universal: fora do top set, prescreva reserva de repetições.');
  }
  // Warm-up nunca à falha
  if (p.setType === 'warmup' && p.targetRir != null && p.targetRir < 3) {
    add('set.warmup', false, 'Warm-up não deve ser prescrito próximo da falha.');
  }
  return out;
}

export function allPass(checks: MethodologyCheck[]): boolean { return checks.every(c => c.ok); }
