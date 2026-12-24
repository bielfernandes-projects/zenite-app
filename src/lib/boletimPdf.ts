import type { calcularBoletim, RegrasBoletim } from "@/lib/boletim";
import { formatarMediaBimestre, formatarNota, siglasDasProvas, valorEm } from "@/lib/boletim";
import type { MatriculaDoBoletim } from "@/lib/boletimApi";
import { desenharCabecalho } from "@/lib/documentoPdf";
import { formatarDataExtenso } from "@/lib/campos";

/** Boletim em A4 deitado; o que ainda não foi lançado sai em branco. */
export async function gerarBoletimPDF(
  matricula: MatriculaDoBoletim,
  regras: RegrasBoletim,
  boletim: ReturnType<typeof calcularBoletim>,
): Promise<Blob> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape" });
  const largura = doc.internal.pageSize.getWidth();
  const altura = doc.internal.pageSize.getHeight();
  const margem = 14;

  desenharCabecalho(doc);
  doc.setFont("helvetica", "bold").setFontSize(15);
  doc.text(`BOLETIM ESCOLAR ${matricula.ano_letivo}`, largura / 2, 58, { align: "center" });

  doc.setFontSize(10);
  const dado = (rotulo: string, valor: string, x: number) => {
    doc.setFont("helvetica", "bold").text(rotulo, x, 67);
    const fim = x + doc.getTextWidth(rotulo) + 1.5;
    doc.setFont("helvetica", "normal").text(valor, fim, 67);
  };
  dado("Aluno(a):", matricula.alunos.nome, margem);
  dado("Série:", matricula.serie, 160);
  dado("Turno:", matricula.turno, 200);
  dado("Média da escola:", formatarNota(regras.media), 240);

  const abaixo: [number, number][] = [];
  const corpo = boletim.linhas.map(({ disciplina, notas, resultado }, linha) => {
    const celulas: string[] = [disciplina.nome];
    const por = (valor: number | null, formatar = formatarNota) => {
      if (valor !== null && valor < regras.media) abaixo.push([linha, celulas.length]);
      celulas.push(formatar(valor));
    };
    resultado.bimestres.forEach((b, i) => {
      regras.avaliacoes.forEach((a) => por(valorEm(notas, { disciplina_id: disciplina.id, tipo: "prova", bimestre: i + 1, avaliacao_id: a.id })));
      por(b.completo ? b.media : null, formatarMediaBimestre);
    });
    por(resultado.completo ? resultado.media : null);
    const recuperacao = (tipo: "recuperacao" | "re_recuperacao") =>
      valorEm(notas, { disciplina_id: disciplina.id, tipo, bimestre: null, avaliacao_id: null });
    por(resultado.recuperacaoAberta ? recuperacao("recuperacao") : null);
    por(resultado.reRecuperacaoAberta ? recuperacao("re_recuperacao") : null);
    celulas.push(resultado.situacao);
    return celulas;
  });

  const siglas = siglasDasProvas(regras.avaliacoes);
  const porBimestre = regras.avaliacoes.length + 1;
  const colunas = 1 + regras.bimestres * porBimestre + 4;
  const mediasBimestre = new Set(Array.from({ length: regras.bimestres }, (_, i) => (i + 1) * porBimestre));
  autoTable(doc, {
    startY: 72,
    margin: { left: margem, right: margem, bottom: 15 },
    theme: "grid",
    head: [
      [
        { content: "Matéria", rowSpan: 2 },
        ...Array.from({ length: regras.bimestres }, (_, i) => ({ content: `${i + 1}º Bimestre`, colSpan: porBimestre })),
        ...["Média final", "Recup.", "Re-recup.", "Situação"].map((content) => ({ content, rowSpan: 2 })),
      ],
      Array.from({ length: regras.bimestres }, () => [...siglas.map((a) => a.sigla), "Média"]).flat(),
    ],
    body: corpo,
    styles: { fontSize: colunas > 18 ? 7 : 8, halign: "center", valign: "middle", cellPadding: 1.5, textColor: 20, lineColor: 150, lineWidth: 0.1 },
    headStyles: { fillColor: [38, 77, 115], textColor: 255, fontSize: colunas > 18 ? 6 : 7 },
    columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 36 }, [colunas - 1]: { cellWidth: 25 } },
    didParseCell: ({ section, row, column, cell }) => {
      if (section !== "body") return;
      if (mediasBimestre.has(column.index) || column.index === colunas - 4) {
        cell.styles.fontStyle = "bold";
        cell.styles.fillColor = 240;
      }
      if (abaixo.some(([l, c]) => l === row.index && c === column.index)) cell.styles.textColor = [190, 20, 20];
    },
  });

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  const legenda = siglas.filter((a) => a.sigla !== a.nome).map((a) => `${a.sigla}: ${a.nome}`).join("   ·   ");
  if (legenda) {
    if (y > altura - 12) { doc.addPage(); y = 25; }
    doc.setFont("helvetica", "normal").setFontSize(8).text(legenda, margem, y);
  }
  y += 8;
  if (y + 32 > altura - 8) { doc.addPage(); y = 25; }
  const final = matricula.status === "Transferido" ? "Transferido" : matricula.resultado ?? "Em andamento";
  doc.setFont("helvetica", "bold").setFontSize(11).text(`Resultado final: ${final}`, margem, y);
  doc.setFont("helvetica", "normal").setFontSize(10).text(formatarDataExtenso(), largura - margem, y, { align: "right" });
  y += 22;
  doc.setLineWidth(0.2);
  [["Direção", 40], ["Responsável", largura - 120]].forEach(([texto, x]) => {
    doc.line(x as number, y, (x as number) + 80, y);
    doc.text(texto as string, (x as number) + 40, y + 5, { align: "center" });
  });
  return doc.output("blob");
}
