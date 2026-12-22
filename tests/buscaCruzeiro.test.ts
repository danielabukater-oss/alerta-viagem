import { test } from "node:test";
import assert from "node:assert/strict";
import { FILTROS_PADRAO, filtrarSaidas as doSite, type Saida } from "../src/lib/cruzeiros";
import { FILTRO_PADRAO, filtrarSaidas as doServidor } from "../supabase/functions/_shared/buscaCruzeiro";

const s = (id: string, o: Partial<Saida>) => ({
  id, line: "MSC", ship: "Musica", embark_port: "Santos", embark_country: "Brasil", embark_date: "2027-02-10", disembark_port: "Santos",
  disembark_country: "Brasil", nights: 7, itinerary: [], kind: "temporada", brazil_role: "embarque_desembarque", region: "brasil", ...o,
}) as unknown as Saida;
const lista = [s("a", {}), s("b", { embark_date: "2026-01-01" }), s("c", { nights: 3, embark_port: "Itajaí" }),
  s("d", { embark_country: "Itália", disembark_country: "Itália", brazil_role: null, region: "mediterraneo", kind: "internacional" })];

test("a rotina diária e a tela usam os mesmos filtros padrão", () => assert.deepEqual(FILTRO_PADRAO, FILTROS_PADRAO));

test("alerta de busca: o servidor encontra as mesmas saídas que a tela", () => {
  for (const busca of [{}, { regiao: "mediterraneo" }, { regioes: ["brasil", "mediterraneo"] }, { porto: "itajai" }, { noitesMin: 5 }, { rapido: "ida_volta" }]) {
    const tela = doSite(lista, { ...FILTROS_PADRAO, ...busca } as typeof FILTROS_PADRAO, "2026-12-22").map((x) => x.id);
    assert.deepEqual(doServidor(lista, { ...FILTRO_PADRAO, ...busca }, "2026-12-22").map((x) => x.id), tela);
    assert.ok(tela.length > 0);
  }
});
