import { Navigate, useLocation } from "react-router-dom";
import { useAuth, UserRole } from "@/contexts/AuthContext";
import { PERFIS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
  roles?: UserRole[];
}

export function ProtectedRoute({ children, roles }: ProtectedRouteProps) {
  const { user, role, loading, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!role) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-md">
          <h1 className="text-2xl font-bold text-foreground">Não foi possível confirmar o seu acesso</h1>
          <p className="text-muted-foreground">Verifique a internet e tente de novo.</p>
          <div className="flex justify-center gap-3">
            <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
            <Button variant="outline" onClick={() => signOut()}>Sair</Button>
          </div>
        </div>
      </div>
    );
  }

  if (role === "pendente") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center space-y-4 max-w-md">
          <h1 className="text-2xl font-bold text-foreground">Conta aguardando liberação</h1>
          <p className="text-muted-foreground">
            A Direção precisa liberar o seu acesso. Avise que você está aguardando, com o e-mail {user.email}.
          </p>
          <div className="flex justify-center gap-3">
            <Button onClick={() => window.location.reload()}>Verificar de novo</Button>
            <Button variant="outline" onClick={() => signOut()}>Sair</Button>
          </div>
        </div>
      </div>
    );
  }

  if (roles && roles.length > 0 && !roles.includes(role)) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center space-y-2 max-w-md">
          <h1 className="text-2xl font-bold text-foreground">Acesso negado</h1>
          <p className="text-muted-foreground">
            Esta página é só para {roles.map((r) => (r ? PERFIS[r] : "")).join(" ou ")}.
            Seu perfil atual é {role ? PERFIS[role] : "(sem perfil)"}. Se precisar de acesso, fale com a Direção.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
