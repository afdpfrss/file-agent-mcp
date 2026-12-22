import mammoth from "mammoth";
import { HeadingTrail } from "./headings.js";
import type { Extractor, ExtractedChunk } from "./types.js";

const BLOCK_END = /<\/(p|li|h[1-6]|tr|td|th|div)\s*>/gi;
const TAG = /<[^>]+>/g;
const SENTINEL = "";

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function paragraphsFromHtml(html: string): ExtractedChunk[] {
  // Mark heading blocks before stripping tags so we can keep a heading trail.
  const marked = html.replace(/<h([1-6])[^>]*>/gi, (_m, lv) => `\u0002H${lv}\u0002`);
  const withSentinels = marked.replace(BLOCK_END, SENTINEL);
  const stripped = withSentinels.replace(TAG, "");
  const decoded = decodeEntities(stripped);
  const parts = decoded
    .split(SENTINEL)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.replace(/\u0002H[1-6]\u0002/, "").length > 0);
  const trail = new HeadingTrail();
  return parts.map<ExtractedChunk>((raw, i) => {
    const m = raw.match(/^\u0002H([1-6])\u0002\s*/);
    const text = m ? raw.slice(m[0].length) : raw;
    if (m) trail.push(Number(m[1]), text);
    const heading = trail.current();
    return {
      text,
      location: heading
        ? { kind: "docx", paragraph: i + 1, heading }
        : { kind: "docx", paragraph: i + 1 },
    };
  });
}

export const docxExtractor: Extractor = {
  kind: "docx",

  canHandle(filePath: string): boolean {
    return /\.docx$/i.test(filePath);
  },

  async extract(filePath: string): Promise<ExtractedChunk[]> {
    const result = await mammoth.convertToHtml({ path: filePath });
    return paragraphsFromHtml(result.value);
  },
};

export const __test = { paragraphsFromHtml };
