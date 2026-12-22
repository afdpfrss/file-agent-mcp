import { readFile } from "node:fs/promises";
import { looksLikeHeader, rowText } from "./table.js";
import type { Extractor, ExtractedChunk } from "./types.js";

// Minimal RFC 4180 parser (quoted fields, escaped quotes, newlines in quotes).
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export const csvExtractor: Extractor = {
  kind: "csv",

  canHandle(filePath: string): boolean {
    return /\.csv$/i.test(filePath);
  },

  async extract(filePath: string): Promise<ExtractedChunk[]> {
    const rows = parseCsv((await readFile(filePath, "utf8")).replace(/^\uFEFF/, ""));
    const chunks: ExtractedChunk[] = [];
    let header: string[] | null = null;
    rows.forEach((cells, i) => {
      const trimmed = cells.map((c) => c.trim());
      if (trimmed.every((c) => !c)) return;
      if (i === 0 && looksLikeHeader(trimmed)) {
        header = trimmed;
        chunks.push({ text: trimmed.filter(Boolean).join(" / "), location: { kind: "csv", row: 1 } });
        return;
      }
      chunks.push({ text: rowText(header, trimmed), location: { kind: "csv", row: i + 1 } });
    });
    return chunks;
  },
};
