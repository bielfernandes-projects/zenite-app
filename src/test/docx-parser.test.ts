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
