import { FormEvent, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { abrirPDF, Selo, useGravar } from "@/components/mensalidades/comum";
import { ParcelaDialog } from "@/components/mensalidades/ParcelaDialog";
import { calcularMensalidades, dataBR, DIA_PADRAO, lerValor, PARCELAS, reais, valorParaCampo } from "@/lib/mensalidades";
import { erroMensalidade, MatriculaFinanceira, mensalidadesApi } from "@/lib/mensalidadesApi";
import { CURRENT_YEAR } from "@/lib/constants";

const VALOR = "whitespace-nowrap tabular-nums max-sm:text-[clamp(0.75rem,3.9vw,0.875rem)] max-sm:p-0 max-sm:before:block max-sm:before:text-xs max-sm:before:font-normal max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-rotulo)]";

export function FinanceiroDoAluno({ alunoId }: { alunoId: string }) {
  const [params, setParams] = useSearchParams();
  const [parcela, setParcela] = useState<number | null>(null);
  const { data: matriculas, error } = useQuery({ queryKey: ["matriculas", "mensalidades", "aluno", alunoId], queryFn: () => mensalidadesApi.doAluno(alunoId) });

  if (error) return <Aviso>{erroMensalidade(error, "Erro ao carregar o financeiro. Tente novamente.")}</Aviso>;
  if (!matriculas) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  const m = matriculas.find((x) => x.ano_letivo === Number(params.get("ano"))) ?? matriculas.find((x) => x.ano_letivo === CURRENT_YEAR) ?? matriculas[0];
  if (!m) return <Aviso>Este aluno não tem matrícula a partir de 2026.</Aviso>;

  const r = calcularMensalidades(m);
  const trocarAno = (ano: string) => setParams((p) => { p.set("ano", ano); p.set("aba", "financeiro"); return p; }, { replace: true });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={String(m.ano_letivo)} onValueChange={trocarAno}>
          <SelectTrigger aria-label="Ano letivo" className="w-28 rounded-lg"><SelectValue /></SelectTrigger>
          <SelectContent>{matriculas.map((x) => <SelectItem key={x.id} value={String(x.ano_letivo)}>{x.ano_letivo}</SelectItem>)}</SelectContent>
        </Select>
        <Selo texto={r.situacao} />
        <Button
          variant="outline" className="ml-auto max-sm:w-full" disabled={r.situacao === "Sem valor"}
          onClick={() => abrirPDF(async () => (await import("@/lib/mensalidadesPdf")).gerarRelatorioAluno(m), m.id, "MENSALIDADES_ALUNO")}
        >
          <Printer className="mr-2 h-4 w-4" />Relatório do aluno
        </Button>
      </div>

      {m.faltaDataSaida && (
        <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />O aluno saiu da escola, mas falta a data de saída. Até ela ser informada, os meses continuam sendo contados.
        </p>
      )}

      <Condicoes key={`${m.id}-${m.valor_mensalidade}-${m.dia_vencimento}-${m.mes_inicio}-${m.data_saida}`} m={m} diluida={r.diluida} />

      {r.parcelas.length > 0 && (
        <Card className="border-none shadow-sm">
          <CardHeader className="border-b border-border">
            <CardTitle className="text-base font-semibold">Parcelas de {m.ano_letivo}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {/* Só quebra entre um total e outro, nunca entre o nome e o valor */}
              {([["Recebido", r.recebido], ["Em atraso", r.emAtraso], ["A vencer", r.aVencer], ["Total", r.previsto]] as const).map(([nome, valor], i) => (
                <span key={nome}>{i > 0 && " · "}<span className="whitespace-nowrap">{nome} {reais(valor)}</span></span>
              ))}
            </p>
          </CardHeader>
          <CardContent className="overflow-x-auto pt-4 max-sm:pt-0">
            <Table className="max-sm:block">
              <TableHeader className="max-sm:hidden">
                <TableRow>{["Parcela", "Vencimento", "Valor", "Pago", "Falta", "Situação", "Pagamentos", ""].map((t, i) => <TableHead key={i} className="text-xs">{t}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody className="max-sm:block">
                {r.parcelas.map((p) => (
                  <TableRow key={p.parcela} className="max-sm:grid max-sm:grid-cols-3 max-sm:gap-x-2 max-sm:gap-y-1 max-sm:py-3">
                    <TableCell className="font-medium max-sm:p-0">{p.nome}</TableCell>
                    <TableCell className="tabular-nums max-sm:col-span-2 max-sm:row-start-2 max-sm:p-0 max-sm:pb-1 max-sm:text-xs max-sm:text-muted-foreground"><span className="sm:hidden">Vence em </span>{dataBR(p.vencimento)}</TableCell>
                    <TableCell data-rotulo="Valor" className={VALOR}>{reais(p.valor)}</TableCell>
                    <TableCell data-rotulo="Pago" className={VALOR}>{reais(p.pago)}</TableCell>
                    <TableCell data-rotulo="Falta" className={VALOR}>{reais(p.saldo)}</TableCell>
                    <TableCell className="max-sm:col-start-2 max-sm:row-start-1 max-sm:p-0"><Selo texto={p.situacao} /></TableCell>
                    <TableCell className="text-xs text-muted-foreground max-sm:col-span-3 max-sm:p-0 max-sm:empty:hidden">
                      {p.pagamentos.map((x) => <p key={x.id}>{dataBR(x.data_pagamento)}, {x.forma}, {reais(x.valor)}</p>)}
                    </TableCell>
                    <TableCell className="text-right max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1 max-sm:p-0"><Button variant="outline" size="sm" aria-label={`Abrir ${p.nome}`} onClick={() => setParcela(p.parcela)}>Abrir</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {parcela !== null && <ParcelaDialog matricula={m} parcela={parcela} onClose={() => setParcela(null)} />}
    </div>
  );
}

const Aviso = ({ children }: { children: React.ReactNode }) => (
  <Card className="border-none shadow-sm"><CardContent className="py-12 text-center text-sm text-muted-foreground">{children}</CardContent></Card>
);

function Condicoes({ m, diluida }: { m: MatriculaFinanceira; diluida: boolean }) {
  const [valor, setValor] = useState(m.valor_mensalidade == null ? "" : valorParaCampo(m.valor_mensalidade));
  const [dia, setDia] = useState(String(m.dia_vencimento ?? DIA_PADRAO));
  const [mes, setMes] = useState(String(m.mes_inicio ?? 1));
  const [saida, setSaida] = useState(m.data_saida ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const gravar = useGravar();
  const mostrarSaida = m.data_saida || m.faltaDataSaida;

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const lido = lerValor(valor);
    const d = Number(dia);
    if (lido === null) return setErro("Informe a mensalidade, como 480,00. Use 0 para bolsa integral.");
    if (!Number.isInteger(d) || d < 1 || d > 31) return setErro("O dia do vencimento vai de 1 a 31.");
    setErro(null);
    gravar.mutate({ acao: () => mensalidadesApi.salvarCondicoes(m.id, { valor: lido, dia: d, mesInicio: Number(mes), dataSaida: saida || null }), sucesso: "Condições do ano salvas." });
  };

  return (
    <Card className="border-none shadow-sm">
      <CardHeader className="border-b border-border">
        <CardTitle className="text-base font-semibold">Condições de {m.ano_letivo}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {diluida ? "A matrícula está diluída: para mudar o valor ou o primeiro mês, desfaça a diluição antes."
            : "Um novo valor vale para as parcelas ainda sem pagamento. As que já têm pagamento mantêm o valor."}
        </p>
      </CardHeader>
      <CardContent className="pt-4">
        <form onSubmit={enviar} className="flex flex-wrap items-end gap-3 max-sm:grid max-sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="cd-valor">Mensalidade (R$)</Label><Input id="cd-valor" inputMode="decimal" autoComplete="off" className="w-32 max-sm:w-full" disabled={diluida} value={valor} onChange={(e) => setValor(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="cd-dia">Dia do vencimento</Label><Input id="cd-dia" type="number" min={1} max={31} className="w-32 max-sm:w-full" value={dia} onChange={(e) => setDia(e.target.value)} /></div>
          <div className="space-y-1">
            <Label htmlFor="cd-mes">Primeiro mês</Label>
            <Select value={mes} onValueChange={setMes} disabled={diluida}>
              <SelectTrigger id="cd-mes" className="w-36 max-sm:w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{PARCELAS.slice(1).map((nome, i) => <SelectItem key={nome} value={String(i + 1)}>{nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {mostrarSaida && (
            <div className="space-y-1"><Label htmlFor="cd-saida">Data de saída</Label><Input id="cd-saida" type="date" className="w-40 max-sm:w-full" value={saida} onChange={(e) => setSaida(e.target.value)} /></div>
          )}
          <Button type="submit" className="max-sm:col-span-2" disabled={gravar.isPending}>Salvar condições</Button>
        </form>
        {erro && <p role="alert" className="mt-2 text-xs text-destructive">{erro}</p>}
      </CardContent>
    </Card>
  );
}
