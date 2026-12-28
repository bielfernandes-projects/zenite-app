import { beforeEach, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

const m = vi.hoisted(() => ({ perfil: vi.fn(), avisar: (_e: string, _s: unknown): Promise<void> => Promise.resolve() }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: (_c: string, id: string) => ({ maybeSingle: () => m.perfil(id) }) }) }),
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "a" } } } }),
      onAuthStateChange: (f: typeof m.avisar) => { m.avisar = f; return { data: { subscription: { unsubscribe: () => {} } } }; },
    },
  },
}));
const Ver = () => { const { role, loading } = useAuth(); return <p>{loading ? "carregando" : `perfil ${role}`}</p>; };
const abrir = () => render(<QueryClientProvider client={new QueryClient()}><AuthProvider><Ver /></AuthProvider></QueryClientProvider>);
beforeEach(() => m.perfil.mockReset());

it("conta sem perfil no banco é tratada como pendente", async () => {
  m.perfil.mockResolvedValue({ data: null, error: null });
  abrir();
  expect(await screen.findByText("perfil pendente")).toBeInTheDocument();
});

it("falha ao consultar não libera nada", async () => {
  m.perfil.mockResolvedValue({ data: null, error: { message: "rede" } });
  abrir();
  expect(await screen.findByText("perfil null")).toBeInTheDocument();
});

it("ao trocar de conta, o perfil anterior não vale enquanto o novo carrega; oscilação na mesma conta não derruba", async () => {
  m.perfil.mockResolvedValue({ data: { role: "admin" }, error: null });
  abrir();
  await screen.findByText("perfil admin");
  m.perfil.mockResolvedValue({ data: null, error: { message: "rede" } });
  await act(() => m.avisar("TOKEN_REFRESHED", { user: { id: "a" } }));
  expect(screen.getByText("perfil admin")).toBeInTheDocument();

  let responder!: (r: unknown) => void;
  m.perfil.mockReturnValue(new Promise((r) => { responder = r; }));
  let fim!: Promise<void>;
  await act(async () => { fim = m.avisar("SIGNED_IN", { user: { id: "b" } }); });
  expect(screen.getByText("carregando")).toBeInTheDocument();
  await act(async () => { responder({ data: { role: "professor" }, error: null }); await fim; });
  expect(screen.getByText("perfil professor")).toBeInTheDocument();
});
