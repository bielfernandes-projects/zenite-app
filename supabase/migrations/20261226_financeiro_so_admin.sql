-- ============================================================================
-- Migration: módulo financeiro somente para administradores
-- Data: 2026-12-26
-- Pode ser executada mais de uma vez.
-- ============================================================================

-- 1) Só admin lê, cria, altera ou exclui dados do financeiro
do $$
declare t text;
begin
  foreach t in array array['produtos', 'recibos', 'mensalidade_ajustes', 'mensalidade_pagamentos'] loop
    execute format('drop policy if exists %I on public.%I', 'staff_all_' || t, t);
    execute format('drop policy if exists %I on public.%I', 'admin_all_' || t, t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', 'admin_all_' || t, t);
  end loop;
end $$;

-- 2) Todas as funções de mensalidade passam por aqui
create or replace function public.travar_matricula(p_matricula_id uuid) returns public.matriculas
language plpgsql
set search_path = public
as $$
declare m public.matriculas%rowtype;
begin
  if not public.is_admin() then raise exception 'SEM_PERMISSAO'; end if;
  select * into m from public.matriculas where id = p_matricula_id for update;
  if not found then raise exception 'MATRICULA_NAO_ENCONTRADA'; end if;
  return m;
end;
$$;

-- 3) A secretaria continua editando a matrícula, mas não as condições já definidas.
--    Condição vazia ainda pode ser completada pelo cadastro do aluno.
create or replace function public.proteger_condicoes_mensalidade() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() and (
    (old.valor_mensalidade is not null and new.valor_mensalidade is distinct from old.valor_mensalidade)
    or (old.dia_vencimento is not null and new.dia_vencimento is distinct from old.dia_vencimento)
    or (old.mes_inicio is not null and new.mes_inicio is distinct from old.mes_inicio)
  ) then
    raise exception 'SEM_PERMISSAO';
  end if;
  return new;
end;
$$;
drop trigger if exists proteger_condicoes_mensalidade on public.matriculas;
create trigger proteger_condicoes_mensalidade before update on public.matriculas
  for each row execute function public.proteger_condicoes_mensalidade();

-- 4) Ninguém vira admin sozinho: conta nova é sempre funcionário, e um admin
--    promove em "Usuários". Antes, o próprio cadastro podia pedir o perfil admin.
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
    'funcionario'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles for insert to authenticated
  with check (auth.uid() = id and role = 'funcionario');

notify pgrst, 'reload schema';
