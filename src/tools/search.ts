import { z } from "zod";
import type { IndexDB } from "../index/db.js";
import { normalizeText } from "../util/text.js";
import { FILE_KINDS, type ChunkLocation, type FileKind } from "../extractors/types.js";

export const FileKindEnum = z.enum(FILE_KINDS as readonly [FileKind, ...FileKind[]]);

export const SearchInputSchema = z.object({
  query: z.string().trim().min(1).max(500),
  limit: z.number().int().positive().max(100).default(20),
  // all: every keyword must appear in the same chunk. any: at least one.
  match: z.enum(["all", "any"]).default("all"),
  kinds: z.array(FileKindEnum).nonempty().optional(),
  path_prefix: z.string().max(500).optional(),
  // Pass the query to SQLite FTS5 as-is (OR / NEAR / "phrase" syntax).
  fts_syntax: z.boolean().default(false),
});

export type SearchInput = z.infer<typeof SearchInputSchema>;

export interface SearchHit {
  path: string;
  kind: FileKind;
  location: ChunkLocation;
  snippet: string;
  score: number;
}

export interface SearchOutput {
  query: string;
  total_hits: number;
  hits: SearchHit[];
  // Shown when nothing matched, so the calling model knows what to try next.
  hint?: string;
}

interface Row {
  path: string;
  kind: FileKind;
  location_json: string;
  text: string;
  bm25: number | null;
}

// The trigram tokenizer only indexes 3-character sequences, so keywords
// shorter than this cannot use MATCH and are matched with LIKE instead.
const MIN_TRIGRAM = 3;
const SNIPPET_RADIUS = 40;
const ANY_MODE_SCAN_CAP = 2000;

// Split on ASCII and full-width spaces; drop empties and duplicates.
export function splitTerms(query: string): string[] {
  return [...new Set(query.split(/[\s\u3000]+/).map((t) => t.trim()).filter(Boolean))];
}

function charLength(s: string): number {
  return [...s].length;
}

// Quote a keyword as an FTS5 string so punctuation ("?", "-", ":") is literal.
export function ftsPhrase(term: string): string {
  return `"${term.replace(/"/g, '""')}"`;
}

function escapeLike(s: string): string {
  return s.replace(/[!%_]/g, (m) => `!${m}`);
}

// A window of text around the first keyword, with every keyword wrapped in << >>.
export function makeSnippet(text: string, terms: string[]): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const lower = flat.toLowerCase();
  let first = -1;
  for (const t of terms) {
    const i = lower.indexOf(t.toLowerCase());
    if (i >= 0 && (first < 0 || i < first)) first = i;
  }
  const start = Math.max(0, (first < 0 ? 0 : first) - SNIPPET_RADIUS);
  const end = Math.min(flat.length, (first < 0 ? 0 : first) + SNIPPET_RADIUS * 2);
  let out = flat.slice(start, end);
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  if (sorted.length > 0) {
    const re = new RegExp(sorted.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
    out = out.replace(re, (m) => `<<${m}>>`);
  }
  return (start > 0 ? "…" : "") + out + (end < flat.length ? "…" : "");
}

function occurrences(text: string, terms: string[]): { distinct: number; total: number } {
  const lower = text.toLowerCase();
  let distinct = 0;
  let total = 0;
  for (const t of terms) {
    const needle = t.toLowerCase();
    let n = 0;
    for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, i + needle.length)) n++;
    if (n > 0) distinct++;
    total += n;
  }
  return { distinct, total };
}

export function searchFiles(db: IndexDB, input: SearchInput): SearchOutput {
  const query = normalizeText(input.query);
  const terms = input.fts_syntax ? [] : splitTerms(query);
  const params: unknown[] = [];
  const where: string[] = [];
  let useBm25 = false;

  if (input.fts_syntax) {
    where.push("chunks_fts MATCH ?");
    params.push(query);
    useBm25 = true;
  } else if (input.match === "all") {
    const long = terms.filter((t) => charLength(t) >= MIN_TRIGRAM);
    const short = terms.filter((t) => charLength(t) < MIN_TRIGRAM);
    if (long.length > 0) {
      where.push("chunks_fts MATCH ?");
      params.push(long.map(ftsPhrase).join(" AND "));
      useBm25 = true;
    }
    for (const t of short) {
      where.push("chunks_fts.text LIKE ? ESCAPE '!'");
      params.push(`%${escapeLike(t)}%`);
    }
  } else {
    where.push(`(${terms.map(() => "chunks_fts.text LIKE ? ESCAPE '!'").join(" OR ")})`);
    params.push(...terms.map((t) => `%${escapeLike(t)}%`));
  }

  if (input.kinds && input.kinds.length > 0) {
    where.push(`files.kind IN (${input.kinds.map(() => "?").join(",")})`);
    params.push(...input.kinds);
  }
  if (input.path_prefix) {
    where.push("files.path LIKE ? ESCAPE '!'");
    params.push(escapeLike(input.path_prefix) + "%");
  }
  const whereSql = where.join(" AND ");
  const from = "FROM chunks_fts JOIN files ON files.id = chunks_fts.file_id";
  const select = `SELECT files.path AS path, files.kind AS kind,
      chunks_fts.location_json AS location_json, chunks_fts.text AS text,
      ${useBm25 ? "bm25(chunks_fts)" : "NULL"} AS bm25`;

  let rows: Row[];
  let totalHits: number;
  try {
    // bm25 ranks in SQL; LIKE-only queries are ranked in JS by keyword counts.
    const sql = useBm25
      ? `${select} ${from} WHERE ${whereSql} ORDER BY bm25(chunks_fts) ASC LIMIT ?`
      : `${select} ${from} WHERE ${whereSql} LIMIT ?`;
    rows = db.db.prepare(sql).all(...params, useBm25 ? input.limit : ANY_MODE_SCAN_CAP) as Row[];
    totalHits = (db.db.prepare(`SELECT COUNT(*) AS c ${from} WHERE ${whereSql}`).get(...params) as { c: number }).c;
  } catch (err) {
    throw new Error(`search failed: ${(err as Error).message}`);
  }

  const snippetTerms = input.fts_syntax
    ? splitTerms(query.replace(/"|\b(AND|OR|NOT|NEAR)\b|[()*]/g, " "))
    : terms;

  let hits: SearchHit[] = rows.map((r) => {
    const occ = occurrences(r.text, snippetTerms);
    return {
      path: r.path,
      kind: r.kind,
      location: JSON.parse(r.location_json) as ChunkLocation,
      snippet: makeSnippet(r.text, snippetTerms),
      score: r.bm25 !== null ? Number((-r.bm25).toFixed(3)) : occ.distinct * 10 + Math.min(occ.total, 9),
    };
  });
  if (!useBm25) {
    hits = hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, input.limit);
  }

  const out: SearchOutput = { query: input.query, total_hits: totalHits, hits };
  if (totalHits === 0) {
    out.hint =
      terms.length > 1 && input.match === "all"
        ? "No chunk contains every keyword. Retry with match: \"any\", fewer keywords, or synonyms (e.g. PC / パソコン)."
        : "No match. Retry with synonyms, a shorter keyword, or a different spelling (kanji / katakana / English).";
  }
  return out;
}
