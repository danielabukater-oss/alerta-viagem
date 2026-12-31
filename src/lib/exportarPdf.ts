// Exporta a seleção de "Compartilhar" para PDF (no próprio navegador, sem servidor):
// capa com a viagem, uma ficha por alerta (passagem, hotel, cruzeiro) com todos os dados, data da cotação e links,
// e no fim o resumo de quanto vai gastar e quantos dias dura.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { enderecoCurto } from "@/lib/endereco";

export type TipoPdf = "passagem" | "hotel" | "cruzeiro";
export interface FichaPdf {
  tipo: TipoPdf;
  titulo: string;
  linhas: [string, string][];
  links: { nome: string; url: string }[];
  valor: string; // ex.: "R$ 3.890" ou "sem preço ainda"
}
export interface ResumoPdf {
  titulo: string; // ex.: "Europa 2027"
  total: string;
  porCategoria: [string, string][];
  periodo: string | null;
  porDia: string | null;
  avisos: string[];
  /** Cotação usada para real/dólar, ex.: "Câmbio: PTAX do Banco Central de 02/12/2026 (fechamento): US$ 1 = R$ 5,3214". */
  cotacao?: string | null;
}

const COR: Record<TipoPdf, [number, number, number]> = { passagem: [37, 99, 235], hotel: [217, 119, 6], cruzeiro: [13, 148, 136] };
const NOME: Record<TipoPdf, string> = { passagem: "PASSAGEM AÉREA", hotel: "HOTEL", cruzeiro: "CRUZEIRO" };
const VERDE: [number, number, number] = [5, 150, 105];

// A fonte padrão do PDF não tem alguns símbolos (→, ≤, emojis): troca por equivalentes simples.
const limpar = (t: string) => t.replace(/\s*→\s*/g, " > ").replace(/[≤]/g, "<=").replace(/€\s?/g, "EUR ").replace(/[^\u0000-\u00ff•·×–—]/g, "");

export function exportarPdf(fichasOrig: FichaPdf[], resumoOrig: ResumoPdf): { blob: Blob; nome: string } {
  const fichas = fichasOrig.map((f) => ({ ...f, titulo: limpar(f.titulo), valor: limpar(f.valor), linhas: f.linhas.map(([k, v]) => [limpar(k), limpar(v)] as [string, string]) }));
  const resumo: ResumoPdf = { ...resumoOrig, titulo: limpar(resumoOrig.titulo), total: limpar(resumoOrig.total), cotacao: resumoOrig.cotacao ? limpar(resumoOrig.cotacao) : null, periodo: resumoOrig.periodo ? limpar(resumoOrig.periodo) : null, avisos: resumoOrig.avisos.map(limpar) };
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const L = doc.internal.pageSize.getWidth();
  const A = doc.internal.pageSize.getHeight();
  const M = 14;
  let y = 0;
  const cabe = (h: number) => { if (y + h > A - 16) { doc.addPage(); y = 16; } };

  // Capa
  doc.setFillColor(...VERDE);
  doc.rect(0, 0, L, 34, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("Alerta de Viagem", M, 14);
  doc.setFontSize(12);
  doc.text(resumo.titulo, M, 22);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · ${fichas.length} item(ns)`, M, 29);
  // Total em real (grande) e em dólar (embaixo), quando há cotação: "R$ 12.345 · US$ 2.300".
  const [totalReal, totalDolar] = resumo.total.split(" · ");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(totalReal, L - M, 14, { align: "right" });
  doc.setFontSize(11);
  if (totalDolar) doc.text(totalDolar, L - M, 20.5, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  if (resumo.periodo) doc.text(resumo.periodo, L - M, 27, { align: "right" });
  y = 40;
  if (resumo.cotacao) {
    doc.setTextColor(90, 90, 90);
    doc.setFontSize(8);
    doc.text(doc.splitTextToSize(resumo.cotacao, L - 2 * M)[0], M, y);
    y += 5;
  } else y += 4;

  // Fichas
  for (const f of fichas) {
    cabe(40);
    const cor = COR[f.tipo];
    doc.setFillColor(...cor);
    doc.roundedRect(M, y, L - 2 * M, 9, 2, 2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(NOME[f.tipo], M + 3, y + 3.6);
    doc.setFontSize(10.5);
    doc.text(doc.splitTextToSize(f.titulo, L - 2 * M - 75)[0], M + 3, y + 7.4);
    doc.setFontSize(f.valor.length > 24 ? 9 : 10.5);
    doc.text(f.valor, L - M - 3, y + 6, { align: "right" });
    y += 11;
    doc.setTextColor(30, 30, 30);
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      body: f.linhas,
      theme: "plain",
      styles: { fontSize: 8.5, cellPadding: { top: 0.8, bottom: 0.8, left: 2, right: 2 }, overflow: "linebreak" },
      columnStyles: { 0: { cellWidth: 42, fontStyle: "bold", textColor: [90, 90, 90] }, 1: { cellWidth: "auto" } },
      alternateRowStyles: { fillColor: [246, 247, 249] },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    y = (doc as any).lastAutoTable.finalY + 2;
    if (f.links.length) {
      cabe(6 + f.links.length * 4.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(90, 90, 90);
      doc.text("Links", M + 2, y + 3);
      y += 5;
      doc.setFont("helvetica", "normal");
      for (const l of f.links) {
        cabe(5);
        doc.setTextColor(37, 99, 235);
        // Endereço comprido: corta no fim com "…" (o link clicável é o completo). Quebrar por palavra sumia com a URL.
        let texto = `${l.nome}: ${l.url}`;
        if (doc.getTextWidth(texto) > L - 2 * M - 4) {
          while (texto.length > 10 && doc.getTextWidth(`${texto}...`) > L - 2 * M - 4) texto = texto.slice(0, -1);
          texto += "...";
        }
        doc.textWithLink(texto, M + 2, y + 3, { url: l.url });
        y += 4.5;
      }
    }
    y += 5;
  }

  // Resumo final
  cabe(60);
  doc.setDrawColor(...VERDE);
  doc.setLineWidth(0.6);
  doc.line(M, y, L - M, y);
  y += 7;
  doc.setTextColor(...VERDE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("Resumo da viagem", M, y);
  y += 3;
  doc.setTextColor(30, 30, 30);
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    body: [
      ...resumo.porCategoria,
      ["TOTAL ESTIMADO", resumo.total],
      ...(resumo.periodo ? [["Período", resumo.periodo] as [string, string]] : []),
      ...(resumo.porDia ? [["Custo por dia", resumo.porDia] as [string, string]] : []),
    ],
    theme: "grid",
    styles: { fontSize: 10, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 60 }, 1: { halign: "right" } },
    didParseCell: (d) => { if (d.row.raw && (d.row.raw as string[])[0] === "TOTAL ESTIMADO") { d.cell.styles.fillColor = [209, 250, 229]; d.cell.styles.fontStyle = "bold"; d.cell.styles.fontSize = 12; } },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(110, 110, 110);
  for (const a of [...resumo.avisos, "Valores de referência das últimas verificações de preço; o valor final é o da loja no momento da compra."]) {
    const linhas = doc.splitTextToSize(`• ${a}`, L - 2 * M);
    cabe(linhas.length * 4);
    doc.text(linhas, M, y);
    y += linhas.length * 4;
  }

  // Rodapé com página
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(150, 150, 150);
    doc.text(`${enderecoCurto()} · página ${i} de ${n}`, L / 2, A - 7, { align: "center" });
  }
  const nome = `viagem-${resumo.titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "resumo"}.pdf`;
  return { blob: doc.output("blob"), nome };
}
