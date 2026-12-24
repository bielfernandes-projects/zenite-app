import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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
  render(<MemoryRouter><Login /></MemoryRouter>);
});

it("cria a conta e explica os próximos passos", async () => {
  abrirCadastro();
  enviar();
  expect(await screen.findByRole("status")).toHaveTextContent(/ana@escola.com.*Direção precisa liberar/);
  expect(m.signUp).toHaveBeenCalledWith("ana@escola.com", "segredo1", "Ana Lima");
  expect(m.signIn).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Já tenho conta: entrar" }));
  expect(screen.getByRole("button", { name: "Entrar" })).toBeInTheDocument();
});

it("se o e-mail não puder ser enviado, avisa e mantém o que foi digitado", async () => {
  m.signUp.mockResolvedValue({ error: { code: "email_address_not_authorized" } });
  abrirCadastro();
  enviar();
  await waitFor(() => expect(m.erro).toHaveBeenCalledWith(expect.stringMatching(/ainda não está disponível/)));
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByLabelText("Email")).toHaveValue("ana@escola.com");
});

it("quem ainda não confirmou o e-mail não vê 'senha incorreta'", async () => {
  m.signIn.mockResolvedValue({ error: { code: "email_not_confirmed" } });
  preencher("Email", "ana@escola.com");
  preencher("Senha", "segredo1");
  enviar();
  await waitFor(() => expect(m.erro).toHaveBeenCalledWith(expect.stringMatching(/Confirme seu e-mail/)));
});
