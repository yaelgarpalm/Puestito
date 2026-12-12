"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface HourPoint {
  hour: string;
  total: number;
  count: number;
}

const fmt = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

function HourTooltip({ active, payload }: { active?: boolean; payload?: { payload: HourPoint }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-[#E4D8C3] bg-white px-3 py-2 text-base shadow-md">
      <p className="font-semibold text-[#302D24]">{p.hour}</p>
      <p className="tabular-nums text-[#302D24]">{fmt(p.total)}</p>
      <p className="text-[#3D392F]">{p.count} {p.count === 1 ? "venta" : "ventas"}</p>
    </div>
  );
}

/** Barras de ventas por hora (una sola serie, sin leyenda). */
export default function HourlySalesChart({ data }: { data: HourPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke="#EFE3C9" />
        <XAxis dataKey="hour" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6E675A" }} interval="preserveStartEnd" />
        <YAxis
          width={52}
          tickLine={false}
          axisLine={false}
          tick={{ fontSize: 11, fill: "#6E675A" }}
          tickFormatter={(v: number) => fmt(v)}
          allowDecimals={false}
        />
        <Tooltip content={<HourTooltip />} cursor={{ fill: "rgb(183 93 41 / 0.08)" }} />
        <Bar dataKey="total" fill="#B75D29" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
