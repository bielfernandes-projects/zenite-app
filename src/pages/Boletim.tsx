import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, LockOpen, Printer, Search, Settings, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CampoNota } from "@/components/boletim/CampoNota";
import { ListaDaTurma } from "@/components/boletim/ListaDaTurma";
import { Selo } from "@/components/boletim/SeloSituacao";
import { SeletorAno, useAnoBoletim } from "@/components/boletim/SeletorAno";
import { boletimApi, boletimFechado, MatriculaDoBoletim, mensagemDeErro, RegrasDoAno } from "@/lib/boletimApi";
import { calcularBoletim, CampoDaNota, disciplinasDoBoletim, formatarMediaBimestre, formatarNota, mesmoCampo, Nota, Resultado, siglasDasProvas, valorEm } from "@/lib/boletim";
import { useAuth } from "@/contexts/AuthContext";
import { logOperacao } from "@/lib/api";
import { cn } from "@/lib/utils";

type Decisao = Resultado | "Transferido";

export default function Boletim() {
  const professor = useAuth().role === "professor";
  const [ano] = useAnoBoletim();
  // O aluno fica no endereço: o "voltar" do navegador e o menu levam de volta à lista
  const [params, setParams] = useSearchParams();
  const alunoId = params.get("aluno");
  const endereco = (novoAno: number, aluno: string | null) => ({ ano: String(novoAno), ...(aluno && { aluno }) });
  const [aberto, setAberto] = useState(false);

  const regras = useQuery({ queryKey: ["boletim-regras", ano], queryFn: () => boletimApi.regras(ano) });
  const matriculas = useQuery({ queryKey: ["matriculas", "boletim", ano], queryFn: () => boletimApi.matriculas(ano) });

  // Ao trocar o ano, continua no mesmo aluno se ele estiver matriculado
  const matricula = alunoId ? matriculas.data?.find((m) => m.aluno_id === alunoId) : undefined;
  const mostrarLista = !matricula && !!regras.data && !!matriculas.data?.length;
  const notas = useQuery({ queryKey: ["boletim-notas-ano", ano], queryFn: () => boletimApi.notasDoAno(ano), enabled: mostrarLista });
  const erro = regras.error || matriculas.error || (mostrarLista && !notas.data ? notas.error : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-2xl font-semibold text-foreground">Boletim</h2>
        {!professor && (
          <Button variant="outline" asChild>
            <Link to={`/boletim/configuracao?ano=${ano}`}><Settings className="mr-2 h-4 w-4" />Matérias, provas e média</Link>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        {matricula && (
          <Button variant="outline" asChild>
            <Link to={{ search: `?ano=${ano}` }}><ArrowLeft className="mr-2 h-4 w-4" />Todos os alunos</Link>
          </Button>
        )}
        <SeletorAno ano={ano} onChange={(novo) => setParams(endereco(novo, alunoId), { replace: true })} />
        <Popover open={aberto} onOpenChange={setAberto}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" aria-label="Aluno" aria-expanded={aberto} className="w-full max-w-md justify-start rounded-lg font-normal">
              <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="truncate">{matricula ? `${matricula.alunos.nome} - ${matricula.serie}` : "Buscar aluno..."}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(450px,90vw)] p-0" align="start">
            <Command>
              <CommandInput placeholder="Nome, série ou turno..." />
              <CommandList>
                <CommandEmpty>Nenhum aluno matriculado em {ano} com essa busca.</CommandEmpty>
                <CommandGroup>
                  {matriculas.data?.map((m) => (
                    <CommandItem
                      key={m.id}
                      value={`${m.alunos.nome} ${m.serie} ${m.turno} ${m.id}`}
                      onSelect={() => { setParams(endereco(ano, m.aluno_id)); setAberto(false); }}
                    >
                      <span className="font-medium">{m.alunos.nome}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{m.serie} - {m.turno}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {regras.isLoading || matriculas.isLoading || (mostrarLista && notas.isLoading) ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
      ) : erro ? (
        <Aviso>{mensagemDeErro(erro, "Erro ao carregar o boletim. Tente novamente.")}</Aviso>
      ) : !regras.data ? (
        <Aviso>O ano de {ano} ainda não foi configurado. {professor ? "Fale com a Secretaria." : 'Comece por "Matérias, provas e média".'}</Aviso>
      ) : !matriculas.data?.length ? (
        <Aviso>
          {professor
            ? `Nenhum aluno das suas turmas tem matrícula em ${ano}. Se faltar alguma turma, fale com a Direção.`
            : `Nenhum aluno tem matrícula em ${ano}. Cadastre a matrícula no perfil do aluno para lançar as notas.`}
        </Aviso>
      ) : !matricula ? (
        <ListaDaTurma
          matriculas={matriculas.data}
          notas={notas.data ?? new Map()}
          regras={regras.data}
          linkDoAluno={(id) => `/boletim?${new URLSearchParams(endereco(ano, id))}`}
        />
      ) : (
        <BoletimDoAluno key={matricula.id} matricula={matricula} regras={regras.data} />
      )}
    </div>
  );
}

const Aviso = ({ children }: { children: React.ReactNode }) => (
  <Card className="rounded-xl shadow-sm"><CardContent className="py-12 text-center text-sm text-muted-foreground">{children}</CardContent></Card>
);

function BoletimDoAluno({ matricula, regras }: { matricula: MatriculaDoBoletim; regras: RegrasDoAno }) {
  const queryClient = useQueryClient();
  const professor = useAuth().role === "professor"; // lança notas, mas quem fecha e reabre é a equipe
  const chave = useMemo(() => ["boletim-notas", matricula.id], [matricula.id]);
  const [decisao, setDecisao] = useState<Decisao | "Reabrir" | null>(null);
  const { data: notas, error } = useQuery({ queryKey: chave, queryFn: () => boletimApi.notas(matricula.id), refetchOnWindowFocus: false });

  const trocarNoCache = (campo: CampoDaNota, valor: number | null) =>
    queryClient.setQueryData<Nota[]>(chave, (atuais = []) => [
      ...atuais.filter((n) => !mesmoCampo(n, campo)),
      ...(valor === null ? [] : [{ ...campo, valor }]),
    ]);

  const salvar = useMutation({
    scope: { id: `notas-${matricula.id}` }, // uma de cada vez, na ordem em que foram digitadas
    networkMode: "always", // sem internet, avisa na hora em vez de esperar calado
    mutationFn: ({ campo, valor }: { campo: CampoDaNota; valor: number | null }) => boletimApi.salvarNota(matricula.id, campo, valor),
  });
  const salvarNota = async (campo: CampoDaNota, valor: number | null) => {
    const anterior = valorEm(queryClient.getQueryData<Nota[]>(chave) ?? [], campo);
    trocarNoCache(campo, valor);
    try {
      await salvar.mutateAsync({ campo, valor });
      queryClient.invalidateQueries({ queryKey: ["boletim-notas-ano"] });
    } catch (e) {
      // Só desfaz se nenhuma digitação mais nova ocupou o lugar
      if (valorEm(queryClient.getQueryData<Nota[]>(chave) ?? [], campo) === valor) trocarNoCache(campo, anterior);
      toast.error(mensagemDeErro(e, `Nota de ${matricula.alunos.nome} não foi salva. Verifique a internet e tente de novo.`));
      if ((e as Error).message?.includes("BOLETIM_FECHADO")) queryClient.invalidateQueries({ queryKey: ["matriculas"] });
      throw e;
    }
  };

  const decidir = useMutation({
    mutationFn: (d: Decisao | "Reabrir") => (d === "Reabrir" ? boletimApi.reabrir(matricula) : boletimApi.fechar(matricula.id, d)),
    onSuccess: (_, d) => {
      toast.success(d === "Reabrir" ? "Boletim reaberto." : `Resultado registrado: ${d}.`);
      setDecisao(null);
      // O status da matrícula aparece em várias telas (alunos, dashboard, perfil)
      return queryClient.invalidateQueries();
    },
    onError: (e) => toast.error(mensagemDeErro(e, "Não foi possível registrar. Tente novamente.")),
  });

  const imprimir = async () => {
    try {
      const { gerarBoletimPDF } = await import("@/lib/boletimPdf");
      const url = URL.createObjectURL(await gerarBoletimPDF(matricula, regras, boletim));
      if (!window.open(url, "_blank")) toast.error("O navegador bloqueou a janela do boletim. Permita pop-ups para este site.");
      void logOperacao("PDF_GENERATED", "matriculas", matricula.id, { tipo: "BOLETIM" });
    } catch {
      toast.error("Não foi possível gerar o boletim. Tente novamente em alguns instantes.");
    }
  };

  const boletim = useMemo(
    () => calcularBoletim(disciplinasDoBoletim(regras.disciplinas, matricula.serie, notas ?? []), notas ?? [], regras),
    [regras, matricula.serie, notas],
  );

  const siglas = siglasDasProvas(regras.avaliacoes);

  if (error) return <Aviso>{mensagemDeErro(error, "Erro ao carregar as notas. Tente novamente.")}</Aviso>;
  if (!notas) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

  const fechado = boletimFechado(matricula);
  const resultadoFinal = matricula.status === "Transferido" ? "Transferido" : matricula.resultado ?? null;
  const contraria = (decisao === "Aprovado" || decisao === "Reprovado") && boletim.sugestao !== decisao;
  const celula = "border-b border-border px-0.5 py-1 text-center";
  const divisa = "border-l border-border";

  return (
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-border p-4">
        <div className="mr-auto">
          <p className="text-lg font-semibold text-foreground">{matricula.alunos.nome}</p>
          <p className="text-sm text-muted-foreground">
            {matricula.serie} · {matricula.turno} · {matricula.ano_letivo} · Média da escola: {formatarNota(regras.media)}
          </p>
        </div>
        <span aria-live="polite" className="text-xs text-muted-foreground">
          {fechado ? "" : salvar.isPending ? "Salvando..." : "As notas são salvas automaticamente"}
        </span>
        <Button variant="outline" onClick={imprimir}><Printer className="mr-2 h-4 w-4" />Imprimir boletim</Button>
      </div>

      {boletim.linhas.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Nenhuma matéria cadastrada para {matricula.serie} em {matricula.ano_letivo}.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th rowSpan={2} scope="col" className="sticky left-0 z-10 min-w-28 border-b border-border bg-muted px-3 text-left font-medium">Matéria</th>
                {Array.from({ length: regras.bimestres }, (_, i) => (
                  <th key={i} scope="colgroup" colSpan={regras.avaliacoes.length + 1} className={cn(celula, divisa, "font-semibold text-foreground")}>{i + 1}º Bimestre</th>
                ))}
                {["Média final", "Recup.", "Re-recup.", "Situação"].map((t) => (
                  <th key={t} rowSpan={2} scope="col" className={cn(celula, divisa, "px-1 font-semibold text-foreground")}>{t}</th>
                ))}
              </tr>
              <tr>
                {Array.from({ length: regras.bimestres }, (_, i) => [
                  ...siglas.map((a, j) => (
                    <th key={`${i}-${a.id}`} scope="col" className={cn(celula, j === 0 && divisa, "font-normal")}>
                      {a.sigla === a.nome ? a.nome : (
                        <TooltipProvider delayDuration={100}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <abbr aria-label={a.nome} className="cursor-help underline decoration-dotted underline-offset-4">{a.sigla}</abbr>
                            </TooltipTrigger>
                            <TooltipContent>{a.nome}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </th>
                  )),
                  <th key={`${i}-media`} scope="col" className={cn(celula, "font-medium")}>Média</th>,
                ])}
              </tr>
            </thead>
            <tbody>
              {boletim.linhas.map(({ disciplina, notas: daMateria, resultado }) => {
                const campo = (rotulo: string, onde: Omit<CampoDaNota, "disciplina_id">, liberado = true) => {
                  const c = { disciplina_id: disciplina.id, ...onde };
                  const valor = valorEm(daMateria, c);
                  // Recuperação que deixou de valer continua editável, para poder ser apagada
                  if (!liberado && valor === null) return <span className="text-muted-foreground/50">–</span>;
                  return <CampoNota rotulo={`${disciplina.nome}, ${rotulo}`} valor={valor} media={regras.media} disabled={fechado} onSalvar={(v) => salvarNota(c, v)} />;
                };
                const media = (valor: number | null, completa: boolean, formatar = formatarNota) => (
                  <span
                    title={valor !== null && !completa ? "Média parcial: ainda faltam notas" : undefined}
                    className={cn("tabular-nums", completa ? "font-semibold" : "italic text-muted-foreground", completa && valor !== null && valor < regras.media && "text-destructive")}
                  >
                    {formatar(valor) || "–"}
                  </span>
                );
                const avulsa = { bimestre: null, avaliacao_id: null };
                return (
                  <tr key={disciplina.id}>
                    <th scope="row" className="sticky left-0 z-10 border-b border-border bg-card px-3 text-left font-medium">{disciplina.nome}</th>
                    {resultado.bimestres.map((b, i) => [
                      ...regras.avaliacoes.map((a, j) => (
                        <td key={`${i}-${a.id}`} className={cn(celula, j === 0 && divisa)}>
                          {campo(`${i + 1}º bimestre, ${a.nome}`, { tipo: "prova", bimestre: i + 1, avaliacao_id: a.id })}
                        </td>
                      )),
                      <td key={`${i}-media`} className={cn(celula, "min-w-12 bg-muted/40")}>{media(b.media, b.completo, formatarMediaBimestre)}</td>,
                    ])}
                    <td className={cn(celula, divisa, "bg-muted/40 text-base")}>{media(resultado.media, resultado.completo)}</td>
                    <td className={cn(celula, divisa)}>{campo("Recuperação", { tipo: "recuperacao", ...avulsa }, resultado.recuperacaoAberta)}</td>
                    <td className={cn(celula, divisa)}>{campo("Re-recuperação", { tipo: "re_recuperacao", ...avulsa }, resultado.reRecuperacaoAberta)}</td>
                    <td className={cn(celula, divisa, "px-1")}><Selo texto={resultado.situacao} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 p-4">
        {fechado ? (
          <>
            <div className="mr-auto flex items-center gap-2 text-sm font-medium">Resultado final: <Selo texto={resultadoFinal!} /></div>
            {!professor && (
              <Button variant="outline" onClick={() => setDecisao("Reabrir")}><LockOpen className="mr-2 h-4 w-4" />Reabrir boletim</Button>
            )}
          </>
        ) : (
          <>
            <div className="mr-auto text-sm text-muted-foreground">
              {boletim.completo
                ? <>Todas as notas foram lançadas. Resultado calculado: <Selo texto={boletim.sugestao!} /></>
                : !professor && "Aprovado e Reprovado são liberados quando todas as notas estiverem preenchidas."}
              {professor && " O resultado final é registrado pela Secretaria ou pela Direção."}
            </div>
            {!professor && <>
            <Button disabled={!boletim.completo} className="bg-emerald-700 text-white hover:bg-emerald-800" onClick={() => setDecisao("Aprovado")}>
              <CheckCircle2 className="mr-2 h-4 w-4" />Aprovado
            </Button>
            <Button disabled={!boletim.completo} className="bg-red-700 text-white hover:bg-red-800" onClick={() => setDecisao("Reprovado")}>
              <XCircle className="mr-2 h-4 w-4" />Reprovado
            </Button>
            <Button variant="outline" onClick={() => setDecisao("Transferido")}><Truck className="mr-2 h-4 w-4" />Transferido</Button>
            </>}
          </>
        )}
      </div>

      <AlertDialog open={!!decisao} onOpenChange={(o) => !o && setDecisao(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{decisao === "Reabrir" ? "Reabrir o boletim?" : `Registrar como ${decisao}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {contraria && <strong className="mb-2 block text-destructive">Atenção: pelas notas, o resultado calculado é {boletim.sugestao}.</strong>}
              {decisao === "Reabrir"
                ? `O resultado será retirado e as notas de ${matricula.alunos.nome} poderão ser alteradas.${matricula.status === "Transferido" ? " A matrícula volta para Ativo." : ""}`
                : `O boletim de ${matricula.alunos.nome} será fechado para alterações. Você pode reabrir depois.${decisao === "Transferido" ? ` A matrícula de ${matricula.ano_letivo} passa para Transferido.` : ""}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={decidir.isPending || salvar.isPending}
              onClick={(e) => { e.preventDefault(); if (decisao) decidir.mutate(decisao); }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
