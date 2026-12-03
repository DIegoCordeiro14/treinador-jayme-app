# -*- coding: utf-8 -*-
"""Uso: python scripts/multisport/gen-catalog.py
Gera src/lib/sports/catalog.ts a partir de docs/multisport-intelligence/04-SPORT-CATALOG.csv e 23-XIAOMI-S4-WORKOUT-MAP.csv.
Fonte única: o CSV. Regex de palavras-chave são autorados aqui (ordem = especificidade)."""
import csv, json, sys
sys.stdout.reconfigure(encoding='utf-8')
import os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = os.path.join(ROOT, 'docs', 'multisport-intelligence')
rows = list(csv.DictReader(open(D + r'\04-SPORT-CATALOG.csv', encoding='utf-8'), delimiter=';'))
s4 = list(csv.DictReader(open(D + r'\23-XIAOMI-S4-WORKOUT-MAP.csv', encoding='utf-8'), delimiter=';'))

CAT = {'forca': 'strength', 'funcional': 'functional', 'aquatico': 'aquatic', 'luta': 'combat', 'cardio': 'cardio',
       'coletivo': 'team', 'raquete': 'racket', 'mobilidade': 'mobility', 'outra': 'other'}
EFFORT = {'neuromuscular': 'neuromuscular', 'neuromuscular/isométrico': 'neuromuscular', 'neuromuscular leve': 'recovery',
          'misto': 'mixed', 'metabolico': 'metabolic', 'aerobico': 'aerobic', 'cardiovascular': 'aerobic',
          'recuperação': 'recovery', 'leve': 'recovery', 'sistemico': 'mixed', 'nenhum': 'none',
          'definido pelo atleta': 'unknown', 'desconhecido': 'unknown'}
def metrics_family(mid, cat):
    if mid.startswith('swim.'): return 'swim'
    if cat == 'luta': return 'combat'
    if cat == 'funcional' or mid == 'cardio.hiit': return 'functional'
    if mid in ('cardio.cycling', 'cardio.mtb', 'cardio.spinning'): return 'cycling'
    if mid in ('cardio.running', 'cardio.treadmill', 'cardio.trail', 'cardio.walking'): return 'running'
    if cat == 'coletivo': return 'team'
    if cat == 'raquete': return 'racket'
    if cat == 'mobilidade': return 'mobility'
    if cat == 'forca': return 'strength'
    return 'other'

# Health Connect — androidx.health.connect.client.records.ExerciseSessionRecord.EXERCISE_TYPE_*
HC = {'OTHER_WORKOUT': 0, 'BADMINTON': 2, 'BASEBALL': 4, 'BASKETBALL': 5, 'BIKING': 8, 'BIKING_STATIONARY': 9, 'BOOT_CAMP': 10,
      'BOXING': 11, 'CALISTHENICS': 13, 'CRICKET': 14, 'DANCING': 16, 'ELLIPTICAL': 25, 'EXERCISE_CLASS': 26, 'FENCING': 27,
      'FOOTBALL_AMERICAN': 28, 'FOOTBALL_AUSTRALIAN': 29, 'FRISBEE_DISC': 31, 'GOLF': 32, 'GUIDED_BREATHING': 33, 'GYMNASTICS': 34,
      'HANDBALL': 35, 'HIGH_INTENSITY_INTERVAL_TRAINING': 36, 'HIKING': 37, 'ICE_HOCKEY': 38, 'ICE_SKATING': 39, 'MARTIAL_ARTS': 44,
      'PADDLING': 46, 'PARAGLIDING': 47, 'PILATES': 48, 'RACQUETBALL': 50, 'ROCK_CLIMBING': 51, 'ROLLER_HOCKEY': 52, 'ROWING': 53,
      'ROWING_MACHINE': 54, 'RUGBY': 55, 'RUNNING': 56, 'RUNNING_TREADMILL': 57, 'SAILING': 58, 'SCUBA_DIVING': 59, 'SKATING': 60,
      'SKIING': 61, 'SNOWBOARDING': 62, 'SNOWSHOEING': 63, 'SOCCER': 64, 'SOFTBALL': 65, 'SQUASH': 66, 'STAIR_CLIMBING': 68,
      'STAIR_CLIMBING_MACHINE': 69, 'STRENGTH_TRAINING': 70, 'STRETCHING': 71, 'SURFING': 72, 'SWIMMING_OPEN_WATER': 73,
      'SWIMMING_POOL': 74, 'TABLE_TENNIS': 75, 'TENNIS': 76, 'VOLLEYBALL': 78, 'WALKING': 79, 'WATER_POLO': 80, 'WEIGHTLIFTING': 81,
      'WHEELCHAIR': 82, 'YOGA': 83}

# exerciseType → (modalidade principal, confiança). 'category' => needsConfirmation + candidatas da família.
HC_PRIMARY = {
 'RUNNING': ('cardio.running', 'exact'), 'RUNNING_TREADMILL': ('cardio.treadmill', 'exact'), 'WALKING': ('cardio.walking', 'exact'),
 'HIKING': ('cardio.trail', 'exact'), 'BIKING': ('cardio.cycling', 'exact'), 'BIKING_STATIONARY': ('cardio.spinning', 'exact'),
 'SWIMMING_POOL': ('swim.pool', 'exact'), 'SWIMMING_OPEN_WATER': ('swim.open_water', 'exact'),
 'ROWING_MACHINE': ('cardio.rowing', 'exact'), 'ROWING': ('cardio.rowing_water', 'exact'), 'PADDLING': ('aquatic.other', 'category'),
 'ELLIPTICAL': ('cardio.elliptical', 'exact'), 'STAIR_CLIMBING': ('cardio.stairs', 'exact'), 'STAIR_CLIMBING_MACHINE': ('cardio.stairs', 'exact'),
 'HIGH_INTENSITY_INTERVAL_TRAINING': ('cardio.hiit', 'exact'),
 'STRENGTH_TRAINING': ('strength.general', 'exact'), 'WEIGHTLIFTING': ('strength.general', 'exact'), 'CALISTHENICS': ('strength.calisthenics', 'exact'),
 'BOOT_CAMP': ('functional.general', 'category'), 'EXERCISE_CLASS': ('functional.general', 'category'),
 'BOXING': ('combat.boxing', 'exact'), 'MARTIAL_ARTS': ('combat.other', 'category'), 'WRESTLING': ('combat.wrestling', 'exact'),
 'YOGA': ('mobility.yoga', 'exact'), 'PILATES': ('mobility.pilates', 'exact'), 'STRETCHING': ('mobility.stretching', 'exact'), 'GUIDED_BREATHING': ('mobility.breathing', 'exact'),
 'SOCCER': ('team.soccer', 'exact'), 'BASKETBALL': ('team.basketball', 'exact'), 'VOLLEYBALL': ('team.volleyball', 'exact'), 'HANDBALL': ('team.handball', 'exact'), 'RUGBY': ('team.rugby', 'exact'),
 'TENNIS': ('racket.tennis', 'exact'), 'BADMINTON': ('racket.badminton', 'exact'), 'SQUASH': ('racket.squash', 'exact'), 'RACQUETBALL': ('racket.padel', 'category'), 'TABLE_TENNIS': ('racket.table_tennis', 'exact'),
 'WATER_POLO': ('aquatic.water_polo', 'exact'), 'SURFING': ('aquatic.other', 'exact'), 'SAILING': ('aquatic.other', 'exact'), 'SCUBA_DIVING': ('aquatic.other', 'exact'),
 'DANCING': ('other.dance', 'exact'), 'ROCK_CLIMBING': ('other.climbing', 'exact'), 'SKATING': ('other.skating', 'exact'), 'ROLLER_HOCKEY': ('team.other', 'exact'), 'ICE_HOCKEY': ('team.other', 'exact'),
 'GOLF': ('other.golf', 'exact'), 'GYMNASTICS': ('other.gymnastics', 'exact'), 'FENCING': ('other.fencing', 'exact'), 'FRISBEE_DISC': ('other.frisbee', 'exact'),
 'BASEBALL': ('other.baseball', 'exact'), 'SOFTBALL': ('other.baseball', 'exact'), 'CRICKET': ('other.baseball', 'exact'),
 'FOOTBALL_AMERICAN': ('other.american_football', 'exact'), 'FOOTBALL_AUSTRALIAN': ('other.american_football', 'exact'),
 'SKIING': ('other.winter', 'exact'), 'SNOWBOARDING': ('other.winter', 'exact'), 'SNOWSHOEING': ('other.winter', 'exact'), 'ICE_SKATING': ('other.skating', 'exact'),
 'PARAGLIDING': ('other.leisure', 'exact'), 'WHEELCHAIR': ('other.wheelchair', 'exact'),
 'OTHER_WORKOUT': ('other.unknown', 'unknown'),
}
# WRESTLING não existe como constante pública estável da lib → tratado só via HealthKit/texto; mantido no mapa por nome (sem int).
assert set(HC_PRIMARY) - set(HC) == {'WRESTLING'}, set(HC_PRIMARY) - set(HC)
assert set(HC) - set(HC_PRIMARY) == set(), set(HC) - set(HC_PRIMARY)

# HealthKit HKWorkoutActivityType (nome sem prefixo) → modalidade
HK = {
 'running': 'cardio.running', 'walking': 'cardio.walking', 'hiking': 'cardio.trail', 'cycling': 'cardio.cycling', 'handCycling': 'cardio.cycling',
 'swimming': 'swim.pool', 'rowing': 'cardio.rowing', 'paddleSports': 'aquatic.other', 'elliptical': 'cardio.elliptical', 'stairClimbing': 'cardio.stairs', 'stairs': 'cardio.stairs', 'stepTraining': 'cardio.stairs',
 'highIntensityIntervalTraining': 'cardio.hiit', 'jumpRope': 'cardio.jump_rope', 'traditionalStrengthTraining': 'strength.general', 'functionalStrengthTraining': 'functional.general',
 'crossTraining': 'functional.general', 'mixedCardio': 'cardio.other', 'coreTraining': 'strength.gym', 'boxing': 'combat.boxing', 'kickboxing': 'combat.kickboxing', 'martialArts': 'combat.other',
 'wrestling': 'combat.wrestling', 'taiChi': 'mobility.mobility', 'yoga': 'mobility.yoga', 'pilates': 'mobility.pilates', 'flexibility': 'mobility.stretching', 'cooldown': 'mobility.active_recovery',
 'mindAndBody': 'mobility.breathing', 'preparationAndRecovery': 'mobility.active_recovery', 'soccer': 'team.soccer', 'basketball': 'team.basketball', 'volleyball': 'team.volleyball', 'handball': 'team.handball',
 'rugby': 'team.rugby', 'hockey': 'team.other', 'lacrosse': 'team.other', 'tennis': 'racket.tennis', 'badminton': 'racket.badminton', 'squash': 'racket.squash', 'racquetball': 'racket.padel', 'tableTennis': 'racket.table_tennis',
 'pickleball': 'racket.other', 'waterPolo': 'aquatic.water_polo', 'waterFitness': 'aquatic.hydro', 'surfingSports': 'aquatic.other', 'sailing': 'aquatic.other', 'waterSports': 'aquatic.other', 'swimBikeRun': 'cardio.triathlon',
 'dance': 'other.dance', 'cardioDance': 'other.dance', 'socialDance': 'other.dance', 'barre': 'mobility.pilates', 'climbing': 'other.climbing', 'skatingSports': 'other.skating', 'golf': 'other.golf', 'gymnastics': 'other.gymnastics',
 'snowSports': 'other.winter', 'downhillSkiing': 'other.winter', 'crossCountrySkiing': 'other.winter', 'snowboarding': 'other.winter', 'discSports': 'other.frisbee', 'fencing': 'other.fencing',
 'baseball': 'other.baseball', 'softball': 'other.baseball', 'cricket': 'other.baseball', 'americanFootball': 'other.american_football', 'australianFootball': 'other.american_football',
 'wheelchairRunPace': 'other.wheelchair', 'wheelchairWalkPace': 'other.wheelchair', 'equestrianSports': 'other.equestrian', 'archery': 'other.leisure', 'bowling': 'other.leisure', 'fishing': 'other.leisure', 'hunting': 'other.leisure', 'play': 'other.leisure',
 'other': 'other.unknown',
}

# Strava sport_type → modalidade
STRAVA = {
 'Run': 'cardio.running', 'TrailRun': 'cardio.trail', 'VirtualRun': 'cardio.treadmill', 'Walk': 'cardio.walking', 'Hike': 'cardio.trail', 'Ride': 'cardio.cycling', 'MountainBikeRide': 'cardio.mtb',
 'GravelRide': 'cardio.cycling', 'EBikeRide': 'cardio.cycling', 'EMountainBikeRide': 'cardio.mtb', 'VirtualRide': 'cardio.spinning', 'Velomobile': 'cardio.cycling', 'Handcycle': 'cardio.cycling',
 'Swim': 'swim.pool', 'Rowing': 'cardio.rowing_water', 'VirtualRow': 'cardio.rowing', 'Canoeing': 'cardio.rowing_water', 'Kayaking': 'cardio.rowing_water', 'StandUpPaddling': 'aquatic.other', 'Surfing': 'aquatic.other',
 'Kitesurf': 'aquatic.other', 'Windsurf': 'aquatic.other', 'Sail': 'aquatic.other', 'Elliptical': 'cardio.elliptical', 'StairStepper': 'cardio.stairs', 'HighIntensityIntervalTraining': 'cardio.hiit',
 'WeightTraining': 'strength.general', 'Crossfit': 'functional.crossfit', 'Workout': 'other.unknown', 'Yoga': 'mobility.yoga', 'Pilates': 'mobility.pilates', 'Soccer': 'team.soccer', 'Tennis': 'racket.tennis',
 'Badminton': 'racket.badminton', 'Squash': 'racket.squash', 'TableTennis': 'racket.table_tennis', 'Pickleball': 'racket.other', 'Racquetball': 'racket.padel', 'Golf': 'other.golf', 'RockClimbing': 'other.climbing',
 'Skateboard': 'other.skating', 'InlineSkate': 'other.skating', 'IceSkate': 'other.skating', 'AlpineSki': 'other.winter', 'BackcountrySki': 'other.winter', 'NordicSki': 'other.winter', 'Snowboard': 'other.winter',
 'Snowshoe': 'other.winter', 'RollerSki': 'other.winter', 'Wheelchair': 'other.wheelchair',
}

# Palavras-chave (ordem = especificidade; regex ancorado onde o texto curto confunde). Fonte: coluna palavras_chave + títulos vistos em produção.
KEYWORDS = [
 ('racket.beach_tennis', r'beach\s*tennis'), ('team.beach_volleyball', r'(v[oô]lei\s*de\s*praia|beach\s*volley)'), ('racket.padel', r'\bp[aá]del\b'),
 ('team.futsal', r'\bfutsal\b'), ('team.soccer', r'(futebol|\bsoccer\b|\bfootball\b(?!\s*americano))'), ('other.american_football', r'(futebol\s*americano|american\s*football)'),
 ('cardio.treadmill', r'(esteira|treadmill)'), ('cardio.mtb', r'(\bmtb\b|mountain\s*bik)'), ('cardio.trail', r'(\btrail\b|trilha|trekking|\bhik(e|ing)\b)'),
 ('cardio.spinning', r'(spinning|bike\s*indoor|indoor\s*cycling|ergom)'), ('cardio.cycling', r'(\bbik(e|ing)\b|bicicl|\bcycl|ciclis|pedal|\bbmx\b)'),
 ('swim.open_water', r'([aá]guas\s*abertas|open\s*water|travessia)'), ('swim.pool', r'(nata[cç][aã]o|\bswim|piscina|\bpool\b)'),
 ('aquatic.hydro', r'(hidro|water\s*fitness)'), ('aquatic.water_polo', r'(polo\s*aqu|water\s*polo)'), ('aquatic.other', r'(\bsurf|\bsup\b|stand\s*up|canoa|caiaque|kayak|\bvela\b|sailing|mergulho|diving|snorkel|kitesurf)'),
 ('cardio.rowing_water', r'(remo\s*(em|na)\s*[aá]gua|canoagem|dragon\s*boat|rafting)'), ('cardio.rowing', r'(\bremo\b|\brow(er|ing)?\b|\berg\b)'),
 ('cardio.elliptical', r'(el[ií]pt|ellip|air\s*walker)'), ('cardio.stairs', r'(escada|\bstair|stepper)'), ('cardio.jump_rope', r'(pular\s*corda|\bcorda\b|jump\s*rope)'),
 ('cardio.hiit', r'(\bhiit\b|tabata|intervalado|\binterval|\btiros?\b)'), ('cardio.triathlon', r'(triat|triathlon)'),
 ('cardio.walking', r'(caminh|\bwalk|marcha)'), ('cardio.running', r'(corrida|\bcorr(er|ida)\b|\brun(ning)?\b|\bjog|trote|atletismo|athletics)'),
 ('combat.bjj', r'(\bjiu|\bbjj\b|jujutsu|jiu.?jitsu)'), ('combat.muay_thai', r'(muay|\bthai\b)'), ('combat.kickboxing', r'kick.?box'), ('combat.karate', r'karat'), ('combat.taekwondo', r'(taekwondo|\btkd\b)'),
 ('combat.judo', r'(\bjud[oô]\b)'), ('combat.wrestling', r'(wrestling|luta\s*ol[ií]mpica)'), ('combat.mma', r'(\bmma\b|mixed\s*martial)'), ('combat.capoeira', r'capoeira'),
 ('combat.boxing', r'(\bbox(e|ing)?\b(?!\s*jump))'), ('combat.other', r'(arte\s*marcial|martial|\bluta\b|\bfight|kendo|cardio\s*combat)'),
 ('functional.crossfit', r'(crossfit|cross.?train|\bwod\b|metcon)'), ('functional.circuit', r'(circuito|circuit)'), ('functional.hybrid', r'(h[ií]brido|hyrox)'),
 ('functional.general', r'(funcion|functional|boot\s*camp|burpee|battle\s*rope|wall\s*ball|parkour|cross\s*training)'),
 ('strength.powerlifting', r'(powerlift|for[cç]a\s*m[aá]xima|deadlift|levantamento\s*terra)'), ('strength.olympic', r'(ol[ií]mpico|snatch|\bclean\b|arranco)'),
 ('strength.calisthenics', r'(calisten|barra\s*fixa|bodyweight|horizontal\s*bar|parallel\s*bar)'), ('strength.gym', r'(muscula|\bgym\b|academia|dumbbell|halter|barbell|\bcore\b|abs\b|abd[oô]men|upper\s*body|lower\s*body)'),
 ('strength.general', r'(treino\s*de\s*for[cç]a|strength|weight\s*(training|lifting)|weightlift|resist)'),
 ('mobility.yoga', r'yoga'), ('mobility.pilates', r'pilates'), ('mobility.breathing', r'(respira|medita|breath)'), ('mobility.active_recovery', r'(recupera[cç][aã]o\s*ativa|regenerativo|cooldown)'),
 ('mobility.mobility', r'(mobilidade|mobility|tai\s*chi)'), ('mobility.stretching', r'(along|stretch|flexib)'),
 ('team.basketball', r'(basquete|basket)'), ('team.volleyball', r'(v[oô]lei|volley)'), ('team.handball', r'(handebol|handball)'), ('team.rugby', r'rugby'),
 ('team.other', r'(h[oó]quei|hockey|queimada|dodgeball|takraw)'),
 ('racket.table_tennis', r'(t[eê]nis\s*de\s*mesa|ping|table\s*tennis)'), ('racket.badminton', r'badminton'), ('racket.squash', r'squash'), ('racket.tennis', r'(t[eê]nis|tennis)'), ('racket.other', r'(peteca|shuttlecock|jai\s*alai|pickleball)'),
 ('other.dance', r'(dan[cç]a|dance|zumba|ballet|bal[eé]\b|hip\s*hop)'), ('other.climbing', r'(escalada|boulder|climb)'), ('other.skating', r'(patins|patina|skate)'), ('other.golf', r'(golfe|\bgolf\b)'),
 ('other.gymnastics', r'gin[aá]stica'), ('other.winter', r'(\bski|esqui|snowboard|neve|sledding|bobsle)'), ('other.frisbee', r'frisbee'), ('other.fencing', r'(esgrima|fencing)'),
 ('other.baseball', r'(beisebol|baseball|softb|cr[ií]quete|cricket)'), ('other.wheelchair', r'cadeira\s*de\s*rodas'), ('other.equestrian', r'(hipismo|equita|cavalo|horse)'),
 ('other.motor', r'(automobil|\bkart\b|quadriciclo|\batv\b|lancha|moto\s*de\s*neve|snowmobile|racing)'),
 ('other.leisure', r'(boliche|bowling|sinuca|bilhar|billiard|dardos|darts|tiro\s*com\s*arco|archery|pesca|fishing|\bpipa\b|kite\s*flying|bocha|bocce|curling|shuffleboard|paraglid|parapente)'),
 ('other.sedentary', r'(xadrez|chess|damas|checkers|e-?sports|tabuleiro|board\s*game|\bbridge\b|pebolim|table\s*football|weiqi)'),
 ('cardio.other', r'(aer[oó]bic|bambol|hula)'),
]
ids = {r['modality_id'] for r in rows}
for mid, _ in KEYWORDS: assert mid in ids, mid
for mid in HK.values(): assert mid in ids, mid
for mid in STRAVA.values(): assert mid in ids, mid
for mid, _ in HC_PRIMARY.values(): assert mid in ids, mid

def esc(s): return json.dumps(s, ensure_ascii=False)
out = []
out.append('''/**
 * Catálogo canônico de modalidades esportivas — ÚNICO vocabulário do app.
 * GERADO a partir de docs/multisport-intelligence/04-SPORT-CATALOG.csv e 23-XIAOMI-S4-WORKOUT-MAP.csv
 * (gerador: scripts/multisport/gen-catalog.py — para alterar uma modalidade, altere o CSV e rode `python scripts/multisport/gen-catalog.py`).
 *
 * Padrão igual ao de goal.ts/GOAL_VOCABULARY: uma tabela, várias derivações.
 * Fase 0 (puro): nenhum consumidor de produção importa daqui ainda.
 */

export type Category = 'strength' | 'functional' | 'aquatic' | 'combat' | 'cardio' | 'team' | 'racket' | 'mobility' | 'other';
export type Effort = 'aerobic' | 'anaerobic' | 'neuromuscular' | 'metabolic' | 'mixed' | 'recovery' | 'none' | 'unknown';
export type MetricsFamily = 'swim' | 'combat' | 'functional' | 'cycling' | 'running' | 'team' | 'racket' | 'mobility' | 'strength' | 'other';
export type ModalityId = string;

export interface ModalityDef {
  id: ModalityId;
  category: Category;
  subcategory: string;
  labelPt: string;
  effort: Effort;
  /** Nomes das constantes EXERCISE_TYPE_* do Health Connect que podem gerar esta modalidade. */
  hc: string[];
  /** HKWorkoutActivityType (sem prefixo) do HealthKit. */
  hk: string[];
  /** A origem normalmente só dá a família; o atleta precisa confirmar. */
  needsConfirmation: boolean;
  usesGps: boolean;
  metricsFamily: MetricsFamily;
  /** Métricas específicas esperadas (nomes do 04-SPORT-CATALOG). */
  specificMetrics: string[];
  /** Modos do Xiaomi Watch S4 (Mi Fitness) que caem nesta modalidade. */
  xiaomiS4: string[];
  note: string;
}
''')
out.append('export const CATALOG_VERSION = \'cat-1\';\n')
out.append('export const MODALITIES: readonly ModalityDef[] = [')
for r in rows:
    mid = r['modality_id']; cat = CAT[r['categoria']]
    hc = [] if mid == 'other.unknown' else [x.strip() for x in r['hc_exercise_types'].split(',') if x.strip()]
    hk = [] if mid == 'other.unknown' else [x.strip().split('(')[0] for x in r['healthkit_types'].split(',') if x.strip()]
    conf = r['classificacao_a_confirmar'].strip().lower().startswith('sim')
    gps = r['usa_gps'].strip().lower().startswith('sim')
    met = [x.strip() for x in r['metricas_especificas'].replace(' por perna','_por_perna').split(',') if x.strip()]
    s4m = [x.strip() for x in r['xiaomi_s4_modos'].split(',') if x.strip()]
    out.append(f"  {{ id: {esc(mid)}, category: {esc(cat)}, subcategory: {esc(r['subcategoria'])}, labelPt: {esc(r['modalidade_pt'])}, effort: {esc(EFFORT[r['esforco_predominante']])}, hc: {esc(hc)}, hk: {esc(hk)}, needsConfirmation: {str(conf).lower()}, usesGps: {str(gps).lower()}, metricsFamily: {esc(metrics_family(mid, r['categoria']))}, specificMetrics: {esc(met)}, xiaomiS4: {esc(s4m)}, note: {esc(r['observacao'])} }},")
out.append('];\n')
out.append('/** Constantes públicas de ExerciseSessionRecord.EXERCISE_TYPE_* (connect-client). */')
out.append('export const HC_EXERCISE_TYPES: Readonly<Record<string, number>> = ' + json.dumps(HC, indent=None).replace('"', "'") + ';\n')
out.append('/** exerciseType do HC → modalidade principal e confiança da origem. category = só a família é certa. */')
out.append("export const HC_PRIMARY: Readonly<Record<string, { modalityId: ModalityId; confidence: 'exact' | 'category' | 'unknown' }>> = {")
for k, (m, c) in HC_PRIMARY.items(): out.append(f"  {k}: {{ modalityId: {esc(m)}, confidence: {esc(c)} }},")
out.append('};\n')
out.append('/** HKWorkoutActivityType → modalidade (martialArts/functionalStrengthTraining/other continuam de família). */')
out.append('export const HK_PRIMARY: Readonly<Record<string, ModalityId>> = {')
for k, m in HK.items(): out.append(f"  {k}: {esc(m)},")
out.append('};\n')
out.append('/** Strava sport_type → modalidade. "Workout" é genérico (other.unknown). */')
out.append('export const STRAVA_PRIMARY: Readonly<Record<string, ModalityId>> = {')
for k, m in STRAVA.items(): out.append(f"  {k}: {esc(m)},")
out.append('};\n')
out.append('/** Modos oficiais do Xiaomi Watch S4 (FAQ Xiaomi, 41 mm) → modalidade. Chave em minúsculas. */')
out.append("export const XIAOMI_S4_MODES: Readonly<Record<string, { modalityId: ModalityId; core: boolean }>> = {")
for m in s4: out.append(f"  {esc(m['modo_s4_en'].lower())}: {{ modalityId: {esc(m['modality_id'])}, core: {str(m['nucleo_17_dados_profissionais']=='sim').lower()} }},")
out.append('};\n')
out.append('/** Pistas textuais, da mais específica para a mais genérica. A ordem importa: "beach tennis" antes de "tennis", "trail" antes de "run". */')
out.append('export const KEYWORDS: ReadonlyArray<readonly [ModalityId, RegExp]> = [')
for mid, rx in KEYWORDS: out.append(f"  [{esc(mid)}, /{rx}/i],")
out.append('];\n')
out.append('''const BY_ID: ReadonlyMap<ModalityId, ModalityDef> = new Map(MODALITIES.map((m) => [m.id, m]));

export function getModality(id: ModalityId | null | undefined): ModalityDef | null {
  return (id && BY_ID.get(id)) || null;
}
export function isKnownModality(id: ModalityId | null | undefined): boolean {
  return !!id && BY_ID.has(id) && id !== 'other.unknown';
}
/** Família (categoria) de uma modalidade; `other` para desconhecida. */
export function familyOf(id: ModalityId | null | undefined): Category {
  return getModality(id)?.category ?? 'other';
}
export function metricsFamilyOf(id: ModalityId | null | undefined): MetricsFamily {
  return getModality(id)?.metricsFamily ?? 'other';
}
/** Modalidades concretas de uma família (sem `.other`/`.general`/`.unknown`) — as candidatas na tela "qual?". */
export function candidatesInFamily(category: Category): ModalityId[] {
  return MODALITIES.filter((m) => m.category === category && !/\\.(other|general|unknown|custom)$/.test(m.id)).map((m) => m.id);
}
/** Modalidades cuja carga NÃO entra como treino (lazer/sem carga). */
export function isNonTrainingModality(id: ModalityId | null | undefined): boolean {
  return id === 'other.sedentary' || id === 'other.leisure' || id === 'other.motor';
}
/** Famílias de corrida cuja distância alimenta a meta em km (as únicas em que km é unidade de carga). */
export function countsAsRunningKm(id: ModalityId | null | undefined): boolean {
  return id === 'cardio.running' || id === 'cardio.treadmill' || id === 'cardio.trail';
}
export function labelOf(id: ModalityId | null | undefined): string {
  return getModality(id)?.labelPt ?? 'Não identificada';
}
/** Primeira pista textual que casa com o texto (título, notas, nome manual). */
export function matchKeyword(text: string | null | undefined): ModalityId | null {
  const t = (text ?? '').trim();
  if (!t) return null;
  for (const [id, re] of KEYWORDS) if (re.test(t)) return id;
  return null;
}
/** Nome de um modo do Xiaomi Watch S4 (título do Mi Fitness) → modalidade. */
export function matchXiaomiS4(title: string | null | undefined): { modalityId: ModalityId; core: boolean } | null {
  const k = (title ?? '').trim().toLowerCase();
  return (k && XIAOMI_S4_MODES[k]) || null;
}
export function hcTypeName(exerciseType: number): string | null {
  for (const [name, n] of Object.entries(HC_EXERCISE_TYPES)) if (n === exerciseType) return name;
  return null;
}
''')
open(os.path.join(ROOT, 'src', 'lib', 'sports', 'catalog.ts'), 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
print('catalog.ts gerado:', len(rows), 'modalidades;', len(s4), 'modos S4;', len(KEYWORDS), 'regex;', len(HC), 'tipos HC')
