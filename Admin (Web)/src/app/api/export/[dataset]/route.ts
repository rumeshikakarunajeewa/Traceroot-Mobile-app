import type { NextRequest } from "next/server";
import { getCurrentAdmin, hasRole } from "@/server/auth";
import { dbErrorMessage, withAdmin } from "@/server/db";
import { DATASETS, toCsv, toPdf } from "@/server/export";

const MAX_ROWS = { csv: 50_000, pdf: 2_000 } as const;
const MAX_RANGE_DAYS = 1826;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATASET_KEY_RE = /^[a-z0-9-]+$/;

function isValidCalendarDay(ymd: string): boolean {
  if (!DAY_RE.test(ymd)) return false;
  const [year, month, day] = ymd.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function colomboMidnight(ymd: string): string {
  return new Date(`${ymd}T00:00:00+05:30`).toISOString();
}

function ymdColombo(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
}

function parseFormat(raw: string | null): "csv" | "pdf" | null {
  if (raw === null || raw === "") return "csv";
  if (raw === "csv" || raw === "pdf") return raw;
  return null;
}

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/export/[dataset]">,
) {
  const admin = await getCurrentAdmin();
  if (!admin) return new Response("Sign in required.", { status: 401 });
  if (!hasRole(admin, "viewer")) {
    return new Response("Permission denied.", { status: 403 });
  }

  const { dataset: key } = await ctx.params;
  if (!DATASET_KEY_RE.test(key)) {
    return new Response("Unknown dataset.", { status: 404 });
  }
  const dataset = Object.hasOwn(DATASETS, key) ? DATASETS[key] : undefined;
  if (!dataset) return new Response("Unknown dataset.", { status: 404 });

  const sp = request.nextUrl.searchParams;
  const format = parseFormat(sp.get("format"));
  if (!format) {
    return new Response("Unsupported format. Use 'csv' or 'pdf'.", {
      status: 400,
    });
  }

  const rawFrom = sp.get("from");
  const rawTo = sp.get("to");

  if (rawFrom !== null && rawFrom !== "" && !isValidCalendarDay(rawFrom)) {
    return new Response("Invalid 'from' date. Use YYYY-MM-DD.", {
      status: 400,
    });
  }
  if (rawTo !== null && rawTo !== "" && !isValidCalendarDay(rawTo)) {
    return new Response("Invalid 'to' date. Use YYYY-MM-DD.", { status: 400 });
  }

  const today = ymdColombo(new Date());
  const defaultFrom = ymdColombo(new Date(Date.now() - 365 * 86_400_000));
  const fromDay = rawFrom ? rawFrom : defaultFrom;
  const toDay = rawTo ? rawTo : today;

  if (fromDay > toDay) {
    return new Response("'from' must be on or before 'to'.", { status: 400 });
  }

  const fromIso = colomboMidnight(fromDay);
  const toStartMs = new Date(colomboMidnight(toDay)).getTime();
  const fromMs = new Date(fromIso).getTime();
  if ((toStartMs - fromMs) / 86_400_000 > MAX_RANGE_DAYS) {
    return new Response("Date range cannot exceed 5 years.", { status: 400 });
  }

  const toIso = new Date(toStartMs + 86_400_000).toISOString();
  const limit = MAX_ROWS[format];

  try {
    const rows = await withAdmin(admin, async (tx) => {
      const result = await dataset.query(tx, { from: fromIso, to: toIso }, limit + 1);
      await tx`
        INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
        VALUES (${admin.actorProfileId}, 'DATA_EXPORTED', ${key}, NULL,
                ${tx.json({ format, from: fromDay, to: toDay, rows: Math.min(result.length, limit) })})
      `;
      return result;
    });

    const truncated = rows.length > limit;
    const data = truncated ? rows.slice(0, limit) : rows;
    const filename = `traceroot-${key}-${fromDay}_to_${toDay}.${format}`;
    const headers = {
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(truncated ? { "X-Export-Truncated": String(limit) } : {}),
    };

    if (format === "csv") {
      return new Response(toCsv(dataset, data), {
        headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
      });
    }

    const pdf = await toPdf(dataset, data, {
      from: fromDay,
      to: toDay,
      generatedBy: admin.fullName,
      truncated,
    });
    return new Response(pdf as BodyInit, {
      headers: { ...headers, "Content-Type": "application/pdf" },
    });
  } catch (error) {
    return new Response(dbErrorMessage(error), { status: 500 });
  }
}