import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StudentForm } from "@/components/StudentForm";

vi.hoisted(() => { process.env.TZ = "America/Fortaleza"; });
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "admin" }) }));

// 22h de 5 de março em Fortaleza já é dia 6 em UTC
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-06T01:00:00Z") }); });
afterEach(() => { vi.useRealTimers(); });

it("cadastro feito à noite sugere a data de hoje, não a de amanhã", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudentForm open onOpenChange={() => {}} student={null} onSave={() => {}} />
    </QueryClientProvider>,
  );
  expect(screen.getByLabelText(/Data da 1ª Matrícula/)).toHaveValue("2026-03-05");
});
