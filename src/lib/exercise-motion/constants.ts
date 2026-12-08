/**
 * Fase 24 · Exercise Motion Engine — constantes compartilhadas (docs/exercise-motion/09, 10, 13).
 * Nada aqui toca motores, prescrição ou histórico.
 */

/** Bucket público de mídia (09 §2). Escrita só pelo pipeline com service_role. */
export const MOTION_BUCKET = 'exercise-media';
/** Prefixo do caminho público do bucket na URL do Supabase Storage. */
export const MOTION_PUBLIC_PREFIX = `/storage/v1/object/public/${MOTION_BUCKET}/`;
/** Cache Storage separado do shell do app (10 §1). */
export const MOTION_CACHE_NAME = 'coach-edn-motion-v1';
/** Teto padrão do cache offline em bytes (10 §3). */
export const MOTION_CACHE_DEFAULT_LIMIT = 150 * 1024 * 1024;
export const MOTION_CACHE_LIMIT_OPTIONS = [50, 150, 300] as const; // MB

/** Tetos por derivado (09 §2). O pipeline falha se estourar; o app rejeita metadado acima disso. */
export const MEDIA_SIZE_LIMITS: Record<string, number> = {
  video_mp4: 400 * 1024,
  video_webm: 300 * 1024,
  webp_anim: 600 * 1024,
  poster: 60 * 1024,
  thumbnail: 12 * 1024,
};

export const MEDIA_DURATION_MIN_MS = 500;
export const MEDIA_DURATION_MAX_MS = 15000;

/** Ordem de preferência de formato no player (08 §2.1). */
export const FORMAT_PREFERENCE = ['video_mp4', 'video_webm', 'webp_anim', 'poster'] as const;

/** Chave de preferência de velocidade (08 §3.3) e de rede/teto do cache (10 §4). */
export const LS_RATE_KEY = 'edn.motion.rate';
export const LS_DOWNLOAD_PREF_KEY = 'edn.motion.download'; // 'wifi' | 'always' | 'never'
export const LS_CACHE_LIMIT_KEY = 'edn.motion.cacheLimitMb';

/** Rótulos PT-BR dos ângulos (chips e aria-label). */
export const ANGLE_LABELS: Record<string, string> = {
  front: 'Frente',
  side: 'Lado',
  back: 'Costas',
  three_quarter: 'Diagonal',
  top: 'Cima',
};

/** Host do Supabase deste app, derivado da env pública. Vazio em testes sem env. */
export function supabaseHost(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return '';
  try { return new URL(url).host; } catch { return ''; }
}
