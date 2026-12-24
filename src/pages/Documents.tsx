import { lazy, Suspense, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FileDown, FileUp, Loader2, Pencil, Trash2, Tags } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  alunosApi,
  templatesApi,
  Aluno,
  TemplateDocumento,
  getMatriculaAtiva,
  logOperacao,
  AlunoComMatriculas,
} from "@/lib/api";
import { campo, camposFaltando } from "@/lib/campos";
import { gerarDocumentoPDF } from "@/lib/documentoPdf";
import { FolhaDocumento, TextoPreenchido } from "@/components/documentos/FolhaDocumento";

const ModeloDialog = lazy(() => import("@/components/documentos/ModeloDialog"));

export default function Documents() {
  const queryClient = useQueryClient();

  const [selectedStudent, setSelectedStudent] = useState<Aluno | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateDocumento | null>(null);
  const [comboOpen, setComboOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateDocumento | null>(null);

  const { data: alunos } = useQuery({
    queryKey: ["alunos", "documentos"],
    queryFn: () => alunosApi.list({ limit: 500, withMatriculas: true }),
  });

  const { data: templates = [], isLoading: templatesLoading } = useQuery({
    queryKey: ["templates-documentos"],
    queryFn: () => templatesApi.list(),
  });

  const { data: templatesAtivos = [] } = useQuery({
    queryKey: ["templates-documentos", "ativos"],
    queryFn: () => templatesApi.listAtivos(),
  });

  // A lista traz só parte dos campos; o documento precisa do cadastro completo
  const { data: alunoCompleto } = useQuery({
    queryKey: ["aluno", selectedStudent?.id, "documento"],
    queryFn: () => alunosApi.get(selectedStudent!.id),
    enabled: !!selectedStudent,
    staleTime: 0,
  });
  const matriculaDoAluno = alunoCompleto ? getMatriculaAtiva(alunoCompleto) : null;
  // O modelo escolhido pode ter sido editado depois da escolha
  const modeloAtual = templatesAtivos.find((t) => t.id === selectedTemplate?.id) ?? null;
  const faltando = alunoCompleto && modeloAtual ? camposFaltando(modeloAtual.conteudo, alunoCompleto, matriculaDoAluno) : [];

  const deleteMutation = useMutation({
    mutationFn: (id: string) => templatesApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["templates-documentos"] });
      toast.success("Modelo excluído com sucesso!");
    },
    onError: (err) => {
      console.error("Erro ao excluir template:", err);
      toast.error("Não foi possível excluir o modelo. Tente novamente em alguns instantes.");
    },
  });

  const alunosAtivos = ((alunos?.items || []) as AlunoComMatriculas[]).filter((s) => s.situacao === "Ativo");

  const handleGenerate = async () => {
    if (!selectedStudent || !modeloAtual) {
      toast.error("Selecione um aluno e um modelo.");
      return;
    }
    setLoading(true);

    try {
      const aluno = await alunosApi.get(selectedStudent.id);
      const blob = await gerarDocumentoPDF(modeloAtual, aluno, getMatriculaAtiva(aluno));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${modeloAtual.titulo.replace(/\s+/g, "_")}_${selectedStudent.nome.replace(/\s+/g, "_")}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      void logOperacao("PDF_GENERATED", "templates_documentos", modeloAtual.titulo, { titulo_impresso: modeloAtual.titulo_impresso });
      toast.success("Documento gerado com sucesso!");
    } catch (e) {
      console.error("Erro ao gerar documento:", e);
      toast.error("Não foi possível gerar o PDF. Verifique se o modelo tem conteúdo e tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const abrirModelo = (template: TemplateDocumento | null) => {
    setEditingTemplate(template);
    setDialogOpen(true);
  };

  const handleDelete = (id: string) => {
    if (confirm("Tem certeza que deseja excluir este modelo?")) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold text-foreground">Documentos</h2>

      <Tabs defaultValue="generate" className="w-full">
        <TabsList className="mb-6 max-sm:grid max-sm:h-auto max-sm:w-full max-sm:grid-cols-2 max-sm:[&>button]:h-full max-sm:[&>button]:whitespace-normal max-sm:[&>button]:px-1.5 max-sm:[&>button]:text-[13px]">
          <TabsTrigger value="generate">Gerar Documento</TabsTrigger>
          <TabsTrigger value="templates">Modelos de Documentos</TabsTrigger>
        </TabsList>

        <TabsContent value="generate" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] items-start gap-6">
            <Card className="shadow-sm rounded-xl">
              <CardHeader>
                <CardTitle className="text-base font-semibold text-foreground">
                  Gerar Documento
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div>
                  <Label className="mb-2 block">Aluno</Label>
                  <Popover open={comboOpen} onOpenChange={setComboOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        className="w-full justify-start font-normal rounded-lg"
                      >
                        <span className="truncate">{selectedStudent ? selectedStudent.nome : "Buscar aluno..."}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Buscar aluno..." />
                        <CommandList>
                          <CommandEmpty>Nenhum aluno encontrado.</CommandEmpty>
                          <CommandGroup>
                            {alunosAtivos.map((s) => (
                              <CommandItem
                                key={s.id}
                                onSelect={() => {
                                  setSelectedStudent(s);
                                  setComboOpen(false);
                                }}
                              >
                                {s.nome}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                <div>
                  <Label className="mb-2 block">Modelo de Documento</Label>
                  {templatesAtivos.length === 0 ? (
                    <Alert variant="default" className="bg-muted/50">
                      <AlertDescription className="text-sm text-muted-foreground">
                        Nenhum modelo ativo encontrado. Importe um na aba &ldquo;Modelos de Documentos&rdquo;.
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <Select
                      value={modeloAtual?.id || ""}
                      onValueChange={(v) => {
                        const t = templatesAtivos.find((t) => t.id === v);
                        setSelectedTemplate(t || null);
                      }}
                    >
                      <SelectTrigger className="rounded-lg">
                        <SelectValue placeholder="Selecione um modelo" />
                      </SelectTrigger>
                      <SelectContent>
                        {templatesAtivos.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.titulo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {faltando.length > 0 && (
                  <Alert className="border-amber-300 bg-amber-50 text-amber-950">
                    <AlertDescription className="text-sm">
                      Falta no cadastro deste aluno: <b>{faltando.map((c) => c.label).join(", ")}</b>. No documento vai sair "Não informado".
                    </AlertDescription>
                  </Alert>
                )}

                <Button
                  className="w-full"
                  onClick={handleGenerate}
                  disabled={loading || !selectedStudent || !modeloAtual}
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <FileDown className="h-4 w-4 mr-2" />
                  )}
                  Gerar e Baixar PDF
                </Button>
              </CardContent>
            </Card>

            <Card className="shadow-sm rounded-xl">
              <CardHeader>
                <CardTitle className="text-base font-semibold text-foreground">Como vai ficar</CardTitle>
              </CardHeader>
              <CardContent>
                {modeloAtual && alunoCompleto ? (
                  <div className="rounded-lg bg-muted p-3">
                    <FolhaDocumento modelo={modeloAtual}>
                      <TextoPreenchido conteudo={modeloAtual.conteudo} aluno={alunoCompleto} matricula={matriculaDoAluno} />
                    </FolhaDocumento>
                  </div>
                ) : (
                  <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">
                    Selecione um aluno e um modelo para ver o documento.
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="templates" className="space-y-6">
          <Card className="shadow-sm rounded-xl overflow-hidden">
            <CardHeader className="border-b border-border flex flex-row flex-wrap items-center justify-between gap-3 max-sm:space-y-0">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Tags className="h-4 w-4" />
                Modelos de Documentos
              </CardTitle>
              <Button size="sm" onClick={() => abrirModelo(null)}>
                <FileUp className="h-4 w-4 mr-1" />
                Importar documento
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              {templatesLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : templates.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground text-sm">
                  Nenhum modelo ainda. Clique em "Importar documento" e escolha um que a escola já usa.
                </div>
              ) : (
                <Table className="tabela-celular">
                  <TableHeader className="max-sm:hidden">
                    <TableRow className="bg-muted/30">
                      <TableHead>Título</TableHead>
                      <TableHead>Título Impresso</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden md:table-cell">Conteúdo</TableHead>
                      <TableHead className="w-20"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {templates.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="celula-titulo font-medium">{t.titulo}</TableCell>
                        <TableCell data-rotulo="Título impresso" className="text-muted-foreground text-sm">{t.titulo_impresso || "—"}</TableCell>
                        <TableCell data-rotulo="Status">
                          <Badge
                            variant="outline"
                            className={
                              t.status === "Ativo"
                                ? "bg-success/10 text-success border-success/20"
                                : "bg-muted text-muted-foreground"
                            }
                          >
                            {t.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-muted-foreground text-sm max-w-xs truncate">
                          {t.conteudo.replace(/<\/?\w+>/g, "").replace(/\{\{\s*(\w+)\s*\}\}/g, (tag, id) => `[${campo(id)?.label ?? tag}]`)}
                        </TableCell>
                        <TableCell className="celula-acoes">
                          <div className="flex items-center gap-1">
                            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Editar ${t.titulo}`} onClick={() => abrirModelo(t)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label={`Excluir ${t.titulo}`} onClick={() => handleDelete(t.id)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {dialogOpen && (
        <Suspense fallback={null}>
          <ModeloDialog open onClose={() => setDialogOpen(false)} modelo={editingTemplate} />
        </Suspense>
      )}
    </div>
  );
}
