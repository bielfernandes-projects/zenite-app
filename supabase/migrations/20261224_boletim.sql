-- ============================================================================
-- Migration: Ficha de Notas e Boletim
-- Data: 2026-12-24
-- Pode ser executada mais de uma vez sem perder dados.
-- ============================================================================

-- 1) Regras do ano letivo
create table if not exists public.boletim_config (
  id uuid primary key default gen_random_uuid(),
  ano_letivo int not null unique,
  media numeric(3,1) not null check (media > 0 and media <= 10),
  bimestres smallint not null default 4 check (bimestres between 1 and 6),
  created_at timestamptz not null default now()
);

-- 2) Provas que se repetem em cada bimestre (Parcial, Bimestral...)
create table if not exists public.avaliacoes (
  id uuid primary key default gen_random_uuid(),
  ano_letivo int not null references public.boletim_config (ano_letivo) on delete cascade,
  nome text not null check (btrim(nome) <> ''),
  created_at timestamptz not null default clock_timestamp(),
  unique (ano_letivo, nome)
);

-- 3) Matérias do ano, com as séries que as cursam
create table if not exists public.disciplinas (
  id uuid primary key default gen_random_uuid(),
  ano_letivo int not null references public.boletim_config (ano_letivo) on delete cascade,
  nome text not null check (btrim(nome) <> ''),
  series text[] not null default '{}',
  created_at timestamptz not null default clock_timestamp(),
  unique (ano_letivo, nome)
);

-- 4) Notas. Campo em branco é ausência de linha, nunca zero.
create table if not exists public.notas (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references public.matriculas (id) on delete cascade,
  disciplina_id uuid not null references public.disciplinas (id) on delete restrict,
  tipo text not null check (tipo in ('prova', 'recuperacao', 're_recuperacao')),
  bimestre smallint,
  avaliacao_id uuid references public.avaliacoes (id) on delete restrict,
  valor numeric(3,1) not null check (valor between 0 and 10),
  created_at timestamptz not null default now(),
  check ((tipo = 'prova') = (bimestre is not null)),
  check ((tipo = 'prova') = (avaliacao_id is not null))
);

create unique index if not exists notas_prova_unica
  on public.notas (matricula_id, disciplina_id, bimestre, avaliacao_id) where tipo = 'prova';
create unique index if not exists notas_recuperacao_unica
  on public.notas (matricula_id, disciplina_id, tipo) where tipo <> 'prova';
create index if not exists idx_notas_disciplina on public.notas (disciplina_id);
create index if not exists idx_notas_avaliacao  on public.notas (avaliacao_id);

-- 5) Resultado final confirmado pela secretaria (vazio = boletim aberto)
alter table public.matriculas
  add column if not exists resultado text check (resultado in ('Aprovado', 'Reprovado'));

-- 6) Acesso: somente equipe da escola
do $$
declare t text;
begin
  foreach t in array array['boletim_config', 'avaliacoes', 'disciplinas', 'notas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'staff_all_' || t, t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', 'staff_all_' || t, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop trigger if exists %I on public.%I', 'audit_' || t, t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_changes()', 'audit_' || t, t);
  end loop;
end $$;

-- 7) Grava, troca ou apaga (valor nulo) uma nota. Recusa boletim fechado.
create or replace function public.salvar_nota(
  p_matricula_id uuid,
  p_disciplina_id uuid,
  p_tipo text,
  p_bimestre int,
  p_avaliacao_id uuid,
  p_valor numeric
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  m public.matriculas%rowtype;
  v_nota uuid;
begin
  -- A trava na matrícula também evita que duas gravações da mesma nota se cruzem
  select * into m from public.matriculas where id = p_matricula_id for update;
  if not found then
    raise exception 'Matrícula não encontrada';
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

notify pgrst, 'reload schema';
