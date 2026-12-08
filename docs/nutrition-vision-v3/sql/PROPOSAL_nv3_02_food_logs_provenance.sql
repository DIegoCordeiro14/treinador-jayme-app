-- PROPOSAL_nv3_02_food_logs_provenance.sql — PROPOSTA (nao aplicar sem aprovacao). Idempotente.
-- Proveniencia por item confirmado: fonte nutricional, metodo da quantidade, estimativa original, analise de origem.
alter table public.food_logs
  add column if not exists food_source text,         -- 'edn_base' | 'taco' | 'open_food_facts' | 'manufacturer' | 'recipe' | 'ai_estimate' | 'user'
  add column if not exists food_external_code text,  -- codigo de barras usado, se houve
  add column if not exists quantity_method text,     -- 'scale' | 'package' | 'household' | 'recipe' | 'visual_ai' | 'visual_user' | 'unknown'
  add column if not exists estimated_quantity numeric, -- o que a IA estimou ANTES da correcao (null = sem IA)
  add column if not exists quantity_low numeric,     -- faixa plausivel
  add column if not exists quantity_high numeric,
  add column if not exists analysis_id uuid,         -- agrupa itens da mesma analise (uma refeicao, varias fotos)
  add column if not exists brand text,
  add column if not exists variant text;             -- 'zero' | 'light' | 'tradicional' | sabor...
create index if not exists food_logs_analysis_idx on public.food_logs (analysis_id) where analysis_id is not null;

-- eventos de visao: passa a registrar correcoes e metodo
alter table public.nutrition_vision_events
  add column if not exists analysis_id uuid,
  add column if not exists model text,
  add column if not exists prompt_version text,
  add column if not exists mode text,                -- 'express' | 'precision' | 'verified' | 'text' | 'voice'
  add column if not exists scale_reference text;     -- 'known' | 'calibrated' | 'approximate' | 'unavailable'

-- preferencias: separar o que foi corrigido/pesado do que foi so aceito
alter table public.user_food_preferences
  add column if not exists quantity_method text,     -- melhor metodo ja usado para este alimento
  add column if not exists n_corrections integer default 0,
  add column if not exists last_estimated numeric,   -- ultima estimativa da IA
  add column if not exists last_corrected numeric;   -- ultima correcao do atleta (null = aceitou)
