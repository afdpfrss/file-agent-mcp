# file-agent-mcp(PC のフォルダを Claude から検索する MCP サーバー)

自分の PC のフォルダにある **Word・Excel・PDF・CSV・Markdown・テキスト** を索引にして、Claude Desktop などの AI から「交通費の締めはいつ?」「予備のパソコンはどこ?」と聞けるようにする MCP サーバーです。ファイルは PC の外に出ず、索引は SQLite のファイル 1 つだけ。API キーもクラウドも使いません。

> チームで使う Web アプリ版は別の作品 [document-agent](https://github.com/afdpfrss/document-agent) です。こちらは **個人の PC で、自分の AI から自分のフォルダを検索する** ための道具です。
>
> `examples/sample-office/` は架空の会社「株式会社サンプル商事」の **架空のサンプルデータ** です。

## スクリーンショット

実際の実行結果です(`examples/sample-office` に対して実行。Claude からはこの JSON が見えます)。

![キーワード検索。Excel の行は列名つきで返る](docs/images/search.png)

![PDF の議事録から該当ページを見つける](docs/images/search-pdf.png)

![索引の状態](docs/images/status.png)

## こんな業務・ご依頼に

- **共有フォルダの「あの資料どこ?」をなくしたい**: 規程・手順書・議事録・台帳が Word / Excel / PDF に散らばっていても、Claude に聞けば該当ファイルと箇所が返る。
- **社外のクラウドに上げられない資料を AI で扱いたい**: ファイルも索引も手元の PC のまま。AI に渡るのは検索で見つかった部分だけ。
- **Claude を社内の業務に組み込みたい(MCP サーバーの開発)**: 社内システムや独自のファイル形式に合わせた MCP サーバーの作成・改修。

## アピールする技術

| 技術 | この作品での使いどころ |
|---|---|
| MCP(Model Context Protocol)/ TypeScript | `search_files`・`read_context`・`list_files`・`index_status` の 4 ツールを stdio で提供 |
| SQLite FTS5(trigram) | 日本語を単語に区切らずに部分一致で検索。BM25 で並べ替え |
| 日本語検索の工夫 | 2 文字の語(「経費」「有給」)は trigram で引けないため LIKE で補う。記号入りの語も安全に検索。全角・半角や PDF 特有の字形(「⽉」→「月」)を正規化 |
| 文書の読み取り | Word(mammoth)の見出し、Excel(ExcelJS)の列名、CSV、PDF(unpdf)のページを位置情報つきで索引化 |
| 差分更新 | 起動時は更新日時とサイズで変わったファイルだけ読み直し、起動中はフォルダを監視(chokidar)して自動更新 |
| テスト | Node のテストランナーで 45 件。実際に MCP クライアントから stdio で接続するテストを含む |

## 機能一覧

- **search_files**: キーワード検索(スペース区切り。全部含む / どれか含む を選べる)。ファイル種別・フォルダで絞り込み。結果にはファイルのパス、位置(行・段落・シートと行・ページ)、その箇所の **見出し**、該当語を `<<>>` で囲んだ抜粋が付く。0 件のときは、AI に言い換えて再検索するよう促すヒントを返す。
- **read_context**: 検索で見つかった箇所の前後を読む。表(Excel / CSV)は見出し行を必ず添える。
- **list_files**: 索引にあるファイルの一覧(新しい順 / パス順、名前で絞り込み)。「最近更新された資料は?」に使う。
- **index_status**: 種類ごとのファイル数、最後に読み込んだ日時、読めなかったファイル(壊れたファイル・パスワード付きなど)。
- **Excel・CSV は「列名: 値」で索引**: 「品名: ノートパソコン(予備機) / 設置場所: 本社1F 総務の棚」のように、どの列の値かが分かる形で返す。
- **CLI**: `file-agent-mcp search <フォルダ> <語>` / `status <フォルダ>` で、AI なしでも同じ検索を試せる。

## 使い方

Node.js 22 以上が必要です。

```bash
git clone https://github.com/afdpfrss/file-agent-mcp.git
cd file-agent-mcp
npm install
npm run build

# まずサンプルで試す(AI なしで検索結果を確認)
node dist/index.js search examples/sample-office "交通費 締め"
node dist/index.js status examples/sample-office
```

Claude Desktop に登録する(設定ファイル `claude_desktop_config.json`):

```jsonc
{
  "mcpServers": {
    "my-files": {
      "command": "node",
      "args": ["<clone したフォルダ>/dist/index.js", "<検索したいフォルダ>"]
    }
  }
}
```

Claude Desktop を再起動し、「経費精算の締め切りを社内資料で調べて」のように頼むと、Claude がツールを呼んで答えます。

オプション:

| オプション | 内容 |
|---|---|
| `--db-path <path>` | 索引ファイルの場所(既定: `<フォルダ>/.file-agent-mcp/index.db`) |
| `--no-watch` | 起動時に読み込むだけで、以後の変更は監視しない |
| `--kinds md,pdf` / `--limit <n>` / `--any` | CLI の `search` 用 |

`node_modules`・`.git`・`dist` などのフォルダは読み飛ばします。

## 構成

```
src/
  index.ts            CLI(MCP サーバーの起動 / search / status)
  server.ts           MCP のツール定義と呼び出し
  tools/search.ts     キーワード検索(FTS5 + 短い語の LIKE 補完、抜粋の作成)
  tools/files.ts      read_context / list_files / index_status
  index/db.ts         SQLite(スキーマの版が変わったら索引を作り直す)
  index/ingest.ts     フォルダの走査、差分更新、読めなかったファイルの記録
  index/watcher.ts    フォルダの監視
  extractors/         md / txt / docx / xlsx / csv / pdf の読み取り(見出し・列名つき)
  util/text.ts        文字の正規化(NFKC と PDF の部首文字)
examples/sample-office/  架空のサンプル(6 形式)
scripts/              サンプルの生成、スクリーンショット
```

設計の要点:

- **AI に「grep」を渡す**: 意味検索(ベクトル)ではなくキーワード検索にしています。手元の Ollama の nomic-embed-text で日本語の言い換え(「パソコンが壊れた」→「PC が故障」)を試したところ 4 問中 1 問しか当たらず、差もわずかだったため採用しませんでした。言い換えは呼び出し側の Claude が得意なので、0 件のときに言い換えを促すヒントを返す形にしています。
- **位置情報を細かく返す**: 行・段落・シートと行・ページと見出しを返すので、AI が「どのファイルのどこに書いてあるか」を正確に答えられる。
- **ファイルを書き換えない**: 読むだけ。索引は `.file-agent-mcp/` に置き、消せば作り直せる。

## テスト

```bash
npm test        # 45 件
npm run typecheck
```

- 日本語: 2 文字の語、全角スペース区切り、記号入りの語、全部含む / どれか含む、0 件のヒント、PDF の部首文字の正規化。
- 読み取り: Markdown と Word の見出し、Excel の列名と行番号、CSV の引用符、壊れたファイルの記録。
- ツール: 前後の読み取り(表の見出し行を含む)、ファイル一覧の並び順、索引の状態、古い版の索引の作り直し。
- サンプル: `examples/sample-office` の 6 形式がすべてエラーなく読め、各ファイルの内容で検索できること。
- MCP: 実際にサーバーを起動して MCP クライアントから stdio で接続し、ツール一覧と検索・入力エラーを確認。
- GitHub Actions で Linux / macOS / Windows × Node 22 / 24 を実行。

## 制作について

個人制作です。設計・実装に Claude Code(AI)を活用しています。サンプルデータはすべて架空のものです。ライセンスは閲覧のみ・無断利用禁止(`LICENSE` を参照)です。
MCP サーバーの開発や、社内資料を AI で検索できるようにするご相談は、クラウドワークス・ランサーズ・ココナラの **Suno12** までお気軽にどうぞ。
