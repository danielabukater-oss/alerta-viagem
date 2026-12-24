import assert from "node:assert/strict";
import { test } from "node:test";
import { escolherLinks } from "../supabase/functions/_shared/linksHotel";
import { agruparPorCidade, periodoAutomatico } from "../src/lib/hotelAutomatico";

test("acompanhamento automático começa numa sexta e cobre 168 dias", () => {
  for (const h of ["2026-12-23", "2026-12-25", "2027-02-27"]) {
    const p = periodoAutomatico(h);
    assert.equal(new Date(`${p.depart_from}T12:00:00Z`).getUTCDay(), 5);
    assert.equal((Date.parse(p.depart_to) - Date.parse(p.depart_from)) / 864e5, 167);
    assert.ok(Date.parse(p.depart_from) - Date.parse(h) >= 14 * 864e5);
  }
});

test("links do hotel: não confunde Campo com Colina dos Sonhos, nem loja com site oficial", () => {
  const r = escolherLinks("Hotel Fazenda Campo dos Sonhos", "Socorro", [
    { title: "Hotel Fazenda Colina dos Sonhos", link: "https://www.booking.com/hotel/br/colina-dos-sonhos-socorro.pt-br.html" },
    { title: "Hotel Fazenda Campo dos Sonhos - Socorro", link: "https://www.booking.com/hotel/br/fazenda-campo-dos-sonhos.pt-br.html?aid=1" },
    { title: "Hotel Fazenda Campo dos Sonhos | Socorro", link: "https://www.kayak.com.br/campo-socorro" },
    { title: "Hotel Fazenda Campo dos Sonhos | Socorro-SP", link: "https://campodossonhos.com.br/" },
    { title: "Hotel Fazenda Colina dos Sonhos | Socorro", link: "https://colinadossonhos.com.br/" },
  ]);
  assert.equal(r.booking?.url, "https://www.booking.com/hotel/br/fazenda-campo-dos-sonhos.html");
  assert.deepEqual(r.sites, ["https://campodossonhos.com.br/"]);
  assert.equal(escolherLinks("Cassino Resort", "Poços de Caldas", [{ title: "Cassino Resort", link: "https://www.booking.com/hotel/br/cassino-campinas.html", snippet: "Campinas" }]).booking, null);
});

test("hotéis por cidade: junta com e sem acento, sem cidade no fim", () => {
  const g = agruparPorCidade([{ city: null }, { city: "Ubatuba" }, { city: "pocos de caldas" }, { city: "Poços de Caldas" }]);
  assert.deepEqual(g.map((x) => [x.nome, x.hoteis.length]), [["Poços de Caldas", 2], ["Ubatuba", 1], ["Sem cidade", 1]]);
});
