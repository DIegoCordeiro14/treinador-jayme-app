// src/lib/edn/set-type-engine.ts
// Estímulo efetivo por tipo de série (Blocos 09/12). PURO.
// Classifica séries e conta apenas o ESTÍMULO EFETIVO (sem contar warm-up/feeder
// como efetivas; sem dupla contagem de Top+Back-off). Separa direto de indireto.
import { getRule } from '../edn-methodology/methodology-registry';

export type SetType = 'warmup' | 'feeder' | 'working' | 'top' | 'backoff' | 'corrective';

export interface CountedSet { setType: SetType; directMuscle: boolean }

export interface EffectiveStimulus {
  prescribedSets: number;
  preparatorySets: number;       // warmup + feeder
  effectiveDirectSets: number;   // working + top + backoff (direto)
  effectiveIndirectSets: number; // participação indireta (peso configurável, estimativa)
  notes: string[];
}

export function isEffectiveSetType(t: SetType): boolean {
  const r = getRule(`set.${t === 'warmup' ? 'warmup' : t === 'feeder' ? 'feeder' : t === 'top' ? 'top' : t === 'backoff' ? 'backoff' : t === 'corrective' ? 'corrective' : 'working'}`);
  return (r?.parameters.countsAsEffective as boolean) ?? (t === 'working' || t === 'top' || t === 'backoff');
}

export function computeEffectiveStimulus(sets: CountedSet[], indirectWeight = 0.5): EffectiveStimulus {
  const notes: string[] = [];
  let prep = 0, directEff = 0, indirectEff = 0;
  for (const s of sets) {
    const effective = isEffectiveSetType(s.setType);
    if (!effective) { prep++; continue; }
    if (s.directMuscle) directEff += 1;
    else indirectEff += indirectWeight; // participação indireta = estimativa, não medição
  }
  if (prep > 0) notes.push(`${prep} série(s) preparatória(s) (warm-up/feeder) não contam como estímulo efetivo.`);
  if (indirectEff > 0) notes.push(`Participação indireta estimada (peso ${indirectWeight}) — não é medição de hipertrofia.`);
  return {
    prescribedSets: sets.length, preparatorySets: prep,
    effectiveDirectSets: Math.round(directEff * 10) / 10,
    effectiveIndirectSets: Math.round(indirectEff * 10) / 10,
    notes,
  };
}
