import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "d" } }) }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const usuarios = [
  { id: "n", display_name: "Nova", role: "pendente", email: "nova@escola.com", turmas: [] },
  { id: "p", display_name: "Paula", role: "professor", email: "paula@escola.com", turmas: [{ serie: "3º Ano", turno: "Tarde" }, { serie: "2º Ano", turno: "Manhã" }] },
  { id: "d", display_name: "Diretora", role: "admin", email: "dir@escola.com", turmas: [] },
];
const definiu = () => rpc.mock.calls.filter(([nome]) => nome === "definir_perfil").map(([, dados]) => dados);
const escolher = async (perfil: string) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Perfil de nova@escola.com" }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: perfil }), { key: "Enter" });
  return screen.findByRole("button", { name: "Confirmar" });
};

beforeEach(async () => {
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  rpc.mockReset().mockImplementation(async (nome: string) => ({ error: null, data: nome === "listar_usuarios" ? usuarios : null }));
  render(<QueryClientProvider client={new QueryClient()}><AdminUsers /></QueryClientProvider>);
  await screen.findByText("nova@escola.com");
});

it("a Direção vê quem está aguardando, com o e-mail, e define o perfil", async () => {
  expect(screen.getByRole("combobox", { name: "Perfil de nova@escola.com" })).toHaveTextContent("Definir perfil");
  fireEvent.click(await escolher("Secretaria"));
  await waitFor(() => expect(definiu()).toEqual([{ p_usuario: "n", p_role: "funcionario", p_turmas: [] }]));
});

it("Professor(a) exige pelo menos uma turma, por série e turno", async () => {
  const confirmar = await escolher("Professor(a)");
  expect(confirmar).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "2º Ano · Manhã" }));
  fireEvent.click(confirmar);
  await waitFor(() => expect(definiu()).toEqual([{ p_usuario: "n", p_role: "professor", p_turmas: [{ serie: "2º Ano", turno: "Manhã" }] }]));
});

it("mostra as turmas de quem já é professor(a) e permite trocar", async () => {
  expect(screen.getByText("2º Ano · Manhã, 3º Ano · Tarde")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Editar turmas de paula@escola.com" }));
  const antiga = await screen.findByRole("checkbox", { name: "2º Ano · Manhã" });
  expect(antiga).toBeChecked();
  fireEvent.click(antiga);
  fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(definiu()).toEqual([{ p_usuario: "p", p_role: "professor", p_turmas: [{ serie: "3º Ano", turno: "Tarde" }] }]));
});

it("a Direção pode tirar o acesso, mas não de quem já está aguardando", async () => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Perfil de nova@escola.com" }), { key: "Enter" });
  await screen.findByRole("option", { name: "Secretaria" });
  expect(screen.queryByRole("option", { name: "Tirar o acesso" })).toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  fireEvent.keyDown(await screen.findByRole("combobox", { name: "Perfil de paula@escola.com" }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: "Tirar o acesso" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(definiu()).toEqual([{ p_usuario: "p", p_role: "pendente", p_turmas: [] }]));
});
