'use client';

// Fase 24 · ExerciseMotionPlayer (docs/exercise-motion/08 §3). Uma máquina de estados, três variantes.
// Garantias: nunca lança (boundary próprio devolve o poster); nunca toca timer, séries, GPS, sync ou fila offline;
// falha = estado visual; sem mídia aprovada o wrapper nem monta este componente.
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pause, Play, Maximize2, Minimize2, Gauge, CloudOff, RotateCcw, ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ExerciseMediaAngle, ExerciseMediaType, ExerciseMotionMedia, MotionState, MotionVariant } from '@/types';
import { ANGLE_LABELS, LS_RATE_KEY, MOTION_CACHE_NAME } from '@/lib/exercise-motion/constants';
import { availableAngles, pickAngle, pickFormat } from '@/lib/exercise-motion/media-select';
import { readMotionEnv, shouldAutoplay } from '@/lib/exercise-motion/reduced-motion';
import { getMotionCacheManager } from '@/lib/exercise-motion/motion-cache';
import { ExerciseMuscles } from './exercise-muscles';

export interface ExerciseMotionPlayerProps {
  exerciseId: string;
  name: string;
  media: ExerciseMotionMedia[];
  variant?: MotionVariant;
  autoplay?: boolean;
  loop?: boolean;
  initialAngle?: ExerciseMediaAngle;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  instructions?: { steps?: string[]; tips?: string[]; commonErrors?: string[] };
  contextNote?: string;
  active?: boolean;
  priority?: 'current' | 'next' | 'idle';
  /** Só `poster` aprovado: mostra imagem com rótulo "Imagem estática" (nunca finge animação). */
  staticOnly?: boolean;
  /** Execução mobile: 16:8 em vez de 16:9. */
  compact?: boolean;
  onStateChange?: (s: MotionState) => void;
  /** Toque na variante `thumb` (abrir detalhes). */
  onOpen?: () => void;
  className?: string;
}

const LOAD_TIMEOUT_MS = 6000;
const STALL_TIMEOUT_MS = 4000;

function readRate(): 0.5 | 1 {
  try { return window.localStorage.getItem(LS_RATE_KEY) === '0.5' ? 0.5 : 1; } catch { return 1; }
}
function writeRate(r: 0.5 | 1) { try { window.localStorage.setItem(LS_RATE_KEY, String(r)); } catch { /* ignore */ } }

function canPlay(mime: string): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const v = document.createElement('video');
    const codec = mime === 'video/mp4' ? 'video/mp4; codecs="avc1.64001E"' : 'video/webm; codecs="vp9"';
    return v.canPlayType(codec) !== '';
  } catch { return true; }
}

async function isCached(url: string): Promise<boolean> {
  try {
    const mgr = getMotionCacheManager();
    if (mgr) return await mgr.has(url);
    if (typeof caches === 'undefined') return false;
    const c = await caches.open(MOTION_CACHE_NAME);
    return !!(await c.match(url, { ignoreVary: true, ignoreSearch: true }));
  } catch { return false; }
}

/** Marca uso para o LRU do cache offline (10 §3). Nunca lança. */
function touchCache(url: string) {
  try { void getMotionCacheManager()?.touch(url); } catch { /* ignore */ }
}

/** Imagem com rótulo obrigatório quando não é animação (08 §2.1, 10 §6). */
function Poster({ src, alt, label, icon, children, className }: { src: string | null; alt: string; label?: string; icon?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('relative h-full w-full bg-zinc-900', className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} decoding="async" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-zinc-600"><ImageOff className="h-8 w-8" aria-hidden="true" /></div>
      )}
      {label ? (
        <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/70 px-2 py-0.5 text-[11px] text-zinc-200">
          {icon}{label}
        </span>
      ) : null}
      {children}
    </div>
  );
}

class MotionBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { /* nunca propaga: o player é periférico à sessão */ }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function ExerciseMotionPlayer(props: ExerciseMotionPlayerProps) {
  const first = props.media[0];
  const fallback = (
    <div className={cn('relative overflow-hidden rounded-lg border border-zinc-800', props.compact ? 'aspect-[16/8]' : 'aspect-video', props.className)}>
      <Poster src={first?.posterUrl ?? null} alt={first?.altText ?? props.name} label="Imagem estática — animação indisponível" />
    </div>
  );
  return <MotionBoundary fallback={fallback}><PlayerInner {...props} /></MotionBoundary>;
}

function PlayerInner({
  exerciseId, name, media, variant = 'full', autoplay, loop = true, initialAngle, primaryMuscles, secondaryMuscles,
  instructions, contextNote, active = true, priority = 'idle', staticOnly = false, compact = false, onStateChange, onOpen, className,
}: ExerciseMotionPlayerProps) {
  const env = useMemo(() => readMotionEnv(), []);
  const wantsAutoplay = variant !== 'thumb' && shouldAutoplay({ ...env, autoplayProp: autoplay });

  const angles = useMemo(() => availableAngles(media), [media]);
  const [angle, setAngle] = useState<ExerciseMediaAngle | null>(() => pickAngle(media, initialAngle));
  const [failed, setFailed] = useState<ExerciseMediaType[]>([]);
  const current = useMemo(() => {
    if (!angle) return null;
    return pickFormat(media, angle, { exclude: failed, canPlayMp4: canPlay('video/mp4'), canPlayWebm: canPlay('video/webm') });
  }, [media, angle, failed]);
  const isVideo = current?.mediaType === 'video_mp4' || current?.mediaType === 'video_webm';
  const isAnimWebp = current?.mediaType === 'webp_anim';
  const posterOnly = staticOnly || !current || current.mediaType === 'poster';

  const [state, setStateRaw] = useState<MotionState>(() => (posterOnly ? 'paused' : wantsAutoplay ? 'loading' : 'reduced'));
  const setState = useCallback((s: MotionState) => { setStateRaw(s); onStateChange?.(s); }, [onStateChange]);
  const [rate, setRate] = useState<0.5 | 1>(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [userWantsPlay, setUserWantsPlay] = useState<boolean>(wantsAutoplay && !posterOnly);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setRate(readRate()); }, []);

  // Oferta de mídia muda (ângulo/falha): se o usuário queria tocar, volta a carregar.
  useEffect(() => {
    if (posterOnly) { setState('paused'); return; }
    if (userWantsPlay && active) setState('loading');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.mediaId, posterOnly, active]);

  // Pausa automática: aba oculta ou item inativo na lista (libera src para devolver memória).
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (!active) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* ignore */ } if (state === 'playing') setState('paused'); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  useEffect(() => {
    const onVis = () => { if (document.hidden && videoRef.current && !videoRef.current.paused) { videoRef.current.pause(); setState('paused'); } };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [setState]);

  // Offline sem cache → estado explícito (10 §6).
  useEffect(() => {
    if (!current || posterOnly || typeof navigator === 'undefined') return;
    if (navigator.onLine !== false) return;
    let alive = true;
    isCached(current.mediaUrl).then((hit) => { if (alive && !hit) setState('offline_unavailable'); });
    return () => { alive = false; };
  }, [current, posterOnly, setState]);

  // Timeout de carregamento → failed silencioso (08 §3.2).
  useEffect(() => {
    if (state !== 'loading') { if (loadTimer.current) clearTimeout(loadTimer.current); return; }
    loadTimer.current = setTimeout(() => setState('failed'), LOAD_TIMEOUT_MS);
    return () => { if (loadTimer.current) clearTimeout(loadTimer.current); };
  }, [state, setState]);

  // Limpeza ao desmontar: solta o src (equivalente ao AbortController para <video>).
  useEffect(() => () => {
    const v = videoRef.current;
    if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* ignore */ } }
    for (const t of [loadTimer, stallTimer, hideTimer]) if (t.current) clearTimeout(t.current);
  }, []);

  const applyRate = useCallback((r: 0.5 | 1) => { setRate(r); writeRate(r); if (videoRef.current) videoRef.current.playbackRate = r; }, []);

  const play = useCallback(() => {
    setUserWantsPlay(true);
    const v = videoRef.current;
    if (isVideo && v) {
      v.playbackRate = rate;
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => setState('reduced'));
      // o estado vira `playing` no onPlaying
    } else if (isAnimWebp) {
      setState('playing');
    }
  }, [isVideo, isAnimWebp, rate, setState]);

  const pause = useCallback(() => {
    setUserWantsPlay(false);
    const v = videoRef.current;
    if (isVideo && v) v.pause();
    setState('paused');
  }, [isVideo, setState]);

  const toggle = useCallback(() => { if (state === 'playing') pause(); else play(); }, [state, play, pause]);

  const onFail = useCallback(() => {
    if (!current) return;
    if (current.mediaType === 'poster') { setState('failed'); return; }
    setFailed((f) => (f.includes(current.mediaType) ? f : [...f, current.mediaType]));
    setState('failed');
  }, [current, setState]);

  const retry = useCallback(() => { setFailed([]); setUserWantsPlay(true); setState('loading'); }, [setState]);

  const changeAngle = useCallback((a: ExerciseMediaAngle) => {
    if (a === angle) return;
    const v = videoRef.current;
    const ratio = v && v.duration ? v.currentTime / v.duration : 0;
    setFailed([]);
    setAngle(a);
    // mantém progresso proporcional no próximo canplay
    pendingSeek.current = ratio;
  }, [angle]);
  const pendingSeek = useRef<number | null>(null);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControlsVisible(false), 2000);
  }, []);

  const onKey = useCallback((e: React.KeyboardEvent) => {
    if (variant === 'thumb') return;
    switch (e.key) {
      case ' ': case 'Enter': e.preventDefault(); toggle(); break;
      case 'ArrowLeft': case 'ArrowRight': {
        if (angles.length < 2 || !angle) return;
        e.preventDefault();
        const i = angles.indexOf(angle);
        changeAngle(angles[(i + (e.key === 'ArrowRight' ? 1 : angles.length - 1)) % angles.length]);
        break;
      }
      case 'f': case 'F': if (variant === 'full') { e.preventDefault(); setFullscreen((x) => !x); } break;
      case 'Escape': if (fullscreen) { e.preventDefault(); setFullscreen(false); } break;
      case 's': case 'S': if (isVideo) { e.preventDefault(); applyRate(rate === 1 ? 0.5 : 1); } break;
    }
  }, [variant, toggle, angles, angle, changeAngle, fullscreen, isVideo, rate, applyRate]);

  // Botão voltar / Esc em tela cheia (overlay fixo: funciona no WebView onde requestFullscreen falha).
  useEffect(() => {
    if (!fullscreen) return;
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false); };
    window.addEventListener('keydown', onEsc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let closedByBack = false;
    try { window.history.pushState({ ednMotionFs: true }, ''); } catch { /* ignore */ }
    const onPop = () => { closedByBack = true; setFullscreen(false); };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = prev;
      // Fechou pelo botão/Esc: desfaz a entrada de histórico. Fechou pelo "voltar": o histórico já voltou.
      if (!closedByBack) { try { if (window.history.state?.ednMotionFs) window.history.back(); } catch { /* ignore */ } }
    };
  }, [fullscreen]);

  const altText = current?.altText ?? media[0]?.altText ?? name;
  const angleLabel = angle ? ANGLE_LABELS[angle] : '';
  const groupLabel = `Demonstração: ${name}${angleLabel ? `, ângulo ${angleLabel.toLowerCase()}` : ''}`;
  const attribution = current?.attribution ?? media.find((m) => m.attribution)?.attribution ?? null;
  const muscles = primaryMuscles ?? current?.primaryMuscles ?? [];
  const musclesSec = secondaryMuscles ?? current?.secondaryMuscles ?? [];

  // ── thumb ───────────────────────────────────────────────────────────────────
  if (variant === 'thumb') {
    const thumb = current?.thumbnailUrl ?? media[0]?.thumbnailUrl ?? media[0]?.posterUrl ?? null;
    const Tag = onOpen ? 'button' : 'div';
    return (
      <Tag
        type={onOpen ? 'button' : undefined}
        onClick={onOpen}
        aria-label={onOpen ? `Ver demonstração: ${name}` : altText}
        className={cn('relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 min-[400px]:h-16 min-[400px]:w-16', onOpen && 'focus:outline-none focus:ring-2 focus:ring-edn-primary', className)}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt={onOpen ? '' : altText} width={64} height={64} loading="lazy" decoding="async" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-zinc-600"><ImageOff className="h-5 w-5" aria-hidden="true" /></span>
        )}
        {!posterOnly && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 p-0.5 text-zinc-200"><Play className="h-3 w-3 fill-current" aria-hidden="true" /></span>}
      </Tag>
    );
  }

  // ── mini / full ─────────────────────────────────────────────────────────────
  const aspect = compact ? 'aspect-[16/8]' : variant === 'mini' ? 'aspect-video max-h-[180px]' : 'aspect-video';
  const bigButton = (label: string, icon: ReactNode, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-label={label} className="absolute inset-0 flex h-full w-full items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-edn-primary text-edn-on-primary shadow-lg">{icon}</span>
    </button>
  );

  const stage = (
    <div
      ref={rootRef}
      role="group"
      aria-label={groupLabel}
      aria-describedby={instructions ? `motion-instr-${exerciseId}` : undefined}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerMove={showControls}
      onPointerDown={showControls}
      className={cn('relative w-full overflow-hidden rounded-lg border border-zinc-800 bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary', fullscreen ? 'h-full rounded-none border-0' : aspect)}
    >
      {/* Vídeo (formato principal) */}
      {isVideo && current && !posterOnly && state !== 'offline_unavailable' && state !== 'reduced' && active ? (
        <video
          key={current.mediaId}
          ref={videoRef}
          src={current.mediaUrl}
          poster={current.posterUrl}
          muted
          playsInline
          loop={loop}
          autoPlay={userWantsPlay}
          preload={priority === 'current' ? 'auto' : 'metadata'}
          aria-label={altText}
          className="absolute inset-0 h-full w-full object-contain"
          onCanPlay={(e) => {
            const v = e.currentTarget;
            v.playbackRate = rate;
            if (pendingSeek.current != null && v.duration) { v.currentTime = pendingSeek.current * v.duration; pendingSeek.current = null; }
            if (userWantsPlay) { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => setState('reduced')); }
            else setState('paused');
          }}
          onPlaying={() => { if (stallTimer.current) clearTimeout(stallTimer.current); setState('playing'); if (current) touchCache(current.mediaUrl); }}
          onPause={() => { if (!document.hidden && state === 'playing') setState('paused'); }}
          onWaiting={() => { if (stallTimer.current) clearTimeout(stallTimer.current); stallTimer.current = setTimeout(onFail, STALL_TIMEOUT_MS); }}
          onStalled={() => { if (stallTimer.current) clearTimeout(stallTimer.current); stallTimer.current = setTimeout(onFail, STALL_TIMEOUT_MS); }}
          onError={onFail}
          onAbort={() => { /* desmontagem normal */ }}
          onClick={toggle}
        />
      ) : null}

      {/* WebP animado (fallback 1): sem pausa nativa — "pausar" = trocar pelo poster */}
      {isAnimWebp && current && !posterOnly && state === 'playing' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={current.mediaUrl} alt={altText} decoding="async" className="absolute inset-0 h-full w-full object-contain" onError={onFail} onClick={pause} />
      ) : null}

      {/* Poster nos estados sem animação em movimento */}
      {(state === 'loading' && !isVideo) || state === 'paused' && !isVideo || state === 'reduced' || state === 'failed' || state === 'offline_unavailable' || posterOnly ? (
        <div className="absolute inset-0">
          <Poster
            src={current?.posterUrl ?? media[0]?.posterUrl ?? null}
            alt={altText}
            icon={state === 'offline_unavailable' ? <CloudOff className="h-3 w-3" aria-hidden="true" /> : posterOnly || state === 'failed' ? <ImageOff className="h-3 w-3" aria-hidden="true" /> : undefined}
            label={
              state === 'offline_unavailable' ? 'Não disponível offline' :
              state === 'failed' ? 'Imagem estática — animação indisponível agora' :
              posterOnly ? 'Imagem estática' :
              state === 'reduced' ? (env.saveData ? 'Tocar (usa dados)' : 'Imagem estática') : undefined
            }
          />
          {state === 'reduced' && !posterOnly ? bigButton('Tocar animação', <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />, play) : null}
          {state === 'paused' && !isVideo && !posterOnly ? bigButton('Tocar demonstração', <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />, play) : null}
          {state === 'failed' ? (
            <button type="button" onClick={retry} className="absolute right-2 top-2 flex min-h-[36px] items-center gap-1 rounded-md bg-black/70 px-2.5 text-[12px] font-semibold text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Tentar de novo
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Loading: poster nítido + borda fina (sem spinner) */}
      {state === 'loading' ? <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset ring-edn-primary/40 motion-safe:animate-pulse" aria-hidden="true" /> : null}

      {/* Botão grande de pausa/tocar sobre o vídeo */}
      {isVideo && state === 'paused' && !posterOnly ? bigButton('Tocar demonstração', <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />, play) : null}

      {/* Barra de controles (full) */}
      {variant === 'full' && !posterOnly && state !== 'offline_unavailable' ? (
        <div className={cn('absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-1 bg-gradient-to-t from-black/80 to-transparent p-2 transition-opacity', controlsVisible || state !== 'playing' ? 'opacity-100' : 'opacity-0')}>
          <button type="button" onClick={toggle} aria-label={state === 'playing' ? 'Pausar demonstração' : 'Tocar demonstração'} className="flex h-11 w-11 items-center justify-center rounded-md text-zinc-100 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary">
            {state === 'playing' ? <Pause className="h-5 w-5 fill-current" aria-hidden="true" /> : <Play className="h-5 w-5 fill-current" aria-hidden="true" />}
          </button>
          {isVideo ? (
            <button type="button" onClick={() => applyRate(rate === 1 ? 0.5 : 1)} aria-label={rate === 1 ? 'Velocidade meio' : 'Velocidade normal'} aria-pressed={rate === 0.5} className={cn('flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-md px-2 text-[12px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary', rate === 0.5 ? 'bg-edn-primary text-edn-on-primary' : 'text-zinc-100 hover:bg-white/10')}>
              <Gauge className="h-4 w-4" aria-hidden="true" />{rate === 0.5 ? '0,5×' : '1×'}
            </button>
          ) : null}
          {angles.length > 1 ? (
            <div role="group" aria-label="Ângulo da câmera" className="flex items-center gap-1">
              {angles.map((a) => (
                <button key={a} type="button" onClick={() => changeAngle(a)} aria-pressed={a === angle} aria-label={`Ângulo ${ANGLE_LABELS[a].toLowerCase()}`} className={cn('h-11 min-w-[44px] rounded-md px-2 text-[12px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary', a === angle ? 'bg-edn-primary text-edn-on-primary' : 'text-zinc-100 hover:bg-white/10')}>{ANGLE_LABELS[a]}</button>
              ))}
            </div>
          ) : null}
          <button type="button" onClick={() => setFullscreen((x) => !x)} aria-label={fullscreen ? 'Sair da tela cheia' : 'Tela cheia'} className="ml-auto flex h-11 w-11 items-center justify-center rounded-md text-zinc-100 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary">
            {fullscreen ? <Minimize2 className="h-5 w-5" aria-hidden="true" /> : <Maximize2 className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      ) : null}

      {/* mini: só tocar/pausar por toque; badge do ângulo */}
      {variant === 'mini' && isVideo && state === 'playing' ? (
        <button type="button" onClick={pause} aria-label="Pausar demonstração" className="absolute inset-0 h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary" />
      ) : null}
      {angleLabel && state === 'playing' ? <span className="pointer-events-none absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-zinc-200">{angleLabel}</span> : null}
      {!isVideo && isAnimWebp && variant === 'full' ? <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-zinc-300">Velocidade e pausa disponíveis só na animação em vídeo</span> : null}
    </div>
  );

  const below = variant === 'full' ? (
    <div className="mt-2 space-y-2">
      {contextNote ? (
        <p className="flex items-start gap-2 rounded-md border border-edn-warning/40 bg-edn-warning/10 px-2.5 py-1.5 text-[12px] text-edn-warning" role="note">
          <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{contextNote}
        </p>
      ) : null}
      <ExerciseMuscles primary={muscles} secondary={musclesSec} />
      {instructions && ((instructions.steps?.length ?? 0) + (instructions.tips?.length ?? 0) + (instructions.commonErrors?.length ?? 0) > 0) ? (
        <details id={`motion-instr-${exerciseId}`} className="group rounded-lg border border-zinc-800 bg-zinc-900/60">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center px-3 text-[13px] font-semibold text-zinc-200">Instruções</summary>
          <div className="space-y-2 px-3 pb-3 text-xs text-zinc-300">
            {instructions.steps?.length ? <ol className="list-decimal space-y-0.5 pl-4">{instructions.steps.map((s) => <li key={s}>{s}</li>)}</ol> : null}
            {instructions.tips?.length ? <div><p className="font-bold text-emerald-300">Execução</p><ul className="mt-1 list-disc space-y-0.5 pl-4">{instructions.tips.map((t) => <li key={t}>{t}</li>)}</ul></div> : null}
            {instructions.commonErrors?.length ? <div><p className="font-bold text-edn-warning">Erros comuns</p><ul className="mt-1 list-disc space-y-0.5 pl-4">{instructions.commonErrors.map((t) => <li key={t}>{t}</li>)}</ul></div> : null}
          </div>
        </details>
      ) : null}
      {attribution ? <p className="text-[11px] text-zinc-500">{attribution}</p> : null}
      <p className="sr-only" aria-live="polite">{state === 'playing' ? 'Demonstração em reprodução' : state === 'paused' ? 'Demonstração pausada' : ''}</p>
    </div>
  ) : null;

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={groupLabel}>
        <div className="flex items-center justify-between px-3 py-2">
          <p className="truncate text-sm font-semibold text-zinc-100">{name}</p>
          <button type="button" onClick={() => setFullscreen(false)} aria-label="Sair da tela cheia" className="flex h-11 w-11 items-center justify-center rounded-md text-zinc-100 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-edn-primary"><Minimize2 className="h-5 w-5" aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1">{stage}</div>
        <div className="max-h-[40dvh] overflow-y-auto px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">{below}</div>
      </div>
    );
  }

  return (
    <div className={cn('w-full', className)}>
      {stage}
      {below}
    </div>
  );
}
