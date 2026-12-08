'use client';

/**
 * Auto-Progression Banner — V4.0 Module 4
 * Detecta exercícios com carga estagnada e sugere progressão linear.
 * Exibido na página do plano de treino.
 */

import { useState, useEffect, useMemo } from 'react';
import { TrendingUp, ChevronRight, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface StagnantExercise {
  exerciseId: string;
  exerciseName: string;
  currentTopSetKg: number;
  suggestedKg: number;
  weeksSinceLastPR: number;
}

interface AutoProgressionBannerProps {
  planId: string;
}

export function AutoProgressionBanner({ planId }: AutoProgressionBannerProps) {
  const supabase = useMemo(() => createClient(), []);
  const [exercises, setExercises] = useState<StagnantExercise[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    async function detect() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const since14d = new Date(Date.now() - 14 * 86400000).toISOString();

      // Get all exercises in active plan's workout days
      const { data: planExercises } = await supabase
        .from('workout_exercises')
        .select('id, exercise_id, exercises(name), workout_days!inner(plan_id)')
        .eq('workout_days.plan_id', planId);

      if (!planExercises?.length) { setLoaded(true); return; }

      // For each exercise, check if there's been a PR in last 14 days
      const results: StagnantExercise[] = [];

      for (const pe of planExercises.slice(0, 8)) {
        const exId = pe.exercise_id;
        const exName = (pe.exercises as any)?.name ?? 'Exercício';

        const { data: recentSets } = await supabase
          .from('progressions')
          .select('weight_kg, recorded_at')
          .eq('user_id', user.id)
          .eq('exercise_id', exId)
          .eq('set_type', 'topset')
          .order('recorded_at', { ascending: false })
          .limit(10);

        if (!recentSets || recentSets.length < 3) continue;

        const recent14d = recentSets.filter(s => s.recorded_at >= since14d);
        const older = recentSets.filter(s => s.recorded_at < since14d);

        if (!recent14d.length || !older.length) continue;

        const currentTop = Math.max(...recent14d.map(s => s.weight_kg));
        const previousTop = Math.max(...older.map(s => s.weight_kg));

        // Stagnant if no improvement (< 2.5kg gain)
        if (currentTop - previousTop < 2.5) {
          const increment = currentTop <= 20 ? 1.25 : currentTop <= 60 ? 2.5 : 5;
          const weeksSince = Math.round(
            (Date.now() - new Date(recentSets[recentSets.length - 1].recorded_at).getTime()) /
            (7 * 86400000)
          );
          results.push({
            exerciseId: exId,
            exerciseName: exName,
            currentTopSetKg: currentTop,
            suggestedKg: currentTop + increment,
            weeksSinceLastPR: weeksSince,
          });
        }
      }

      setExercises(results.slice(0, 4));
      setLoaded(true);
    }
    detect();
  }, [planId, supabase]);

  const visible = exercises.filter(e => !dismissed.has(e.exerciseId));
  if (!loaded || visible.length === 0) return null;

  // QW-09: antes dizia "Meta atualizada" sem gravar nada. Agora guarda a sugestão
  // no aparelho e a execução a mostra como carga sugerida quando o motor não tem
  // sugestão própria. Nenhuma escrita no plano (isso exige aprovação — Onda 3).
  function applyProgression(ex: StagnantExercise) {
    setApplying(prev => new Set(prev).add(ex.exerciseId));
    try {
      window.localStorage.setItem(
        `edn_progression_hint_${ex.exerciseId}`,
        JSON.stringify({ kg: ex.suggestedKg, from: ex.currentTopSetKg, savedAt: new Date().toISOString() }),
      );
      toast.success(`Sugestão guardada: ${ex.suggestedKg} kg aparece como carga sugerida no próximo treino de ${ex.exerciseName}.`);
      setDismissed(prev => new Set(prev).add(ex.exerciseId));
    } catch {
      toast.error('Não deu para guardar a sugestão neste aparelho.');
    } finally {
      setApplying(prev => { const s = new Set(prev); s.delete(ex.exerciseId); return s; });
    }
  }

  return (
    <div className="rounded-xl border border-edn-primary/20 bg-edn-primary/5 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <TrendingUp className="h-4 w-4 text-edn-primary" />
        <p className="text-sm font-semibold text-zinc-100">Hora de aumentar a carga</p>
        <span className="ml-auto text-xs text-zinc-500 bg-zinc-800 px-1.5 py-0.5 rounded-full">
          Coach EDN
        </span>
      </div>
      <p className="text-xs text-zinc-400">
        {visible.length} exercício{visible.length > 1 ? 's' : ''} com a mesma carga há mais de 2 semanas. Sugestão: subir um degrau na próxima vez.
      </p>
      <div className="space-y-2">
        {visible.map(ex => (
          <div key={ex.exerciseId} className="flex items-center justify-between rounded-lg bg-zinc-900 border border-zinc-800 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-zinc-100 truncate">{ex.exerciseName}</p>
              <p className="text-xs text-zinc-500 mt-0.5">
                Série principal hoje: <span className="text-zinc-300">{ex.currentTopSetKg} kg</span>
                {' → sugerido '}
                <span className="text-edn-success font-semibold">{ex.suggestedKg} kg</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 ml-3">
              <Button
                size="sm"
                className="min-h-[44px] text-xs gap-1 px-3"
                onClick={() => applyProgression(ex)}
                disabled={applying.has(ex.exerciseId)}
              >
                <Check className="h-3 w-3" />
                Usar na próxima execução
              </Button>
              <button
                aria-label={`Dispensar sugestão de ${ex.exerciseName}`}
                title="Dispensar"
                onClick={() => setDismissed(prev => new Set(prev).add(ex.exerciseId))}
                className="h-11 w-11 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
