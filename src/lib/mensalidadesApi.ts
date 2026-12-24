import { supabase } from "@/lib/supabase";
import type { Matricula } from "@/lib/api";
import { faltaCriarTabelas } from "@/lib/boletimApi";
import { CURRENT_YEAR } from "@/lib/constants";
import type { Ajuste, DadosMensalidade, Pagamento } from "@/lib/mensalidades";

export const PRIMEIRO_ANO = 2026;
export const ANOS_MENSALIDADES = Array.from({ length: Math.max(CURRENT_YEAR + 1 - PRIMEIRO_ANO, 0) + 1 }, (_, i) => PRIMEIRO_ANO + i).reverse();

export type MatriculaFinanceira = Omit<Matricula, "data_matricula"> & DadosMensalidade & {
  alunos: { nome: string; responsavelfinanceiro?: string | null };
  /** Saiu da escola, mas ninguém informou quando: as parcelas continuam contando. */
  faltaDataSaida: boolean;
};

const ERROS: Record<string, string> = {
  SEM_VALOR: "Defina o valor da mensalidade antes.",
  DATA_FUTURA: "A data do pagamento não pode ser no futuro.",
  PARCELA_FORA_DO_PERIODO: "Este mês está fora do período do aluno na escola.",
  ACIMA_DO_VALOR: "O valor passa do que falta pagar nesta parcela.",
  ABAIXO_DO_PAGO: "Esta parcela já tem pagamento maior que esse valor. Corrija ou exclua o pagamento antes.",
  MATRICULA_DILUIDA: "A matrícula está diluída nos meses. Desfaça a diluição antes de mudar este valor.",
  NADA_PARA_DILUIR: "Não há meses em aberto para receber o valor da matrícula.",
  DILUICAO_COM_PAGAMENTO: "Não dá para desfazer: já existe pagamento em um dos meses diluídos.",
  SAIDA_OBRIGATORIA: "O aluno saiu da escola: informe a data de saída.",
  PAGAMENTO_NAO_ENCONTRADO: "Este pagamento já foi excluído.",
};

export function erroMensalidade(e: unknown, padrao = "Não foi possível salvar. Verifique a internet e tente de novo."): string {
  if (faltaCriarTabelas(e)) return "O módulo de mensalidades ainda não foi ativado no banco de dados.";
  const codigo = (e as Error | null)?.message ?? "";
  return Object.entries(ERROS).find(([c]) => codigo.includes(c))?.[1] ?? padrao;
}

/** Excluir aluno ou matrícula com pagamento é recusado pelo banco. */
export const temPagamento = (e: unknown) =>
  (e as { code?: string } | null)?.code === "23503" && /mensalidade_pagamentos/.test((e as Error).message ?? "");
export const MENSAGEM_TEM_PAGAMENTO = "Não dá para excluir: existem mensalidades pagas registradas. Um administrador precisa excluir os pagamentos em Financeiro antes.";

const SAIU = ["Transferido", "Desistente"];
const CAMPOS = `*, alunos!inner(nome, status, responsavelfinanceiro, matriculas(ano_letivo)),
  ajustes:mensalidade_ajustes(parcela, valor, tipo, motivo),
  pagamentos:mensalidade_pagamentos(id, parcela, valor, data_pagamento, forma, observacao)`;

type Linha = Omit<MatriculaFinanceira, "alunos" | "faltaDataSaida"> & {
  alunos: MatriculaFinanceira["alunos"] & { status?: string | null; matriculas: { ano_letivo: number }[] };
};

export function montar(l: Linha): MatriculaFinanceira {
  const ultima = l.ano_letivo >= Math.max(...l.alunos.matriculas.map((m) => m.ano_letivo));
  return {
    ...l,
    valor_mensalidade: l.valor_mensalidade == null ? null : Number(l.valor_mensalidade),
    ajustes: l.ajustes.map((a: Ajuste) => ({ ...a, valor: Number(a.valor) })),
    pagamentos: l.pagamentos.map((p: Pagamento) => ({ ...p, valor: Number(p.valor) })),
    faltaDataSaida: !l.data_saida && (SAIU.includes(l.status) || (ultima && SAIU.includes(l.alunos.status ?? ""))),
  };
}

const chamar = async (funcao: string, parametros: Record<string, unknown>) => {
  const { error } = await supabase.rpc(funcao, parametros);
  if (error) throw error;
};

export interface DadosPagamento { id?: string; parcela: number; valor: number; data: string; forma: string; observacao: string }

export const mensalidadesApi = {
  doAno: async (ano: number) => {
    const { data, error } = await supabase.from("matriculas").select(CAMPOS).eq("ano_letivo", ano);
    if (error) throw error;
    return ((data || []) as unknown as Linha[]).map(montar).sort((a, b) => a.alunos.nome.localeCompare(b.alunos.nome, "pt-BR"));
  },
  doAluno: async (alunoId: string) => {
    const { data, error } = await supabase.from("matriculas").select(CAMPOS).eq("aluno_id", alunoId)
      .gte("ano_letivo", PRIMEIRO_ANO).order("ano_letivo", { ascending: false });
    if (error) throw error;
    return ((data || []) as unknown as Linha[]).map(montar);
  },
  salvarPagamento: (matriculaId: string, p: DadosPagamento) => chamar("salvar_pagamento_mensalidade", {
    p_id: p.id ?? null, p_matricula_id: matriculaId, p_parcela: p.parcela, p_valor: p.valor, p_data: p.data, p_forma: p.forma, p_observacao: p.observacao,
  }),
  excluirPagamento: async (id: string) => {
    const { error } = await supabase.from("mensalidade_pagamentos").delete().eq("id", id);
    if (error) throw error;
  },
  /** `null` volta ao valor do ano; zero isenta. */
  ajustar: (matriculaId: string, parcela: number, valor: number | null, motivo = "") =>
    chamar("ajustar_mensalidade", { p_matricula_id: matriculaId, p_parcela: parcela, p_valor: valor, p_motivo: motivo }),
  diluir: (matriculaId: string) => chamar("diluir_matricula", { p_matricula_id: matriculaId }),
  desfazerDiluicao: (matriculaId: string) => chamar("desfazer_diluicao", { p_matricula_id: matriculaId }),
  salvarCondicoes: (matriculaId: string, c: { valor: number; dia: number; mesInicio: number; dataSaida: string | null }) =>
    chamar("salvar_condicoes_mensalidade", { p_matricula_id: matriculaId, p_valor: c.valor, p_dia: c.dia, p_mes_inicio: c.mesInicio, p_data_saida: c.dataSaida }),
};
