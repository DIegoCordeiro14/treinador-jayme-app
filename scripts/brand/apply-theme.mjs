// scripts/brand/apply-theme.mjs — aplica o tema APEX V14 (Volt) às paletas do Tailwind e às variáveis CSS.
// Uso: node scripts/brand/apply-theme.mjs        (idempotente: reescreve os blocos de cor)
// Fonte das cores: docs/apex-v14/08-DESIGN-SYSTEM.md (tema Volt).
import { readFileSync, writeFileSync } from 'node:fs';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));
const MID = '#0E151D';
// tons a partir da cor-base no 500 (claros misturam com branco, escuros com o Midnight)
const ramp = (base) => ({ 50: mix(base, '#FFFFFF', 0.9), 100: mix(base, '#FFFFFF', 0.8), 200: mix(base, '#FFFFFF', 0.6), 300: mix(base, '#FFFFFF', 0.35), 400: mix(base, '#FFFFFF', 0.15), 500: base, 600: mix(base, MID, 0.2), 700: mix(base, MID, 0.4), 800: mix(base, MID, 0.6), 900: mix(base, MID, 0.75), 950: mix(base, MID, 0.86) });

export const NEUTRAL = { 50: '#F7FAFC', 100: '#F2F6F9', 200: '#D5DFE7', 300: '#B9C7D2', 400: '#A9BAC8', 500: '#93A4B3', 600: '#8496A6', 700: '#66798A', 800: '#2A3B4C', 900: '#18242F', 950: '#0E151D' };
export const BASE = { volt: '#C8FA75', success: '#63D9C5', warning: '#F5D04C', danger: '#FF6B8A', cardio: '#79B8FF', recovery: '#B6A2FF', nutrition: '#63D9C5' };
const PALETTES = {
  zinc: NEUTRAL, slate: NEUTRAL, gray: NEUTRAL, neutral: NEUTRAL, stone: NEUTRAL,
  orange: ramp(BASE.volt), lime: ramp(BASE.volt), brand: { DEFAULT: BASE.volt, ...ramp(BASE.volt) },
  amber: ramp(BASE.warning), yellow: ramp(BASE.warning),
  green: ramp(BASE.success), emerald: ramp(BASE.success), teal: ramp(BASE.nutrition),
  red: ramp(BASE.danger), rose: ramp(BASE.danger), pink: ramp(BASE.danger),
  blue: ramp(BASE.cardio), sky: ramp(BASE.cardio), cyan: ramp(BASE.cardio),
  purple: ramp(BASE.recovery), violet: ramp(BASE.recovery), indigo: ramp(BASE.recovery), fuchsia: ramp(BASE.recovery),
};

// 1) tailwind.config.ts — substitui cada bloco `nome: { ... }` de paleta
let tw = readFileSync('tailwind.config.ts', 'utf8');
for (const [name, pal] of Object.entries(PALETTES)) {
  const re = new RegExp(`(\\n(\\s+)${name}: \\{)[^}]*\\}`);
  if (!re.test(tw)) { console.warn('paleta ausente no config:', name); continue; }
  tw = tw.replace(re, (_m, head, ind) => `${head}\n${Object.entries(pal).map(([k, v]) => `${ind}  ${/^\d+$/.test(k) ? k : k}: "${v}",`).join('\n')}\n${ind}}`);
}
tw = tw.replace('// ── Coach EDN mockup: todas as paletas mapeadas para os tokens do mockup ──', '// ── APEX V14 (tema Volt): paletas geradas por scripts/brand/apply-theme.mjs — não editar à mão ──');
writeFileSync('tailwind.config.ts', tw);

// 2) globals.css — variáveis da marca e do shadcn
const rgb = (h) => hex(h).join(' ');
const vars = {
  '--edn-primary': [BASE.volt, 'Volt — marca/CTA'], '--edn-primary-soft': ['#D9FF9C', 'Volt claro'], '--edn-primary-strong': ['#A8E04F', 'hover/pressionado'],
  '--edn-on-primary': ['#101923', 'texto sobre fundos coloridos (14,7:1 no Volt)'], '--edn-success': [BASE.success, 'sucesso (teal: não confunde com o CTA Volt)'], '--edn-success-soft': ['#A3EADE', ''],
  '--edn-danger': [BASE.danger, 'perigo'], '--edn-danger-soft': ['#FF9EB2', ''], '--edn-warning': [BASE.warning, 'atenção (sempre com ícone)'],
  '--edn-cardio': [BASE.cardio, 'cardio'], '--edn-recovery': [BASE.recovery, 'recuperação'],
};
let css = readFileSync('src/app/globals.css', 'utf8');
for (const [k, [v, note]] of Object.entries(vars)) {
  const re = new RegExp(`(\\s${k}:)\\s*[\\d ]+;[^\\n]*`);
  if (re.test(css)) css = css.replace(re, `$1 ${rgb(v)}; /* ${v}${note ? ' ' + note : ''} */`);
  else css = css.replace('  --edn-recovery:', `  ${k}: ${rgb(v)}; /* ${v} */\n  --edn-recovery:`);
}
const hsl = (h) => { let [r, g, b] = hex(h).map((v) => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let H = 0, S = 0; const L = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; S = L > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); H = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; H *= 60; } return `${Math.round(H)} ${Math.round(S * 100)}% ${Math.round(L * 100)}%`; };
const sh = { '--background': NEUTRAL[950], '--card': NEUTRAL[900], '--popover': '#131D27', '--primary': BASE.volt, '--primary-foreground': '#101923', '--secondary': NEUTRAL[800], '--muted': NEUTRAL[800], '--muted-foreground': NEUTRAL[400], '--accent': NEUTRAL[800], '--destructive': '#B23A55', '--border': NEUTRAL[800], '--input': NEUTRAL[600], '--ring': BASE.volt };
for (const [k, v] of Object.entries(sh)) css = css.replace(new RegExp(`(\\s${k}:)\\s*[^;]+;[^\\n]*`), `$1 ${hsl(v)}; /* ${v} */`);
css = css.replace(/background-color: #[0-9A-Fa-f]{6};\n(\s+)color: #[0-9A-Fa-f]{6};/, `background-color: ${NEUTRAL[950]};\n$1color: ${NEUTRAL[100]};`);
writeFileSync('src/app/globals.css', css);
console.log('tema aplicado');
