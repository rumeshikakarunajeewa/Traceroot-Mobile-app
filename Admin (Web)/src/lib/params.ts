/** Helpers for reading list-page search params. */

export type SearchParams = Record<string, string | string[] | undefined>;

export function str(sp: SearchParams, key: string, fallback = ""): string {
  const v = sp[key];
  const value = Array.isArray(v) ? v[0] : v;
  return (value ?? fallback).trim();
}

export function oneOf<T extends string>(sp: SearchParams, key: string, allowed: readonly T[], fallback: T): T {
  const v = str(sp, key);
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

export function page(sp: SearchParams): number {
  const n = Number.parseInt(str(sp, "page", "1"), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 10_000) : 1;
}

export const PAGE_SIZE = 25;

/** `%term%` for ILIKE, with LIKE wildcards in the term escaped. */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Build a query string from current params with overrides (empty values removed). */
export function withParams(sp: SearchParams, overrides: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value) q.set(k, value);
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null || v === undefined || v === "") q.delete(k);
    else q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}
