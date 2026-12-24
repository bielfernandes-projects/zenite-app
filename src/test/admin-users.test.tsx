import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const { rpc, eq, update } = vi.hoisted(() => {
  const eq = vi.fn(async () => ({ error: null }));
  return { eq, update: vi.fn(() => ({ eq })), rpc: vi.fn() };
});
vi.mock("@/lib/supabase", () => ({ supabase: { rpc, from: () => ({ update }) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "d" } }) }));
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

it("a Direção vê quem está aguardando, com o e-mail, e define o perfil", async () => {
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  rpc.mockResolvedValue({ error: null, data: [
    { id: "n", display_name: "Nova", role: "pendente", email: "nova@escola.com", email_confirmado: false },
    { id: "d", display_name: "Diretora", role: "admin", email: "dir@escola.com", email_confirmado: true },
  ] });
  render(<QueryClientProvider client={new QueryClient()}><AdminUsers /></QueryClientProvider>);

  expect(await screen.findByText(/nova@escola.com \(e-mail não confirmado\)/)).toBeInTheDocument();
  const seletor = screen.getByRole("combobox", { name: "Perfil de nova@escola.com" });
  expect(seletor).toHaveTextContent("Definir perfil");
  fireEvent.keyDown(seletor, { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: "Funcionário" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
  await waitFor(() => expect(eq).toHaveBeenCalledWith("id", "n"));
  expect(update.mock.calls[0]).toMatchObject([{ role: "funcionario" }]);
});
