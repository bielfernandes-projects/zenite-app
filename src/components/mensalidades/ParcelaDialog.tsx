import { FormEvent, useState } from "react";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Selo, useGravar } from "@/components/mensalidades/comum";
import {
  calcularMensalidades, dataBR, FORMAS_PAGAMENTO, hojeISO, lerValor, Pagamento, previaDiluicao, reais, valorParaCampo,
} from "@/lib/mensalidades";
import { MatriculaFinanceira, mensalidadesApi } from "@/lib/mensalidadesApi";

type Painel = "ajuste" | "diluir" | null;

export function ParcelaDialog({ matricula, parcela: numero, onClose }: { matricula: MatriculaFinanceira; parcela: number; onClose: () => void }) {
  const calculo = calcularMensalidades(matricula);
  const parcela = calculo.parcelas.find((p) => p.parcela === numero);
  const [editando, setEditando] = useState<Pagamento | null>(null);
  const [excluindo, setExcluindo] = useState<Pagamento | null>(null);
  const [painel, setPainel] = useState<Painel>(null);
  const gravar = useGravar(() => { setEditando(null); setExcluindo(null); setPainel(null); });
  if (!parcela) return null;

  const { ajuste } = parcela;
  const podeReceber = editando || parcela.saldo > 0;
  const previa = numero === 0 ? previaDiluicao(calculo) : [];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">{parcela.nome} de {matricula.ano_letivo} <Selo texto={parcela.situacao} /></DialogTitle>
          <DialogDescription>{matricula.alunos.nome} · vence em {dataBR(parcela.vencimento)}</DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-center text-sm max-sm:gap-1 max-sm:px-1">
          {([["Valor", parcela.valor], ["Pago", parcela.pago], ["Falta", parcela.saldo]] as const).map(([rotulo, valor]) => (
            <div key={rotulo}><dt className="text-xs text-muted-foreground">{rotulo}</dt><dd className="whitespace-nowrap font-semibold tabular-nums max-sm:text-[clamp(0.75rem,3.9vw,0.875rem)]">{reais(valor)}</dd></div>
          ))}
        </dl>
        {ajuste?.motivo && <p className="text-sm text-muted-foreground">Motivo do valor: {ajuste.motivo}</p>}

        {parcela.pagamentos.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {parcela.pagamentos.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                <div className="mr-auto min-w-0">
                  <p className="font-medium tabular-nums">{reais(p.valor)} <span className="font-normal text-muted-foreground">em {dataBR(p.data_pagamento)}, {p.forma}</span></p>
                  {p.observacao && <p className="break-words text-xs text-muted-foreground">{p.observacao}</p>}
                </div>
                <Button variant="ghost" size="icon" aria-label={`Corrigir pagamento de ${reais(p.valor)}`} onClick={() => { setPainel(null); setEditando(p); }}><Pencil className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" className="text-destructive" aria-label={`Excluir pagamento de ${reais(p.valor)}`} onClick={() => setExcluindo(p)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}

        {podeReceber && !painel && (
          <FormPagamento
            key={editando?.id ?? `novo-${parcela.pago}-${parcela.valor}`}
            pagamento={editando}
            maximo={Math.round((parcela.saldo + (editando?.valor ?? 0)) * 100) / 100}
            salvando={gravar.isPending}
            onCancelar={() => setEditando(null)}
            onSalvar={(dados) => gravar.mutate({
              acao: () => mensalidadesApi.salvarPagamento(matricula.id, { ...dados, id: editando?.id, parcela: numero }),
              sucesso: editando ? "Pagamento corrigido." : "Pagamento registrado.",
            })}
          />
        )}

        {painel === "ajuste" && (
          <FormAjuste
            valor={parcela.valor}
            motivo={ajuste?.motivo ?? ""}
            minimo={parcela.pago}
            salvando={gravar.isPending}
            onCancelar={() => setPainel(null)}
            onSalvar={(valor, motivo) => gravar.mutate({ acao: () => mensalidadesApi.ajustar(matricula.id, numero, valor, motivo), sucesso: "Valor atualizado." })}
          />
        )}

        {painel === "diluir" && (
          <div className="space-y-3 rounded-lg border border-border p-3 text-sm">
            <p>A matrícula fica zerada e os {reais(parcela.valor)} são divididos entre estes meses:</p>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1 max-sm:grid-cols-1">
              {previa.map((p) => <li key={p.nome} className="flex justify-between"><span>{p.nome}</span><span className="tabular-nums">{reais(p.valor)}</span></li>)}
            </ul>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPainel(null)}>Cancelar</Button>
              <Button disabled={gravar.isPending} onClick={() => gravar.mutate({ acao: () => mensalidadesApi.diluir(matricula.id), sucesso: "Matrícula diluída nos meses." })}>Confirmar diluição</Button>
            </div>
          </div>
        )}

        {!painel && !editando && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {ajuste?.tipo === "diluicao" ? (
              <>
                <p className="w-full text-sm text-muted-foreground">{numero === 0 ? "O valor da matrícula foi dividido entre os meses." : "Este valor inclui parte da matrícula."}</p>
                <Button variant="outline" size="sm" disabled={gravar.isPending} onClick={() => gravar.mutate({ acao: () => mensalidadesApi.desfazerDiluicao(matricula.id), sucesso: "Diluição desfeita." })}>Desfazer diluição</Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setPainel("ajuste")}>Mudar valor</Button>
                {parcela.valor > 0 && parcela.pago === 0 && (
                  <Button variant="outline" size="sm" disabled={gravar.isPending} onClick={() => gravar.mutate({ acao: () => mensalidadesApi.ajustar(matricula.id, numero, 0), sucesso: "Parcela isenta." })}>Isentar</Button>
                )}
                {previa.length > 0 && parcela.pago === 0 && !calculo.diluida && (
                  <Button variant="outline" size="sm" onClick={() => setPainel("diluir")}>Diluir nos outros meses</Button>
                )}
                {ajuste && (
                  <Button variant="ghost" size="sm" disabled={gravar.isPending} onClick={() => gravar.mutate({ acao: () => mensalidadesApi.ajustar(matricula.id, numero, null), sucesso: "Parcela voltou ao valor do ano." })}>
                    Voltar para {reais(matricula.valor_mensalidade ?? 0)}
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </DialogContent>

      <AlertDialog open={!!excluindo} onOpenChange={(o) => !o && setExcluindo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este pagamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluindo && `${reais(excluindo.valor)} de ${dataBR(excluindo.data_pagamento)} deixa de contar como recebido em ${parcela.nome}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={gravar.isPending}
              onClick={(e) => { e.preventDefault(); if (excluindo) gravar.mutate({ acao: () => mensalidadesApi.excluirPagamento(excluindo.id), sucesso: "Pagamento excluído." }); }}
            >
              Excluir pagamento
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

const Erro = ({ children }: { children: string | null }) => (children ? <p role="alert" className="text-xs text-destructive">{children}</p> : null);

function FormPagamento({ pagamento, maximo, salvando, onSalvar, onCancelar }: {
  pagamento: Pagamento | null; maximo: number; salvando: boolean; onCancelar: () => void;
  onSalvar: (d: { valor: number; data: string; forma: string; observacao: string }) => void;
}) {
  const [valor, setValor] = useState(valorParaCampo(pagamento?.valor ?? maximo));
  const [data, setData] = useState(pagamento?.data_pagamento ?? hojeISO());
  const [forma, setForma] = useState<string>(pagamento?.forma ?? "Pix");
  const [observacao, setObservacao] = useState(pagamento?.observacao ?? "");
  const [erro, setErro] = useState<string | null>(null);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const lido = lerValor(valor);
    if (!lido) return setErro("Informe um valor maior que zero, como 480,00.");
    if (lido > maximo) return setErro(`O valor passa do que falta: ${reais(maximo)}.`);
    if (!data || data > hojeISO()) return setErro("Informe a data em que o pagamento foi feito, até hoje.");
    setErro(null);
    onSalvar({ valor: lido, data, forma, observacao });
  };

  return (
    <form onSubmit={enviar} className="space-y-3">
      <p className="text-sm font-medium">{pagamento ? "Corrigir pagamento" : "Registrar pagamento"}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor="pg-valor">Valor (R$)</Label><Input id="pg-valor" inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="pg-data">Data</Label><Input id="pg-data" type="date" max={hojeISO()} value={data} onChange={(e) => setData(e.target.value)} /></div>
        <div className="space-y-1">
          <Label htmlFor="pg-forma">Forma</Label>
          <Select value={forma} onValueChange={setForma}>
            <SelectTrigger id="pg-forma"><SelectValue /></SelectTrigger>
            <SelectContent>{FORMAS_PAGAMENTO.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1"><Label htmlFor="pg-obs">Observação (opcional)</Label><Input id="pg-obs" maxLength={200} value={observacao} onChange={(e) => setObservacao(e.target.value)} /></div>
      <Erro>{erro}</Erro>
      <div className="flex justify-end gap-2">
        {pagamento && <Button type="button" variant="outline" onClick={onCancelar}>Cancelar</Button>}
        <Button type="submit" disabled={salvando}>{salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{pagamento ? "Salvar correção" : "Registrar pagamento"}</Button>
      </div>
    </form>
  );
}

function FormAjuste({ valor: atual, motivo: motivoAtual, minimo, salvando, onSalvar, onCancelar }: {
  valor: number; motivo: string; minimo: number; salvando: boolean; onCancelar: () => void; onSalvar: (valor: number, motivo: string) => void;
}) {
  const [valor, setValor] = useState(valorParaCampo(atual));
  const [motivo, setMotivo] = useState(motivoAtual);
  const [erro, setErro] = useState<string | null>(null);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const lido = lerValor(valor);
    if (lido === null) return setErro("Informe um valor como 350,00. Use 0 para isentar.");
    if (lido < minimo) return setErro(`Já foram pagos ${reais(minimo)} nesta parcela.`);
    onSalvar(lido, motivo);
  };
  return (
    <form onSubmit={enviar} className="space-y-3 rounded-lg border border-border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="aj-valor">Novo valor (R$)</Label><Input id="aj-valor" inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => setValor(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="aj-motivo">Motivo (opcional)</Label><Input id="aj-motivo" maxLength={200} placeholder="Bolsa, desconto..." value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
      </div>
      <Erro>{erro}</Erro>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancelar}>Cancelar</Button>
        <Button type="submit" disabled={salvando}>Salvar valor</Button>
      </div>
    </form>
  );
}
