import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StudentForm } from "@/components/StudentForm";
import type { Aluno } from "@/lib/api";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ alunosApi: { get }, matriculasApi: {} }));

// A lista de alunos traz só parte dos campos
const daLista = { id: "a1", nome: "Aluno Teste", serie: "1º Ano", turno: "Manhã" } as Aluno;

const renderForm = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <StudentForm open onOpenChange={() => {}} student={daLista} onSave={() => {}} />
    </QueryClientProvider>
  );

describe("StudentForm (edição)", () => {
  beforeEach(() => { get.mockReset(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("preenche o endereço ao completar o CEP, sem mexer no número", async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ logradouro: "Travessa São Vicente", bairro: "Papicu", localidade: "Fortaleza", uf: "CE" }),
    });
    vi.stubGlobal("fetch", fetch);
    get.mockResolvedValue({ ...daLista, numero: "36" });
    renderForm();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Contato" }), { button: 0 });
    const cep = await screen.findByLabelText("CEP *");
    fireEvent.change(cep, { target: { value: "60175-10" } });
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(cep, { target: { value: "60175-100" } });
    await waitFor(() => expect(screen.getByLabelText("Logradouro *")).toHaveValue("Travessa São Vicente"));
    expect(screen.getByLabelText("Bairro *")).toHaveValue("Papicu");
    expect(screen.getByLabelText("Cidade *")).toHaveValue("Fortaleza");
    expect(screen.getByLabelText("Estado *")).toHaveValue("CE");
    expect(screen.getByLabelText("Número *")).toHaveValue("36");
  });

  it("mostra os dados completos do aluno ao editar pela lista", async () => {
    get.mockResolvedValue({ ...daLista, datanascimento: "2019-05-31", naturalidade: "FORTALEZA-CE", datadamatricula: "2025-11-19" });
    renderForm();
    await waitFor(() => expect(screen.getByLabelText("Data de Nascimento *")).toHaveValue("2019-05-31"));
    expect(screen.getByLabelText("Naturalidade")).toHaveValue("FORTALEZA-CE");
    expect(get).toHaveBeenCalledWith("a1");
    expect(screen.getAllByRole("combobox")[0]).toHaveTextContent("1º Ano");
  });

  it("não permite salvar um formulário incompleto se o carregamento falhar", async () => {
    get.mockImplementation(async () => { throw new Error("rede"); });
    renderForm();
    expect(await screen.findByText(/Não foi possível carregar os dados do aluno/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar" })).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
