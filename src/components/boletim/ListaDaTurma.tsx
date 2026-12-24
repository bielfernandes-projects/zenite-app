import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Selo } from "@/components/boletim/SeloSituacao";
import { boletimFechado, MatriculaDoBoletim, RegrasDoAno } from "@/lib/boletimApi";
import { calcularBoletim, disciplinasDoBoletim, formatarMediaBimestre, formatarNota, Nota, NotaDeRecuperacao, resumirBoletim } from "@/lib/boletim";
import { agruparPorTurma } from "@/lib/turmas";
import { cn } from "@/lib/utils";

interface ListaDaTurmaProps {
  matriculas: MatriculaDoBoletim[];
  /** Notas de cada matrícula do ano. */
  notas: Map<string, Nota[]>;
  regras: RegrasDoAno;
  linkDoAluno: (alunoId: string) => string;
}

/** Tela inicial do boletim: todos os alunos do ano, por série e turno, com a média geral das matérias. */
export function ListaDaTurma({ matriculas, notas, regras, linkDoAluno }: ListaDaTurmaProps) {
  const turmas = useMemo(
    () => agruparPorTurma(matriculas).map((t) => ({
      ...t,
      alunos: t.alunos.map((m) => {
        const doAluno = notas.get(m.id) ?? [];
        return { m, resumo: resumirBoletim(calcularBoletim(disciplinasDoBoletim(regras.disciplinas, m.serie, doAluno), doAluno, regras)) };
      }),
    })),
    [matriculas, notas, regras],
  );

  const celula = "border-b border-border px-2 py-2 text-center";
  const colunas = regras.bimestres + 5;
  const media = (valor: number | null, completa: boolean, formatar: (v: number | null) => string) => (
    <span
      title={valor !== null && !completa ? "Média parcial: ainda faltam notas" : undefined}
      className={cn("tabular-nums", completa ? "font-semibold" : "italic text-muted-foreground", completa && valor !== null && valor < regras.media && "text-destructive")}
    >
      {formatar(valor) || "–"}
    </span>
  );
  const recuperacoes = (lista: NotaDeRecuperacao[]) => lista.length === 0
    ? <span className="text-muted-foreground/50">–</span>
    : lista.map((r) => (
      <p key={r.materia} className="whitespace-nowrap text-xs leading-5">
        {r.materia}{" "}
        {r.valor === null
          ? <span className="text-muted-foreground">sem nota</span>
          : <strong className={cn("tabular-nums", r.valor < regras.media && "text-destructive")}>{formatarNota(r.valor)}</strong>}
      </p>
    ));

  return (
    <Card className="overflow-hidden rounded-xl shadow-sm">
      <p className="border-b border-border p-4 text-sm text-muted-foreground">
        As médias são de todas as matérias do aluno juntas. Clique no nome para abrir o boletim e lançar as notas.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>
              <th scope="col" className="sticky left-0 z-10 min-w-44 border-b border-border bg-muted px-4 py-2 text-left font-semibold">Aluno</th>
              {Array.from({ length: regras.bimestres }, (_, i) => (
                <th key={i} scope="col" className={cn(celula, "whitespace-nowrap font-semibold")}>{i + 1}º Bim.</th>
              ))}
              {["Recuperação", "Re-recuperação", "Média final", "Situação"].map((t) => (
                <th key={t} scope="col" className={cn(celula, "whitespace-nowrap font-semibold")}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {turmas.map((t) => (
              <Fragment key={t.nome}>
                <tr>
                  <th colSpan={colunas} scope="colgroup" className="border-b border-border bg-accent/40 px-4 py-2 text-left font-semibold">
                    <span className="sticky left-4">
                      {t.nome} <span className="font-normal text-muted-foreground">· {t.alunos.length} {t.alunos.length === 1 ? "aluno" : "alunos"}</span>
                    </span>
                  </th>
                </tr>
                {t.alunos.map(({ m, resumo }) => {
                  const definida = m.status === "Ativo" ? m.resultado : m.status;
                  const aConfirmar = !definida && !boletimFechado(m) && resumo.completo;
                  return (
                    <tr key={m.id} className="group">
                      <th scope="row" className="sticky left-0 z-10 border-b border-border bg-card px-4 py-2 text-left font-medium group-hover:bg-muted">
                        <Link to={linkDoAluno(m.aluno_id)} className="hover:underline focus-visible:underline">{m.alunos.nome}</Link>
                      </th>
                      {Array.from({ length: regras.bimestres }, (_, i) => {
                        const b = resumo.bimestres[i]; // série sem matérias não tem bimestres
                        return (
                          <td key={i} className={cn(celula, "group-hover:bg-muted/50")}>
                            {media(b?.media ?? null, !!b?.completo, formatarMediaBimestre)}
                          </td>
                        );
                      })}
                      <td className={cn(celula, "group-hover:bg-muted/50")}>{recuperacoes(resumo.recuperacoes)}</td>
                      <td className={cn(celula, "group-hover:bg-muted/50")}>{recuperacoes(resumo.reRecuperacoes)}</td>
                      <td className={cn(celula, "text-base group-hover:bg-muted/50")}>{media(resumo.media, resumo.anoCompleto, formatarNota)}</td>
                      <td className={cn(celula, "group-hover:bg-muted/50")}>
                        <Selo texto={definida ?? resumo.situacao} />
                        {aConfirmar && <p className="mt-0.5 text-[11px] text-muted-foreground">falta confirmar</p>}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
