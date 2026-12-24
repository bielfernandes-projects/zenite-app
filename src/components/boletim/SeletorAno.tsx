import { useSearchParams } from "react-router-dom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ANOS_BOLETIM } from "@/lib/boletimApi";
import { CURRENT_YEAR } from "@/lib/constants";

/** O ano fica no endereço, para o boletim e a configuração abrirem no mesmo. */
export function useAnoBoletim(anos: number[] = ANOS_BOLETIM) {
  const [params, setParams] = useSearchParams();
  const lido = Number(params.get("ano"));
  const ano = anos.includes(lido) ? lido : CURRENT_YEAR;
  return [ano, (novo: number) => setParams({ ano: String(novo) }, { replace: true })] as const;
}

export function SeletorAno({ ano, onChange, anos = ANOS_BOLETIM }: { ano: number; anos?: number[]; onChange: (ano: number) => void }) {
  return (
    <Select value={String(ano)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger aria-label="Ano letivo" className="w-28 rounded-lg"><SelectValue /></SelectTrigger>
      <SelectContent>
        {anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
