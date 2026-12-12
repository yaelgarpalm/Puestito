"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDownRight, ArrowUpRight, Crown, Table2, BarChart3 } from "lucide-react";
import { Badge, fmtMXN } from "@/components/puestito/ui";
import type { HourPoint } from "./hourly-sales-chart";

// Recharts solo se descarga cuando se dibuja la gráfica (el resumen carga antes).
const HourlySalesChart = dynamic(() => import("./hourly-sales-chart"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-xl bg-[#F7F0E4]" />,
});

export interface DailySummaryData {
  today: { total: string; count: number; codi: string; cash: string; mixed: string; card?: string };
  yesterday: { total: string; count: number; sameTime?: string };
  hourly?: (HourPoint & { start: string })[];
  topProduct?: { name: string; count: number; total: string } | null;
  cashOpen: boolean;
}

/** Resumen del día del vendedor: total, desglose, comparativa con ayer y ventas por hora. */
export default function DailySummary({ today, yesterday, hourly = [], topProduct, cashOpen }: DailySummaryData) {
  const [showTable, setShowTable] = useState(false);
  const total = Number(today.total);
  // Se compara contra ayer hasta la misma hora, para no castigar al día que va empezando.
  const base = Number(yesterday.sameTime ?? yesterday.total);
  const diff = base > 0 ? ((total - base) / base) * 100 : null;
  const other = Number(today.mixed) + Number(today.card ?? 0);
  const hasSales = hourly.some((h) => h.total > 0);

  return (
    <section aria-labelledby="resumen-hoy" className="overflow-hidden rounded-3xl border border-[#E4D8C3] bg-white">
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="resumen-hoy" className="text-base font-semibold text-[#3D392F]">Hoy vendiste</h2>
            <p className="font-display mt-1 text-5xl font-extrabold tracking-[-0.04em] text-[#1f1d18] tabular-nums sm:text-6xl">
              {fmtMXN(total)}
            </p>
            {diff != null ? (
              <p
                className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-base font-bold ${
                  diff >= 0 ? "bg-[#E6F3EC] text-[#1E7A4C]" : "bg-[#FBEAEA] text-[#A12626]"
                }`}
              >
                {diff >= 0 ? <ArrowUpRight size={15} aria-hidden /> : <ArrowDownRight size={15} aria-hidden />}
                <span className="sr-only">{diff >= 0 ? "Subió" : "Bajó"}</span>
                {Math.abs(diff).toFixed(0)}% vs ayer
                <span className="font-medium opacity-75">a esta hora</span>
              </p>
            ) : (
              <p className="mt-2 text-base text-[#3D392F]">Ayer a esta hora: {fmtMXN(base)}</p>
            )}
          </div>
          <Badge tone={cashOpen ? "green" : "yellow"}>{cashOpen ? "Caja abierta" : "Caja cerrada"}</Badge>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "CoDi", value: fmtMXN(today.codi) },
            { label: "Efectivo", value: fmtMXN(today.cash) },
            ...(other > 0 ? [{ label: "Tarjeta y mixto", value: fmtMXN(other) }] : []),
            { label: "Ventas", value: String(today.count) },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl bg-[#FBF6EC] px-3 py-2.5">
              <dt className="text-base font-medium text-[#3D392F]">{m.label}</dt>
              <dd className="text-lg font-bold text-[#1f1d18] tabular-nums">{m.value}</dd>
            </div>
          ))}
        </dl>

        {topProduct && (
          <p className="mt-3 flex items-center gap-2 text-base text-[#302D24]">
            <Crown size={16} className="text-[#D99D48]" aria-hidden />
            Lo más vendido hoy: <span className="font-bold">{topProduct.name}</span>
            <span className="text-[#3D392F]">({topProduct.count} {topProduct.count === 1 ? "venta" : "ventas"})</span>
          </p>
        )}
      </div>

      <div className="border-t border-[#EFE3C9] px-5 pb-5 pt-4 sm:px-6">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#302D24]">Ventas por hora · últimas 12 h</h3>
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
            aria-label={showTable ? "Ver como gráfica" : "Ver como tabla"}
            className="inline-flex min-h-12 items-center gap-1 rounded-full px-3 text-base font-semibold text-[#3D392F] hover:bg-[#F7F0E4]"
          >
            {showTable ? <BarChart3 size={14} aria-hidden /> : <Table2 size={14} aria-hidden />}
            {showTable ? "Gráfica" : "Tabla"}
          </button>
        </div>
        {showTable ? (
          <table className="w-full text-base">
            <thead>
              <tr className="text-left text-base text-[#3D392F]">
                <th className="py-1 font-medium">Hora</th>
                <th className="py-1 text-right font-medium">Ventas</th>
                <th className="py-1 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {hourly.map((h) => (
                <tr key={h.start} className="border-t border-[#EFE3C9]">
                  <td className="py-1">{h.hour}</td>
                  <td className="py-1 text-right tabular-nums">{h.count}</td>
                  <td className="py-1 text-right tabular-nums">{fmtMXN(h.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : hasSales ? (
          <div className="h-44" role="img" aria-label="Gráfica de barras de ventas por hora en las últimas 12 horas">
            <HourlySalesChart data={hourly} />
          </div>
        ) : (
          <p className="rounded-2xl bg-[#FBF6EC] px-4 py-6 text-center text-base text-[#3D392F]">
            Aún no hay ventas en las últimas 12 horas.
          </p>
        )}
      </div>
    </section>
  );
}
