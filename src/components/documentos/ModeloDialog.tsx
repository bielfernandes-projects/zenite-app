import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent } from "@tiptap/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileUp, Loader2, PenLine, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { alunosApi, templatesApi, DadosDoModelo, TemplateDocumento } from "@/lib/api";
import { gravarConteudo, lerConteudo, Paragrafo } from "@/lib/conteudoModelo";
import { campo } from "@/lib/campos";
import { acharAluno, montarModelo, pendencias } from "@/lib/importarModelo";
import { ErroDeLeitura, lerDocumento } from "@/lib/lerDocumento";
import { FolhaDocumento } from "@/components/documentos/FolhaDocumento";
import { BarraDoEditor, camposNoTexto, MenuDeCampos, paraEditor, trocarCampo, useEditorDeModelo } from "@/components/documentos/EditorModelo";

const VAZIO: DadosDoModelo = {
  titulo: "", titulo_impresso: "", conteudo: "", status: "Ativo", requer_assinatura: true, cabecalho: true, rodape: "",
};

interface Props {
  open: boolean;
  onClose: () => void;
  /** Modelo em edição; sem ele, começa pela importação. */
  modelo: TemplateDocumento | null;
}

export default function ModeloDialog({ open, onClose, modelo }: Props) {
  const queryClient = useQueryClient();
  const [etapa, setEtapa] = useState<"escolher" | "editar">("escolher");
  const [dados, setDados] = useState<DadosDoModelo>(VAZIO);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [lendo, setLendo] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [alterado, setAlterado] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const leitura = useRef(0);

  const mudar = (parte: Partial<DadosDoModelo>) => {
    setDados((d) => ({ ...d, ...parte }));
    setAlterado(true);
  };
  const editor = useEditorDeModelo((paragrafos: Paragrafo[]) => mudar({ conteudo: gravarConteudo(paragrafos) }));

  useEffect(() => {
    if (!open || !editor) return;
    leitura.current++;
    setAvisos([]);
    setLendo(false);
    setAlterado(false);
    setEtapa(modelo ? "editar" : "escolher");
    const { titulo, titulo_impresso, conteudo, status, requer_assinatura, cabecalho, rodape } = modelo ?? VAZIO;
    setDados({
      titulo, conteudo, status, titulo_impresso: titulo_impresso ?? "", requer_assinatura: requer_assinatura ?? true,
      cabecalho: cabecalho ?? true, rodape: rodape ?? "",
    });
    editor.commands.setContent(paraEditor(lerConteudo(conteudo)), false);
  }, [open, modelo, editor]);

  const importar = async (arquivo?: File) => {
    if (!arquivo || !editor || lendo) return;
    const vez = ++leitura.current;
    setLendo(true);
    try {
      const lido = await lerDocumento(arquivo);
      // O documento costuma ser de um aluno que está no cadastro: com os dados dele, a troca é exata
      let aluno = null;
      try {
        const { items } = await alunosApi.list();
        const achado = acharAluno(lido, items);
        aluno = achado ? await alunosApi.get(achado.id) : null;
      } catch (e) {
        console.error("Importação sem o cadastro de alunos:", e);
      }
      const m = montarModelo(lido, aluno, arquivo.name);
      if (vez !== leitura.current) return;
      editor.commands.setContent(paraEditor(m.paragrafos, m.encontrados), false);
      setDados({
        titulo: m.titulo, titulo_impresso: m.titulo_impresso, conteudo: gravarConteudo(m.paragrafos), status: "Ativo",
        requer_assinatura: m.requer_assinatura, cabecalho: m.cabecalho, rodape: m.rodape,
      });
      setAvisos(m.avisos);
      setAlterado(true);
      setEtapa("editar");
    } catch (e) {
      if (vez !== leitura.current) return;
      if (!(e instanceof ErroDeLeitura)) console.error("Erro ao importar modelo:", e);
      toast.error(e instanceof ErroDeLeitura ? e.message : "Não consegui ler este documento. Tente salvar de novo no Word e importar outra vez.");
    } finally {
      if (vez === leitura.current) setLendo(false);
    }
  };

  const salvar = useMutation({
    mutationFn: () => {
      const payload = { ...dados, titulo: dados.titulo.trim(), titulo_impresso: dados.titulo_impresso?.trim() || dados.titulo.trim().toUpperCase(), rodape: dados.rodape?.trim() ?? "" };
      return modelo ? templatesApi.update(modelo.id, payload) : templatesApi.create(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["templates-documentos"] });
      toast.success(modelo ? "Modelo atualizado!" : "Modelo salvo! Ele já pode ser usado em \"Gerar Documento\".");
      onClose();
    },
    onError: (e) => {
      console.error("Erro ao salvar modelo:", e);
      toast.error("Não foi possível salvar o modelo. Tente novamente em alguns instantes.");
    },
  });

  const tentarSalvar = () => {
    if (!dados.titulo.trim()) return toast.error("Dê um nome para o modelo.");
    if (!dados.conteudo.trim()) return toast.error("O documento está sem texto.");
    salvar.mutate();
  };

  const fechar = () => {
    if (salvar.isPending) return;
    if (alterado && !confirm("Sair sem salvar este modelo?")) return;
    onClose();
  };

  // Campos iguais (mesmo dado e mesmo texto original) são mostrados e trocados juntos
  const grupos = useMemo(() => {
    const mapa = new Map<string, { id: string; original: string | null; posicoes: number[] }>();
    for (const c of editor && dados.conteudo ? camposNoTexto(editor) : []) {
      const chave = `${c.id}|${c.original ?? ""}`;
      mapa.set(chave, { ...c, posicoes: [...(mapa.get(chave)?.posicoes ?? []), c.pos] });
    }
    return [...mapa.values()];
  }, [editor, dados.conteudo]);
  const conferir = useMemo(() => pendencias(dados.conteudo), [dados.conteudo]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && fechar()}>
      <DialogContent
        className={etapa === "editar" ? "flex h-[94vh] max-w-6xl flex-col gap-4 overflow-hidden" : "max-w-xl"}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{modelo ? "Editar modelo" : "Novo modelo"}</DialogTitle>
          <DialogDescription>
            {etapa === "escolher"
              ? "Importe um documento que a escola já usa. O sistema acha o que muda de um aluno para outro."
              : "As etiquetas laranja recebem os dados de cada aluno. O resto do texto sai sempre igual."}
          </DialogDescription>
        </DialogHeader>

        {etapa === "escolher" && (
          <div className="space-y-4">
            <button
              type="button"
              disabled={lendo}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastando(false); importar(e.dataTransfer.files[0]); }}
              className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors hover:border-primary hover:bg-muted/50 ${arrastando ? "border-primary bg-muted" : ""}`}
            >
              {lendo ? <Loader2 className="h-9 w-9 animate-spin text-muted-foreground" /> : <FileUp className="h-9 w-9 text-muted-foreground" />}
              <span className="font-medium">{lendo ? "Lendo o documento..." : "Escolher documento ou arrastar para cá"}</span>
              <span className="text-sm text-muted-foreground">Word (.docx) ou PDF. Pode ser um documento já preenchido de um aluno.</span>
            </button>
            <input
              ref={inputRef} type="file" accept=".docx,.pdf,.doc" className="hidden" aria-label="Documento para importar"
              onChange={(e) => { importar(e.target.files?.[0]); e.target.value = ""; }}
            />
            <Button variant="ghost" className="w-full" disabled={lendo} onClick={() => setEtapa("editar")}>
              <PenLine className="mr-2 h-4 w-4" /> Não tenho o documento, quero escrever do zero
            </Button>
          </div>
        )}

        {etapa === "editar" && editor && (
          <>
            <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto lg:content-stretch lg:grid-cols-[1fr_320px] lg:overflow-hidden">
              <div className="flex min-w-0 flex-col gap-3 lg:min-h-0">
                <BarraDoEditor editor={editor} />
                <div className="rounded-lg bg-muted p-3 sm:p-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                  <FolhaDocumento modelo={dados}>
                    <EditorContent editor={editor} />
                  </FolhaDocumento>
                </div>
              </div>

              <div className="min-w-0 space-y-5 lg:overflow-y-auto lg:pr-1">
                {(avisos.length > 0 || conferir.length > 0) && (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                    <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" /> Confira antes de salvar</p>
                    {avisos.map((a) => <p key={a}>{a}</p>)}
                    {conferir.length > 0 && (
                      <p>
                        Isto vai sair igual para todos os alunos: {conferir.slice(0, 6).map((c, i) => <span key={c}>{i > 0 && ", "}<b>{c}</b></span>)}
                        {conferir.length > 6 && ` e mais ${conferir.length - 6}`}. Se muda de um para outro, selecione no texto e clique em "Inserir campo".
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-sm font-medium">Campos neste documento ({grupos.length})</p>
                  {grupos.length === 0 && (
                    <p className="text-sm text-muted-foreground">Nenhum ainda. Selecione um trecho no texto e clique em "Inserir campo".</p>
                  )}
                  {grupos.map((g) => (
                    <div key={`${g.id}|${g.original}`} className="flex items-center gap-2 rounded-lg border p-2">
                      <div className="min-w-0 flex-1">
                        {g.original && <p className="truncate text-xs text-muted-foreground" title={g.original}>{g.original}</p>}
                        <MenuDeCampos atual={g.id} aoEscolher={(id) => trocarCampo(editor, g.posicoes, id)}>
                          <button type="button" title="Trocar o campo" className="rounded bg-orange-100 px-1.5 py-0.5 text-sm font-medium text-orange-900 ring-1 ring-orange-300 hover:bg-orange-200">
                            {campo(g.id)?.label ?? g.id}{g.posicoes.length > 1 && ` (${g.posicoes.length}x)`} ▾
                          </button>
                        </MenuDeCampos>
                      </div>
                      <Button
                        type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0"
                        aria-label={g.original ? `Voltar para "${g.original}"` : `Tirar ${campo(g.id)?.label}`}
                        title={g.original ? "Não é um campo: voltar o texto original" : "Tirar do texto"}
                        onClick={() => trocarCampo(editor, g.posicoes, null)}
                      >
                        <Undo2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="modelo-nome">Nome do modelo</Label>
                  <Input id="modelo-nome" value={dados.titulo} onChange={(e) => mudar({ titulo: e.target.value })} placeholder="Ex.: Declaração de Matrícula" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="modelo-titulo">Título na folha</Label>
                  <Input id="modelo-titulo" value={dados.titulo_impresso} onChange={(e) => mudar({ titulo_impresso: e.target.value })} placeholder="Ex.: DECLARAÇÃO" />
                </div>
                <div className="space-y-3">
                  {([
                    ["cabecalho", "Logo e dados da escola no topo"],
                    ["requer_assinatura", "Assinatura da direção"],
                  ] as const).map(([chave, rotulo]) => (
                    <div key={chave} className="flex items-center gap-3">
                      <Switch id={chave} checked={!!dados[chave]} onCheckedChange={(v) => mudar({ [chave]: v })} />
                      <Label htmlFor={chave} className="cursor-pointer font-normal">{rotulo}</Label>
                    </div>
                  ))}
                  <div className="flex items-center gap-3">
                    <Switch id="modelo-ativo" checked={dados.status === "Ativo"} onCheckedChange={(v) => mudar({ status: v ? "Ativo" : "Inativo" })} />
                    <Label htmlFor="modelo-ativo" className="cursor-pointer font-normal">Disponível para gerar documentos</Label>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="modelo-rodape">Rodapé (opcional)</Label>
                  <Textarea id="modelo-rodape" rows={2} value={dados.rodape} onChange={(e) => mudar({ rodape: e.target.value })} placeholder="Aparece no fim de todas as páginas" />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t pt-4">
              <Button variant="outline" onClick={fechar}>Cancelar</Button>
              <Button onClick={tentarSalvar} disabled={salvar.isPending}>
                {salvar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar modelo
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
