import test from "node:test";
import assert from "node:assert/strict";
import { agruparViagens, grupoIgual, nomesDeViagens, type AlertaGrupo } from "../src/lib/viagensPuro";

test("grupos: junta as 3 seções sem diferenciar maiúsculas, mostra vazios e deixa 'sem grupo' no fim", () => {
  const a = (id: string, secao: AlertaGrupo["secao"], grupo: string | null) => ({ id, secao, grupo, nome: id, sub: "" });
  const g = agruparViagens([a("1", "voo", "Jan 27"), a("2", "hotel", "jan 27 "), a("3", "cruzeiro", null)], ["Natal", "JAN 27"]);
  assert.deepEqual(g.map((x) => [x.nome, x.alertas.length]), [["JAN 27", 2], ["Natal", 0], [null, 1]]);
  assert.equal(grupoIgual(" natal", g), "Natal"); assert.equal(grupoIgual("Outro", g), null);
});
test("lista única: cadastro da Conta + nomes dos alertas, sem repetir por espaço ou maiúscula", () => {
  assert.deepEqual(nomesDeViagens(["Jan 27", "Vazia"], ["jan27", null, "Europa"]), ["Europa", "Jan 27", "Vazia"]);
});
