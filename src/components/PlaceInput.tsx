import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Globe, Building2, Plane, Loader2 } from "lucide-react";
import { REGIONS } from "@/lib/regions";

export type PlacePick = { code: string; kind: "city" | "airport" | "region" | "typed" };
type Place = { code: string; name: string; type: string; country_name?: string; city_name?: string; weight?: number; state_code?: string | null };

/** Ordena por weight, remove homônimos fracos (<30% do maior) e itens sem weight quando houver alternativas. */
export function rankPlaces(list: Place[]): Place[] {
  const sorted = [...list].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
  const withW = sorted.filter((p) => (p.weight ?? 0) > 0);
  const base = withW.length ? withW : sorted;
  const top = new Map<string, number>();
  for (const p of base) { const k = norm(p.type === "airport" ? p.city_name || p.name : p.name); if (!top.has(k)) top.set(k, p.weight ?? 0); }
  return base.filter((p) => { const k = norm(p.type === "airport" ? p.city_name || p.name : p.name); const m = top.get(k) ?? 0; return (p.weight ?? 0) >= m * 0.3; });
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const PlaceInput = ({
  id, placeholder, text, onText, onPick, withRegions = false,
}: {
  id: string; placeholder: string; text: string;
  onText: (t: string) => void; onPick: (p: PlacePick | null, label: string) => void; withRegions?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) { ++reqId.current; setPlaces([]); return; } // invalida respostas ainda a caminho
    const my = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`https://autocomplete.travelpayouts.com/places2?term=${encodeURIComponent(q)}&locale=pt&types[]=city&types[]=airport`);
        const d = await r.json();
        if (my === reqId.current) setPlaces(Array.isArray(d) ? rankPlaces(d).slice(0, 8) : []);
      } catch { if (my === reqId.current) setPlaces([]); }
      finally { if (my === reqId.current) setLoading(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const q = norm(text.trim());
  const regions = withRegions ? Object.entries(REGIONS).filter(([, r]) => !q || norm(r.label).includes(q)) : [];

  const pick = (p: PlacePick, label: string) => { onPick(p, label); setOpen(false); };
  const item = "w-full text-left px-3 py-2 text-sm hover:bg-muted flex items-start gap-2 min-w-0";

  return (
    <div className="relative">
      <Input id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} autoComplete="off"
        placeholder={placeholder} value={text}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          const v = e.target.value;
          onText(v);
          setOpen(true);
          onPick(/^[A-Za-z]{3}$/.test(v.trim()) ? { code: v.trim().toUpperCase(), kind: "typed" } : null, v);
        }} />
      {loading && <Loader2 className="w-4 h-4 animate-spin absolute right-3 top-3 text-muted-foreground" aria-hidden />}
      {open && (regions.length > 0 || places.length > 0) && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 w-full max-h-72 overflow-auto rounded-md border bg-popover text-popover-foreground shadow-md py-1">
          {regions.map(([key, r]) => (
            <li key={key} role="option" aria-selected={false}>
              <button type="button" className={item} onMouseDown={(e) => e.preventDefault()} onClick={() => pick({ code: key, kind: "region" }, r.label)}>
                <Globe className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0">{r.label} <span className="text-muted-foreground">({r.codes.length} cidades)</span></span>
              </button>
            </li>
          ))}
          {places.map((p) => {
            const isAir = p.type === "airport";
            const city = isAir ? p.city_name || p.name : p.name;
            const country = p.state_code && /estados unidos|united states|eua/i.test(p.country_name || "") ? `${p.state_code}, ${p.country_name}` : p.country_name;
            const label = `${city} (${p.code})${country ? ` – ${country}` : ""}`;
            return (
              <li key={`${p.type}-${p.code}`} role="option" aria-selected={false}>
                <button type="button" className={item} onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick({ code: p.code, kind: isAir ? "airport" : "city" }, label)}>
                  {isAir ? <Plane className="w-4 h-4 mt-0.5 shrink-0 text-secondary" aria-hidden /> : <Building2 className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden />}
                  <span className="min-w-0 break-words">
                    {city} ({p.code}){country && <> – <strong className="font-semibold">{country}</strong></>}
                    {isAir && <span className="block text-xs text-muted-foreground">{p.name}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default PlaceInput;
