import { describe, expect, it } from "vitest";
import { agruparPorTurma } from "@/lib/turmas";
import {
  calcularBoletim, calcularDisciplina, disciplinasDoBoletim, formatarMediaBimestre, resumirBoletim, siglasDasProvas, formatarNota, lerNota, mascararNota, Nota, RegrasBoletim,
} from "@/lib/boletim";

const regras: RegrasBoletim = {
  media: 7,
  bimestres: 2,
  avaliacoes: [{ id: "p", nome: "Parcial" }, { id: "b", nome: "Bimestral" }],
};
const prova = (disciplina_id: string, bimestre: number, avaliacao_id: string, valor: number): Nota =>
  ({ disciplina_id, tipo: "prova", bimestre, avaliacao_id, valor });
const rec = (disciplina_id: string, valor: number, tipo: Nota["tipo"] = "recuperacao"): Nota =>
  ({ disciplina_id, tipo, bimestre: null, avaliacao_id: null, valor });
/** Todas as provas do ano: 1º bim parcial/bimestral, 2º bim parcial/bimestral. */
const ano = (d: string, [a, b, c, e]: number[]) => [prova(d, 1, "p", a), prova(d, 1, "b", b), prova(d, 2, "p", c), prova(d, 2, "b", e)];
const port = { id: "port", nome: "Português", series: ["1º Ano"] };
const mat = { id: "mat", nome: "Matemática", series: ["1º Ano"] };

describe("lerNota", () => {
  it.each([["7,5", 7.5], ["7.5", 7.5], ["10", 10], ["0", 0], [" 8 ", 8], ["10,0", 10], [",5", 0.5]])("aceita %s", (t, v) => {
    expect(lerNota(t)).toBe(v);
  });
  it("campo vazio é sem nota", () => expect(lerNota("  ")).toBeNull());
  it.each(["11", "75", "abc", "-1", "7,55", "7,,5", "10,1", ","])("recusa %s", (t) => expect(lerNota(t)).toBeUndefined());
  it("mostra com vírgula e uma casa", () => {
    expect(formatarNota(7)).toBe("7,0");
    expect(formatarNota(0)).toBe("0,0");
    expect(formatarNota(null)).toBe("");
  });
});

describe("mascararNota", () => {
  it.each([
    ["7", "7"], ["75", "7,5"], ["05", "0,5"], ["10", "10"], ["100", "10,0"], ["7.5", "7,5"], ["7,", "7,"],
    ["1,0", "1,0"], ["7,55", "7,5"], ["7a", "7"], ["", ""],
  ])("%s vira %s", (digitado, mostrado) => expect(mascararNota(digitado)).toBe(mostrado));
});

describe("calcularDisciplina", () => {
  const calc = (notas: Nota[]) => calcularDisciplina(notas, regras);

  it("média simples das provas e dos bimestres", () => {
    const r = calc(ano("port", [7, 8, 6, 9]));
    expect(r.bimestres).toEqual([{ media: 7.5, completo: true }, { media: 7.5, completo: true }]);
    expect(r).toMatchObject({ media: 7.5, completo: true, situacao: "Aprovado" });
  });

  it.each([
    [7, 7], [7.1, 7], [7.2, 7], [7.3, 7.5], [7.4, 7.5], [7.5, 7.5], [7.6, 7.5], [7.7, 7.5], [7.8, 8], [7.9, 8], [10, 10], [0.2, 0],
  ])("média final %s vira %s", (exata, final) => {
    expect(calc(ano("port", [exata, exata, exata, exata])).media).toBe(final);
  });

  it("no meio exato, sobe: 7,25 vira 7,5 e 6,75 vira 7,0, que aprova", () => {
    expect(calc(ano("port", [7.2, 7.3, 7.2, 7.3])).media).toBe(7.5);
    expect(calc(ano("port", [6.7, 6.8, 6.7, 6.8]))).toMatchObject({ media: 7, situacao: "Aprovado" });
    expect(calc(ano("port", [6.7, 6.7, 6.7, 6.7]))).toMatchObject({ media: 6.5, situacao: "Recuperação" });
  });

  it("três notas: média do bimestre sem arredondar, e só a final arredondada", () => {
    const tres: RegrasBoletim = { ...regras, avaliacoes: [...regras.avaliacoes, { id: "n", nome: "Atividades" }] };
    const r = calcularDisciplina(
      [prova("d", 1, "p", 7), prova("d", 1, "b", 8), prova("d", 1, "n", 6.5), prova("d", 2, "p", 7), prova("d", 2, "b", 7), prova("d", 2, "n", 6)], tres);
    expect(r.bimestres[0].media).toBeCloseTo(7.16667, 4);
    expect(r.bimestres.map((b) => formatarMediaBimestre(b.media))).toEqual(["7,16", "6,66"]);
    expect(r).toMatchObject({ media: 7, situacao: "Aprovado" }); // 6,9166...
  });

  it("não arredonda duas vezes: o bimestre entra exato na média final", () => {
    // Bimestres 7,25 e 7,2 dão 7,225 -> 7,0; arredondando antes, 7,5 e 7,0 dariam 7,5
    expect(calc(ano("port", [7.2, 7.3, 7.2, 7.2])).media).toBe(7);
  });

  it("faltando nota, mostra a parcial e nunca reprova", () => {
    expect(calc([prova("port", 1, "p", 2)])).toMatchObject({ media: 2, completo: false, situacao: "Em andamento", recuperacaoAberta: false });
    expect(calc([])).toMatchObject({ media: null, situacao: "Em andamento" });
  });

  it("zero é nota lançada", () => {
    expect(calc(ano("port", [0, 0, 0, 0]))).toMatchObject({ media: 0, completo: true, situacao: "Recuperação" });
  });

  it("recuperação e re-recuperação seguem a média da escola, sem somar com o ano", () => {
    const baixo = ano("port", [5, 5, 5, 5]);
    expect(calc(baixo)).toMatchObject({ situacao: "Recuperação", recuperacaoAberta: true, reRecuperacaoAberta: false });
    expect(calc([...baixo, rec("port", 7)])).toMatchObject({ situacao: "Aprovado", reRecuperacaoAberta: false });
    expect(calc([...baixo, rec("port", 6.9)])).toMatchObject({ situacao: "Re-recuperação", reRecuperacaoAberta: true });
    expect(calc([...baixo, rec("port", 6), rec("port", 7, "re_recuperacao")]).situacao).toBe("Aprovado");
    expect(calc([...baixo, rec("port", 6), rec("port", 6.9, "re_recuperacao")]).situacao).toBe("Reprovado");
  });

  it("recuperação antiga deixa de contar se a nota do ano for corrigida", () => {
    expect(calc([...ano("port", [8, 8, 8, 8]), rec("port", 3)])).toMatchObject({ situacao: "Aprovado", recuperacaoAberta: false });
  });

  it("ignora bimestre ou prova fora das regras do ano", () => {
    expect(calc([...ano("port", [8, 8, 8, 8]), prova("port", 3, "p", 0), prova("port", 1, "x", 0)]).media).toBe(8);
  });
});

it("mostra siglas, exceto quando confundem", () => {
  const de = (...nomes: string[]) => siglasDasProvas(nomes.map((nome) => ({ id: nome, nome }))).map((s) => s.sigla);
  expect(de("Avaliação Parcial", "Avaliação Bimestral", "Notas de Atividades")).toEqual(["AP", "AB", "NA"]);
  expect(de("Parcial")).toEqual(["Parcial"]);
  expect(de("Avaliação Parcial", "Atividade Prática")).toEqual(["Avaliação Parcial", "Atividade Prática"]);
});

describe("calcularBoletim", () => {
  it("só fica completo com todas as matérias decididas", () => {
    const notas = ano("port", [8, 8, 8, 8]);
    expect(calcularBoletim([port, mat], notas, regras)).toMatchObject({ completo: false, sugestao: null });
    expect(calcularBoletim([port, mat], [...notas, ...ano("mat", [9, 9, 9, 9])], regras)).toMatchObject({ completo: true, sugestao: "Aprovado" });
  });

  it("recuperação pendente segura o resultado; uma reprovação reprova", () => {
    const notas = [...ano("port", [8, 8, 8, 8]), ...ano("mat", [2, 2, 2, 2])];
    expect(calcularBoletim([port, mat], notas, regras).completo).toBe(false);
    expect(calcularBoletim([port, mat], [...notas, rec("mat", 1), rec("mat", 1, "re_recuperacao")], regras))
      .toMatchObject({ completo: true, sugestao: "Reprovado" });
  });

  it("sem matérias não há resultado", () => {
    expect(calcularBoletim([], [], regras)).toMatchObject({ completo: false, sugestao: null });
  });
});

it("mostra as matérias da série e as que já têm nota do aluno", () => {
  const outra = { id: "ing", nome: "Inglês", series: ["2º Ano"] };
  expect(disciplinasDoBoletim([port, outra], "1º Ano", []).map((d) => d.id)).toEqual(["port"]);
  expect(disciplinasDoBoletim([port, outra], "1º Ano", [prova("ing", 1, "p", 5)]).map((d) => d.id)).toEqual(["port", "ing"]);
});

describe("resumirBoletim", () => {
  const resumo = (notas: Nota[]) => resumirBoletim(calcularBoletim([port, mat], notas, regras));

  it("média de todas as matérias por bimestre, exata, e só a final arredondada", () => {
    const r = resumo([...ano("port", [8, 8, 9, 9]), ...ano("mat", [7, 7.5, 7, 7])]);
    expect(r.bimestres.map((b) => formatarMediaBimestre(b.media))).toEqual(["7,62", "8,00"]);
    expect(r).toMatchObject({ media: 8, anoCompleto: true, completo: true, situacao: "Aprovado", recuperacoes: [] });
  });

  it("lista a matéria em recuperação, mesmo com a média geral boa", () => {
    const base = [...ano("port", [10, 10, 10, 10]), ...ano("mat", [5, 5, 5, 5])];
    expect(resumo(base)).toMatchObject({ media: 7.5, situacao: "Recuperação", recuperacoes: [{ materia: "Matemática", valor: null }], reRecuperacoes: [] });
    expect(resumo([...base, rec("mat", 4)])).toMatchObject({
      situacao: "Re-recuperação", recuperacoes: [{ materia: "Matemática", valor: 4 }], reRecuperacoes: [{ materia: "Matemática", valor: null }],
    });
    expect(resumo([...base, rec("mat", 4), rec("mat", 3, "re_recuperacao")])).toMatchObject({ completo: true, situacao: "Reprovado" });
  });

  it("faltando nota em uma matéria, o aluno segue em andamento", () => {
    expect(resumo(ano("mat", [5, 5, 5, 5]))).toMatchObject({ situacao: "Em andamento", anoCompleto: false });
    expect(resumirBoletim(calcularBoletim([], [], regras))).toMatchObject({ media: null, anoCompleto: false, situacao: "Em andamento" });
  });
});

it("separa por série e turno, na ordem da escola, com os nomes em ordem alfabética", () => {
  const m = (nome: string, serie: string, turno: string) => ({ serie, turno, alunos: { nome } });
  const t = agruparPorTurma([m("Zeca", "2º Ano", "Manhã"), m("Bia", "1º Ano", "Tarde"), m("Érica", "2º Ano", "Manhã"), m("Fábio", "2º Ano", "Manhã"), m("Caio", "Infantil V", "Manhã"), m("Davi", "1º Ano", "Manhã")]);
  expect(t.map((x) => x.nome)).toEqual(["Infantil V · Manhã", "1º Ano · Manhã", "1º Ano · Tarde", "2º Ano · Manhã"]);
  expect(t[3].alunos.map((x) => x.alunos.nome)).toEqual(["Érica", "Fábio", "Zeca"]);
});
