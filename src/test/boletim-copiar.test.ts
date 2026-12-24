import { expect, it, vi } from "vitest";
import { anosDoBoletim, oQueCopiar, RegrasDoAno } from "@/lib/boletimApi";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

const de2026: RegrasDoAno = {
  media: 6, bimestres: 4,
  avaliacoes: [{ id: "a", nome: "Parcial" }, { id: "b", nome: "Bimestral" }],
  disciplinas: [{ id: "p", nome: "Português", series: ["1º Ano"] }],
};

it("ano vazio recebe tudo, sem levar os ids do ano de origem", () => {
  expect(oQueCopiar(de2026, null)).toEqual({
    regras: { media: 6, bimestres: 4 },
    provas: [{ nome: "Parcial" }, { nome: "Bimestral" }],
    materias: [{ nome: "Português", series: ["1º Ano"] }],
  });
});

it("ano já iniciado mantém a média e as provas próprias", () => {
  expect(oQueCopiar(de2026, { media: 7, bimestres: 4, avaliacoes: [{ id: "x", nome: "Única" }], disciplinas: [] }))
    .toEqual({ regras: null, provas: [], materias: [{ nome: "Português", series: ["1º Ano"] }] });
});

it("em 2027 já oferece 2028, e os anos antigos não somem", () => {
  expect(anosDoBoletim(2026)).toEqual([2027, 2026, 2025, 2024]);
  expect(anosDoBoletim(2027)[0]).toBe(2028);
  expect(anosDoBoletim(2030)).toContain(2026);
});
