import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dataValida, hojeSP } from "@/lib/datas";

/** "Monitorar até" de um alerta, com calendário (antes era uma caixa do navegador pedindo AAAA-MM-DD). */
export default function PeriodoDialog({ atual, dica, onSalvar, onFechar }: {
  atual: string | null; dica: string; onSalvar: (d: string | null) => Promise<void>; onFechar: () => void;
}) {
  const [data, setData] = useState(atual ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const salvar = async (d: string) => {
    if (d && (!dataValida(d) || d < hojeSP())) return setErro("Escolha uma data a partir de hoje.");
    setSalvando(true);
    await onSalvar(d || null);
    setSalvando(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Monitorar até</DialogTitle>
          <DialogDescription>Depois dessa data o alerta é pausado sozinho. {dica}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="periodo-ate">Data</Label>
          <Input id="periodo-ate" type="date" min={hojeSP()} value={data} onChange={(e) => { setData(e.target.value); setErro(""); }} />
          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="flex-1" disabled={salvando} onClick={() => void salvar(data)}>Salvar período</Button>
          {atual && <Button variant="outline" disabled={salvando} onClick={() => void salvar("")}>Tirar a data</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
