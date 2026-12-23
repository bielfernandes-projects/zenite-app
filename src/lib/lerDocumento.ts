import JSZip from "jszip";
import { Alinhamento, juntarTrechos, Paragrafo, textoDe, Trecho } from "@/lib/conteudoModelo";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";

export interface DocumentoLido {
  paragrafos: Paragrafo[];
  cabecalho: string[];
  rodape: string[];
  avisos: string[];
}

/** Erro com texto pronto para mostrar a quem está importando. */
export class ErroDeLeitura extends Error {}

export async function lerDocumento(arquivo: File): Promise<DocumentoLido> {
  const nome = arquivo.name.toLowerCase();
  if (nome.endsWith(".docx")) return lerDocx(arquivo);
  if (nome.endsWith(".pdf")) return lerPdf(arquivo);
  if (nome.endsWith(".doc") || nome.endsWith(".odt") || nome.endsWith(".rtf")) {
    throw new ErroDeLeitura("Este formato é antigo. Abra o arquivo no Word, use \"Salvar como\", escolha \"Documento do Word (.docx)\" e importe de novo.");
  }
  throw new ErroDeLeitura("Escolha um arquivo do Word (.docx) ou um PDF.");
}

// ── Word ────────────────────────────────────────────────────────────────────

const filhos = (el: Element | null | undefined, nome: string) =>
  el ? [...el.children].filter((c) => c.namespaceURI === W && c.localName === nome) : [];
const filho = (el: Element | null | undefined, nome: string) => filhos(el, nome)[0];
const val = (el: Element | null | undefined) => el?.getAttributeNS(W, "val") ?? undefined;
const ligado = (el: Element | undefined) => (el ? !["0", "false", "none", "off"].includes(val(el) ?? "") : undefined);

interface Estilo { base?: string; align?: string; bold?: boolean; italic?: boolean; underline?: boolean; caps?: boolean }

function lerEstilo(pPr?: Element, rPr?: Element): Estilo {
  return {
    align: val(filho(pPr, "jc")),
    bold: ligado(filho(rPr, "b")),
    italic: ligado(filho(rPr, "i")),
    underline: ligado(filho(rPr, "u")),
    caps: ligado(filho(rPr, "caps")),
  };
}

function somar(...estilos: (Estilo | undefined)[]): Estilo {
  const saida: Estilo = {};
  for (const e of estilos) {
    for (const [k, v] of Object.entries(e ?? {})) if (v !== undefined) Object.assign(saida, { [k]: v });
  }
  return saida;
}

function romano(n: number): string {
  let s = "";
  for (const [v, r] of [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]] as const) while (n >= v) { s += r; n -= v; }
  return s;
}

/** Numeração automática do Word: o número não está no texto, precisa ser contado. */
function criarNumerador(xml?: Document) {
  const abstratos = new Map<string, Element>();
  const numeros = new Map<string, string>();
  for (const el of filhos(xml?.documentElement, "abstractNum")) abstratos.set(el.getAttributeNS(W, "abstractNumId")!, el);
  for (const el of filhos(xml?.documentElement, "num")) numeros.set(el.getAttributeNS(W, "numId")!, val(filho(el, "abstractNumId"))!);
  const contagem = new Map<string, number[]>();

  return (pPr?: Element): string => {
    const numPr = filho(pPr, "numPr");
    const numId = val(filho(numPr, "numId"));
    if (!numId || numId === "0") return "";
    const nivel = Number(val(filho(numPr, "ilvl")) ?? 0);
    const niveis = filhos(abstratos.get(numeros.get(numId) ?? ""), "lvl");
    const doNivel = (n: number) => niveis.find((l) => l.getAttributeNS(W, "ilvl") === String(n));
    const atual = contagem.get(numId) ?? [];
    atual[nivel] = (atual[nivel] ?? Number(val(filho(doNivel(nivel), "start")) ?? 1) - 1) + 1;
    atual.length = nivel + 1;
    contagem.set(numId, atual);
    const formatar = (n: number, i: number) => {
      const f = val(filho(doNivel(i), "numFmt"));
      if (f === "lowerLetter") return String.fromCharCode(96 + n);
      if (f === "upperLetter") return String.fromCharCode(64 + n);
      if (f === "upperRoman") return romano(n);
      if (f === "lowerRoman") return romano(n).toLowerCase();
      return String(n);
    };
    if (val(filho(doNivel(nivel), "numFmt")) === "bullet") return "• ";
    const texto = val(filho(doNivel(nivel), "lvlText")) ?? `%${nivel + 1}.`;
    return texto.replace(/%(\d)/g, (_, d) => formatar(atual[Number(d) - 1] ?? 1, Number(d) - 1)) + " ";
  };
}

/** Parágrafo dono do nó; null se o nó está na cópia de compatibilidade que o Word grava das caixas de texto. */
function paragrafoDono(no: Element): Element | null {
  let dono: Element | null = null;
  for (let el = no.parentElement; el; el = el.parentElement) {
    if (el.namespaceURI === MC && el.localName === "Fallback") return null;
    if (!dono && el.namespaceURI === W && el.localName === "p") dono = el;
  }
  return dono;
}

const naCopia = (el: Element) => {
  for (let p = el.parentElement; p; p = p.parentElement) if (p.namespaceURI === MC && p.localName === "Fallback") return true;
  return false;
};

function linhaDaTabela(p: Element): Element | null {
  for (let el = p.parentElement; el; el = el.parentElement) if (el.namespaceURI === W && el.localName === "tr") return el;
  return null;
}

async function lerDocx(arquivo: File): Promise<DocumentoLido> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(await arquivo.arrayBuffer());
  } catch {
    throw new ErroDeLeitura("Não consegui abrir este arquivo. Ele pode estar corrompido ou protegido por senha.");
  }
  const xml = async (caminho: string) => {
    const texto = await zip.file(caminho)?.async("string");
    return texto ? new DOMParser().parseFromString(texto, "application/xml") : undefined;
  };
  const [doc, estilosXml, numeracaoXml] = await Promise.all([
    xml("word/document.xml"), xml("word/styles.xml"), xml("word/numbering.xml"),
  ]);
  if (!doc) throw new ErroDeLeitura("Este arquivo não parece ser um documento do Word.");

  const estilos = new Map<string, Estilo>();
  let padrao: string | undefined;
  for (const el of filhos(estilosXml?.documentElement, "style")) {
    const id = el.getAttributeNS(W, "styleId")!;
    estilos.set(id, { ...lerEstilo(filho(el, "pPr"), filho(el, "rPr")), base: val(filho(el, "basedOn")) });
    if (el.getAttributeNS(W, "type") === "paragraph" && ["1", "true"].includes(el.getAttributeNS(W, "default") ?? "")) padrao = id;
  }
  const estiloCompleto = (id?: string, visitados = 0): Estilo | undefined => {
    const e = id ? estilos.get(id) : undefined;
    return e && visitados < 10 ? somar(estiloCompleto(e.base, visitados + 1), e) : e;
  };

  const lerParagrafos = (raiz: Document, numerar: (pPr?: Element) => string) => {
    const saida: { p: Element; par: Paragrafo }[] = [];
    for (const p of [...raiz.getElementsByTagNameNS(W, "p")]) {
      if (naCopia(p)) continue;
      const pPr = filho(p, "pPr");
      const doParagrafo = somar(estiloCompleto(val(filho(pPr, "pStyle")) ?? padrao), { align: val(filho(pPr, "jc")) });
      const align: Alinhamento = ({ center: "center", right: "right", end: "right", both: "justify", distribute: "justify" } as Record<string, Alinhamento>)[doParagrafo.align ?? ""] ?? "left";
      let linhas: Trecho[][] = [[]];
      const marcador = numerar(pPr);
      if (marcador) linhas[0].push({ text: marcador });
      for (const r of [...p.getElementsByTagNameNS(W, "r")]) {
        if (paragrafoDono(r) !== p) continue;
        const rPr = filho(r, "rPr");
        const e = somar(doParagrafo, estiloCompleto(val(filho(rPr, "rStyle"))), lerEstilo(undefined, rPr));
        for (const n of [...r.children]) {
          if (n.namespaceURI !== W) continue;
          if (n.localName === "br" || n.localName === "cr") { linhas.push([]); continue; }
          const texto = n.localName === "t" ? n.textContent ?? ""
            : n.localName === "tab" ? " "
            : n.localName === "noBreakHyphen" ? "-" : "";
          if (texto) linhas[linhas.length - 1].push({ text: e.caps ? texto.toUpperCase() : texto, bold: e.bold, italic: e.italic, underline: e.underline });
        }
      }
      if (linhas.length > 1) linhas = linhas.filter((l, i) => i > 0 || l.length);
      for (const runs of linhas) saida.push({ p, par: limpar({ align, runs }) });
    }
    return saida;
  };

  const lidos = lerParagrafos(doc, criarNumerador(numeracaoXml));
  const avisos: string[] = [];
  const paragrafos: Paragrafo[] = [];
  let linhaAtual: Element | null = null;
  let celulaAtual: Element | null = null;
  for (const { p, par } of lidos) {
    const tr = linhaDaTabela(p);
    if (tr && filhos(tr, "tc").length > 1) {
      if (!textoDe(par).trim()) continue;
      const celula = p.closest("tc") ?? p.parentElement;
      if (tr === linhaAtual) {
        const linha = paragrafos[paragrafos.length - 1];
        const antes = textoDe(linha).trimEnd();
        const rotulo = filhos(tr, "tc").length === 2 && antes.length < 40 && !/\d/.test(antes);
        linha.runs.push({ text: celula === celulaAtual || antes.endsWith(":") ? " " : rotulo ? ": " : " | " }, ...par.runs);
      } else {
        paragrafos.push({ ...par, align: "left" });
      }
      linhaAtual = tr;
      celulaAtual = celula;
      if (!avisos.length) avisos.push("O documento tem uma tabela. Cada linha dela virou uma linha de texto; confira se ficou bom.");
    } else {
      linhaAtual = null;
      paragrafos.push(par);
    }
  }

  const partes = async (tipo: "header" | "footer") => {
    const textos: string[] = [];
    for (const nome of Object.keys(zip.files).filter((n) => new RegExp(`^word/${tipo}\\d*\\.xml$`).test(n)).sort()) {
      const parte = await xml(nome);
      if (parte) textos.push(...lerParagrafos(parte, () => "").map(({ par }) => textoDe(par).trim()));
    }
    return [...new Set(textos)].filter((t) => t && !/^(p[áa]g(ina|\.)?)?\s*\d*\s*(de|\/)?\s*\d*$/i.test(t));
  };

  if (!paragrafos.some((p) => textoDe(p).trim())) {
    throw new ErroDeLeitura("Este documento não tem texto, só imagem. Se ele foi escaneado, o sistema não consegue ler.");
  }
  return { paragrafos, cabecalho: await partes("header"), rodape: await partes("footer"), avisos };
}

/** Normaliza espaços sem perder o estilo de cada trecho. */
function limpar(p: Paragrafo): Paragrafo {
  let anterior = " ";
  const runs = p.runs.map((r) => {
    let text = "";
    for (const c of r.text.normalize("NFC").replace(/[\s\u00a0]/g, " ").replace(/[\u200b\u00ad]/g, "").replace(/\u2011/g, "-")) {
      if (c === " " && anterior === " ") continue;
      text += c;
      anterior = c;
    }
    return { ...r, text };
  });
  const juntos = juntarTrechos(runs);
  const ult = juntos[juntos.length - 1];
  if (ult) ult.text = ult.text.trimEnd();
  return { align: p.align, runs: juntos.filter((r) => r.text) };
}

// ── PDF ─────────────────────────────────────────────────────────────────────

interface Pedaco { texto: string; x: number; fim: number; y: number; altura: number; negrito: boolean; italico: boolean }
interface Linha { pedacos: Pedaco[]; x: number; fim: number; y: number; altura: number; pagina: number }

async function lerPdf(arquivo: File): Promise<DocumentoLido> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  }
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (e) {
    console.error("Erro ao abrir PDF:", e);
    throw new ErroDeLeitura("Não consegui abrir este PDF. Ele pode estar corrompido ou protegido por senha.");
  }

  const linhas: Linha[] = [];
  let largura = 595;
  for (let n = 1; n <= pdf.numPages; n++) {
    const pagina = await pdf.getPage(n);
    largura = pagina.getViewport({ scale: 1 }).width;
    await pagina.getOperatorList(); // carrega as fontes, de onde vem o negrito
    const { items } = await pagina.getTextContent();
    const pedacos: Pedaco[] = [];
    for (const it of items) {
      if (!("str" in it) || !it.str) continue;
      let fonte = "";
      try { fonte = pagina.commonObjs.get(it.fontName)?.name ?? ""; } catch { /* fonte sem nome: fica sem estilo */ }
      const x = it.transform[4];
      pedacos.push({
        texto: it.str, x, fim: x + it.width, y: it.transform[5], altura: Math.abs(it.transform[3]) || it.height || 10,
        negrito: /bold|black|heavy/i.test(fonte), italico: /italic|oblique/i.test(fonte),
      });
    }
    pedacos.sort((a, b) => b.y - a.y || a.x - b.x);
    const daPagina: Linha[] = [];
    for (const p of pedacos) {
      const ult = daPagina[daPagina.length - 1];
      if (ult && Math.abs(ult.y - p.y) < Math.max(ult.altura, p.altura) * 0.4) ult.pedacos.push(p);
      else if (p.texto.trim()) daPagina.push({ pedacos: [p], x: 0, fim: 0, y: p.y, altura: p.altura, pagina: n });
    }
    for (const l of daPagina) {
      l.pedacos.sort((a, b) => a.x - b.x);
      const visiveis = l.pedacos.filter((p) => p.texto.trim());
      l.x = Math.min(...visiveis.map((p) => p.x));
      l.fim = Math.max(...visiveis.map((p) => p.fim));
      l.altura = Math.max(...visiveis.map((p) => p.altura));
    }
    linhas.push(...daPagina);
  }
  if (!linhas.length) {
    throw new ErroDeLeitura("Este PDF é uma imagem (foto ou escaneado), então não dá para ler o texto. Se tiver o arquivo do Word, importe ele.");
  }

  const esquerda = Math.min(...linhas.map((l) => l.x));
  const direita = Math.max(...linhas.map((l) => l.fim));
  const util = direita - esquerda;
  const alinhamento = (l: Linha): Alinhamento => {
    const folgaEsq = l.x - esquerda;
    const folgaDir = direita - l.fim;
    if (folgaEsq > util * 0.08 && Math.abs((l.x + l.fim) / 2 - largura / 2) < largura * 0.03) return "center";
    if (folgaEsq > util * 0.25 && folgaDir < util * 0.05) return "right";
    return "left";
  };
  const espacos = linhas.slice(1).map((l, i) => (l.pagina === linhas[i].pagina ? linhas[i].y - l.y : 0)).filter((d) => d > 0).sort((a, b) => a - b);
  const entrelinha = espacos[Math.floor(espacos.length * 0.3)] ?? 14;

  const paragrafos: Paragrafo[] = [];
  let anterior: Linha | undefined;
  for (const l of linhas) {
    const align = alinhamento(l);
    const trechos: Trecho[] = [];
    let fim = l.x;
    for (const p of l.pedacos) {
      if (p.x - fim > l.altura * 0.15) trechos.push({ text: " " });
      trechos.push({ text: p.texto, bold: p.negrito, italic: p.italico });
      fim = p.fim;
    }
    const distancia = anterior && anterior.pagina === l.pagina ? anterior.y - l.y : entrelinha;
    const atual = paragrafos[paragrafos.length - 1];
    const continua = anterior && atual && align === "left" && atual.align === "left"
      && distancia < entrelinha * 1.45 && anterior.fim > direita - util * 0.15
      && l.x - esquerda < util * 0.04;
    if (continua) {
      const hifen = /[a-zà-ÿ]-$/.test(textoDe(atual).trimEnd());
      atual.runs.push(...(hifen ? [] : [{ text: " " }]), ...trechos);
    } else {
      if (anterior && distancia > entrelinha * 1.8) paragrafos.push({ align: "left", runs: [] });
      paragrafos.push({ align, runs: trechos });
    }
    anterior = l;
  }
  return { paragrafos: paragrafos.map(limpar), cabecalho: [], rodape: [], avisos: [] };
}
