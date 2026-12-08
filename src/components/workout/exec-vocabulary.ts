/**
 * Vocabulário natural da execução (UX Evolution · Onda 3 · T-08/T-13, glossário do 12 §7).
 * Só texto: os motores continuam falando a língua deles; aqui traduzimos o que o atleta lê.
 */
import type { UiSetType } from '@/lib/edn/set-types';

export const SET_TYPE_NATURAL: Record<UiSetType, string> = {
  aquecimento: 'Aquecimento',
  feeder: 'Série de aproximação',
  top: 'Série principal',
  working: 'Série de trabalho',
  backoff: 'Série de redução',
  corrective: 'Corretiva',
};

/** Rótulos curtos para caixas estreitas (tabela de séries). */
export const SET_TYPE_SHORT: Record<UiSetType, string> = {
  aquecimento: 'Aquec.',
  feeder: 'Aprox.',
  top: 'Principal',
  working: 'Trabalho',
  backoff: 'Redução',
  corrective: 'Corretiva',
};

export const TECHNIQUE_NATURAL: Record<string, { label: string; hint: string }> = {
  rest_pause: { label: 'Rest-pause', hint: 'pausa curta e continua a mesma série' },
  drop_set: { label: 'Drop set', hint: 'reduz a carga e continua sem descansar' },
};

/** Estratégia do motor de carga → frase do glossário (só rótulo; a decisão não muda). */
export function naturalStrategy(label: string | null | undefined): string {
  if (!label) return '';
  const l = label.toLowerCase();
  if (l.includes('deload')) return 'Semana de recuperação';
  if (l.includes('dupla progress')) return 'Aumentar a carga';
  if (l.includes('por repeti')) return 'Aumentar as repetições';
  if (l.includes('consolida')) return 'Manter e firmar';
  if (l.includes('redução') || l.includes('reducao')) return 'Reduzir a carga';
  return label;
}

/** Texto livre do motor com os termos técnicos trocados pela forma natural. */
export function naturalize(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\btop[- ]?sets?\b/gi, 'série principal')
    .replace(/\bworking[- ]?sets?\b/gi, 'série de trabalho')
    .replace(/\bback-?off(?: sets?)?\b/gi, 'série de redução')
    .replace(/\bfeeder(?: sets?)?\b/gi, 'série de aproximação')
    .replace(/\bdeload estratégico\b/gi, 'semana de recuperação')
    .replace(/\bdeload\b/gi, 'semana de recuperação')
    .replace(/\bMRV\b/g, 'limite de volume que você recupera')
    .replace(/\bPR\b/g, 'recorde pessoal');
}

/** "parar com 2 repetições sobrando" — leitura natural do RIR planejado. */
export function rirPhrase(rir: number | string | null | undefined): string {
  const n = typeof rir === 'string' ? parseInt(rir, 10) : rir;
  if (n == null || !Number.isFinite(n)) return '';
  if (n === 0) return 'ir até a falha';
  if (n === 1) return 'parar com 1 repetição sobrando';
  return `parar com ${n} repetições sobrando`;
}

export interface AdaptiveLike {
  intensity: 'push' | 'normal' | 'reduce' | 'deload' | 'rest';
  workingVolumePct: number;
  targetRirMin: number;
  allowPr: boolean;
  loadDeltaPct: number;
  drivers: string[];
  explanation: string;
}

/**
 * Chips "Working −20% · RIR ≥ 3 · Carga −10%" → uma frase:
 * "Hoje: 20 % menos séries de trabalho, carga 10 % menor e parar com 3 repetições sobrando, porque seu sono foi curto."
 */
export function adaptiveSentence(s: AdaptiveLike): string {
  const parts: string[] = [];
  if (s.workingVolumePct < 100) parts.push(`${100 - s.workingVolumePct} % menos séries de trabalho`);
  if (s.loadDeltaPct < 0) parts.push(`carga ${Math.abs(s.loadDeltaPct)} % menor`);
  if (s.targetRirMin > 0) parts.push(rirPhrase(s.targetRirMin));
  if (!parts.length) return s.intensity === 'push' ? 'Hoje vale treinar forte.' : 'Hoje o treino segue como está no plano.';
  const body = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
  const why = s.drivers?.length ? `, porque ${s.drivers.slice(0, 2).map(d => d.toLowerCase()).join(' e ')}` : '';
  return `Hoje: ${body}${why}.`;
}

/** Prontidão N/100 → frase (número fica no nível 2). */
export function readinessPhrase(score: number): string {
  if (score >= 85) return 'Você está pronto para treinar forte';
  if (score >= 70) return 'Você está bem para treinar';
  if (score >= 55) return 'Hoje vale pegar um pouco mais leve';
  if (score >= 40) return 'Hoje vale pegar mais leve';
  return 'Hoje o corpo pede descanso';
}
