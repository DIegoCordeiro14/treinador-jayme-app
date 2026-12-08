'use client';

// Fase 24 · wrapper que as telas importam (08 §3, 18 §2). Decide entre o componente atual e o player novo
// pelo contrato `pickDemo`: flag desligada, sem mídia aprovada, kill switch ou só poster com YouTube → igual a hoje.
// O player novo entra por import dinâmico: com a flag desligada não é carregado.
import dynamic from 'next/dynamic';
import { ExerciseMediaPlayer } from '@/components/workout/exercise-media-player';
import { EXERCISE_MOTION } from '@/lib/exercise-motion-flag';
import { pickDemo } from '@/lib/exercise-motion/pick-demo';
import type { ExerciseMediaAngle, ExerciseMotionMedia, MotionState, MotionVariant } from '@/types';
import { useExerciseMedia } from './use-exercise-media';

const ExerciseMotionPlayer = dynamic(() => import('./exercise-motion-player').then((m) => m.ExerciseMotionPlayer), { ssr: false });

export interface DemoExercise {
  id: string;
  name: string;
  youtube_url?: string | null;
  motion_disabled?: boolean | null;
  description?: string | null;
  tips?: string[] | null;
  common_errors?: string[] | null;
}

export interface ExerciseDemoProps {
  exercise: DemoExercise;
  /** Mídias aprovadas já carregadas pela tela (uma consulta por lista). Sem isso, o wrapper consulta sozinho. */
  media?: ExerciseMotionMedia[];
  variant?: MotionVariant;
  compact?: boolean;
  active?: boolean;
  priority?: 'current' | 'next' | 'idle';
  initialAngle?: ExerciseMediaAngle;
  contextNote?: string;
  autoplay?: boolean;
  /** `thumb`: toque abre detalhes. Sem mídia, `thumb` não renderiza nada (baseline intacto). */
  onOpen?: () => void;
  onStateChange?: (s: MotionState) => void;
  className?: string;
}

export function ExerciseDemo({ exercise, media, variant = 'full', compact, active, priority, initialAngle, contextNote, autoplay, onOpen, onStateChange, className }: ExerciseDemoProps) {
  // Só consulta quando a tela não trouxe a lista (e a flag estiver ligada — o hook já respeita isso).
  const own = useExerciseMedia(media === undefined && EXERCISE_MOTION ? exercise.id : null);
  const approved = media ?? own.media;
  const decision = pickDemo(exercise, approved, EXERCISE_MOTION);

  if (decision.kind === 'legacy') {
    if (variant === 'thumb') return null;
    return <ExerciseMediaPlayer url={exercise.youtube_url} name={exercise.name} compact={compact ?? variant === 'mini'} className={className} />;
  }

  return (
    <ExerciseMotionPlayer
      exerciseId={exercise.id}
      name={exercise.name}
      media={decision.media}
      staticOnly={decision.staticOnly}
      variant={variant}
      compact={compact}
      active={active}
      priority={priority}
      initialAngle={initialAngle}
      contextNote={contextNote}
      autoplay={autoplay}
      onOpen={onOpen}
      onStateChange={onStateChange}
      instructions={variant === 'full' ? { tips: exercise.tips ?? undefined, commonErrors: exercise.common_errors ?? undefined } : undefined}
      className={className}
    />
  );
}
