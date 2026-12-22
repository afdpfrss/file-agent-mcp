import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { IndexDB } from "../src/index/db.js";
import { Ingester } from "../src/index/ingest.js";

// Build a temp folder from { relativePath: content } and index it.
export async function indexFolder(files: Record<string, string | Buffer>) {
  const root = mkdtempSync(join(tmpdir(), "fam-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  const db = new IndexDB(join(root, ".file-agent-mcp", "index.db"));
  const ingester = new Ingester(db, root);
  const stats = await ingester.scanAll();
  return { root, db, ingester, stats };
}
