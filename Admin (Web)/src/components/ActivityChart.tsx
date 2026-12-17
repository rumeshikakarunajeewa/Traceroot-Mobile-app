"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Validated with the dataviz palette checker on white: no FAILs (CVD ΔE ≥ 8).
const RECORDS = "#1F7A4D";
const CORRECTIONS = "#E76F51";

function label(date: string) {
  const d = new Date(`${date}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit" });
}

export function ActivityChart({ data }: { data: { date: string; records: number; corrections: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: label(d.date) }));
  return (
    <div>
      <div className="h-64 w-full" role="img" aria-label="Cultivation records and corrections per day for the last 7 days">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} barGap={2} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="#EFE9E0" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "#E8E0D5" }} tick={{ fill: "#6B6B6B", fontSize: 12 }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#6B6B6B", fontSize: 12 }} />
            <Tooltip
              cursor={{ fill: "rgba(31,122,77,0.06)" }}
              contentStyle={{ borderRadius: 8, borderColor: "#E8E0D5", fontSize: 12 }}
              labelStyle={{ color: "#1B1B1B", fontWeight: 600 }}
            />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: "#1B1B1B" }} />
            <Bar dataKey="records" name="Records" fill={RECORDS} radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="corrections" name="Corrections" fill={CORRECTIONS} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer select-none">Show as table</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr>
              <th className="py-1">Day</th>
              <th className="py-1 text-right">Records</th>
              <th className="py-1 text-right">Corrections</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.date} className="border-t border-line">
                <td className="py-1">{r.date}</td>
                <td className="py-1 text-right">{r.records}</td>
                <td className="py-1 text-right">{r.corrections}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
