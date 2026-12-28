import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { PERFIS } from "@/lib/constants";
import { supabase } from "@/lib/supabase";

export type UserRole = keyof typeof PERFIS | null;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: UserRole;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** undefined = não deu para consultar. Conta sem perfil nenhum é tratada como pendente. */
async function fetchRole(userId: string): Promise<UserRole | undefined> {
  const { data, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    if (import.meta.env.DEV) console.error("Erro ao buscar role:", error);
    return undefined;
  }
  return (data?.role as UserRole) ?? "pendente";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [loading, setLoading] = useState(true);
  const contaAtual = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const safetyTimeout = setTimeout(() => {
      if (!cancelled) {
        if (import.meta.env.DEV) console.warn("AuthProvider: safety timeout reached, forcing loading=false");
        setLoading(false);
      }
    }, 10000);

    const aplicar = async (session: Session | null) => {
      const id = session?.user?.id ?? null;
      if (id !== contaAtual.current) {
        // Outra conta: nada aparece até saber o perfil dela
        contaAtual.current = id;
        setRole(null);
        setLoading(!!id);
      }
      setSession(session);
      setUser(session?.user ?? null);
      if (!id) return;
      const r = await fetchRole(id);
      if (cancelled || contaAtual.current !== id) return;
      // Internet oscilou: mantém o perfil já conhecido. Quem decide os dados é o banco.
      if (r !== undefined) setRole(r);
      setLoading(false);
    };

    let subscription: { unsubscribe: () => void } | null = null;

    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (cancelled) return;
        await aplicar(session);
      } catch (e) {
        if (import.meta.env.DEV) console.error("AuthProvider.getSession error:", e);
      } finally {
        if (!cancelled) {
          clearTimeout(safetyTimeout);
          setLoading(false);
        }
      }

      if (cancelled) return;

      const { data: { subscription: sub } } = supabase.auth.onAuthStateChange(async (_event, session) => {
        if (cancelled) return;
        await aplicar(session);
      });
      subscription = sub;
    })();

    return () => {
      cancelled = true;
      clearTimeout(safetyTimeout);
      subscription?.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error };
  };

  const signUp = async (email: string, password: string, displayName?: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: displayName ? { data: { display_name: displayName } } : undefined,
    });
    return { error };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setRole(null);
    // No mesmo computador, a próxima conta não pode ver o que a anterior carregou
    queryClient.clear();
  };

  return (
    <AuthContext.Provider value={{ user, session, role, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
