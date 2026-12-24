import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: async () => ({ error: null }),
    },
  },
}));

it("sair apaga o que a conta anterior carregou", async () => {
  const client = new QueryClient();
  client.setQueryData(["matriculas", "all"], ["aluno de outra turma"]);
  const Sair = () => { const { signOut } = useAuth(); return <button onClick={() => signOut()}>Sair</button>; };
  render(<QueryClientProvider client={client}><AuthProvider><Sair /></AuthProvider></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  await waitFor(() => expect(client.getQueryData(["matriculas", "all"])).toBeUndefined());
});
