-- Coach EDN · Auditoria de metodologia — colunas e tabelas que faltam para fechar
-- os últimos itens das cinco frentes. TUDO ADITIVO E IDEMPOTENTE: rodar duas vezes
-- não faz diferença, e o app funciona (com a lacuna) antes de aplicar.
--
-- Cada bloco diz qual item da auditoria depende dele e o que muda no app quando
-- a coluna existir. Nenhum bloco apaga nem renomeia nada.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── NU-05 · desde quando a meta de calorias vigente está valendo ─────────────
-- O intervalo mínimo de 14 dias entre propostas de meta só pode ser medido com a
-- data da meta atual. Sem a coluna, `standingSinceMs` fica nulo e apenas a banda
-- morta (±75 kcal / 3%) protege o atleta de uma meta que muda toda semana.
alter table public.profiles add column if not exists calorie_target_set_at timestamptz;
comment on column public.profiles.calorie_target_set_at is
  'NU-05: quando a meta calórica vigente passou a valer. Base do intervalo mínimo de 14 dias entre ajustes.';

-- ── NU-27 · restrição alimentar ──────────────────────────────────────────────
-- O motor de nutrição aceita hoje peso, altura, idade, sexo, objetivo, frequência,
-- tipo de trabalho, cardio e refeições/dia — e nada sobre o que a pessoa come. Um
-- plano com frango e whey para quem é vegano não é um plano.
alter table public.profiles add column if not exists dietary_pattern text;      -- omnivoro | vegetariano | vegano | outro
alter table public.profiles add column if not exists food_restrictions text[];   -- ex.: {lactose,gluten,amendoim}
alter table public.profiles add column if not exists disliked_foods text[];
comment on column public.profiles.dietary_pattern is 'NU-27: padrão alimentar declarado (omnívoro/vegetariano/vegano/outro).';
comment on column public.profiles.food_restrictions is 'NU-27: restrições (alergia/intolerância/religião). O motor de refeições filtra por aqui.';

-- ── RS-08 / C8a / C8b · técnica da série ─────────────────────────────────────
-- O motor de descanso já entende rest-pause e drop set (prescreve pausa diferente
-- para cada um), mas não havia onde registrar a técnica: a série saía como normal
-- e o descanso prescrito era o de uma série comum.
alter table public.session_sets add column if not exists technique text;         -- normal | rest_pause | drop_set | isometric_pause
comment on column public.session_sets.technique is
  'RS-08: técnica da série executada. Alimenta o descanso adaptativo (rest-pause/drop set pedem pausa própria) e a contagem de volume.';

alter table public.workout_exercise_sets add column if not exists technique text;
comment on column public.workout_exercise_sets.technique is
  'RS-08/TR-30: técnica PRESCRITA para a série, quando o plano a define.';

-- ── RS-03 / C17 · o RIR foi confirmado pelo atleta? ──────────────────────────
-- `rir_source` já é gravado ('user_confirmed' quando o campo foi preenchido), mas
-- faltava o par explícito para o caso "não sei": sem ele, "não informou" e
-- "informou e é 2" ficam indistinguíveis no histórico antigo.
alter table public.session_sets add column if not exists rir_confirmed boolean;
comment on column public.session_sets.rir_confirmed is
  'RS-03: true = o atleta confirmou o RIR; false = marcou "não sei"; null = não tocou no campo. Progressão e descanso adaptativo só aprendem de RIR confirmado.';

-- ── SF-03g · comparabilidade da bioimpedância ────────────────────────────────
-- Duas leituras do mesmo corpo em condições diferentes (pós-treino desidratado vs
-- jejum) não são comparáveis, e o app tratava as duas como a mesma medida. Sem
-- estes campos não há como dizer ao atleta por que a leitura "não bate".
alter table public.bioimpedance_data add column if not exists device_model text;
alter table public.bioimpedance_data add column if not exists fasted boolean;
alter table public.bioimpedance_data add column if not exists measured_time time;
alter table public.bioimpedance_data add column if not exists hydration_note text;
alter table public.bioimpedance_data add column if not exists ocr_reviewed boolean default false;
comment on column public.bioimpedance_data.device_model is 'SF-03g: aparelho/modelo — leituras de aparelhos diferentes não são comparáveis entre si.';
comment on column public.bioimpedance_data.ocr_reviewed is 'SF-03g: os campos incertos extraídos do relatório por OCR foram revisados pelo atleta.';

-- ── TR-27 · bloco de periodização ────────────────────────────────────────────
-- A fase do mesociclo era deduzida do calendário (semanas no plano) e só exibida:
-- mudar de fase não alterava alvo de volume nem RIR. Um bloco persistido permite
-- que a fase seja uma decisão com início, duração e foco — e que ela module a
-- geração e a prescrição.
create table if not exists public.training_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid references public.workout_plans(id) on delete set null,
  phase text not null,                      -- base | volume | intensificacao | deload
  focus_muscles text[],
  started_on date not null,
  weeks integer not null default 4,
  volume_factor numeric,                    -- multiplicador do alvo de volume (ex.: 0.5 em deload)
  target_rir_min integer,                   -- piso de RIR da fase
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists training_blocks_user_start on public.training_blocks (user_id, started_on desc);
alter table public.training_blocks enable row level security;
drop policy if exists "Users manage own training blocks" on public.training_blocks;
create policy "Users manage own training blocks" on public.training_blocks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── TR-29 · recorde pessoal com dono ────────────────────────────────────────
-- O motor de PR gravava sem user_id e fazia upsert por (exercise_id, type), o que
-- misturaria atletas. O índice único abaixo é o que o upsert do app espera.
create unique index if not exists personal_records_user_ex_type
  on public.personal_records (user_id, exercise_id, type);

-- ── TR-32 · taxonomia muscular e padrão no catálogo ─────────────────────────
-- "legs" mistura quadríceps e posteriores, então equilíbrio entre eles não é
-- mensurável e a substituição automática precisa adivinhar pelo nome. Estas
-- colunas deixam o dado explícito; o app continua caindo na heurística de nome
-- enquanto estiverem vazias.
alter table public.exercises add column if not exists primary_muscles text[];
alter table public.exercises add column if not exists secondary_muscles text[];
alter table public.exercises add column if not exists movement_pattern text;     -- squat | hinge | lunge | horizontal_push | ...
alter table public.exercises add column if not exists functional_family text;    -- knee_extension | elbow_flexion | ...
comment on column public.exercises.movement_pattern is 'TR-22/TR-32: padrão de movimento. Hoje deduzido do nome (classifyPattern) quando nulo.';
comment on column public.exercises.functional_family is 'TR-21/TR-32: função articular. Substituto automático precisa preservá-la (extensora nunca vira flexora).';
