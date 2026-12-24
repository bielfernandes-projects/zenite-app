import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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
      <MemoryRouter><ImportStudents /></MemoryRouter>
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

  describe("endereço pelo CEP", () => {
    beforeEach(() => { createAluno.mockClear(); });
    afterEach(() => { vi.unstubAllGlobals(); });

    const importar = async () => {
      const zip = await JSZip.loadAsync(readFileSync("arquivos-modelo/FICHA-ALUNO-HEITHOR-NEGREIROS-FONTENELE.docx"));
      const xml = await zip.file("word/document.xml")!.async("text");
      zip.file("word/document.xml", xml.split("Av./Rua: ").join("Av./Rua: Tv. da Ficha, 36").split("60.</w:t>").join("60.175-100</w:t>"));
      const bytes = await zip.generateAsync({ type: "arraybuffer" });
      const file = new File([bytes], "ficha.docx");
      file.arrayBuffer = async () => bytes;
      const { container } = renderPage();
      fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
      fireEvent.click(await screen.findByRole("button", { name: /Importar 1 aluno/ }));
      await waitFor(() => expect(createAluno).toHaveBeenCalledTimes(1));
      return createAluno.mock.calls[0][0];
    };

    it("completa só o que falta na ficha", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ logradouro: "Outra Rua", bairro: "Papicu", localidade: "Fortaleza", uf: "CE" }),
      }));
      expect(await importar()).toMatchObject({
        logradouro: "Tv. da Ficha", numero: "36", bairro: "Papicu", cidadetelefone: "Fortaleza", estadotelefone: "CE", cep: "60175-100",
      });
    });

    it("importa mesmo se a busca do CEP falhar", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("sem internet")));
      expect(await importar()).toMatchObject({ logradouro: "Tv. da Ficha", numero: "36" });
    });
  });
});
