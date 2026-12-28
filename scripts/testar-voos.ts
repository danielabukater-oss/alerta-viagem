// Teste ao vivo das fontes de voos (GitHub › Actions › Testar fontes de voos).
const cab = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
const rpc = async (method: string, params: unknown, sessao?: string) => {
  const r = await fetch("https://mcp.kiwi.com", { method: "POST", headers: { ...cab, ...(sessao ? { "Mcp-Session-Id": sessao } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return { status: r.status, sessao: r.headers.get("mcp-session-id"), texto: await r.text() };
};
const ini = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "alerta-viagem", version: "1.0" } });
console.log("initialize", ini.status, ini.sessao, ini.texto.slice(0, 1500));
const lista = await rpc("tools/list", {}, ini.sessao ?? undefined);
console.log("tools/list", lista.status, lista.texto.slice(0, 14000));
const v = await rpc("tools/call", { name: "search-flight", arguments: { flyFrom: "SAO", flyTo: "MDZ", departureDate: "10/05/2027", returnDate: "17/05/2027", curr: "BRL", currency: "BRL", locale: "br" } }, ini.sessao ?? undefined);
console.log("search-flight", v.status, v.texto.slice(0, 9000));
export {};
