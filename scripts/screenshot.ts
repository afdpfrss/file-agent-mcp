// Renders real CLI output (examples/sample-office) as terminal-style images
// for the README.   npx tsx scripts/screenshot.ts
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const db = join(mkdtempSync(join(tmpdir(), "fam-shot-")), "index.db");
const run = (args: string[]) =>
  execFileSync(process.execPath, ["--import", "tsx", "src/index.ts", ...args, "--db-path", db], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const highlight = (s: string) => esc(s).replace(/&lt;&lt;(.*?)&gt;&gt;/g, '<mark>$1</mark>');

const shots = [
  { name: "search", cmd: ["search", "examples/sample-office", "パソコン", "--limit", "3"] },
  { name: "search-pdf", cmd: ["search", "examples/sample-office", "値引き 課長", "--limit", "1"] },
  { name: "status", cmd: ["status", "examples/sample-office"] },
];

mkdirSync("docs/images", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
for (const s of shots) {
  const out = run(s.cmd);
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#eef0f3;font-family:"Hiragino Sans",sans-serif}
    .win{margin:24px;border-radius:10px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.12);background:#1e2329}
    .bar{background:#2b3138;color:#9aa4ae;font-size:13px;padding:8px 14px}
    pre{margin:0;padding:16px 18px;color:#d7dde3;font:14px/1.55 "SF Mono",Menlo,"Hiragino Sans",monospace;white-space:pre-wrap}
    .cmd{color:#8fd19e} mark{background:#5c4b16;color:#ffe08a;border-radius:2px}
  </style><div class="win"><div class="bar">ターミナル(examples/sample-office は架空のサンプル)</div>
  <pre><span class="cmd">$ file-agent-mcp ${esc(s.cmd.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" "))}</span>\n${highlight(out)}</pre></div>`;
  const page = await browser.newPage({ viewport: { width: 980, height: 400 }, deviceScaleFactor: 2 });
  await page.setContent(html);
  await page.locator(".win").screenshot({ path: `docs/images/${s.name}.png` });
  await page.close();
  console.log(`docs/images/${s.name}.png`);
}
await browser.close();
