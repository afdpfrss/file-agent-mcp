import { readFile } from "node:fs/promises";
import type { Extractor, ExtractedChunk } from "./types.js";

// Plain text: one chunk per non-empty line.
export const textExtractor: Extractor = {
  kind: "txt",

  canHandle(filePath: string): boolean {
    return /\.txt$/i.test(filePath);
  },

  async extract(filePath: string): Promise<ExtractedChunk[]> {
    const lines = (await readFile(filePath, "utf8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
    const chunks: ExtractedChunk[] = [];
    lines.forEach((line, i) => {
      if (line.trim()) chunks.push({ text: line, location: { kind: "txt", line: i + 1 } });
    });
    return chunks;
  },
};
