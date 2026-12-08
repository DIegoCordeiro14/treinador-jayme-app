// Dias de nutrição (NV3 doc 20 §1/§3): completude, confiança do dia e dia parcial. npx tsx scripts/nutrition/test-nutrition-days.ts
import { summarizeIntakeDays, completeDays, itemConfidence } from '../../src/lib/nutrition/nutrition-days';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:  ', msg); };

const rows = [
  { log_date: '2026-12-06', meal: 'cafe', source: 'manual', confidence: null, calories_kcal: 400, protein_g: 20, carbs_g: 50, fat_g: 10 },
  { log_date: '2026-12-06', meal: 'almoco', source: 'photo', confidence: 0.9, calories_kcal: 700, protein_g: 40, carbs_g: 80, fat_g: 20 },
  { log_date: '2026-12-06', meal: 'jantar', source: 'photo', confidence: 0.85, calories_kcal: 600, protein_g: 35, carbs_g: 60, fat_g: 18 },
  { log_date: '2026-12-07', meal: 'almoco', source: 'photo', confidence: 0.4, calories_kcal: 650, protein_g: 30, carbs_g: 70, fat_g: 20 },
  { log_date: '2026-12-08', meal: 'cafe', source: 'manual', confidence: null, calories_kcal: 350, protein_g: 15, carbs_g: 45, fat_g: 8 },
  { log_date: '2026-12-08', meal: 'almoco', source: 'manual', confidence: null, calories_kcal: 800, protein_g: 45, carbs_g: 90, fat_g: 25 },
  { log_date: '2026-12-08', meal: 'jantar', source: 'manual', confidence: null, calories_kcal: 500, protein_g: 30, carbs_g: 50, fat_g: 15 },
];
const days = summarizeIntakeDays(rows, { today: '2026-12-08', mealsPerDay: 4 });
const d6 = days.find((d) => d.dateISO === '2026-12-06')!, d7 = days.find((d) => d.dateISO === '2026-12-07')!, d8 = days.find((d) => d.dateISO === '2026-12-08')!;
ok(days.length === 3 && d6.calories === 1700 && d6.meals === 3, `agrega por dia local: 06/12 = ${d6.calories} kcal em ${d6.meals} refeições`);
ok(!d6.partial && d6.completeness === 0.75, '3 de 4 refeições → dia completo (completude 0,75)');
ok(d7.partial && d7.completeness === 0.25, '1 de 4 refeições → dia PARCIAL');
ok(d8.partial, 'hoje é sempre parcial (ainda em curso)…');
ok(!summarizeIntakeDays(rows, { today: '2026-12-08', mealsPerDay: 4, todayComplete: true }).find((d) => d.dateISO === '2026-12-08')!.partial, '…salvo quando o atleta marcou "foi só isso hoje"');
ok(completeDays(days).map((d) => d.dateISO).join(',') === '2026-12-06', 'completeDays devolve só 06/12');
ok(d6.confidence === 'medium' || d6.confidence === 'high', `confiança do dia 06/12 = ${d6.confidence} (itens manual→medium, foto 0,9/0,85→high)`);
ok(d7.confidence === 'low', `dia com 1 item de foto 0,4 → confiança ${d7.confidence}`);
ok(itemConfidence({ food_source: 'ai_estimate', confidence: 0.95 }) === 'low', 'ai_estimate é sempre baixa, mesmo com confidence alta');
ok(itemConfidence({ quantity_method: 'scale' }) === 'high' && itemConfidence({ quantity_method: 'household' }) === 'medium', 'quantity_method: balança alta, caseira moderada');
ok(summarizeIntakeDays([], {}).length === 0, 'sem linhas → sem dias');

if (fail) { console.error(`${fail} falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
