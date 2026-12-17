import type { NextRequest } from "next/server";
import { getCurrentAdmin } from "@/server/auth";
import { withAdmin } from "@/server/db";
import { DATASETS, toCsv, toPdf } from "@/server/export";

const MAX_ROWS = { csv: 50_000, pdf: 2_000 } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD in Sri Lanka time → ISO instant at local midnight. */
function colomboMidnight(ymd: string): string {
  return new Date(`${ymd}T00:00:00+05:30`).toISOString();
}

function ymdColombo(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/export/[dataset]">) {
  const admin = await getCurrentAdmin();
  if (!admin) return new Response("Sign in required.", { status: 401 });

  const { dataset: key } = await ctx.params;
  const dataset = Object.hasOwn(DATASETS, key) ? DATASETS[key] : undefined;
  if (!dataset) return new Response("Unknown dataset.", { status: 404 });

  const sp = request.nextUrl.searchParams;
  const format = sp.get("format") === "pdf" ? "pdf" : "csv";
  const today = ymdColombo(new Date());
  const defaultFrom = ymdColombo(new Date(Date.now() - 365 * 86_400_000));
  const fromDay = DAY.test(sp.get("from") ?? "") ? sp.get("from")! : defaultFrom;
  const toDay = DAY.test(sp.get("to") ?? "") ? sp.get("to")! : today;
  if (fromDay > toDay) return new Response("'from' must be on or before 'to'.", { status: 400 });

  const from = colomboMidnight(fromDay);
  const to = new Date(new Date(colomboMidnight(toDay)).getTime() + 86_400_000).toISOString();
  const limit = MAX_ROWS[format];

  const rows = await withAdmin(admin, async (tx) => {
    const result = await dataset.query(tx, { from, to }, limit + 1);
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
  const pdf = await toPdf(dataset, data, { from: fromDay, to: toDay, generatedBy: admin.fullName, truncated });
  return new Response(pdf as BodyInit, { headers: { ...headers, "Content-Type": "application/pdf" } });
}
