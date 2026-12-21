-- Ejecutar en SQL Editor de un proyecto Supabase dedicado al laboratorio.
begin;
create schema lab_private;
revoke all on schema lab_private from public, anon, authenticated;
grant usage on schema lab_private to authenticated;
-- Invitaciones de administrador custodiadas por el propietario, nunca públicas.
create table lab_private.admin_invites (
  email text primary key check (email = lower(trim(email)))
);
revoke all on lab_private.admin_invites from public, anon, authenticated;
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 100),
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);
create table public.activity_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_key text not null,
  value smallint not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, activity_key),
  check (
    (activity_key in ('mec-0','mec-1') and value between 0 and 4)
    or (activity_key in ('lab-0-0','lab-0-1','lab-0-4','lab-1-0','lab-1-1','lab-1-5','lab-1-6') and value in (0,1))
    or (activity_key ~* '^archivo-/[GE]-(0[3-9]|1[012])-[^/]{1,200}[.][[:alnum:]]{1,5}$' and value in (0,1))
  )
);
alter table public.profiles enable row level security;
alter table public.activity_progress enable row level security;
revoke all on public.profiles, public.activity_progress from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.activity_progress to authenticated;

-- No se concede UPDATE sobre profiles: únicamente el dueño del proyecto puede
-- asignar administradores mediante SQL / consola segura.
create function lab_private.is_lab_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'); $$;
revoke all on function lab_private.is_lab_admin() from public, anon;
grant execute on function lab_private.is_lab_admin() to authenticated;
create function lab_private.is_lab_student() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'student'); $$;
revoke all on function lab_private.is_lab_student() from public, anon;
grant execute on function lab_private.is_lab_student() to authenticated;

create policy "Perfil propio o administrador" on public.profiles
for select to authenticated using (id = (select auth.uid()) or (select lab_private.is_lab_admin()));
create policy "Avance propio o administrador" on public.activity_progress
for select to authenticated using (user_id = (select auth.uid()) or (select lab_private.is_lab_admin()));
create policy "Estudiante inserta avance propio" on public.activity_progress
for insert to authenticated with check (user_id = (select auth.uid()) and (select lab_private.is_lab_student()));
create policy "Estudiante actualiza avance propio" on public.activity_progress
for update to authenticated using (user_id = (select auth.uid()) and (select lab_private.is_lab_student()))
with check (user_id = (select auth.uid()) and (select lab_private.is_lab_student()));

-- El rol nunca se toma de los metadatos enviados por el usuario.
create function lab_private.create_lab_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id,display_name,role)
  values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'display_name'),100),''),'Estudiante'), 'student');
  return new;
end; $$;
revoke all on function lab_private.create_lab_profile() from public, anon, authenticated;
create trigger lab_new_user after insert on auth.users
for each row execute function lab_private.create_lab_profile();

-- Una invitación se consume exclusivamente cuando Auth confirma el correo.
-- Las cuentas autocreadas sin confirmación siguen siendo estudiantes.
create function lab_private.confirm_lab_admin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    delete from lab_private.admin_invites where email=lower(trim(new.email));
    if found then
      update public.profiles set role='admin' where id=new.id;
    end if;
  end if;
  return new;
end; $$;
revoke all on function lab_private.confirm_lab_admin() from public, anon, authenticated;
create trigger lab_confirmed_user after update of email_confirmed_at on auth.users
for each row execute function lab_private.confirm_lab_admin();

create function lab_private.touch_lab_progress() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;
create trigger lab_progress_timestamp before insert or update on public.activity_progress
for each row execute function lab_private.touch_lab_progress();
commit;

-- Después de que el docente se registre y confirme su correo:
-- update public.profiles set role='admin'
-- where id=(select id from auth.users where email='CORREO_DOCENTE' and email_confirmed_at is not null);
