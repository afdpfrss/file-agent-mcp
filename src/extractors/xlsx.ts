import ExcelJS from "exceljs";
import { looksLikeHeader, rowText } from "./table.js";
import type { Extractor, ExtractedChunk } from "./types.js";

function cellValueToText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as unknown as Record<string, unknown>;
    if (typeof v.text === "string" && typeof v.hyperlink !== "string") return v.text;
    if (Array.isArray(v.richText)) {
      return v.richText
        .map((r) =>
          r && typeof r === "object" && "text" in r && typeof r.text === "string"
            ? r.text
            : "",
        )
        .join("");
    }
    if ("result" in v) {
      return cellValueToText(v.result as ExcelJS.CellValue);
    }
    if (typeof v.hyperlink === "string") {
      const label = typeof v.text === "string" ? v.text : "";
      return `${label} ${v.hyperlink}`.trim();
    }
    if ("error" in v) return "";
  }
  return "";
}

export const xlsxExtractor: Extractor = {
  kind: "xlsx",

  canHandle(filePath: string): boolean {
    return /\.xlsx$/i.test(filePath);
  },

  async extract(filePath: string): Promise<ExtractedChunk[]> {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const chunks: ExtractedChunk[] = [];
    workbook.eachSheet((sheet) => {
      let header: string[] | null = null;
      let headerDecided = false;
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        const cells: string[] = [];
        let firstCol = 0;
        row.eachCell({ includeEmpty: false }, (cell, col) => {
          const t = cellValueToText(cell.value).replace(/\s+/g, " ").trim();
          if (!t) return;
          if (!firstCol) firstCol = col;
          cells[col - 1] = t;
        });
        const dense = Array.from(cells, (c) => c ?? "");
        if (dense.every((c) => !c)) return;
        const isHeader = !headerDecided && looksLikeHeader(dense);
        if (isHeader) {
          header = dense;
          headerDecided = true;
        } else if (!headerDecided && dense.filter(Boolean).length >= 2) {
          // First multi-cell row is data, so this sheet has no header row.
          headerDecided = true;
        }
        const colLetter = sheet.getColumn(firstCol || 1).letter;
        chunks.push({
          text: isHeader ? dense.filter(Boolean).join(" / ") : rowText(header, dense),
          location: { kind: "xlsx", sheet: sheet.name, cell: `${colLetter}${rowNumber}`, row: rowNumber },
        });
      });
    });
    return chunks;
  },
};
