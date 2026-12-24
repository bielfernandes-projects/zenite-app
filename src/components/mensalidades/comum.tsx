import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { logOperacao } from "@/lib/api";
import { erroMensalidade } from "@/lib/mensalidadesApi";
import type { SituacaoAluno, SituacaoParcela } from "@/lib/mensalidades";
import { cn } from "@/lib/utils";

export const COR: Record<SituacaoParcela | SituacaoAluno, string> = {
  Paga: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Adimplente: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Parcial: "bg-amber-100 text-amber-900 border-amber-200",
  "Em atraso": "bg-red-100 text-red-800 border-red-200",
  Inadimplente: "bg-red-100 text-red-800 border-red-200",
  "A vencer": "bg-background text-muted-foreground border-border",
  Isenta: "bg-sky-100 text-sky-800 border-sky-200",
  Diluída: "bg-sky-100 text-sky-800 border-sky-200",
  "Sem valor": "bg-muted text-muted-foreground border-border",
};

export const Selo = ({ texto }: { texto: SituacaoParcela | SituacaoAluno }) => (
  <Badge variant="outline" className={cn("whitespace-nowrap", COR[texto])}>{texto}</Badge>
);

/** Grava e atualiza todas as telas que mostram a matrícula. */
export function useGravar(aoTerminar?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always", // sem internet, avisa na hora em vez de esperar calado
    mutationFn: ({ acao }: { acao: () => Promise<unknown>; sucesso: string }) => acao(),
    onSuccess: async (_, { sucesso }) => {
      await queryClient.invalidateQueries({ queryKey: ["matriculas"] });
      toast.success(sucesso);
      aoTerminar?.();
    },
    onError: (e) => toast.error(erroMensalidade(e)),
  });
}

export async function abrirPDF(gerar: () => Promise<Blob>, registroId: string | undefined, tipo: string) {
  try {
    const url = URL.createObjectURL(await gerar());
    if (!window.open(url, "_blank")) toast.error("O navegador bloqueou a janela do relatório. Permita pop-ups para este site.");
    void logOperacao("PDF_GENERATED", "matriculas", registroId, { tipo });
  } catch {
    toast.error("Não foi possível gerar o relatório. Tente novamente em alguns instantes.");
  }
}
