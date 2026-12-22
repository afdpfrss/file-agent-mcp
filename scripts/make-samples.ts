// Generates the fictional sample folder examples/sample-office/ used in the
// README, the screenshots and the tests. Every company, person and number in
// it is made up.
//   npx tsx scripts/make-samples.ts
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";
import { chromium } from "playwright";

const ROOT = join(process.cwd(), "examples", "sample-office");
rmSync(ROOT, { recursive: true, force: true });
for (const d of ["社内規程", "総務", "議事録", "メモ"]) mkdirSync(join(ROOT, d), { recursive: true });

// ---- Markdown: 就業規則(抜粋) ----
writeFileSync(
  join(ROOT, "社内規程", "就業規則_抜粋.md"),
  `# 就業規則(抜粋)

株式会社サンプル商事(架空の会社)の就業規則のうち、問い合わせの多い条文を抜き出したものです。

## 第3章 勤務時間

### 第15条 始業・終業
始業は午前9時、終業は午後6時とし、休憩は正午から午後1時までの1時間とする。
フレックスタイム制の対象者は、コアタイムを午前10時から午後3時までとする。

### 第16条 時間外勤務
時間外勤務は、事前に所属長の承認を得て行う。月45時間を超える見込みのときは、人事部に届け出る。

## 第4章 休暇

### 第22条 年次有給休暇
入社日から6か月継続勤務し、所定労働日の8割以上出勤した社員に10日の年次有給休暇を与える。
有給休暇は半日単位で取得できる。申請は原則として前日までに勤怠システムで行う。

### 第23条 特別休暇
本人の結婚は5日、配偶者の出産は3日、父母・配偶者・子の葬儀は5日の特別休暇を与える。
`,
);

// ---- Text: 引き継ぎメモ ----
writeFileSync(
  join(ROOT, "メモ", "引き継ぎメモ_総務.txt"),
  [
    "総務の引き継ぎメモ(2026年4月 佐藤 → 鈴木)",
    "",
    "・複合機のトナーは毎月第2水曜に在庫を確認し、残り2本で発注する。",
    "・来客用の駐車場は2台分。予約は共有カレンダーの「来客駐車場」に入れる。",
    "・パソコンの故障は情報システム担当の高橋さんへ。代替機は総務の棚に2台ある。",
    "・郵便物の受け取りは午前10時と午後3時の2回。",
  ].join("\n") + "\n",
);

// ---- CSV: 取引先一覧 ----
writeFileSync(
  join(ROOT, "総務", "取引先一覧.csv"),
  [
    "取引先名,区分,担当者,電話,支払条件",
    "株式会社ミナト文具(架空),消耗品,営業部 青木,03-0000-1111,月末締め翌月末払い",
    "ヒカリ清掃サービス(架空),清掃,総務部 佐藤,03-0000-2222,月末締め翌月20日払い",
    "株式会社ツバサ運輸(架空),配送,物流課 森,03-0000-3333,20日締め翌月10日払い",
    "\"オフィス家具のカエデ(架空)\",什器,総務部 鈴木,03-0000-4444,\"納品後30日以内, 振込\"",
  ].join("\n") + "\n",
);

// ---- Excel: 備品台帳 ----
{
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("備品台帳");
  ws.addRow(["管理番号", "品名", "数量", "設置場所", "購入日", "担当"]);
  const rows: Array<[string, string, number, string, string, string]> = [
    ["B-001", "ノートパソコン(14型)", 12, "本社2F 営業部", "2025-04-01", "高橋"],
    ["B-002", "ノートパソコン(予備機)", 2, "本社1F 総務の棚", "2025-04-01", "高橋"],
    ["B-003", "カラー複合機", 1, "本社2F コピー室", "2023-10-15", "佐藤"],
    ["B-004", "プロジェクター", 2, "本社3F 会議室A・B", "2024-06-20", "佐藤"],
    ["B-005", "シュレッダー", 1, "本社2F コピー室", "2022-01-10", "鈴木"],
  ];
  for (const r of rows) ws.addRow(r);
  const ws2 = wb.addWorksheet("貸出記録");
  ws2.addRow(["日付", "管理番号", "品名", "借りた人", "返却予定"]);
  ws2.addRow(["2026-05-12", "B-002", "ノートパソコン(予備機)", "営業部 青木", "2026-05-19"]);
  ws2.addRow(["2026-05-20", "B-004", "プロジェクター", "人事部 小林", "2026-05-20"]);
  await wb.xlsx.writeFile(join(ROOT, "総務", "備品台帳.xlsx"));
}

// ---- Word: 経費精算の手順 ----
{
  const p = (text: string) => new Paragraph({ text });
  const h = (text: string, level: (typeof HeadingLevel)[keyof typeof HeadingLevel]) => new Paragraph({ text, heading: level });
  const doc = new Document({
    sections: [
      {
        children: [
          h("経費精算の手順", HeadingLevel.HEADING_1),
          p("株式会社サンプル商事(架空)の経費精算の手順です。"),
          h("1. 交通費", HeadingLevel.HEADING_2),
          p("交通費は月末締めとし、翌月5営業日までに経費精算システムで申請する。"),
          p("定期区間と重なる区間は精算できない。タクシーは終電後または荷物が多いときに限る。"),
          h("2. 立替経費", HeadingLevel.HEADING_2),
          p("1件3万円を超える購入は、事前に所属長の承認を得る。"),
          p("領収書は宛名を「株式会社サンプル商事」とし、原本を経理部に提出する。"),
          h("3. 振込", HeadingLevel.HEADING_2),
          p("承認済みの経費は、毎月25日に給与口座へ振り込む。25日が休日の場合は前営業日とする。"),
        ],
      },
    ],
  });
  writeFileSync(join(ROOT, "社内規程", "経費精算の手順.docx"), await Packer.toBuffer(doc));
}

// ---- PDF: 営業定例 議事録 (printed with the system Chrome) ----
{
  const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><style>
    body{font-family:"Hiragino Sans","Noto Sans JP",sans-serif;font-size:12pt;line-height:1.7;margin:24mm}
    h1{font-size:17pt} table{border-collapse:collapse} td,th{border:1px solid #999;padding:4px 8px}
    .pb{page-break-before:always}</style>
    <h1>営業部 定例会議 議事録(2026年5月)</h1>
    <p>日時: 2026年5月11日 9:30〜10:30 / 場所: Web会議 / 書記: 松本(すべて架空)</p>
    <h2>1. 4月の実績</h2>
    <p>売上は 1,240万円(目標比 103%)。問い合わせへの一次回答までの平均は 6.2 時間で、目標の 4 時間に届かなかった。</p>
    <h2>2. 値引きの承認ルールの変更</h2>
    <table><tr><th>値引き率</th><th>承認者</th></tr>
    <tr><td>5%以下</td><td>担当者(事後に課長へ報告)</td></tr>
    <tr><td>5%超〜15%以下</td><td>課長(1営業日以内)</td></tr>
    <tr><td>15%超</td><td>部長(2営業日以内)</td></tr></table>
    <h2 class="pb">3. 決定事項と宿題</h2>
    <p>値引きの新ルールは 2026年6月1日の見積から適用する。</p>
    <p>宿題: 問い合わせ当番表(6月分)を第1課長が5月22日までに作成する。</p>`;
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  await page.setContent(html);
  await page.pdf({ path: join(ROOT, "議事録", "2026-05_営業部定例.pdf"), format: "A4" });
  await browser.close();
}

console.log(`sample folder written: examples/sample-office/`);
