import type { ReactNode } from "react";
import "./table.css";

export type Column<Row> = {
  key: string;
  title: string;
  cell: (row: Row) => ReactNode;
  /** Left out on a phone and a tablet. The rest must still make sense. */
  wideOnly?: boolean;
  align?: "end";
};

/**
 * Compare things side by side. The first column names the row. With `onSelect`, that name is a
 * button, and the whole row can be pressed with a pointer.
 */
export function DataTable<Row>(props: {
  /** Says what the table is, for screen readers. */
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
  keyOf: (row: Row) => string;
  selected?: string;
  onSelect?: (key: string) => void;
}) {
  const { caption, columns, rows, keyOf, selected, onSelect } = props;
  const look = (column: Column<Row>) =>
    [column.wideOnly && "is-wide", column.align && "is-end"].filter(Boolean).join(" ") || undefined;
  const [first, ...rest] = columns;
  if (!first) return null;
  return (
    <table className="ui-table">
      <caption className="unseen">{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key} scope="col" className={look(column)}>
              {column.title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const key = keyOf(row);
          const is = [onSelect && "is-open", key === selected && "is-selected"];
          return (
            <tr
              key={key}
              className={is.filter(Boolean).join(" ") || undefined}
              onClick={(event) => {
                // Links and buttons in a cell do their own thing.
                if (onSelect && !(event.target as Element).closest("a, button")) onSelect(key);
              }}
            >
              <th scope="row">
                {onSelect ? (
                  <button
                    type="button"
                    aria-pressed={key === selected}
                    onClick={() => onSelect(key)}
                  >
                    {first.cell(row)}
                  </button>
                ) : (
                  first.cell(row)
                )}
              </th>
              {rest.map((column) => (
                <td key={column.key} className={look(column)}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** For a cell without a fact, so that nobody has to guess what an empty one means. */
export const NotKnown = ({ children = "Not known" }: { children?: ReactNode }) => (
  <span className="ui-not-known">{children}</span>
);
