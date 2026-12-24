import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";

const auth = vi.hoisted(() => ({ user: { id: "u", email: "nova@escola.com" }, role: "funcionario", loading: false, signOut: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

const abrir = () => render(<MemoryRouter><ProtectedRoute roles={["admin"]}><p>conteúdo do financeiro</p></ProtectedRoute></MemoryRouter>);

it("funcionário que abre o endereço direto é barrado, com os nomes dos perfis", () => {
  auth.role = "funcionario";
  abrir();
  expect(screen.queryByText("conteúdo do financeiro")).toBeNull();
  expect(screen.getByText(/só para Direção\. Seu perfil atual é Funcionário/)).toBeInTheDocument();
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
