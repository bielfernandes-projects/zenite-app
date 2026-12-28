import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Clock, GraduationCap, Loader2, Shield, ShieldCheck, UserCog } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { GRADES, PERFIS, SHIFTS } from "@/lib/constants";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

type NovoPerfil = "admin" | "funcionario" | "professor" | "pendente";
interface Turma { serie: string; turno: string }

const nomeDaTurma = (t: Turma) => `${t.serie} · ${t.turno}`;
/** Todas as turmas da escola, na ordem das séries. */
const TURMAS: Turma[] = GRADES.flatMap((serie) => SHIFTS.map((turno) => ({ serie, turno })));

const EFEITO: Record<NovoPerfil, string> = {
  admin: "Este usuário passará para a Direção, com acesso completo: financeiro e gestão de usuários.",
  funcionario: "Este usuário passará para a Secretaria, sem acesso ao financeiro nem à gestão de usuários.",
  professor: "Marque as turmas deste professor(a). Ele(a) só vê os alunos e lança as notas das turmas marcadas.",
  pendente: "Este usuário deixa de ver qualquer dado do sistema até a Direção definir um perfil de novo.",
};

interface AdminUser {
  id: string;
  display_name: string | null;
  role: NovoPerfil;
  email: string;
  turmas: Turma[];
}

export default function AdminUsers() {
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const [pendingChange, setPendingChange] = useState<{ id: string; newRole: NovoPerfil; name: string; turmas: string[] } | null>(null);

  const { data: users, isLoading, isError } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("listar_usuarios");
      if (error) throw error;
      return (data || []) as AdminUser[];
    },
  });

  const changeRole = useMutation({
    mutationFn: async ({ id, newRole, turmas }: { id: string; newRole: NovoPerfil; turmas: string[] }) => {
      const { error } = await supabase.rpc("definir_perfil", {
        p_usuario: id,
        p_role: newRole,
        p_turmas: newRole === "professor" ? TURMAS.filter((t) => turmas.includes(nomeDaTurma(t))) : [],
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Perfil atualizado com sucesso!");
      setPendingChange(null);
    },
    // A janela continua aberta para não perder as turmas marcadas
    onError: () => toast.error("Não foi possível atualizar o perfil. Tente novamente."),
  });

  const handleRoleChange = (u: AdminUser, newRole: NovoPerfil) => {
    setPendingChange({
      id: u.id,
      newRole,
      name: u.display_name ? `${u.display_name} (${u.email})` : u.email,
      turmas: u.turmas.map(nomeDaTurma),
    });
  };
  const alternarTurma = (turma: string) =>
    setPendingChange((p) => p && {
      ...p,
      turmas: p.turmas.includes(turma) ? p.turmas.filter((t) => t !== turma) : [...p.turmas, turma],
    });
  const escolhendoTurmas = pendingChange?.newRole === "professor";

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <UserCog className="h-7 w-7 text-primary" />
          <h1 className="text-3xl font-bold text-foreground max-sm:text-2xl">Gerenciar Usuários</h1>
        </div>
        <p className="text-muted-foreground">
          Defina quem é da Direção, da Secretaria ou Professor(a).
        </p>
      </div>

      <Card className="border-none shadow-lg">
        <CardHeader className="border-b border-border">
          <CardTitle className="text-lg font-semibold">Usuários do Sistema</CardTitle>
          <CardDescription>
            {users?.length ?? 0} usuário(s) cadastrado(s). Apenas a Direção pode
            alterar perfis de outros usuários.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : users && users.length > 0 ? (
            <Table className="tabela-celular">
              <TableHeader className="max-sm:hidden">
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Perfil</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="celula-titulo font-medium max-sm:!pr-0">
                      <div className="flex flex-col">
                        <span>{u.display_name || "(sem nome)"}</span>
                        <span className="text-xs text-muted-foreground">
                          {u.email}
                        </span>
                        {u.id === currentUser?.id && (
                          <span className="text-xs text-muted-foreground">você</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-rotulo="Perfil">
                      {u.role === "admin" ? (
                        <Badge className="bg-primary/10 text-primary border-primary/20">
                          <ShieldCheck className="h-3 w-3 mr-1" />
                          {PERFIS.admin}
                        </Badge>
                      ) : u.role === "pendente" ? (
                        <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-200">
                          <Clock className="h-3 w-3 mr-1" />
                          {PERFIS.pendente}
                        </Badge>
                      ) : u.role === "professor" ? (
                        <div className="space-y-1">
                          <Badge variant="outline" className="bg-sky-100 text-sky-900 border-sky-200">
                            <GraduationCap className="h-3 w-3 mr-1" />
                            {PERFIS.professor}
                          </Badge>
                          <p className="text-xs text-muted-foreground">
                            {TURMAS.map(nomeDaTurma).filter((t) => u.turmas.map(nomeDaTurma).includes(t)).join(", ") || "Nenhuma turma"}
                          </p>
                        </div>
                      ) : (
                        <Badge variant="secondary">
                          <Shield className="h-3 w-3 mr-1" />
                          {PERFIS.funcionario}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell data-rotulo="Alterar perfil" className="text-right">
                      <div>
                        <Select
                          value={u.role === "pendente" ? "" : u.role}
                          onValueChange={(v) => handleRoleChange(u, v as NovoPerfil)}
                          disabled={u.id === currentUser?.id}
                        >
                          <SelectTrigger className="ml-auto w-44" aria-label={`Perfil de ${u.email}`}>
                            <SelectValue placeholder="Definir perfil" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="funcionario">{PERFIS.funcionario}</SelectItem>
                            <SelectItem value="professor">{PERFIS.professor}</SelectItem>
                            <SelectItem value="admin">{PERFIS.admin}</SelectItem>
                            {u.role !== "pendente" && <SelectItem value="pendente">Tirar o acesso</SelectItem>}
                          </SelectContent>
                        </Select>
                        {u.role === "professor" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="ml-auto mt-2 flex w-44"
                            aria-label={`Editar turmas de ${u.email}`}
                            onClick={() => handleRoleChange(u, "professor")}
                          >
                            Editar turmas
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground text-sm text-center py-8">
              {isError ? "Não foi possível carregar os usuários. Tente novamente." : "Nenhum usuário encontrado."}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="border-none shadow-sm bg-muted/30">
        <CardContent className="pt-6 space-y-2 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Sobre perfis e convites</p>
          <p>
            <strong>{PERFIS.funcionario}:</strong> alunos, matrículas, boletins e documentos. Não vê o financeiro.
          </p>
          <p>
            <strong>{PERFIS.professor}:</strong> início e boletim, só com os alunos das turmas marcadas pela Direção. Lança
            notas, mas não registra o resultado final.
          </p>
          <p>
            <strong>{PERFIS.admin}:</strong> acesso completo, incluindo o financeiro e a gestão de usuários.
          </p>
          <p className="pt-2">
            <strong>{PERFIS.pendente}:</strong> toda conta nova começa assim e não vê nada do sistema até a Direção
            definir o perfil aqui. O sistema não confere o nome nem o e-mail de quem cria a conta: antes de liberar,
            confirme com a própria pessoa que foi ela.
          </p>
        </CardContent>
      </Card>

      <AlertDialog open={!!pendingChange} onOpenChange={(open) => !open && setPendingChange(null)}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>{escolhendoTurmas ? `Turmas de ${pendingChange.name}` : pendingChange?.newRole === "pendente" ? `Tirar o acesso de ${pendingChange.name}?` : `Alterar perfil de ${pendingChange?.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingChange && EFEITO[pendingChange.newRole]}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {escolhendoTurmas && (
            <div className="grid grid-cols-2 gap-x-4">
              {TURMAS.map(nomeDaTurma).map((turma) => (
                <label key={turma} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted">
                  <Checkbox checked={pendingChange.turmas.includes(turma)} onCheckedChange={() => alternarTurma(turma)} />
                  {turma}
                </label>
              ))}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); if (pendingChange) changeRole.mutate(pendingChange); }}
              disabled={changeRole.isPending || (escolhendoTurmas && pendingChange.turmas.length === 0)}
            >
              {changeRole.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
