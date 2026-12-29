import test from "node:test";
import assert from "node:assert/strict";
import { enviarWhatsApp } from "../supabase/functions/_shared/whatsapp";
const falso = (...r: [number, string][]) => { let n = 0; const f = (async () => { const [s, t] = r[n++]; return new Response(t, { status: s }); }) as unknown as typeof fetch; return { f, vezes: () => n }; };
test("WhatsApp: falha passageira tenta mais uma vez; recusa de chave não", async () => {
  const a = falso([403, "Forbidden"], [200, "Message queued"]);
  assert.equal((await enviarWhatsApp("+55", "k", "oi", a.f, 0)).ok, true); assert.equal(a.vezes(), 2);
  const b = falso([403, "x"], [403, "x"]);
  assert.equal((await enviarWhatsApp("55", "k", "oi", b.f, 0)).ok, false); assert.equal(b.vezes(), 2);
  const c = falso([203, "APIKey is invalid"]);
  assert.equal((await enviarWhatsApp("55", "k", "oi", c.f, 0)).ok, false); assert.equal(c.vezes(), 1);
});
