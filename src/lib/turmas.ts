import { GRADES, SHIFTS } from "@/lib/constants";

const posicao = (lista: readonly string[], valor: string) => {
  const i = lista.indexOf(valor);
  return i < 0 ? lista.length : i;
};

/** Séries na ordem da escola, manhã antes da tarde e alunos em ordem alfabética. */
export function agruparPorTurma<T extends { serie: string; turno: string; alunos: { nome: string } }>(matriculas: T[]) {
  const grupos = new Map<string, T[]>();
  for (const m of matriculas) {
    const nome = `${m.serie} · ${m.turno}`;
    grupos.set(nome, [...(grupos.get(nome) ?? []), m]);
  }
  return [...grupos]
    .map(([nome, alunos]) => ({
      nome,
      serie: alunos[0].serie,
      turno: alunos[0].turno,
      alunos: alunos.sort((a, b) => a.alunos.nome.localeCompare(b.alunos.nome, "pt-BR")),
    }))
    .sort((a, b) =>
      posicao(GRADES, a.serie) - posicao(GRADES, b.serie)
      || posicao(SHIFTS, a.turno) - posicao(SHIFTS, b.turno)
      || a.nome.localeCompare(b.nome, "pt-BR"));
}
