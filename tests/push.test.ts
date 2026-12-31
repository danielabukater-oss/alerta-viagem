import assert from "node:assert/strict";
import { test } from "node:test";
import { situacaoPush } from "../src/lib/notificacoesPuro";
import { datasCurtas, EXEMPLOS, montarAviso } from "../supabase/functions/_shared/avisoPuro";
import { cabecalhoVapid, cifrar, deB64, enviarPush, novoParVapid, paraB64, servicoOficial } from "../supabase/functions/_shared/pushPuro";

// Exemplo oficial da RFC 8291, seção 5 / apêndice A.
test("criptografia igual ao exemplo da RFC 8291", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const xy = deB64(pub), jwk = { kty: "EC", crv: "P-256", x: paraB64(xy.slice(1, 33)), y: paraB64(xy.slice(33)), ext: true };
  const alg = { name: "ECDH", namedCurve: "P-256" };
  const chaves = { publicKey: await crypto.subtle.importKey("jwk", jwk, alg, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, alg, true, ["deriveBits"]) };
  const r = await cifrar("When I grow up, I want to be a watermelon", { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { sal: deB64("DGv6ra1nlYgDCS1FRnbzlw"), chaves });
  assert.equal(paraB64(r), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
test("assinatura do servidor confere e vale para o serviço certo", async () => {
  const par = await novoParVapid(), h = await cabecalhoVapid("https://web.push.apple.com/abc", par, "https://exemplo.com", 1_000_000);
  const [, t, k] = /^vapid t=(.+), k=(.+)$/.exec(h)!, [a, b, s] = t.split(".");
  const chave = await crypto.subtle.importKey("raw", deB64(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, chave, deB64(s), new TextEncoder().encode(`${a}.${b}`)));
  assert.deepEqual(JSON.parse(atob(b)), { aud: "https://web.push.apple.com", exp: 1000 + 43200, sub: "https://exemplo.com" });
});
test("só envia para serviços oficiais", async () => {
  for (const u of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/x", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.ok(servicoOficial(u), u);
  for (const u of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.mau.com/x", "https://maupush.apple.com/x", "https://a@mau.com/.push.apple.com/", "https://127.0.0.1/"]) assert.ok(!servicoOficial(u), u);
  let chamou = false;
  assert.equal(await enviarPush({ endpoint: "https://mau.com/x", p256dh: "", auth: "" }, "x", await novoParVapid(), "x", (async () => { chamou = true; return new Response(); }) as typeof fetch), 410);
  assert.equal(chamou, false);
});
test("o que a tela pede em cada aparelho", () => {
  const base = { aparelho: "android" as const, instalado: false, suporta: true, permissao: "default" as const };
  assert.equal(situacaoPush(base), "pronto");
  assert.equal(situacaoPush({ ...base, aparelho: "iphone", suporta: false }), "instalar");
  assert.equal(situacaoPush({ ...base, aparelho: "iphone", instalado: true }), "pronto");
  assert.equal(situacaoPush({ ...base, permissao: "denied" }), "bloqueada");
  assert.equal(situacaoPush({ ...base, suporta: false }), "sem-suporte");
});
test("padrão do aviso nas 3 seções", () => {
  const a = montarAviso(EXEMPLOS.passagens);
  assert.equal(a.titulo, "✈️ R$ 890 · GRU → Recife");
  assert.equal(a.corpo, "🎯 R$ 110 abaixo do alvo de R$ 1.000 · por pessoa\n📅 12/03 a 19/03 · Exemplo");
  assert.match(montarAviso({ ...EXEMPLOS.hoteis, preco: 500 }).corpo, /^🎯 Chegou no seu alvo · por diária/);
  assert.match(montarAviso({ ...EXEMPLOS.hoteis, alvo: null, motivo: "Queda de 12%" }).corpo, /^📉 Queda de 12% · por diária/);
  assert.equal(datasCurtas("2027-03-12T10:00", "2027-03-19"), "12/03 a 19/03/2027");
  assert.equal(datasCurtas("2026-12-28", "2027-01-04"), "28/12/2026 a 04/01/2027");
  assert.equal(datasCurtas("2027-03-12", null), "12/03/2027");
});
