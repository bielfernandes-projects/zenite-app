import { describe, expect, it } from "vitest";
import { GRADES, produtoAtendeSerie } from "@/lib/constants";

describe("séries", () => {
  it("lista o Infantil antes do Fundamental", () => {
    expect(GRADES).toEqual(["Infantil III", "Infantil IV", "Infantil V", "1º Ano", "2º Ano", "3º Ano", "4º Ano", "5º Ano"]);
  });

  it.each([
    [null, "Infantil III", true],
    ["", "1º Ano", true],
    ["nenhuma", "1º Ano", true],
    ["Educação Infantil", "Infantil IV", true],
    ["Educação Infantil", "1º Ano", false],
    ["Infantil V", "Infantil V", true],
    ["Infantil V", "Infantil IV", false],
    ["2º Ano", "2º Ano", true],
    ["2º Ano", null, false],
  ])("produto %s para aluno do %s: %s", (aplicavel, serie, esperado) => {
    expect(produtoAtendeSerie(aplicavel, serie)).toBe(esperado);
  });
});
