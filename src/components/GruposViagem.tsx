// Gerência dos grupos de viagem das 3 seções: criar, renomear, juntar, separar e apagar (os alertas nunca são apagados aqui).
import { useState } from "react";
import { BedDouble, ChevronRight, Loader2, Pencil, Plane, Plus, Ship, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGruposViagem, useMudarGrupos } from "@/lib/viagens";
import { grupoIgual, type AlertaGrupo, type GrupoViagem } from "@/lib/viagensPuro";

const ICONE = { voo: Plane, hotel: BedDouble, cruzeiro: Ship };
const NOVO = "__novo", FORA = "__fora", SEM = "__sem";
const qtd = (n: number) => `${n} ${n === 1 ? "alerta" : "alertas"}`;

export default function GruposViagem() {
  const { grupos, isLoading, isError, refetch } = useGruposViagem();
  const m = useMudarGrupos();
  const [aberto, setAberto] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [novo, setNovo] = useState<string | null>(null);
  const [nome, setNome] = useState<{ de: string; para: string } | null>(null);
  const [apagar, setApagar] = useState<string | null>(null);
  const [destino, setDestino] = useState("");
  const [nomeDestino, setNomeDestino] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const fazer = async (p: () => Promise<boolean>, msg: string) => {
    if (ocupado) return false;
    setOcupado(true);
    const ok = await p().catch(() => false);
    setOcupado(false);
    if (ok) toast.success(msg); else toast.error("Não consegui salvar. Tente de novo.");
    return ok;
  };
  const abrir = (k: string) => { setAberto(aberto === k ? null : k); setMarcados(new Set()); setDestino(""); setNomeDestino(""); setNome(null); setApagar(null); };
  if (isLoading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Carregando…</p>;
  if (isError) return <div className="space-y-2 rounded-[14px] border bg-card p-3.5 text-sm"><p>Não consegui carregar os grupos.</p><Button variant="outline" onClick={() => void refetch()}>Tentar de novo</Button></div>;

  const criar = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = novo?.trim(); if (!n) return void toast.error("Dê um nome para o grupo.");
    if (grupoIgual(n, grupos)) return void toast.error("Já existe um grupo com esse nome.");
    if (await fazer(() => m.criar(n), "Grupo criado.")) setNovo(null);
  };
  const renomear = async (e: React.FormEvent) => {
    e.preventDefault();
    const para = nome?.para.trim(); if (!nome || !para) return void toast.error("Dê um nome para o grupo.");
    if (para === nome.de) return setNome(null);
    const igual = grupoIgual(para, grupos), junta = igual && igual !== nome.de;
    if (await fazer(() => m.mudar(nome.de, junta ? igual : para), junta ? `Juntado com "${igual}".` : "Grupo renomeado.")) { setNome(null); setAberto(null); }
  };
  const mover = async (g: GrupoViagem) => {
    const quais: AlertaGrupo[] = g.alertas.filter((a) => marcados.has(a.id)), n = nomeDestino.trim();
    if (destino === NOVO && !n) return void toast.error("Dê um nome para o novo grupo.");
    const para = destino === FORA ? null : destino === NOVO ? grupoIgual(n, grupos) ?? n : destino;
    if (await fazer(() => m.mover(quais, para), para ? `Movido para "${para}".` : "Tirado do grupo.")) { setMarcados(new Set()); setDestino(""); setNomeDestino(""); }
  };

  return (
    <div className="space-y-2">
      {!grupos.length && novo === null && <p className="rounded-[14px] border border-dashed p-3.5 text-sm text-muted-foreground">Nenhum grupo ainda.</p>}
      <ul className="space-y-2">
        {grupos.map((g) => {
          const k = g.nome ?? SEM, on = aberto === k, todos = !!g.alertas.length && g.alertas.every((a) => marcados.has(a.id));
          return (
            <li key={k} className="rounded-[14px] border bg-card">
              <button type="button" aria-expanded={on} onClick={() => abrir(k)} className="flex min-h-12 w-full items-center gap-2 rounded-[14px] px-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className={`min-w-0 flex-1 truncate font-bold ${g.nome ? "" : "text-muted-foreground"}`}>{g.nome ?? "Sem grupo"}</span><span className="shrink-0 text-xs text-muted-foreground">{qtd(g.alertas.length)}</span>
                <ChevronRight className={`h-5 w-5 shrink-0 text-slate-600 transition-transform ${on ? "rotate-90" : ""}`} aria-hidden />
              </button>
              {on && (
                <div className="space-y-3 border-t px-3.5 py-3">
                  {g.nome && (nome?.de === g.nome ? (
                    <form onSubmit={renomear} className="flex gap-2"><Input aria-label="Novo nome do grupo" maxLength={60} autoFocus value={nome.para} onChange={(e) => setNome({ de: nome.de, para: e.target.value })} /><Button type="submit" disabled={ocupado}>Salvar</Button></form>
                  ) : apagar === g.nome ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="flex-1">Apagar o grupo? Os alertas continuam, sem grupo.</span><Button size="sm" variant="outline" onClick={() => setApagar(null)}>Não</Button>
                      <Button size="sm" variant="destructive" disabled={ocupado} onClick={() => void fazer(() => m.mudar(g.nome!, null), "Grupo apagado.").then((ok) => { if (ok) setAberto(null); })}>Apagar</Button></div>
                  ) : (
                    <div className="flex gap-2"><Button size="sm" variant="outline" className="flex-1" onClick={() => setNome({ de: g.nome!, para: g.nome! })}><Pencil className="mr-1 h-4 w-4" aria-hidden />Renomear</Button>
                      <Button size="sm" variant="outline" className="flex-1 text-destructive hover:text-destructive" onClick={() => setApagar(g.nome)}><Trash2 className="mr-1 h-4 w-4" aria-hidden />Apagar grupo</Button></div>
                  ))}
                  {g.alertas.length ? (
                    <>
                      <label className="flex min-h-9 items-center gap-2 text-xs font-semibold"><input type="checkbox" className="h-5 w-5" checked={todos} onChange={() => setMarcados(todos ? new Set() : new Set(g.alertas.map((a) => a.id)))} />Marcar todos</label>
                      <ul className="divide-y">
                        {g.alertas.map((a) => { const Icone = ICONE[a.secao]; return (
                          <li key={a.id}><label className="flex min-h-11 items-center gap-2 py-1 text-sm"><input type="checkbox" className="h-5 w-5 shrink-0" checked={marcados.has(a.id)} onChange={() => setMarcados((x) => { const n = new Set(x); if (!n.delete(a.id)) n.add(a.id); return n; })} />
                            <Icone className="h-4 w-4 shrink-0 text-primary" aria-hidden /><span className="min-w-0"><span className="block truncate font-medium">{a.nome}</span>{a.sub && <span className="block text-xs text-muted-foreground">{a.sub}</span>}</span></label></li>
                        ); })}
                      </ul>
                      {!!marcados.size && (
                        <div className="space-y-2 rounded-[10px] bg-muted p-2.5">
                          <div className="flex gap-2">
                            <select aria-label="Mover marcados para" className="h-11 min-w-0 flex-1 rounded-[10px] border border-input bg-card px-2.5 text-sm" value={destino} onChange={(e) => setDestino(e.target.value)}>
                              <option value="" disabled>Mover {marcados.size} para…</option>
                              {grupos.filter((x) => x.nome && x.nome !== g.nome).map((x) => <option key={x.nome} value={x.nome!}>{x.nome}</option>)}
                              <option value={NOVO}>+ Novo grupo</option>{g.nome && <option value={FORA}>Tirar do grupo</option>}
                            </select>
                            <Button type="button" className="h-11" disabled={!destino || ocupado} onClick={() => void mover(g)}>Mover</Button>
                          </div>
                          {destino === NOVO && <Input aria-label="Nome do novo grupo" maxLength={60} placeholder="Ex.: Férias julho" value={nomeDestino} onChange={(e) => setNomeDestino(e.target.value)} />}
                        </div>
                      )}
                    </>
                  ) : <p className="text-sm text-muted-foreground">Grupo vazio. Ele já aparece na lista "Viagem" ao criar um alerta.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {novo !== null ? (
        <form onSubmit={criar} className="flex gap-2"><Input aria-label="Nome do grupo" maxLength={60} autoFocus placeholder="Ex.: Férias julho" value={novo} onChange={(e) => setNovo(e.target.value)} /><Button type="submit" disabled={ocupado}>Criar</Button><Button type="button" variant="outline" onClick={() => setNovo(null)}>Cancelar</Button></form>
      ) : <Button variant="outline" className="h-11 w-full rounded-xl font-bold" onClick={() => setNovo("")}><Plus className="mr-1 h-4 w-4" aria-hidden />Novo grupo</Button>}
    </div>
  );
}
