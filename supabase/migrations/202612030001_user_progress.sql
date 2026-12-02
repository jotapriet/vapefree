-- Ejecutar como migración en el proyecto gratuito de Supabase.
begin;
create table if not exists public.user_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  document jsonb,
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  constraint progress_document_shape check (
    document is null or (jsonb_typeof(document) = 'object'
      and document->>'version' = '1'
      and jsonb_typeof(document->'profile') = 'object'
      and jsonb_typeof(document->'cravings') = 'array'
      and octet_length(document::text) <= 2000000)
  )
);
alter table public.user_progress enable row level security;
alter table public.user_progress force row level security;
revoke all on table public.user_progress from anon, authenticated;
grant select on table public.user_progress to authenticated;
create policy "Read own progress" on public.user_progress
  for select to authenticated using ((select auth.uid()) = user_id);

-- Único camino de escritura: identidad obtenida de la sesión y comparación
-- atómica de revisión. No admite user_id proporcionado por el navegador.
create or replace function public.save_progress(p_document jsonb, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  saved public.user_progress;
begin
  if owner_id is null or coalesce(auth.jwt()->>'is_anonymous','false') = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid revision' using errcode = '22023';
  end if;
  if p_expected_revision = 0 then
    insert into public.user_progress(user_id,document,revision)
      values(owner_id,p_document,1)
      on conflict (user_id) do nothing returning * into saved;
  else
    update public.user_progress
      set document=p_document, revision=revision+1, updated_at=now()
      where user_id=owner_id and revision=p_expected_revision
      returning * into saved;
  end if;
  if saved.user_id is null then
    raise exception 'VF_CONFLICT' using errcode = 'P0001';
  end if;
  return jsonb_build_object('document',saved.document,'revision',saved.revision,'updated_at',saved.updated_at);
end;
$$;
revoke all on function public.save_progress(jsonb,integer) from public, anon, authenticated;
grant execute on function public.save_progress(jsonb,integer) to authenticated;
comment on column public.user_progress.document is 'NULL es un borrado con revisión: impide que un dispositivo antiguo resucite el progreso sin resolver un conflicto.';
commit;
