import { useState } from 'react';

/**
 * The figures behind a chart, as a real table.
 *
 * A chart on its own is not reachable by a screen reader, and SVG wedges are
 * not readable by anyone who wants an exact number. Collapsed by default so
 * it does not crowd the page, but it is markup, not an image, so it is
 * searchable and selectable once open.
 */
export function ChartDataTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  rows: string[][];
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className="chart-data-table" open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{open ? 'Hide' : 'Show'} the numbers</summary>
      <div className="chart-data-table-scroll">
        <table>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]}>
                <th scope="row">{row[0]}</th>
                {row.slice(1).map((cell, i) => <td key={columns[i + 1]}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
