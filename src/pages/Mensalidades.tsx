import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Printer, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SeletorAno, useAnoBoletim } from "@/components/boletim/SeletorAno";
import { abrirPDF, COR, Selo } from "@/components/mensalidades/comum";
import { ParcelaDialog } from "@/components/mensalidades/ParcelaDialog";
import { calcularMensalidades, PARCELAS, reais, resumir, SituacaoAluno, SituacaoParcela } from "@/lib/mensalidades";
import { ANOS_MENSALIDADES, erroMensalidade, mensalidadesApi } from "@/lib/mensalidadesApi";
import { GRADES, SHIFTS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const TODOS = "todos";
const CURTO: Record<SituacaoParcela, string> = {
  Paga: "Pago", Parcial: "Parcial", "Em atraso": "Atraso", "A vencer": "A vencer", Isenta: "Isenta", Diluída: "Diluída",
};
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function Mensalidades() {
  const [ano, setAno] = useAnoBoletim(ANOS_MENSALIDADES);
  const [serie, setSerie] = useState(TODOS);
  const [turno, setTurno] = useState(TODOS);
  const [situacao, setSituacao] = useState<string>(TODOS);
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<{ id: string; parcela: number } | null>(null);
  const { data, error } = useQuery({ queryKey: ["matriculas", "mensalidades", ano], queryFn: () => mensalidadesApi.doAno(ano) });

  const alunos = useMemo(() => (data ?? []).map((m) => ({ m, r: calcularMensalidades(m) })), [data]);
  const visiveis = alunos.filter(({ m, r }) =>
    (serie === TODOS || m.serie === serie) && (turno === TODOS || m.turno === turno) &&
    (situacao === TODOS || r.situacao === situacao) && semAcento(m.alunos.nome).includes(semAcento(busca.trim())));
  const total = resumir(visiveis.map((a) => a.r));
  const selecionada = data?.find((m) => m.id === aberta?.id);
  const semSaida = visiveis.filter(({ m }) => m.faltaDataSaida);

  const filtros = [
    serie !== TODOS && `Série: ${serie}`, turno !== TODOS && `Turno: ${turno}`,
    situacao !== TODOS && `Situação: ${situacao}`, busca.trim() && `Nome: ${busca.trim()}`,
  ].filter(Boolean).join(" · ") || "Todos os alunos";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-2xl font-semibold text-foreground">Mensalidades</h2>
        <Button
          variant="outline" disabled={!visiveis.length}
          onClick={() => abrirPDF(async () => (await import("@/lib/mensalidadesPdf")).gerarRelatorioGeral(ano, filtros, visiveis), undefined, "MENSALIDADES_GERAL")}
        >
          <Printer className="mr-2 h-4 w-4" />Relatório geral
        </Button>
      </div>

      <div className="flex flex-wrap gap-3 max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:w-full max-sm:[&>button]:px-2.5 max-sm:[&>button]:text-[13px]">
        <SeletorAno ano={ano} anos={ANOS_MENSALIDADES} onChange={setAno} />
        <Filtro rotulo="Série" todos="Todas as séries" valor={serie} opcoes={GRADES} onChange={setSerie} />
        <Filtro rotulo="Turno" todos="Todos os turnos" valor={turno} opcoes={SHIFTS} onChange={setTurno} />
        <Filtro rotulo="Situação" todos="Todas as situações" valor={situacao} opcoes={["Adimplente", "Inadimplente", "Sem valor"] satisfies SituacaoAluno[]} onChange={setSituacao} />
        <div className="relative min-w-56 flex-1 max-sm:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Buscar aluno" placeholder="Buscar aluno..." className="rounded-lg pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>

      {error ? <Aviso>{erroMensalidade(error, "Erro ao carregar as mensalidades. Tente novamente.")}</Aviso>
        : !data ? <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        : !data.length ? <Aviso>Nenhum aluno tem matrícula em {ano}.</Aviso>
        : (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Cartao className="max-lg:col-span-2" rotulo="Recebido" valor={reais(total.recebido)} />
              <Cartao rotulo="Em atraso" valor={reais(total.emAtraso)} alerta={total.emAtraso > 0} />
              <Cartao rotulo="A vencer" valor={reais(total.aVencer)} />
              <Cartao rotulo="Adimplentes" valor={String(total.adimplentes)} />
              <Cartao rotulo="Inadimplentes" valor={String(total.inadimplentes)} alerta={total.inadimplentes > 0} />
            </dl>

            {total.semValor > 0 && situacao !== "Sem valor" && (
              <Alerta>
                {total.semValor === 1 ? "1 aluno está sem valor de mensalidade" : `${total.semValor} alunos estão sem valor de mensalidade`} e fora dos totais.
                <Button variant="link" className="h-auto p-0 text-amber-900 underline" onClick={() => setSituacao("Sem valor")}>Ver quem são</Button>
              </Alerta>
            )}
            {semSaida.length > 0 && <Alerta>Falta a data de saída de: {semSaida.map(({ m }) => m.alunos.nome).join(", ")}. Informe no financeiro do aluno.</Alerta>}

            {!visiveis.length ? <Aviso>Nenhum aluno com esses filtros.</Aviso> : (
              <Card className="overflow-hidden rounded-xl shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full border-separate border-spacing-0 text-sm max-sm:block">
                    <thead className="max-sm:hidden bg-muted/50 text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="sticky left-0 z-10 min-w-36 border-b sm:min-w-48 border-border bg-muted px-3 py-2 text-left font-medium">Aluno</th>
                        {PARCELAS.map((p, i) => <th key={p} scope="col" title={p} className="border-b border-border px-1 font-medium">{i ? p.slice(0, 3) : "Matr."}</th>)}
                        <th scope="col" className="border-b border-border px-3 text-right font-medium">Em atraso</th>
                      </tr>
                    </thead>
                    <tbody className="max-sm:block">
                      {visiveis.map(({ m, r }) => (
                        <tr key={m.id} className="max-sm:grid max-sm:grid-cols-5 max-sm:gap-x-1 max-sm:gap-y-1 max-sm:border-b max-sm:border-border max-sm:p-3 max-sm:last:border-b-0">
                          <th scope="row" className="sticky left-0 z-10 border-b border-border bg-card px-3 py-2 text-left font-medium max-sm:static max-sm:col-span-3 max-sm:border-0 max-sm:p-0 max-sm:pb-1.5">
                            <Link to={`/alunos/${m.aluno_id}?aba=financeiro&ano=${ano}`} className="hover:underline">{m.alunos.nome}</Link>
                            <span className="block text-xs font-normal text-muted-foreground">{m.serie} · {m.turno}{m.valor_mensalidade === 0 && " · Bolsa integral"}{m.status !== "Ativo" && ` · ${m.status}`}</span>
                          </th>
                          {r.situacao === "Sem valor" ? (
                            <td colSpan={14} className="border-b border-border px-3 text-sm text-muted-foreground max-sm:col-span-5 max-sm:border-0 max-sm:p-0">
                              <Selo texto="Sem valor" /> <Link to={`/alunos/${m.aluno_id}?aba=financeiro&ano=${ano}`} className="ml-2 underline">Definir mensalidade</Link>
                            </td>
                          ) : (
                            <>
                              {PARCELAS.map((nome, i) => {
                                const p = r.parcelas.find((x) => x.parcela === i);
                                return (
                                  <td key={nome} className="border-b border-border px-0.5 py-1 text-center max-sm:border-0 max-sm:p-0">
                                    {p ? (
                                      <button
                                        type="button"
                                        aria-label={`${m.alunos.nome}, ${nome}: ${p.situacao}`}
                                        title={`${nome}: ${p.situacao}. Valor ${reais(p.valor)}, pago ${reais(p.pago)}`}
                                        onClick={() => setAberta({ id: m.id, parcela: i })}
                                        className={cn("h-8 w-full min-w-14 whitespace-nowrap rounded-md border px-1 text-xs max-sm:h-11 max-sm:min-w-0 max-sm:px-0 max-sm:text-[11px] max-sm:leading-tight transition-shadow hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", COR[p.situacao])}
                                      >
                                        <MesNoCelular nome={nome} />
                                        {CURTO[p.situacao]}
                                      </button>
                                    ) : <span title="Fora do período do aluno" className="text-muted-foreground/50 max-sm:flex max-sm:h-11 max-sm:flex-col max-sm:items-center max-sm:justify-center max-sm:text-[11px] max-sm:leading-tight"><MesNoCelular nome={nome} />–</span>}
                                  </td>
                                );
                              })}
                              <td className={cn("whitespace-nowrap border-b border-border px-3 text-right tabular-nums max-sm:col-span-2 max-sm:col-start-4 max-sm:row-start-1 max-sm:border-0 max-sm:p-0", r.emAtraso > 0 && "font-semibold text-destructive")}><span className="block text-xs font-normal text-muted-foreground sm:hidden">Em atraso</span>{reais(r.emAtraso)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </>
        )}
      {aberta && selecionada && <ParcelaDialog key={`${aberta.id}-${aberta.parcela}`} matricula={selecionada} parcela={aberta.parcela} onClose={() => setAberta(null)} />}
    </div>
  );
}

/** Sem o cabeçalho da tabela no celular, cada parcela mostra o próprio mês. */
const MesNoCelular = ({ nome }: { nome: string }) => <span className="block font-semibold sm:hidden">{nome === "Matrícula" ? "Matr." : nome.slice(0, 3)}</span>;

const Aviso = ({ children }: { children: React.ReactNode }) => (
  <Card className="rounded-xl shadow-sm"><CardContent className="py-12 text-center text-sm text-muted-foreground">{children}</CardContent></Card>
);
const Alerta = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
    <AlertTriangle className="h-4 w-4 shrink-0" /><p className="flex flex-wrap items-center gap-x-2">{children}</p>
  </div>
);
/** A letra acompanha a largura da tela, para valores na casa do milhão caberem em meia tela de celular. */
const Cartao = ({ rotulo, valor, alerta, className }: { rotulo: string; valor: string; alerta?: boolean; className?: string }) => (
  <div className={cn("min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm max-sm:px-3 max-sm:py-3", className)}>
    <dt className="text-sm text-muted-foreground">{rotulo}</dt>
    <dd className={cn("mt-1 whitespace-nowrap text-[clamp(0.8125rem,4.2vw,1.25rem)] font-semibold tabular-nums lg:text-base xl:text-xl", alerta && "text-destructive")}>{valor}</dd>
  </div>
);
function Filtro({ rotulo, todos, valor, opcoes, onChange }: { rotulo: string; todos: string; valor: string; opcoes: readonly string[]; onChange: (v: string) => void }) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger aria-label={rotulo} className="w-44 rounded-lg"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{todos}</SelectItem>
        {opcoes.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
