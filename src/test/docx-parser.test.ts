import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { parseDocxFiles } from "@/lib/docxParser";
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
    const s = await parseFicha(replaceAll("Av./Rua: ", "Av./Rua: Rua das Flores, 10"));
    expect(s.logradouro).toBe("Rua das Flores, 10");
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
    expect(s.logradouro).toBe("RUA EXEMPLO, 123");
    expect(s.cor).toBe("Não declarada");
  });
});
