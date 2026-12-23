import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { getCurrentEnrollment, parseDocxFiles } from "@/lib/docxParser";
import { generateModelDocx } from "@/lib/docxModel";

const FICHA = "arquivos-modelo/FICHA-ALUNO-HEITHOR-NEGREIROS-FONTENELE.docx";
const ORIGINAL_RACA = "Cor/Raça:   O Branca   ";

/** Lê a ficha real, opcionalmente trocando trechos do XML (em todas as cópias). */
async function parseFicha(edit: (xml: string) => string = (x) => x) {
  const zip = await JSZip.loadAsync(readFileSync(FICHA));
  const xml = await zip.file("word/document.xml")!.async("text");
  zip.file("word/document.xml", edit(xml));
  return parseBytes(await zip.generateAsync({ type: "arraybuffer" }));
}

async function parseBytes(bytes: ArrayBuffer) {
  const file = new File([bytes], "ficha.docx");
  file.arrayBuffer = async () => bytes; // jsdom não implementa Blob.arrayBuffer
  const { students, errors } = await parseDocxFiles([file]);
  expect(errors).toEqual([]);
  expect(students).toHaveLength(1);
  return students[0];
}

const replaceAll = (from: string, to: string) => (xml: string) => {
  expect(xml).toContain(from);
  return xml.split(from).join(to);
};

describe("docxParser: endereço", () => {
  it("deixa a rua vazia quando está em branco na ficha", async () => {
    expect((await parseFicha()).logradouro).toBeUndefined();
  });

  it("lê a rua quando preenchida", async () => {
    const s = await parseFicha(replaceAll("Av./Rua: ", "Av./Rua: Rua das Flores, 10, Papicu - Fortaleza/CE"));
    expect(s).toMatchObject({
      logradouro: "Rua das Flores", numero: "10", bairro: "Papicu", cidadetelefone: "Fortaleza", estadotelefone: "CE",
    });
    expect(s.cep).toBeUndefined(); // a ficha traz só "60."
  });

  it("não mistura campos vizinhos quando a naturalidade está em branco", async () => {
    const s = await parseFicha(replaceAll("FORTALEZA-CE", ""));
    expect(s.naturalidade).toBeUndefined();
    expect(s.nomedocartorio).toBe("BOTELHO");
  });
});

describe("docxParser: cor/raça", () => {
  it("usa 'Não declarada' quando nenhuma opção está marcada", async () => {
    expect((await parseFicha()).cor).toBe("Não declarada");
  });

  it.each([
    ["X Parda", replaceAll("O Parda", "X Parda"), "Parda"],
    ["(X) Preta", replaceAll("O Preta", "(X) Preta"), "Preta"],
    ["(x) com as demais ( )", (x: string) => x.replace(/O (Branca|Preta|Parda|Indígena|Não Declarada)/g, "( ) $1").replace(/O Amarela/g, "( x ) Amarela"), "Amarela"],
    ["● Indígena", replaceAll("O Indígena", "● Indígena"), "Indígena"],
    ["X Branca", replaceAll(ORIGINAL_RACA, "Cor/Raça:   X Branca   "), "Branca"],
    ["X Não Declarada", replaceAll("O Não Declarada", "X Não Declarada"), "Não declarada"],
  ])("reconhece %s", async (_n, edit, esperado) => {
    expect((await parseFicha(edit)).cor).toBe(esperado);
  });

  it("aceita só o nome da opção, sem lista", async () => {
    const s = await parseFicha((x) =>
      x.split(ORIGINAL_RACA).join("Cor/Raça: Parda").replace(/ {2}O Preta.*?O Não Declarada/g, "")
    );
    expect(s.cor).toBe("Parda");
  });
});

describe("docxParser: série atual", () => {
  it("usa a série do ano mais recente, no padrão do app", async () => {
    expect(getCurrentEnrollment(await parseFicha())).toEqual({
      serie: "1º Ano",
      ano: 2026,
      turno: "Manhã",
      datamatricula: "06/01/2026",
    });
  });

  it("não chuta uma série quando nenhum ano está preenchido", async () => {
    const s = await parseFicha((x) => x.split("2026").join("").split("2023").join(""));
    expect(getCurrentEnrollment(s)).toBeUndefined();
  });
});

describe("docxParser: documentos", () => {
  const ALUNO = "109.933.863-85";
  const PAI = "416.318.033-87"; // na ficha, o pai também é o responsável financeiro

  it("não usa o CPF do pai quando o do aluno está em branco", async () => {
    const s = await parseFicha(replaceAll(ALUNO, ""));
    expect(s.cpf).toBeUndefined();
    expect(s.cpfdopai).toBe(PAI);
  });

  it("não usa documentos da mãe quando os do pai estão em branco", async () => {
    const s = await parseFicha((x) =>
      x.split(PAI).join("").split("01376T CNTR CE").join("").split("LAIZ FONTENELE RODRIGUES").join("LAIZ RG: 555 CPF: 111.222.333-44 ")
    );
    expect(s.cpf).toBe(ALUNO);
    expect(s.rgdopai).toBeUndefined();
    expect(s.cpfdopai).toBeUndefined();
    expect(s.rgmae).toBe("555");
    expect(s.cpfmae).toBe("111.222.333-44");
    expect(s.rgrespfin).toBeUndefined();
    expect(s.cpfrespfin).toBeUndefined();
  });

  it("lê RG e CPF de cada pessoa", async () => {
    expect(await parseFicha()).toMatchObject({
      cpf: ALUNO, rgdopai: "01376T CNTR CE", cpfdopai: PAI, rgrespfin: "01376T CNTR CE", cpfrespfin: PAI,
    });
  });
});

describe("docxParser: nomes, telefones e irmãos", () => {
  it("não corta nomes que contêm 'Nascimento' ou 'rg'", async () => {
    const s = await parseFicha((x) =>
      x.split("GERARDO DUARTE DE NEGREIROS").join("JORGE SANTOS DO NASCIMENTO").split("LAIZ FONTENELE RODRIGUES").join("VIRGINIA ÁVILA")
    );
    expect(s.nomedopai).toBe("Jorge Santos Do Nascimento");
    expect(s.responsavelfinanceiro).toBe("Jorge Santos Do Nascimento");
    expect(s.nomedamae).toBe("Virginia Ávila");
    expect(s.rgdopai).toBe("01376T CNTR CE");
  });

  it("identifica de quem é o telefone e ignora só o DDD", async () => {
    const s = await parseFicha();
    expect(s.telefone1).toBe("(85) 99774.5447");
    expect(s.nometelefone1).toBe("Gerardo Duarte De Negreiros (Pai)");
    expect(s.telefone2).toBeUndefined();
  });

  it("usa o telefone da mãe como principal quando o pai não tem", async () => {
    const s = await parseFicha((x) =>
      x.split("(85) 99774.5447").join("").split("85)</w:t>").join("85) 98888.7777</w:t>")
    );
    expect(s.telefone1).toBe("(85) 98888.7777");
    expect(s.nometelefone1).toBe("Laiz Fontenele Rodrigues (Mãe)");
  });

  it("lê a opção marcada em 'Possui irmãos'", async () => {
    expect((await parseFicha()).possuiirmao).toBe(false); // ( ) sim  ( X ) não
  });
});

describe("docxParser: demais campos", () => {
  it("continua lendo a ficha real", async () => {
    expect(await parseFicha()).toMatchObject({
      nome: "Heithor Negreiros Fontenele",
      datanascimento: "17/12/2019",
      livro: "A-170",
      nomedopai: "Gerardo Duarte De Negreiros",
      nomedamae: "Laiz Fontenele Rodrigues",
      valormensalidade: 490,
      telefone1: "(85) 99774.5447",
    });
  });

  it("lê o modelo que o app disponibiliza para baixar", async () => {
    const blob = await generateModelDocx();
    const bytes = await new Promise<ArrayBuffer>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as ArrayBuffer);
      r.readAsArrayBuffer(blob);
    });
    const s = await parseBytes(bytes);
    expect(s).toMatchObject({ logradouro: "RUA EXEMPLO", numero: "123", cep: "60000-000" });
    expect(s.cor).toBe("Não declarada");
    expect(s.responsavelfinanceiro).toBe("Nome Do Responsável");
    expect(s.possuiirmao).toBe(false);
    expect(s.matriculas).toHaveLength(2);
    expect(getCurrentEnrollment(s)).toMatchObject({ serie: "2º Ano", ano: 2025, turno: "Manhã" });
  });
});

/** Monta uma ficha (dados fictícios) com um parágrafo por linha, como nos modelos antigos. */
async function parseLinhas(troca: Record<string, string> = {}) {
  const linhas: Record<string, string> = {
    aluno: "Aluno(a): ANA TESTE",
    nascimento: "Data de nascimento: 01/02/2017 Naturalidade: Fortaleza-CE",
    cartorio: "Cartório: CENTRAL Livro: A - 11 Folha: 22 Termo: 333",
    certidao: "MATRÍCULA nº: 000000 01 55 2017 1 00011 022 0000333 44",
    docs: "RG: 2023000000-5 CPF: 111.222.333-44",
    venc: "CIA: ____ NIS: ____ Data do Venc.: 05",
    cor: "Cor/Raça: O Branca O Preta O Parda O Amarela O Indígena O Não Declarada",
    pai: "Nome do Pai: JOSÉ TESTE",
    docsPai: "RG: CPF:",
    mae: "Nome da Mãe: MARIA TESTE",
    docsMae: "RG: CPF:",
    resp: "Resp. Financeiro: MARIA DO NASCIMENTO – Data de Nasc.: 04/05/1980 – Parentesco: Mãe",
    filiacao: "Filiação: Pedro Teste e Rita Teste",
    docsResp: "RG: 555 SSP-CE CPF: 222.333.444-55 Valor: R$ 490,00",
    irmaos: "Possui irmãos na escola? ( ) sim. Quantos: ____ ( X ) não.",
    celulares: "Celular da Mãe: Celular do Pai:",
    outros: "Telefone fixo/Outros:",
    rua: "Av./Rua: Rua Teste, 10, Papicu - Fortaleza/CE",
    cep: "CEP: 60000-000",
    series: "SÉRIES CURSADAS",
    infantil: "Curso: Infantil III Ano 20 Turno: Matriculado(a) em:",
    atual: "Curso: 5º ano Ano 2026 Turno: Tarde Matriculado(a) em: 05/11/2025",
    ...troca,
  };
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const corpo = Object.values(linhas).map((l) => `<w:p><w:r><w:t>${esc(l)}</w:t></w:r></w:p>`).join("");
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corpo}</w:body></w:document>`
  );
  return parseBytes(await zip.generateAsync({ type: "arraybuffer" }));
}

describe("docxParser: modelos antigos de ficha", () => {
  it("lê a certidão com o termo depois da folha", async () => {
    expect(await parseLinhas()).toMatchObject({
      nomedocartorio: "CENTRAL", livro: "A - 11", folha: "22", numerodotermo: "333",
      matriculadocartorio: "000000 01 55 2017 1 00011 022 0000333 44",
    });
  });

  it("lê a certidão com 'Registro/Termo nº' no lugar de 'Matrícula'", async () => {
    const s = await parseLinhas({ cartorio: "Cartório: CENTRAL – TERMO Nº: 123 Livro: A-1 Folha: 44", certidao: "Registro/Termo nº: 0199 01" });
    expect(s).toMatchObject({ nomedocartorio: "CENTRAL", numerodotermo: "123", folha: "44", matriculadocartorio: "0199 01" });
  });

  it("deixa livro, folha e termo vazios quando estão em branco", async () => {
    const s = await parseLinhas({ cartorio: "Cartório: CENTRAL Livro: Folha:" });
    expect(s.nomedocartorio).toBe("CENTRAL");
    expect([s.livro, s.folha, s.numerodotermo]).toEqual([undefined, undefined, undefined]);
  });

  it("lê o RG do aluno", async () => {
    expect((await parseLinhas()).rg).toBe("2023000000-5");
  });

  it.each([
    "Resp. Financeiro: MARIA DO NASCIMENTO – Data de Nasc.: 04/05/1980 - Mãe",
    "Resp. Financeiro: MARIA DO NASCIMENTO – Data Nasc.: 04/05/1980 – Parentesco: Mãe",
    "Resp. Financeiro: MARIA DO NASCIMENTO (Mãe) Data de Nascimento: 04/05/1980",
    "Resp. Financeiro: MARIA DO NASCIMENTO – Data Nascimento: 04/05/1980 – Parentesco: Mãe",
    "RESP. FINANCEIRO: MARIA DO NASCIMENTO Nascimento: 04/05/1980",
    "Responsável Financeiro: MARIA DO NASCIMENTO – Nascimento: 04/05/1980 - MÃE",
  ])("lê o responsável em '%s'", async (resp) => {
    expect(await parseLinhas({ resp })).toMatchObject({
      responsavelfinanceiro: "Maria Do Nascimento", datanascimentoresponsavelfin: "04/05/1980",
      rgrespfin: "555 SSP-CE", cpfrespfin: "222.333.444-55",
    });
  });

  it("deixa o pai vazio quando está em branco ou com XXX", async () => {
    expect((await parseLinhas({ pai: "Nome do Pai:" })).nomedopai).toBe("");
    const s = await parseLinhas({ pai: "Nome do Pai: XXX", docsPai: "RG: XXX CPF: XXX" });
    expect(s.nomedopai).toBe("");
    expect(s.rgdopai).toBeUndefined();
  });

  it("usa a mãe adotiva quando a ficha traz também a biológica", async () => {
    const s = await parseLinhas({ mae: "Nome da Mãe Biológica: RITA TESTE Nome da Mãe Adotiva: MARIA TESTE", docsMae: "RG: 777 CPF: 333.444.555-66" });
    expect(s).toMatchObject({ nomedamae: "Maria Teste", rgmae: "777", cpfmae: "333.444.555-66" });
  });

  it("lê o CPF com ponto e vírgula no lugar do ponto", async () => {
    expect((await parseLinhas({ docsMae: "RG: CPF: 123.456;789-00" })).cpfmae).toBe("123.456.789-00");
  });

  it("lê a mensalidade sem R$", async () => {
    expect((await parseLinhas({ docsResp: "RG: CPF: Valor: 460,00" })).valormensalidade).toBe(460);
  });

  it.each([
    ["(85) 9.0000-1111 (AVÓ) / (85) 9.0000-2222", "(85) 9.0000-1111", "Avó"],
    ["Joana (Avó paterna): (85) 9.0000.3333", "(85) 9.0000.3333", "Joana Avó Paterna"],
    ["9 0000 4444 Avó Rita", "9 0000 4444", "Avó Rita"],
    ["3000-5555", "3000-5555", "Outros"],
  ])("lê o outro telefone em '%s'", async (outros, telefone1, nometelefone1) => {
    expect(await parseLinhas({ outros: `Telefone fixo/Outros: ${outros}` })).toMatchObject({ telefone1, nometelefone1 });
  });

  it.each([
    ["Av./ Rua Manoel Teste, ST-1, 12, Papicu - Fortaleza/CE", { logradouro: "Manoel Teste", numero: "12", bairro: "Papicu" }],
    ["Avenida: Santos Teste, 50, AP 3, Cocó – Fortaleza - CE", { logradouro: "Avenida Santos Teste", numero: "50", bairro: "Cocó" }],
  ])("lê a rua em '%s'", async (rua, esperado) => {
    expect(await parseLinhas({ rua })).toMatchObject(esperado);
  });

  it.each(["Infantil III Ano 20 Turno: Matriculado(a) em:", "Infantil III Ano 20____ Turno: ____ Matriculado(a) em: ___/____/20____"])(
    "não junta uma série em branco com a seguinte: '%s'",
    async (linha) => {
      const s = await parseLinhas({ infantil: `Curso: ${linha}` });
      expect(s.matriculas.map((m) => m.serie)).toEqual(["Infantil III", "5º Ano"]);
      expect(getCurrentEnrollment(s)).toEqual({ serie: "5º Ano", ano: 2026, turno: "Tarde", datamatricula: "05/11/2025" });
    }
  );
});
