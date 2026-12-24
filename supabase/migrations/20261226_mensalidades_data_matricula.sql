-- ============================================================================
-- Migration: corrigir a data da matrícula atualiza o primeiro mês devido
-- Data: 2026-12-26
-- Pode ser executada mais de uma vez sem perder dados.
-- ============================================================================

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

-- Datas corrigidas antes deste ajuste. Primeiro mês já mudado à mão no Financeiro fica como está.
update public.matriculas m
set mes_inicio = public.mes_inicio_mensalidade(m.ano_letivo, m.data_matricula::text, null)
from (
  select distinct on (registro_id) registro_id, dados_depois
  from public.audit_log
  where tabela = 'matriculas' and acao = 'UPDATE' and dados_depois ? 'mes_inicio'
    and dados_antes ->> 'data_matricula' is distinct from dados_depois ->> 'data_matricula'
    and dados_antes ->> 'mes_inicio' is not distinct from dados_depois ->> 'mes_inicio'
  order by registro_id, id desc
) a
where a.registro_id::text = m.id::text and m.ano_letivo >= 2026
  and m.data_matricula::text = a.dados_depois ->> 'data_matricula'
  and m.mes_inicio::text = a.dados_depois ->> 'mes_inicio';
