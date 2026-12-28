// Diagnóstico temporário da Kiwi.
const base = { flyFrom: "GRU", flyTo: "REC", departureDate: "10/03/2027" };
const casos: Record<string, unknown>[] = [base, { ...base, flyFrom: "PRG", flyTo: "BCN" }, { ...base, currency: "BRL" }, { ...base, currency: "BRL", locale: "pt" }, { ...base, returnDate: "17/03/2027", sort: "price" }, { ...base, allow_self_transfer: false }, { ...base, flyFrom: "São Paulo", flyTo: "Recife" }, { ...base, departureDate: "10/01/2027" }];
for (const a of casos) {
  const r = await fetch("https://mcp.kiwi.com", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search-flight", arguments: a } }) });
  const t = await r.text();
  console.log(JSON.stringify(a), r.status, t.length, t.slice(0, 700).replace(/\s+/g, " "));
  await new Promise((x) => setTimeout(x, 1500));
}
export {};
