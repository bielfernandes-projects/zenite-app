import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "admin", user: null, signOut: vi.fn() }) }));

const largura = window.innerWidth;
beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><AppLayout>conteúdo</AppLayout></MemoryRouter></QueryClientProvider>);
});
afterEach(() => { Object.defineProperty(window, "innerWidth", { value: largura, configurable: true }); });

it("no celular, o botão abre o menu e escolher uma página o fecha", async () => {
  expect(screen.queryByRole("link", { name: "Mensalidades" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
  for (const nome of ["Alunos", "Boletim", "Mensalidades", "Usuários"]) expect(await screen.findByRole("link", { name: nome })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("link", { name: "Mensalidades" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("navigation")).toHaveTextContent("Mensalidades");
});
