/** Parcela 0 é a Matrícula; 1 a 12 são os meses. */
export const PARCELAS = ["Matrícula", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"] as const;
export const FORMAS_PAGAMENTO = ["Pix", "Dinheiro", "Cartão", "Transferência", "Boleto", "Outro"] as const;
export const DIA_PADRAO = 10;

export type SituacaoParcela = "Isenta" | "Diluída" | "Paga" | "Parcial" | "Em atraso" | "A vencer";
export type SituacaoAluno = "Adimplente" | "Inadimplente" | "Sem valor";

export interface Ajuste { parcela: number; valor: number; tipo: "ajuste" | "diluicao"; motivo?: string | null }
export interface Pagamento {
  id: string; parcela: number; valor: number; data_pagamento: string;
  forma: (typeof FORMAS_PAGAMENTO)[number]; observacao?: string | null;
}
export interface DadosMensalidade {
  ano_letivo: number;
  data_matricula?: string | null;
  valor_mensalidade: number | null;
  dia_vencimento: number | null;
  mes_inicio: number | null;
  data_saida: string | null;
  ajustes: Ajuste[];
  pagamentos: Pagamento[];
}
export interface Parcela {
  parcela: number; nome: string; vencimento: string;
  valor: number; pago: number; saldo: number;
  situacao: SituacaoParcela; ajuste?: Ajuste; pagamentos: Pagamento[];
}

const centavos = (v: number) => Math.round(v * 100);
const soma = (valores: number[]) => valores.reduce((t, v) => t + centavos(v), 0) / 100;
const dois = (n: number) => String(n).padStart(2, "0");

/** Data de hoje do computador, sem passar por UTC (à noite o dia viraria antes). */
export const hojeISO = (d = new Date()) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
export const dataBR = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
export const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "1.234,56", "480" ou "480.50"; `null` se não for um valor em reais. */
export function lerValor(texto: string): number | null {
  const t = texto.replace(/R\$|\s/g, "");
  if (!/^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$|^\d+\.\d{1,2}$/.test(t)) return null;
  return Number(/,|\.\d{3}(\.|$)/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t);
}
export const valorParaCampo = (v: number) => v.toFixed(2).replace(".", ",");

function vencimentoDe(m: DadosMensalidade, parcela: number): string {
  if (parcela === 0 && m.data_matricula) return m.data_matricula.slice(0, 10);
  const mes = parcela || 1;
  const ultimoDia = new Date(m.ano_letivo, mes, 0).getDate();
  return `${m.ano_letivo}-${dois(mes)}-${dois(Math.min(m.dia_vencimento ?? DIA_PADRAO, ultimoDia))}`;
}

/** Quem saiu não deve o que vence do dia da saída em diante. Mesma regra de `parcela_devida` no banco. */
const noPeriodo = (m: DadosMensalidade, parcela: number) =>
  parcela === 0 || (parcela >= (m.mes_inicio ?? 1) && (!m.data_saida || vencimentoDe(m, parcela) < m.data_saida));

export function calcularMensalidades(m: DadosMensalidade, hoje = hojeISO()) {
  const semValor = m.valor_mensalidade == null;
  const parcelas: Parcela[] = semValor ? [] : PARCELAS.flatMap((nome, parcela) => {
    const pagamentos = m.pagamentos.filter((p) => p.parcela === parcela).sort((a, b) => a.data_pagamento.localeCompare(b.data_pagamento));
    const devida = noPeriodo(m, parcela);
    if (!devida && !pagamentos.length) return [];
    const ajuste = m.ajustes.find((a) => a.parcela === parcela);
    const pago = soma(pagamentos.map((p) => p.valor));
    // Mês fora do período com pagamento: o recebido continua contando, sem gerar dívida
    const valor = devida ? ajuste?.valor ?? m.valor_mensalidade! : pago;
    const saldo = soma([valor, -pago]);
    const vencimento = vencimentoDe(m, parcela);
    const situacao: SituacaoParcela =
      valor === 0 ? (ajuste?.tipo === "diluicao" ? "Diluída" : "Isenta")
      : saldo <= 0 ? "Paga"
      : vencimento < hoje ? "Em atraso"
      : pago > 0 ? "Parcial" : "A vencer";
    return [{ parcela, nome, vencimento, valor, pago, saldo, situacao, ajuste, pagamentos }];
  });
  const atrasadas = parcelas.filter((p) => p.situacao === "Em atraso");
  const situacao: SituacaoAluno = semValor ? "Sem valor" : atrasadas.length ? "Inadimplente" : "Adimplente";
  return {
    parcelas, atrasadas, situacao,
    previsto: soma(parcelas.map((p) => p.valor)),
    recebido: soma(parcelas.map((p) => p.pago)),
    emAtraso: soma(atrasadas.map((p) => p.saldo)),
    aVencer: soma(parcelas.filter((p) => p.situacao !== "Em atraso").map((p) => p.saldo)),
    diluida: m.ajustes.some((a) => a.tipo === "diluicao"),
  };
}
export type Mensalidades = ReturnType<typeof calcularMensalidades>;

export function resumir(alunos: Mensalidades[]) {
  const total = (campo: "previsto" | "recebido" | "emAtraso" | "aVencer") => soma(alunos.map((a) => a[campo]));
  const contar = (s: SituacaoAluno) => alunos.filter((a) => a.situacao === s).length;
  return {
    previsto: total("previsto"), recebido: total("recebido"), emAtraso: total("emAtraso"), aVencer: total("aVencer"),
    adimplentes: contar("Adimplente"), inadimplentes: contar("Inadimplente"), semValor: contar("Sem valor"),
  };
}

/** Como os meses ficam se a Matrícula for diluída. Mesma conta de `diluir_matricula` no banco. */
export function previaDiluicao({ parcelas }: Mensalidades): { nome: string; valor: number }[] {
  const total = centavos(parcelas.find((p) => p.parcela === 0)?.valor ?? 0);
  const meses = parcelas.filter((p) => p.parcela > 0 && p.valor > 0 && !p.pagamentos.length);
  if (!total || !meses.length) return [];
  const parte = Math.floor(total / meses.length);
  return meses.map((p, i) => ({
    nome: p.nome,
    valor: (centavos(p.valor) + parte + (i === meses.length - 1 ? total - parte * meses.length : 0)) / 100,
  }));
}
