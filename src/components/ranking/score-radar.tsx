'use client';

import { RadarChart, PolarGrid, PolarAngleAxis, Radar, ResponsiveContainer, Tooltip } from 'recharts';

/** Radar das 4 notas do ranking. Carregado sob demanda (next/dynamic) — Onda 7, performance. */
export function ScoreRadar({ data }: { data: Array<{ subject: string; value: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={150}>
      <RadarChart data={data} margin={{ top: 12, right: 42, bottom: 12, left: 42 }} outerRadius="70%">
        <PolarGrid stroke="rgb(var(--edn-border, 74 93 110))" />
        <PolarAngleAxis dataKey="subject" tick={{ fill: 'rgb(169 186 200)', fontSize: 12 }} />
        <Radar dataKey="value" stroke="rgb(var(--edn-primary))" fill="rgb(var(--edn-primary))" fillOpacity={0.2} />
        <Tooltip contentStyle={{ background: 'rgb(var(--edn-surface, 16 25 35))', border: '1px solid rgb(74 93 110)', fontSize: 12 }} />
      </RadarChart>
    </ResponsiveContainer>
  );
}
