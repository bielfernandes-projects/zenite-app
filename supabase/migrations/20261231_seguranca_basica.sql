-- ============================================================================
-- Migration: segurança básica (visitante sem login, conta pendente e arquivos)
-- Data: 2026-12-31
-- Pode ser executada mais de uma vez. Não apaga dados nem arquivos.
-- ============================================================================

begin;

-- 1) Visitante sem login não toca em nada. A tela de login não lê tabelas.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text as nome, p.prorettype = 'trigger'::regtype as gatilho
           from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
             and p.proowner = (select oid from pg_roles where rolname = current_user)
  loop
    execute format('revoke execute on function %s from public, anon', f.nome);
    -- Função de gatilho roda sozinha; ninguém precisa chamá-la
    if f.gatilho then
      execute format('revoke execute on function %s from authenticated', f.nome);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.nome);
    end if;
  end loop;
end $$;

-- 2) A auditoria só é escrita pelas funções do banco, para ninguém forjar registro
drop policy if exists "Staff can insert audit log" on public.audit_log;

-- 3) Tabelas antigas, vazias e sem uso: qualquer conta podia gravar nelas
drop policy if exists "Permitir leitura de datasets da própria escola" on public.datasets;
drop policy if exists "Permitir inserção de datasets na própria escola" on public.datasets;
drop policy if exists "Permitir atualização de datasets da própria escola" on public.datasets;
drop policy if exists "Permitir deleção de datasets da própria escola" on public.datasets;
drop policy if exists "Permitir leitura de registros de seus datasets" on public.registros;
drop policy if exists "Permitir inserção de registros em seus datasets" on public.registros;
drop policy if exists "Permitir atualização de registros em seus datasets" on public.registros;
drop policy if exists "Permitir deleção de registros em seus datasets" on public.registros;

-- 4) Pasta "templates": o sistema não usa mais. Os arquivos ficam, só o painel do Supabase alcança.
update storage.buckets set public = false where id = 'templates';
drop policy if exists "Public Access for templates" on storage.objects;
drop policy if exists "Auth Upload for templates" on storage.objects;
drop policy if exists "Auth Update for templates" on storage.objects;
drop policy if exists "Auth Delete for templates" on storage.objects;

-- 5) Fotos de perfil: só imagem de até 5 MB, na própria pasta, de quem já foi liberado.
--    A foto continua abrindo pelo link; o que acaba é a listagem da pasta inteira.
update storage.buckets
set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
where id = 'avatars';
drop policy if exists "Public can view avatars" on storage.objects;
drop policy if exists "Users view own avatar" on storage.objects;
create policy "Users view own avatar" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users upload own avatar" on storage.objects;
create policy "Users upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
    and public.my_role() in ('admin', 'funcionario', 'professor'));
drop policy if exists "Users update own avatar" on storage.objects;
create policy "Users update own avatar" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
    and public.my_role() in ('admin', 'funcionario', 'professor'));

-- 6) A Direção também pode tirar o acesso: a pessoa volta para "pendente" e para de ver tudo na hora
create or replace function public.definir_perfil(p_usuario uuid, p_role text, p_turmas jsonb default '[]')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() or p_usuario = auth.uid() then raise exception 'SEM_PERMISSAO'; end if;
  if p_role is null or p_role not in ('admin', 'funcionario', 'professor', 'pendente') then raise exception 'PERFIL_INVALIDO'; end if;
  if p_role = 'professor' and jsonb_array_length(coalesce(p_turmas, '[]')) = 0 then raise exception 'SEM_TURMA'; end if;

  update public.profiles set role = p_role, updated_at = now() where id = p_usuario;
  if not found then raise exception 'USUARIO_NAO_ENCONTRADO'; end if;

  delete from public.professor_turmas where professor_id = p_usuario;
  if p_role = 'professor' then
    insert into public.professor_turmas (professor_id, serie, turno)
    select distinct p_usuario, t.serie, t.turno
    from jsonb_to_recordset(p_turmas) as t (serie text, turno text);
  end if;
end;
$$;

commit;

notify pgrst, 'reload schema';
