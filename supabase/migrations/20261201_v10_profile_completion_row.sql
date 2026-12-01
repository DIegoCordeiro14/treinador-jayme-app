-- Coach EDN — completude do perfil calculada a partir da linha NOVA (bug achado na auditoria V10).
-- Antes: o gatilho BEFORE chamava calculate_profile_completion(NEW.id), que lê a linha ANTIGA da tabela →
-- o percentual ficava sempre uma gravação atrasado (anamnese completa continuava "incompleta" e o
-- autopilot de nutrição/cardio respondia 412 até a pessoa salvar o perfil de novo).
-- Idempotente. Não altera dados além de recalcular profile_completion_pct.
begin;

create or replace function public.calculate_profile_completion_row(p public.profiles)
returns integer language plpgsql stable set search_path = public as $$
declare
  bio_exists boolean;
  score integer := 0;
  total_points integer := 20;
begin
  -- BLOCO 1: dados básicos (4)
  if p.gender is not null then score := score + 1; end if;
  if p.age is not null then score := score + 1; end if;
  if p.height_cm is not null then score := score + 1; end if;
  if p.weight_kg is not null then score := score + 1; end if;
  -- BLOCO 2: composição corporal (2)
  select exists(select 1 from bioimpedance_data where user_id = p.id limit 1) into bio_exists;
  if bio_exists then score := score + 2;
  elsif p.weight_kg is not null then score := score + 1; end if;
  -- BLOCO 3: objetivos (3)
  if p.main_goal is not null then score := score + 1; end if;
  if p.aesthetic_goal is not null then score := score + 1; end if;
  if p.priority_muscle_1 is not null then score := score + 1; end if;
  -- BLOCO 4: experiência (2)
  if p.experience_level is not null then score := score + 1; end if;
  if p.training_years is not null then score := score + 1; end if;
  -- BLOCO 5: disponibilidade (2)
  if p.weekly_frequency is not null and p.weekly_frequency > 0 then score := score + 1; end if;
  if p.session_duration_min is not null then score := score + 1; end if;
  -- BLOCO 6: estrutura (2)
  if p.available_equipment is not null and jsonb_array_length(p.available_equipment) > 0 then score := score + 1; end if;
  if p.training_location is not null then score := score + 1; end if;
  -- BLOCO 7: recuperação (2)
  if p.sleep_hours is not null then score := score + 1; end if;
  if p.stress_level is not null then score := score + 1; end if;
  -- BLOCO 9: limitações informadas (1)
  if p.limitations is not null then score := score + 1; end if;
  return least(100, round((score::float / total_points) * 100));
end $$;

-- mantém a assinatura antiga (usada por evaluate_athlete e outros) delegando à versão por linha
create or replace function public.calculate_profile_completion(p_user_id uuid)
returns integer language plpgsql stable set search_path = public as $$
declare p profiles%rowtype;
begin
  select * into p from profiles where id = p_user_id;
  if not found then return 0; end if;
  return public.calculate_profile_completion_row(p);
end $$;

create or replace function public.trigger_update_profile_completion()
returns trigger language plpgsql set search_path = public as $$
begin
  new.profile_completion_pct := public.calculate_profile_completion_row(new);
  return new;
end $$;

-- recalcula todos (o gatilho BEFORE agora usa a linha nova)
update public.profiles set profile_completion_pct = public.calculate_profile_completion_row(profiles);

commit;
-- Verificação: select count(*) from profiles where profile_completion_pct <> calculate_profile_completion(id);  -- esperado 0
