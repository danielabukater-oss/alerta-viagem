import assert from "node:assert/strict";
import { test } from "node:test";
import { textoCompartilhar } from "../src/lib/textoCompartilhar";

const voo = { emoji: "✈️", titulo: "GRU → REC", quando: "12/03/2027 → 19/03/2027", preco: "R$ 890 por pessoa", viagem: "Jan 27", link: "https://a.com" };
test("um item por bloco, com a viagem no alto", () => {
  assert.equal(textoCompartilhar([voo]), "🧳 *Jan 27*\n\n✈️ *GRU → REC*\n12/03/2027 → 19/03/2027 · R$ 890 por pessoa\nhttps://a.com\n\nPreços da última verificação. Confirme o valor na loja.");
});
test("sem preço, sem link e sem viagem", () => {
  const t = textoCompartilhar([voo, { ...voo, titulo: "Hotel", viagem: null, preco: null, link: null }]);
  assert.match(t, /🧳 \*Outros\*\n\n✈️ \*Hotel\*\n12\/03\/2027 → 19\/03\/2027 · ainda sem preço\n\nPreços/);
  assert.ok(!textoCompartilhar([{ ...voo, viagem: null }]).includes("🧳"));
});
