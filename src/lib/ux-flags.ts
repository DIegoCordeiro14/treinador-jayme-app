/**
 * Feature flags da UX Evolution (31-ROLLBACK-PLAN): `NEXT_PUBLIC_UX_WAVE_n=0|1`.
 * Onda 1 (design system) nasce LIGADA quando a variável não existe; as demais nascem desligadas.
 * Desligar uma onda = definir `0` na Vercel e redeployar, sem voltar código.
 * Next.js só substitui `process.env.NEXT_PUBLIC_X` escrito literalmente, por isso a tabela abaixo.
 */
const RAW: Record<number, string | undefined> = {
  1: process.env.NEXT_PUBLIC_UX_WAVE_1,
  2: process.env.NEXT_PUBLIC_UX_WAVE_2,
  3: process.env.NEXT_PUBLIC_UX_WAVE_3,
  4: process.env.NEXT_PUBLIC_UX_WAVE_4,
  5: process.env.NEXT_PUBLIC_UX_WAVE_5,
  6: process.env.NEXT_PUBLIC_UX_WAVE_6,
  7: process.env.NEXT_PUBLIC_UX_WAVE_7,
};

export function uxWave(n: 1 | 2 | 3 | 4 | 5 | 6 | 7): boolean {
  const v = RAW[n];
  if (v === undefined || v === "") return n === 1;
  const s = v.trim().toLowerCase();
  return s !== "0" && s !== "false" && s !== "off";
}

export const UX_WAVE_1 = uxWave(1);
