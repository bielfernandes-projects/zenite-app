import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { formatarNota, lerNota, mascararNota } from "@/lib/boletim";
import { cn } from "@/lib/utils";

interface CampoNotaProps {
  rotulo: string;
  valor: number | null;
  media: number;
  disabled?: boolean;
  onSalvar: (valor: number | null) => Promise<unknown>;
}

/** Célula de nota: salva ao sair do campo e guarda o que foi digitado se algo der errado. */
export function CampoNota({ rotulo, valor, media, disabled, onSalvar }: CampoNotaProps) {
  const [texto, setTexto] = useState(formatarNota(valor));
  const [erro, setErro] = useState<string | null>(null);
  // Enquanto houver algo digitado ou não salvo, o valor de fora não apaga o texto
  const pendente = useRef(false);
  const digitacao = useRef(0);

  useEffect(() => {
    if (!pendente.current) setTexto(formatarNota(valor));
  }, [valor]);

  const salvar = async () => {
    if (!pendente.current) return;
    const lida = lerNota(texto);
    if (lida === undefined) return setErro("Use uma nota de 0 a 10, com uma casa decimal");
    setTexto(formatarNota(lida));
    setErro(null);
    if (lida === valor) { pendente.current = false; return; }
    const enviada = digitacao.current;
    try {
      await onSalvar(lida);
      // Se a pessoa já voltou e digitou outra nota, ela ainda precisa ser salva
      if (digitacao.current === enviada) pendente.current = false;
    } catch {
      setErro("Não foi salva. Clique no campo e saia dele para tentar de novo");
    }
  };

  // Enter pula para o próximo campo, como em uma planilha
  const aoTeclar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const campos = [...(e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>("input:not(:disabled)") ?? [])];
    const proximo = campos[campos.indexOf(e.currentTarget) + 1];
    if (proximo) proximo.focus();
    else e.currentTarget.blur();
  };

  return (
    <input
      aria-label={rotulo}
      aria-invalid={!!erro}
      title={erro ?? undefined}
      inputMode="decimal"
      autoComplete="off"
      maxLength={5}
      value={texto}
      disabled={disabled}
      onChange={(e) => { pendente.current = true; digitacao.current++; setTexto(mascararNota(e.target.value)); }}
      onFocus={(e) => e.target.select()}
      onBlur={salvar}
      onKeyDown={aoTeclar}
      className={cn(
        "h-9 w-11 rounded-md border border-input bg-background text-center text-sm tabular-nums outline-none transition-colors",
        "focus:border-ring focus:ring-2 focus:ring-ring/30 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-transparent",
        valor !== null && valor < media && "text-destructive",
        erro && "border-destructive bg-destructive/10 ring-1 ring-destructive",
      )}
    />
  );
}
