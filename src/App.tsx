import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, UserRole } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AppLayout } from "@/components/AppLayout";
import Dashboard from "./pages/Dashboard";
import Students from "./pages/Students";
import Documents from "./pages/Documents";
import StudentProfile from "./pages/StudentProfile";
import Products from "./pages/Products";
import Sales from "./pages/Sales";
import ImportStudents from "./pages/ImportStudents";
import Profile from "./pages/Profile";
import NotFound from "./pages/NotFound";
import Login from "./pages/Login";
import Boletim from "./pages/Boletim";
import BoletimConfig from "./pages/BoletimConfig";
import Mensalidades from "./pages/Mensalidades";
import AdminUsers from "./pages/AdminUsers";

const queryClient = new QueryClient();

/** Páginas que o professor(a) não abre. */
const EQUIPE: UserRole[] = ["admin", "funcionario"];

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/alunos" element={<ProtectedRoute roles={EQUIPE}><Students /></ProtectedRoute>} />
                <Route path="/alunos/:id" element={<ProtectedRoute roles={EQUIPE}><StudentProfile /></ProtectedRoute>} />
                <Route path="/boletim" element={<Boletim />} />
                <Route path="/boletim/configuracao" element={<ProtectedRoute roles={EQUIPE}><BoletimConfig /></ProtectedRoute>} />
                <Route path="/documentos" element={<ProtectedRoute roles={EQUIPE}><Documents /></ProtectedRoute>} />
                <Route path="/alunos/importar" element={<ProtectedRoute roles={EQUIPE}><ImportStudents /></ProtectedRoute>} />
                <Route path="/importar" element={<Navigate to="/alunos/importar" replace />} />
                <Route path="/perfil" element={<Profile />} />
                <Route path="/financeiro/mensalidades" element={<ProtectedRoute roles={["admin"]}><Mensalidades /></ProtectedRoute>} />
                <Route path="/financeiro/produtos" element={<ProtectedRoute roles={["admin"]}><Products /></ProtectedRoute>} />
                <Route path="/financeiro/vendas" element={<ProtectedRoute roles={["admin"]}><Sales /></ProtectedRoute>} />
                <Route
                  path="/admin/usuarios"
                  element={
                    <ProtectedRoute roles={["admin"]}>
                      <AdminUsers />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
