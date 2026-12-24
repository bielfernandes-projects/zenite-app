-- ============================================================================
-- Migration: bolsista integral no cadastro do aluno
-- Data: 2026-12-28
-- Mensalidade zero já significa ano todo isento; a marca só define esse valor.
-- Pode ser executada mais de uma vez sem perder dados.
-- ============================================================================

alter table public.alunos add column if not exists bolsista_integral boolean not null default false;

-- 1) Matrícula nova de bolsista já nasce com mensalidade zero
create or replace function public.preencher_condicoes_mensalidade() returns trigger
language plpgsql
set search_path = public
as $$
declare a public.alunos%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.ano_letivo >= 2026 then
      select * into a from public.alunos where id = new.aluno_id;
      new.valor_mensalidade := coalesce(new.valor_mensalidade, case when a.bolsista_integral then 0 else nullif(a.valormensalidade, 0) end);
      new.dia_vencimento := coalesce(new.dia_vencimento, case when a.datadovencimento between 1 and 31 then a.datadovencimento end);
      new.mes_inicio := coalesce(new.mes_inicio, public.mes_inicio_mensalidade(new.ano_letivo, new.data_matricula::text, a.datadamatricula::text));
    end if;
  else
    if new.status is distinct from old.status then
      if new.status = 'Ativo' then
        new.data_saida := null;
      elsif new.status in ('Transferido', 'Desistente') then
        new.data_saida := coalesce(new.data_saida, public.hoje_escola());
      end if;
    end if;
    -- Data corrigida à mão vale sozinha: a do cadastro pode ser de outro ano
    if new.ano_letivo >= 2026 and (new.data_matricula is distinct from old.data_matricula or new.ano_letivo is distinct from old.ano_letivo) then
      new.mes_inicio := public.mes_inicio_mensalidade(new.ano_letivo, new.data_matricula::text, null);
    end if;
  end if;
  return new;
end;
$$;

-- 2) Só a Direção marca ou desmarca
create or replace function public.proteger_bolsa() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin()
    and new.bolsista_integral is distinct from (case when tg_op = 'UPDATE' then old.bolsista_integral else false end) then
    raise exception 'SEM_PERMISSAO';
  end if;
  return new;
end;
$$;
drop trigger if exists proteger_bolsa on public.alunos;
create trigger proteger_bolsa before insert or update on public.alunos
  for each row execute function public.proteger_bolsa();

-- 3) Marcar ou desmarcar vale do ano atual em diante, e só para matrícula sem
--    pagamento. Ano antigo só muda se estava sem valor definido.
create or replace function public.bolsa_para_mensalidade() returns trigger
language plpgsql
set search_path = public
as $$
declare v_ano int := extract(year from public.hoje_escola());
begin
  if new.bolsista_integral then
    update public.matriculas m set valor_mensalidade = 0
    where m.aluno_id = new.id and m.ano_letivo >= 2026
      and (m.valor_mensalidade is null or m.ano_letivo >= v_ano)
      and not exists (select 1 from public.mensalidade_pagamentos where matricula_id = m.id);
  else
    update public.matriculas m set valor_mensalidade = nullif(new.valormensalidade, 0)
    where m.aluno_id = new.id and m.ano_letivo >= greatest(v_ano, 2026) and m.valor_mensalidade = 0
      and not exists (select 1 from public.mensalidade_pagamentos where matricula_id = m.id);
  end if;
  return new;
end;
$$;
drop trigger if exists bolsa_para_mensalidade on public.alunos;
create trigger bolsa_para_mensalidade after update on public.alunos
  for each row when (new.bolsista_integral is distinct from old.bolsista_integral)
  execute function public.bolsa_para_mensalidade();

notify pgrst, 'reload schema';
