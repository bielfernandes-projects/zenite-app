import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ImportStudents from "@/pages/ImportStudents";

const { createAluno, createMatricula } = vi.hoisted(() => ({
  createAluno: vi.fn().mockResolvedValue({ id: "aluno-1" }),
  createMatricula: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/lib/api", () => ({
  alunosApi: { create: createAluno },
  matriculasApi: { create: createMatricula },
}));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ImportStudents />
    </QueryClientProvider>
  );

describe("ImportStudents", () => {
  it("abre a tela de importação sem quebrar", () => {
    renderPage();
    expect(screen.getByText("Importar Alunos")).toBeInTheDocument();
    expect(screen.getByText(/Arraste fichas .docx aqui/)).toBeInTheDocument();
  });

  it("lê uma ficha .docx e importa o aluno", async () => {
    const { container } = renderPage();
    const bytes = readFileSync("arquivos-modelo/FICHA-ALUNO-HEITHOR-NEGREIROS-FONTENELE.docx");
    const file = new File([new Uint8Array(bytes)], "ficha.docx");
    // jsdom não implementa Blob.arrayBuffer
    file.arrayBuffer = async () => new Uint8Array(bytes).buffer;

    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    fireEvent.click(await screen.findByRole("button", { name: /Importar 1 aluno/ }));

    await waitFor(() => expect(screen.getByText("Importação concluída!")).toBeInTheDocument());
    expect(createAluno).toHaveBeenCalledTimes(1);
    expect(createAluno.mock.calls[0][0].nome).toMatch(/heithor/i);
    expect(createAluno.mock.calls[0][0]).toMatchObject({ serie: "1º Ano", turno: "Manhã" });
    expect(createMatricula).toHaveBeenCalledTimes(1);
    expect(createMatricula.mock.calls[0][0]).toMatchObject({ serie: "1º Ano", turno: "Manhã" });
  });
});
