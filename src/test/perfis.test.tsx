import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";

const auth = vi.hoisted(() => ({ user: { id: "u", email: "nova@escola.com" }, role: "funcionario" as string | null, loading: false, signOut: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth, AuthProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => children }));
for (const pagina of ["Dashboard", "Students", "StudentProfile", "Boletim", "BoletimConfig", "Documents", "ImportStudents", "Profile", "Mensalidades", "Products", "Sales", "AdminUsers"]) {
  vi.doMock(`@/pages/${pagina}`, () => ({ default: () => `página ${pagina}` }));
}

const abrir = () => render(<MemoryRouter><ProtectedRoute roles={["admin"]}><p>conteúdo do financeiro</p></ProtectedRoute></MemoryRouter>);

it("Secretaria que abre o endereço direto é barrado, com os nomes dos perfis", () => {
  auth.role = "funcionario";
  abrir();
  expect(screen.queryByText("conteúdo do financeiro")).toBeNull();
  expect(screen.getByText(/só para Direção\. Seu perfil atual é Secretaria/)).toBeInTheDocument();
});

it("Direção entra", () => {
  auth.role = "admin";
  abrir();
  expect(screen.getByText("conteúdo do financeiro")).toBeInTheDocument();
});

it("conta nova só vê o aviso de espera, em qualquer página", () => {
  auth.role = "pendente";
  render(<MemoryRouter><ProtectedRoute><p>lista de alunos</p></ProtectedRoute></MemoryRouter>);
  expect(screen.queryByText("lista de alunos")).toBeNull();
  expect(screen.getByText(/nova@escola.com/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  expect(auth.signOut).toHaveBeenCalled();
});

it.each([
  ["/", true], ["/boletim", true], ["/perfil", true],
  ["/alunos", false], ["/alunos/1", false], ["/alunos/importar", false], ["/boletim/configuracao", false], ["/documentos", false],
  ["/financeiro/mensalidades", false], ["/financeiro/vendas", false], ["/financeiro/produtos", false], ["/admin/usuarios", false],
])("professor(a) em %s: entra = %s", async (endereco, entra) => {
  auth.role = "professor";
  window.history.pushState({}, "", endereco);
  const { default: App } = await import("@/App");
  render(<App />);
  expect(!!screen.queryByText(/^página /)).toBe(entra);
  expect(!!screen.queryByText("Acesso negado")).toBe(!entra);
});

const ROTAS = ["/", "/alunos", "/alunos/1", "/alunos/importar", "/boletim", "/boletim/configuracao", "/documentos", "/perfil", "/financeiro/mensalidades", "/financeiro/vendas", "/financeiro/produtos", "/admin/usuarios"];
it.each(ROTAS.flatMap((rota) => [[rota, "pendente", "Conta aguardando liberação"], [rota, null, "Não foi possível confirmar o seu acesso"]] as const))(
  "endereço direto %s com perfil %s não abre página nenhuma", async (endereco, role, aviso) => {
    auth.role = role;
    window.history.pushState({}, "", endereco);
    const { default: App } = await import("@/App");
    render(<App />);
    expect(screen.queryByText(/^página /)).toBeNull();
    expect(screen.getByText(aviso)).toBeInTheDocument();
  });
