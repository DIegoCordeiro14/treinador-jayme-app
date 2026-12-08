'use client';

// Fase 24 · folha "Ver demonstração" (08 §5): abre o player `full` sobre a tela sem interromper nada
// (timer de descanso, chat do Coach, histórico). Reutiliza a BottomSheet do DS (volta do Android fecha).
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ExerciseDemo, type DemoExercise } from './exercise-demo';
import type { ExerciseMotionMedia } from '@/types';

export function ExerciseDemoSheet({ open, onOpenChange, exercise, media, contextNote }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercise: DemoExercise | null;
  media?: ExerciseMotionMedia[];
  contextNote?: string;
}) {
  return (
    <BottomSheet open={open && !!exercise} onOpenChange={onOpenChange} title={exercise ? `Demonstração: ${exercise.name}` : 'Demonstração'} size="lg">
      {exercise ? <ExerciseDemo exercise={exercise} media={media} variant="full" contextNote={contextNote} autoplay={open} /> : null}
    </BottomSheet>
  );
}
