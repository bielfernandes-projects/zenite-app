/** Regras do boletim: a tela e o PDF usam o mesmo cálculo. */

export interface Avaliacao { id: string; nome: string }
export interface Disciplina { id: string; nome: string; series: string[] }

export interface RegrasBoletim {
  media: number;
  bimestres: number;
  /** Provas que se repetem em cada bimestre. */
  avaliacoes: Avaliacao[];
}

/** Lugar de uma nota no boletim. Recuperações não têm bimestre nem prova. */
export interface CampoDaNota {
  disciplina_id: string;
  tipo: "prova" | "recuperacao" | "re_recuperacao";
  bimestre: number | null;
  avaliacao_id: string | null;
}
export interface Nota extends CampoDaNota { valor: number }

export type Situacao = "Em andamento" | "Aprovado" | "Recuperação" | "Re-recuperação" | "Reprovado";
export type Resultado = "Aprovado" | "Reprovado";

export interface ResultadoDisciplina {
  bimestres: { media: number | null; completo: boolean }[];
  /** Média do ano; parcial enquanto `completo` for falso. */
  media: number | null;
  completo: boolean;
  recuperacaoAberta: boolean;
  reRecuperacaoAberta: boolean;
  situacao: Situacao;
}

/** `null` = campo vazio; `undefined` = não é uma nota de 0 a 10 com até uma casa. */
export function lerNota(texto: string): number | null | undefined {
  const t = texto.trim().replace(",", ".");
  if (!t) return null;
  if (!/^(\d{1,2}(\.\d?)?|\.\d)$/.test(t)) return undefined;
  const valor = Number(t);
  return valor <= 10 ? valor : undefined;
}

/** Põe a vírgula enquanto a pessoa digita: 75 vira 7,5. O 10 fica 10; para 1,0 basta digitar 1. */
export function mascararNota(texto: string): string {
  const [inteiro, ...resto] = texto.replace(/[^\d.,]/g, "").replace(/\./g, ",").split(",");
  if (resto.length) return `${inteiro},${resto.join("").slice(0, 1)}`;
  if (inteiro.length < 2 || inteiro === "10") return inteiro;
  const casas = inteiro.startsWith("10") ? 2 : 1;
  return `${inteiro.slice(0, casas)},${inteiro.slice(casas, casas + 1)}`;
}

export const formatarNota = (valor: number | null | undefined) =>
  valor === null || valor === undefined ? "" : valor.toFixed(1).replace(".", ",");

export const mesmoCampo = (a: CampoDaNota, b: CampoDaNota) =>
  a.disciplina_id === b.disciplina_id && a.tipo === b.tipo && a.bimestre === b.bimestre && a.avaliacao_id === b.avaliacao_id;

export const valorEm = (notas: Nota[], campo: CampoDaNota) => notas.find((n) => mesmoCampo(n, campo))?.valor ?? null;

/** Média exata, sem arredondar. */
const mediaSimples = (valores: number[]): number | null =>
  valores.length ? valores.reduce((soma, v) => soma + v, 0) / valores.length : null;

// Compensa o erro de ponto flutuante: uma soma exata pode chegar aqui como 7,2499999...
const FOLGA = 1e-9;

/** Só a média final é arredondada, para o meio ponto mais próximo: 7,2 vira 7,0 e 7,3 vira 7,5. */
const arredondar = (valor: number | null) => (valor === null ? null : Math.round(valor * 2 + FOLGA) / 2);

/** Média do bimestre com duas casas, cortando o resto: 7,1666... aparece como 7,16. */
export const formatarMediaBimestre = (valor: number | null) =>
  valor === null ? "" : (Math.floor(valor * 100 + FOLGA) / 100).toFixed(2).replace(".", ",");

/** "Avaliação Parcial" vira AP. Nome de uma palavra só, ou sigla repetida, aparece por extenso. */
export function siglasDasProvas(avaliacoes: Avaliacao[]): { id: string; sigla: string; nome: string }[] {
  const siglas = avaliacoes.map(({ nome }) => {
    const palavras = nome.trim().split(/\s+/).filter((p) => !/^(d[aeo]s?|e)$/i.test(p));
    return palavras.length > 1 ? palavras.map((p) => p[0].toUpperCase()).join("") : nome;
  });
  return avaliacoes.map(({ id, nome }, i) => ({
    id, nome, sigla: siglas.filter((s) => s === siglas[i]).length > 1 ? nome : siglas[i],
  }));
}

/** Recebe só as notas de uma matéria. */
export function calcularDisciplina(notas: Nota[], regras: RegrasBoletim): ResultadoDisciplina {
  const total = regras.avaliacoes.length;
  const bimestres = Array.from({ length: regras.bimestres }, (_, i) => {
    const valores = notas
      .filter((n) => n.tipo === "prova" && n.bimestre === i + 1 && regras.avaliacoes.some((a) => a.id === n.avaliacao_id))
      .map((n) => n.valor);
    return { media: mediaSimples(valores), completo: total > 0 && valores.length === total };
  });

  const media = arredondar(mediaSimples(bimestres.flatMap((b) => (b.media === null ? [] : [b.media]))));
  const completo = bimestres.length > 0 && bimestres.every((b) => b.completo);
  const rec = notas.find((n) => n.tipo === "recuperacao")?.valor ?? null;
  const reRec = notas.find((n) => n.tipo === "re_recuperacao")?.valor ?? null;

  const recuperacaoAberta = completo && media !== null && media < regras.media;
  const reRecuperacaoAberta = recuperacaoAberta && rec !== null && rec < regras.media;

  let situacao: Situacao;
  if (!completo) situacao = "Em andamento";
  else if (!recuperacaoAberta) situacao = "Aprovado";
  else if (rec === null) situacao = "Recuperação";
  else if (!reRecuperacaoAberta) situacao = "Aprovado";
  else if (reRec === null) situacao = "Re-recuperação";
  else situacao = reRec >= regras.media ? "Aprovado" : "Reprovado";

  return { bimestres, media, completo, recuperacaoAberta, reRecuperacaoAberta, situacao };
}

export function calcularBoletim(disciplinas: Disciplina[], notas: Nota[], regras: RegrasBoletim) {
  const linhas = disciplinas.map((disciplina) => {
    const daDisciplina = notas.filter((n) => n.disciplina_id === disciplina.id);
    return { disciplina, notas: daDisciplina, resultado: calcularDisciplina(daDisciplina, regras) };
  });
  const situacoes = linhas.map((l) => l.resultado.situacao);
  const completo = situacoes.length > 0 && situacoes.every((s) => s === "Aprovado" || s === "Reprovado");
  const sugestao: Resultado | null = !completo ? null : situacoes.includes("Reprovado") ? "Reprovado" : "Aprovado";
  return { linhas, completo, sugestao };
}

/** Matéria com nota lançada continua no boletim mesmo se sair da série. */
export function disciplinasDoBoletim(disciplinas: Disciplina[], serie: string, notas: Nota[]): Disciplina[] {
  return disciplinas.filter((d) => d.series.includes(serie) || notas.some((n) => n.disciplina_id === d.id));
}

export interface NotaDeRecuperacao { materia: string; valor: number | null }

/** Uma linha por aluno: média de todas as matérias em cada bimestre e a situação do conjunto. */
export function resumirBoletim({ linhas, completo, sugestao }: ReturnType<typeof calcularBoletim>) {
  const quantos = linhas[0]?.resultado.bimestres.length ?? 0;
  const bimestres = Array.from({ length: quantos }, (_, i) => {
    const doBimestre = linhas.map((l) => l.resultado.bimestres[i]);
    return {
      media: mediaSimples(doBimestre.flatMap((b) => (b.media === null ? [] : [b.media]))),
      completo: doBimestre.every((b) => b.completo),
    };
  });
  const listar = (tipo: "recuperacao" | "re_recuperacao", aberta: "recuperacaoAberta" | "reRecuperacaoAberta"): NotaDeRecuperacao[] =>
    linhas
      .filter((l) => l.resultado[aberta])
      .map((l) => ({ materia: l.disciplina.nome, valor: l.notas.find((n) => n.tipo === tipo)?.valor ?? null }));

  const situacoes = linhas.map((l) => l.resultado.situacao);
  const pendente = (["Em andamento", "Recuperação", "Re-recuperação"] as const).find((s) => situacoes.includes(s));
  return {
    bimestres,
    media: arredondar(mediaSimples(bimestres.flatMap((b) => (b.media === null ? [] : [b.media])))),
    /** Todas as provas do ano lançadas, com ou sem recuperação pendente. */
    anoCompleto: bimestres.length > 0 && bimestres.every((b) => b.completo),
    recuperacoes: listar("recuperacao", "recuperacaoAberta"),
    reRecuperacoes: listar("re_recuperacao", "reRecuperacaoAberta"),
    completo,
    situacao: (sugestao ?? pendente ?? "Em andamento") as Situacao,
  };
}
