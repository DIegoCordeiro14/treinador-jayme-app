// Multisport Fase 0 — catálogo + normalizador (docs/multisport-intelligence/04, 07, 23; cenários 02, 03, 09; invariante 3).
const { execSync } = require('child_process');
execSync('node node_modules/typescript/bin/tsc src/lib/sports/catalog.ts src/lib/sports/normalize.ts --outDir scripts/.tmp/sports --module commonjs --target es2019 --skipLibCheck', { stdio: 'inherit' });
const C = require('./.tmp/sports/catalog.js');
const N = require('./.tmp/sports/normalize.js');
const fs = require('fs');

let fail = 0;
const ok = (c, msg) => { if (!c) { console.error('FAIL:', msg); fail++; } else console.log('ok:', msg); };
const HC = C.HC_EXERCISE_TYPES;

console.log('== catálogo: um vocabulário ==');
{
  ok(C.MODALITIES.length === 78, `78 modalidades (${C.MODALITIES.length})`);
  const ids = new Set(C.MODALITIES.map((m) => m.id));
  ok(ids.size === C.MODALITIES.length, 'ids únicos');
  ok(C.MODALITIES.every((m) => /^[a-z]+\.[a-z_]+$/.test(m.id)), 'ids estáveis no formato familia.modalidade');
  // CSV é a fonte: cada id do catálogo está no CSV e vice-versa
  const csv = fs.readFileSync('docs/multisport-intelligence/04-SPORT-CATALOG.csv', 'utf8').split('\n').slice(1).filter(Boolean).map((l) => l.split(';')[0]);
  ok(csv.length === C.MODALITIES.length && csv.every((id) => ids.has(id)), 'catalog.ts espelha o 04-SPORT-CATALOG.csv');
  ok(C.getModality('combat.bjj').category === 'combat' && C.familyOf('swim.pool') === 'aquatic', 'família derivada do catálogo');
  ok(C.getModality('nao.existe') === null && C.familyOf('nao.existe') === 'other', 'id desconhecido → null / other');
  ok(C.candidatesInFamily('combat').includes('combat.bjj') && !C.candidatesInFamily('combat').includes('combat.other'), 'candidatas da família excluem *.other');
  ok(C.countsAsRunningKm('cardio.running') && !C.countsAsRunningKm('cardio.cycling') && !C.countsAsRunningKm('swim.pool'), 'km só conta para corrida/esteira/trilha');
  ok(C.isNonTrainingModality('other.sedentary') && C.isNonTrainingModality('other.leisure') && !C.isNonTrainingModality('other.dance'), 'lazer/sem carga identificados');
}

console.log('== Health Connect: 100 % dos EXERCISE_TYPE_* mapeados (aceitação Fase 0) ==');
{
  const names = Object.keys(HC);
  ok(names.length === 61, `61 constantes públicas (${names.length})`);
  const unmapped = names.filter((n) => !C.HC_PRIMARY[n]);
  ok(unmapped.length === 0, `todos com modalidade principal (faltam: ${unmapped.join(',') || 'nenhum'})`);
  const generic = names.filter((n) => {
    const r = N.fromHealthConnect(HC[n]);
    return r.modalityId === 'other.unknown' && n !== 'OTHER_WORKOUT';
  });
  ok(generic.length === 0, `nenhum tipo conhecido cai em other.unknown sem título (${generic.join(',') || 'ok'})`);
  // os 19 do SportMap.kt continuam cobertos e com a MESMA família
  const legacy19 = { RUNNING: 'cardio', RUNNING_TREADMILL: 'cardio', WALKING: 'cardio', HIKING: 'cardio', BIKING: 'cardio', BIKING_STATIONARY: 'cardio', SWIMMING_POOL: 'aquatic', SWIMMING_OPEN_WATER: 'aquatic', ROWING_MACHINE: 'cardio', ELLIPTICAL: 'cardio', STRENGTH_TRAINING: 'strength', WEIGHTLIFTING: 'strength', HIGH_INTENSITY_INTERVAL_TRAINING: 'functional', YOGA: 'mobility', STRETCHING: 'mobility', BASKETBALL: 'team', VOLLEYBALL: 'team', TENNIS: 'racket', SOCCER: 'team' };
  ok(Object.entries(legacy19).every(([n, fam]) => C.familyOf(N.fromHealthConnect(HC[n]).modalityId) === fam), 'os 19 tipos do SportMap.kt mantêm a família');
}

console.log('== Xiaomi Watch S4: 159/159 modos mapeados (aceitação Fase 0) ==');
{
  const csv = fs.readFileSync('docs/multisport-intelligence/23-XIAOMI-S4-WORKOUT-MAP.csv', 'utf8').split('\n').slice(1).filter(Boolean);
  ok(csv.length === 159, `159 modos no CSV (${csv.length})`);
  const miss = csv.map((l) => l.split(';')[0]).filter((m) => !C.XIAOMI_S4_MODES[m.toLowerCase()]);
  ok(miss.length === 0, `todos no catálogo (faltam: ${miss.join(',') || 'nenhum'})`);
  ok(Object.values(C.XIAOMI_S4_MODES).filter((m) => m.core).length === 17, '17 modos com dados profissionais');
  ok(Object.values(C.XIAOMI_S4_MODES).every((m) => C.getModality(m.modalityId)), 'todo modo aponta para modalidade existente');
  // título do Mi Fitness com nome do modo → modalidade, mesmo com OTHER_WORKOUT
  const r = N.fromHealthConnect(HC.OTHER_WORKOUT, 'Jump rope');
  ok(r.modalityId === 'cardio.jump_rope' && r.confidence === 'exact' && !r.needsConfirmation, `OTHER_WORKOUT + "Jump rope" → ${r.modalityId} (${r.confidence})`);
  const g = N.fromHealthConnect(HC.OTHER_WORKOUT, 'Martial arts');
  ok(g.modalityId === 'combat.other' && g.confidence === 'category' && g.needsConfirmation && g.candidates.includes('combat.bjj'), 'modo genérico do S4 ("Martial arts") continua de família, a confirmar');
  const z = N.fromHealthConnect(HC.OTHER_WORKOUT, 'Chess');
  ok(z.modalityId === 'other.sedentary' && C.isNonTrainingModality(z.modalityId), 'xadrez → sem carga (D7)');
}

console.log('== normalizador: confiança por origem, nunca inventar especificidade (invariante 3) ==');
{
  let r = N.fromHealthConnect(HC.RUNNING);
  ok(r.modalityId === 'cardio.running' && r.confidence === 'exact' && !r.needsConfirmation && r.sourceTypeRaw === 'EXERCISE_TYPE_56', 'RUNNING → cardio.running exact, original preservado');
  r = N.fromHealthConnect(HC.SWIMMING_POOL);
  ok(r.modalityId === 'swim.pool' && r.confidence === 'exact', 'cenário 02: SWIMMING_POOL → swim.pool exact');
  r = N.fromHealthConnect(HC.MARTIAL_ARTS);
  ok(r.modalityId === 'combat.other' && r.confidence === 'category' && r.needsConfirmation && r.candidates.includes('combat.bjj') && r.candidates.includes('combat.judo'), 'MARTIAL_ARTS sem título → combat.other + candidatas (nunca bjj)');
  r = N.fromHealthConnect(HC.MARTIAL_ARTS, 'Jiu Jitsu');
  ok(r.modalityId === 'combat.bjj' && r.confidence === 'guess' && r.needsConfirmation, 'cenário 03: MARTIAL_ARTS + "Jiu Jitsu" → combat.bjj guess, ainda a confirmar');
  r = N.fromHealthConnect(HC.MARTIAL_ARTS, 'Corrida leve');
  ok(r.modalityId === 'combat.other' && r.confidence === 'category', 'título de OUTRA família não sobrepõe o tipo (MARTIAL_ARTS + "Corrida" fica luta)');
  r = N.fromHealthConnect(999);
  ok(r.modalityId === 'other.unknown' && r.confidence === 'unknown' && r.needsConfirmation && r.sourceTypeRaw === 'EXERCISE_TYPE_999', 'invariante 3: tipo 999 → other.unknown');
  r = N.fromHealthConnect(HC.OTHER_WORKOUT);
  ok(r.modalityId === 'other.unknown' && r.confidence === 'unknown', 'cenário 09: OTHER_WORKOUT sem título → other.unknown');
  r = N.fromHealthConnect(HC.OTHER_WORKOUT, 'Crossfit WOD');
  ok(r.modalityId === 'functional.crossfit' && r.confidence === 'guess', 'OTHER_WORKOUT + "Crossfit" → guess functional.crossfit');
  r = N.fromHealthConnect(HC.BIKING, 'MTB trilha da serra');
  ok(r.modalityId === 'cardio.mtb' && r.confidence === 'guess', 'BIKING + "MTB" especializa dentro da família (a confirmar)');
  r = N.fromHealthConnect(HC.SOCCER, 'Futsal quarta');
  ok(r.modalityId === 'team.futsal' && r.needsConfirmation, 'SOCCER + "Futsal" → team.futsal guess');
  r = N.fromHealthConnect(HC.BOXING, 'Box jump + corrida');
  ok(r.modalityId === 'combat.boxing' && r.confidence === 'exact', 'BOXING exact; título não rebaixa');
  // regex ancorado: "box jump" num funcional não vira boxe
  ok(C.matchKeyword('box jump e burpee') === 'functional.general', 'regex ancorado: "box jump" é funcional, não boxe');
  ok(C.matchKeyword('Beach tennis') === 'racket.beach_tennis' && C.matchKeyword('tênis') === 'racket.tennis', 'especificidade: beach tennis antes de tênis');
  ok(C.matchKeyword('trail run 12k') === 'cardio.trail' && C.matchKeyword('run 5k') === 'cardio.running', 'trail antes de run');
  ok(C.matchKeyword('corrida') === 'cardio.running' && C.matchKeyword('cadeira de corrida') === 'cardio.running', 'pista em português');
}

console.log('== preferência lembrada: pré-seleciona, não confirma ==');
{
  const r = N.fromHealthConnect(HC.MARTIAL_ARTS, null, { preference: 'combat.bjj' });
  ok(r.preferred === 'combat.bjj' && r.modalityId === 'combat.other' && r.needsConfirmation, 'MARTIAL_ARTS com preferência → preferred=bjj, ainda a confirmar');
  const r2 = N.fromHealthConnect(HC.MARTIAL_ARTS, null, { preference: 'cardio.running' });
  ok(r2.preferred === null, 'preferência de outra família é ignorada');
  const r3 = N.fromHealthConnect(HC.RUNNING, null, { preference: 'cardio.trail' });
  ok(r3.preferred === null && r3.confidence === 'exact', 'exact não recebe preferência');
  ok(N.preferenceKey('health_connect', 'EXERCISE_TYPE_44', ' Jiu Jitsu ') === 'health_connect|EXERCISE_TYPE_44|jiu jitsu', 'chave da preferência normalizada');
}

console.log('== HealthKit / Strava / texto ==');
{
  ok(N.fromHealthKit('HKWorkoutActivityTypeKickboxing').modalityId === 'combat.kickboxing', 'HK kickboxing exact');
  const m = N.fromHealthKit('martialArts');
  ok(m.modalityId === 'combat.other' && m.confidence === 'category', 'HK martialArts → família');
  ok(N.fromHealthKit('swimBikeRun').modalityId === 'cardio.triathlon', 'HK swimBikeRun → triatlo (D8)');
  ok(N.fromProviderString('TrailRun', 'strava').modalityId === 'cardio.trail' && N.fromProviderString('TrailRun', 'strava').confidence === 'exact', 'Strava TrailRun exact');
  const w = N.fromProviderString('Workout', 'strava');
  ok(w.modalityId === 'other.unknown' && w.confidence === 'unknown', 'Strava "Workout" é genérico');
  const t = N.fromProviderString('aula de muay thai');
  ok(t.modalityId === 'combat.muay_thai' && t.confidence === 'guess' && t.needsConfirmation, 'texto livre → guess a confirmar');
  const b = N.fromProviderString('Boxe');
  ok(b.modalityId === 'combat.boxing' && b.confidence === 'exact', 'rótulo igual ao nome da modalidade → exact');
  ok(N.fromProviderString('').modalityId === 'other.unknown', 'vazio → unknown');
}

console.log('== back-fill dos 100 registros (fromLegacyType) ==');
{
  const prod = [['Corrida', 'cardio.running'], ['Bicicleta', 'cardio.cycling'], ['Caminhada', 'cardio.walking'], ['Eliptico', 'cardio.elliptical'], ['Esteira', 'cardio.treadmill'], ['Natação', 'swim.pool'], ['Outro', 'other.unknown']];
  ok(prod.every(([t, id]) => N.fromLegacyType(t).modalityId === id), 'os 7 rótulos reais de produção mapeiam');
  ok(N.fromLegacyType('Outro').needsConfirmation && N.fromLegacyType('Corrida').confidence === 'exact', '"Outro" vai para a fila; "Corrida" é exact');
  ok(N.fromLegacyType('Outro', 'EXERCISE_TYPE_44').modalityId === 'combat.other', 'source_sport_type HC prevalece sobre o rótulo');
  ok(N.fromLegacyType('Boxe', 'EXERCISE_TYPE_0').modalityId === 'combat.boxing', 'OTHER_WORKOUT + rótulo "Boxe" → boxe (guess)');
  ok(N.fromLegacyType('Natação', 'HKWorkoutActivityTypeSwimming').modalityId === 'swim.pool', 'HK legado');
  const legacy26 = ['corrida', 'caminhada', 'trilha', 'ciclismo', 'mtb', 'natacao', 'remo', 'eliptico', 'esteira', 'hiit', 'musculacao', 'crosstraining', 'funcional', 'yoga', 'mobilidade', 'futebol', 'futsal', 'basquete', 'volei', 'tenis', 'luta', 'boxe', 'muaythai', 'jiujitsu', 'mma', 'outro'];
  ok(legacy26.every((t) => C.getModality(N.fromLegacyType(t).modalityId)), 'os 26 SportActivityType legados têm destino no catálogo');
}

console.log(`\n== RESULTADO: ${fail ? fail + ' FALHA(S)' : 'tudo OK'} ==`);
process.exit(fail ? 1 : 0);
