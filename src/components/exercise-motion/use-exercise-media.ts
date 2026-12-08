'use client';

// Fase 24 · hook de dados do Exercise Motion Engine (08 §3.5, 17 §3).
// UMA consulta por tela (lista de ids), nunca uma por card. Com a flag desligada a query não dispara
// (`enabled: false`) e nada chega à rede. Linhas inválidas são descartadas antes de chegar ao player.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { EXERCISE_MOTION } from '@/lib/exercise-motion-flag';
import { groupMediaByExercise } from '@/lib/exercise-motion/media-metadata';
import type { ExerciseMediaRow, ExerciseMotionMedia } from '@/types';

const STALE_MS = 24 * 60 * 60 * 1000;
const GC_MS = 7 * 24 * 60 * 60 * 1000;

export type MediaMap = Map<string, ExerciseMotionMedia[]>;
const EMPTY: MediaMap = new Map();

async function fetchApproved(ids: string[]): Promise<ExerciseMediaRow[]> {
  if (!ids.length) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from('exercise_media_approved')
    .select('media_id,exercise_id,media_type,camera_angle,media_url,thumbnail_url,poster_url,duration_ms,file_size,resolution_w,resolution_h,fps,mime_type,primary_muscles,secondary_muscles,alt_text,source,license,attribution,attribution_required,offline_allowed,version,checksum,updated_at')
    .in('exercise_id', ids);
  // View ainda não criada (PROPOSAL não aplicada) ou qualquer erro: o app segue no fallback, sem lançar.
  if (error) return [];
  return (data ?? []) as ExerciseMediaRow[];
}

/**
 * Mídias aprovadas para um conjunto de exercícios. Devolve um Map vazio (nunca undefined) enquanto carrega,
 * com a flag desligada ou em erro — o wrapper trata Map vazio como "sem mídia" e cai no componente atual.
 */
export function useExerciseMediaMap(exerciseIds: Array<string | null | undefined>): { map: MediaMap; isLoading: boolean } {
  const ids = useMemo(() => Array.from(new Set(exerciseIds.filter((x): x is string => !!x))).sort(), [exerciseIds]);
  const q = useQuery({
    queryKey: ['exercise-media', ids],
    queryFn: () => fetchApproved(ids),
    enabled: EXERCISE_MOTION && ids.length > 0,
    staleTime: STALE_MS,
    gcTime: GC_MS,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const map = useMemo(() => (q.data ? groupMediaByExercise(q.data).byExercise : EMPTY), [q.data]);
  return { map, isLoading: EXERCISE_MOTION && q.isLoading };
}

/** Atalho para um exercício só. */
export function useExerciseMedia(exerciseId: string | null | undefined): { media: ExerciseMotionMedia[]; isLoading: boolean } {
  const { map, isLoading } = useExerciseMediaMap([exerciseId]);
  return { media: (exerciseId && map.get(exerciseId)) || [], isLoading };
}
