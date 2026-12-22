import { test } from "node:test";
import assert from "node:assert/strict";
import { SearchInputSchema, searchFiles, makeSnippet, splitTerms } from "../src/tools/search.js";
import { normalizeText } from "../src/util/text.js";
import { indexFolder } from "./helpers.js";

const files = {
  "規程/経費.md": "# 経費精算\n## 交通費\n交通費は月末締めで申請する。\nタクシーは終電後に限る。\n",
  "メモ.txt": "PC-100 の型番は在庫なし。\nパソコンの故障は高橋さんへ。\n有給の申請は前日まで。\n",
};
const q = (query: string, extra: Record<string, unknown> = {}) => SearchInputSchema.parse({ query, ...extra });

test("two-character Japanese keywords are found (trigram cannot index them)", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  assert.equal(searchFiles(db, q("経費")).total_hits, 1);
  assert.equal(searchFiles(db, q("有給")).total_hits, 1);
  assert.equal(searchFiles(db, q("締め")).total_hits, 1);
});

test("punctuation in a keyword does not break the query", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  assert.equal(searchFiles(db, q("PC-100")).total_hits, 1);
  assert.equal(searchFiles(db, q("交通費?")).total_hits, 0);
  assert.doesNotThrow(() => searchFiles(db, q('"unbalanced')));
});

test("match all needs every keyword in one passage; match any needs one", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  assert.equal(searchFiles(db, q("交通費 締め")).total_hits, 1);
  assert.equal(searchFiles(db, q("交通費 タクシー")).total_hits, 0);
  const any = searchFiles(db, q("交通費 タクシー", { match: "any" }));
  // the "## 交通費" heading line, the 交通費 line and the タクシー line
  assert.equal(any.total_hits, 3);
});

test("full-width space separates keywords", () => {
  assert.deepEqual(splitTerms("交通費\u3000締め  締め"), ["交通費", "締め"]);
});

test("no hits returns a hint for the calling model", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  const r = searchFiles(db, q("交通費 タクシー"));
  assert.match(r.hint ?? "", /match: "any"/);
  assert.equal(searchFiles(db, q("交通費")).hint, undefined);
});

test("hits carry the heading they sit under and a highlighted snippet", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  const hit = searchFiles(db, q("月末"));
  assert.deepEqual(hit.hits[0]?.location, { kind: "md", line: 3, heading: "経費精算 > 交通費" });
  assert.equal(hit.hits[0]?.snippet, "交通費は<<月末>>締めで申請する。");
});

test("kinds and path_prefix filters still apply", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  assert.equal(searchFiles(db, q("申請", { kinds: ["txt"] })).hits[0]?.path, "メモ.txt");
  assert.equal(searchFiles(db, q("申請", { path_prefix: "規程/" })).total_hits, 1);
});

test("fts_syntax passes FTS5 operators through", async (t) => {
  const { db } = await indexFolder(files);
  t.after(() => db.close());
  assert.equal(searchFiles(db, q("タクシー OR パソコン", { fts_syntax: true })).total_hits, 2);
});

test("PDF-style Kangxi radicals match ordinary kanji", async (t) => {
  // "⽉" (U+2F49) and "⻑" (U+2ED1) are what some PDFs extract for 月 / 長.
  const { db } = await indexFolder({ "a.md": "毎⽉25⽇に課⻑が承認する\n" });
  t.after(() => db.close());
  assert.equal(searchFiles(db, q("毎月25日")).total_hits, 1);
  assert.equal(searchFiles(db, q("課長")).total_hits, 1);
  assert.equal(normalizeText("ＡＢＣ１２３"), "ABC123");
});

test("makeSnippet trims long text around the first match", () => {
  const long = "あ".repeat(100) + "目的の語" + "い".repeat(100);
  const s = makeSnippet(long, ["目的の語"]);
  assert.ok(s.startsWith("…") && s.endsWith("…"));
  assert.ok(s.includes("<<目的の語>>"));
});
