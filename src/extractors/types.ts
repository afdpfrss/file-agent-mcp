export type FileKind = "md" | "txt" | "docx" | "xlsx" | "csv" | "pdf";

export const FILE_KINDS: readonly FileKind[] = ["md", "txt", "docx", "xlsx", "csv", "pdf"] as const;

// Where a chunk sits inside its file. `heading` is the nearest heading path
// (e.g. "経費精算 > 交通費") when the format has headings, so a hit can be
// understood without opening the file.
export type ChunkLocation =
  | { kind: "md"; line: number; heading?: string }
  | { kind: "txt"; line: number }
  | { kind: "docx"; paragraph: number; heading?: string }
  | { kind: "xlsx"; sheet: string; cell: string; row: number }
  | { kind: "csv"; row: number }
  | { kind: "pdf"; page: number };

export interface ExtractedChunk {
  text: string;
  location: ChunkLocation;
}

export interface Extractor {
  readonly kind: FileKind;
  canHandle(filePath: string): boolean;
  extract(filePath: string): Promise<ExtractedChunk[]>;
}
