-- ============================================================================
-- Migration: conta nova só entra depois que a Direção define o perfil
-- Data: 2026-12-27
-- Pode ser executada mais de uma vez. Quem já tem perfil continua com ele.
-- ============================================================================

-- 1) Perfil "pendente": não é equipe (is_staff), então o banco não mostra nada
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'funcionario', 'pendente'));
alter table public.profiles alter column role set default 'pendente';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    'pendente'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles for insert to authenticated
  with check (auth.uid() = id and role = 'pendente');

-- 2) Lista para a Direção, com o e-mail: o nome é escolhido por quem cria a conta
create or replace function public.listar_usuarios()
returns table (id uuid, display_name text, role text, email text, email_confirmado boolean, criado_em timestamptz)
language sql
security definer
stable
set search_path = public
as $$
  select p.id, p.display_name, p.role, u.email::text, u.email_confirmed_at is not null, u.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where public.is_admin()
  order by p.role = 'pendente' desc, p.display_name;
$$;
revoke execute on function public.listar_usuarios() from public, anon;
grant execute on function public.listar_usuarios() to authenticated;

-- 3) Os totais do dashboard ignoravam as regras de acesso; agora seguem as de alunos e matrículas
alter function public.dashboard_metrics(int) security invoker;
alter function public.dashboard_por_serie(int) security invoker;
alter function public.dashboard_genero_serie_turno(int) security invoker;

create or replace function public.log_operacao(p_acao text, p_tabela text, p_registro_id text default null, p_metadados jsonb default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_log (user_id, acao, tabela, registro_id, metadados)
  select auth.uid(), p_acao, p_tabela, p_registro_id, p_metadados
  where public.is_staff();
$$;

notify pgrst, 'reload schema';
