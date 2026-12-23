import type { jsPDF } from "jspdf";
import type { Aluno, Matricula } from "@/lib/api";
import { LOGO_ESCOLA_BASE64, ASSINATURA_BASE64 } from "@/lib/assets";
import { formatarDataExtenso, substituirTags } from "@/lib/campos";
import { lerConteudo, Paragrafo, textoDe } from "@/lib/conteudoModelo";

export const ESCOLA = {
  nome: "INSTITUTO INFANTIL TIA NEUMA",
  linhas: [
    ["Rua: Alameda Ana Elisa, 133, Quadra 2, Cidade 2000 - Fortaleza-CE"],
    ["WhatsApp: (85) 9 9292-5662"],
    ["E-mail: institutotianeuma@gmail.com"],
    ["INEP: 23075112", "CNPJ: 05.813.399/0001-43"],
    ["Site: www.escolatianeuma.com.br"],
  ],
  diretor: "Vicente Herbet Fernandes Evangelista",
  cargo: "Diretor Pedagógico",
};

/** Logo e dados da escola no topo da folha. O conteúdo começa em y = 65. */
export function desenharCabecalho(doc: jsPDF) {
  if (LOGO_ESCOLA_BASE64) doc.addImage(LOGO_ESCOLA_BASE64, "PNG", 15, 15, 45, 30);
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold").setFontSize(12).text(ESCOLA.nome, 65, 19);
  doc.setFont("helvetica", "normal").setFontSize(10);
  ESCOLA.linhas.forEach((colunas, i) => colunas.forEach((texto, c) => doc.text(texto, 65 + c * 45, 25 + i * 5)));
}

export interface ModeloParaImprimir {
  titulo: string;
  titulo_impresso?: string;
  conteudo: string;
  requer_assinatura?: boolean;
  cabecalho?: boolean;
  rodape?: string | null;
}

/** Modelos sem a data no texto recebem a data de hoje no fim. */
export const dataNoFim = (conteudo: string) => !/\{\{\s*data_atual\s*\}\}/.test(conteudo);

interface Pedaco { text: string; estilo: string; underline?: boolean; largura: number }
interface Palavra { pedacos: Pedaco[]; largura: number }

export async function gerarDocumentoPDF(modelo: ModeloParaImprimir, aluno: Aluno, matricula?: Matricula | null): Promise<Blob> {
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const larguraPagina = doc.internal.pageSize.getWidth();
  const alturaPagina = doc.internal.pageSize.getHeight();
  const margem = 20;
  const util = larguraPagina - margem * 2;
  const centro = larguraPagina / 2;
  const entrelinha = 7;

  doc.setFontSize(9);
  const rodape: string[] = (modelo.rodape ?? "").trim()
    ? (modelo.rodape as string).trim().split("\n").flatMap((l) => doc.splitTextToSize(legivel(l), util) as string[])
    : [];
  const limite = alturaPagina - 20 - rodape.length * 4.5;

  let y = 25;
  const novaPagina = () => { doc.addPage(); y = 25; };
  const garantir = (altura: number) => { if (y + altura > limite) novaPagina(); };

  if (modelo.cabecalho !== false) {
    desenharCabecalho(doc);
    y = 65;
  }

  doc.setFont("helvetica", "bold").setFontSize(16);
  for (const linha of doc.splitTextToSize(legivel(modelo.titulo_impresso || modelo.titulo).toUpperCase(), util) as string[]) {
    doc.text(linha, centro, y, { align: "center" });
    y += 8;
  }
  y += 7;

  const escreverParagrafo = (p: Paragrafo) => {
    doc.setFontSize(12);
    // Palavra pode juntar estilos diferentes: em "<b>Nome</b>," a vírgula não pode ir para outra linha
    const palavras: Palavra[] = [];
    let colar = false;
    for (const r of p.runs) {
      const estilo = r.bold && r.italic ? "bolditalic" : r.bold ? "bold" : r.italic ? "italic" : "normal";
      doc.setFont("helvetica", estilo);
      for (const parte of legivel(r.text).split(/(\s+)/)) {
        if (!parte) continue;
        if (!parte.trim()) { colar = false; continue; }
        // Palavra maior que a linha (ex.: traço longo) é cortada em vez de sair da folha
        for (const text of quebrar(parte, (t) => doc.getTextWidth(t), util)) {
          const pedaco = { text, estilo, underline: r.underline, largura: doc.getTextWidth(text) };
          const ult = palavras[palavras.length - 1];
          if (colar && ult && ult.largura + pedaco.largura <= util) {
            ult.pedacos.push(pedaco);
            ult.largura += pedaco.largura;
          } else palavras.push({ pedacos: [pedaco], largura: pedaco.largura });
          colar = true;
        }
      }
    }
    doc.setFont("helvetica", "normal");
    const espaco = doc.getTextWidth(" ");
    const linhas: Palavra[][] = [[]];
    let ocupado = 0;
    for (const w of palavras) {
      if (linhas[linhas.length - 1].length && ocupado + espaco + w.largura > util + 0.01) { linhas.push([]); ocupado = 0; }
      ocupado += (linhas[linhas.length - 1].length ? espaco : 0) + w.largura;
      linhas[linhas.length - 1].push(w);
    }
    linhas.forEach((linha, i) => {
      garantir(0);
      const texto = linha.reduce((s, w) => s + w.largura, 0);
      const vaos = linha.length - 1;
      const justificar = p.align === "justify" && i < linhas.length - 1 && vaos > 0;
      const vao = justificar ? (util - texto) / vaos : espaco;
      const total = texto + vao * vaos;
      let x = p.align === "center" ? margem + (util - total) / 2 : p.align === "right" ? margem + util - total : margem;
      linha.forEach((w, k) => {
        for (const s of w.pedacos) {
          doc.setFont("helvetica", s.estilo).text(s.text, x, y);
          const fim = x + s.largura;
          if (s.underline) {
            const proxima = linha[k + 1]?.pedacos[0].underline && s === w.pedacos[w.pedacos.length - 1];
            doc.setLineWidth(0.3).line(x, y + 1, fim + (proxima ? vao : 0), y + 1);
          }
          x = fim;
        }
        x += vao;
      });
      y += entrelinha;
    });
    y += 2;
  };

  for (const p of lerConteudo(substituirTags(modelo.conteudo, aluno, matricula))) {
    if (!textoDe(p).trim()) y += 6;
    else escreverParagrafo(p);
  }

  const assina = modelo.requer_assinatura !== false;
  const comData = dataNoFim(modelo.conteudo);
  doc.setFont("helvetica", "normal").setFontSize(12);
  garantir((comData ? 12 : 0) + (assina ? 42 : 0));
  // Data e assinatura formam um bloco só, encostado à direita, uma centralizada sob a outra
  const data = formatarDataExtenso();
  const larguraData = comData ? doc.getTextWidth(data) : 0;
  doc.setFont("helvetica", "bold");
  const larguraNome = assina ? doc.getTextWidth(ESCOLA.diretor) : 0;
  const meio = larguraPagina - margem - Math.max(larguraData, larguraNome) / 2;
  doc.setFont("helvetica", "normal");
  if (comData) {
    y += 12;
    doc.text(data, meio, y, { align: "center" });
  }
  if (assina) {
    y += 5; // a imagem começa abaixo da data, sem encostar
    if (ASSINATURA_BASE64) {
      doc.addImage(ASSINATURA_BASE64, "PNG", meio - 20, y, 40, 20);
      y += 25;
    }
    doc.setFont("helvetica", "bold").text(ESCOLA.diretor, meio, y, { align: "center" });
    y += 6;
    doc.setFont("helvetica", "normal").setFontSize(11).text(ESCOLA.cargo, meio, y, { align: "center" });
  }

  if (rodape.length) {
    for (let n = 1; n <= doc.getNumberOfPages(); n++) {
      doc.setPage(n).setFont("helvetica", "normal").setFontSize(9);
      const topo = alturaPagina - 10 - (rodape.length - 1) * 4.5;
      doc.setLineWidth(0.2).line(margem, topo - 5, larguraPagina - margem, topo - 5);
      rodape.forEach((l, i) => doc.text(l, centro, topo + i * 4.5, { align: "center" }));
    }
  }
  return doc.output("blob");
}

/** A fonte do PDF não tem estes símbolos; sem a troca, sairiam caracteres estranhos. */
function legivel(texto: string): string {
  return texto
    .replace(/[\u00a0\u2002-\u200a]/g, " ")
    .replace(/[☐□]/g, "(  )").replace(/[☑☒✓✔]/g, "(X)")
    .replace(/[\u2010\u2011\u2212]/g, "-").replace(/[●▪■◦]/g, "•")
    .replace(/[\u200b-\u200f\ufeff]/g, "");
}

function quebrar(palavra: string, medir: (t: string) => number, max: number): string[] {
  if (medir(palavra) <= max) return [palavra];
  let n = palavra.length - 1;
  while (n > 1 && medir(palavra.slice(0, n)) > max) n--;
  return [palavra.slice(0, n), ...quebrar(palavra.slice(n), medir, max)];
}
