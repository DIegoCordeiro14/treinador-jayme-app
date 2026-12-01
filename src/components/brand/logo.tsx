// Logo Coach EDN (APEX V14, conceito B "Anilhas", cor Volt).
// "E" inclinado 10°: espinha + três barras soltas, como anilhas empilhadas que aumentam de baixo para cima.
// Mesmo desenho dos ícones do app (public/icons, CI do Android) — fonte: docs/apex-v14/logo/.
import { cn } from '@/lib/utils';

export const BRAND_VOLT = '#C8FA75';
export const BRAND_MIDNIGHT = '#101923';

/** Só o símbolo (sem fundo). Decorativo por padrão: o nome "Coach EDN" costuma vir ao lado. */
export function LogoSymbol({ size = 24, color = BRAND_VOLT, className, title }: { size?: number; color?: string; className?: string; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      {title ? <title>{title}</title> : null}
      <g transform="skewX(-10) translate(6 0)" fill={color}>
        <rect x="12" y="12" width="8" height="40" rx="2" />
        <rect x="23" y="44" width="17" height="8" rx="2" />
        <rect x="23" y="28" width="23" height="8" rx="2" />
        <rect x="23" y="12" width="29" height="8" rx="2" />
      </g>
    </svg>
  );
}

/** Símbolo dentro do bloco Midnight — igual ao ícone do app instalado. */
export function LogoMark({ size = 36, className, title }: { size?: number; className?: string; title?: string }) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-[28%] border border-white/[0.08]', className)}
      style={{ width: size, height: size, background: `radial-gradient(95% 95% at 25% 15%, #1D2B38, ${BRAND_MIDNIGHT})` }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <LogoSymbol size={Math.round(size * 0.72)} />
    </span>
  );
}
