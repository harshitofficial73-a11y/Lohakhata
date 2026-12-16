import * as XLSX from "xlsx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Table, Cell } from "./tables";

const fmtAmount = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** CSV with a BOM so Excel opens Indian characters (₹) correctly. */
export function toCsv(table: Table): string {
  const amountCols = new Set(table.amountColumns ?? []);
  const esc = (v: Cell, isAmount: boolean) => {
    const s = typeof v === "number" && isAmount ? v.toFixed(2) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [table.headers.map((h) => esc(h, false)).join(",")];
  for (const row of table.rows) lines.push(row.map((c, i) => esc(c, amountCols.has(i))).join(","));
  return "﻿" + lines.join("\r\n");
}

/** Workbook with one sheet per table. Sheet names are capped at 31 characters by Excel. */
export function toXlsx(tables: Table[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const t of tables) {
    let name = t.name.slice(0, 31);
    let n = 2;
    while (used.has(name)) name = `${t.name.slice(0, 28)} ${n++}`;
    used.add(name);
    const aoa: Cell[][] = [[t.title], [], t.headers, ...t.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = t.headers.map((h, i) => ({ wch: Math.max(12, Math.min(40, Math.max(h.length, ...t.rows.map((r) => String(r[i] ?? "").length)))) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(out);
}

/** A4 portrait PDF with a title, a header row and paginated rows. Uses a standard font. */
export async function toPdf(table: Table): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const amountCols = new Set(table.amountColumns ?? []);
  const PAGE_W = 595;
  const PAGE_H = 842;
  const M = 36;
  const colW = (PAGE_W - 2 * M) / table.headers.length;
  const rowH = 16;

  // pdf-lib's standard fonts cannot draw ₹; the title uses "Rs." so the file stays readable.
  const safe = (s: string) => s.replace(/₹/g, "Rs. ").replace(/[^\x20-\x7E]/g, "?");

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - M;
  const drawHeader = () => {
    page.drawText(safe(table.title).slice(0, 110), { x: M, y, size: 11, font: bold, color: rgb(0.1, 0.13, 0.2) });
    y -= 22;
    table.headers.forEach((h, i) => {
      page.drawText(safe(h).slice(0, Math.floor(colW / 5)), { x: M + i * colW, y, size: 8, font: bold, color: rgb(0.36, 0.39, 0.46) });
    });
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: PAGE_W - M, y }, thickness: 0.5, color: rgb(0.89, 0.91, 0.94) });
    y -= rowH - 6;
  };
  drawHeader();

  for (const row of table.rows) {
    if (y < M + rowH) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - M;
      drawHeader();
    }
    row.forEach((cell, i) => {
      const text = typeof cell === "number" && amountCols.has(i) ? fmtAmount(cell) : String(cell);
      const maxChars = Math.floor(colW / 4.6);
      const clipped = safe(text).slice(0, maxChars);
      const x = amountCols.has(i) ? M + (i + 1) * colW - 6 - font.widthOfTextAtSize(clipped, 8) : M + i * colW;
      page.drawText(clipped, { x, y, size: 8, font, color: rgb(0.1, 0.13, 0.2) });
    });
    y -= rowH;
  }

  const pages = doc.getPages();
  pages.forEach((p, idx) => {
    p.drawText(`Lohakhata · page ${idx + 1} of ${pages.length}`, { x: M, y: 18, size: 7, font, color: rgb(0.36, 0.39, 0.46) });
  });
  return doc.save();
}
