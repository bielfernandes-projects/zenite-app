import { beforeEach, expect, it, vi } from "vitest";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";

const auth = vi.hoisted(() => ({ role: "funcionario" }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: auth.role, signOut: vi.fn() }) }));

// O jsdom não tem PointerEvent: o tipo do ponteiro precisa ser posto à mão.
const mover = (el: Element, pointerType: string) => {
  const ev = createEvent.pointerMove(el);
  Object.defineProperty(ev, "pointerType", { value: pointerType });
  fireEvent(el, ev);
};
const estado = () => screen.getByText("Alunos").closest("[data-state][data-side]")!.getAttribute("data-state");

const abrir = () => render(<MemoryRouter><SidebarProvider defaultOpen={false}><AppSidebar /></SidebarProvider></MemoryRouter>);

beforeEach(() => {
  auth.role = "funcionario";
  abrir();
});

it("abre com o mouse em cima e recolhe ao sair", () => {
  const link = screen.getByRole("link", { name: "Alunos" });
  expect(estado()).toBe("collapsed");
  mover(link, "mouse");
  expect(estado()).toBe("expanded");
  fireEvent.pointerOut(link, { relatedTarget: document.body });
  expect(estado()).toBe("collapsed");
});

it("não abre no toque, para o primeiro toque já navegar", () => {
  mover(screen.getByRole("link", { name: "Alunos" }), "touch");
  expect(estado()).toBe("collapsed");
});

it("importar fica dentro de Alunos, fora do menu", () => {
  expect(screen.queryByRole("link", { name: "Importar" })).toBeNull();
});

it("financeiro só aparece para admin", () => {
  for (const nome of ["Mensalidades", "Vendas", "Produtos"]) expect(screen.queryByRole("link", { name: nome })).toBeNull();
  cleanup();
  auth.role = "admin";
  abrir();
  for (const nome of ["Mensalidades", "Vendas", "Produtos"]) expect(screen.getByRole("link", { name: nome })).toBeInTheDocument();
});

it("professor(a) só vê Início e Boletim", () => {
  cleanup();
  auth.role = "professor";
  abrir();
  expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Início", "Boletim"]);
});

it("agrupa o menu em Início, Acadêmico, Financeiro e Direção", () => {
  cleanup();
  auth.role = "admin";
  abrir();
  const textos = [...document.querySelectorAll("[data-sidebar=group]")].map((g) => [...g.querySelectorAll("p, a")].map((e) => e.textContent));
  expect(textos).toEqual([
    ["Início"],
    ["Acadêmico", "Alunos", "Boletim", "Documentos"],
    ["Financeiro", "Mensalidades", "Vendas", "Produtos"],
    ["Direção", "Usuários"],
  ]);
});
