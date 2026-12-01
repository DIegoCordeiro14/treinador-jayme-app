-- Coach EDN · APEX V14 — check-in de prontidão (M-20) e exames de imagem (M-21).
-- Aditiva: só cria tabelas, bucket e políticas novas. Idempotente.

-- ── M-20: check-in rápido antes do treino ──────────────────────────────────
create table if not exists public.readiness_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  checkin_date date not null default current_date,
  sleep_quality smallint check (sleep_quality between 1 and 3),   -- 1 ruim · 2 ok · 3 bom
  energy smallint check (energy between 1 and 3),                 -- 1 baixa · 2 normal · 3 alta
  soreness smallint check (soreness between 1 and 3),             -- 1 forte · 2 leve · 3 nenhuma
  discomfort_region text,
  session_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists readiness_checkins_user_date on public.readiness_checkins (user_id, checkin_date desc);
alter table public.readiness_checkins enable row level security;
drop policy if exists "Users manage own readiness checkins" on public.readiness_checkins;
create policy "Users manage own readiness checkins" on public.readiness_checkins
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── M-21: exames de imagem (arquivo + visualização; SEM interpretação automática) ──
create table if not exists public.medical_exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_type text not null default 'raio_x',          -- raio_x | ressonancia | tomografia | ultrassom | outro
  body_region text,
  side text,
  exam_date date,
  file_path text not null,
  file_name text,
  mime_type text,
  report_document_id uuid references public.physical_condition_documents(id) on delete set null, -- laudo associado
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists medical_exams_user on public.medical_exams (user_id, exam_date desc);
alter table public.medical_exams enable row level security;
drop policy if exists "Users manage own medical exams" on public.medical_exams;
create policy "Users manage own medical exams" on public.medical_exams
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('medical-exams', 'medical-exams', false, 26214400, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf','application/dicom'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "medical-exams owner read" on storage.objects;
drop policy if exists "medical-exams owner insert" on storage.objects;
drop policy if exists "medical-exams owner delete" on storage.objects;
create policy "medical-exams owner read" on storage.objects for select
  using (bucket_id = 'medical-exams' and owner = auth.uid());
create policy "medical-exams owner insert" on storage.objects for insert
  with check (bucket_id = 'medical-exams' and auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text);
create policy "medical-exams owner delete" on storage.objects for delete
  using (bucket_id = 'medical-exams' and owner = auth.uid());
