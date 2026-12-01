'use client';

// Player único de demonstração de exercício (APEX V14 · M-08/M-09).
// - Toca DENTRO do app (nunca abre o YouTube no meio do treino).
// - Só carrega o vídeo depois do toque (capa estática antes): economiza dados e não compete com o timer.
// - Link que não é um vídeo específico (ex.: busca do YouTube) ou ausente → "demonstração em produção".
//   Nunca mostramos vídeo de outro exercício no lugar.
import { useState } from 'react';
import { Play, Film } from 'lucide-react';
import { cn } from '@/lib/utils';

export function youtubeVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

export function ExerciseMediaPlayer({ url, name, className, compact = false }: { url: string | null | undefined; name: string; className?: string; compact?: boolean }) {
  const id = youtubeVideoId(url);
  const [playing, setPlaying] = useState(false);

  if (!id) {
    return (
      <div className={cn('flex items-center gap-3 rounded-lg border border-dashed border-zinc-700 bg-zinc-900/60 p-3', className)} role="note">
        <Film className="h-5 w-5 shrink-0 text-zinc-500" aria-hidden="true" />
        <p className="text-xs text-zinc-400">Demonstração em vídeo em produção para este exercício. Siga as instruções em texto.</p>
      </div>
    );
  }

  return (
    <div className={cn('relative w-full overflow-hidden rounded-lg border border-zinc-800 bg-black', compact ? 'aspect-[16/8]' : 'aspect-video', className)}>
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`}
          title={`Demonstração: ${name}`}
          className="absolute inset-0 h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} aria-label={`Reproduzir demonstração: ${name}`} className="group absolute inset-0 h-full w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover opacity-80 transition-opacity group-hover:opacity-100" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-edn-primary text-edn-on-primary shadow-lg">
              <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
            </span>
          </span>
          <span className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-0.5 text-[11px] text-zinc-200">Toca aqui no app · usa dados móveis</span>
        </button>
      )}
    </div>
  );
}
