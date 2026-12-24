import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Mensalidades from "@/pages/Mensalidades";
import type { MatriculaFinanceira } from "@/lib/mensalidadesApi";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/api", () => ({ logOperacao: vi.fn() }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const banco = vi.hoisted(() => ({ lista: [] as unknown[] }));
const api = vi.hoisted(() => ({ salvarPagamento: vi.fn(), ajustar: vi.fn(), diluir: vi.fn() }));
vi.mock("@/lib/mensalidadesApi", async (original) => ({
  ...(await original<typeof import("@/lib/mensalidadesApi")>()),
  mensalidadesApi: { doAno: async () => [...banco.lista], ...api },
}));

// Ano já encerrado: tudo o que não foi pago está em atraso, em qualquer dia em que o teste rodar
const matricula = (id: string, nome: string, extra: Partial<MatriculaFinanceira> = {}) => ({
  id, aluno_id: `a${id}`, ano_letivo: 2025, serie: "1º Ano", turno: "Manhã", status: "Ativo", created_at: "", data_matricula: "2025-01-05",
  valor_mensalidade: 480, dia_vencimento: 10, mes_inicio: 11, data_saida: null, ajustes: [], pagamentos: [], alunos: { nome }, faltaDataSaida: false, ...extra,
});
const cartao = (rotulo: string) => within(screen.getAllByText(rotulo).find((e) => e.tagName === "DT")!.parentElement!).getByRole("definition").textContent!.replace(/\s/g, " ");
const celula = (nome: string) => screen.getByRole("button", { name: nome });

beforeEach(async () => {
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue(undefined));
  banco.lista = [
    matricula("1", "Ana Lima", { ajustes: [{ parcela: 0, valor: 0, tipo: "ajuste" }], pagamentos: [11, 12].map((parcela) => ({ id: `p${parcela}`, parcela, valor: 480, data_pagamento: "2025-11-05", forma: "Pix" as const })) }),
    matricula("2", "Bruno Sá"),
    matricula("3", "Caio Reis", { valor_mensalidade: null }),
  ];
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Mensalidades /></MemoryRouter></QueryClientProvider>);
  await screen.findByText("Bruno Sá");
});

it("soma os totais e separa adimplente, inadimplente e sem valor", () => {
  expect(cartao("Recebido")).toBe("R$ 960,00");
  expect(cartao("Em atraso")).toBe("R$ 1.440,00");
  expect(cartao("Adimplentes")).toBe("1");
  expect(cartao("Inadimplentes")).toBe("1");
  expect(celula("Ana Lima, Matrícula: Isenta")).toBeInTheDocument();
  expect(screen.getByText(/1 aluno está sem valor/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Caio Reis, Novembro/ })).toBeNull();
});

it("a busca ignora acento e muda os totais", () => {
  fireEvent.change(screen.getByLabelText("Buscar aluno"), { target: { value: "sa" } });
  expect(screen.queryByText("Ana Lima")).toBeNull();
  expect(cartao("Recebido")).toBe("R$ 0,00");
});

it("registra o pagamento já preenchido com o que falta e recusa valor maior", async () => {
  fireEvent.click(celula("Bruno Sá, Novembro: Em atraso"));
  const valor = screen.getByLabelText("Valor (R$)") as HTMLInputElement;
  expect(valor.value).toBe("480,00");
  fireEvent.change(valor, { target: { value: "480,01" } });
  fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento" }));
  expect(screen.getByRole("alert")).toHaveTextContent("passa do que falta");
  expect(api.salvarPagamento).not.toHaveBeenCalled();

  fireEvent.change(valor, { target: { value: "200" } });
  fireEvent.click(screen.getByRole("button", { name: "Registrar pagamento" }));
  await waitFor(() => expect(api.salvarPagamento).toHaveBeenCalledWith("2", expect.objectContaining({ parcela: 11, valor: 200, forma: "Pix" })));
});

it("mostra os novos valores antes de diluir a matrícula", async () => {
  fireEvent.click(celula("Bruno Sá, Matrícula: Em atraso"));
  fireEvent.click(screen.getByRole("button", { name: "Diluir nos outros meses" }));
  expect(screen.getAllByText(/R\$\s720,00/)).toHaveLength(2);
  expect(api.diluir).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirmar diluição" }));
  await waitFor(() => expect(api.diluir).toHaveBeenCalledWith("2"));
});
