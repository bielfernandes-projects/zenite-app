import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const COR: Record<string, string> = {
  Aprovado: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Reprovado: "bg-red-100 text-red-800 border-red-200",
  Recuperação: "bg-amber-100 text-amber-800 border-amber-200",
  "Re-recuperação": "bg-orange-100 text-orange-800 border-orange-200",
  Transferido: "bg-sky-100 text-sky-800 border-sky-200",
};

export const Selo = ({ texto }: { texto: string }) => (
  <Badge variant="outline" className={cn("whitespace-nowrap", COR[texto] ?? "bg-muted text-muted-foreground")}>{texto}</Badge>
);
