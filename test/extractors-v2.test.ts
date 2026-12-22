import { test } from "node:test";
import assert from "node:assert/strict";
import { markdownChunks } from "../src/extractors/markdown.js";
import { parseCsv } from "../src/extractors/csv.js";
import { looksLikeHeader, rowText } from "../src/extractors/table.js";
import { __test } from "../src/extractors/docx.js";

test("markdown chunks carry the heading path and ignore # inside code fences", () => {
  const chunks = markdownChunks("# A\ntext a\n## B\ntext b\n```\n# not a heading\n```\n# C\ntext c\n");
  const byText = Object.fromEntries(chunks.map((c) => [c.text, c.location]));
  assert.deepEqual(byText["text b"], { kind: "md", line: 4, heading: "A > B" });
  assert.deepEqual(byText["# not a heading"], { kind: "md", line: 6, heading: "A > B" });
  assert.deepEqual(byText["text c"], { kind: "md", line: 9, heading: "C" });
});

test("docx paragraphs carry the heading path", () => {
  const chunks = __test.paragraphsFromHtml("<h1>経費</h1><p>前文</p><h2>交通費</h2><p>月末締め</p>");
  assert.deepEqual(chunks.map((c) => c.text), ["経費", "前文", "交通費", "月末締め"]);
  assert.deepEqual(chunks[3]?.location, { kind: "docx", paragraph: 4, heading: "経費 > 交通費" });
});

test("parseCsv handles quotes, escaped quotes and commas inside fields", () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi"""\n'), [
    ["a", "b"],
    ["x, y", 'say "hi"'],
  ]);
});

test("table helpers detect headers and label values", () => {
  assert.equal(looksLikeHeader(["品名", "数量"]), true);
  assert.equal(looksLikeHeader(["ノートPC", "3"]), false);
  assert.equal(looksLikeHeader(["備品台帳"]), false);
  assert.equal(rowText(["品名", "数量"], ["PC", "3"]), "品名: PC / 数量: 3");
  assert.equal(rowText(null, ["PC", "", "3"]), "PC / 3");
});
