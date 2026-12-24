import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StudentForm } from "@/components/StudentForm";
import type { Aluno } from "@/lib/api";

const { get, updateAluno, createMatricula, updateMatricula } = vi.hoisted(() => ({
  get: vi.fn(),
  updateAluno: vi.fn(),
  createMatricula: vi.fn(),
  updateMatricula: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  alunosApi: { get, update: updateAluno },
  matriculasApi: { create: createMatricula, update: updateMatricula },
}));
const auth = vi.hoisted(() => ({ role: "funcionario" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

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

  describe("série e matrícula", () => {
    const matricula = { id: "m1", aluno_id: "a1", ano_letivo: 2026, serie: "1º Ano", turno: "Manhã", status: "Ativo" };
    const completo = {
      ...daLista, ano_letivo: 2026, genero: "Masculino", status: "Ativo", datanascimento: "2019-05-31",
      datadamatricula: "2025-11-19", responsavelfinanceiro: "Maria", cpfrespfin: "111.222.333-44", rgrespfin: "2007001234567 SSP-CE",
      logradouro: "Rua A", numero: "1", bairro: "Papicu", cep: "60175-100", cidadetelefone: "Fortaleza", estadotelefone: "CE",
      telefone1: "(85) 98888-7777", nometelefone1: "Maria", matriculas: [matricula],
    };

    beforeEach(() => {
      for (const f of [updateAluno, createMatricula, updateMatricula]) { f.mockReset(); f.mockResolvedValue({}); }
      Element.prototype.scrollIntoView = () => {};
      Element.prototype.hasPointerCapture = () => false;
    });

    const escolherSerie = async (serie: string) => {
      fireEvent.keyDown(screen.getAllByRole("combobox")[0], { key: "Enter" });
      fireEvent.keyDown(await screen.findByRole("option", { name: serie }), { key: "Enter" });
    };
    const salvar = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
      await waitFor(() => expect(updateAluno).toHaveBeenCalledTimes(1));
    };

    it("mostra a série da matrícula atual, a mesma da lista", async () => {
      get.mockResolvedValue({ ...completo, serie: "5º Ano", ano_letivo: 2030 });
      renderForm();
      expect(await screen.findByLabelText("Ano Letivo")).toHaveValue(2026);
      expect(screen.getAllByRole("combobox")[0]).toHaveTextContent("1º Ano");
    });

    it("corrige a matrícula do mesmo ano quando só a série muda", async () => {
      get.mockResolvedValue(completo);
      renderForm();
      await screen.findByLabelText("Ano Letivo");
      await escolherSerie("2º Ano");
      await salvar();
      await waitFor(() => expect(updateMatricula).toHaveBeenCalledWith("m1", { serie: "2º Ano", turno: "Manhã" }));
      expect(createMatricula).not.toHaveBeenCalled();
    });

    it("cria a matrícula do novo ano e mantém a anterior", async () => {
      get.mockResolvedValue(completo);
      renderForm();
      fireEvent.change(await screen.findByLabelText("Ano Letivo"), { target: { value: "2027" } });
      await escolherSerie("2º Ano");
      await salvar();
      await waitFor(() => expect(createMatricula).toHaveBeenCalledTimes(1));
      expect(createMatricula.mock.calls[0][0]).toMatchObject({ aluno_id: "a1", ano_letivo: 2027, serie: "2º Ano", turno: "Manhã", status: "Ativo" });
      expect(createMatricula.mock.calls[0][0].data_matricula).not.toBe("2025-11-19");
      expect(updateMatricula).not.toHaveBeenCalled();
    });

    it.each([null, ""])("salva sem o RG do responsável (%j)", async (rgrespfin) => {
      get.mockResolvedValue({ ...completo, rgrespfin });
      renderForm();
      fireEvent.change(await screen.findByLabelText("Naturalidade"), { target: { value: "Fortaleza" } });
      await salvar();
    });

    const escolherStatus = async (status: string) => {
      fireEvent.keyDown(screen.getAllByRole("combobox")[3], { key: "Enter" });
      fireEvent.keyDown(await screen.findByRole("option", { name: status }), { key: "Enter" });
    };

    it("ao marcar desistente, exige a data e encerra a matrícula", async () => {
      get.mockResolvedValue(completo);
      renderForm();
      await screen.findByLabelText("Ano Letivo");
      expect(screen.queryByLabelText("Data da desistência *")).toBeNull();
      await escolherStatus("Desistente");
      const campo = await screen.findByLabelText("Data da desistência *");
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
      expect(await screen.findByText("Informe a data da saída")).toBeInTheDocument();
      expect(updateAluno).not.toHaveBeenCalled();
      fireEvent.change(campo, { target: { value: "2026-01-05" } });
      await salvar();
      await waitFor(() => expect(updateMatricula).toHaveBeenCalledWith("m1", { status: "Desistente", data_saida: "2026-01-05" }));
      expect(updateAluno.mock.calls[0][1]).toMatchObject({ status: "Desistente" });
      expect(updateAluno.mock.calls[0][1]).not.toHaveProperty("data_saida");
    });

    it("quem desiste com o próximo ano já matriculado encerra os dois", async () => {
      get.mockResolvedValue({ ...completo, matriculas: [matricula, { ...matricula, id: "m2", ano_letivo: 2027 }] });
      renderForm();
      await screen.findByLabelText("Ano Letivo");
      await escolherStatus("Desistente");
      fireEvent.change(await screen.findByLabelText("Data da desistência *"), { target: { value: "2026-08-03" } });
      await salvar();
      await waitFor(() => expect(updateMatricula).toHaveBeenCalledTimes(2));
      expect(updateMatricula).toHaveBeenCalledWith("m2", { status: "Desistente", data_saida: "2026-08-03" });
      expect(updateMatricula).toHaveBeenCalledWith("m1", { data_saida: "2026-08-03" });
    });

    it("voltar para ativo reabre a matrícula", async () => {
      get.mockResolvedValue({ ...completo, status: "Desistente", matriculas: [{ ...matricula, status: "Desistente", data_saida: "2026-01-05" }] });
      renderForm();
      expect(await screen.findByLabelText("Data da desistência *")).toHaveValue("2026-01-05");
      await escolherStatus("Ativo");
      await salvar();
      await waitFor(() => expect(updateMatricula).toHaveBeenCalledWith("m1", { status: "Ativo", data_saida: null }));
    });

    it("não mexe na matrícula quando outros campos mudam", async () => {
      get.mockResolvedValue(completo);
      renderForm();
      fireEvent.change(await screen.findByLabelText("Naturalidade"), { target: { value: "Fortaleza" } });
      await salvar();
      expect(createMatricula).not.toHaveBeenCalled();
      expect(updateMatricula).not.toHaveBeenCalled();
    });
  });
});

describe("StudentForm: valores financeiros", () => {
  const completo = {
    ...daLista, genero: "Feminino", datanascimento: "2019-05-01", responsavelfinanceiro: "Maria", telefone1: "(85) 99999-0000",
    cep: "60191-156", logradouro: "Rua A", numero: "1", bairro: "Papicu", cidadetelefone: "Fortaleza", estadotelefone: "CE",
    cpfrespfin: "111.444.777-35", nometelefone1: "Maria", datadamatricula: "2026-01-06", valormensalidade: 490, datadovencimento: 5, matriculas: [],
  };
  beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
  beforeEach(() => { updateAluno.mockReset().mockResolvedValue(completo); get.mockReset().mockResolvedValue(completo); });
  afterEach(() => { auth.role = "funcionario"; });

  it("ficam escondidos para funcionário, sem se perder ao salvar", async () => {
    renderForm();
    await screen.findByDisplayValue("Aluno Teste");
    expect(screen.queryByLabelText("Mensalidade (R$)")).toBeNull();
    expect(screen.queryByLabelText("Dia Vencimento")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /salvar|atualizar/i }));
    await waitFor(() => expect(updateAluno).toHaveBeenCalled());
    expect(updateAluno.mock.calls[0][1]).toMatchObject({ valormensalidade: 490, datadovencimento: 5 });
  });

  it("aparecem para admin", async () => {
    auth.role = "admin";
    renderForm();
    expect(await screen.findByLabelText("Mensalidade (R$)")).toBeInTheDocument();
  });

  it("admin marca bolsista integral; funcionário não vê a opção", async () => {
    auth.role = "admin";
    const { unmount } = renderForm();
    fireEvent.click(await screen.findByLabelText("Bolsista integral"));
    expect(screen.getByLabelText("Mensalidade (R$)")).toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(updateAluno).toHaveBeenCalled());
    expect(updateAluno.mock.calls[0][1]).toMatchObject({ bolsista_integral: true, valormensalidade: 490 });
    unmount();
    auth.role = "funcionario";
    renderForm();
    await screen.findByDisplayValue("Aluno Teste");
    expect(screen.queryByLabelText("Bolsista integral")).toBeNull();
  });
});
