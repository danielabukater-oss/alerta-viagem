// Notificação no celular (Web Push), sem biblioteca: criptografia do conteúdo (RFC 8291/8188) e assinatura do servidor
// (VAPID, RFC 8292). Só WebCrypto, sem imports: testado em tests/push.test.ts com o exemplo oficial da RFC.
export type ParVapid = { publica: string; privada: JsonWebKey };
export type Aparelho = { endpoint: string; p256dh: string; auth: string };
const utf8 = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
export const paraB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const deB64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const juntar = (...p: Uint8Array[]): Bytes => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const ECDH = { name: "ECDH", namedCurve: "P-256" }, ECDSA = { name: "ECDSA", namedCurve: "P-256" };

/** Só os serviços oficiais (a mesma lista de push_registrar no banco): o servidor nunca chama outro endereço. */
export const servicoOficial = (endpoint: string) =>
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)\//.test(endpoint);

export async function novoParVapid(): Promise<ParVapid> {
  const k = await crypto.subtle.generateKey(ECDSA, true, ["sign", "verify"]) as CryptoKeyPair;
  return { publica: paraB64(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))), privada: await crypto.subtle.exportKey("jwk", k.privateKey) };
}

export async function cabecalhoVapid(endpoint: string, par: ParVapid, contato: string, agora = Date.now()): Promise<string> {
  const parte = (o: unknown) => paraB64(utf8.encode(JSON.stringify(o)));
  const corpo = `${parte({ typ: "JWT", alg: "ES256" })}.${parte({ aud: new URL(endpoint).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: contato })}`;
  const chave = await crypto.subtle.importKey("jwk", par.privada, ECDSA, false, ["sign"]);
  const ass = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, chave, utf8.encode(corpo));
  return `vapid t=${corpo}.${paraB64(new Uint8Array(ass))}, k=${par.publica}`;
}

async function hkdf(sal: Bytes, segredo: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey("raw", segredo, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, bytes * 8));
}

/** Corpo aes128gcm que só o aparelho consegue abrir. `fixo` existe só para o teste com o exemplo da RFC. */
export async function cifrar(texto: string, ap: Pick<Aparelho, "p256dh" | "auth">, fixo?: { sal: Bytes; chaves: CryptoKeyPair }): Promise<Bytes> {
  const sal = fixo?.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const minhas = fixo?.chaves ?? await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]) as CryptoKeyPair;
  const pubMinha = new Uint8Array(await crypto.subtle.exportKey("raw", minhas.publicKey));
  const pubDele = deB64(ap.p256dh);
  const dele = await crypto.subtle.importKey("raw", pubDele, ECDH, false, []);
  const comum = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: dele }, minhas.privateKey, 256));
  const ikm = await hkdf(deB64(ap.auth), comum, juntar(utf8.encode("WebPush: info\0"), pubDele, pubMinha), 32);
  const cek = await hkdf(sal, ikm, juntar(utf8.encode("Content-Encoding: aes128gcm\0")), 16);
  const nonce = await hkdf(sal, ikm, juntar(utf8.encode("Content-Encoding: nonce\0")), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, juntar(utf8.encode(texto), new Uint8Array([2]))));
  return juntar(sal, new Uint8Array([0, 0, 16, 0, pubMinha.length]), pubMinha, cifrado); // registro de 4096
}

export async function enviarPush(ap: Aparelho, texto: string, par: ParVapid, contato: string, buscar: typeof fetch = fetch): Promise<number> {
  if (!servicoOficial(ap.endpoint)) return 410;
  const r = await buscar(ap.endpoint, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000), body: await cifrar(texto, ap),
    headers: { Authorization: await cabecalhoVapid(ap.endpoint, par, contato), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
  });
  await r.body?.cancel().catch(() => {});
  return r.status;
}
