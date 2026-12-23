import { ReactNode } from "react";
import { EditorContent, JSONContent, Node, NodeViewWrapper, NodeViewProps, ReactNodeViewRenderer, useEditor, Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, Plus, Redo2, Underline as Sublinhado, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Alinhamento, Paragrafo } from "@/lib/conteudoModelo";
import { campo, CAMPOS } from "@/lib/campos";
import type { CampoEncontrado } from "@/lib/importarModelo";

function Etiqueta({ node, selected }: NodeViewProps) {
  return (
    <NodeViewWrapper as="span" title={node.attrs.original ? `No documento estava: ${node.attrs.original}` : undefined}>
      <span className={`mx-px cursor-pointer whitespace-nowrap rounded bg-orange-100 px-1.5 py-0.5 text-[0.85em] font-medium text-orange-900 ring-1 ring-orange-300 ${selected ? "bg-orange-300 ring-2" : ""}`}>
        {campo(node.attrs.id)?.label ?? node.attrs.id}
      </span>
    </NodeViewWrapper>
  );
}

/** Lugar que vai receber um dado do aluno. `original` só existe durante a importação e não é gravado. */
const Campo = Node.create({
  name: "campo",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ id: { default: null }, original: { default: null } }),
  parseHTML: () => [{ tag: "span[data-campo]", getAttrs: (el) => ({ id: (el as HTMLElement).dataset.campo }) }],
  renderHTML: ({ node }) => ["span", { "data-campo": node.attrs.id }, campo(node.attrs.id)?.label ?? node.attrs.id],
  renderText: ({ node }) => `{{${node.attrs.id}}}`,
  addNodeView: () => ReactNodeViewRenderer(Etiqueta, { as: "span" }),
});

export function paraEditor(paragrafos: Paragrafo[], encontrados: CampoEncontrado[] = []): JSONContent {
  const fila = [...encontrados];
  return {
    type: "doc",
    content: (paragrafos.length ? paragrafos : [{ align: "justify" as const, runs: [] }]).map((p) => ({
      type: "paragraph",
      attrs: { textAlign: p.align },
      content: p.runs.flatMap((r) => {
        const marks = [r.bold && { type: "bold" }, r.italic && { type: "italic" }, r.underline && { type: "underline" }].filter(Boolean) as JSONContent["marks"];
        return r.text.split(/(\{\{\s*\w+\s*\}\})/).filter(Boolean).map((t): JSONContent => {
          const id = t.match(/^\{\{\s*(\w+)\s*\}\}$/)?.[1];
          if (!id || !campo(id)) return { type: "text", text: t, marks };
          const original = fila[0]?.tag === id ? fila.shift()!.original : null;
          return { type: "campo", attrs: { id, original }, marks };
        });
      }),
    })),
  };
}

export function doEditor(json: JSONContent): Paragrafo[] {
  return (json.content ?? []).flatMap((p) => {
    const linhas: Paragrafo[] = [{ align: (p.attrs?.textAlign as Alinhamento) || "justify", runs: [] }];
    for (const n of p.content ?? []) {
      if (n.type === "hardBreak") { linhas.push({ align: linhas[0].align, runs: [] }); continue; }
      const tem = (t: string) => !!n.marks?.some((m) => m.type === t);
      linhas[linhas.length - 1].runs.push({
        text: n.type === "campo" ? `{{${n.attrs?.id}}}` : n.text ?? "",
        bold: tem("bold"), italic: tem("italic"), underline: tem("underline"),
      });
    }
    return linhas;
  });
}

interface CampoNoTexto { pos: number; id: string; original: string | null }

export function camposNoTexto(editor: Editor): CampoNoTexto[] {
  const saida: CampoNoTexto[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "campo") saida.push({ pos, id: n.attrs.id, original: n.attrs.original });
  });
  return saida;
}

/** Troca o campo em todas as posições dadas; sem `id`, volta o texto que estava no documento. */
export function trocarCampo(editor: Editor, posicoes: number[], id: string | null) {
  const { tr, schema } = editor.state;
  for (const pos of [...posicoes].sort((a, b) => b - a)) {
    const n = tr.doc.nodeAt(pos);
    if (!n) continue;
    if (id) tr.setNodeMarkup(pos, undefined, { ...n.attrs, id }, n.marks);
    else if (n.attrs.original) tr.replaceWith(pos, pos + n.nodeSize, schema.text(n.attrs.original, n.marks));
    else tr.delete(pos, pos + n.nodeSize);
  }
  editor.view.dispatch(tr);
}

export function useEditorDeModelo(aoMudar: (paragrafos: Paragrafo[]) => void) {
  return useEditor({
    extensions: [
      StarterKit.configure({
        heading: false, bulletList: false, orderedList: false, listItem: false, blockquote: false,
        code: false, codeBlock: false, strike: false, horizontalRule: false,
      }),
      Underline,
      TextAlign.configure({ types: ["paragraph"], defaultAlignment: "justify" }),
      Campo,
    ],
    editorProps: { attributes: { class: "min-h-[200px] outline-none [&_p]:text-justify [&_p]:min-h-[1.75rem]", "aria-label": "Texto do documento" } },
    onUpdate: ({ editor }) => aoMudar(doEditor(editor.getJSON())),
  });
}

const GRUPOS = ["Aluno", "Responsáveis", "Escola", "Data"] as const;

export function MenuDeCampos({ aoEscolher, children, atual }: { aoEscolher: (id: string) => void; children: ReactNode; atual?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-60 overflow-y-auto">
        {GRUPOS.map((g) => (
          <div key={g}>
            <DropdownMenuLabel className="text-xs text-muted-foreground">{g}</DropdownMenuLabel>
            {CAMPOS.filter((c) => c.grupo === g).map((c) => (
              <DropdownMenuItem key={c.id} onSelect={() => aoEscolher(c.id)} className={c.id === atual ? "font-semibold" : ""}>
                {c.label}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function BarraDoEditor({ editor }: { editor: Editor }) {
  const botao = (rotulo: string, Icone: typeof Bold, acao: () => void, ativo = false) => (
    <Button
      key={rotulo} type="button" size="icon" variant={ativo ? "secondary" : "ghost"} className="h-8 w-8"
      aria-label={rotulo} title={rotulo} aria-pressed={ativo}
      onMouseDown={(e) => e.preventDefault()} onClick={acao}
    >
      <Icone className="h-4 w-4" />
    </Button>
  );
  const alinhar = (a: Alinhamento) => () => editor.chain().focus().setTextAlign(a).run();
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg border bg-card p-1 shadow-sm">
      <MenuDeCampos
        aoEscolher={(id) => {
          const { from, to } = editor.state.selection;
          const original = editor.state.doc.textBetween(from, to, " ") || null;
          editor.chain().focus().insertContent({ type: "campo", attrs: { id, original } }).run();
        }}
      >
        <Button type="button" size="sm" className="h-8" onMouseDown={(e) => e.preventDefault()}>
          <Plus className="mr-1 h-4 w-4" /> Inserir campo
        </Button>
      </MenuDeCampos>
      <span className="mx-1 h-5 w-px bg-border" />
      {botao("Negrito", Bold, () => editor.chain().focus().toggleBold().run(), editor.isActive("bold"))}
      {botao("Itálico", Italic, () => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"))}
      {botao("Sublinhado", Sublinhado, () => editor.chain().focus().toggleUnderline().run(), editor.isActive("underline"))}
      <span className="mx-1 h-5 w-px bg-border" />
      {botao("Alinhar à esquerda", AlignLeft, alinhar("left"), editor.isActive({ textAlign: "left" }))}
      {botao("Centralizar", AlignCenter, alinhar("center"), editor.isActive({ textAlign: "center" }))}
      {botao("Alinhar à direita", AlignRight, alinhar("right"), editor.isActive({ textAlign: "right" }))}
      {botao("Justificar", AlignJustify, alinhar("justify"), editor.isActive({ textAlign: "justify" }))}
      <span className="mx-1 h-5 w-px bg-border" />
      {botao("Desfazer", Undo2, () => editor.chain().focus().undo().run())}
      {botao("Refazer", Redo2, () => editor.chain().focus().redo().run())}
    </div>
  );
}

