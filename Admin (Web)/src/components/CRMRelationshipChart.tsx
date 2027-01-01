"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CrmMonthlyActivity } from "@/server/repos/crm";

function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
}

export function CRMRelationshipChart({ data }: { data: CrmMonthlyActivity[] }) {
  const rows = data.map((item) => ({ ...item, label: monthLabel(item.month) }));
  const hasActivity = rows.some((row) => row.agreements > 0 || row.orders > 0);

  return (
    <div>
      {!hasActivity ? (
        <p className="mb-2 text-sm text-muted">
          No agreements or buyer orders were created during this period.
        </p>
      ) : null}
      <div
        className="h-64 w-full min-w-0"
        role="img"
        aria-label="Farmer-buyer agreements and buyer orders created per month for the last six months"
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} barGap={3} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="#EFE9E0" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: "#E8E0D5" }}
              tick={{ fill: "#6B6B6B", fontSize: 12 }}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#6B6B6B", fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: "rgba(31,122,77,0.06)" }}
              contentStyle={{ borderRadius: 8, borderColor: "#E8E0D5", fontSize: 12 }}
              labelStyle={{ color: "#1B1B1B", fontWeight: 600 }}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: "#1B1B1B" }} />
            <Bar
              dataKey="agreements"
              name="Agreements created"
              fill="#1F7A4D"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
            <Bar
              dataKey="orders"
              name="Buyer orders created"
              fill="#74C69D"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer select-none">View monthly data as a table</summary>
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">Monthly agreements and buyer orders created</caption>
          <thead>
            <tr>
              <th className="py-1">Month</th>
              <th className="py-1 text-right">Agreements created</th>
              <th className="py-1 text-right">Buyer orders created</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.month} className="border-t border-line">
                <td className="py-1">{row.month}</td>
                <td className="py-1 text-right">{row.agreements}</td>
                <td className="py-1 text-right">{row.orders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
