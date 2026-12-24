import { beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Boletim from "@/pages/Boletim";
import type { CampoDaNota, Nota } from "@/lib/boletim";
import { CURRENT_YEAR } from "@/lib/constants";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const auth = vi.hoisted(() => ({ role: "funcionario" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lib/api", () => ({ logOperacao: vi.fn() }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const banco = vi.hoisted(() => ({ notas: [] as unknown[], matricula: {} as Record<string, unknown>, falhar: false }));
const api = vi.hoisted(() => ({ salvarNota: vi.fn(), fechar: vi.fn() }));
vi.mock("@/lib/boletimApi", async (original) => {
  const real = await original<typeof import("@/lib/boletimApi")>();
  return {
    ...real,
    boletimApi: {
      regras: async () => ({
        media: 7, bimestres: 1, avaliacoes: [{ id: "p", nome: "Parcial" }, { id: "b", nome: "Bimestral" }],
        disciplinas: [{ id: "mat", nome: "Matemática", series: ["1º Ano"] }],
      }),
      matriculas: async () => [{ ...banco.matricula }],
      notas: async () => [...banco.notas],
      notasDoAno: async () => new Map([["m1", [...banco.notas]]]),
      ...api,
    },
  };
});

const campo = (nome: string) => screen.getByLabelText(`Matemática, ${nome}`) as HTMLInputElement;
const digitar = (nome: string, texto: string) => {
  fireEvent.change(campo(nome), { target: { value: texto } });
  fireEvent.blur(campo(nome));
};
const botao = (name: string) => screen.getByRole("button", { name });

const abrir = async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Boletim /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("link", { name: "Ana Lima" }));
  await screen.findByLabelText("Matemática, 1º bimestre, Parcial");
};

beforeEach(async () => {
  auth.role = "funcionario";
  Element.prototype.scrollIntoView = () => {};
  banco.notas = [];
  banco.falhar = false;
  banco.matricula = { id: "m1", aluno_id: "a1", ano_letivo: CURRENT_YEAR, serie: "1º Ano", turno: "Manhã", status: "Ativo", resultado: null, alunos: { nome: "Ana Lima" } };
  api.salvarNota.mockReset().mockImplementation(async (_: string, c: CampoDaNota, valor: number | null) => {
    if (banco.falhar) throw new Error("rede");
    if (valor !== null) banco.notas.push({ ...c, valor } as Nota);
  });
  api.fechar.mockReset().mockImplementation(async (_: string, d: string) => { banco.matricula.resultado = d; });
  await abrir();
});

it("calcula, abre a recuperação e libera o resultado só no fim", async () => {
  expect(screen.getByText("Em andamento")).toBeInTheDocument();
  expect(botao("Aprovado")).toBeDisabled();
  expect(botao("Transferido")).toBeEnabled();

  digitar("1º bimestre, Parcial", "5");
  digitar("1º bimestre, Bimestral", "65");
  await waitFor(() => expect(campo("Recuperação")).toBeInTheDocument());
  expect(screen.getByText("5,75")).toBeInTheDocument(); // bimestre, sem arredondar
  expect(screen.getByText("6,0")).toBeInTheDocument(); // final, arredondada
  expect(botao("Aprovado")).toBeDisabled();

  digitar("Recuperação", "7");
  await waitFor(() => expect(botao("Aprovado")).toBeEnabled());
  expect(screen.queryByLabelText("Matemática, Re-recuperação")).toBeNull();

  fireEvent.click(botao("Aprovado"));
  await waitFor(() => expect(botao("Confirmar")).toBeEnabled());
  fireEvent.click(botao("Confirmar"));
  expect(await screen.findByRole("button", { name: "Reabrir boletim" })).toBeInTheDocument();
  expect(api.fechar).toHaveBeenCalledWith("m1", "Aprovado");
  expect(campo("1º bimestre, Parcial")).toBeDisabled();
});

it("recusa nota inválida sem salvar", () => {
  digitar("1º bimestre, Parcial", "10,5");
  expect(campo("1º bimestre, Parcial")).toHaveAttribute("aria-invalid", "true");
  expect(api.salvarNota).not.toHaveBeenCalled();
});

it("se falhar ao salvar, mantém o que foi digitado e deixa tentar de novo", async () => {
  banco.falhar = true;
  digitar("1º bimestre, Parcial", "8");
  await waitFor(() => expect(campo("1º bimestre, Parcial")).toHaveAttribute("aria-invalid", "true"));
  expect(campo("1º bimestre, Parcial").value).toBe("8,0");

  banco.falhar = false;
  fireEvent.blur(campo("1º bimestre, Parcial"));
  await waitFor(() => expect(campo("1º bimestre, Parcial")).toHaveAttribute("aria-invalid", "false"));
  expect(banco.notas).toHaveLength(1);
});

it("a lista inicial mostra a turma e reflete as notas lançadas", async () => {
  digitar("1º bimestre, Parcial", "5");
  digitar("1º bimestre, Bimestral", "5");
  await waitFor(() => expect(banco.notas).toHaveLength(2));
  fireEvent.click(screen.getByRole("link", { name: "Todos os alunos" }));
  expect(await screen.findByText("1º Ano · Manhã")).toBeInTheDocument();
  const linha = (await screen.findByRole("link", { name: "Ana Lima" })).closest("tr")!;
  await waitFor(() => expect(linha).toHaveTextContent("Ana Lima5,00Matemática sem nota–5,0Recuperação"));
});

it("professor(a) lança notas, mas não configura, fecha nem reabre", async () => {
  cleanup();
  auth.role = "professor";
  await abrir();
  digitar("1º bimestre, Parcial", "8");
  digitar("1º bimestre, Bimestral", "9");
  await waitFor(() => expect(api.salvarNota).toHaveBeenCalledTimes(2));
  expect(await screen.findByText(/registrado pela Secretaria ou pela Direção/)).toBeInTheDocument();
  expect(botao("Imprimir boletim")).toBeInTheDocument();
  for (const nome of ["Aprovado", "Reprovado", "Transferido"]) expect(screen.queryByRole("button", { name: nome })).toBeNull();
  expect(screen.queryByRole("link", { name: /Matérias, provas e média/ })).toBeNull();

  cleanup();
  banco.matricula.resultado = "Aprovado";
  await abrir();
  expect(campo("1º bimestre, Parcial")).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Reabrir boletim" })).toBeNull();
});
