-- Back-fill de modality_id (gerado por scripts/multisport/backfill-modality.ts). Idempotente: só linhas com modality_id nulo.
-- Rodar DEPOIS de PROPOSAL_multisport_phase1.sql.
update public.cardio_sessions set status = 'completed' where status is null;
update public.cardio_sessions set started_at = performed_at where started_at is null and performed_at is not null;
update public.cardio_sessions set ended_at = performed_at + (duration_min || ' minutes')::interval where ended_at is null and performed_at is not null and duration_min is not null;
update public.cardio_sessions set modality_id = 'cardio.running', modality_confirmed = false where modality_id is null and type = 'Corrida' and source_sport_type is null; -- 38 linha(s) → Corrida
update public.cardio_sessions set modality_id = 'cardio.cycling', modality_confirmed = false where modality_id is null and type = 'Bicicleta' and source_sport_type is null; -- 33 linha(s) → Ciclismo
update public.cardio_sessions set modality_id = 'cardio.running', modality_confirmed = false where modality_id is null and type = 'Corrida' and source_sport_type = 'EXERCISE_TYPE_56'; -- 11 linha(s) → Corrida
update public.cardio_sessions set modality_id = 'cardio.walking', modality_confirmed = false where modality_id is null and type = 'Caminhada' and source_sport_type = 'EXERCISE_TYPE_79'; -- 9 linha(s) → Caminhada
update public.cardio_sessions set modality_id = 'cardio.elliptical', modality_confirmed = false where modality_id is null and type = 'Eliptico' and source_sport_type is null; -- 4 linha(s) → Elíptico
update public.cardio_sessions set modality_id = 'other.unknown', modality_confirmed = false where modality_id is null and type = 'Outro' and source_sport_type is null; -- 2 linha(s) → Não identificada
update public.cardio_sessions set modality_id = 'cardio.treadmill', modality_confirmed = false where modality_id is null and type = 'Esteira' and source_sport_type is null; -- 1 linha(s) → Esteira
update public.cardio_sessions set modality_id = 'swim.pool', modality_confirmed = false where modality_id is null and type = 'Natação' and source_sport_type = 'EXERCISE_TYPE_74'; -- 1 linha(s) → Natação em piscina
update public.cardio_sessions set modality_id = 'cardio.walking', modality_confirmed = false where modality_id is null and type = 'Caminhada' and source_sport_type is null; -- 1 linha(s) → Caminhada
-- provenance mínima para as linhas antigas
update public.cardio_sessions set provenance = jsonb_build_object('provider', coalesce(source_provider, 'manual'), 'transport', coalesce(source_transport, 'manual'), 'backfilled', true) where provenance is null;
