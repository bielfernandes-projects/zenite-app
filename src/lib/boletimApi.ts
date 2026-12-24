import { supabase } from "@/lib/supabase";
import type { Matricula } from "@/lib/api";
import type { Avaliacao, CampoDaNota, Disciplina, Nota, RegrasBoletim, Resultado } from "@/lib/boletim";
import { CURRENT_YEAR } from "@/lib/constants";

export interface RegrasDoAno extends RegrasBoletim { disciplinas: Disciplina[] }

export type MatriculaDoBoletim = Pick<Matricula, "id" | "aluno_id" | "ano_letivo" | "serie" | "turno" | "status"> & { resultado?: Resultado | null; alunos: { nome: string } };

/** Do ano que vem até 2024: em 1º de janeiro entra o ano seguinte, e os antigos continuam na lista. */
export const anosDoBoletim = (anoAtual: number) => Array.from({ length: anoAtual + 1 - 2024 + 1 }, (_, i) => anoAtual + 1 - i);
export const ANOS_BOLETIM = anosDoBoletim(CURRENT_YEAR);

/** O que `destino` ainda não tem e pode ser trazido de `origem`; nada do que já existe é trocado. */
export function oQueCopiar(origem: RegrasDoAno, destino: RegrasDoAno | null) {
  return {
    regras: destino ? null : { media: origem.media, bimestres: origem.bimestres },
    provas: destino?.avaliacoes.length ? [] : origem.avaliacoes.map(({ nome }) => ({ nome })),
    materias: destino?.disciplinas.length ? [] : origem.disciplinas.map(({ nome, series }) => ({ nome, series })),
  };
}

/** Boletim com resultado confirmado ou aluno transferido não aceita mais notas. */
export const boletimFechado = (m: Pick<MatriculaDoBoletim, "resultado" | "status">) => !!m.resultado || m.status === "Transferido";

const codigo = (e: unknown) => (e as { code?: string } | null)?.code;

/** O script do módulo ainda não foi executado no banco. */
export const faltaCriarTabelas = (e: unknown) => ["PGRST205", "PGRST202", "PGRST204", "42P01", "42703"].includes(codigo(e) ?? "");

export function mensagemDeErro(e: unknown, padrao: string): string {
  if (faltaCriarTabelas(e)) return "O módulo de boletim ainda não foi ativado no banco de dados.";
  if (codigo(e) === "23503") return "Não dá para excluir: já existem notas lançadas.";
  if (codigo(e) === "23505") return "Já existe um item com esse nome neste ano.";
  if ((e as Error | null)?.message?.includes("BOLETIM_FECHADO")) return "Este boletim está fechado. Reabra para alterar as notas.";
  if ((e as Error | null)?.message?.includes("SEM_PERMISSAO")) return "Este aluno não está nas suas turmas. Se precisar de acesso, fale com a Direção.";
  return padrao;
}

export const boletimApi = {
  /** `null` quando o ano ainda não foi configurado. */
  regras: async (ano: number): Promise<RegrasDoAno | null> => {
    const [config, avaliacoes, disciplinas] = await Promise.all([
      supabase.from("boletim_config").select("media, bimestres").eq("ano_letivo", ano).maybeSingle(),
      supabase.from("avaliacoes").select("id, nome").eq("ano_letivo", ano).order("created_at"),
      supabase.from("disciplinas").select("id, nome, series").eq("ano_letivo", ano).order("created_at"),
    ]);
    const error = config.error || avaliacoes.error || disciplinas.error;
    if (error) throw error;
    if (!config.data) return null;
    return {
      media: Number(config.data.media),
      bimestres: config.data.bimestres,
      avaliacoes: (avaliacoes.data || []) as Avaliacao[],
      disciplinas: (disciplinas.data || []) as Disciplina[],
    };
  },

  /** Configuração mais recente antes de `ano`. */
  regrasAnteriores: async (ano: number): Promise<(RegrasDoAno & { ano: number }) | null> => {
    const { data, error } = await supabase
      .from("boletim_config")
      .select("ano_letivo")
      .lt("ano_letivo", ano)
      .order("ano_letivo", { ascending: false })
      .limit(1);
    if (error) throw error;
    if (!data?.length) return null;
    const regras = await boletimApi.regras(data[0].ano_letivo);
    return regras && { ...regras, ano: data[0].ano_letivo };
  },

  /** Se parar no meio, repetir completa o que faltou. */
  copiarAno: async (origem: RegrasDoAno, ano: number) => {
    const { regras, provas, materias } = oQueCopiar(origem, await boletimApi.regras(ano));
    const doAno = <T,>(itens: T[]) => itens.map((item) => ({ ...item, ano_letivo: ano }));
    if (regras) {
      const { error } = await supabase.from("boletim_config").insert(doAno([regras]));
      if (error) throw error;
    }
    if (provas.length) {
      const { error } = await supabase.from("avaliacoes").insert(doAno(provas));
      if (error) throw error;
    }
    if (materias.length) {
      const { error } = await supabase.from("disciplinas").insert(doAno(materias));
      if (error) throw error;
    }
  },

  criarAno: async (ano: number, regras: { media: number; bimestres: number }) => {
    const { error } = await supabase.from("boletim_config").insert({ ano_letivo: ano, ...regras });
    if (error) throw error;
    const { error: erroProvas } = await supabase
      .from("avaliacoes")
      .insert(["Avaliação Parcial", "Avaliação Bimestral", "Notas de Atividades"].map((nome) => ({ ano_letivo: ano, nome })));
    if (erroProvas) throw erroProvas;
  },

  salvarRegras: async (ano: number, regras: { media: number; bimestres: number }) => {
    const { count, error: erroNotas } = await supabase
      .from("notas")
      .select("id, matriculas!inner(ano_letivo)", { count: "exact", head: true })
      .eq("matriculas.ano_letivo", ano)
      .gt("bimestre", regras.bimestres);
    if (erroNotas) throw erroNotas;
    if (count) throw Object.assign(new Error("Bimestre com notas"), { code: "23503" });
    const { error } = await supabase.from("boletim_config").update(regras).eq("ano_letivo", ano);
    if (error) throw error;
  },

  criarAvaliacao: async (ano: number, nome: string) => {
    const { error } = await supabase.from("avaliacoes").insert({ ano_letivo: ano, nome });
    if (error) throw error;
  },
  renomearAvaliacao: async (id: string, nome: string) => {
    const { error } = await supabase.from("avaliacoes").update({ nome }).eq("id", id);
    if (error) throw error;
  },
  excluirAvaliacao: async (id: string) => {
    const { error } = await supabase.from("avaliacoes").delete().eq("id", id);
    if (error) throw error;
  },

  criarDisciplina: async (ano: number, nome: string, series: string[]) => {
    const { error } = await supabase.from("disciplinas").insert({ ano_letivo: ano, nome, series });
    if (error) throw error;
  },
  atualizarDisciplina: async (id: string, dados: Partial<Pick<Disciplina, "nome" | "series">>) => {
    const { error } = await supabase.from("disciplinas").update(dados).eq("id", id);
    if (error) throw error;
  },
  excluirDisciplina: async (id: string) => {
    const { error } = await supabase.from("disciplinas").delete().eq("id", id);
    if (error) throw error;
  },

  matriculas: async (ano: number) => {
    const { data, error } = await supabase.rpc("matriculas_visiveis", { p_ano_letivo: ano });
    if (error) throw error;
    return ((data || []) as (MatriculaDoBoletim & { nome: string })[])
      .map(({ nome, ...m }): MatriculaDoBoletim => ({ ...m, alunos: { nome } }))
      .sort((a, b) => a.alunos.nome.localeCompare(b.alunos.nome, "pt-BR"));
  },

  notas: async (matriculaId: string) => {
    const { data, error } = await supabase
      .from("notas")
      .select("disciplina_id, tipo, bimestre, avaliacao_id, valor")
      .eq("matricula_id", matriculaId);
    if (error) throw error;
    return ((data || []) as Nota[]).map((n) => ({ ...n, valor: Number(n.valor) }));
  },

  /** Notas do ano inteiro, uma linha por matrícula para não esbarrar no limite de 1000 linhas. */
  notasDoAno: async (ano: number) => {
    const { data, error } = await supabase.rpc("notas_do_ano", { p_ano_letivo: ano });
    if (error) throw error;
    return new Map(((data || []) as { id: string; notas: Nota[] }[])
      .map((m) => [m.id, m.notas.map((n) => ({ ...n, valor: Number(n.valor) }))]));
  },

  salvarNota: async (matriculaId: string, campo: CampoDaNota, valor: number | null) => {
    const { error } = await supabase.rpc("salvar_nota", {
      p_matricula_id: matriculaId,
      p_disciplina_id: campo.disciplina_id,
      p_tipo: campo.tipo,
      p_bimestre: campo.bimestre,
      p_avaliacao_id: campo.avaliacao_id,
      p_valor: valor,
    });
    if (error) throw error;
  },

  fechar: async (matriculaId: string, decisao: Resultado | "Transferido") => {
    const dados = decisao === "Transferido" ? { status: decisao } : { resultado: decisao };
    const { error } = await supabase.from("matriculas").update(dados).eq("id", matriculaId);
    if (error) throw error;
  },

  reabrir: async (m: MatriculaDoBoletim) => {
    const { error } = await supabase
      .from("matriculas")
      .update({ resultado: null, ...(m.status === "Transferido" && { status: "Ativo" }) })
      .eq("id", m.id);
    if (error) throw error;
  },
};
