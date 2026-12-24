-- ============================================================================
-- Migration: perfil Professor(a), limitado às próprias turmas (série e turno)
-- Data: 2026-12-30
-- Rodar ANTES de publicar a versão nova do site. A versão anterior continua funcionando.
-- Pode ser executada mais de uma vez. Quem já tem perfil continua com ele.
-- ============================================================================

begin;

-- 1) Novo perfil. Não é equipe (is_staff): só vê o que está liberado aqui embaixo.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'funcionario', 'professor', 'pendente'));

-- 2) Turmas de cada professor(a). Só se grava por definir_perfil.
create table if not exists public.professor_turmas (
  id uuid primary key default gen_random_uuid(),
  professor_id uuid not null references public.profiles (id) on delete cascade,
  serie text not null check (btrim(serie) <> ''),
  turno text not null check (turno in ('Manhã', 'Tarde')),
  created_at timestamptz not null default now(),
  unique (professor_id, serie, turno)
);
alter table public.professor_turmas enable row level security;
revoke all on public.professor_turmas from anon, authenticated;
grant select on public.professor_turmas to authenticated;
drop policy if exists "Ver turmas" on public.professor_turmas;
create policy "Ver turmas" on public.professor_turmas for select to authenticated
  using (professor_id = auth.uid() or public.is_admin());
drop trigger if exists audit_professor_turmas on public.professor_turmas;
create trigger audit_professor_turmas after insert or update or delete on public.professor_turmas
  for each row execute function public.audit_changes();

-- 3) A Direção define perfil e turmas de uma vez só, tudo ou nada
create or replace function public.definir_perfil(p_usuario uuid, p_role text, p_turmas jsonb default '[]')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() or p_usuario = auth.uid() then raise exception 'SEM_PERMISSAO'; end if;
  if p_role is null or p_role not in ('admin', 'funcionario', 'professor') then raise exception 'PERFIL_INVALIDO'; end if;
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
revoke execute on function public.definir_perfil(uuid, text, jsonb) from public, anon;
grant execute on function public.definir_perfil(uuid, text, jsonb) to authenticated;

drop function if exists public.listar_usuarios();
create function public.listar_usuarios()
returns table (id uuid, display_name text, role text, email text, email_confirmado boolean, criado_em timestamptz, turmas jsonb)
language sql
security definer
stable
set search_path = public
as $$
  select p.id, p.display_name, p.role, u.email::text, u.email_confirmed_at is not null, u.created_at,
    coalesce((
      select jsonb_agg(jsonb_build_object('serie', t.serie, 'turno', t.turno))
      from public.professor_turmas t where t.professor_id = p.id
    ), '[]')
  from public.profiles p
  join auth.users u on u.id = p.id
  where public.is_admin()
  order by p.role = 'pendente' desc, p.display_name;
$$;
revoke execute on function public.listar_usuarios() from public, anon;
grant execute on function public.listar_usuarios() to authenticated;

-- 4) Quem vê cada turma: a equipe vê todas; o professor(a), as dele(a)
create or replace function public.pode_ver_turma(p_serie text, p_turno text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select public.is_staff() or exists (
    select 1
    from public.professor_turmas t
    join public.profiles p on p.id = t.professor_id and p.role = 'professor'
    where t.professor_id = auth.uid() and t.serie = p_serie and t.turno = p_turno
  );
$$;
revoke execute on function public.pode_ver_turma(text, text) from public, anon;
grant execute on function public.pode_ver_turma(text, text) to authenticated;

create or replace function public.pode_ver_matricula(p_matricula_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.matriculas m
    where m.id = p_matricula_id and public.pode_ver_turma(m.serie, m.turno)
  );
$$;
revoke execute on function public.pode_ver_matricula(uuid) from public, anon;
grant execute on function public.pode_ver_matricula(uuid) to authenticated;

-- 5) Início e Boletim. O professor(a) não lê matriculas nem alunos direto: elas têm
--    mensalidade, CPF e endereço. Estas funções entregam só o necessário.
create or replace function public.matriculas_visiveis(p_ano_letivo int default null)
returns table (id uuid, aluno_id uuid, ano_letivo int, serie text, turno text, status text, resultado text, nome text)
language sql
security definer
stable
set search_path = public
as $$
  select m.id, m.aluno_id, m.ano_letivo::int, m.serie::text, m.turno::text, m.status::text, m.resultado, a.nome::text
  from public.matriculas m
  join public.alunos a on a.id = m.aluno_id
  where (p_ano_letivo is null or m.ano_letivo = p_ano_letivo)
    and public.pode_ver_turma(m.serie, m.turno);
$$;
revoke execute on function public.matriculas_visiveis(int) from public, anon;
grant execute on function public.matriculas_visiveis(int) to authenticated;

-- Uma linha por matrícula, para não esbarrar no limite de 1000 linhas
create or replace function public.notas_do_ano(p_ano_letivo int)
returns table (id uuid, notas jsonb)
language sql
security definer
stable
set search_path = public
as $$
  select m.id, coalesce((
    select jsonb_agg(jsonb_build_object(
      'disciplina_id', n.disciplina_id, 'tipo', n.tipo, 'bimestre', n.bimestre,
      'avaliacao_id', n.avaliacao_id, 'valor', n.valor))
    from public.notas n where n.matricula_id = m.id
  ), '[]')
  from public.matriculas m
  where m.ano_letivo = p_ano_letivo and public.pode_ver_turma(m.serie, m.turno);
$$;
revoke execute on function public.notas_do_ano(int) from public, anon;
grant execute on function public.notas_do_ano(int) to authenticated;

create or replace function public.dashboard_genero_serie_turno(p_ano_letivo int)
returns table (serie text, turno text, masculino bigint, feminino bigint, nao_informado bigint)
language sql
security definer
stable
set search_path = public
as $$
  select
    m.serie,
    m.turno,
    count(*) filter (where a.genero = 'Masculino')::bigint,
    count(*) filter (where a.genero = 'Feminino')::bigint,
    count(*) filter (where a.genero is null or a.genero not in ('Masculino', 'Feminino'))::bigint
  from public.matriculas m
  join public.alunos a on a.id = m.aluno_id
  where m.ano_letivo = p_ano_letivo
    and m.status = 'Ativo'
    and public.pode_ver_turma(m.serie, m.turno)
  group by m.serie, m.turno
  order by m.turno, m.serie;
$$;
revoke execute on function public.dashboard_genero_serie_turno(int) from public, anon;
grant execute on function public.dashboard_genero_serie_turno(int) to authenticated;

-- 6) Professor(a) só lê as regras do boletim e as notas das próprias turmas
do $$
declare t text;
begin
  foreach t in array array['boletim_config', 'avaliacoes', 'disciplinas'] loop
    execute format('drop policy if exists %I on public.%I', 'professor_select_' || t, t);
    execute format('create policy %I on public.%I for select to authenticated using (public.my_role() = ''professor'')', 'professor_select_' || t, t);
  end loop;
end $$;
drop policy if exists professor_select_notas on public.notas;
create policy professor_select_notas on public.notas for select to authenticated
  using (public.pode_ver_matricula(matricula_id));

-- 7) Nota: agora a própria função confere quem pode, porque o professor(a) não altera
--    matrículas nem a tabela de notas direto. O resto é igual ao que era.
create or replace function public.salvar_nota(
  p_matricula_id uuid,
  p_disciplina_id uuid,
  p_tipo text,
  p_bimestre int,
  p_avaliacao_id uuid,
  p_valor numeric
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matriculas%rowtype;
  v_nota uuid;
begin
  if not public.pode_ver_matricula(p_matricula_id) then
    raise exception 'SEM_PERMISSAO';
  end if;
  -- A trava na matrícula também evita que duas gravações da mesma nota se cruzem
  select * into m from public.matriculas where id = p_matricula_id for update;
  -- De novo, já com a trava: a turma pode ter mudado enquanto esperava
  if not found or not public.pode_ver_turma(m.serie, m.turno) then
    raise exception 'SEM_PERMISSAO';
  end if;
  if m.resultado is not null or m.status = 'Transferido' then
    raise exception 'BOLETIM_FECHADO';
  end if;

  select id into v_nota from public.notas
  where matricula_id = p_matricula_id
    and disciplina_id = p_disciplina_id
    and tipo = p_tipo
    and bimestre is not distinct from p_bimestre
    and avaliacao_id is not distinct from p_avaliacao_id;

  if p_valor is null then
    delete from public.notas where id = v_nota;
  elsif v_nota is null then
    insert into public.notas (matricula_id, disciplina_id, tipo, bimestre, avaliacao_id, valor)
    values (p_matricula_id, p_disciplina_id, p_tipo, p_bimestre, p_avaliacao_id, p_valor);
  else
    update public.notas set valor = p_valor where id = v_nota;
  end if;
end;
$$;
revoke execute on function public.salvar_nota(uuid, uuid, text, int, uuid, numeric) from public, anon;
grant execute on function public.salvar_nota(uuid, uuid, text, int, uuid, numeric) to authenticated;

-- 8) Impressão de boletim pelo professor(a) também entra na auditoria
create or replace function public.log_operacao(p_acao text, p_tabela text, p_registro_id text default null, p_metadados jsonb default null)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_log (user_id, acao, tabela, registro_id, metadados)
  select auth.uid(), p_acao, p_tabela, p_registro_id, p_metadados
  where public.is_staff() or public.my_role() = 'professor';
$$;

commit;

notify pgrst, 'reload schema';
