// Famílias (Daniel, 29/12/2026): em Conta › Meus padrões, com cadastro simples: nome, adultos e crianças. Uma é a padrão.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import CampoNumero from "@/components/CampoNumero";
import CriancasIdades, { idadesOk } from "@/components/CriancasIdades";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useSalvarPerfil } from "@/lib/salvarPerfil";
import { resumoFamilia } from "@/lib/familiaPura";
import { tabelaFamilias, useFamilias, type Familia } from "@/lib/familias";

type Rascunho = Omit<Familia, "id"> & { id: string | null };

export default function Familias() {
  const { user } = useAuth();
  const { data: perfil } = useProfile(), salvarPerfil = useSalvarPerfil();
  const qc = useQueryClient();
  const { data: familias, isLoading, isError, refetch } = useFamilias();
  const [r, setR] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const nova = () => setR({ id: null, nome: `Família ${(familias?.length ?? 0) + 1}`, adultos: 2, idades: [] });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["familias"] });

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!r || !user || salvando) return;
    const nome = r.nome.trim();
    if (!nome) return void toast.error("Dê um nome para a família.");
    if (!idadesOk(r.idades)) return void toast.error("Escolha a idade de cada criança.");
    setSalvando(true);
    const linha = { nome, adultos: r.adultos, idades: r.idades };
    const { data: criada, error } = r.id ? await tabelaFamilias().update(linha).eq("id", r.id) : await tabelaFamilias().insert({ ...linha, user_id: user.id }).select("id").single();
    setSalvando(false);
    if (error) return void toast.error(/Limite/.test(error.message) ? "Limite de 20 famílias atingido." : "Não consegui salvar. Tente de novo.");
    // A primeira família já vira a padrão (um clique a menos).
    if (!r.id && criada?.id && !perfil?.default_family) await salvarPerfil({ default_family: criada.id });
    toast.success("Família salva.");
    setR(null);
    void recarregar();
  };
  const excluir = async (id: string) => {
    const { error } = await tabelaFamilias().delete().eq("id", id);
    setExcluindo(null);
    if (error) return void toast.error("Não consegui excluir. Tente de novo.");
    if (r?.id === id) setR(null);
    void recarregar();
  };

  const formulario = r && (
    <form onSubmit={salvar} className="space-y-3 rounded-[14px] border border-primary bg-card p-3.5">
      <div><Label htmlFor="fam-nome">Nome</Label><Input id="fam-nome" maxLength={40} value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} /></div>
      <div className="flex items-center justify-between gap-3"><Label htmlFor="fam-adultos">Adultos</Label>
        <div className="w-32 shrink-0"><CampoNumero id="fam-adultos" min={1} max={12} value={r.adultos} onChange={(adultos) => setR((x) => x && { ...x, adultos })} /></div></div>
      <CriancasIdades id="fam-criancas" idades={r.idades} onChange={(idades) => setR((x) => x && { ...x, idades })} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={() => setR(null)}>Cancelar</Button>
        <Button type="submit" disabled={salvando}>{salvando && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}Salvar</Button>
      </div>
    </form>
  );

  return (
    <div className="space-y-3">
        {isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Carregando…</p>
          : isError ? <div className="space-y-2 rounded-[14px] border bg-card p-3.5 text-sm"><p>Não consegui carregar as famílias.</p><Button variant="outline" onClick={() => void refetch()}>Tentar de novo</Button></div>
          : <>
            <ul className="space-y-2">
              {(familias ?? []).map((f) => (
                <li key={f.id}>
                  {r?.id === f.id ? formulario : (
                    <div className="space-y-2 rounded-[14px] border bg-card p-3.5">
                      <div className="flex items-center gap-3">
                        <button type="button" aria-pressed={perfil?.default_family === f.id} aria-label={perfil?.default_family === f.id ? `${f.nome} é a padrão; tocar para tirar` : `Usar ${f.nome} como padrão`} className="-m-1.5 flex h-11 w-9 shrink-0 items-center justify-center"
                          onClick={() => void salvarPerfil({ default_family: perfil?.default_family === f.id ? null : f.id })}><Star className={`h-6 w-6 ${perfil?.default_family === f.id ? "fill-amber-400 text-amber-600" : "text-slate-400"}`} aria-hidden /></button>
                        <div className="min-w-0 flex-1"><p className="truncate font-bold">{f.nome}</p><p className="text-xs text-muted-foreground">{perfil?.default_family === f.id ? "Padrão · " : ""}{resumoFamilia(f)}</p></div>
                        <Button size="icon" variant="outline" aria-label={`Editar ${f.nome}`} onClick={() => { setExcluindo(null); setR({ ...f }); }}><Pencil className="h-4 w-4" aria-hidden /></Button>
                        <Button size="icon" variant="outline" className="text-destructive hover:text-destructive" aria-label={`Excluir ${f.nome}`} onClick={() => setExcluindo(f.id)}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                      </div>
                      {excluindo === f.id && (
                        <div className="flex flex-wrap items-center gap-2 border-t pt-2 text-sm"><span className="flex-1">Excluir esta família? Seus alertas não mudam.</span>
                          <Button size="sm" variant="outline" onClick={() => setExcluindo(null)}>Não</Button>
                          <Button size="sm" variant="destructive" onClick={() => void excluir(f.id)}>Excluir</Button></div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {r && !r.id ? formulario : <Button variant="outline" className="h-11 w-full rounded-xl font-bold" onClick={nova}><Plus className="mr-1 h-4 w-4" aria-hidden />Nova família</Button>}
          </>}
    </div>
  );
}
