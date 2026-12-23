import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Dashboard from "@/pages/Dashboard";
import { CURRENT_YEAR } from "@/lib/constants";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const m = (ano_letivo: number, status = "Ativo") => ({ ano_letivo, status, serie: "1º Ano", turno: "Manhã" });
vi.mock("@/lib/api", () => ({
  dashboardApi: {
    getMetrics: async () => ({ total_alunos_ativos: 2, alunos_manhã: 2, alunos_tarde: 0 }),
    getGeneroSerieTurno: async () => [],
  },
  matriculasApi: {
    listAll: async () => [
      m(CURRENT_YEAR), m(CURRENT_YEAR), m(CURRENT_YEAR, "Transferido"),
      m(CURRENT_YEAR - 1), m(CURRENT_YEAR + 1),
    ],
  },
}));

it("conta só as matrículas do ano atual", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}><Dashboard /></QueryClientProvider>
  );
  expect(await screen.findByText(`de 3 matriculados em ${CURRENT_YEAR}`)).toBeInTheDocument();
  const card = screen.getByText(`Matrículas em ${CURRENT_YEAR}`).closest(".stat-card");
  expect(card).toHaveTextContent("3");
  expect(screen.getByText(`Visão geral do ano letivo de ${CURRENT_YEAR}`)).toBeInTheDocument();
});
