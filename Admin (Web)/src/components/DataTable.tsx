import Link from "next/link";
import clsx from "clsx";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { EmptyState, buttonClass } from "./ui";
import { PAGE_SIZE, withParams, type SearchParams } from "@/lib/params";

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  empty = "Nothing to show yet.",
  emptyDescription,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  empty?: string;
  emptyDescription?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-white">
        <EmptyState title={empty} description={emptyDescription} />
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-sm">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-line bg-cream/60 text-xs font-semibold uppercase tracking-wide text-muted">
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className={clsx("px-4 py-3", c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="align-top hover:bg-brand-50/40">
              {columns.map((c) => (
                <td key={c.header} className={clsx("px-4 py-3", c.className)}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface FilterSelect {
  name: string;
  label: string;
  options: { value: string; label: string }[];
}

/** GET form that writes search/filter values into the URL. */
export function Filters({
  sp,
  searchPlaceholder,
  selects = [],
  extra,
}: {
  sp: SearchParams;
  searchPlaceholder?: string;
  selects?: FilterSelect[];
  extra?: ReactNode;
}) {
  const value = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  return (
    <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
      {searchPlaceholder ? (
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            name="q"
            defaultValue={value("q")}
            placeholder={searchPlaceholder}
            className="input pl-9"
            aria-label="Search"
          />
        </div>
      ) : null}
      {selects.map((s) => (
        <label key={s.name} className="min-w-40">
          <span className="label">{s.label}</span>
          <select name={s.name} defaultValue={value(s.name)} className="input">
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {extra}
      <button type="submit" className={buttonClass("primary")}>
        Apply
      </button>
    </form>
  );
}

export function Pagination({
  sp,
  page,
  total,
  pageSize = PAGE_SIZE,
  basePath,
}: {
  sp: SearchParams;
  page: number;
  total: number;
  pageSize?: number;
  basePath: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted">
      <span>
        {from}–{to} of {total.toLocaleString()}
      </span>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link className={buttonClass("secondary", "sm")} href={`${basePath}${withParams(sp, { page: page - 1 })}`}>
            <ChevronLeft className="size-4" /> Prev
          </Link>
        ) : null}
        <span>
          Page {page} / {pages}
        </span>
        {page < pages ? (
          <Link className={buttonClass("secondary", "sm")} href={`${basePath}${withParams(sp, { page: page + 1 })}`}>
            Next <ChevronRight className="size-4" />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
