import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Dashboard from "@/pages/Dashboard";
import { CURRENT_YEAR as ANO } from "@/lib/constants";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const m = (ano_letivo: number, turno: string, status = "Ativo") => ({ ano_letivo, turno, status, serie: "1º Ano" });
const linha = (serie: string, turno: string, masculino: number, feminino: number) => ({ serie, turno, masculino, feminino, nao_informado: 0 });
vi.mock("@/lib/api", () => ({
  dashboardApi: {
    getGeneroSerieTurno: async (ano: number) =>
      ano === ANO
        ? [linha("1º Ano", "Manhã", 1, 1), linha("4º Ano", "Tarde", 1, 0)]
        : [linha("2º Ano", "Manhã", 0, 1)],
  },
  matriculasApi: {
    listAll: async () => [
      m(ANO, "Manhã"), m(ANO, "Manhã"), m(ANO, "Tarde"), m(ANO, "Manhã", "Transferido"), m(ANO + 1, "Manhã"),
    ],
  },
}));

const valor = (titulo: string) => screen.getByText(titulo).closest(".stat-card")!.querySelector(".text-3xl")!.textContent;
const escolher = async (filtro: string, opcao: string) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: filtro }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: opcao }), { key: "Enter" });
};

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  render(<QueryClientProvider client={new QueryClient()}><Dashboard /></QueryClientProvider>);
  await screen.findByText(`de 4 matriculados em ${ANO}`);
});

it("abre no ano atual, com todos os turnos", () => {
  expect(valor("Alunos Ativos")).toBe("3");
  expect(valor(`Matrículas em ${ANO}`)).toBe("4");
  expect(valor("Turno Manhã")).toBe("2");
  expect(valor("Turno Tarde")).toBe("1");
});

it("filtra por turno", async () => {
  await escolher("Turno", "Tarde");
  expect(await screen.findByText(`de 1 matriculados em ${ANO}`)).toBeInTheDocument();
  expect(valor("Alunos Ativos")).toBe("1");
  expect(screen.queryByText("Turno Manhã")).toBeNull();
  expect(screen.getByText("4º Ano")).toBeInTheDocument();
  expect(screen.queryByText("1º Ano")).toBeNull();
});

it("troca o ano, inclusive para o seguinte", async () => {
  await escolher("Ano letivo", String(ANO + 1));
  expect(await screen.findByText(`de 1 matriculados em ${ANO + 1}`)).toBeInTheDocument();
  expect(valor("Alunos Ativos")).toBe("1");
  expect(screen.getByText("2º Ano")).toBeInTheDocument();
});
