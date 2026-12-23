import type { Aluno } from "@/lib/api";
import { campo } from "@/lib/campos";
import { Paragrafo, textoDe, Trecho } from "@/lib/conteudoModelo";
import type { DocumentoLido } from "@/lib/lerDocumento";

export interface CampoEncontrado {
  tag: string;
  original: string;
}

export interface ModeloImportado {
  titulo: string;
  titulo_impresso: string;
  /** Parágrafos já com {{campo}} no lugar dos dados. */
  paragrafos: Paragrafo[];
  /** O que cada {{campo}} substituiu, na ordem em que aparece no texto. */
  encontrados: CampoEncontrado[];
  cabecalho: boolean;
  requer_assinatura: boolean;
  rodape: string;
  avisos: string[];
}

// ── Texto ───────────────────────────────────────────────────────────────────

/** Tira acento e caixa mantendo o tamanho: as posições valem para o texto original. */
export const plano = (t: string) =>
  [...t].map((c) => {
    const b = c.normalize("NFD")[0].toLowerCase();
    return b.length === c.length ? b : c;
  }).join("");

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const digitos = (t?: string | null) => (t ?? "").replace(/\D/g, "");
const letra = /[a-z0-9]/;

function ocorrencias(texto: string, procurado: string): [number, number][] {
  const alvo = plano(procurado).trim().replace(/\s+/g, " ");
  if (alvo.length < 5) return [];
  const p = plano(texto);
  const saida: [number, number][] = [];
  for (let i = p.indexOf(alvo); i >= 0; i = p.indexOf(alvo, i + alvo.length)) {
    const fim = i + alvo.length;
    if (!letra.test(p[i - 1] ?? " ") && !letra.test(p[fim] ?? " ")) saida.push([i, fim]);
  }
  return saida;
}

/** Aluno do cadastro cujo nome completo aparece no documento. */
export function acharAluno<T extends { nome: string }>(doc: DocumentoLido, alunos: T[]): T | undefined {
  const texto = doc.paragrafos.map(textoDe).join("\n");
  return alunos
    .map((a) => ({ a, n: a.nome.trim().includes(" ") ? ocorrencias(texto, a.nome).length : 0 }))
    .filter((x) => x.n)
    .sort((x, y) => y.n - x.n || y.a.nome.length - x.a.nome.length)[0]?.a;
}

// ── Pedaços que se repetem nas regras ───────────────────────────────────────

const LACUNA = String.raw`(?:_{2,}(?:[ .\/-]*_{2,})*|\.{6,}|…{2,}|[Xx]{3,}(?:[ .\/-]+[Xx]{2,})*)`;
const DATA = String.raw`(?:\d{1,2}\s?[\/.-]\s?\d{1,2}\s?[\/.-]\s?\d{2,4}|\d{1,2}[º°]?\s+de\s+[A-Za-zçÇ]+\s+de\s+\d{4})`;
const LACUNA_DATA = String.raw`(?:_{2,}\s*\/\s*_{2,}\s*\/\s*(?:20)?_{2,}|_{2,}\s+de\s+_{2,}\s+de\s+(?:20)?_{2,})`;
const CPF = String.raw`\d{3}[. ]?\d{3}[. ]?\d{3}[-–. ]?\d{2}(?!\d)`;
const RG = String.raw`\d[\d.\-]{4,}[\dXx](?:\s*[-\/–]?\s*(?:SSP|SSPDS|DETRAN|SESED|PC)(?:\s*[-\/–]?\s*[A-Z]{2}\b)?)?`;
const DINHEIRO = String.raw`R\$\s*(?:[\d.]+(?:,\d{2})?|_{2,}(?:,_{2,})?)`;

// Palavras com maiúscula que vêm depois de um nome sem fazer parte dele.
const NAO_NOME = String.raw`(?!(?:E|CPF|RG|N[ºo°]|S[ÉéEe][Rr][Ii][Ee]|A[Nn][Oo]|T[Uu][Rr][Mm][Aa]|T[Uu][Rr][Nn][Oo]|M[Aa][Tt][Rr][Íí][Cc][Uu][Ll]\S*|N[Aa][Ss][Cc][Ii]\S*|D[Aa][Tt][Aa]|F[Ii][Ll][Hh][OoAa]|R[Ee][Ss][Ii][Dd]\S*|E[Nn][Dd][Ee][Rr]\S*|T[Ee][Ll][Ee]\S*|P[Oo][Rr][Tt][Aa][Dd]\S*|E[Ss][Tt][ÁáAa]|E[Nn][Cc][Oo][Nn][Tt]\S*|M[ÃãAa][Ee]|P[Aa][Ii]|R[Ee][Ss][Pp][Oo][Nn][Ss]\S*|D[Ee][Cc][Ll][Aa][Rr]\S*|A[Ll][Uu][Nn][OoAa]|I[Nn][Ss][Tt][Ii][Tt]\S*|E[Ss][Cc][Oo][Ll][Aa])(?![A-Za-zÀ-ÿ]))`;
const PALAVRA = String.raw`${NAO_NOME}[A-ZÀ-Ý](?:\.|[A-Za-zÀ-ÿ'’]*)`;
const NOME = String.raw`${PALAVRA}(?:\s+(?:(?:d[aeo]s?|di|del|von)\s+)?${PALAVRA}){1,8}`;
const TRATAMENTO = String.raw`(?:[,:]?\s*(?:[oa]s?\s+)?(?:\(?[oa]\)?\s+)?[Ss][Rr][aª]?\.?(?:\s*\([aª]\)\.?)?\s*[,:]?\s+)?`;

type Entidade = "aluno" | "responsavel" | "mae" | "pai" | "outro";
const POR_ENTIDADE: Record<string, Partial<Record<Entidade, string>>> = {
  nome: { aluno: "nome_aluno", responsavel: "responsavel", mae: "nome_mae", pai: "nome_pai" },
  cpf: { aluno: "cpf_aluno", responsavel: "cpf_responsavel", mae: "cpf_mae", pai: "cpf_pai" },
  rg: { aluno: "rg_aluno", responsavel: "rg_responsavel", mae: "rg_mae", pai: "rg_pai" },
  nascimento: { aluno: "data_nascimento" },
};

/** De quem o texto está falando logo antes da posição. */
function entidadeAntes(textos: string[], i: number, pos: number): Entidade {
  const regra = /\b(alun[oa]|estudante|educand[oa]|menor|crianca|filh[oa])\b|\b(responsave(?:l|is)|eu,|contratante|declarante)|\b(mae|genitora)\b|\b(pai|genitor)\b|\b(diretor|diretora|contratada|testemunha)/g;
  for (let k = i; k >= 0 && k >= i - 6; k--) {
    const achados = [...plano(k === i ? textos[k].slice(0, pos) : textos[k]).matchAll(regra)];
    const m = achados[achados.length - 1];
    if (m) return m[1] ? "aluno" : m[2] ? "responsavel" : m[3] ? "mae" : m[4] ? "pai" : "outro";
  }
  return "aluno";
}

const entidadeCitada = (t: string): Entidade | undefined => {
  const p = plano(t);
  return /\bma(e|terno)|genitora/.test(p) ? "mae" : /\bpa(i|terno)\b|genitor\b/.test(p) ? "pai"
    : /respons|contratante/.test(p) ? "responsavel" : /alun|crianca|menor|estudante/.test(p) ? "aluno" : undefined;
};

/** Campo descrito em palavras: [nome do aluno], (NOME DA MÃE), «CPF_Responsavel». */
function campoPorDescricao(descricao: string): string | undefined {
  const p = plano(descricao).replace(/[_\W]+/g, " ").trim();
  const quem = entidadeCitada(p) ?? "aluno";
  if (/\bcpf\b/.test(p)) return POR_ENTIDADE.cpf[quem];
  if (/\brg\b|identidade/.test(p)) return POR_ENTIDADE.rg[quem];
  if (/nasc/.test(p)) return "data_nascimento";
  if (/ano letivo/.test(p)) return "ano_letivo";
  if (/\b(serie|turma|ano)\b/.test(p)) return "serie_aluno";
  if (/\bturno\b/.test(p)) return "turno_aluno";
  if (/natural/.test(p)) return "naturalidade";
  if (/endereco/.test(p)) return "endereco";
  if (/telefone|celular/.test(p)) return "telefone";
  if (/extenso/.test(p)) return "valor_mensalidade_extenso";
  if (/mensalidade|valor/.test(p)) return "valor_mensalidade";
  if (/vencimento/.test(p)) return "dia_vencimento";
  if (/^(cidade e )?data( atual| de hoje| do documento)?$/.test(p)) return "data_hoje";
  if (/^nome\b/.test(p) || /^(alun[oa]|mae|pai|responsavel( financeiro| legal)?)$/.test(p)) return POR_ENTIDADE.nome[quem];
  return undefined;
}

// Quase todo nome feminino termina em "a"; a lista cobre as exceções comuns.
const FEMININOS = /^(raquel|isabel|izabel|mabel|miriam|beatriz|alice|clarice|berenice|irene|ivone|simone|cristiane|viviane|eliane|rosane|liliane|luciane|daiane|tatiane|josiane|fabiane|denise|elise|louise|solange|rute|ruth|ester|esther|edite|judite|marlene|darlene|francilene|rosilene|jaqueline|jacqueline|caroline|karoline|evelyn|ellen|suellen|hellen|karen|kelly|emily|nicole|michele|michelle|gisele|gisele|adriele|gabriele|daniele|danielle|rafaele|elizabeth|elisabete|lourdes|socorro|carmen|ingrid|thais|tais|lais|iris|ines|neide|cleide|rosangele|yasmin|sol|luz|iracy|nely|neuza|deise|cleonice|eunice|nair|zuleide|ivanilde|matilde|clotilde|isis|liz)$/;
const feminino = (nome: string) => {
  const n = plano(nome).split(" ")[0];
  return FEMININOS.test(n) || (/a$/.test(n) && !/^(luca|joshua|noa|nikita|juca|elia|isaia|jeremia)$/.test(n));
};

// ── Detecção ────────────────────────────────────────────────────────────────

interface Troca { par: number; ini: number; fim: number; tag: string }

class Detector {
  trocas: Troca[] = [];
  constructor(readonly textos: string[]) {}

  livre(par: number, ini: number, fim: number) {
    return !this.trocas.some((t) => t.par === par && t.ini < fim && ini < t.fim);
  }

  marcar(par: number, ini: number, fim: number, tag?: string): boolean {
    if (!tag || fim <= ini || !this.livre(par, ini, fim)) return false;
    this.trocas.push({ par, ini, fim, tag });
    return true;
  }

  /** `antes` ignora maiúsculas; `valor` não, porque a maiúscula é o que revela um nome. */
  regra(antes: string, valor: string, tag: string | ((i: number, ini: number, prefixo: string, achado: string) => string | undefined)) {
    const reAntes = new RegExp(antes, "gi");
    const reValor = new RegExp(valor, "y");
    this.textos.forEach((texto, i) => {
      reAntes.lastIndex = 0;
      for (let m = reAntes.exec(texto); m; m = reAntes.exec(texto)) {
        const ini = m.index + m[0].length;
        if (!m[0]) reAntes.lastIndex++;
        reValor.lastIndex = ini;
        const v = reValor.exec(texto);
        if (!v || !v[0]) continue;
        this.marcar(i, ini, ini + v[0].length, typeof tag === "string" ? tag : tag(i, ini, m[0], v[0]));
      }
    });
  }

  todas(valor: string, tag: string) {
    this.textos.forEach((t, i) => ocorrencias(t, valor).forEach(([ini, fim]) => this.marcar(i, ini, fim, tag)));
  }
}

function detectarPeloCadastro(d: Detector, aluno: Aluno) {
  const mesmo = (a?: string, b?: string) => !!a && !!b && plano(a.trim()) === plano(b.trim());
  // A mesma pessoa costuma ser mãe e responsável: quem decide é a palavra que vem antes.
  const pessoa = (nome: string | undefined, papel: "mae" | "pai" | "responsavel") => {
    if (!nome?.trim().includes(" ")) return;
    const ehResponsavel = papel !== "responsavel" && mesmo(nome, aluno.responsavelfinanceiro);
    d.textos.forEach((t, i) => ocorrencias(t, nome).forEach(([ini, fim]) => {
      const antes = plano(t.slice(Math.max(0, ini - 40), ini));
      const citado = /respons|contratante|\beu,|recebi/.test(antes);
      d.marcar(i, ini, fim, POR_ENTIDADE.nome[ehResponsavel && citado ? "responsavel" : papel]);
    }));
  };
  d.todas(aluno.nome, "nome_aluno");
  pessoa(aluno.nomedamae, "mae");
  pessoa(aluno.nomedopai, "pai");
  pessoa(aluno.responsavelfinanceiro, "responsavel");

  const documentos: [string, Entidade, string | undefined][] = [
    ["cpf", "aluno", aluno.cpf], ["cpf", "mae", aluno.cpfmae], ["cpf", "pai", aluno.cpfdopai], ["cpf", "responsavel", aluno.cpfrespfin],
    ["rg", "aluno", aluno.rg], ["rg", "mae", aluno.rgmae], ["rg", "pai", aluno.rgdopai], ["rg", "responsavel", aluno.rgrespfin],
  ];
  d.textos.forEach((t, i) => {
    for (const [tipo, re] of [["cpf", CPF], ["rg", RG]] as const) {
      for (const m of t.matchAll(new RegExp(re, "g"))) {
        const donos = documentos.filter(([k, , v]) => k === tipo && digitos(v).length >= 5 && digitos(v) === digitos(m[0]));
        if (!donos.length) continue;
        const falando = entidadeAntes(d.textos, i, m.index);
        const dono = donos.find(([, e]) => e === falando) ?? donos[0];
        d.marcar(i, m.index, m.index + m[0].length, POR_ENTIDADE[tipo][dono[1]]);
      }
    }
  });
}

function detectarPeloContexto(d: Detector) {
  const ALUNO = String.raw`(?:alun[oa]s?|estudante|educand[oa]|menor|criança)(?:\s*\([oa]\)|\/[oa])?`;
  const NUM = String.raw`(?:\s*(?:,|sob|o|de|n[º°o.]*|n[uú]mero|:))*\s*`;
  const DE_QUEM = String.raw`(?:\s+d[oae]\s*(?:\([oa]\))?\s*(?:alun\S*|m[ãa]e|pai|respons[áa]vel\S*(?:\s+(?:legal|financeiro))?|contratante|menor|criança))?`;

  // Lugares já marcados no documento
  d.textos.forEach((t, i) => {
    for (const m of t.matchAll(/«([^»]+)»|\[([^\]]{2,50})\]|\{\{?([^{}]{2,50})\}?\}|<([A-Za-zÀ-ÿ][^<>]{2,50})>|\(([^()]{3,50})\)/g)) {
      const descricao = m.slice(1).find(Boolean)!;
      const id = campo(descricao.trim())?.id ?? campoPorDescricao(descricao);
      // Entre parênteses pode ser só um comentário: exige que descreva um dado
      if (m[5] && !/^\s*(nome|cpf|rg|s[ée]rie|turno|data|endere[çc]o|n[uú]mero|valor)\b/i.test(m[5])) continue;
      d.marcar(i, m.index, m.index + m[0].length, id);
    }
  });

  const quemE = (tipo: keyof typeof POR_ENTIDADE) => (i: number, ini: number, prefixo: string) =>
    POR_ENTIDADE[tipo][entidadeCitada(prefixo) ?? entidadeAntes(d.textos, i, ini)];

  // Filiação: "filho(a) de A e B"
  const reFiliacao = new RegExp(String.raw`(?:filh[oa](?:\s*\([oa]\))?\s+d[eao]|filia[çc][ãa]o)\s*:?\s*(?:d[eao]\s+)?`, "gi");
  const pessoaRe = new RegExp(`${TRATAMENTO}(${NOME}|${LACUNA})`, "y");
  const ligacaoRe = /\s*(?:,\s*)?(?:\be\b|\bE\b|\/|\|)\s*(?:d[eao]\s+)?/y;
  d.textos.forEach((t, i) => {
    for (const m of t.matchAll(reFiliacao)) {
      const ler = (pos: number) => {
        pessoaRe.lastIndex = pos;
        const v = pessoaRe.exec(t);
        return v ? { ini: pessoaRe.lastIndex - v[1].length, fim: pessoaRe.lastIndex, nome: v[1] } : undefined;
      };
      const a = ler(m.index + m[0].length);
      if (!a) continue;
      ligacaoRe.lastIndex = a.fim;
      const b = ligacaoRe.exec(t) ? ler(ligacaoRe.lastIndex) : undefined;
      const ehLacuna = /^[_.…Xx]/.test(a.nome) && !/[a-z]/.test(a.nome.slice(1).replace(/x/g, ""));
      const maePrimeiro = !ehLacuna && feminino(a.nome) && !(b && feminino(b.nome));
      d.marcar(i, a.ini, a.fim, maePrimeiro ? "nome_mae" : "nome_pai");
      if (b) d.marcar(i, b.ini, b.fim, maePrimeiro ? "nome_pai" : "nome_mae");
    }
  });

  const nomeOuLacuna = `(?:${NOME}|${LACUNA})`;
  d.regra(String.raw`(?<![A-Za-zÀ-ÿ])(?:me[ua]|minha|seu|sua|noss[oa])(?:\s*[(\/]\w+\)?)?\s+filh[oa](?:\s*\([oa]\))?\s*,?\s*`, nomeOuLacuna, "nome_aluno");
  d.regra(String.raw`(?<![A-Za-zÀ-ÿ])(?:nome\s+(?:completo\s+)?d[oa]\s*(?:\([oa]\))?\s*)?${ALUNO}\s*[:,]?\s*`, nomeOuLacuna, "nome_aluno");
  d.regra(String.raw`(?<![A-Za-zÀ-ÿ])(?:nome\s+d[ae]\s+)?(?:m[ãa]e|genitora)\s*[:,]?\s*${TRATAMENTO}`, nomeOuLacuna, "nome_mae");
  d.regra(String.raw`(?<![A-Za-zÀ-ÿ])(?:nome\s+d[oe]\s+)?(?:pai|genitor)\s*[:,]?\s*${TRATAMENTO}`, nomeOuLacuna, "nome_pai");
  d.regra(String.raw`(?<![A-Za-zÀ-ÿ])(?:respons[áa]vel(?:\s+(?:legal|financeir[oa]))?|contratante|declarante|eu,|(?:recebi(?:emos)?|recebido)\s+d[eoa])\s*(?:\([oa]\))?\s*[:,]?\s*${TRATAMENTO}`, nomeOuLacuna, "responsavel");
  // Sem rótulo antes, mas com o que só se diz do aluno depois: "que FULANO DE TAL, nascido em"
  d.regra(String.raw`(?:^|\s)`, String.raw`${NOME}(?=\s*,?\s*(?:[Nn]ascid[oa]|[Ff]ilh[oa](?:\s*\([oa]\))?\s+d|[Aa]lun[oa]|(?:é|foi|est[áaeve]+|encontra-se|esteve)?\s*(?:regularmente\s+|devidamente\s+)?(?:[Mm]atriculad|cursa|cursou|frequenta)))`, "nome_aluno");
  d.regra(String.raw`(?:^|[|;]\s*)nome(?:\s+completo)?\s*:?\s*`, nomeOuLacuna, quemE("nome"));

  d.regra(String.raw`(?:nascid[oa](?:\s*\([oa]\))?|(?:data\s+de\s+)?nascimento|(?<![a-z])nasc\.?)(?:\s*(?:[:,]|em|no\s+dia|aos|a))*\s*`, `(?:${LACUNA_DATA}|${DATA}|${LACUNA})`, quemE("nascimento"));
  d.regra(String.raw`(?<![A-Za-z])C\.?P\.?F\.?(?:\/MF)?${DE_QUEM}${NUM}`, `(?:${CPF}|${LACUNA})`, quemE("cpf"));
  d.regra(String.raw`(?<![A-Za-z])(?:R\.?G\.?|(?:carteira|c[ée]dula|documento)\s+de\s+identidade|identidade)(?:\s*\(RG\))?${DE_QUEM}${NUM}`, `(?:${RG}|${LACUNA})`, quemE("rg"));

  // Série: só quando o documento fala de uma; com várias, é uma lista de turmas
  const reSerie = /\b[1-9]\s?[ºª°]\s*(?:ano|s[ée]rie)\b|\bInfantil\s+(?:III|IV|V|II|I|[1-5])\b|\b(?:primeir|segund|terceir|quart|quint)[oa]\s+(?:ano|s[ée]rie)\b/gi;
  const series = d.textos.flatMap((t, i) => [...t.matchAll(reSerie)].map((m) => ({ i, m })));
  if (new Set(series.map(({ m }) => plano(m[0]).replace(/\s/g, ""))).size === 1) {
    for (const { i, m } of series) d.marcar(i, m.index, m.index + m[0].length, "serie_aluno");
  }
  d.regra("", String.raw`(?<!_)_{2,}\s*[ºª°]?\s*(?:[Aa][Nn][Oo]|[Ss][ÉéEe][Rr][Ii][Ee])(?!\s+[Ll]etivo)(?![A-Za-zÀ-ÿ])`, "serie_aluno");
  d.regra(String.raw`(?:s[ée]rie(?:\s*\/\s*ano)?|ano\s*\/\s*s[ée]rie|turma|cursando\s+[oa]|matriculad[oa](?:\s*\([oa]\))?\s+n[oa])\s*:?\s*`, LACUNA, "serie_aluno");

  d.regra(String.raw`(?:turno|per[íi]odo|hor[áa]rio)(?:\s*(?:d[aeo]|:))*\s*`, String.raw`(?:[Mm][Aa][Nn][Hh][ÃãAa]|[Tt][Aa][Rr][Dd][Ee]|[Mm]atutino|[Vv]espertino|MATUTINO|VESPERTINO|${LACUNA})(?![A-Za-zÀ-ÿ])`, "turno_aluno");
  d.regra(String.raw`ano\s+letivo(?:\s*(?:d[eo]|:))*\s*`, String.raw`(?:20\d{2}|20_{2,}|${LACUNA})`, "ano_letivo");
  d.regra(String.raw`(?:natural(?:\s*\([oa]\))?\s+d[eao]|naturalidade)\s*:?\s*`, String.raw`(?:[A-ZÀ-Ý][A-Za-zÀ-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+)*(?:\s*[-\/–]\s*[A-Z]{2}\b)?|${LACUNA})`, "naturalidade");
  d.regra(
    String.raw`(?:residentes?(?:\s*\([^)]*\))?(?:\s+e\s+domiciliad[oa]s?(?:\s*\([oa]\))?)?|domiciliad[oa](?:\s*\([oa]\))?|endere[çc]o(?:\s+residencial)?)\s*:?\s*(?:(?:[àa]|n[oa]|em)\s+)?`,
    String.raw`(?:${LACUNA}|(?=[A-ZÀ-Ý])(?:(?!,?\s+(?:portador|inscrit|declar|telefone|fone|CPF|RG|est[áa]\s|encontra|matriculad|respons|neste|doravante)|\s*[;|])[^.]|\.(?=\s*[\da-z])|(?<=\b(?:Av|R|Rua|Dr|Dra|Sr|Sta|Sto|Tv|Trav|Al|Cel|Gen|Pe|Prof|Ap|Apt|apto|Bl|n|nº|Cj|[A-Z]))\.)+)`,
    "endereco"
  );
  d.regra(String.raw`(?:telefone|fone|celular|whats\s?app|tel\.?|contato)(?:\s*(?:n[º°.]*|:))*\s*`, String.raw`(?:\(?\d{2}\)?\s*9?\s*\d{4,5}[-. ]?\d{4}|\(?_{2,}\)?[ _-]*_{2,}|${LACUNA})`,
    (_i, _ini, _p, achado) => /32121112|992925662/.test(digitos(achado)) ? undefined : "telefone");
  d.regra(String.raw`(?:data\s+d[ae]\s+matr[íi]cula\s*:?|matriculad[oa][^.;]{0,40}?\s+desde(?:\s+o\s+dia)?)\s*`, `(?:${LACUNA_DATA}|${DATA})`, "data_matricula");
  d.regra(String.raw`mensalidades?(?![a-z])[^.;]{0,70}?(?=R\$)`, DINHEIRO, "valor_mensalidade");
  d.regra(String.raw`(?:venciment\S*|venc\w*|pag\w*|at[ée])[^.;]{0,40}?\bdia\s+`, String.raw`(?:\d{1,2}(?![\d\/])|_{2,})`, "dia_vencimento");
  d.regra(String.raw`Fortaleza(?:\s*[-\/–(]\s*C(?:E|eará)\)?)?\s*,\s*(?:em\s+)?`, `(?:${LACUNA_DATA}|${DATA})`, "data_hoje");
  // Valor por extenso colado à mensalidade
  for (const t of [...d.trocas]) {
    if (t.tag !== "valor_mensalidade") continue;
    const m = d.textos[t.par].slice(t.fim).match(/^\s*\(\s*([^()]*(?:rea(?:l|is)|_{2,})[^()]*?)\s*\)/i);
    if (m) d.marcar(t.par, t.fim + m[0].indexOf(m[1]), t.fim + m[0].indexOf(m[1]) + m[1].length, "valor_mensalidade_extenso");
  }

  // O mesmo nome ou documento citado de novo, sem contexto
  for (const t of [...d.trocas]) {
    const texto = d.textos[t.par].slice(t.ini, t.fim);
    if (/^(nome_|responsavel|cpf_|rg_)/.test(t.tag) && /[A-Za-zÀ-ÿ]{2,}\s|\d{3}/.test(texto) && !/[_[\]«»{}]|X{3}/i.test(texto)) d.todas(texto, t.tag);
  }
}

// ── Montagem ────────────────────────────────────────────────────────────────

const CONTATO_DA_ESCOLA = /ana\s+elisa|cidade\s+2000|23075112|05\.?813\.?399|3212[.\s-]?1112|9292[.\s-]?5662|escolatianeuma|educa[çc][ãa]o\s+infantil\s+e\s+ensino|^\s*(?:cnpj|inep|e-?mail|site|telefone|whats\s?app|cep)\b/i;
const NOME_DA_ESCOLA = /^\W*(?:(?:instituto(?:\s+infantil)?|i\.?\s?i\.?|escola)\s+)?tia\s+neuma\W*$/i;
/** Linha só com dado da escola; uma frase que cita a escola não conta. */
const linhaDaEscola = (t: string) => t.length < 160 && (NOME_DA_ESCOLA.test(t) || (CONTATO_DA_ESCOLA.test(t) && !/(?:^|\s)(?:que|será|está|são|deve|contrat\S+)\s/i.test(t)));
const TITULO = /^(?:\W*)(declara|recibo|contrato|termo|autoriza|comunicado|atestado|hist[óo]rico|transfer|of[íi]cio|requeriment|solicita|aviso|convite|certificad|ficha|circular|adit|notifica|carta|compromisso|quita|bilhete)/i;
const LINHA_DE_DATA = new RegExp(String.raw`^\s*(?:(?:Fortaleza)(?:\s*[-\/–(]\s*C(?:E|eará)\)?)?\s*,?\s*(?:em\s+)?)?(?:${LACUNA_DATA}|${DATA}|_{2,}\s+de\s+\S+\s+de\s+(?:20)?[\d_]{2,4})\s*\.?\s*$`, "i");
const DIRETOR = /vicente\s+herbet|^\s*(?:(?:o|a)\s+)?dire(?:tor|tora|[çc][ãa]o)(?:\s*\([oa]\))?(?:\s+(?:pedag[óo]gic|geral|escolar|da\s+escola)\S*)?\s*\.?$/i;
const TRACO = /^\s*(?:_{6,}|-{8,}|\.{10,})\s*$/;

export function montarModelo(doc: DocumentoLido, aluno: Aluno | null | undefined, nomeDoArquivo: string): ModeloImportado {
  let pars = doc.paragrafos.map((p) => ({
    // O corpo dos documentos da escola é sempre justificado
    align: p.align === "left" ? "justify" as const : p.align,
    runs: p.runs.map((r) => ({ ...r })),
  }));
  const vazio = (p: Paragrafo) => !textoDe(p).trim();
  const avisos = [...doc.avisos];

  // Título: primeira linha curta, perto do começo, que tenha cara de título
  const ehTitulo = (p: Paragrafo) => {
    const t = textoDe(p).trim();
    return t.length <= 90 && !/[.,;]$/.test(t) && TITULO.test(t)
      && (p.align === "center" || t === t.toUpperCase() || p.runs.every((r) => r.bold || !r.text.trim()));
  };
  const cheios = pars.filter((p) => !vazio(p)).slice(0, 14);
  const titulo = cheios.find(ehTitulo)
    ?? cheios.find((p) => {
      const t = textoDe(p).trim();
      return p.align === "center" && t.length <= 70 && !linhaDaEscola(t) && !/[.,;:]$/.test(t);
    });
  const posTitulo = titulo ? pars.indexOf(titulo) : -1;

  // Acima do título, os dados da escola: quem imprime isso é o papel timbrado do sistema
  const doTopo = pars.filter((p, i) => {
    const antesDoTexto = posTitulo >= 0 ? i < posTitulo : i < 10;
    return antesDoTexto && !vazio(p) && linhaDaEscola(textoDe(p));
  });
  pars = pars.filter((p) => p !== titulo && !doTopo.includes(p));

  // Do fim para o começo: rodapé, assinatura da direção e data
  const rodape = [...doc.rodape];
  const doFim: string[] = [];
  for (let i = pars.length - 1; i > 0; i--) {
    const t = textoDe(pars[i]).trim();
    if (!t) continue;
    if (!linhaDaEscola(t) || NOME_DA_ESCOLA.test(t)) break;
    doFim.unshift(t);
    pars.splice(i, 1);
  }
  rodape.push(...doFim.filter((t) => !rodape.includes(t)));

  const daAssinatura = new Set<Paragrafo>();
  for (let i = Math.max(1, pars.length - 25); i < pars.length; i++) {
    const t = textoDe(pars[i]).trim();
    if (t.length > 80 || !DIRETOR.test(t)) continue;
    daAssinatura.add(pars[i]);
    let acima = i - 1;
    while (acima > 0 && vazio(pars[acima])) acima--;
    if (acima > 0 && TRACO.test(textoDe(pars[acima]))) daAssinatura.add(pars[acima]);
  }
  pars = pars.filter((p) => !daAssinatura.has(p));

  // Data na última linha: a folha já imprime a data de hoje, com a assinatura logo abaixo
  while (pars.length && vazio(pars[pars.length - 1])) pars.pop();
  if (pars.length > 1 && LINHA_DE_DATA.test(textoDe(pars[pars.length - 1]).trim())) pars.pop();

  // Data solta no meio do texto vira a data de hoje, no mesmo lugar
  const trocaDeData: string[] = [];
  pars = pars.map((p) => {
    const t = textoDe(p).trim();
    if (!LINHA_DE_DATA.test(t)) return p;
    trocaDeData.push(t);
    return { align: p.align === "justify" ? "right" as const : p.align, runs: [{ text: "{{data_atual}}" }] };
  });

  // Pontas e excesso de linhas em branco
  while (pars.length && vazio(pars[0])) pars.shift();
  while (pars.length && vazio(pars[pars.length - 1])) pars.pop();
  pars = pars.filter((p, i) => !(vazio(p) && i > 1 && vazio(pars[i - 1]) && vazio(pars[i - 2])));

  const textos = pars.map(textoDe);
  const d = new Detector(textos);
  textos.forEach((t, i) => { if (t === "{{data_atual}}") d.trocas.push({ par: i, ini: 0, fim: t.length, tag: "data_atual" }); });
  if (aluno) detectarPeloCadastro(d, aluno);
  detectarPeloContexto(d);

  const encontrados: CampoEncontrado[] = [];
  const paragrafos = pars.map((p, i) => {
    const trocas = d.trocas.filter((t) => t.par === i).sort((a, b) => a.ini - b.ini);
    for (const t of trocas) {
      const original = textos[i].slice(t.ini, t.fim);
      encontrados.push({ tag: t.tag, original: original === "{{data_atual}}" ? trocaDeData.shift() ?? "" : original });
    }
    return { align: p.align, runs: aplicar(p.runs, trocas) };
  });

  if (!encontrados.length) avisos.push("Não encontrei nenhum dado de aluno para trocar. Selecione no texto o que muda de um aluno para outro e escolha o campo.");

  const limpo = titulo ? textoDe(titulo).trim() : "";
  const doArquivo = nomeDoArquivo.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim();
  return {
    titulo: limpo ? emTitulo(limpo) : doArquivo,
    titulo_impresso: (limpo || doArquivo).toUpperCase(),
    paragrafos,
    encontrados,
    cabecalho: true,
    requer_assinatura: daAssinatura.size > 0,
    rodape: rodape.join("\n"),
    avisos,
  };
}

function aplicar(runs: Trecho[], trocas: Troca[]): Trecho[] {
  const saida: Trecho[] = [];
  let pos = 0;
  for (const r of runs) {
    let cursor = pos;
    const fimDoTrecho = pos + r.text.length;
    for (const t of trocas) {
      if (t.fim <= cursor || t.ini >= fimDoTrecho) continue;
      if (t.ini > cursor) saida.push({ ...r, text: r.text.slice(cursor - pos, t.ini - pos) });
      if (t.ini >= pos) saida.push({ ...r, text: `{{${t.tag}}}` });
      cursor = Math.min(t.fim, fimDoTrecho);
    }
    if (cursor < fimDoTrecho) saida.push({ ...r, text: r.text.slice(cursor - pos) });
    pos = fimDoTrecho;
  }
  return saida;
}

const emTitulo = (t: string) =>
  t !== t.toUpperCase() ? t : t.toLowerCase().replace(/(^|\s)(\S+)/g, (_, e, p) => e + (/^(d[aeo]s?|e|para|por|em|n[ao])$/.test(p) && e ? p : p[0].toUpperCase() + p.slice(1)));

const NAO_E_PESSOA = /\b(instituto|escola|colegio|tia neuma|ensino|educacao|estatuto|codigo|lei|decreto|constituicao|ministerio|secretaria|conselho|clausula|contrat\w*|declaracao|termo|regimento|rua|avenida|alameda|travessa|cidade|estado|brasil|fortaleza|ceara|diretor\w*|projeto|proposta|vicente herbet|feliz|natal|dia d\w+|parque|museu|teatro|praia|shopping|banco)\b/;
const pareceNome = (t: string) => t.split(/\s+/).filter((p) => /^[A-ZÀ-Ý]/.test(p)).length >= 3 && !NAO_E_PESSOA.test(plano(t));

/** Trechos que ainda parecem dado de uma pessoa, para conferir antes de salvar. */
export function pendencias(conteudo: string): string[] {
  const semCampos = conteudo.replace(/\{\{\w+\}\}/g, "\u0000").replace(/<\/?\w+>/g, "");
  const achados = semCampos.split("\n").flatMap((linha) => {
    if (/^\s*_{6,}\s*$/.test(linha)) return []; // linha de assinatura
    return [
      ...(linha === linha.toUpperCase() ? [] : [...linha.matchAll(new RegExp(String.raw`(?<![A-Za-zÀ-ÿ])${NOME}`, "g"))].filter((m) => pareceNome(m[0]))),
      ...linha.matchAll(new RegExp(CPF, "g")),
      ...linha.matchAll(new RegExp(DATA, "g")),
      ...linha.matchAll(new RegExp(LACUNA_DATA, "g")),
      ...linha.matchAll(new RegExp(String.raw`\bR\$\s*[\d.]+(?:,\d{2})?`, "g")),
      ...linha.replace(new RegExp(LACUNA_DATA, "g"), "").matchAll(/_{3,}/g),
    ].map((m) => m[0].replace(/_{12,}/, "____________"));
  });
  return [...new Set(achados)];
}

