import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { z } from "zod";
import { SearchInputSchema, searchFiles } from "./tools/search.js";
import {
  ListFilesInputSchema,
  ReadContextInputSchema,
  indexStatus,
  listFiles,
  readContext,
} from "./tools/files.js";
import type { IndexDB } from "./index/db.js";
import { FILE_KINDS } from "./extractors/types.js";
import { log } from "./util/logger.js";
import { PKG_NAME, PKG_VERSION } from "./version.js";

const kindsSchema = {
  type: "array",
  items: { type: "string", enum: [...FILE_KINDS] },
  description: "Filter by file kinds.",
};

interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  parse?: z.ZodTypeAny;
  run: (db: IndexDB, args: never) => unknown;
}

export const TOOLS: ToolDef[] = [
  {
    name: "search_files",
    description:
      "Keyword search across the indexed local folder (Markdown, text, Word .docx, Excel .xlsx, CSV, PDF). " +
      "Works well for Japanese: keywords of any length match as substrings. Separate keywords with spaces. " +
      "Each hit has the file path, a location (line / paragraph / sheet+row / page, plus the heading it sits under) " +
      "and a snippet with matches in <<double angle brackets>>. " +
      "If nothing matches, retry with synonyms or match: \"any\" before concluding the information is absent. " +
      "Use read_context to read around a hit before answering.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string", minLength: 1, maxLength: 500, description: "Keywords separated by spaces, e.g. \"交通費 締め\"." },
        match: { type: "string", enum: ["all", "any"], description: "all (default): every keyword in the same passage. any: at least one." },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Maximum hits. Default 20." },
        kinds: kindsSchema,
        path_prefix: { type: "string", description: "Only paths starting with this (relative, POSIX style), e.g. \"議事録/\"." },
        fts_syntax: { type: "boolean", description: "Advanced: pass the query to SQLite FTS5 as-is (OR, NEAR, \"phrase\")." },
      },
    },
    parse: SearchInputSchema,
    run: (db, args) => searchFiles(db, args),
  },
  {
    name: "read_context",
    description:
      "Read the passage around a search hit (or the start of a file). Give the path and the position from the hit: " +
      "line for md/txt, paragraph for docx, sheet + row for xlsx, row for csv, page for pdf. " +
      "For tables the header row is always included so values can be interpreted.",
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: {
        path: { type: "string", description: "Path as returned by search_files or list_files." },
        line: { type: "integer", minimum: 1 },
        paragraph: { type: "integer", minimum: 1 },
        sheet: { type: "string" },
        row: { type: "integer", minimum: 1 },
        page: { type: "integer", minimum: 1 },
        before: { type: "integer", minimum: 0, maximum: 50, description: "Passages before the position. Default 5." },
        after: { type: "integer", minimum: 0, maximum: 50, description: "Passages after the position. Default 10." },
      },
    },
    parse: ReadContextInputSchema,
    run: (db, args) => readContext(db, args),
  },
  {
    name: "list_files",
    description:
      "List indexed files with kind, size, last modified time and passage count. " +
      "Use it to answer \"what files are there about X\" or \"what changed recently\" (sort: recent).",
    inputSchema: {
      type: "object",
      properties: {
        path_prefix: { type: "string" },
        name_contains: { type: "string", description: "Substring of the path or file name." },
        kinds: kindsSchema,
        sort: { type: "string", enum: ["recent", "path"], description: "Default recent (newest first)." },
        limit: { type: "integer", minimum: 1, maximum: 500, description: "Default 50." },
      },
    },
    parse: ListFilesInputSchema,
    run: (db, args) => listFiles(db, args),
  },
  {
    name: "index_status",
    description:
      "How many files and passages are indexed per kind, when the folder was last scanned, and which files could not be read (e.g. scanned PDFs without text, password-protected files).",
    inputSchema: { type: "object", properties: {} },
    run: (db) => indexStatus(db),
  },
];

export async function callTool(db: IndexDB, name: string, rawArgs: unknown) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) {
    return { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] };
  }
  let args: unknown = {};
  if (tool.parse) {
    const parsed = tool.parse.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      return { isError: true, content: [{ type: "text", text: `Invalid arguments: ${parsed.error.message}` }] };
    }
    args = parsed.data;
  }
  try {
    const result = tool.run(db, args as never);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (err) {
    return { isError: true, content: [{ type: "text", text: (err as Error).message }] };
  }
}

export async function runMcpServer(db: IndexDB): Promise<void> {
  const server = new Server(
    { name: PKG_NAME, version: PKG_VERSION },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) =>
    callTool(db, req.params.name, req.params.arguments),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  log.info("MCP stdio server connected");
}
