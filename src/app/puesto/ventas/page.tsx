"use client";

import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { Card, PageHeader, Spinner, fmtMXN, Badge } from "@/components/puestito/ui";

interface Sale {
  id: string; number: string; status: string; total: string; createdAt: string;
  stall: { number: string; name: string };
  payments: { id: string; method: string; status: string; amount: string }[];
  items: { id: string; name: string; quantity: string; total: string }[];
}

export default function VentasPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/sales?take=100")
      .then((r) => r.json())
      .then((j) => { if (j.ok) setSales(j.data.sales); })
      .finally(() => setLoading(false));
  }, []);

  const filtered = sales.filter((s) => !filter || s.status === filter);

  return (
    <div className="space-y-4">
      <PageHeader title="Ventas" subtitle="Historial de operaciones de tus puestos" />
      <div className="flex gap-2 overflow-x-auto">
        {["", "PAID", "PENDING_PAYMENT", "REFUNDED"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`puestito-touch rounded-full px-3.5 py-1.5 text-base font-semibold whitespace-nowrap transition-[background-color,border-color,color] duration-150 ${filter === f ? "bg-[#B75D29] text-white" : "bg-white border border-[#E4D8C3] text-[#3D392F] hover:border-[#B75D29]/40 hover:text-[#302D24]"}`}
          >
            {f === "" ? "Todas" : f === "PAID" ? "Pagadas" : f === "PENDING_PAYMENT" ? "Pendientes" : "Reembolsadas"}
          </button>
        ))}
      </div>

      {loading ? <Spinner /> : filtered.length === 0 ? (
        <CanelitoTip title="Aquí aparecerán tus ventas" sticker="pagar" action={<Link href="/puesto/cobrar-rapido" className="puestito-focus inline-flex min-h-12 items-center rounded-2xl bg-[#302D24] px-4 text-base font-bold text-white">Hacer mi primer cobro</Link>}>Cada cobro, con CoDi o en efectivo, queda guardado con su hora y su ticket.</CanelitoTip>
      ) : (
        <Card className="divide-y divide-[#EFE3C9]">
          {filtered.map((s) => (
            <div key={s.id}>
              <button className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-[#F7F0E4] transition-colors" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                <div>
                  <p className="font-semibold text-base">{s.number} <span className="text-[#3D392F] font-normal">· P{s.stall.number}</span></p>
                  <p className="text-base text-[#3D392F]">{new Date(s.createdAt).toLocaleString("es-MX")}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold tnum">{fmtMXN(s.total)}</p>
                  <Badge tone={s.status === "PAID" ? "green" : s.status === "PENDING_PAYMENT" ? "yellow" : "red"}>
                    {s.status === "PAID" ? "Pagada" : s.status === "PENDING_PAYMENT" ? "Pendiente CoDi" : s.status}
                  </Badge>
                </div>
              </button>
              {open === s.id && (
                <div className="px-4 pb-4">
                  <ul className="text-base space-y-1 mb-2">
                    {s.items.map((i) => (
                      <li key={i.id} className="flex justify-between text-stone-600">
                        <span>{i.quantity} × {i.name}</span><span>{fmtMXN(i.total)}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={`/puesto/ventas/${s.id}`}
                    aria-label={`Ver ticket de la venta ${s.number}`}
                    className="mb-2 inline-flex items-center gap-1.5 text-base font-semibold text-[#B75D29] hover:underline"
                  >
                    <ReceiptText size={15} aria-hidden /> Ver ticket
                  </Link>
                  <div className="flex gap-2 flex-wrap">
                    {s.payments.map((p) => (
                      <Badge key={p.id} tone={p.status === "CONFIRMED" ? "green" : "yellow"}>
                        {p.method === "CODI" ? "CoDi" : p.method === "CASH" ? "Efectivo" : p.method} · {fmtMXN(p.amount)} · {p.status}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
