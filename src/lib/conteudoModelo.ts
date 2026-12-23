/**
 * Formato guardado no banco: um parágrafo por linha, <b>, <i>, <u>, {{campo}} e,
 * em volta da linha, <centro>, <direita> ou <esquerda>; sem nada, é justificado.
 * Quem usa o sistema não vê esse formato: o editor mostra a folha pronta.
 */
export type Alinhamento = "left" | "center" | "right" | "justify";

export interface Trecho {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface Paragrafo {
  align: Alinhamento;
  runs: Trecho[];
}

const TAG_DO_ALINHAMENTO = { center: "centro", right: "direita", left: "esquerda" } as const;
const ALINHAMENTO_DA_TAG: Record<string, Alinhamento> = { centro: "center", direita: "right", esquerda: "left" };

export const textoDe = (p: Paragrafo) => p.runs.map((r) => r.text).join("");

export function lerConteudo(conteudo: string): Paragrafo[] {
  return conteudo.split(/\r?\n/).map((linha) => {
    const m = linha.trim().match(/^<(centro|direita|esquerda)>(.*)<\/\1>$/);
    const texto = m ? m[2] : linha;
    const runs: Trecho[] = [];
    const estilo = { bold: false, italic: false, underline: false };
    for (const parte of texto.split(/(<\/?[biu]>)/i)) {
      const tag = parte.match(/^<(\/?)([biu])>$/i);
      if (tag) {
        const chave = ({ b: "bold", i: "italic", u: "underline" } as const)[tag[2].toLowerCase() as "b" | "i" | "u"];
        estilo[chave] = !tag[1];
      } else if (parte) {
        runs.push({ text: parte, ...estilo });
      }
    }
    return { align: m ? ALINHAMENTO_DA_TAG[m[1]] : "justify", runs };
  });
}

export function gravarConteudo(paragrafos: Paragrafo[]): string {
  return paragrafos.map((p) => {
    const texto = juntarTrechos(p.runs).map((r) => {
      let t = r.text;
      if (r.underline) t = `<u>${t}</u>`;
      if (r.italic) t = `<i>${t}</i>`;
      if (r.bold) t = `<b>${t}</b>`;
      return t;
    }).join("");
    return p.align === "justify" || !texto.trim()
      ? texto
      : `<${TAG_DO_ALINHAMENTO[p.align]}>${texto}</${TAG_DO_ALINHAMENTO[p.align]}>`;
  }).join("\n");
}

export function juntarTrechos(runs: Trecho[]): Trecho[] {
  const saida: Trecho[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const ult = saida[saida.length - 1];
    if (ult && !!ult.bold === !!r.bold && !!ult.italic === !!r.italic && !!ult.underline === !!r.underline) ult.text += r.text;
    else saida.push({ ...r });
  }
  return saida;
}
