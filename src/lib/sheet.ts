// Excel / CSV helpers (browser only): download a table, read a table.

export type Cell = string | number | null;

/** CSV text that Excel opens correctly with Bengali letters (UTF-8 with BOM). */
export function toCsv(headers: string[], rows: Cell[][]): string {
  const esc = (v: Cell) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers, ...rows].map((r) => r.map(esc).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Download a table as .xlsx or .csv. `name` has no extension. */
export async function exportTable(name: string, headers: string[], rows: Cell[][], format: "xlsx" | "csv") {
  if (format === "csv") {
    download(new Blob([toCsv(headers, rows)], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
    return;
  }
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  // A plain table: bold heading row, then the data (numbers stay numbers).
  const sheet = [
    headers.map((h) => ({ value: h, fontWeight: "bold" as const })),
    ...rows.map((r) =>
      r.map((v) => (v === null || v === undefined ? null : typeof v === "number" ? { value: v, type: Number } : { value: v })),
    ),
  ];
  const columns = headers.map((h) => ({ width: Math.max(12, Math.min(40, h.length + 4)) }));
  const blob = await writeExcelFile(sheet, { columns }).toBlob();
  download(blob, `${name}.xlsx`);
}

/** Read the first sheet of an .xlsx or a .csv file as rows of text. */
export async function readSpreadsheet(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  let raw: unknown[][];
  if (name.endsWith(".csv") || file.type === "text/csv") {
    const Papa = (await import("papaparse")).default;
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
    raw = parsed.data;
  } else if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    raw = (await readSheet(file)) as unknown[][];
  } else {
    throw new Error("শুধু .xlsx (Excel) বা .csv ফাইল দেওয়া যাবে।");
  }
  return raw.map((row) =>
    row.map((c) => {
      if (c === null || c === undefined) return "";
      if (c instanceof Date) return c.toISOString().slice(0, 10);
      return String(c).trim();
    }),
  );
}
