import { FormEvent, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SeletorAno, useAnoBoletim } from "@/components/boletim/SeletorAno";
import { boletimApi, mensagemDeErro, RegrasDoAno } from "@/lib/boletimApi";
import { formatarNota, lerNota, mascararNota } from "@/lib/boletim";
import { GRADES } from "@/lib/constants";

type Executar = (acao: () => Promise<void>, sucesso?: string) => Promise<boolean>;

export default function BoletimConfig() {
  const queryClient = useQueryClient();
  const [ano, setAno] = useAnoBoletim();
  const { data: regras, isLoading, error } = useQuery({ queryKey: ["boletim-regras", ano], queryFn: () => boletimApi.regras(ano) });
  const vazio = !isLoading && !error && !regras?.disciplinas.length;
  const { data: anterior } = useQuery({
    queryKey: ["boletim-regras", "anterior", ano],
    queryFn: () => boletimApi.regrasAnteriores(ano),
    enabled: vazio,
  });

  // Uma gravação de cada vez, recarregando só na última: cliques seguidos não se atropelam
  const mutation = useMutation({
    mutationKey: ["boletim-config"],
    scope: { id: "boletim-config" },
    networkMode: "always",
    mutationFn: (acao: () => Promise<void>) => acao(),
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ["boletim-config"] }) === 1) {
        return queryClient.invalidateQueries({ queryKey: ["boletim-regras"] });
      }
    },
  });
  const executar: Executar = async (acao, sucesso) => {
    try {
      await mutation.mutateAsync(acao);
      if (sucesso) toast.success(sucesso);
      return true;
    } catch (e) {
      toast.error(mensagemDeErro(e, "Não foi possível salvar. Tente novamente em alguns instantes."));
      return false;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link to={`/boletim?ano=${ano}`} aria-label="Voltar ao boletim"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <h2 className="mr-auto text-2xl font-semibold text-foreground">Configuração do Boletim</h2>
        <SeletorAno ano={ano} onChange={setAno} />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
      ) : error ? (
        <p className="py-12 text-center text-destructive">{mensagemDeErro(error, "Erro ao carregar a configuração. Tente novamente.")}</p>
      ) : (
        <>
          {vazio && anterior && (!regras || anterior.disciplinas.length > 0) && (
            <Card className="rounded-xl border-accent bg-accent/30 shadow-sm">
              <CardContent className="flex flex-wrap items-center gap-4 p-4">
                <div className="mr-auto text-sm">
                  <p className="font-medium">Aproveitar o que já foi cadastrado em {anterior.ano}?</p>
                  <p className="text-muted-foreground">
                    {regras
                      ? `Copia as matérias com suas séries (${anterior.disciplinas.length}). A média e as provas de ${ano} ficam como estão.`
                      : `Copia média ${formatarNota(anterior.media)}, ${anterior.bimestres} bimestres, provas (${anterior.avaliacoes.length}) e matérias com suas séries (${anterior.disciplinas.length}). Depois você pode ajustar só ${ano}.`}
                  </p>
                </div>
                <Button
                  disabled={mutation.isPending}
                  onClick={() => executar(() => boletimApi.copiarAno(anterior, ano), `Configuração de ${anterior.ano} copiada para ${ano}!`)}
                >
                  <Copy className="mr-2 h-4 w-4" />Copiar de {anterior.ano}
                </Button>
              </CardContent>
            </Card>
          )}
          <Regras key={`${ano}-${regras?.media}-${regras?.bimestres}`} ano={ano} regras={regras ?? null} executar={executar} />
          {regras && <Provas ano={ano} regras={regras} executar={executar} />}
          {regras && <Materias ano={ano} regras={regras} executar={executar} />}
        </>
      )}
    </div>
  );
}

function Regras({ ano, regras, executar }: { ano: number; regras: RegrasDoAno | null; executar: Executar }) {
  const [media, setMedia] = useState(formatarNota(regras?.media));
  const [bimestres, setBimestres] = useState(String(regras?.bimestres ?? 4));

  const salvar = (e: FormEvent) => {
    e.preventDefault();
    const valor = lerNota(media);
    const quantidade = Number(bimestres);
    if (!valor) return toast.error("Informe a média da escola, entre 0,1 e 10.");
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 6) return toast.error("Informe de 1 a 6 bimestres.");
    const dados = { media: valor, bimestres: quantidade };
    executar(() => (regras ? boletimApi.salvarRegras(ano, dados) : boletimApi.criarAno(ano, dados)), "Regras salvas!");
  };

  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Regras de {ano}</CardTitle>
        <CardDescription>
          {regras
            ? "A média também vale para a recuperação e a re-recuperação. Mudanças aqui recalculam todos os boletins deste ano."
            : `O ano de ${ano} ainda não foi configurado. Comece pela média da escola; depois você cadastra as provas e as matérias.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={salvar} className="flex flex-wrap items-end gap-4">
          <div>
            <Label htmlFor="media" className="mb-2 block">Média da escola</Label>
            <Input id="media" inputMode="decimal" placeholder="Ex.: 7,0" value={media} onChange={(e) => setMedia(mascararNota(e.target.value))} className="w-32" />
          </div>
          <div>
            <Label htmlFor="bimestres" className="mb-2 block">Bimestres</Label>
            <Input id="bimestres" type="number" min={1} max={6} value={bimestres} onChange={(e) => setBimestres(e.target.value)} className="w-32" />
          </div>
          <Button type="submit">{regras ? "Salvar" : `Configurar ${ano}`}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Provas({ ano, regras, executar }: { ano: number; regras: RegrasDoAno; executar: Executar }) {
  return (
    <Card className="rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Notas de cada bimestre</CardTitle>
        <CardDescription>A média do bimestre é a média simples destas notas, sem arredondar; só a média final é arredondada, de meio em meio ponto (7,2 vira 7,0 e 7,3 vira 7,5). No boletim aparece a sigla (Avaliação Parcial vira AP). Clique no nome para alterar.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        {regras.avaliacoes.map((a) => (
          <div key={a.id} className="flex items-center gap-1 max-sm:w-full">
            <NomeEditavel nome={a.nome} rotulo={`Nome da nota ${a.nome}`} onSalvar={(nome) => executar(() => boletimApi.renomearAvaliacao(a.id, nome))} />
            <Excluir nome={a.nome} onExcluir={() => executar(() => boletimApi.excluirAvaliacao(a.id))} />
          </div>
        ))}
        <Adicionar rotulo="Nova nota" onAdicionar={(nome) => executar(() => boletimApi.criarAvaliacao(ano, nome))} />
      </CardContent>
    </Card>
  );
}

function Materias({ ano, regras, executar }: { ano: number; regras: RegrasDoAno; executar: Executar }) {
  return (
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Matérias</CardTitle>
        <CardDescription>Marque em quais séries cada matéria é dada. Série sem nenhuma matéria marcada não tem boletim de notas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {regras.disciplinas.length > 0 && (
          <Table className="max-sm:block">
            <TableHeader className="max-sm:hidden">
              <TableRow className="bg-muted/30">
                <TableHead className="min-w-48">Matéria</TableHead>
                {GRADES.map((g) => <TableHead key={g} className="whitespace-nowrap px-2 text-center">{g}</TableHead>)}
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody className="max-sm:block">
              {regras.disciplinas.map((d) => (
                <TableRow key={d.id} className="max-sm:relative max-sm:grid max-sm:grid-cols-4 max-sm:gap-y-3 max-sm:py-3">
                  <TableCell className="max-sm:col-span-4 max-sm:p-0 max-sm:pr-10">
                    <NomeEditavel nome={d.nome} rotulo={`Nome da matéria ${d.nome}`} onSalvar={(nome) => executar(() => boletimApi.atualizarDisciplina(d.id, { nome }))} />
                  </TableCell>
                  <SeriesDaMateria
                    key={d.series.join()}
                    materia={d.nome}
                    series={d.series}
                    onSalvar={(series) => executar(() => boletimApi.atualizarDisciplina(d.id, { series }))}
                  />
                  <TableCell className="max-sm:absolute max-sm:right-0 max-sm:top-3.5 max-sm:p-0">
                    <Excluir nome={d.nome} onExcluir={() => executar(() => boletimApi.excluirDisciplina(d.id))} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {/* Matéria nova já vem marcada no Fundamental, onde a escola dá notas */}
        <Adicionar
          rotulo="Nova matéria"
          onAdicionar={(nome) => executar(() => boletimApi.criarDisciplina(ano, nome, GRADES.filter((g) => !g.startsWith("Infantil"))))}
        />
      </CardContent>
    </Card>
  );
}

/** Marca na hora, para vários cliques seguidos não se perderem enquanto salva. */
function SeriesDaMateria({ materia, series, onSalvar }: { materia: string; series: string[]; onSalvar: (s: string[]) => Promise<boolean> }) {
  const [marcadas, setMarcadas] = useState(series);
  const alternar = async (serie: string) => {
    const antes = marcadas;
    const novas = GRADES.filter((g) => (g === serie ? !antes.includes(g) : antes.includes(g)));
    setMarcadas(novas);
    if (!(await onSalvar(novas))) setMarcadas(antes);
  };
  return (
    <>
      {GRADES.map((g) => (
        <TableCell key={g} className="px-2 text-center max-sm:p-0">
          <span aria-hidden className="mb-1 block text-xs text-muted-foreground sm:hidden">{g.replace("Infantil", "Inf.")}</span>
          <Checkbox aria-label={`${materia} no ${g}`} checked={marcadas.includes(g)} onCheckedChange={() => alternar(g)} />
        </TableCell>
      ))}
    </>
  );
}

function NomeEditavel({ nome, rotulo, onSalvar }: { nome: string; rotulo: string; onSalvar: (nome: string) => Promise<boolean> }) {
  const [texto, setTexto] = useState(nome);
  const salvar = async () => {
    const novo = texto.trim();
    if (!novo || novo === nome) return setTexto(nome);
    setTexto(novo);
    if (!(await onSalvar(novo))) setTexto(nome);
  };
  return (
    <Input
      aria-label={rotulo}
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="h-9 w-44 max-sm:w-full"
    />
  );
}

function Excluir({ nome, onExcluir }: { nome: string; onExcluir: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-8 w-8 text-destructive"
      aria-label={`Excluir ${nome}`}
      onClick={() => confirm(`Excluir "${nome}"?`) && onExcluir()}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

function Adicionar({ rotulo, onAdicionar }: { rotulo: string; onAdicionar: (nome: string) => Promise<boolean> }) {
  const [nome, setNome] = useState("");
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (nome.trim() && (await onAdicionar(nome.trim()))) setNome("");
  };
  return (
    <form onSubmit={enviar} className="flex items-center gap-2 max-sm:w-full">
      <Input aria-label={rotulo} placeholder={rotulo} value={nome} onChange={(e) => setNome(e.target.value)} className="h-9 w-44 max-sm:min-w-0 max-sm:flex-1" />
      <Button type="submit" size="sm" variant="outline"><Plus className="mr-1 h-4 w-4" />Adicionar</Button>
    </form>
  );
}
