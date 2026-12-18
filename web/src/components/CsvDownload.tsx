import type { ResultRow } from "../data/types";
import { resultsCsv, type CsvOptions } from "../data/csvExport";

/** Saves `rows` as a CSV file (see data/csvExport.ts), built only when clicked. */
export function CsvDownload({
  rows,
  fileName,
  options,
  children,
  title,
}: {
  rows: () => readonly ResultRow[];
  fileName: string;
  options?: CsvOptions;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      className="button button--sm button--secondary"
      title={title}
      onClick={() => {
        // A BOM so spreadsheet programs read the file as UTF-8.
        const blob = new Blob(["\ufeff", resultsCsv(rows(), options)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    >
      {children}
    </button>
  );
}
