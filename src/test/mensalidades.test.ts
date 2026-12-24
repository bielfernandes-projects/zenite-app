import { describe, expect, it } from "vitest";
import { calcularMensalidades, DadosMensalidade, hojeISO, lerValor, Pagamento, previaDiluicao, resumir } from "@/lib/mensalidades";

const aluno = (d: Partial<DadosMensalidade> = {}): DadosMensalidade => ({
  ano_letivo: 2026, data_matricula: "2025-11-20", valor_mensalidade: 480, dia_vencimento: 10, mes_inicio: 1, data_saida: null, ajustes: [], pagamentos: [], ...d,
});
const pago = (parcela: number, valor: number, data_pagamento = "2026-01-05"): Pagamento => ({ id: `${parcela}-${valor}`, parcela, valor, data_pagamento, forma: "Pix" });
const situacoes = (m: DadosMensalidade, hoje: string) => Object.fromEntries(calcularMensalidades(m, hoje).parcelas.map((p) => [p.nome, p.situacao]));

describe("parcelas do ano", () => {
  it("são 13: a matrícula e os 12 meses", () => {
    const r = calcularMensalidades(aluno(), "2025-11-01");
    expect(r.parcelas).toHaveLength(13);
    expect(r.parcelas[0]).toMatchObject({ nome: "Matrícula", vencimento: "2025-11-20", valor: 480 });
    expect(r.previsto).toBe(6240);
    expect(r.situacao).toBe("Adimplente");
  });
  it("vencem no último dia quando o mês é mais curto, e no dia 10 sem dia cadastrado", () => {
    const v = (m: DadosMensalidade, i: number) => calcularMensalidades(m, "2026-01-01").parcelas[i].vencimento;
    expect(v(aluno({ dia_vencimento: 31 }), 2)).toBe("2026-02-28");
    expect(v(aluno({ dia_vencimento: 31 }), 4)).toBe("2026-04-30");
    expect(v(aluno({ dia_vencimento: null }), 3)).toBe("2026-03-10");
  });
  it("quem entra em maio deve matrícula e maio a dezembro", () => {
    expect(calcularMensalidades(aluno({ mes_inicio: 5 }), "2026-01-01").parcelas.map((p) => p.parcela)).toEqual([0, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
  it.each([
    ["2026-03-10", [0, 1, 2]],
    ["2026-03-11", [0, 1, 2, 3]],
    ["2026-01-05", [0]],
  ])("quem sai em %s não deve o que vence desse dia em diante", (data_saida, devidas) => {
    expect(calcularMensalidades(aluno({ data_saida }), "2026-12-31").parcelas.map((p) => p.parcela)).toEqual(devidas);
  });
  it("pagamento adiantado de quem saiu continua no recebido, sem gerar dívida", () => {
    const r = calcularMensalidades(aluno({ data_saida: "2026-01-15", ajustes: [{ parcela: 0, valor: 0, tipo: "ajuste" }], pagamentos: [pago(1, 480), pago(6, 200)] }), "2026-12-31");
    expect(r).toMatchObject({ recebido: 680, previsto: 680, emAtraso: 0, aVencer: 0, situacao: "Adimplente" });
  });
});

describe("situação", () => {
  it("vence hoje ainda não é atraso; no dia seguinte é", () => {
    const m = aluno({ pagamentos: [pago(0, 480)] });
    expect(situacoes(m, "2026-01-10").Janeiro).toBe("A vencer");
    expect(situacoes(m, "2026-01-11").Janeiro).toBe("Em atraso");
    expect(calcularMensalidades(m, "2026-01-11")).toMatchObject({ situacao: "Inadimplente", emAtraso: 480 });
  });
  it("parcial antes de vencer é Parcial; vencida, atraso só do saldo", () => {
    const m = aluno({ pagamentos: [pago(0, 480), pago(1, 100.1), pago(1, 200.2)] });
    expect(situacoes(m, "2026-01-10").Janeiro).toBe("Parcial");
    expect(calcularMensalidades(m, "2026-01-11").emAtraso).toBe(179.7);
  });
  it("matrícula isenta ou diluída nunca é inadimplência", () => {
    for (const tipo of ["ajuste", "diluicao"] as const) {
      const r = calcularMensalidades(aluno({ ajustes: [{ parcela: 0, valor: 0, tipo }] }), "2026-01-05");
      expect(r.situacao).toBe("Adimplente");
      expect(r.parcelas[0].situacao).toBe(tipo === "ajuste" ? "Isenta" : "Diluída");
    }
  });
  it("sem valor não é adimplente nem inadimplente; bolsa integral é adimplente", () => {
    expect(calcularMensalidades(aluno({ valor_mensalidade: null }), "2026-12-31")).toMatchObject({ situacao: "Sem valor", previsto: 0 });
    expect(calcularMensalidades(aluno({ valor_mensalidade: 0 }), "2026-12-31").situacao).toBe("Adimplente");
  });
  it("recebido + em atraso + a vencer = previsto", () => {
    const lista = [
      aluno({ valor_mensalidade: 333.33, pagamentos: [pago(0, 333.33), pago(1, 0.1), pago(9, 33.33)] }),
      aluno({ mes_inicio: 4 }), aluno({ valor_mensalidade: null }),
    ].map((m) => calcularMensalidades(m, "2026-06-15"));
    const r = resumir(lista);
    expect(Math.round((r.recebido + r.emAtraso + r.aVencer) * 100)).toBe(Math.round(r.previsto * 100));
    expect(r).toMatchObject({ adimplentes: 0, inadimplentes: 2, semValor: 1 });
  });
});

it("dilui a matrícula sem perder centavos, fora meses pagos e isentos", () => {
  const m = aluno({ valor_mensalidade: 500, mes_inicio: 5, ajustes: [{ parcela: 5, valor: 0, tipo: "ajuste" }, { parcela: 6, valor: 400, tipo: "ajuste" }] });
  const previa = previaDiluicao(calcularMensalidades(m, "2026-01-01"));
  expect(previa.map((p) => p.valor)).toEqual([471.42, 571.42, 571.42, 571.42, 571.42, 571.42, 571.48]);
  const comPago = previaDiluicao(calcularMensalidades({ ...m, pagamentos: [pago(7, 10)] }, "2026-01-01"));
  expect(comPago.map((p) => p.nome)).not.toContain("Julho");
});

it("lê valores como a secretaria digita", () => {
  expect(["480", "480,5", "1.234,56", "R$ 1.480,00", "480.50", "1.480", "0"].map(lerValor)).toEqual([480, 480.5, 1234.56, 1480, 480.5, 1480, 0]);
  expect(["", "abc", "-10", "10,555", "1,2,3"].map(lerValor)).toEqual([null, null, null, null, null]);
});

it("hoje não vira o dia antes da hora", () => {
  expect(hojeISO(new Date(2026, 0, 31, 23, 50))).toBe("2026-01-31");
});
