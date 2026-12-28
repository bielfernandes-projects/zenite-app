import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Login from "@/pages/Login";

const m = vi.hoisted(() => ({ signIn: vi.fn(), signUp: vi.fn(), erro: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signIn: m.signIn, signUp: m.signUp }) }));
vi.mock("sonner", () => ({ toast: { error: m.erro } }));

const preencher = (rotulo: string, value: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });
const enviar = () => fireEvent.submit(screen.getByLabelText("Email").closest("form")!);
const abrirCadastro = () => {
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  preencher("Nome completo", " Ana Lima ");
  preencher("Email", "ana@escola.com");
  preencher("Senha", "segredo1");
};

beforeEach(() => {
  m.signIn.mockReset().mockResolvedValue({ error: null });
  m.signUp.mockReset().mockResolvedValue({ error: null });
  m.erro.mockReset();
  render(<MemoryRouter initialEntries={["/login"]}><Routes><Route path="/login" element={<Login />} /><Route path="/" element="dentro do sistema" /></Routes></MemoryRouter>);
});

it("cria a conta e entra direto, sem pedir confirmação de e-mail", async () => {
  abrirCadastro();
  enviar();
  expect(await screen.findByText("dentro do sistema")).toBeInTheDocument();
  expect(m.signUp).toHaveBeenCalledWith("ana@escola.com", "segredo1", "Ana Lima");
  expect(m.signIn).not.toHaveBeenCalled();
});

it("se a conta não puder ser criada, avisa e mantém o que foi digitado", async () => {
  m.signUp.mockResolvedValue({ error: { code: "user_already_exists" } });
  abrirCadastro();
  enviar();
  await waitFor(() => expect(m.erro).toHaveBeenCalledWith(expect.stringMatching(/Se você já tem conta/)));
  expect(screen.getByLabelText("Email")).toHaveValue("ana@escola.com");
});
