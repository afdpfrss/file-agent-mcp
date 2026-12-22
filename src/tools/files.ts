import { z } from "zod";
import type { IndexDB } from "../index/db.js";
import type { ChunkLocation, FileKind } from "../extractors/types.js";
import { FileKindEnum } from "./search.js";

// ---------- read_context ----------

export const ReadContextInputSchema = z.object({
  path: z.string().min(1).max(1000),
  // Position from a search hit: line (md/txt), paragraph (docx), row (xlsx/csv), page (pdf).
  // Omit to read from the top of the file.
  line: z.number().int().positive().optional(),
  paragraph: z.number().int().positive().optional(),
  row: z.number().int().positive().optional(),
  sheet: z.string().max(200).optional(),
  page: z.number().int().positive().optional(),
  before: z.number().int().min(0).max(50).default(5),
  after: z.number().int().min(0).max(50).default(10),
});

export type ReadContextInput = z.infer<typeof ReadContextInputSchema>;

export interface ContextChunk {
  location: ChunkLocation;
  text: string;
}

export interface ReadContextOutput {
  path: string;
  kind: FileKind;
  total_chunks: number;
  chunks: ContextChunk[];
  truncated: boolean;
}

const MAX_CONTEXT_CHARS = 8000;

function positionOf(loc: ChunkLocation): number {
  switch (loc.kind) {
    case "md":
    case "txt":
      return loc.line;
    case "docx":
      return loc.paragraph;
    case "xlsx":
    case "csv":
      return loc.row;
    case "pdf":
      return loc.page;
  }
}

export function readContext(db: IndexDB, input: ReadContextInput): ReadContextOutput {
  const file = db.getFileByPath(input.path);
  if (!file) throw new Error(`not indexed: ${input.path} (use list_files to see indexed paths)`);
  let chunks = (
    db.db
      .prepare("SELECT location_json, text FROM chunks_fts WHERE file_id = ? ORDER BY rowid")
      .all(file.id) as Array<{ location_json: string; text: string }>
  ).map((r) => ({ location: JSON.parse(r.location_json) as ChunkLocation, text: r.text }));

  if (file.kind === "xlsx" && input.sheet) {
    chunks = chunks.filter((c) => c.location.kind === "xlsx" && c.location.sheet === input.sheet);
  }
  const target = input.line ?? input.paragraph ?? input.row ?? input.page;

  let center = 0;
  if (target !== undefined) {
    // First chunk at or after the requested position.
    const idx = chunks.findIndex((c) => positionOf(c.location) >= target);
    center = idx < 0 ? Math.max(0, chunks.length - 1) : idx;
  }
  const start = target === undefined ? 0 : Math.max(0, center - input.before);
  const end = target === undefined ? input.before + input.after + 1 : center + input.after + 1;
  let slice = chunks.slice(start, end);

  // Keep the header row of a table in view when reading a data row.
  if ((file.kind === "xlsx" || file.kind === "csv") && start > 0 && chunks[0]) {
    slice = [chunks[0], ...slice];
  }

  let used = 0;
  const out: ContextChunk[] = [];
  let truncated = end < chunks.length || start > 0;
  for (const c of slice) {
    const text = c.text.length > MAX_CONTEXT_CHARS - used ? c.text.slice(0, MAX_CONTEXT_CHARS - used) + "…" : c.text;
    out.push({ location: c.location, text });
    used += text.length;
    if (used >= MAX_CONTEXT_CHARS) {
      truncated = true;
      break;
    }
  }
  return { path: file.path, kind: file.kind, total_chunks: chunks.length, chunks: out, truncated };
}

// ---------- list_files ----------

export const ListFilesInputSchema = z.object({
  path_prefix: z.string().max(500).optional(),
  kinds: z.array(FileKindEnum).nonempty().optional(),
  name_contains: z.string().max(200).optional(),
  sort: z.enum(["recent", "path"]).default("recent"),
  limit: z.number().int().positive().max(500).default(50),
});

export type ListFilesInput = z.infer<typeof ListFilesInputSchema>;

export interface ListedFile {
  path: string;
  kind: FileKind;
  size_bytes: number;
  modified: string;
  chunks: number;
}

function escapeLike(s: string): string {
  return s.replace(/[!%_]/g, (m) => `!${m}`);
}

export function listFiles(db: IndexDB, input: ListFilesInput): { total: number; files: ListedFile[] } {
  const where: string[] = [];
  const params: unknown[] = [];
  if (input.path_prefix) {
    where.push("f.path LIKE ? ESCAPE '!'");
    params.push(escapeLike(input.path_prefix) + "%");
  }
  if (input.name_contains) {
    where.push("f.path LIKE ? ESCAPE '!'");
    params.push(`%${escapeLike(input.name_contains)}%`);
  }
  if (input.kinds) {
    where.push(`f.kind IN (${input.kinds.map(() => "?").join(",")})`);
    params.push(...input.kinds);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const order = input.sort === "recent" ? "f.mtime DESC, f.path" : "f.path";
  const rows = db.db
    .prepare(
      `SELECT f.path, f.kind, f.size, f.mtime,
        (SELECT COUNT(*) FROM chunks_fts c WHERE c.file_id = f.id) AS chunks
       FROM files f ${w} ORDER BY ${order} LIMIT ?`,
    )
    .all(...params, input.limit) as Array<{ path: string; kind: FileKind; size: number; mtime: number; chunks: number }>;
  const total = (db.db.prepare(`SELECT COUNT(*) AS c FROM files f ${w}`).get(...params) as { c: number }).c;
  return {
    total,
    files: rows.map((r) => ({
      path: r.path,
      kind: r.kind,
      size_bytes: r.size,
      modified: new Date(r.mtime).toISOString(),
      chunks: r.chunks,
    })),
  };
}

// ---------- index_status ----------

export interface IndexStatus {
  files: number;
  chunks: number;
  by_kind: Record<string, number>;
  last_scan: unknown;
  failed_files: Array<{ path: string; error: string }>;
}

export function indexStatus(db: IndexDB): IndexStatus {
  const byKind = db.db.prepare("SELECT kind, COUNT(*) AS c FROM files GROUP BY kind ORDER BY kind").all() as Array<{
    kind: string;
    c: number;
  }>;
  const lastScan = db.getMeta("last_scan");
  return {
    files: byKind.reduce((n, r) => n + r.c, 0),
    chunks: (db.db.prepare("SELECT COUNT(*) AS c FROM chunks_fts").get() as { c: number }).c,
    by_kind: Object.fromEntries(byKind.map((r) => [r.kind, r.c])),
    last_scan: lastScan ? JSON.parse(lastScan) : null,
    failed_files: db.listFailures().map((f) => ({ path: f.path, error: f.error })),
  };
}
