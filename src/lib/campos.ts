import type { Aluno, Matricula } from "@/lib/api";

export function formatarDataExtenso(): string {
  return `Fortaleza, ${dataPorExtenso(new Date())}`;
}

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

function dataPorExtenso(d: Date): string {
  return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
}

function lerData(valor?: string | null): Date | undefined {
  if (!valor) return undefined;
  const d = new Date(valor.slice(0, 10) + "T12:00:00");
  return isNaN(d.getTime()) ? undefined : d;
}

const dataCurta = (valor?: string | null) => lerData(valor)?.toLocaleDateString("pt-BR");

function centenasPorExtenso(n: number): string {
  const unidades = [
    "", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze",
    "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove",
  ];
  const dezenas = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const centenas = [
    "", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos",
  ];
  if (n === 100) return "cem";
  const resto = n % 100;
  return [
    centenas[Math.floor(n / 100)],
    resto < 20 ? unidades[resto] : [dezenas[Math.floor(resto / 10)], unidades[resto % 10]].filter(Boolean).join(" e "),
  ].filter(Boolean).join(" e ");
}

/** 460 → "quatrocentos e sessenta reais". Vai até 999.999,99. */
export function reaisPorExtenso(valor: number): string {
  const totalCentavos = Math.round(valor * 100);
  const reais = Math.floor(totalCentavos / 100);
  const centavos = totalCentavos % 100;
  const milhar = Math.floor(reais / 1000);
  const resto = reais % 1000;
  const partes: string[] = [];
  if (milhar) partes.push(milhar === 1 ? "mil" : `${centenasPorExtenso(milhar)} mil`);
  if (resto) partes.push(centenasPorExtenso(resto));
  const ligacao = milhar && (resto <= 100 || resto % 100 === 0) ? " e " : " ";
  const textoReais = reais ? `${partes.join(ligacao)} ${reais === 1 ? "real" : "reais"}` : "";
  const textoCentavos = centavos ? `${centenasPorExtenso(centavos)} ${centavos === 1 ? "centavo" : "centavos"}` : "";
  return [textoReais, textoCentavos].filter(Boolean).join(" e ") || "zero reais";
}

function endereco(a: Aluno): string | undefined {
  if (!a.logradouro?.trim()) return undefined;
  const cidade = [a.cidadetelefone, a.estadotelefone].filter(Boolean).join("-");
  return [
    [a.logradouro, a.numero].filter(Boolean).join(", "),
    a.complemento,
    a.bairro,
    cidade,
    a.cep && `CEP ${a.cep}`,
  ].filter(Boolean).join(", ");
}

const telefonePrincipal = (a: Aluno) =>
  (a.telefone_principal === 2 ? a.telefone2 : a.telefone_principal === 3 ? a.telefone3 : a.telefone1) || a.telefone1;

type Resolver = (aluno: Aluno, matricula?: Matricula | null) => string | number | null | undefined;

export interface Campo {
  id: string;
  label: string;
  grupo: "Aluno" | "Responsáveis" | "Escola" | "Data";
  valor: Resolver;
}

/** Tudo que um modelo pode puxar do cadastro. É a única lista: editor, importador e PDF usam esta. */
/** Bolsista integral não paga, mesmo com um valor antigo no cadastro. */
const mensalidadeDe = (a: Aluno) => (a.bolsista_integral ? 0 : a.valormensalidade);

export const CAMPOS: Campo[] = [
  { id: "nome_aluno", label: "Nome do aluno", grupo: "Aluno", valor: (a) => a.nome },
  { id: "data_nascimento", label: "Data de nascimento", grupo: "Aluno", valor: (a) => dataCurta(a.datanascimento) },
  { id: "naturalidade", label: "Naturalidade", grupo: "Aluno", valor: (a) => a.naturalidade },
  { id: "cpf_aluno", label: "CPF do aluno", grupo: "Aluno", valor: (a) => a.cpf },
  { id: "rg_aluno", label: "RG do aluno", grupo: "Aluno", valor: (a) => a.rg },
  { id: "endereco", label: "Endereço", grupo: "Aluno", valor: endereco },
  { id: "telefone", label: "Telefone", grupo: "Aluno", valor: telefonePrincipal },
  { id: "responsavel", label: "Responsável", grupo: "Responsáveis", valor: (a) => a.responsavelfinanceiro || a.nomedamae },
  { id: "cpf_responsavel", label: "CPF do responsável", grupo: "Responsáveis", valor: (a) => a.cpfrespfin },
  { id: "rg_responsavel", label: "RG do responsável", grupo: "Responsáveis", valor: (a) => a.rgrespfin },
  { id: "nome_mae", label: "Nome da mãe", grupo: "Responsáveis", valor: (a) => a.nomedamae },
  { id: "cpf_mae", label: "CPF da mãe", grupo: "Responsáveis", valor: (a) => a.cpfmae },
  { id: "rg_mae", label: "RG da mãe", grupo: "Responsáveis", valor: (a) => a.rgmae },
  { id: "nome_pai", label: "Nome do pai", grupo: "Responsáveis", valor: (a) => a.nomedopai },
  { id: "cpf_pai", label: "CPF do pai", grupo: "Responsáveis", valor: (a) => a.cpfdopai },
  { id: "rg_pai", label: "RG do pai", grupo: "Responsáveis", valor: (a) => a.rgdopai },
  { id: "serie_aluno", label: "Série", grupo: "Escola", valor: (a, m) => m?.serie || a.serie },
  { id: "turno_aluno", label: "Turno", grupo: "Escola", valor: (a, m) => m?.turno || a.turno },
  { id: "ano_letivo", label: "Ano letivo", grupo: "Escola", valor: (a, m) => m?.ano_letivo || a.ano_letivo },
  { id: "data_matricula", label: "Data da matrícula", grupo: "Escola", valor: (a, m) => dataCurta(m?.data_matricula || a.datadamatricula) },
  {
    id: "valor_mensalidade", label: "Mensalidade (R$)", grupo: "Escola",
    valor: (a) => mensalidadeDe(a) == null ? undefined
      : `R$ ${Number(mensalidadeDe(a)).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  },
  {
    id: "valor_mensalidade_extenso", label: "Mensalidade por extenso", grupo: "Escola",
    valor: (a) => mensalidadeDe(a) == null ? undefined : reaisPorExtenso(Number(mensalidadeDe(a))),
  },
  { id: "dia_vencimento", label: "Dia do vencimento", grupo: "Escola", valor: (a) => a.datadovencimento },
  { id: "data_atual", label: "Cidade e data de hoje", grupo: "Data", valor: formatarDataExtenso },
  { id: "data_hoje", label: "Data de hoje", grupo: "Data", valor: () => dataPorExtenso(new Date()) },
];

const porId = new Map(CAMPOS.map((c) => [c.id, c]));
export const campo = (id: string) => porId.get(id);

export const SEM_DADO = "Não informado";
const TAG = /\{\{\s*(\w+)\s*\}\}/g;

function valorDoCampo(id: string, aluno: Aluno, matricula?: Matricula | null): string | undefined {
  const v = porId.get(id)?.valor(aluno, matricula);
  return v == null || !String(v).trim() ? undefined : String(v).trim();
}

export function substituirTags(conteudo: string, aluno: Aluno, matricula?: Matricula | null): string {
  return conteudo.replace(TAG, (tag, id) => (porId.has(id) ? valorDoCampo(id, aluno, matricula) ?? SEM_DADO : tag));
}

/** Campos que o modelo usa e que estão vazios no cadastro deste aluno. */
export function camposFaltando(conteudo: string, aluno: Aluno, matricula?: Matricula | null): Campo[] {
  const usados = new Set([...conteudo.matchAll(TAG)].map((m) => m[1]));
  return CAMPOS.filter((c) => usados.has(c.id) && valorDoCampo(c.id, aluno, matricula) === undefined);
}
