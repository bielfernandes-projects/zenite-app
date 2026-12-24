-- ============================================================================
-- Migration: quem saiu não deve o que vence do dia da saída em diante
-- Data: 2026-12-29
-- Antes, o mês da saída era cobrado inteiro. Pode ser executada mais de uma vez.
-- ============================================================================

create or replace function public.parcela_devida(m public.matriculas, p_parcela int) returns boolean
language sql immutable
as $$
  select p_parcela = 0 or (
    p_parcela >= coalesce(m.mes_inicio, 1)
    and (m.data_saida is null or make_date(m.ano_letivo, p_parcela, 1) - 1 + least(
      coalesce(m.dia_vencimento, 10)::int,
      extract(day from make_date(m.ano_letivo, p_parcela, 1) + interval '1 month' - interval '1 day')::int
    ) < m.data_saida)
  );
$$;
