import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { IndexDB } from "../src/index/db.js";
import { Ingester } from "../src/index/ingest.js";
import { SearchInputSchema, searchFiles } from "../src/tools/search.js";
import { indexStatus } from "../src/tools/files.js";

// The committed fictional sample folder: every format is read and searchable.
test("examples/sample-office: all six formats index without errors", async (t) => {
  const db = new IndexDB(join(mkdtempSync(join(tmpdir(), "fam-s-")), "index.db"));
  t.after(() => db.close());
  const stats = await new Ingester(db, join(process.cwd(), "examples", "sample-office")).scanAll();
  assert.equal(stats.failed, 0);
  assert.deepEqual(indexStatus(db).by_kind, { csv: 1, docx: 1, md: 1, pdf: 1, txt: 1, xlsx: 1 });

  const find = (query: string) => searchFiles(db, SearchInputSchema.parse({ query })).hits.map((h) => h.path);
  assert.ok(find("交通費 締め").includes("社内規程/経費精算の手順.docx"));
  assert.ok(find("有給").includes("社内規程/就業規則_抜粋.md"));
  assert.ok(find("プロジェクター").includes("総務/備品台帳.xlsx"));
  assert.ok(find("清掃").includes("総務/取引先一覧.csv"));
  assert.ok(find("値引き").includes("議事録/2026-05_営業部定例.pdf"));
  assert.ok(find("6月1日").includes("議事録/2026-05_営業部定例.pdf"));
  assert.ok(find("トナー").includes("メモ/引き継ぎメモ_総務.txt"));
});
