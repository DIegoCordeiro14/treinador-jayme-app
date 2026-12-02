// src/lib/edn/movement-taxonomy.ts
// ─────────────────────────────────────────────────────────────────────────────
// SF-02c — taxonomia de PADRÕES DE MOVIMENTO. PURO.
//
// A restrição vinha de laudo em texto livre ("evitar impacto", "sem agachamento
// profundo", "não elevar acima da cabeça") e era comparada token a token com o
// NOME do exercício. Resultado: "agachamento profundo" barrava "Agachamento
// livre" por sorte (a palavra se repete), mas "impacto" não barrava nada —
// "Corrida na esteira" e "Pular corda" passavam, que é exatamente o que a
// orientação queria impedir.
//
// Aqui a frase do laudo é traduzida para um PADRÃO, e o padrão sabe quais
// exercícios e quais modalidades de cardio o exigem. Conservador por desenho:
// na dúvida o padrão não casa, e quem casa só reforça o que o motor de condição
// já decidiria pela região.
// ─────────────────────────────────────────────────────────────────────────────

export interface MovementPattern {
  id: string;
  label: string;
  /** Como o laudo/atleta escreve a restrição. */
  phrases: string[];
  /** Palavras que identificam o padrão no NOME do exercício. */
  exerciseKeywords: string[];
  /** Modalidades de cardio que exigem o padrão. */
  cardioKeywords: string[];
}

const norm = (s: string): string =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export const MOVEMENT_PATTERNS: MovementPattern[] = [
  {
    id: 'impact',
    label: 'Impacto',
    phrases: ['impacto', 'alto impacto', 'sem impacto', 'evitar impacto', 'salto', 'saltos', 'pliometria', 'pliometrico', 'corrida'],
    exerciseKeywords: ['salto', 'saltos', 'pular', 'pulo', 'box jump', 'jump', 'pliometr', 'burpee', 'corrida', 'sprint', 'tuck'],
    cardioKeywords: ['corrida', 'correr', 'running', 'run', 'esteira', 'treadmill', 'hiit', 'corda', 'jump', 'salto', 'escada', 'stairs', 'trote'],
  },
  {
    id: 'deep_knee_flexion',
    label: 'Flexão profunda de joelho',
    phrases: ['agachamento profundo', 'flexao profunda de joelho', 'joelho acima de 90', 'agachamento completo', 'agachamento'],
    exerciseKeywords: ['agachamento', 'squat', 'hack', 'leg press', 'afundo', 'avanco', 'passada', 'lunge', 'bulgaro', 'sissy', 'pistol'],
    cardioKeywords: ['escada', 'stairs', 'subida', 'spinning'],
  },
  {
    id: 'knee_extension',
    label: 'Extensão de joelho com carga',
    phrases: ['extensao de joelho', 'cadeira extensora', 'extensao de perna'],
    exerciseKeywords: ['extensora', 'extensao de joelho', 'leg extension'],
    cardioKeywords: [],
  },
  {
    id: 'axial_load',
    label: 'Carga axial na coluna',
    phrases: ['carga axial', 'sobrecarga axial', 'peso nas costas', 'compressao da coluna', 'evitar carga na coluna'],
    exerciseKeywords: ['agachamento', 'squat', 'terra', 'deadlift', 'desenvolvimento', 'good morning', 'stiff', 'agachamento frontal'],
    cardioKeywords: ['corrida', 'escada', 'stairs'],
  },
  {
    id: 'spinal_flexion',
    label: 'Flexão de tronco',
    phrases: ['flexao de tronco', 'flexao de coluna', 'abdominal', 'curvar a coluna', 'flexao lombar'],
    exerciseKeywords: ['abdominal', 'crunch', 'sit up', 'flexao de tronco', 'canivete', 'remador'],
    cardioKeywords: ['remo', 'rowing'],
  },
  {
    id: 'overhead',
    label: 'Elevação acima da cabeça',
    phrases: ['acima da cabeca', 'overhead', 'elevacao acima da cabeca', 'desenvolvimento', 'abducao acima de 90'],
    exerciseKeywords: ['desenvolvimento', 'overhead', 'militar', 'elevacao lateral', 'arnold', 'push press', 'snatch', 'pullover'],
    cardioKeywords: ['natacao', 'swim', 'remo', 'rowing'],
  },
  {
    id: 'shoulder_rotation',
    label: 'Rotação de ombro',
    phrases: ['rotacao de ombro', 'rotacao externa', 'rotacao interna', 'manguito'],
    exerciseKeywords: ['rotacao', 'rotador', 'manguito', 'face pull', 'crucifixo'],
    cardioKeywords: ['natacao', 'swim'],
  },
  {
    id: 'hip_flexion',
    label: 'Flexão de quadril com carga',
    phrases: ['flexao de quadril', 'elevacao de pernas', 'dobrar o quadril'],
    exerciseKeywords: ['elevacao de pernas', 'flexao de quadril', 'leg raise', 'stiff', 'terra romeno'],
    cardioKeywords: ['bicicleta', 'cycling', 'spinning'],
  },
  {
    id: 'wrist_load',
    label: 'Apoio/carga no punho',
    phrases: ['apoio no punho', 'carga no punho', 'extensao de punho', 'flexao de punho'],
    exerciseKeywords: ['flexao de braco', 'push up', 'paralela', 'punho', 'rosca inversa', 'prancha'],
    cardioKeywords: [],
  },
  {
    id: 'rotation_trunk',
    label: 'Rotação de tronco',
    phrases: ['rotacao de tronco', 'torcao', 'torcao da coluna', 'giro de tronco'],
    exerciseKeywords: ['rotacao', 'russian twist', 'torcao', 'wood chop', 'lenhador'],
    cardioKeywords: [],
  },
];

/** Padrões que a frase do laudo descreve (vazio = frase não reconhecida). */
export function patternsFromFreeText(text: string | null | undefined): MovementPattern[] {
  const t = norm(String(text ?? ''));
  if (!t) return [];
  const out: MovementPattern[] = [];
  for (const p of MOVEMENT_PATTERNS) {
    if (p.phrases.some((ph) => t.includes(norm(ph)))) out.push(p);
  }
  return out;
}

/** O exercício exige este padrão? Devolve a palavra que casou, ou null. */
export function exerciseMatchesPattern(exerciseName: string, p: MovementPattern): string | null {
  const n = norm(exerciseName);
  for (const k of p.exerciseKeywords) if (n.includes(norm(k))) return k;
  return null;
}

/** A modalidade de cardio exige este padrão? */
export function cardioMatchesPattern(cardioType: string, p: MovementPattern): string | null {
  const n = norm(cardioType);
  for (const k of p.cardioKeywords) if (n.includes(norm(k))) return k;
  return null;
}

export interface TaxonomyMatch { pattern: MovementPattern; phrase: string; keyword: string }

/** Primeiro padrão restrito que o EXERCÍCIO exige, a partir das frases do laudo. */
export function matchRestrictedExercise(exerciseName: string, restrictedMovements: (string | null | undefined)[] | null | undefined): TaxonomyMatch | null {
  for (const phrase of restrictedMovements ?? []) {
    for (const pattern of patternsFromFreeText(phrase)) {
      const keyword = exerciseMatchesPattern(exerciseName, pattern);
      if (keyword) return { pattern, phrase: String(phrase), keyword };
    }
  }
  return null;
}

/** Primeiro padrão restrito que a MODALIDADE de cardio exige. */
export function matchRestrictedCardio(cardioType: string, restrictedMovements: (string | null | undefined)[] | null | undefined): TaxonomyMatch | null {
  for (const phrase of restrictedMovements ?? []) {
    for (const pattern of patternsFromFreeText(phrase)) {
      const keyword = cardioMatchesPattern(cardioType, pattern);
      if (keyword) return { pattern, phrase: String(phrase), keyword };
    }
  }
  return null;
}
