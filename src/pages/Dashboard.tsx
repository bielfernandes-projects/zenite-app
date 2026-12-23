import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Users, GraduationCap, Sun, Sunset, TrendingUp, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dashboardApi, matriculasApi } from "@/lib/api";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Loader2 } from "lucide-react";
import { GRADES, SHIFTS, CURRENT_YEAR } from "@/lib/constants";

const ALL_SHIFTS = "todos";

export default function Dashboard() {
  const [year, setYear] = useState(CURRENT_YEAR);
  const [shift, setShift] = useState(ALL_SHIFTS);
  const inShift = (turno: string) => shift === ALL_SHIFTS || turno === shift;

  const { data: matriculas } = useQuery({
    queryKey: ["matriculas", "all"],
    queryFn: () => matriculasApi.listAll(),
    refetchOnMount: "always",
  });

  // Alunos ativos do ano, por série, turno e gênero: base de todos os números abaixo.
  const { data: yearRows = [], isLoading, error } = useQuery({
    queryKey: ["dashboard-genero-serie-turno", year],
    queryFn: () => dashboardApi.getGeneroSerieTurno(year),
    refetchOnMount: "always",
  });

  const generoRows = yearRows.filter((r) => inShift(r.turno));
  const countStudents = (rows: typeof yearRows) =>
    rows.reduce((sum, r) => sum + Number(r.masculino) + Number(r.feminino) + Number(r.nao_informado), 0);
  const activeStudents = countStudents(generoRows);
  const yearActive = countStudents(yearRows);
  const morningCount = countStudents(yearRows.filter((r) => r.turno === "Manhã"));
  const afternoonCount = countStudents(yearRows.filter((r) => r.turno === "Tarde"));

  const years = [...new Set([CURRENT_YEAR, ...(matriculas ?? []).map((m) => m.ano_letivo)])].sort((a, b) => b - a);

  const lastYear = Math.max(CURRENT_YEAR, year);
  const enrollmentByYear = [3, 2, 1, 0].map((n) => ({
    name: String(lastYear - n),
    total: (matriculas ?? []).filter((m) => m.ano_letivo === lastYear - n && m.status === "Ativo" && inShift(m.turno)).length,
  }));

  const seriesOrder = GRADES;
  const turnoLabel: Record<string, string> = { Manhã: "M", Tarde: "T" };

  const gradeDistribution = seriesOrder
    .map((serie) => ({ serie, count: countStudents(generoRows.filter((r) => r.serie === serie)) }))
    .filter((g) => g.count > 0);

  // Todas as matrículas do ano, inclusive de quem saiu durante ele.
  const yearEnrollments = matriculas?.filter((m) => m.ano_letivo === year && inShift(m.turno)).length ?? "—";

  // Ano futuro ainda está em matrícula: comparar com o anterior mostraria uma queda falsa.
  const enrollmentTrend = useMemo(() => {
    if (year > CURRENT_YEAR) return null;
    const total = (y: number) =>
      (matriculas ?? []).filter(
        (m) => m.ano_letivo === y && m.status === "Ativo" && (shift === ALL_SHIFTS || m.turno === shift)
      ).length;
    const previous = total(year - 1);
    if (previous === 0) return null;
    return Math.round(((total(year) - previous) / previous) * 100);
  }, [matriculas, year, shift]);
  const activeTrend = enrollmentTrend;

  const posicaoSerie = (serie: string) => (seriesOrder as readonly string[]).indexOf(serie);
  const genderBySerieTurno = [...generoRows]
    .sort((a, b) => a.turno.localeCompare(b.turno) || posicaoSerie(a.serie) - posicaoSerie(b.serie))
    .map((r) => {
      const shortSerie = r.serie.replace("º Ano", "º").replace("Infantil", "Inf.");
      const turno = turnoLabel[r.turno] || r.turno;
      return {
        name: `${shortSerie}-${turno}`,
        masculino: Number(r.masculino),
        feminino: Number(r.feminino),
        naoInformado: Number(r.nao_informado),
        total: Number(r.masculino) + Number(r.feminino) + Number(r.nao_informado),
      };
    })
    .filter((item) => item.total > 0);

  const hasNaoInformado = genderBySerieTurno.some((item) => item.naoInformado > 0);

  const header = (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-slide-up">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground">
          Visão geral do ano letivo de {year}
          {shift !== ALL_SHIFTS && `, turno da ${shift}`}
        </p>
      </div>
      <div className="flex gap-3">
        <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
          <SelectTrigger className="w-28 bg-card" aria-label="Ano letivo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((y) => (
              <SelectItem key={y} value={String(y)}>{y}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={shift} onValueChange={setShift}>
          <SelectTrigger className="w-44 bg-card" aria-label="Turno">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_SHIFTS}>Todos os turnos</SelectItem>
            {SHIFTS.map((t) => (
              <SelectItem key={t} value={t}>{t}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );

  if (isLoading || error) {
    return (
      <div className="space-y-8">
        {header}
        <div className="flex items-center justify-center min-h-[400px]">
          {isLoading ? (
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          ) : (
            <p className="text-destructive">Erro ao carregar dados do dashboard.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {header}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Active Students Card */}
        <Card className="stat-card border-none shadow-lg hover:shadow-xl transition-all duration-300 animate-fade-in">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Alunos Ativos
            </CardTitle>
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center shadow-md">
              <Users className="h-5 w-5 text-primary-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-bold text-foreground">{activeStudents}</p>
              {activeTrend !== null && activeTrend !== 0 ? (
                <Badge
                  variant="secondary"
                  className={
                    activeTrend > 0
                      ? "bg-success/10 text-success border-success/20"
                      : "bg-destructive/10 text-destructive border-destructive/20"
                  }
                >
                  {activeTrend > 0 ? <TrendingUp className="h-3 w-3 mr-1" /> : <ArrowUpRight className="h-3 w-3 mr-1 rotate-180" />}
                  {activeTrend > 0 ? "+" : ""}{activeTrend}%
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              de {yearEnrollments} matriculados em {year}
            </p>
          </CardContent>
        </Card>

        {/* Total Enrollments Card */}
        <Card className="stat-card border-none shadow-lg hover:shadow-xl transition-all duration-300 animate-fade-in" style={{ animationDelay: '0.1s' }}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Matrículas em {year}
            </CardTitle>
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center shadow-md">
              <GraduationCap className="h-5 w-5 text-primary-foreground" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-bold text-foreground">{yearEnrollments}</p>
              {enrollmentTrend !== null && enrollmentTrend !== 0 ? (
                <Badge
                  variant="secondary"
                  className={
                    enrollmentTrend > 0
                      ? "bg-success/10 text-success border-success/20"
                      : "bg-destructive/10 text-destructive border-destructive/20"
                  }
                >
                  {enrollmentTrend > 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowUpRight className="h-3 w-3 mr-1 rotate-180" />}
                  {enrollmentTrend > 0 ? "+" : ""}{enrollmentTrend}%
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Inclui transferidos e desistentes
            </p>
          </CardContent>
        </Card>

        {/* Morning Shift Card */}
        {inShift("Manhã") && (
        <Card className="stat-card border-none shadow-lg hover:shadow-xl transition-all duration-300 animate-fade-in" style={{ animationDelay: '0.2s' }}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Turno Manhã
            </CardTitle>
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#EF7F2D] to-[#D96518] flex items-center justify-center shadow-md">
              <Sun className="h-5 w-5 text-white" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-bold text-foreground">{morningCount}</p>
              <span className="text-sm text-muted-foreground">alunos</span>
            </div>
            <div className="w-full h-2 bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#EF7F2D] to-[#D96518] rounded-full transition-all duration-500"
                style={{
                  width: yearActive > 0 ? `${(morningCount / yearActive) * 100}%` : '0%',
                }}
              />
            </div>
          </CardContent>
        </Card>
        )}

        {/* Afternoon Shift Card */}
        {inShift("Tarde") && (
        <Card className="stat-card border-none shadow-lg hover:shadow-xl transition-all duration-300 animate-fade-in" style={{ animationDelay: '0.3s' }}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Turno Tarde
            </CardTitle>
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#EF7F2D] to-[#D96518] flex items-center justify-center shadow-md">
              <Sunset className="h-5 w-5 text-white" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-bold text-foreground">{afternoonCount}</p>
              <span className="text-sm text-muted-foreground">alunos</span>
            </div>
            <div className="w-full h-2 bg-secondary rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#EF7F2D] to-[#D96518] rounded-full transition-all duration-500"
                style={{
                  width: yearActive > 0 ? `${(afternoonCount / yearActive) * 100}%` : '0%',
                }}
              />
            </div>
          </CardContent>
        </Card>
        )}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Grade Distribution */}
        <Card className="border-none shadow-lg animate-slide-up">
          <CardHeader className="border-b border-border">
            <CardTitle className="text-lg font-semibold text-foreground">
              Por Série
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Distribuição de alunos ativos ({year})
            </p>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="space-y-4">
              {gradeDistribution.map((g, idx) => (
                <div 
                  key={g.serie} 
                  className="group animate-fade-in"
                  style={{ animationDelay: `${idx * 0.05}s` }}
                >
                  <div className="flex items-center justify-between text-sm mb-2">
                    <span className="font-medium text-foreground">{g.serie}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">
                        {activeStudents > 0 ? Math.round((g.count / activeStudents) * 100) : 0}%
                      </span>
                      <Badge variant="secondary" className="bg-primary/10 text-primary">
                        {g.count}
                      </Badge>
                    </div>
                  </div>
                  <div className="w-full h-2.5 bg-secondary rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-primary to-[#01182C]/80 rounded-full transition-all duration-700 ease-out group-hover:brightness-110"
                      style={{
                        width: activeStudents > 0 ? `${(g.count / activeStudents) * 100}%` : '0%',
                      }}
                    />
                  </div>
                </div>
              ))}
              {gradeDistribution.length === 0 && (
                <p className="text-muted-foreground text-sm text-center py-4">
                  Nenhum dado disponível
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Gender by Serie & Turno */}
        <Card className="lg:col-span-2 border-none shadow-lg animate-slide-up">
          <CardHeader className="border-b border-border">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg font-semibold text-foreground">
                  Alunos por Gênero, Série e Turno
                </CardTitle>
                <p className="text-sm text-muted-foreground mt-1">
                  Distribuição de alunos e alunas ativos ({year})
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-6">
            {genderBySerieTurno.length > 0 ? (
              <ResponsiveContainer width="100%" height={350}>
                <BarChart data={genderBySerieTurno}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(150, 12%, 88%)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "hsl(156, 10%, 42%)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: "hsl(156, 10%, 42%)" }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "0.75rem",
                      border: "1px solid hsl(150, 12%, 88%)",
                      fontSize: "0.875rem",
                      backgroundColor: "hsl(0, 0%, 100%)",
                      boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                    }}
                    formatter={(value: number, name: string) => {
                      const labels: Record<string, string> = { masculino: "Masculino", feminino: "Feminino", naoInformado: "Não informado" };
                      return [value, labels[name] || name];
                    }}
                  />
                  <Legend
                    formatter={(value: string) => value === "masculino" ? "Masculino" : value === "feminino" ? "Feminino" : "Não informado"}
                  />
                  <Bar
                    stackId="a"
                    dataKey="masculino"
                    fill="#01182C"
                    name="masculino"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    stackId="a"
                    dataKey="feminino"
                    fill="#EF7F2D"
                    name="feminino"
                  />
                  {hasNaoInformado && (
                    <Bar
                      stackId="a"
                      dataKey="naoInformado"
                      fill="#94a3b8"
                      name="naoInformado"
                      radius={[4, 4, 0, 0]}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-muted-foreground text-sm text-center py-8">
                Nenhum dado disponível
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Enrollments Evolution Chart */}
      <Card className="border-none shadow-lg animate-slide-up">
        <CardHeader className="border-b border-border">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-semibold text-foreground">
                Evolução de Matrículas
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Total de alunos por ano letivo
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={enrollmentByYear}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(150, 12%, 88%)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 14, fontWeight: 600, fill: "hsl(156, 10%, 42%)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 12, fill: "hsl(156, 10%, 42%)" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "0.75rem",
                  border: "1px solid hsl(150, 12%, 88%)",
                  fontSize: "0.875rem",
                  backgroundColor: "hsl(0, 0%, 100%)",
                  boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                }}
                formatter={(value: number) => [value, "Alunos"]}
              />
              <Bar dataKey="total" fill="#01182C" name="Matrículas" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
