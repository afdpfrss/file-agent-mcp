#!/usr/bin/env node
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { IndexDB } from "./index/db.js";
import { Ingester } from "./index/ingest.js";
import { Watcher } from "./index/watcher.js";
import { callTool, runMcpServer } from "./server.js";
import { PKG_VERSION } from "./version.js";
import { log } from "./util/logger.js";


const HELP = `file-agent-mcp <root-path>                 Start the MCP server (stdio)
file-agent-mcp search <root-path> <query>  Search once from the terminal and exit
file-agent-mcp status <root-path>          Show what is indexed and exit

  Keyword search across local files (Markdown / TXT / DOCX / XLSX / CSV / PDF),
  for Claude and other MCP clients.

Options:
  --db-path <path>     Override DB location
                       (default: <root>/.file-agent-mcp/index.db)
  --no-watch           One-shot index build; skip live file watching.
  --kinds md,pdf       (search) Restrict to these kinds.
  --limit <n>          (search) Maximum hits, default 10.
  --any                (search) Match any keyword instead of all.
  --version            Print version and exit.
  --help               Print this help and exit.

Env:
  FILE_AGENT_ROOT      Same as positional <root-path>.
`;

async function main(): Promise<void> {
  const parsed = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      "db-path": { type: "string" },
      "no-watch": { type: "boolean", default: false },
      kinds: { type: "string" },
      limit: { type: "string" },
      any: { type: "boolean", default: false },
      version: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });

  if (parsed.values.help) {
    process.stdout.write(HELP);
    return;
  }
  if (parsed.values.version) {
    process.stdout.write(`${PKG_VERSION}\n`);
    return;
  }

  const command =
    parsed.positionals[0] === "search" || parsed.positionals[0] === "status" ? parsed.positionals[0] : null;
  const positionals = command ? parsed.positionals.slice(1) : parsed.positionals;
  const rootArg = positionals[0] ?? process.env.FILE_AGENT_ROOT;
  if (!rootArg) {
    process.stderr.write("error: <root-path> is required\n\n");
    process.stderr.write(HELP);
    process.exit(1);
  }
  const rootAbs = resolve(rootArg);
  if (!existsSync(rootAbs) || !statSync(rootAbs).isDirectory()) {
    process.stderr.write(`error: not a directory: ${rootAbs}\n`);
    process.exit(1);
  }
  const dbPath =
    parsed.values["db-path"] ?? join(rootAbs, ".file-agent-mcp", "index.db");

  log.info(`root: ${rootAbs}`);
  log.info(`db:   ${dbPath}`);

  const db = new IndexDB(dbPath);
  const ingester = new Ingester(db, rootAbs);

  log.info("scanning...");
  const t0 = Date.now();
  const stats = await ingester.scanAll();
  log.info(
    `scan done in ${Date.now() - t0}ms ` +
      `(+${stats.added} ~${stats.updated} =${stats.unchanged} -${stats.removed} !${stats.failed})`,
  );

  if (command) {
    const args =
      command === "search"
        ? {
            query: positionals.slice(1).join(" "),
            limit: parsed.values.limit ? Number(parsed.values.limit) : 10,
            match: parsed.values.any ? "any" : "all",
            ...(parsed.values.kinds ? { kinds: parsed.values.kinds.split(",") } : {}),
          }
        : {};
    const res = await callTool(db, command === "search" ? "search_files" : "index_status", args);
    process.stdout.write(`${res.content[0]?.text ?? ""}\n`);
    db.close();
    process.exit(res.isError ? 1 : 0);
  }

  let watcher: Watcher | null = null;
  if (!parsed.values["no-watch"]) {
    watcher = new Watcher(rootAbs, ingester);
    watcher.start();
  }

  const shutdown = async (sig: string): Promise<void> => {
    log.info(`received ${sig}, shutting down`);
    if (watcher) await watcher.stop();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await runMcpServer(db);
}

main().catch((err) => {
  process.stderr.write(`fatal: ${(err as Error).stack ?? String(err)}\n`);
  process.exit(1);
});
