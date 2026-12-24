import { useState } from "react";
import { Home, Users, FileText, LogOut, Package, ShoppingCart, UserCog, BookOpenCheck, Wallet, LucideIcon } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarHeader,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { toast } from "sonner";

interface NavItem {
  title: string;
  url: string;
  icon: LucideIcon;
}

const inicioItems: NavItem[] = [{ title: "Início", url: "/", icon: Home }];

const academicoItems: (NavItem & { equipe?: boolean })[] = [
  { title: "Alunos", url: "/alunos", icon: Users, equipe: true },
  { title: "Boletim", url: "/boletim", icon: BookOpenCheck },
  { title: "Documentos", url: "/documentos", icon: FileText, equipe: true },
];

const financeiroItems: NavItem[] = [
  { title: "Mensalidades", url: "/financeiro/mensalidades", icon: Wallet },
  { title: "Vendas", url: "/financeiro/vendas", icon: ShoppingCart },
  { title: "Produtos", url: "/financeiro/produtos", icon: Package },
];

const adminItems: NavItem[] = [{ title: "Usuários", url: "/admin/usuarios", icon: UserCog }];

// Recolhido, o texto some mas continua ocupando a altura: os ícones não saem do lugar.
const fadeText = "whitespace-nowrap transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0";

function NavGroup({ label, items }: { label?: string; items: NavItem[] }) {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();

  return (
    <SidebarGroup>
      {label && (
        <p className={`px-2 py-2 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/50 ${fadeText}`}>
          {label}
        </p>
      )}
      <SidebarGroupContent>
        <SidebarMenu className="space-y-1">
          {items.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                asChild
                className="h-10 md:h-8"
                isActive={item.url === "/" ? pathname === "/" : pathname.startsWith(item.url)}
              >
                <NavLink
                  to={item.url}
                  end={item.url === "/"}
                  onClick={() => setOpenMobile(false)}
                  className="hover:bg-sidebar-accent/80 rounded-lg"
                  activeClassName="bg-sidebar-accent text-sidebar-primary-foreground font-medium shadow-md"
                >
                  <item.icon />
                  <span className={fadeText}>{item.title}</span>
                </NavLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar() {
  const { setOpen } = useSidebar();
  const { signOut, role } = useAuth();
  const daEquipe = role === "admin" || role === "funcionario";
  const [hovered, setHovered] = useState(false);

  const handleLogout = async () => {
    await signOut();
    toast.success("Logout realizado com sucesso");
  };

  return (
    <Sidebar
      collapsible="icon"
      overlay
      className="z-20 border-r-0 shadow-xl"
      // Só mouse: no toque, abrir aqui consumiria o primeiro toque no link.
      // "Move", e não "Enter": abre também se o mouse já estava em cima ao carregar a página.
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || hovered) return;
        setHovered(true);
        setOpen(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
        setOpen(false);
      }}
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) setOpen(true);
      }}
      onBlur={(e) => {
        if (!hovered && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <SidebarHeader className="h-16 shrink-0 justify-center overflow-hidden px-3">
        <div className={`flex items-center gap-2.5 ${fadeText}`}>
          <img src="/logo.png" alt="" className="h-12 w-12 shrink-0 rounded-lg bg-white object-contain p-0.5" />
          <p className="text-[15px] font-semibold leading-tight text-white">
            Instituto Infantil
            <br />
            Tia Neuma
          </p>
        </div>
      </SidebarHeader>
      <SidebarContent className="py-4 flex flex-col md:justify-center overflow-x-hidden">
        <NavGroup items={inicioItems} />
        <SidebarSeparator className="mx-4" />
        <NavGroup label="Acadêmico" items={academicoItems.filter((i) => daEquipe || !i.equipe)} />
        {role === "admin" && (
          <>
            <SidebarSeparator className="mx-4" />
            <NavGroup label="Financeiro" items={financeiroItems} />
            <SidebarSeparator className="mx-4" />
            <NavGroup label="Direção" items={adminItems} />
          </>
        )}
      </SidebarContent>
      <SidebarFooter className="border-t border-white/10 overflow-hidden">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="rounded-lg text-sidebar-foreground/80 hover:text-white"
              onClick={handleLogout}
            >
              <LogOut />
              <span className={fadeText}>Sair</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className={`text-xs text-sidebar-foreground/60 text-center ${fadeText}`}>Zenite v1.0.0</div>
      </SidebarFooter>
    </Sidebar>
  );
}
