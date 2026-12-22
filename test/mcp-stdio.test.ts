import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Starts the real server over stdio, the way Claude Desktop does.
test("MCP over stdio: lists four tools and answers a search", async (t) => {
  const dbPath = join(mkdtempSync(join(tmpdir(), "fam-mcp-")), "index.db");
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", "src/index.ts", "examples/sample-office", "--no-watch", "--db-path", dbPath],
    stderr: "ignore",
  });
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
  t.after(() => client.close());

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(), ["index_status", "list_files", "read_context", "search_files"]);

  const res = await client.callTool({ name: "search_files", arguments: { query: "予備機" } });
  const body = JSON.parse((res.content as Array<{ text: string }>)[0]!.text);
  assert.ok(body.total_hits >= 2);

  const bad = await client.callTool({ name: "search_files", arguments: { query: "" } });
  assert.equal(bad.isError, true);
});
