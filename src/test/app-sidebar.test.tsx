import { beforeEach, expect, it, vi } from "vitest";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "funcionario", signOut: vi.fn() }) }));

// O jsdom não tem PointerEvent: o tipo do ponteiro precisa ser posto à mão.
const mover = (el: Element, pointerType: string) => {
  const ev = createEvent.pointerMove(el);
  Object.defineProperty(ev, "pointerType", { value: pointerType });
  fireEvent(el, ev);
};
const estado = () => screen.getByText("Alunos").closest("[data-state][data-side]")!.getAttribute("data-state");

beforeEach(() => {
  render(<MemoryRouter><SidebarProvider defaultOpen={false}><AppSidebar /></SidebarProvider></MemoryRouter>);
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
