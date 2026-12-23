import { expect, it, vi } from "vitest";
import { gerarFichaAlunoPDF, Aluno } from "@/lib/api";

vi.mock("@/lib/supabase", () => ({ supabase: { rpc: async () => ({ error: null }) } }));

it("a ficha do aluno usa o cabeçalho atual da escola", async () => {
  const blob = await gerarFichaAlunoPDF({ id: "1", nome: "Lia Torres Campos", serie: "2º Ano", turno: "Manhã" } as Aluno, []);
  const pdf = await new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.readAsBinaryString(blob);
  });
  expect(pdf).toContain("INSTITUTO INFANTIL TIA NEUMA");
  expect(pdf).toContain("WhatsApp");
  expect(pdf).toContain("CNPJ: 05.813.399/0001-43");
  expect(pdf).not.toContain("3212.1112");
  expect(pdf).not.toContain("Ensino Fundamental I");
});
