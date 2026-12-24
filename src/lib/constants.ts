export const GRADES = [
  "Infantil III", "Infantil IV", "Infantil V",
  "1º Ano", "2º Ano", "3º Ano", "4º Ano", "5º Ano",
] as const;

/** Produto sem série vale para todos; "Educação Infantil" vale para qualquer turma do Infantil. */
export function produtoAtendeSerie(serieAplicavel?: string | null, serieAluno?: string | null): boolean {
  if (!serieAplicavel || serieAplicavel.toLowerCase() === "nenhuma") return true;
  if (serieAplicavel === "Educação Infantil") return !!serieAluno?.startsWith("Infantil");
  return serieAplicavel === serieAluno;
}

export const SHIFTS = ["Manhã", "Tarde"] as const;

export const STATUSES = ["Ativo", "Transferido", "Desistente"] as const;

/** Status de quem saiu da escola: exige a data de saída. */
export const saiuDaEscola = (status?: string | null) => status === "Transferido" || status === "Desistente";
export const rotuloSaida = (status?: string | null) => (status === "Desistente" ? "Data da desistência *" : "Data da transferência *");

export const ENROLLMENT_STATUSES = ["Ativo", "Transferido", "Desistente"] as const;

export const RACES = ["Branca", "Preta", "Parda", "Amarela", "Indígena", "Não Declarada"] as const;

export const PRODUCT_CATEGORIES = ["Fardamento", "Material Didático", "Taxa"] as const;

/** Nome de cada perfil na tela. No banco, a Direção é "admin" e a Secretaria é "funcionario". */
export const PERFIS = { admin: "Direção", funcionario: "Secretaria", professor: "Professor(a)", pendente: "Aguardando liberação" } as const;

export const SCHOOL_NAME = "I. I. Tia Neuma";
export const APP_NAME = "Zenite";
export const APP_FULL_NAME = `${APP_NAME} — ${SCHOOL_NAME}`;

export const CURRENT_YEAR = new Date().getFullYear();
