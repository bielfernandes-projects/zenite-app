import { ReactNode } from "react";
import { Alinhamento, lerConteudo, textoDe } from "@/lib/conteudoModelo";
import { ASSINATURA_BASE64 } from "@/lib/assets";
import { campo, formatarDataExtenso, SEM_DADO, substituirTags } from "@/lib/campos";
import { dataNoFim, ESCOLA, ModeloParaImprimir } from "@/lib/documentoPdf";
import type { Aluno, Matricula } from "@/lib/api";

interface FolhaProps {
  modelo: ModeloParaImprimir;
  /** Texto do documento: o editor ou o texto já preenchido. */
  children: ReactNode;
}

/** A folha como ela sai no PDF: timbre, título, texto, data, assinatura e rodapé. */
export function FolhaDocumento({ modelo, children }: FolhaProps) {
  const rodape = (modelo.rodape ?? "").trim();
  return (
    <div className="mx-auto flex min-h-[760px] w-full max-w-[720px] flex-col bg-white px-6 py-8 max-sm:px-4 text-[15px] leading-7 text-black shadow-md ring-1 ring-black/5 sm:px-12">
      {modelo.cabecalho !== false && (
        <div className="mb-8 flex items-center gap-4 text-[11px] leading-[1.45] max-sm:gap-3 max-sm:text-[10px] max-sm:[&>div]:min-w-0 max-sm:[&>div]:[overflow-wrap:anywhere]">
          <img src="/logo.png" alt="Logo da escola" className="h-20 w-24 shrink-0 object-contain max-sm:w-16" />
          <div>
            <p className="text-sm font-bold">{ESCOLA.nome}</p>
            {ESCOLA.linhas.map((l) => <p key={l[0]}>{l.join("   ·   ")}</p>)}
          </div>
        </div>
      )}
      <p className="mb-6 text-center text-lg font-bold uppercase">{modelo.titulo_impresso || modelo.titulo || "TÍTULO"}</p>
      <div className="folha-texto">{children}</div>
      <div className="mt-10 self-end text-center">
        {dataNoFim(modelo.conteudo) && <p>{formatarDataExtenso()}</p>}
        {modelo.requer_assinatura !== false && (
          <div className="mt-3 leading-tight">
            <img src={`data:image/png;base64,${ASSINATURA_BASE64}`} alt="Assinatura da direção" className="mx-auto h-16 object-contain" />
            <p className="font-bold">{ESCOLA.diretor}</p>
            <p className="text-sm">{ESCOLA.cargo}</p>
          </div>
        )}
      </div>
      {rodape && <p className="mt-auto whitespace-pre-line border-t border-black/30 pt-2 text-center text-[11px] leading-4">{rodape}</p>}
    </div>
  );
}

const CLASSE: Record<Alinhamento, string> = { left: "text-left", center: "text-center", right: "text-right", justify: "text-justify" };

/** Texto do modelo com os dados do aluno; o que falta no cadastro aparece marcado. */
export function TextoPreenchido({ conteudo, aluno, matricula }: { conteudo: string; aluno: Aluno; matricula?: Matricula | null }) {
  return (
    <>
      {lerConteudo(conteudo).map((p, i) => (
        <p key={i} className={`min-h-[1.75rem] ${CLASSE[p.align]}`}>
          {textoDe(p) && p.runs.map((r, k) => (
            <span key={k} className={[r.bold && "font-bold", r.italic && "italic", r.underline && "underline"].filter(Boolean).join(" ")}>
              {r.text.split(/(\{\{\s*\w+\s*\}\})/).map((t, j) => {
                const id = t.match(/^\{\{\s*(\w+)/)?.[1];
                if (!id || !campo(id)) return t;
                const valor = substituirTags(t, aluno, matricula);
                return valor === SEM_DADO
                  ? <mark key={j} className="rounded bg-amber-200 px-1">{valor}</mark>
                  : valor;
              })}
            </span>
          ))}
        </p>
      ))}
    </>
  );
}
