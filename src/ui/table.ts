/** Number shown in a cell, or NaN for a dash or a word. */
function cellNumber(text: string): number {
  return Number(text.replace(/,/g, '') || NaN);
}

/** Order of the rows for a column. Column 0 is the name of the point: original order. */
export function sortRows(rows: string[][], column: number, descending: boolean): number[] {
  const order = rows.map((_, i) => i);
  const sign = descending ? -1 : 1;
  if (column === 0) return descending ? order.reverse() : order;
  const values = rows.map((r) => cellNumber(r[column]));
  return order.sort((a, b) => {
    const [x, y] = [values[a], values[b]];
    if (Number.isNaN(x) && Number.isNaN(y)) return sign * rows[a][column].localeCompare(rows[b][column]) || a - b;
    // Cells without a number stay at the end in both directions.
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
    return sign * (x - y) || a - b;
  });
}
