import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Students from "@/pages/Students";

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  alunosApi: { list },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "funcionario" }) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

const matricula = (ano_letivo: number, serie: string) => ({ ano_letivo, serie, turno: "Tarde", status: "Ativo" });
const alunos = [
  { id: "1", nome: "Ana Rematriculada", status: "Ativo", matriculas: [matricula(2026, "3º Ano"), matricula(2027, "4º Ano")] },
  { id: "2", nome: "Beto Pendente", status: "Ativo", matriculas: [matricula(2026, "4º Ano")] },
];

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><Students /></MemoryRouter>
    </QueryClientProvider>
  );

describe("Alunos: filtro de ano letivo", () => {
  beforeEach(() => {
    sessionStorage.clear();
    list.mockReset();
    list.mockResolvedValue({ items: alunos, total: 2 });
  });

  it("mostra todos os anos sem filtro, com o ano da matrícula atual", async () => {
    renderPage();
    const ana = (await screen.findByText("Ana Rematriculada")).closest("tr")!;
    expect(within(ana).getByText("2027")).toBeInTheDocument();
    expect(within(screen.getByText("Beto Pendente").closest("tr")!).getByText("2026")).toBeInTheDocument();
  });

  it("leva à importação de fichas, que não fica mais no menu", async () => {
    renderPage();
    expect(screen.getByRole("link", { name: "Importar" })).toHaveAttribute("href", "/alunos/importar");
  });

  it("separa quem já está em 2027 de quem ainda está em 2026", async () => {
    renderPage();
    await screen.findByText("Ana Rematriculada");
    fireEvent.click(screen.getByRole("checkbox", { name: "2027" }));
    expect(screen.getByText("Ana Rematriculada")).toBeInTheDocument();
    expect(screen.queryByText("Beto Pendente")).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "2027" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "2026" }));
    expect(screen.getByText("Beto Pendente")).toBeInTheDocument();
    expect(screen.queryByText("Ana Rematriculada")).toBeNull();
  });

  it("'Limpar filtros' também limpa o ano", async () => {
    renderPage();
    await screen.findByText("Ana Rematriculada");
    fireEvent.click(screen.getByRole("checkbox", { name: "2027" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("Beto Pendente")).toBeInTheDocument();
  });

  it("mantém o ano escolhido ao sair e voltar para a tela", async () => {
    const { unmount } = renderPage();
    await screen.findByText("Ana Rematriculada");
    fireEvent.click(screen.getByRole("checkbox", { name: "2027" }));
    unmount();
    renderPage();
    await screen.findByText("Ana Rematriculada");
    expect(screen.queryByText("Beto Pendente")).toBeNull();
  });
});
