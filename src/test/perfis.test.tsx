import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ProtectedRoute } from "@/components/ProtectedRoute";

const auth = vi.hoisted(() => ({ user: { id: "u" }, role: "funcionario", loading: false }));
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
