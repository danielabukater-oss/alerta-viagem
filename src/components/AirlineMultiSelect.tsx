import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { cn } from "@/lib/utils";

type Props = { id?: string; options: string[][]; value: string[]; onChange: (v: string[]) => void };

/** Lista suspensa compacta com caixas de seleção para filtrar companhias (só na tela). */
export default function AirlineMultiSelect({ id, options, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const names = options.filter(([c]) => value.includes(c)).map(([, n]) => n);
  const summary = !value.length ? "Qualquer companhia" : value.length <= 2 ? names.join(", ") : `${value.length} selecionadas`;
  const toggle = (code: string) => onChange(value.includes(code) ? value.filter((v) => v !== code) : [...value, code]);
  const Box = ({ on }: { on: boolean }) => (
    <span className={cn("mr-2 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary", on ? "bg-primary text-primary-foreground" : "opacity-60")} aria-hidden>
      {on && <Check className="h-3 w-3" />}
    </span>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} className="w-full sm:w-72 justify-between font-normal">
          <span className="truncate">{summary}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[240px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Buscar companhia…" />
          <CommandList>
            <CommandEmpty>Nenhuma companhia encontrada.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="Qualquer companhia" onSelect={() => onChange([])}>
                <Box on={!value.length} />Qualquer companhia
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup>
              {options.map(([code, name]) => (
                <CommandItem key={code} value={`${name} ${code}`} onSelect={() => toggle(code)} aria-selected={value.includes(code)}>
                  <Box on={value.includes(code)} />{name} <span className="ml-auto text-xs text-muted-foreground">{code}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
