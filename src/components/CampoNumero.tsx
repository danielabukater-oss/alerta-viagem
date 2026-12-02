// Campo de número inteiro que deixa apagar e digitar à vontade (inclusive no celular):
// o texto fica livre enquanto a pessoa digita; o valor só é corrigido (mín./máx.) ao sair do campo.
// Botões − e + ajudam no celular.
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";

interface Props {
  id?: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  "aria-label"?: string;
  className?: string;
  /** Mostra os botões − e + (padrão: sim). */
  botoes?: boolean;
}

const limitar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

export default function CampoNumero({ id, value, onChange, min, max, className = "", botoes = true, ...rest }: Props) {
  const [texto, setTexto] = useState(String(value));

  // Valor mudou por fora (botão, reset): atualiza o texto, sem atrapalhar quem está digitando.
  useEffect(() => {
    setTexto((t) => (t.trim() !== "" && Number(t) === value ? t : String(value)));
  }, [value]);

  const digitar = (t: string) => {
    const limpo = t.replace(/[^\d]/g, "").slice(0, 3);
    setTexto(limpo);
    const n = Number(limpo);
    if (limpo !== "" && n >= min && n <= max) onChange(n);
  };
  const corrigir = () => {
    const n = texto.trim() === "" ? value : limitar(Number(texto), min, max);
    setTexto(String(n));
    if (n !== value) onChange(n);
  };
  const passo = (d: number) => {
    const n = limitar((texto.trim() === "" ? value : Number(texto)) + d, min, max);
    setTexto(String(n));
    onChange(n);
  };

  const campo = (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      value={texto}
      onChange={(e) => digitar(e.target.value)}
      onBlur={corrigir}
      onFocus={(e) => e.target.select()}
      aria-label={rest["aria-label"]}
      className={`text-center ${botoes ? "min-w-[2rem] rounded-none border-x-0 px-0" : ""} ${className}`}
    />
  );
  if (!botoes) return campo;
  const btn = "flex h-10 w-8 shrink-0 items-center justify-center border border-input bg-muted/40 text-foreground disabled:opacity-40";
  return (
    <div className="flex min-w-0">
      <button type="button" className={`${btn} rounded-l-md`} aria-label="Diminuir" disabled={value <= min} onClick={() => passo(-1)}><Minus className="h-3.5 w-3.5" aria-hidden /></button>
      {campo}
      <button type="button" className={`${btn} rounded-r-md`} aria-label="Aumentar" disabled={value >= max} onClick={() => passo(1)}><Plus className="h-3.5 w-3.5" aria-hidden /></button>
    </div>
  );
}
