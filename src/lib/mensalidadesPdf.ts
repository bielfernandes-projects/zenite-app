import type { jsPDF } from "jspdf";
import { formatarDataExtenso } from "@/lib/campos";
import { desenharCabecalho } from "@/lib/documentoPdf";
import { calcularMensalidades, dataBR, Mensalidades, reais, resumir } from "@/lib/mensalidades";
import type { MatriculaFinanceira } from "@/lib/mensalidadesApi";

const MARGEM = 14;
const VERMELHO: [number, number, number] = [190, 20, 20];
const TABELA = {
  margin: { left: MARGEM, right: MARGEM, top: 15, bottom: 18 },
  theme: "grid" as const,
  rowPageBreak: "avoid" as const,
  styles: { fontSize: 8.5, cellPadding: 1.6, textColor: 20, lineColor: 170, lineWidth: 0.1, valign: "middle" as const },
  headStyles: { fillColor: [38, 77, 115] as [number, number, number], textColor: 255 },
  footStyles: { fillColor: 235, textColor: 20, fontStyle: "bold" as const },
  showFoot: "lastPage" as const,
};
const fimDaTabela = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

const carregar = async () => {
  const [{ default: PDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  return { PDF, autoTable };
};

function rodape(doc: jsPDF) {
  const paginas = doc.getNumberOfPages();
  const largura = doc.internal.pageSize.getWidth();
  const y = doc.internal.pageSize.getHeight() - 9;
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(90);
    doc.text(`Emitido em ${formatarDataExtenso()}`, MARGEM, y);
    doc.text(`Página ${i} de ${paginas}`, largura - MARGEM, y, { align: "right" });
  }
}

export async function gerarRelatorioGeral(ano: number, filtros: string, alunos: { m: MatriculaFinanceira; r: Mensalidades }[]): Promise<Blob> {
  const { PDF, autoTable } = await carregar();
  const doc = new PDF({ orientation: "landscape" });
  const total = resumir(alunos.map((a) => a.r));
  const util = doc.internal.pageSize.getWidth() - MARGEM * 2;

  desenharCabecalho(doc);
  doc.setFont("helvetica", "bold").setFontSize(15).text(`RELATÓRIO DE MENSALIDADES ${ano}`, MARGEM + util / 2, 58, { align: "center" });
  doc.setFont("helvetica", "normal").setFontSize(9).text(doc.splitTextToSize(filtros, util)[0], MARGEM + util / 2, 64, { align: "center" });

  autoTable(doc, {
    ...TABELA,
    startY: 69,
    head: [["Total previsto", "Recebido", "Em atraso", "A vencer", "Adimplentes", "Inadimplentes", "Sem valor definido"]],
    body: [[reais(total.previsto), reais(total.recebido), reais(total.emAtraso), reais(total.aVencer), total.adimplentes, total.inadimplentes, total.semValor]],
    styles: { ...TABELA.styles, halign: "center", fontSize: 10 },
    headStyles: { ...TABELA.headStyles, fontSize: 8.5 },
  });

  autoTable(doc, {
    ...TABELA,
    startY: fimDaTabela(doc) + 6,
    head: [["Aluno", "Série", "Turno", "Previsto", "Recebido", "Em atraso", "A vencer", "Parcelas em atraso", "Situação"]],
    body: alunos.map(({ m, r }) => [
      m.alunos.nome + (m.valor_mensalidade === 0 ? " (Bolsa integral)" : "") + (m.status === "Ativo" ? "" : ` (${m.status})`), m.serie, m.turno,
      ...(r.situacao === "Sem valor" ? ["-", "-", "-", "-"] : [r.previsto, r.recebido, r.emAtraso, r.aVencer].map(reais)),
      r.atrasadas.map((p) => (p.parcela ? p.nome.slice(0, 3) : "Matr.")).join(", "), r.situacao,
    ]),
    foot: [["Total", "", "", ...[total.previsto, total.recebido, total.emAtraso, total.aVencer].map(reais), "", ""]],
    columnStyles: {
      0: { fontStyle: "bold" }, 3: { halign: "right", cellWidth: 27 }, 4: { halign: "right", cellWidth: 27 },
      5: { halign: "right", cellWidth: 27 }, 6: { halign: "right", cellWidth: 27 }, 7: { cellWidth: 48 }, 8: { cellWidth: 24 },
    },
    didParseCell: ({ section, column, cell, row }) => {
      if (section !== "body" && column.index >= 3 && column.index <= 6) cell.styles.halign = "right";
      if (section === "body" && column.index === 8 && alunos[row.index].r.situacao === "Inadimplente") cell.styles.textColor = VERMELHO;
    },
  });
  rodape(doc);
  return doc.output("blob");
}

export async function gerarRelatorioAluno(m: MatriculaFinanceira): Promise<Blob> {
  const { PDF, autoTable } = await carregar();
  const doc = new PDF();
  const r = calcularMensalidades(m);
  const centro = doc.internal.pageSize.getWidth() / 2;

  desenharCabecalho(doc);
  doc.setFont("helvetica", "bold").setFontSize(15).text(`SITUAÇÃO FINANCEIRA ${m.ano_letivo}`, centro, 60, { align: "center" });
  doc.setFontSize(10);
  const dado = (rotulo: string, valor: string, x: number, y: number) => {
    doc.setFont("helvetica", "bold").text(rotulo, x, y);
    const fim = x + doc.getTextWidth(rotulo) + 1.5;
    doc.setFont("helvetica", "normal").text(valor, fim, y);
  };
  dado("Aluno(a):", m.alunos.nome, MARGEM, 69);
  dado("Responsável financeiro:", m.alunos.responsavelfinanceiro || "Não informado", MARGEM, 75);
  dado("Série:", m.serie, MARGEM, 81);
  dado("Turno:", m.turno, 65, 81);
  dado("Situação:", r.situacao, 110, 81);
  if (m.data_saida) dado("Saída:", dataBR(m.data_saida), 160, 81);

  autoTable(doc, {
    ...TABELA,
    startY: 87,
    head: [["Parcela", "Vencimento", "Valor", "Pago", "Falta", "Situação"]],
    body: r.parcelas.map((p) => [p.nome, dataBR(p.vencimento), reais(p.valor), reais(p.pago), reais(p.saldo), p.situacao]),
    foot: [["Total", "", reais(r.previsto), reais(r.recebido), reais(r.emAtraso + r.aVencer), ""]],
    columnStyles: { 0: { fontStyle: "bold" } },
    didParseCell: ({ section, column, cell, row }) => {
      if (column.index >= 2 && column.index <= 4) cell.styles.halign = "right";
      if (section === "body" && column.index === 5 && r.parcelas[row.index].situacao === "Em atraso") cell.styles.textColor = VERMELHO;
    },
  });

  let y = fimDaTabela(doc) + 8;
  doc.setTextColor(0);
  doc.setFont("helvetica", "bold").setFontSize(10);
  doc.text(`Recebido: ${reais(r.recebido)}   |   Em atraso: ${reais(r.emAtraso)}   |   A vencer: ${reais(r.aVencer)}`, MARGEM, y);
  y += 10;

  const pagamentos = r.parcelas.flatMap((p) => p.pagamentos.map((x) => ({ ...x, nome: p.nome })))
    .sort((a, b) => a.data_pagamento.localeCompare(b.data_pagamento));
  if (y > doc.internal.pageSize.getHeight() - 45) { doc.addPage(); y = 20; }
  doc.text("Pagamentos registrados", MARGEM, y);
  if (!pagamentos.length) {
    doc.setFont("helvetica", "normal").text("Nenhum pagamento registrado.", MARGEM, y + 6);
  } else {
    autoTable(doc, {
      ...TABELA,
      startY: y + 3,
      head: [["Data", "Parcela", "Forma", "Observação", "Valor"]],
      body: pagamentos.map((p) => [dataBR(p.data_pagamento), p.nome, p.forma, p.observacao ?? "", reais(p.valor)]),
      columnStyles: { 3: { cellWidth: 70 } },
      didParseCell: ({ column, cell }) => { if (column.index === 4) cell.styles.halign = "right"; },
    });
  }
  rodape(doc);
  return doc.output("blob");
}
