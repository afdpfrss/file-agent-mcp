// Shared by xlsx and csv: turn a data row into "列名: 値 / 列名: 値" using the
// header row, so a hit on one cell still says what the other columns mean.
export function rowText(header: string[] | null, cells: string[]): string {
  if (!header) return cells.filter(Boolean).join(" / ");
  const parts: string[] = [];
  cells.forEach((v, i) => {
    if (!v) return;
    const h = header[i];
    parts.push(h ? `${h}: ${v}` : v);
  });
  return parts.join(" / ");
}

// A row counts as a header when it is all non-numeric text and has at least
// two cells (a single title cell above a table is not a header).
export function looksLikeHeader(cells: string[]): boolean {
  const filled = cells.filter((c) => c.trim() !== "");
  return filled.length >= 2 && filled.every((c) => !/^[-+]?[\d,.]+%?$/.test(c.trim()));
}
