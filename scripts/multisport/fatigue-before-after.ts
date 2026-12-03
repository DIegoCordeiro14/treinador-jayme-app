/**
 * Fase 2 — comparação ANTES (kind:'running' fixo, meia-vida 36 h) × DEPOIS (perfil sp-1 por modalidade) dos
 * sinais de fadiga, recalculados sobre as sessões reais para cada as_of_date gravado em activity_fatigue_signals.
 *
 * Os dados de produção NÃO ficam no repositório. Exporte do SQL Editor (somente leitura) para um JSON e rode:
 *   npx tsx scripts/multisport/fatigue-before-after.ts --in export.json [--md docs/multisport-intelligence/24-FASE2-FADIGA-ANTES-DEPOIS.md]
 *
 * Formato do JSON (dois selects):
 *   { "profiles": {"<user_id>": {"age": 30}},
 *     "signals":  [ {"user_id","as_of_date","lower_body_fatigue","upper_body_fatigue","central_fatigue"} ],
 *     "sessions": [ {"user_id","at","type","duration_min","distance_km","avg_hr","perceived_effort"} ] }
 *   select user_id, as_of_date, lower_body_fatigue, upper_body_fatigue, central_fatigue from activity_fatigue_signals;
 *   select user_id, coalesce(performed_at, created_at) as at, type, duration_min, distance_km, coalesce(avg_hr, avg_heart_rate) as avg_hr, perceived_effort from cardio_sessions where deleted_at is null;
 * Sem --in, roda sobre um cenário sintético (um atleta com bike, natação, luta e corrida) só para demonstrar o relatório.
 */
import { readFileSync, writeFileSync } from 'fs';
import { computeFatigueState } from '../../src/lib/edn/fatigue-state-engine';
import { modalityFromText } from '../../src/lib/sports/legacy-map';
import { resolveMaxHr } from '../../src/lib/wearables/strength-physiology';

interface Sig { user_id: string; as_of_date: string; lower_body_fatigue: number; upper_body_fatigue: number; central_fatigue: number }
interface Sess { user_id: string; at: string; type: string; duration_min: number; distance_km: number | null; avg_hr: number | null; perceived_effort: number | null }
interface Input { profiles: Record<string, { age: number | null }>; signals: Sig[]; sessions: Sess[] }

function synthetic(): Input {
  const d = (day: number, h: number) => new Date(Date.UTC(2026, 10, day, h)).toISOString();
  return {
    profiles: { demo: { age: 32 } },
    signals: [10, 11, 12, 13, 14].map((day) => ({ user_id: 'demo', as_of_date: `2026-11-${day}`, lower_body_fatigue: 0, upper_body_fatigue: 0, central_fatigue: 0 })),
    sessions: [
      { user_id: 'demo', at: d(9, 19), type: 'Bicicleta', duration_min: 60, distance_km: 25, avg_hr: 150, perceived_effort: null },
      { user_id: 'demo', at: d(10, 7), type: 'Natação', duration_min: 45, distance_km: 1.5, avg_hr: 145, perceived_effort: null },
      { user_id: 'demo', at: d(11, 20), type: 'Luta', duration_min: 60, distance_km: null, avg_hr: null, perceived_effort: 8 },
      { user_id: 'demo', at: d(12, 20), type: 'Outro', duration_min: 40, distance_km: null, avg_hr: null, perceived_effort: null },
      { user_id: 'demo', at: d(13, 7), type: 'Corrida', duration_min: 30, distance_km: 6, avg_hr: 165, perceived_effort: null },
    ],
  };
}

const argIn = process.argv.indexOf('--in');
const input: Input = argIn >= 0 ? JSON.parse(readFileSync(process.argv[argIn + 1], 'utf-8')) : synthetic();
const anon = new Map<string, string>();
const uid = (u: string) => { if (!anon.has(u)) anon.set(u, `u${anon.size + 1}`); return anon.get(u)!; };

const rows: { user: string; date: string; stored: string; before: string; after: string; modalities: string; conf: string; legDecisionChanged: boolean; upperUp: boolean }[] = [];
for (const sig of input.signals) {
  const now = new Date(`${sig.as_of_date}T23:59:00Z`).getTime();
  const maxHrRef = resolveMaxHr(null, input.profiles[sig.user_id]?.age ?? null) ?? 190;
  const win = input.sessions.filter((s) => s.user_id === sig.user_id && new Date(s.at).getTime() <= now && new Date(s.at).getTime() >= now - 5 * 86400000);
  const hr = (s: Sess) => s.avg_hr && s.avg_hr > 30 && s.avg_hr < 230 ? Math.min(1, s.avg_hr / maxHrRef) : null; // FC fora da faixa fisiológica = lixo de importação
  const before = computeFatigueState(win.map((s) => ({ dateMs: new Date(s.at).getTime(), kind: 'running' as const, durationMin: s.duration_min, distanceKm: s.distance_km, avgHrPctMax: hr(s) })), now);
  const after = computeFatigueState(win.map((s) => ({ dateMs: new Date(s.at).getTime(), modalityId: modalityFromText(s.type), label: s.type, durationMin: s.duration_min, distanceKm: s.distance_km, avgHrPctMax: hr(s), rpe: s.perceived_effort, maxHrRef })), now);
  rows.push({
    user: uid(sig.user_id), date: sig.as_of_date, stored: `${sig.lower_body_fatigue}/${sig.upper_body_fatigue}/${sig.central_fatigue}`,
    before: `${before.lowerBodyFatigue}/${before.upperBodyFatigue}/${before.centralFatigue}`,
    after: `${after.lowerBodyFatigue}/${after.upperBodyFatigue}/${after.coreFatigue}/${after.gripFatigue}/${after.centralFatigue}`,
    modalities: [...new Set(win.map((s) => s.type))].join('/') || '—', conf: after.confidence,
    legDecisionChanged: before.reduceLegVolume !== after.reduceLegVolume, upperUp: after.upperBodyFatigue > before.upperBodyFatigue,
  });
}
const md = [
  '# 24 — Fase 2: sinais de fadiga antes × depois',
  '',
  `Fonte: ${argIn >= 0 ? `export do usuário (${rows.length} sinais, ${input.sessions.length} sessões; user_id anonimizado)` : 'cenário sintético de demonstração (rode com --in para os dados reais)'}. "Gravado" = \`activity_fatigue_signals\`; "Antes" = motor legado reexecutado (\`kind:'running'\` para tudo, meia-vida 36 h); "Depois" = perfil sp-1 por modalidade, RPE como intensidade quando há, meia-vida do perfil, regra BLOCO 15 (confiança).`,
  '', '| user | data | gravado L/U/C | antes L/U/C | depois L/U/core/grip/C | modalidades (5 d) | confiança |', '|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.user} | ${r.date} | ${r.stored} | ${r.before} | ${r.after} | ${r.modalities} | ${r.conf} |`),
  '', '## Leitura', '',
  `- Decisão "reduzir perna" (≥ 55 com intensidade conhecida) muda em **${rows.filter((r) => r.legDecisionChanged).length}** de ${rows.length} registros.`,
  `- Fadiga de superiores sobe com o perfil real em **${rows.filter((r) => r.upperUp).length}** registros (bike/elíptico/natação/luta deixam de ser "corrida").`,
  `- Confiança baixa (só duração) em **${rows.filter((r) => r.conf === 'low').length}** registros: nenhuma redução automática (BLOCO 15).`,
  '', 'Nada foi gravado no banco: recomputação local sobre leitura somente.',
];
const argMd = process.argv.indexOf('--md');
if (argMd >= 0) { writeFileSync(process.argv[argMd + 1], md.join('\n') + '\n', 'utf-8'); console.log(`gravado em ${process.argv[argMd + 1]}`); }
console.log(md.join('\n'));
