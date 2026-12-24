import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import StudentProfile from "@/pages/StudentProfile";

vi.hoisted(() => { process.env.TZ = "America/Fortaleza"; });
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "funcionario", user: { id: "u" } }) }));
vi.mock("@/lib/api", async (original) => {
  const matriculas = [{ id: "m1", aluno_id: "a1", ano_letivo: 2026, serie: "2º Ano", turno: "Manhã", status: "Ativo", data_matricula: "2026-01-05", created_at: "" }];
  const aluno = { id: "a1", nome: "Ana", serie: "2º Ano", turno: "Manhã", datanascimento: "2018-05-03", datanascimentoresponsavelfin: "1990-03-01", matriculas };
  return {
    ...(await original<typeof import("@/lib/api")>()),
    alunosApi: { get: async () => aluno },
    matriculasApi: { list: async () => matriculas },
  };
});

const abrir = () => render(
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={["/alunos/a1"]}>
      <Routes><Route path="/alunos/:id" element={<StudentProfile />} /></Routes>
    </MemoryRouter>
  </QueryClientProvider>,
);

it("mostra as datas como foram cadastradas, sem voltar um dia pelo fuso", async () => {
  abrir();
  expect(await screen.findByText("03/05/2018")).toBeInTheDocument();
  expect(screen.getByText("Nascimento: 01/03/1990")).toBeInTheDocument();
});

it("data da matrícula no histórico também", async () => {
  abrir();
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /Histórico/ }));
  expect(await screen.findByText("05/01/2026")).toBeInTheDocument();
});
