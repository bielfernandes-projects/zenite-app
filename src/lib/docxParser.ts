import JSZip from "jszip";
import { GRADES, SHIFTS } from "@/lib/constants";
import { cepCompleto, separarEndereco } from "@/lib/endereco";
import { maskCEP } from "@/lib/masks";

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MC_NS = "http://schemas.openxmlformats.org/markup-compatibility/2006";

export interface ParsedStudent {
  nome: string;
  datanascimento?: string;
  naturalidade?: string;
  nomedocartorio?: string;
  numerodotermo?: string;
  livro?: string;
  folha?: string;
  matriculadocartorio?: string;
  cpf?: string;
  nis?: string;
  datadovencimento?: string;
  cor?: string;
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
  valormensalidade?: number;
  possuiirmao?: boolean;
  nomeirmao?: string;
  telefone1?: string;
  nometelefone1?: string;
  telefone2?: string;
  nometelefone2?: string;
  telefone3?: string;
  nometelefone3?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cep?: string;
  cidadetelefone?: string;
  estadotelefone?: string;
  matriculas: {
    serie: string;
    ano?: number;
    turno?: string;
    datamatricula?: string;
  }[];
  _sourceFile?: string;
}

export interface ParseResult {
  students: ParsedStudent[];
  errors: string[];
}

/** Parágrafo mais próximo que contém o nó, ou null se ele está numa cópia de compatibilidade. */
function owningParagraph(node: Element): Element | null {
  let paragraph: Element | null = null;
  for (let el = node.parentElement; el; el = el.parentElement) {
    if (el.namespaceURI === MC_NS && el.localName === "Fallback") return null;
    if (!paragraph && el.namespaceURI === W_NS && el.localName === "p") paragraph = el;
  }
  return paragraph;
}

// O Word grava caixas de texto duas vezes (mc:Choice e mc:Fallback) e dentro de
// outro parágrafo. Cada texto deve entrar uma única vez; senão, um campo em
// branco acaba capturando o conteúdo da cópia seguinte.
function extractAllText(xml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, "text/xml");

  const paragraphs: string[] = [];
  const allP = doc.getElementsByTagNameNS(W_NS, "p");

  for (let i = 0; i < allP.length; i++) {
    const p = allP[i];
    const texts: string[] = [];
    const tElements = p.getElementsByTagNameNS(W_NS, "t");

    for (let j = 0; j < tElements.length; j++) {
      const t = tElements[j];
      if (t.textContent && owningParagraph(t) === p) texts.push(t.textContent);
    }

    if (texts.length > 0) {
      paragraphs.push(texts.join(""));
    }
  }

  return paragraphs.join("\n");
}

function normalizeText(raw: string): string {
  let text = raw
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const secondHeader = text.indexOf("FICHA D");
  if (secondHeader > 100) {
    const firstHeader = text.indexOf("FICHA D");
    if (firstHeader >= 0 && secondHeader > firstHeader) {
      const secondOccurrence = text.indexOf("FICHA D", firstHeader + 10);
      if (secondOccurrence > 0) {
        text = text.substring(0, secondOccurrence);
      }
    }
  }

  return text;
}

function cleanValue(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const trimmed = v.trim();
  if (!trimmed || trimmed === "_" || trimmed.match(/^[_\s\-./]+$/)) return undefined;
  return trimmed;
}

function toTitleCase(str: string): string {
  return str.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/** Ajusta maiúsculas/minúsculas ao valor usado no app ("1º ano" -> "1º Ano"). */
function matchOption(value: string, options: readonly string[]): string {
  return options.find((o) => o.toLowerCase() === value.toLowerCase()) ?? value;
}

/** Matrícula do ano mais recente; as fichas listam todas as séries, mesmo sem uso. */
export function getCurrentEnrollment(
  student: ParsedStudent
): ParsedStudent["matriculas"][number] | undefined {
  return student.matriculas.reduce<ParsedStudent["matriculas"][number] | undefined>(
    (latest, m) => (m.ano && m.ano > (latest?.ano ?? 0) ? m : latest),
    undefined
  );
}

function parseCoursesSection(text: string): ParsedStudent["matriculas"] {
  const matriculas: ParsedStudent["matriculas"] = [];

  const courseRegex =
    /Curso:\s*(.+?)\s*Ano\s*:?\s*(\d{4})?\s*Turno\s*:?\s*(Manhã|Tarde|Manha)?\s*Matriculado\s*(?:\(?a\)?)?\s*em\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})?/gi;

  let match;
  while ((match = courseRegex.exec(text)) !== null) {
    const serie = cleanValue(match[1]);
    if (!serie) continue;

    matriculas.push({
      serie: matchOption(serie, GRADES),
      ano: match[2] ? parseInt(match[2]) : undefined,
      turno: match[3] ? matchOption(match[3].replace(/^manha$/i, "Manhã"), SHIFTS) : undefined,
      datamatricula: cleanValue(match[4]),
    });
  }

  return matriculas;
}

const CORES = ["Branca", "Preta", "Parda", "Amarela", "Indígena", "Não declarada"];

/** Retorna a opção marcada em "Cor/Raça" ("O" e "( )" são opções não marcadas). */
function parseCor(text: string): string | undefined {
  const section = text.match(/Cor\/Raça:\s*(.*?)(?=\s*Nome do Pai)/i)?.[1];
  if (section === undefined) return undefined;

  const options = [...section.matchAll(/(.*?)(Branca|Preta|Parda|Amarela|Indígena|Não Declarada)/gi)];
  const marked = options.filter(([, marker]) => /[xX✓✔☑☒●⬤◉⦿■]/.test(marker));

  const chosen =
    marked.length === 1
      ? marked[0]
      : options.length === 1 && !options[0][1].trim()
        ? options[0]
        : undefined;

  return CORES.find((c) => c.toLowerCase() === chosen?.[2].toLowerCase()) ?? "Não declarada";
}

/** Lê RG e CPF somente dentro do trecho da pessoa, para não pegar os de outra. */
function parseDocuments(section: string | undefined): { rg?: string; cpf?: string } {
  return {
    rg: cleanValue(section?.match(/RG\s*:\s*(.*?)\s*CPF\s*:/i)?.[1]),
    cpf: cleanValue(section?.match(/CPF\s*:\s*([\d.]+-?\d+)/i)?.[1]),
  };
}

function parseSingleForm(text: string): ParsedStudent {
  const student: ParsedStudent = {
    nome: "",
    matriculas: [],
  };

  student.nome = toTitleCase(cleanValue(
    text.match(/Aluno\(a\):\s*(.+?)(?=\s*Data de nascimento)/i)?.[1]
  ) || "");

  student.datanascimento = cleanValue(
    text.match(/Data de nascimento:\s*(.+?)(?=\s*Naturalidade)/i)?.[1]
  );

  student.naturalidade = cleanValue(
    text.match(/Naturalidade:\s*(.+?)(?=\s*Cartório)/i)?.[1]
  );

  student.nomedocartorio = cleanValue(
    text.match(/Cartório:\s*(.+?)(?=\s*Termo)/i)?.[1]
  );

  student.numerodotermo = cleanValue(
    text.match(/Termo\s*Nº?:\s*(.+?)(?=\s*Livro)/i)?.[1]
  );

  student.livro = cleanValue(
    text.match(/Livro:\s*(.+?)(?=\s*Folha)/i)?.[1]
  );

  student.folha = cleanValue(
    text.match(/Folha:\s*(.+?)(?=\s*Matrícula)/i)?.[1]
  );

  student.matriculadocartorio = cleanValue(
    text.match(/Matrícula\s*:\s*(.+?)(?=\s*RG\s*:)/i)?.[1]
  );

  student.cpf = parseDocuments(text.split(/Nome do Pai:/i)[0]).cpf;

  student.nis = cleanValue(
    text.match(/NIS:\s*(.+?)(?=\s*Data do Venc)/i)?.[1]
  );

  student.datadovencimento = cleanValue(
    text.match(/Data do Venc.?:\s*(\d+)/i)?.[1]
  );

  student.cor = parseCor(text);

  student.nomedopai = toTitleCase(cleanValue(
    text.match(/Nome do Pai:\s*(.+?)(?=\s*RG\s*:)/i)?.[1]
  ) || "");

  const docsPai = parseDocuments(text.match(/Nome do Pai:(.*?)(?=Nome d[ao]\s*Mãe:)/i)?.[1]);
  student.rgdopai = docsPai.rg;
  student.cpfdopai = docsPai.cpf;

  student.nomedamae = toTitleCase(cleanValue(
    text.match(/Nome d[ao]\s*Mãe:\s*(.+?)(?=\s*RG\s*:)/i)?.[1]
  ) || "");

  const docsMae = parseDocuments(text.match(/Nome d[ao]\s*Mãe:(.*?)(?=RESP(?:ONSIVO)?\.?\s*FINANCEIRO)/i)?.[1]);
  student.rgmae = docsMae.rg;
  student.cpfmae = docsMae.cpf;

  student.responsavelfinanceiro = toTitleCase(cleanValue(
    text.match(/RESP(?:ONSIVO)?\.?\s*FINANCEIRO\s*:?\s*(.+?)(?=\s*(?:Data de )?Nascimento:)/i)?.[1]
  ) || "");

  student.datanascimentoresponsavelfin = cleanValue(
    text.match(/(?<!de )nascimento:\s*(.+?)(?=\s*filiação)/i)?.[1]
  );

  student.filiacaoresponsavelfin = toTitleCase(cleanValue(
    text.match(/Filiação:\s*(.+?)(?=\s*RG\s*:)/i)?.[1]
  ) || "");

  const docsResp = parseDocuments(text.match(/Filiação:(.*?)(?=Valor:)/i)?.[1]);
  student.rgrespfin = docsResp.rg;
  student.cpfrespfin = docsResp.cpf;

  const valorMatch =     text.match(/Valor:\s*R\$\s*([\d.,]+)/i);
  if (valorMatch) {
    student.valormensalidade = parseFloat(
      valorMatch[1].replace(/\./g, "").replace(",", ".")
    );
  }

  const possuiirmaoMatch = text.match(
    /Possui\s*irmãos?\s*(?:na escola)?\s*\?\s*\(([^)]*)\)\s*sim.*?\(([^)]*)\)\s*não/i
  );
  if (possuiirmaoMatch) {
    student.possuiirmao = /x/i.test(possuiirmaoMatch[1]);
  }

  // Preenche a partir do telefone 1 (o principal), pulando os que estão em branco
  // ou só com o DDD.
  const telefones = [
    { valor: text.match(/Celular do Pai:\s*([\d\s\-().]+)/i)?.[1], nome: student.nomedopai, papel: "Pai" },
    { valor: text.match(/Celular da Mãe:\s*([\d\s\-().]+)/i)?.[1], nome: student.nomedamae, papel: "Mãe" },
    { valor: text.match(/Telefone fixo\s*\/?\s*Outros:\s*([\d\s\-().]+)/i)?.[1], nome: "", papel: "Outros" },
  ]
    .filter((t) => (t.valor ?? "").replace(/\D/g, "").length >= 8)
    .map((t) => ({ valor: cleanValue(t.valor), nome: t.nome ? `${t.nome} (${t.papel})` : t.papel }));
  student.telefone1 = telefones[0]?.valor;
  student.nometelefone1 = telefones[0]?.nome;
  student.telefone2 = telefones[1]?.valor;
  student.nometelefone2 = telefones[1]?.nome;
  student.telefone3 = telefones[2]?.valor;
  student.nometelefone3 = telefones[2]?.nome;

  const enderecoTexto = cleanValue(
    text.match(/Av\.?\/Rua:\s*(?!CEP:)(.+?)(?=\s*CEP:)/i)?.[1]
  );

  if (enderecoTexto) {
    const { cidade, estado, ...endereco } = separarEndereco(enderecoTexto);
    Object.assign(student, endereco);
    student.cidadetelefone = cidade;
    student.estadotelefone = estado;
  }

  const cep = text.match(/CEP:\s*(\d[\d\-./]+)/i)?.[1];
  student.cep = cepCompleto(cep) ? maskCEP(cep!) : undefined;

  const coursesSection = text.match(/SÉRIES CURSADAS\s*(.*)/i);
  if (coursesSection) {
    student.matriculas = parseCoursesSection(coursesSection[1]);
  }

  return student;
}

export async function parseDocxFiles(files: File[]): Promise<ParseResult> {
  const result: ParseResult = { students: [], errors: [] };

  for (const file of files) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuffer);

      const docXml = await zip.file("word/document.xml")?.async("text");
      if (!docXml) {
        result.errors.push(`${file.name}: arquivo .docx inválido`);
        continue;
      }

      const rawText = extractAllText(docXml);
      const text = normalizeText(rawText);

      if (!text.includes("Aluno(a):")) {
        result.errors.push(
          `${file.name}: não foi possível identificar dados de aluno`
        );
        continue;
      }

      const student = parseSingleForm(text);
      if (student.nome) {
        student._sourceFile = file.name;
        result.students.push(student);
      } else {
        result.errors.push(`${file.name}: nome do aluno não encontrado`);
      }
    } catch {
      result.errors.push(`${file.name}: erro ao processar arquivo`);
    }
  }

  return result;
}
