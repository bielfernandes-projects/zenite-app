import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { lerDocumento } from "@/lib/lerDocumento";
import { acharAluno, montarModelo, pendencias } from "@/lib/importarModelo";
import { gravarConteudo, lerConteudo } from "@/lib/conteudoModelo";
import { camposFaltando, reaisPorExtenso, substituirTags } from "@/lib/campos";
import { doEditor, paraEditor } from "@/components/documentos/EditorModelo";
import type { Aluno } from "@/lib/api";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

// ── Montagem de um .docx de teste (pessoas inventadas) ──
type P = string | { t?: string; jc?: string; b?: boolean; xml?: string };
const run = (t: string, b?: boolean) => `<w:r>${b ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const par = (p: P) => {
  const o = typeof p === "string" ? { t: p } : p;
  return `<w:p>${o.jc ? `<w:pPr><w:jc w:val="${o.jc}"/></w:pPr>` : ""}${o.xml ?? run(o.t ?? "", o.b)}</w:p>`;
};
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
async function docx(corpo: (P | { raw: string })[], partes: Record<string, string> = {}, nome = "doc.docx") {
  const zip = new JSZip();
  zip.file("word/document.xml", `<w:document ${NS}><w:body>${corpo.map((p) => typeof p === "object" && "raw" in p ? p.raw : par(p as P)).join("")}</w:body></w:document>`);
  for (const [k, v] of Object.entries(partes)) zip.file(`word/${k}`, v);
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const f = new File([], nome);
  Object.defineProperty(f, "arrayBuffer", { value: async () => bytes });
  return f;
}
const importar = async (corpo: (P | { raw: string })[], aluno?: Partial<Aluno>, partes?: Record<string, string>) => {
  const m = montarModelo(await lerDocumento(await docx(corpo, partes)), aluno as Aluno, "doc.docx");
  return { ...m, conteudo: gravarConteudo(m.paragrafos) };
};

const ana = {
  id: "1", nome: "Ana Beatriz Moura Leal", datanascimento: "2018-03-05", serie: "3º Ano", turno: "Manhã",
  nomedamae: "Carla Moura Leal", nomedopai: "Pedro Leal Nunes", responsavelfinanceiro: "Carla Moura Leal",
  cpfrespfin: "123.456.789-09", cpfmae: "123.456.789-09", valormensalidade: 460,
} as Aluno;

describe("importar modelo", () => {
  it("transforma uma declaração pronta em modelo", async () => {
    const m = await importar([
      { t: "INSTITUTO INFANTIL TIA NEUMA", jc: "center", b: true },
      { t: "CNPJ: 05.813.399.0001-43  INEP: 23075112", jc: "center" },
      "",
      { t: "DECLARAÇÃO DE MATRÍCULA", jc: "center", b: true },
      "",
      { jc: "both", xml: run("Declaramos que o(a) aluno(a) ") + run("ANA BEATRIZ ", true) + run("MOURA LEAL", true) + run(", nascida em 05/03/2018, filha de Pedro Leal Nunes e Carla Moura Leal, está matriculada no 3º ano do Ensino Fundamental, turno da manhã, no ano letivo de 2026.") },
      "",
      { t: "Fortaleza, 12 de março de 2026.", jc: "right" },
      "",
      { t: "______________________________", jc: "center" },
      { t: "Vicente Herbet Fernandes Evangelista", jc: "center" },
      { t: "Diretor Pedagógico", jc: "center" },
      { t: "Rua: Alameda Ana Elisa, 133, Cidade 2000 - Fone: (85) 3212.1112", jc: "center" },
    ]);
    expect(m.titulo).toBe("Declaração de Matrícula");
    expect(m.titulo_impresso).toBe("DECLARAÇÃO DE MATRÍCULA");
    expect(m.conteudo).toBe(
      "Declaramos que o(a) aluno(a) <b>{{nome_aluno}}</b>, nascida em {{data_nascimento}}, filha de {{nome_pai}} e {{nome_mae}}, está matriculada no {{serie_aluno}} do Ensino Fundamental, turno da {{turno_aluno}}, no ano letivo de {{ano_letivo}}."
    );
    expect(m.requer_assinatura).toBe(true);
    expect(m.rodape).toContain("Alameda Ana Elisa");
    expect(m.encontrados.map((e) => e.original)).toEqual([
      "ANA BEATRIZ MOURA LEAL", "05/03/2018", "Pedro Leal Nunes", "Carla Moura Leal", "3º ano", "manhã", "2026",
    ]);
    expect(pendencias(m.conteudo)).toEqual([]);
  });

  it("usa o cadastro para achar dados que o texto não identifica", async () => {
    const arquivo = await docx([
      { t: "TERMO DE CIÊNCIA", jc: "center" },
      "Sobre Ana Beatriz Moura Leal: Carla Moura Leal (123.456.789-09) está ciente das regras.",
      "Assina a responsável Carla Moura Leal.",
    ]);
    const lido = await lerDocumento(arquivo);
    expect(acharAluno(lido, [{ ...ana, nome: "Bruno Costa Lima" }, ana])).toBe(ana);
    expect(gravarConteudo(montarModelo(lido, ana, "x.docx").paragrafos)).toBe(
      "Sobre {{nome_aluno}}: {{nome_mae}} ({{cpf_mae}}) está ciente das regras.\nAssina a responsável {{responsavel}}."
    );
  });

  it("reconhece lacunas para preencher à mão", async () => {
    const m = await importar([
      { t: "AUTORIZAÇÃO DE PASSEIO", jc: "center" },
      "Eu, ______________________________, RG nº ______________, CPF nº ____.____.____-___, autorizo meu(minha) filho(a) ____________________, aluno(a) do ____ ano, turno __________, a participar.",
      "Telefone: (__) _________",
      "Fortaleza, ____ de ______________ de 20___",
      "",
      "_______________________________",
      "Assinatura do responsável",
    ]);
    const [texto, fone] = m.conteudo.split("\n");
    expect(texto).toBe("Eu, {{responsavel}}, RG nº {{rg_responsavel}}, CPF nº {{cpf_responsavel}}, autorizo meu(minha) filho(a) {{nome_aluno}}, aluno(a) do {{serie_aluno}}, turno {{turno_aluno}}, a participar.");
    expect(fone).toBe("Telefone: {{telefone}}");
    expect(m.conteudo).toContain("<direita>{{data_atual}}</direita>");
    expect(m.conteudo).toContain("_______________________________\nAssinatura do responsável");
    expect(m.requer_assinatura).toBe(false);
  });

  it("lê contrato com responsável, endereço e mensalidade por extenso", async () => {
    const m = await importar([
      { t: "CONTRATO DE PRESTAÇÃO DE SERVIÇOS EDUCACIONAIS", b: true },
      "CONTRATANTE: Sra. Joana Prado Alves, portadora do RG nº 2001002003004 SSP-CE e CPF nº 987.654.321-00, residente e domiciliada na Av. Santos Dumont, nº 100, Aldeota, Fortaleza-CE, responsável pelo aluno Caio Prado Alves.",
      "O valor da mensalidade será de R$ 480,00 (quatrocentos e oitenta reais), com vencimento todo dia 10 de cada mês.",
      "O prazo é de 1 ano. CONTRATADA: Instituto Infantil Tia Neuma.",
    ]);
    expect(m.conteudo.split("\n")).toEqual([
      "CONTRATANTE: Sra. {{responsavel}}, portadora do RG nº {{rg_responsavel}} e CPF nº {{cpf_responsavel}}, residente e domiciliada na {{endereco}}, responsável pelo aluno {{nome_aluno}}.",
      "O valor da mensalidade será de {{valor_mensalidade}} ({{valor_mensalidade_extenso}}), com vencimento todo dia {{dia_vencimento}} de cada mês.",
      "O prazo é de 1 ano. CONTRATADA: Instituto Infantil Tia Neuma.",
    ]);
  });

  it("aceita campos escritos entre colchetes, chaves, parênteses e aspas do Word", async () => {
    const m = await importar(["O aluno [NOME DO ALUNO], filho de (nome da mãe), CPF «CPF_Responsavel», série {{serie_aluno}} (conforme combinado)."]);
    expect(m.conteudo).toBe("O aluno {{nome_aluno}}, filho de {{nome_mae}}, CPF {{cpf_responsavel}}, série {{serie_aluno}} (conforme combinado).");
  });

  it("não mexe em comunicado sem dado de aluno, e avisa", async () => {
    const texto = "Informamos aos pais e responsáveis que a escola entrará em recesso. O aluno deve trazer a agenda. As turmas de 1º ano e 2º ano voltam antes.";
    const m = await importar([{ t: "COMUNICADO", jc: "center" }, texto]);
    expect(m.conteudo).toBe(texto);
    expect(m.avisos.join()).toMatch(/Não encontrei/);
  });

  it("aponta o que parece dado de pessoa e ficou fixo", async () => {
    const m = await importar(["O recibo venceu em 10/02/2026, no valor de R$ 90,00."]);
    expect(pendencias(m.conteudo)).toEqual(["10/02/2026", "R$ 90,00"]);
  });

  it("acha o aluno sem cadastro e sem a palavra 'aluno', e avisa de nome que sobrar", async () => {
    const m = await importar(["Declaramos que CAIO PRADO ALVES, nascido em 14 de junho de 2017, estuda aqui. O pedido foi feito por Rosa Dias Melo no Instituto Infantil Tia Neuma."]);
    expect(m.conteudo).toBe("Declaramos que {{nome_aluno}}, nascido em {{data_nascimento}}, estuda aqui. O pedido foi feito por Rosa Dias Melo no Instituto Infantil Tia Neuma.");
    expect(pendencias(m.conteudo)).toEqual(["Rosa Dias Melo"]);
  });

  it("lê tabela, numeração, estilos, cabeçalho e rodapé do Word", async () => {
    const m = await importar(
      [
        { raw: `<w:p><w:pPr><w:pStyle w:val="Tit"/></w:pPr>${run("Ficha de saúde")}</w:p>` },
        { raw: `<w:tbl><w:tr><w:tc>${par("Aluno:")}</w:tc><w:tc>${par("Caio Prado Alves")}</w:tc></w:tr><w:tr><w:tc>${par("Turno")}</w:tc><w:tc>${par("Tarde")}</w:tc></w:tr></w:tbl>` },
        { raw: `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${run("Primeira regra")}</w:p>` },
        { raw: `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${run("Segunda regra")}</w:p>` },
      ],
      undefined,
      {
        "styles.xml": `<w:styles ${NS}><w:style w:type="paragraph" w:styleId="Tit"><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:b/></w:rPr></w:style></w:styles>`,
        "numbering.xml": `<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1)"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
        "footer1.xml": `<w:ftr ${NS}>${par("Página 1 de 2")}${par("Documento interno")}</w:ftr>`,
      }
    );
    expect(m.titulo).toBe("Ficha de saúde");
    expect(m.conteudo.split("\n")).toEqual(["Aluno: {{nome_aluno}}", "Turno: {{turno_aluno}}", "1) Primeira regra", "2) Segunda regra"]);
    expect(m.rodape).toBe("Documento interno");
    expect(m.avisos.join()).toMatch(/tabela/);
  });

  it("explica o que fazer com formato antigo e documento sem texto", async () => {
    await expect(lerDocumento(new File([], "antigo.doc"))).rejects.toThrow(/Salvar como/);
    await expect(lerDocumento(await docx([""]))).rejects.toThrow(/só imagem/);
  });
});

describe("campos e conteúdo", () => {
  it("grava e lê o conteúdo sem perder estilo nem alinhamento", () => {
    const c = "<centro><b>Oi</b> <i><u>{{nome_aluno}}</u></i></centro>\n\ntexto simples\n<esquerda>curto</esquerda>";
    expect(gravarConteudo(lerConteudo(c))).toBe(c);
  });

  it("preenche os campos e diz o que falta no cadastro", () => {
    const c = "{{nome_aluno}}, {{ data_nascimento }}, {{cpf_aluno}}, {{valor_mensalidade}} ({{valor_mensalidade_extenso}}) {{desconhecido}}";
    expect(substituirTags(c, ana).replace(/\u00a0/g, " ")).toBe(
      "Ana Beatriz Moura Leal, 05/03/2018, Não informado, R$ 460,00 (quatrocentos e sessenta reais) {{desconhecido}}"
    );
    expect(camposFaltando(c, ana).map((f) => f.id)).toEqual(["cpf_aluno"]);
  });

  it("escreve valores por extenso", () => {
    expect([1, 100, 121.5, 1000, 1100, 1250, 2015, 0.05].map(reaisPorExtenso)).toEqual([
      "um real", "cem reais", "cento e vinte e um reais e cinquenta centavos", "mil reais", "mil e cem reais",
      "mil duzentos e cinquenta reais", "dois mil e quinze reais", "cinco centavos",
    ]);
  });
});

describe("editor de modelos", () => {
  it("abre e devolve o mesmo conteúdo, sem gravar o dado original do aluno", () => {
    const c = "O aluno <b>{{nome_aluno}}</b>, turno {{turno_aluno}}.\n\n<centro>fim</centro>";
    const json = paraEditor(lerConteudo(c), [{ tag: "nome_aluno", original: "Caio Prado Alves" }]);
    expect(JSON.stringify(json)).toContain("Caio Prado Alves");
    expect(gravarConteudo(doEditor(json))).toBe(c);
  });
});
