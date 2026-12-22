import { test } from "node:test";
import assert from "node:assert/strict";
import { utimesSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { IndexDB } from "../src/index/db.js";
import { indexStatus, listFiles, ListFilesInputSchema, readContext, ReadContextInputSchema } from "../src/tools/files.js";
import { indexFolder } from "./helpers.js";

const lines = Array.from({ length: 30 }, (_, i) => `行${i + 1}`).join("\n") + "\n";

test("read_context returns the passages around a line", async (t) => {
  const { db } = await indexFolder({ "a.txt": lines });
  t.after(() => db.close());
  const r = readContext(db, ReadContextInputSchema.parse({ path: "a.txt", line: 15, before: 2, after: 2 }));
  assert.deepEqual(r.chunks.map((c) => c.text), ["行13", "行14", "行15", "行16", "行17"]);
  assert.equal(r.total_chunks, 30);
  assert.equal(r.truncated, true);
});

test("read_context without a position reads from the top", async (t) => {
  const { db } = await indexFolder({ "a.txt": lines });
  t.after(() => db.close());
  const r = readContext(db, ReadContextInputSchema.parse({ path: "a.txt", before: 0, after: 2 }));
  assert.deepEqual(r.chunks.map((c) => c.text), ["行1", "行2", "行3"]);
});

test("read_context keeps the table header in view for a CSV row", async (t) => {
  const csv = "品名,数量\n" + Array.from({ length: 20 }, (_, i) => `品${i},${i}`).join("\n") + "\n";
  const { db } = await indexFolder({ "台帳.csv": csv });
  t.after(() => db.close());
  const r = readContext(db, ReadContextInputSchema.parse({ path: "台帳.csv", row: 15, before: 1, after: 0 }));
  assert.equal(r.chunks[0]?.text, "品名 / 数量");
  assert.equal(r.chunks.at(-1)?.text, "品名: 品13 / 数量: 13");
});

test("read_context on an unknown path explains what to do", async (t) => {
  const { db } = await indexFolder({ "a.txt": "x\n" });
  t.after(() => db.close());
  assert.throws(() => readContext(db, ReadContextInputSchema.parse({ path: "nope.md" })), /list_files/);
});

test("list_files sorts by modification time and filters by name", async (t) => {
  const { root, db, ingester } = await indexFolder({ "old.md": "a\n", "new.md": "b\n", "議事録/5月.md": "c\n" });
  t.after(() => db.close());
  utimesSync(join(root, "old.md"), new Date("2020-01-01"), new Date("2020-01-01"));
  await ingester.scanAll();
  const recent = listFiles(db, ListFilesInputSchema.parse({}));
  assert.equal(recent.total, 3);
  assert.equal(recent.files.at(-1)?.path, "old.md");
  assert.equal(listFiles(db, ListFilesInputSchema.parse({ name_contains: "議事録" })).files[0]?.path, "議事録/5月.md");
  assert.equal(listFiles(db, ListFilesInputSchema.parse({ sort: "path" })).files[0]?.path, "new.md");
});

test("index_status reports counts and unreadable files", async (t) => {
  const { db, stats } = await indexFolder({ "a.md": "x\n", "broken.docx": "this is not a zip file" });
  t.after(() => db.close());
  assert.equal(stats.failed, 1);
  const s = indexStatus(db);
  assert.equal(s.files, 1);
  assert.deepEqual(s.by_kind, { md: 1 });
  assert.equal(s.failed_files[0]?.path, "broken.docx");
  assert.ok((s.last_scan as { at: string }).at);
});

test("an index from an older schema version is rebuilt", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fam-schema-"));
  const path = join(dir, "index.db");
  const db1 = new IndexDB(path);
  db1.insertFile({ path: "x.md", mtime: 1, size: 1, kind: "md" });
  db1.setMeta("schema_version", "1");
  db1.close();
  const db2 = new IndexDB(path);
  assert.equal(db2.listAllFiles().length, 0);
  assert.equal(db2.getMeta("schema_version"), "2");
  db2.close();
});

test("xlsx rows read as 列名: 値 with the real row number", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "fam-x-"));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("台帳");
  ws.addRow(["品名", "数量"]);
  ws.addRow(["ノートPC", 3]);
  await wb.xlsx.writeFile(join(dir, "t.xlsx"));
  const { readFileSync } = await import("node:fs");
  const { db } = await indexFolder({ "t.xlsx": readFileSync(join(dir, "t.xlsx")) });
  t.after(() => db.close());
  const r = readContext(db, ReadContextInputSchema.parse({ path: "t.xlsx", sheet: "台帳", row: 2, before: 0, after: 0 }));
  assert.equal(r.chunks.at(-1)?.text, "品名: ノートPC / 数量: 3");
  assert.deepEqual(r.chunks.at(-1)?.location, { kind: "xlsx", sheet: "台帳", cell: "A2", row: 2 });
});
