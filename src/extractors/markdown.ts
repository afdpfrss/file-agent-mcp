import { readFile } from "node:fs/promises";
import { HeadingTrail } from "./headings.js";
import type { Extractor, ExtractedChunk } from "./types.js";

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

export function markdownChunks(raw: string): ExtractedChunk[] {
  const lines = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const trail = new HeadingTrail();
  const chunks: ExtractedChunk[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const h = inFence ? null : line.match(HEADING);
    if (h) trail.push(h[1]!.length, h[2]!);
    if (line.trim() === "") continue;
    const heading = trail.current();
    chunks.push({
      text: line,
      location: heading ? { kind: "md", line: i + 1, heading } : { kind: "md", line: i + 1 },
    });
  }
  return chunks;
}

export const markdownExtractor: Extractor = {
  kind: "md",

  canHandle(filePath: string): boolean {
    return /\.(md|markdown|mdx)$/i.test(filePath);
  },

  async extract(filePath: string): Promise<ExtractedChunk[]> {
    return markdownChunks(await readFile(filePath, "utf8"));
  },
};
