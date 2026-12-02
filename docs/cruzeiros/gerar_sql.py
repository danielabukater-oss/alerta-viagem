"""Gera o SQL de carga (upsert) do calendário de cruzeiros a partir dos JSON de pesquisa.
Uso: python3 -I docs/cruzeiros/gerar_sql.py ships|sailings|prices docs/cruzeiros/cruzeiros_msc.json docs/cruzeiros/cruzeiros_outros.json
Nunca inventa dado: só copia o que está nos JSON (cada linha tem source_url)."""
import json, re, sys

def q(v):
    if v is None: return "null"
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"

def arr(xs):
    return "array[" + ",".join(q(x) for x in xs) + "]::text[]" if xs else "'{}'::text[]"

BR = "brasil"
def papel(c):
    eb = (c.get("embark_country") or "").lower() == BR
    db = (c.get("disembark_country") or "").lower() == BR
    if c.get("kind") == "escala": return "escala"
    if eb and db: return "embarque_desembarque"
    if eb: return "embarque"
    if db: return "desembarque"
    portos_br = {"santos", "rio de janeiro", "salvador", "maceió", "recife", "fortaleza", "itajaí", "balneário camboriú", "ilhabela", "búzios", "ilha grande", "paranaguá", "angra dos reis", "ilhéus", "porto belo", "cabo frio"}
    if any((p or "").lower() in portos_br for p in c.get("itinerary") or []): return "escala"
    return None  # não toca o Brasil

def regiao(c):
    paises = {(c.get("embark_country") or "").lower(), (c.get("disembark_country") or "").lower()}
    if BR in paises or c.get("kind") == "escala": return "brasil"
    if paises & {"argentina", "uruguai", "chile"}: return "america_do_sul"
    return "internacional"

ships, cruises = [], []
for f in sys.argv[2:]:
    d = json.load(open(f))
    ships += d["ships"]; cruises += d["cruises"]


def lit(o):
    return "'" + json.dumps(o, ensure_ascii=False, separators=(",", ":")).replace("'", "''") + "'::jsonb"

ship_rows = [{
    "line": s["line"], "ship": s["ship"], "season_start": s.get("season_start"), "season_end": s.get("season_end"),
    "first_brazil_port": s.get("first_brazil_arrival_port"), "home_ports": s.get("home_ports") or [],
    "price_from": s.get("price_from_brl"), "price_currency": "BRL" if s.get("price_from_brl") else None,
    "price_note": s.get("price_note"), "price_source_url": s.get("price_source_url"), "notes": s.get("notes"), "source_url": s.get("source_url"),
} for s in ships]

sail_rows, price_rows, vistos = [], [], set()
for c in cruises:
    nights = c.get("nights") if c.get("kind") != "escala" else None
    # Chave inclui desembarque e noites: o mesmo navio/data pode ter roteiros diferentes (ex.: Santos→Lisboa 14n e →Nápoles 24n).
    key = "|".join([c["line"], c["ship"], c["embark_port"], c["embark_date"], c.get("kind") or "", c.get("disembark_port") or "", str(nights or "")]).lower()
    if key in vistos: continue
    vistos.add(key)
    sail_rows.append({
        "k": key, "line": c["line"], "ship": c["ship"], "ep": c["embark_port"], "ec": c.get("embark_country"), "ed": c["embark_date"],
        "dp": c.get("disembark_port"), "dc": c.get("disembark_country"), "dd": c.get("disembark_date"), "n": nights or None,
        "it": c.get("itinerary") or [], "kind": c.get("kind") or "temporada", "role": papel(c), "reg": regiao(c),
        "off": c.get("official_url"), "src": c["source_url"], "note": c.get("price_note"),
    })
    preco, moeda, fu = c.get("price_from_brl"), c.get("price_currency") or ("BRL" if c.get("price_from_brl") else None), c.get("price_source_url")
    if preco is None and c.get("price_note"):
        m = re.search(r"USD\s*(\d{1,3}(?:[.,]\d{3})+|\d+)", c["price_note"])
        if m: preco, moeda = float(re.sub(r"[.,]", "", m.group(1))), "USD"
    if preco:
        fonte = "Melhores Destinos" if fu and "melhoresdestinos" in fu else ("CruiseMapper/cruisetimetables" if fu and ("cruisemapper" in fu or "cruisetimetables" in fu) else (fu.split("/")[2] if fu else "pesquisa"))
        price_rows.append({"k": key, "p": preco, "c": moeda, "s": fonte, "u": fu})

modo = sys.argv[1] if sys.argv[1] in ("ships", "sailings", "prices") else None
if modo is None: sys.exit("primeiro argumento: ships | sailings | prices")

if modo == "ships":
    print("""insert into public.cruise_ships (line, ship, season_start, season_end, first_brazil_port, home_ports, price_from, price_currency, price_note, price_source_url, notes, source_url, updated_at)
select line, ship, season_start, season_end, first_brazil_port, coalesce(home_ports,'{}'), price_from, price_currency, price_note, price_source_url, notes, source_url, now()
from jsonb_to_recordset(""" + lit(ship_rows) + """) as x(line text, ship text, season_start date, season_end date, first_brazil_port text, home_ports text[], price_from numeric, price_currency text, price_note text, price_source_url text, notes text, source_url text)
on conflict (line, ship) do update set season_start=excluded.season_start, season_end=excluded.season_end, first_brazil_port=excluded.first_brazil_port, home_ports=excluded.home_ports, price_from=excluded.price_from, price_currency=excluded.price_currency, price_note=excluded.price_note, price_source_url=excluded.price_source_url, notes=excluded.notes, source_url=excluded.source_url, updated_at=now()""")
elif modo == "sailings":
    # Compacto: fontes e portos por índice, linhas como listas (cabe numa consulta só).
    fontes = sorted({r["src"] for r in sail_rows} | {r["off"] for r in sail_rows if r["off"]})
    fi = {u: i for i, u in enumerate(fontes)}
    nomes = sorted({x for r in sail_rows for x in [r["line"], r["ship"], r["ep"], r["ec"], r["dp"], r["dc"]] + r["it"] if x})
    ni = {n: i for i, n in enumerate(nomes)}
    N = lambda v: ni[v] if v else None
    def nota(t):
        if not t or t.startswith("Sem preço em R$ por cruzeiro"): return None
        return t
    linhas = [[N(r["line"]), N(r["ship"]), N(r["ep"]), N(r["ec"]), r["ed"], N(r["dp"]), N(r["dc"]), r["dd"], r["n"],
               [ni[x] for x in r["it"]], r["kind"], r["role"], r["reg"], fi[r["off"]] if r["off"] else None, fi[r["src"]], nota(r["note"]), r["k"]] for r in sail_rows]
    print("""with f as (select """ + lit(fontes) + """ as u), nm as (select """ + lit(nomes) + """ as n),
r as (select e from jsonb_array_elements(""" + lit(linhas) + """) e),
x as (select
  (select n->>(e->>0)::int from nm) line, (select n->>(e->>1)::int from nm) ship, (select n->>(e->>2)::int from nm) ep, (select n->>(e->>3)::int from nm) ec,
  (e->>4)::date ed, (select n->>(e->>5)::int from nm) dp, (select n->>(e->>6)::int from nm) dc, (e->>7)::date dd, (e->>8)::int nn,
  coalesce((select array_agg((select n->>(i::text)::int from nm) order by o) from jsonb_array_elements_text(e->9) with ordinality t(i,o)), '{}') it,
  e->>10 kind, e->>11 role, e->>12 reg, (select u->>(e->>13)::int from f) off, (select u->>(e->>14)::int from f) src, e->>15 note, e->>16 k
  from r)
insert into public.cruise_sailings (sailing_key, line, ship, embark_port, embark_country, embark_date, disembark_port, disembark_country, disembark_date, nights, itinerary, kind, brazil_role, region, official_url, source_url, notes, updated_at)
select k, line, ship, ep, ec, ed, dp, dc, dd, nn, it, kind, role, reg, off, src, note, now() from x
on conflict (sailing_key) do update set disembark_port=excluded.disembark_port, disembark_country=excluded.disembark_country, disembark_date=excluded.disembark_date, nights=excluded.nights, itinerary=excluded.itinerary, kind=excluded.kind, brazil_role=excluded.brazil_role, region=excluded.region, official_url=excluded.official_url, source_url=excluded.source_url, notes=excluded.notes, updated_at=now()""")
else:
    fontes = sorted({r["u"] or "" for r in price_rows}); fi = {u: i for i, u in enumerate(fontes)}
    linhas = [[r["k"], r["p"], r["c"], r["s"], fi[r["u"] or ""]] for r in price_rows]
    print("""insert into public.cruise_prices (sailing_id, price, currency, basis, source, source_url)
select s.id, (e->>1)::numeric, e->>2, 'a partir de, por pessoa em cabine dupla', e->>3, nullif((""" + lit(fontes) + """)->>((e->>4)::int), '')
from jsonb_array_elements(""" + lit(linhas) + """) e
join public.cruise_sailings s on s.sailing_key = e->>0
where not exists (select 1 from (select p.price, p.currency from public.cruise_prices p where p.sailing_id = s.id order by p.observed_at desc limit 1) u where u.price = (e->>1)::numeric and u.currency = e->>2)""")
