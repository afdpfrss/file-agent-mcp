// Normalise text before indexing and before searching so that visually
// identical characters match: PDFs often extract Kangxi radicals (U+2F00–)
// such as "⽉" instead of "月", and full-width / half-width forms differ
// between files. NFKC folds all of these; control characters become spaces.
// CJK Radicals Supplement characters that NFKC leaves alone but PDF text
// extraction commonly produces in place of the ordinary kanji.
const RADICAL_SUPPLEMENT: Record<string, string> = { "⻑": "長", "⻄": "西", "⻘": "青", "⻝": "食", "⻤": "鬼", "⻩": "黄", "⻣": "骨", "⻭": "歯", "⻲": "亀", "⻁": "虎", "⻆": "角", "⻨": "麦", "⻫": "斉", "⻯": "竜", "⻖": "阝", "⻌": "辶", "⻍": "辶", "⺟": "母", "⺠": "民", "⻊": "足", "⻎": "辶", "⻔": "門", "⻰": "竜", "⺮": "竹", "⻂": "衣", "⻞": "金", "⻢": "馬" };
const RADICAL_RE = new RegExp(`[${Object.keys(RADICAL_SUPPLEMENT).join("")}]`, "g");

export function normalizeText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(RADICAL_RE, (c) => RADICAL_SUPPLEMENT[c] ?? c)
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, " ")
    .replace(/[ \t]{2,}/g, " ");
}
