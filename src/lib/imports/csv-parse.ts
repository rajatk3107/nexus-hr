/**
 * Minimal RFC 4180 CSV parser (client-safe, no dependencies).
 * Handles quoted cells, "" escapes, CRLF/LF, a leading UTF-8 BOM, and drops
 * blank lines and lines whose cells are all empty/whitespace (e.g. Excel's
 * trailing ",,,"). Dropped lines do not count toward row numbers.
 */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  // True once the current line has any content (a cell char, quote or comma).
  let lineHasContent = false;

  const endRow = () => {
    if (lineHasContent) {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
    }
    row = [];
    cell = '';
    lineHasContent = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      lineHasContent = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
      lineHasContent = true;
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
    } else if (ch === '\n') {
      endRow();
    } else {
      cell += ch;
      lineHasContent = true;
    }
  }
  endRow();
  return rows;
}
