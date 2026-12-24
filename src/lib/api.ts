import { supabase } from "@/lib/supabase";
import { desenharCabecalho } from "@/lib/documentoPdf";
import { GRADES } from "@/lib/constants";

export interface Aluno {
  id: string;
  nome: string;
  genero?: string;
  ano_letivo?: number;
  status?: string;
  serie: string;
  turno: string;
  anodamatricula?: number;
  datadamatricula?: string;
  datanascimento?: string;
  naturalidade?: string;
  cidade?: string;
  estado?: string;
  nomedocartorio?: string;
  numerodotermo?: string;
  livro?: string;
  folha?: string;
  matriculadocartorio?: string;
  rg?: string;
  cpf?: string;
  cia?: string;
  nis?: string;
  raça?: string;
  datadovencimento?: number;
  valormensalidade?: number;
  bolsista_integral?: boolean;
  situacao?: string;
  nomedopai?: string;
  rgdopai?: string;
  cpfdopai?: string;
  nomedamae?: string;
  rgmae?: string;
  cpfmae?: string;
  responsavelfinanceiro?: string;
  datanascimentoresponsavelfin?: string;
  filiacaoresponsavelfin?: string;
  rgrespfin?: string;
  cpfrespfin?: string;
  possuiirmao?: boolean;
  nomeirmao?: string;
  telefone1?: string;
  nometelefone1?: string;
  telefone2?: string;
  nometelefone2?: string;
  telefone3?: string;
  nometelefone3?: string;
  telefone_principal?: number;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cep?: string;
  cidadetelefone?: string;
  estadotelefone?: string;
  escola_id?: string;
  criado_em?: string;
  atualizado_em?: string;
}

const ALUNOS_LIST_FIELDS = "id, nome, genero, serie, turno, situacao, status, ano_letivo, responsavelfinanceiro, nomedamae, telefone1, telefone2, telefone3, telefone_principal, criado_em, atualizado_em";
const MATRICULAS_LIST_FIELDS = "id, aluno_id, ano_letivo, serie, turno, status, data_matricula, created_at";

export const alunosApi = {
  list: async (params?: { page?: number; limit?: number; search?: string; serie?: string; withMatriculas?: boolean }) => {
    const selectFields = params?.withMatriculas
      ? `${ALUNOS_LIST_FIELDS}, matriculas(${MATRICULAS_LIST_FIELDS})`
      : ALUNOS_LIST_FIELDS;
    let query = supabase.from("alunos").select(selectFields, { count: "exact" });

    if (params?.search) {
      query = query.ilike("nome", `%${params.search}%`);
    }
    if (params?.serie) {
      query = query.eq("serie", params.serie);
    }

    if (params?.page && params?.limit) {
      const from = (params.page - 1) * params.limit;
      const to = from + params.limit - 1;
      query = query.range(from, to);
    }

    const { data, count, error } = await query.order("nome", { ascending: true });

    if (error) throw error;
    const items = (data || []) as unknown[];
    return { items: params?.withMatriculas ? items as AlunoComMatriculas[] : items as Aluno[], total: count || 0 };
  },

  get: async (id: string) => {
    const { data, error } = await supabase.from("alunos").select("*, matriculas(*)").eq("id", id).single();
    if (error) throw error;
    return data as AlunoComMatriculas;
  },

  create: async (aluno: Partial<Aluno>) => {
    const { data, error } = await supabase.from("alunos").insert(aluno).select().single();
    if (error) throw error;
    return data as Aluno;
  },

  update: async (id: string, aluno: Partial<Aluno>) => {
    const { data, error } = await supabase.from("alunos").update(aluno).eq("id", id).select().single();
    if (error) throw error;
    return data as Aluno;
  },

  delete: async (id: string) => {
    const { error } = await supabase.from("alunos").delete().eq("id", id);
    if (error) throw error;
  },
};

export const dashboardApi = {
  getGeneroSerieTurno: async (anoLetivo: number) => {
    const { data, error } = await supabase.rpc("dashboard_genero_serie_turno", { p_ano_letivo: anoLetivo });
    if (error) throw error;
    return (data as Array<{
      serie: string;
      turno: string;
      masculino: number;
      feminino: number;
      nao_informado: number;
    }> | null) || [];
  },
};

export async function logOperacao(
  acao: "PDF_GENERATED" | "LOGIN" | "LOGOUT" | "INSERT" | "UPDATE" | "DELETE",
  tabela: string,
  registroId?: string,
  metadados?: Record<string, unknown>
) {
  const { error } = await supabase.rpc("log_operacao", {
    p_acao: acao,
    p_tabela: tabela,
    p_registro_id: registroId ?? null,
    p_metadados: metadados ?? null,
  });
  if (error && import.meta.env.DEV) console.error("Falha ao registrar log de operação:", error);
}

export interface Produto {
  id: string;
  nome: string;
  categoria: "Fardamento" | "Material Didático" | "Taxa";
  serie_aplicavel: string | null;
  preco: number;
  status: "Ativo" | "Inativo";
}

export interface ReciboItem {
  nome: string;
  preco: number;
  quantidade: number;
}

export interface Recibo {
  id: string;
  aluno_id: string;
  data_emissao: string;
  itens: ReciboItem[];
  valor_total: number;
}

export interface VendaItem {
  id_produto: string;
  nome: string;
  preco_unitario: number;
  quantidade: number;
  subtotal: number;
}

export interface Matricula {
  id: string;
  aluno_id: string;
  ano_letivo: number;
  serie: string;
  turno: string;
  status: "Ativo" | "Transferido" | "Desistente";
  data_matricula?: string;
  data_saida?: string | null;
  created_at: string;
}

export type AlunoComMatriculas = Aluno & { matriculas: Matricula[] };

export const matriculasApi = {
  /** Matrículas de todos os anos que o perfil pode ver: a equipe vê todas; o professor(a), as das próprias turmas. */
  listAll: async () => {
    const { data, error } = await supabase.rpc("matriculas_visiveis");
    if (error) throw error;
    return (data || []) as Pick<Matricula, "id" | "aluno_id" | "ano_letivo" | "serie" | "turno" | "status">[];
  },

  list: async (alunoId: string) => {
    const { data, error } = await supabase
      .from("matriculas")
      .select("*")
      .eq("aluno_id", alunoId)
      .order("ano_letivo", { ascending: false });
    if (error) throw error;
    return (data || []) as Matricula[];
  },

  create: async (matricula: {
    aluno_id: string;
    ano_letivo: number;
    serie: string;
    turno: string;
    status: string;
    data_matricula?: string;
    data_saida?: string | null;
  }) => {
    const { data, error } = await supabase
      .from("matriculas")
      .insert(matricula)
      .select()
      .single();
    if (error) throw error;
    return data as Matricula;
  },

  update: async (id: string, updates: Partial<Pick<Matricula, "ano_letivo" | "serie" | "turno" | "status" | "data_matricula" | "data_saida">>) => {
    const { data, error } = await supabase
      .from("matriculas")
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data as Matricula;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("matriculas")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

/** A mais recente, mesmo encerrada: é a de quem já saiu da escola. */
export const ultimaMatricula = (aluno: AlunoComMatriculas) =>
  aluno.matriculas?.reduce<Matricula | undefined>((a, b) => (a && a.ano_letivo > b.ano_letivo ? a : b), undefined);

export function getMatriculaAtiva(aluno: AlunoComMatriculas | Aluno): Matricula | null {
  const matriculas = (aluno as AlunoComMatriculas).matriculas;
  if (!matriculas || !Array.isArray(matriculas) || matriculas.length === 0) return null;
  const ativas = matriculas.filter((m) => m.status === "Ativo");
  if (ativas.length === 0) return null;
  return ativas.reduce((a, b) => (a.ano_letivo > b.ano_letivo ? a : b));
}

export const produtosApi = {
  list: async () => {
    const { data, error } = await supabase.from("produtos").select("*").order("nome");
    if (error) throw error;
    return (data || []) as Produto[];
  },

  create: async (produto: Omit<Produto, "id">) => {
    const { data, error } = await supabase.from("produtos").insert(produto).select().single();
    if (error) throw error;
    return data as Produto;
  },

  update: async (id: string, data: Partial<Produto>) => {
    const { data: updated, error } = await supabase.from("produtos").update(data).eq("id", id).select().single();
    if (error) throw error;
    return updated as Produto;
  },

  delete: async (id: string) => {
    const { error } = await supabase.from("produtos").delete().eq("id", id);
    if (error) throw error;
  },
};

export const recibosApi = {
  create: async (recibo: { aluno_id: string; itens: (ReciboItem | VendaItem)[]; valor_total: number }) => {
    const payload = {
      aluno_id: recibo.aluno_id,
      itens: recibo.itens,
      valor_total: recibo.valor_total,
    };
    const { data, error } = await supabase.from("recibos").insert(payload).select().single();
    if (error) throw error;
    return data as Recibo;
  },

  list: async () => {
    const { data, error } = await supabase.from("recibos").select("*").order("data_emissao", { ascending: false });
    if (error) throw error;
    return (data || []) as Recibo[];
  },
};

export interface TemplateDocumento {
  id: string;
  titulo: string;
  conteudo: string;
  status: "Ativo" | "Inativo";
  titulo_impresso?: string;
  requer_assinatura?: boolean;
  /** Papel timbrado da escola no topo. */
  cabecalho?: boolean;
  rodape?: string;
  created_at?: string;
}

export type DadosDoModelo = Omit<TemplateDocumento, "id" | "created_at">;

export const templatesApi = {
  list: async () => {
    const { data, error } = await supabase
      .from("templates_documentos")
      .select("*")
      .order("titulo", { ascending: true });
    if (error) throw error;
    return (data || []) as TemplateDocumento[];
  },

  listAtivos: async () => {
    const { data, error } = await supabase
      .from("templates_documentos")
      .select("*")
      .eq("status", "Ativo")
      .order("titulo", { ascending: true });
    if (error) throw error;
    return (data || []) as TemplateDocumento[];
  },

  get: async (id: string) => {
    const { data, error } = await supabase
      .from("templates_documentos")
      .select("*")
      .eq("id", id)
      .single();
    if (error) throw error;
    return data as TemplateDocumento;
  },

  create: async (template: DadosDoModelo) => {
    const { data, error } = await supabase
      .from("templates_documentos")
      .insert(template)
      .select()
      .single();
    if (error) throw error;
    return data as TemplateDocumento;
  },

  update: async (id: string, template: Partial<TemplateDocumento>) => {
    const { data, error } = await supabase
      .from("templates_documentos")
      .update(template)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data as TemplateDocumento;
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from("templates_documentos")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

function safe(valor: string | null | undefined): string {
  return valor && valor.trim() ? valor : "Não informado";
}

function formatarData(d: string | null | undefined): string {
  if (!d) return "Não informado";
  const date = new Date(d + "T12:00:00");
  if (isNaN(date.getTime())) return "Não informado";
  return date.toLocaleDateString("pt-BR");
}

export async function gerarFichaAlunoPDF(aluno: Aluno, matriculas: Matricula[]): Promise<Blob> {
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const cx = pageWidth / 2;

  desenharCabecalho(doc);

  let y = 65;

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("FICHA DO ALUNO", cx, y, { align: "center" });
  y += 18;

  // Dados Pessoais
  doc.setFontSize(14);
  doc.text("Dados Pessoais", margin, y);
  y += 10;

  const matriculaAtual = getMatriculaAtiva({ ...aluno, matriculas });
  const fields: [string, string][] = [
    ["Nome", aluno.nome],
    ["Data de Nascimento", formatarData(aluno.datanascimento)],
    ["Série", matriculaAtual?.serie || aluno.serie],
    ["Turno", matriculaAtual?.turno || aluno.turno],
    ["RG", safe(aluno.rg)],
    ["CPF", safe(aluno.cpf)],
    ["NIS", safe(aluno.nis)],
    ["Naturalidade", safe(aluno.naturalidade)],
    ["Mãe", safe(aluno.nomedamae)],
    ["Pai", safe(aluno.nomedopai)],
    ["Responsável Financeiro", safe(aluno.responsavelfinanceiro)],
    ["Telefone", safe(aluno.telefone1)],
    ["Endereço", `${aluno.logradouro}, ${aluno.numero}${aluno.bairro ? ` - ${aluno.bairro}` : ""}`],
    ["CEP", safe(aluno.cep)],
    ["Cidade/Estado", `${aluno.cidadetelefone || ""}/${aluno.estadotelefone || ""}`],
  ];

  doc.setFontSize(10);
  for (const [label, value] of fields) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = margin;
    }
    doc.setFont("helvetica", "bold");
    doc.text(`${label}:`, margin, y);
    doc.setFont("helvetica", "normal");
    const labelWidth = doc.getTextWidth(`${label}: `);
    doc.text(String(value), margin + labelWidth + 2, y);
    y += 6;
  }

  y += 12;

  // Histórico de Matrícula
  if (y > pageHeight - 60) {
    doc.addPage();
    y = margin;
  }

  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("Histórico de Matrícula", margin, y);
  y += 10;

  const colWidths = [25, 35, 30, 40, 30];
  const headers = ["Série", "Ano Letivo", "Turno", "Data Matrícula", "Status"];
  const tableX = margin;

  const matriculaBySerie = new Map<string, Matricula>(matriculas.map((m) => [m.serie, m]));

  const drawTableHeader = (yy: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    let xx = tableX;
    headers.forEach((h, i) => {
      doc.text(h, xx + 2, yy);
      xx += colWidths[i];
    });
    doc.line(tableX, yy + 1, tableX + colWidths.reduce((a, b) => a + b, 0), yy + 1);
    return yy + 8;
  };

  y = drawTableHeader(y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  for (const grade of GRADES) {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = margin;
      y = drawTableHeader(y);
    }

    const m = matriculaBySerie.get(grade);
    const row = [
      grade,
      m?.ano_letivo?.toString() || "",
      m?.turno || "",
      m?.data_matricula ? formatarData(m.data_matricula) : "",
      m?.status || "",
    ];

    let xx = tableX;
    row.forEach((cell, i) => {
      doc.text(cell, xx + 2, y);
      xx += colWidths[i];
    });
    y += 7;
  }

  void logOperacao("PDF_GENERATED", "alunos", aluno.id, { tipo: "FICHA_ALUNO" });

  return doc.output("blob");
}

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  updated_at: string;
}

async function getCurrentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Usuário não autenticado");
  return data.user.id;
}

export const profileApi = {
  get: async () => {
    const userId = await getCurrentUserId();
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return data as Profile | null;
  },

  update: async (updates: Partial<Pick<Profile, "display_name">>) => {
    const userId = await getCurrentUserId();
    const { data, error } = await supabase
      .from("profiles")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", userId)
      .select()
      .single();
    if (error) throw error;
    return data as Profile;
  },

  uploadAvatar: async (file: File) => {
    const userId = await getCurrentUserId();
    const filePath = `${userId}/${Date.now()}_${file.name}`;
    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(filePath, file, { upsert: true });
    if (uploadError) throw uploadError;
    const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(filePath);
    const publicUrl = urlData.publicUrl;
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: publicUrl, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (updateError) throw updateError;
    return publicUrl;
  },
};
