import { describe, expect, it } from "vitest";
import { limparLista, linkWhatsApp } from "../src/lib/callmebot";

describe("limparLista", () => {
  it("tira cheios, repetidos e inválidos e limita a 3", () => {
    const r = limparLista({ numeros: [
      { numero: "+34 610 08 06 60" }, { numero: "+34610080660" }, { numero: "+34 644 71 81 99", situacao: "cheio" },
      { numero: "abc" }, { numero: "+34 1" }, { numero: "+34 600 00 00 01" }, { numero: "+34 600 00 00 02" }, { numero: "+34 600 00 00 03" },
    ] });
    expect(r.map((x) => x.numero)).toEqual(["+34 610 08 06 60", "+34 600 00 00 01", "+34 600 00 00 02"]);
  });
  it("aceita valor vazio ou malformado", () => {
    expect(limparLista(null)).toEqual([]);
    expect(limparLista({ numeros: "x" })).toEqual([]);
  });
  it("monta o link do WhatsApp com a mensagem", () => {
    expect(linkWhatsApp("+34 610 08 06 60")).toBe("https://wa.me/34610080660?text=I%20allow%20callmebot%20to%20send%20me%20messages");
  });
});
