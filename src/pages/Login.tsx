import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { GraduationCap, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

const codigo = (e: unknown) => (e as { code?: string } | null)?.code ?? "";

function erroAoEntrar(e: unknown): string {
  if (codigo(e) === "email_not_confirmed") return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
  return "Email ou senha incorretos. Verifique e tente novamente.";
}

function erroAoCriar(e: unknown): string {
  switch (codigo(e)) {
    case "user_already_exists":
    case "email_exists":
      return "Não foi possível criar a conta com este e-mail. Se você já tem conta, tente entrar.";
    case "weak_password":
      return "Escolha uma senha mais forte, com pelo menos 6 caracteres.";
    case "email_address_invalid":
      return "Este e-mail não é válido. Verifique e tente novamente.";
    case "over_email_send_rate_limit":
      return "Muitas contas criadas agora há pouco. Tente de novo em uma hora.";
    case "email_address_not_authorized":
    case "signup_disabled":
      return "O cadastro ainda não está disponível para este e-mail. Fale com a Direção.";
    default:
      return "Não foi possível criar a conta. Tente novamente em alguns instantes ou fale com a Direção.";
  }
}

export default function Login() {
  const navigate = useNavigate();
  const { signIn, signUp } = useAuth();
  const [criando, setCriando] = useState(false);
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (criando) {
      const { error } = await signUp(email.trim(), password, nome.trim());
      setLoading(false);
      if (error) return void toast.error(erroAoCriar(error));
      setPassword("");
      setEnviadoPara(email.trim());
      return;
    }

    const { error } = await signIn(email, password);

    if (error) {
      toast.error(erroAoEntrar(error));
      setLoading(false);
    } else {
      navigate("/");
    }
  };

  const trocarModo = (criar: boolean) => {
    setCriando(criar);
    setEnviadoPara(null);
    setPassword("");
    setShowPassword(false);
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Form */}
      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <Card className="w-full max-w-md border-none shadow-none">
          <CardHeader className="space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-primary flex items-center justify-center">
              <GraduationCap className="h-7 w-7 text-primary-foreground" />
            </div>
            <div>
              <CardTitle className="text-2xl font-bold">Zenite</CardTitle>
              <CardDescription className="mt-1">
                I. I. Tia Neuma · Sistema de Gestão Escolar
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {enviadoPara ? (
              <div role="status" className="space-y-3 text-center text-sm">
                <MailCheck className="mx-auto h-10 w-10 text-primary" />
                <p className="text-base font-semibold">Confira seu e-mail</p>
                <p className="text-muted-foreground">
                  Enviamos um link de confirmação para <strong>{enviadoPara}</strong>. Depois de confirmar, a Direção
                  precisa liberar o seu acesso.
                </p>
                <p className="text-muted-foreground">Não chegou? Veja o spam ou, se você já tem conta, tente entrar.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {criando && (
                  <div className="space-y-2">
                    <label htmlFor="nome" className="text-sm font-medium">
                      Nome completo
                    </label>
                    <Input
                      id="nome"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      required
                      pattern=".*\S.*"
                      maxLength={100}
                      autoComplete="name"
                      className="h-11"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <label htmlFor="email" className="text-sm font-medium">
                    Email
                  </label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className="h-11"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="password" className="text-sm font-medium">
                    Senha
                  </label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={criando ? 6 : undefined}
                      autoComplete={criando ? "new-password" : "current-password"}
                      className="h-11 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {criando && <p className="text-xs text-muted-foreground">Pelo menos 6 caracteres.</p>}
                </div>
                <Button type="submit" className="w-full h-11" disabled={loading}>
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    criando ? "Criar conta" : "Entrar"
                  )}
                </Button>
              </form>
            )}
            <Button type="button" variant="link" className="mt-2 w-full" onClick={() => trocarModo(!criando)}>
              {criando ? "Já tenho conta: entrar" : "Criar conta"}
            </Button>
            <p className="mt-4 text-center text-sm text-muted-foreground">
              Zenite — I. I. Tia Neuma · {new Date().getFullYear()}
            </p>
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Acesso restrito à equipe da escola. Conta nova precisa ser liberada pela Direção.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Right Side - Decorative */}
      <div className="hidden lg:flex flex-1 bg-gradient-to-br from-primary via-primary/90 to-[#EF7F2D]/80 items-center justify-center p-12 relative overflow-hidden">
        <div className="relative z-10 text-center text-primary-foreground max-w-md">
          <GraduationCap className="h-24 w-24 mx-auto mb-6 opacity-90" />
          <h2 className="text-3xl font-bold mb-4">Gestão Escolar Simplificada</h2>
          <p className="text-lg opacity-90">
            Matrículas, mensalidades e documentos em um só lugar.
          </p>
        </div>
      </div>
    </div>
  );
}
