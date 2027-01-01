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
import type { CrmMemberGrowth } from "@/server/repos/crm";

function monthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(date);
}

export function CRMMemberGrowthChart({ data }: { data: CrmMemberGrowth[] }) {
  const rows = data.map((item) => ({ ...item, label: monthLabel(item.month) }));
  const hasRegistrations = rows.some(
    (row) => row.farmers > 0 || row.buyers > 0 || row.suppliers > 0,
  );

  return (
    <div>
      {!hasRegistrations ? (
        <p className="mb-2 text-sm text-muted">
          No member registrations were recorded during this period.
        </p>
      ) : null}
      <div
        className="h-64 w-full min-w-0"
        role="img"
        aria-label="Farmer, buyer, and supplier registrations by month"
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
            <Bar dataKey="farmers" name="Farmers" fill="#1F7A4D" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="buyers" name="Buyers" fill="#74C69D" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="suppliers" name="Suppliers" fill="#40916C" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer select-none">View monthly data as a table</summary>
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">Monthly farmer, buyer, and supplier registrations</caption>
          <thead>
            <tr>
              <th className="py-1">Month</th>
              <th className="py-1 text-right">Farmers</th>
              <th className="py-1 text-right">Buyers</th>
              <th className="py-1 text-right">Suppliers</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.month} className="border-t border-line">
                <td className="py-1">{row.month}</td>
                <td className="py-1 text-right">{row.farmers}</td>
                <td className="py-1 text-right">{row.buyers}</td>
                <td className="py-1 text-right">{row.suppliers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
