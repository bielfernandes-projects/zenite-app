-- ============================================================================
-- Migration: Mensalidades (acompanhamento financeiro por aluno)
-- Data: 2026-12-25
-- Pode ser executada mais de uma vez sem perder dados.
-- Parcela 0 = Matrícula; 1 a 12 = janeiro a dezembro.
-- ============================================================================

-- 1) Condições do ano, guardadas na matrícula para um reajuste não mudar anos anteriores
alter table public.matriculas
  add column if not exists valor_mensalidade numeric(10,2) check (valor_mensalidade >= 0),
  add column if not exists dia_vencimento smallint check (dia_vencimento between 1 and 31),
  add column if not exists mes_inicio smallint check (mes_inicio between 1 and 12),
  add column if not exists data_saida date;

-- 2) Parcelas com valor diferente do valor do ano
create table if not exists public.mensalidade_ajustes (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references public.matriculas (id) on delete cascade,
  parcela smallint not null check (parcela between 0 and 12),
  valor numeric(10,2) not null check (valor >= 0),
  tipo text not null default 'ajuste' check (tipo in ('ajuste', 'diluicao')),
  -- Ajuste que já existia antes da diluição, para poder desfazer
  valor_anterior numeric(10,2),
  motivo text,
  created_at timestamptz not null default now(),
  unique (matricula_id, parcela)
);

-- 3) Pagamentos recebidos. "restrict": quem tem pagamento não pode ser excluído
create table if not exists public.mensalidade_pagamentos (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references public.matriculas (id) on delete restrict,
  parcela smallint not null check (parcela between 0 and 12),
  valor numeric(10,2) not null check (valor > 0),
  data_pagamento date not null,
  forma text not null check (forma in ('Pix', 'Dinheiro', 'Cartão', 'Transferência', 'Boleto', 'Outro')),
  observacao text,
  created_at timestamptz not null default now()
);
create index if not exists idx_mensalidade_pagamentos_matricula
  on public.mensalidade_pagamentos (matricula_id, parcela);

-- 4) Acesso: equipe lê e exclui pagamento; o resto só pelas funções abaixo, que conferem os limites
do $$
declare t text;
begin
  foreach t in array array['mensalidade_ajustes', 'mensalidade_pagamentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'staff_all_' || t, t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', 'staff_all_' || t, t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop trigger if exists %I on public.%I', 'audit_' || t, t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_changes()', 'audit_' || t, t);
  end loop;
end $$;
grant delete on public.mensalidade_pagamentos to authenticated;

-- 5) Primeiro mês devido: vale a data mais antiga entre a matrícula e o cadastro
create or replace function public.mes_inicio_mensalidade(p_ano int, p_matricula text, p_cadastro text)
returns smallint
language sql
immutable
as $$
  select case
    when d is null or left(d, 4)::int < p_ano then 1
    when left(d, 4)::int > p_ano then 12
    else substr(d, 6, 2)::int
  end::smallint
  from (select least(substring(p_matricula from '^\d{4}-\d{2}-\d{2}'), substring(p_cadastro from '^\d{4}-\d{2}-\d{2}')) as d) x;
$$;

create or replace function public.hoje_escola() returns date
language sql stable as $$ select (now() at time zone 'America/Fortaleza')::date $$;

-- 6) Toda matrícula nova nasce com as condições do cadastro; mudança de status marca a saída
create or replace function public.preencher_condicoes_mensalidade() returns trigger
language plpgsql
set search_path = public
as $$
declare a public.alunos%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.ano_letivo >= 2026 then
      select * into a from public.alunos where id = new.aluno_id;
      new.valor_mensalidade := coalesce(new.valor_mensalidade, nullif(a.valormensalidade, 0));
      new.dia_vencimento := coalesce(new.dia_vencimento, case when a.datadovencimento between 1 and 31 then a.datadovencimento end);
      new.mes_inicio := coalesce(new.mes_inicio, public.mes_inicio_mensalidade(new.ano_letivo, new.data_matricula::text, a.datadamatricula::text));
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'Ativo' then
      new.data_saida := null;
    elsif new.status in ('Transferido', 'Desistente') then
      new.data_saida := coalesce(new.data_saida, public.hoje_escola());
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists condicoes_mensalidade on public.matriculas;
create trigger condicoes_mensalidade before insert or update on public.matriculas
  for each row execute function public.preencher_condicoes_mensalidade();

-- 7) O cadastro completa matrícula sem valor e avisa a saída da matrícula mais recente
create or replace function public.cadastro_para_mensalidade() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.valormensalidade > 0 and new.valormensalidade is distinct from old.valormensalidade then
    update public.matriculas set valor_mensalidade = new.valormensalidade
    where aluno_id = new.id and ano_letivo >= 2026 and valor_mensalidade is null;
  end if;
  if new.datadovencimento between 1 and 31 and new.datadovencimento is distinct from old.datadovencimento then
    update public.matriculas set dia_vencimento = new.datadovencimento
    where aluno_id = new.id and ano_letivo >= 2026 and dia_vencimento is null;
  end if;
  if new.status is distinct from old.status then
    update public.matriculas m
    set data_saida = case when new.status in ('Transferido', 'Desistente') then coalesce(m.data_saida, public.hoje_escola()) end
    where m.aluno_id = new.id and m.status = 'Ativo'
      and m.ano_letivo = (select max(ano_letivo) from public.matriculas where aluno_id = new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists cadastro_para_mensalidade on public.alunos;
create trigger cadastro_para_mensalidade after update on public.alunos
  for each row execute function public.cadastro_para_mensalidade();

-- 8) Matrículas de 2026 em diante que já existiam
update public.matriculas m
set valor_mensalidade = coalesce(m.valor_mensalidade, nullif(a.valormensalidade, 0)),
    dia_vencimento = coalesce(m.dia_vencimento, case when a.datadovencimento between 1 and 31 then a.datadovencimento end),
    mes_inicio = case
      -- Aluno importado: a data da matrícula é só o dia da importação
      when substring(a.datadamatricula::text from '^\d{4}-\d{2}-\d{2}') is null
        and left(m.data_matricula::text, 10) = left(a.criado_em::text, 10) then 1
      else public.mes_inicio_mensalidade(m.ano_letivo, m.data_matricula::text, a.datadamatricula::text)
    end
from public.alunos a
where a.id = m.aluno_id and m.ano_letivo >= 2026 and m.mes_inicio is null;

-- 9) Valor de uma parcela
create or replace function public.valor_da_parcela(m public.matriculas, p_parcela int) returns numeric
language sql stable
set search_path = public
as $$
  select coalesce((select valor from public.mensalidade_ajustes where matricula_id = m.id and parcela = p_parcela), m.valor_mensalidade);
$$;

-- A parcela faz parte do período em que o aluno esteve na escola?
create or replace function public.parcela_devida(m public.matriculas, p_parcela int) returns boolean
language sql immutable
as $$
  select p_parcela = 0 or (
    p_parcela >= coalesce(m.mes_inicio, 1)
    and (m.data_saida is null or make_date(m.ano_letivo, p_parcela, 1) <= m.data_saida)
  );
$$;

create or replace function public.travar_matricula(p_matricula_id uuid) returns public.matriculas
language plpgsql
set search_path = public
as $$
declare m public.matriculas%rowtype;
begin
  if not public.is_staff() then raise exception 'SEM_PERMISSAO'; end if;
  select * into m from public.matriculas where id = p_matricula_id for update;
  if not found then raise exception 'MATRICULA_NAO_ENCONTRADA'; end if;
  return m;
end;
$$;

-- 10) Lança (p_id nulo) ou corrige um pagamento
create or replace function public.salvar_pagamento_mensalidade(
  p_id uuid, p_matricula_id uuid, p_parcela int, p_valor numeric, p_data date, p_forma text, p_observacao text
) returns void
language plpgsql security definer
set search_path = public
as $$
declare
  m public.matriculas%rowtype;
  v_valor numeric := round(p_valor, 2);
  v_pago numeric;
begin
  m := public.travar_matricula(p_matricula_id);
  if m.valor_mensalidade is null then raise exception 'SEM_VALOR'; end if;
  if p_data > public.hoje_escola() then raise exception 'DATA_FUTURA'; end if;
  if p_id is null and not public.parcela_devida(m, p_parcela) then raise exception 'PARCELA_FORA_DO_PERIODO'; end if;

  select coalesce(sum(valor), 0) into v_pago from public.mensalidade_pagamentos
  where matricula_id = m.id and parcela = p_parcela and id is distinct from p_id;
  if v_pago + v_valor > public.valor_da_parcela(m, p_parcela) then raise exception 'ACIMA_DO_VALOR'; end if;

  if p_id is null then
    insert into public.mensalidade_pagamentos (matricula_id, parcela, valor, data_pagamento, forma, observacao)
    values (m.id, p_parcela, v_valor, p_data, p_forma, nullif(btrim(p_observacao), ''));
  else
    update public.mensalidade_pagamentos
    set valor = v_valor, data_pagamento = p_data, forma = p_forma, observacao = nullif(btrim(p_observacao), '')
    where id = p_id and matricula_id = m.id and parcela = p_parcela;
    if not found then raise exception 'PAGAMENTO_NAO_ENCONTRADO'; end if;
  end if;
end;
$$;

-- 11) Troca o valor de uma parcela (zero = isenta; nulo = volta ao valor do ano)
create or replace function public.ajustar_mensalidade(p_matricula_id uuid, p_parcela int, p_valor numeric, p_motivo text) returns void
language plpgsql security definer
set search_path = public
as $$
declare m public.matriculas%rowtype;
begin
  m := public.travar_matricula(p_matricula_id);
  if m.valor_mensalidade is null then raise exception 'SEM_VALOR'; end if;
  if exists (select 1 from public.mensalidade_ajustes where matricula_id = m.id and parcela = p_parcela and tipo = 'diluicao') then
    raise exception 'MATRICULA_DILUIDA';
  end if;
  if coalesce(round(p_valor, 2), m.valor_mensalidade) < (
    select coalesce(sum(valor), 0) from public.mensalidade_pagamentos where matricula_id = m.id and parcela = p_parcela
  ) then
    raise exception 'ABAIXO_DO_PAGO';
  end if;

  if p_valor is null then
    delete from public.mensalidade_ajustes where matricula_id = m.id and parcela = p_parcela;
  else
    insert into public.mensalidade_ajustes (matricula_id, parcela, valor, motivo)
    values (m.id, p_parcela, round(p_valor, 2), nullif(btrim(p_motivo), ''))
    on conflict (matricula_id, parcela) do update set valor = excluded.valor, motivo = excluded.motivo;
  end if;
end;
$$;

-- 12) Divide a Matrícula entre os meses devidos, sem pagamento e não isentos; a sobra vai no último
create or replace function public.diluir_matricula(p_matricula_id uuid) returns void
language plpgsql security definer
set search_path = public
as $$
declare
  m public.matriculas%rowtype;
  v_total numeric;
  v_meses int[];
  v_parte numeric;
begin
  m := public.travar_matricula(p_matricula_id);
  if m.valor_mensalidade is null then raise exception 'SEM_VALOR'; end if;
  if exists (select 1 from public.mensalidade_ajustes where matricula_id = m.id and tipo = 'diluicao') then
    raise exception 'MATRICULA_DILUIDA';
  end if;
  if exists (select 1 from public.mensalidade_pagamentos where matricula_id = m.id and parcela = 0) then
    raise exception 'ABAIXO_DO_PAGO';
  end if;

  v_total := public.valor_da_parcela(m, 0);
  select array_agg(p order by p) into v_meses from generate_series(1, 12) p
  where public.parcela_devida(m, p) and public.valor_da_parcela(m, p) > 0
    and not exists (select 1 from public.mensalidade_pagamentos where matricula_id = m.id and parcela = p);
  if v_meses is null or v_total = 0 then raise exception 'NADA_PARA_DILUIR'; end if;
  v_parte := trunc(v_total / cardinality(v_meses), 2);

  insert into public.mensalidade_ajustes as aj (matricula_id, parcela, valor, tipo)
  select m.id, p,
    case when p = 0 then 0
      else public.valor_da_parcela(m, p) + v_parte
        + case when p = v_meses[cardinality(v_meses)] then v_total - v_parte * cardinality(v_meses) else 0 end
    end,
    'diluicao'
  from unnest(0 || v_meses) p
  on conflict (matricula_id, parcela) do update
    set valor_anterior = aj.valor, valor = excluded.valor, tipo = 'diluicao';
end;
$$;

create or replace function public.desfazer_diluicao(p_matricula_id uuid) returns void
language plpgsql security definer
set search_path = public
as $$
declare m public.matriculas%rowtype;
begin
  m := public.travar_matricula(p_matricula_id);
  if exists (
    select 1 from public.mensalidade_ajustes a
    join public.mensalidade_pagamentos p using (matricula_id, parcela)
    where a.matricula_id = m.id and a.tipo = 'diluicao'
  ) then
    raise exception 'DILUICAO_COM_PAGAMENTO';
  end if;
  delete from public.mensalidade_ajustes where matricula_id = m.id and tipo = 'diluicao' and valor_anterior is null;
  update public.mensalidade_ajustes set valor = valor_anterior, valor_anterior = null, tipo = 'ajuste'
  where matricula_id = m.id and tipo = 'diluicao';
end;
$$;

-- 13) Condições do ano. Parcela que já tem pagamento mantém o valor que tinha
create or replace function public.salvar_condicoes_mensalidade(
  p_matricula_id uuid, p_valor numeric, p_dia int, p_mes_inicio int, p_data_saida date
) returns void
language plpgsql security definer
set search_path = public
as $$
declare
  m public.matriculas%rowtype;
  v_valor numeric := round(p_valor, 2);
begin
  m := public.travar_matricula(p_matricula_id);
  if v_valor is null then raise exception 'SEM_VALOR'; end if;
  if m.status <> 'Ativo' and p_data_saida is null and m.data_saida is not null then raise exception 'SAIDA_OBRIGATORIA'; end if;
  if v_valor is distinct from m.valor_mensalidade or p_mes_inicio is distinct from m.mes_inicio::int then
    if exists (select 1 from public.mensalidade_ajustes where matricula_id = m.id and tipo = 'diluicao') then
      raise exception 'MATRICULA_DILUIDA';
    end if;
  end if;
  if v_valor is distinct from m.valor_mensalidade then
    insert into public.mensalidade_ajustes (matricula_id, parcela, valor, motivo)
    select distinct m.id, parcela, m.valor_mensalidade, 'Valor anterior ao reajuste'
    from public.mensalidade_pagamentos where matricula_id = m.id
    on conflict (matricula_id, parcela) do nothing;
  end if;
  update public.matriculas
  set valor_mensalidade = v_valor, dia_vencimento = p_dia, mes_inicio = p_mes_inicio, data_saida = p_data_saida
  where id = m.id;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'travar_matricula(uuid)',
    'salvar_pagamento_mensalidade(uuid, uuid, int, numeric, date, text, text)',
    'ajustar_mensalidade(uuid, int, numeric, text)',
    'diluir_matricula(uuid)',
    'desfazer_diluicao(uuid)',
    'salvar_condicoes_mensalidade(uuid, numeric, int, int, date)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
