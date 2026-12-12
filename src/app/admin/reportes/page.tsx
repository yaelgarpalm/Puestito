"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useEffect, useState } from "react";
import { Card, PageHeader, Spinner, EmptyState, fmtMXN } from "@/components/puestito/ui";

interface Closing {
  id: string; createdAt: string;
  cashSales: string; codiSales: string; mixedSales: string; refunds: string; expenses: string;
  expectedCash: string; countedCash: string; difference: string;
  cashSession: { stall: { number: string; name: string; market: { name: string } } };
}

export default function ReportesPage() {
  const [sessions, setSessions] = useState<Closing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Reutilizamos el endpoint de sesiones cerradas vía cash/sessions
    fetch("/api/v1/cash/sessions?status=CLOSED")
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setSessions(
            j.data.sessions
              .filter((s: { closing: unknown }) => s.closing)
              .map((s: Record<string, unknown>) => ({
                id: s.id as string,
                createdAt: (s.closedAt as string) ?? (s.openedAt as string),
                cashSales: (s.closing as Record<string, string>).cashSales,
                codiSales: (s.closing as Record<string, string>).codiSales,
                mixedSales: (s.closing as Record<string, string>).mixedSales,
                refunds: (s.closing as Record<string, string>).refunds,
                expenses: (s.closing as Record<string, string>).expenses,
                expectedCash: (s.closing as Record<string, string>).expectedCash,
                countedCash: (s.closing as Record<string, string>).countedCash,
                difference: (s.closing as Record<string, string>).difference,
                cashSession: {
                  stall: {
                    number: "—",
                    name: "—",
                    market: { name: "—" },
                  },
                },
              })),
          );
        }
        setLoading(false);
      });
  }, []);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cortes de caja"
        subtitle="Reportes de cierre por puesto"
        action={
          <div className="flex gap-2">
            {[
              ["sales", "Ventas CSV"],
              ["payments", "Pagos CSV"],
              ["orders", "Pedidos CSV"],
            ].map(([kind, label]) => (
              <a
                key={kind}
                href={`/api/v1/exports/${kind}`}
                className="rounded-xl border border-[#E4D8C3] bg-white px-3 py-2 text-xs font-semibold text-[#B75D29] hover:bg-stone-50"
              >
                {label}
              </a>
            ))}
          </div>
        }
      />
      {loading ? <Spinner /> : sessions.length === 0 ? (
        <div className="flex flex-col items-center">
          <CanelitoSticker name="reportes-administracion" size={112} motion="float" />
          <EmptyState title="Sin cortes registrados" hint="Aquí verás los cortes de caja de cada puesto cuando los cierren." />
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-stone-400 border-b border-[#E4D8C3]">
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Efectivo</th>
                <th className="px-4 py-3">CoDi</th>
                <th className="px-4 py-3">Mixto</th>
                <th className="px-4 py-3">Reembolsos</th>
                <th className="px-4 py-3">Esperado</th>
                <th className="px-4 py-3">Contado</th>
                <th className="px-4 py-3">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE3C9]">
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3">{new Date(s.createdAt).toLocaleString("es-MX")}</td>
                  <td className="px-4 py-3">{fmtMXN(s.cashSales)}</td>
                  <td className="px-4 py-3">{fmtMXN(s.codiSales)}</td>
                  <td className="px-4 py-3">{fmtMXN(s.mixedSales)}</td>
                  <td className="px-4 py-3">{fmtMXN(s.refunds)}</td>
                  <td className="px-4 py-3">{fmtMXN(s.expectedCash)}</td>
                  <td className="px-4 py-3">{fmtMXN(s.countedCash)}</td>
                  <td className={`px-4 py-3 font-semibold ${Number(s.difference) === 0 ? "text-emerald-600" : "text-red-600"}`}>{fmtMXN(s.difference)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="text-xs text-stone-400">Los cortes se generan desde cada sesión de caja. Los CSV se descargan con los filtros de fecha ?from=YYYY-MM-DD&to=YYYY-MM-DD.</p>
    </div>
  );
}
