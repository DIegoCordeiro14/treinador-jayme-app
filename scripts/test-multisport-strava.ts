// Fase 5 — Strava: mapeamento puro para o contrato nativo e linha de atividade; URL de autorização; configuração por ambiente.
// npm run test:multisport-strava
import { stravaAuthorizeUrl, stravaConfigured, stravaToActivity, stravaToNative } from '../src/lib/strava/strava';
import { formatActivitiesBlock, blockNumbersTraceable } from '../src/lib/sports/coach-context';

let fail = 0;
const ok = (c: unknown, msg: string) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };

ok(!stravaConfigured({}) && stravaConfigured({ STRAVA_CLIENT_ID: 'x', STRAVA_CLIENT_SECRET: 'y' }), 'configuração só com as duas variáveis de ambiente');
const url = stravaAuthorizeUrl('123', 'https://app.example/api/strava/callback', 'st');
ok(url.startsWith('https://www.strava.com/oauth/authorize?') && url.includes('client_id=123') && url.includes('scope=read%2Cactivity%3Aread_all') && url.includes('state=st'), 'URL de autorização com escopo de leitura de atividades');

const ride = { id: 42, name: 'Pedal da manhã', sport_type: 'Ride', start_date: '2026-12-01T10:00:00Z', elapsed_time: 3600, distance: 30000, total_elevation_gain: 250, average_heartrate: 142.4, max_heartrate: 171, average_watts: 180, calories: 650, device_name: 'Garmin Edge' };
const n = stravaToNative(ride);
ok(n.provider === 'strava' && n.externalId === 'strava:42' && n.sourceSportType === 'Ride' && n.title === 'Pedal da manhã' && n.durationSeconds === 3600 && n.distanceMeters === 30000 && n.avgHeartRate === 142 && n.powerAvgW === 180 && n.device?.model === 'Garmin Edge' && n.recordingMethod === 'automatic', 'transporte preserva o original (tipo, nome, dispositivo) sem fisiologia');
const b = stravaToActivity(ride, { nowIso: '2026-12-02T00:00:00Z', maxHrRef: 190 });
ok(b.multisport.modality_id === 'cardio.cycling' && b.normalized.confidence === 'exact' && b.row.source_provider === 'strava' && b.row.external_id === 'strava:42', `Ride → cardio.cycling exact (${b.multisport.modality_id})`);
ok(b.multisport.load.runningKm === 0 && b.row.distance_km === 30 && (b.multisport.specific_metrics as Record<string, unknown>).avgPowerW === 180, 'pedal: 0 km de corrida, 30 km, potência nas métricas específicas');
ok(b.multisport.energy_kind === 'measured_active' && b.row.calories_burned === 650, 'calorias do Strava entram como medidas ativas');

const workout = { id: 7, name: 'Treino de boxe', sport_type: 'Workout', start_date: '2026-12-01T19:00:00Z', elapsed_time: 3000 };
const w = stravaToActivity(workout);
ok(w.multisport.modality_id === 'combat.boxing' && w.normalized.needsConfirmation, `Strava "Workout" + título "boxe" → guess combat.boxing a confirmar (${w.multisport.modality_id})`);
const plain = stravaToActivity({ id: 8, name: 'Morning Workout', sport_type: 'Workout', start_date: '2026-12-01T19:00:00Z', elapsed_time: 3000 });
ok(plain.multisport.modality_id === 'other.unknown' && plain.row.calories_burned === null && plain.multisport.specific_metrics === null, 'Workout genérico sem pista → other.unknown, sem kcal nem métrica inventada');
const swim = stravaToActivity({ id: 9, name: 'Natação', sport_type: 'Swim', start_date: '2026-12-01T07:00:00Z', elapsed_time: 2400, distance: 1500 });
ok(swim.multisport.modality_id === 'swim.pool' && (swim.multisport.specific_metrics as Record<string, unknown>).pace100mSec === 160 && !('swolf' in (swim.multisport.specific_metrics as Record<string, unknown>)) || (swim.multisport.specific_metrics as Record<string, unknown>).swolf === null, 'Swim → swim.pool, ritmo 160 s/100 m, SWOLF nulo (Strava não traz braçadas)');

// [ATIVIDADES] com próximas ocorrências e conflitos continua rastreável (invariante 12)
const ctx = { internalAu7: 300, acwrInternal: 1.0, byFamily: { combat: 300 }, items: [], fatigue: null, upcoming: [{ at: '2026-12-04T19:00:00-03:00', label: 'Funcional', modalityId: 'functional.general', durationMin: 60, priority: 'priority', flexibility: 'fixed', recurring: true, status: 'planned' }], conflicts: [{ reason: 'Perna pesada e Funcional (pernas 70) a menos de 24h — moderada interferência neuromuscular.' }] };
const lines = formatActivitiesBlock(ctx);
ok(lines.some((l) => /Funcional \(planejado 60 min, priority, fixo, série\) — próxima ocorrência/.test(l)) && lines.some((l) => l.startsWith('CONFLITOS: Perna pesada')), 'bloco lista próxima ocorrência fixa de série e o conflito do motor');
ok(blockNumbersTraceable(ctx, lines).ok, 'números das próximas ocorrências rastreáveis');
// realizada ligada a uma planejada: o Coach vê "agendada (…) feita · registrada no relógio" e o bloco segue rastreável
const ctx2 = { ...ctx, items: [{ at: '2026-12-01T21:00:00-03:00', label: 'Funcional', modalityId: 'functional.general', durationMin: 64, rpe: null, avgHr: 102, loadAu: 120, loadConfidence: 'medium', sessionType: null, grip: 20, lower: 50, upper: 40, plannedNote: 'agendada (Funcional) feita · registrada no relógio' }] };
const lines2 = formatActivitiesBlock(ctx2 as any);
ok(lines2.some((l) => /Funcional .* · agendada \(Funcional\) feita · registrada no relógio$/.test(l)) && blockNumbersTraceable(ctx2 as any, lines2).ok, 'item realizado mostra a planejada cumprida e continua rastreável');

if (fail) { console.error(`${fail} testes falharam`); process.exit(1); } else console.log('TODOS OS TESTES PASSARAM');
