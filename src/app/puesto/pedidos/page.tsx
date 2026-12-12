"use client";

import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { useCallback, useEffect, useState } from "react";
import { Card, PageHeader, Spinner, fmtMXN, Badge, Btn } from "@/components/puestito/ui";
import { apiFetch } from "@/lib/fetch";

interface OrderItem {
  id: string;
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
}

interface Order {
  id: string;
  number: string;
  status: string;
  readyBy?: string | null;
  total: string;
  customerName: string | null;
  customerPhone: string | null;
  notes: string | null;
  createdAt: string;
  stall: { id: string; number: string; name: string };
  market: { id: string; name: string };
  items: OrderItem[];
}

const STATUS_META: Record<string, { label: string; tone: "neutral" | "green" | "yellow" | "red" | "blue" }> = {
  PENDING: { label: "Nuevo", tone: "yellow" },
  CONFIRMED: { label: "Confirmado", tone: "blue" },
  READY: { label: "Listo", tone: "green" },
  COMPLETED: { label: "Entregado", tone: "neutral" },
  CANCELLED: { label: "Cancelado", tone: "red" },
  REJECTED: { label: "Rechazado", tone: "red" },
};

const NEXT_ACTION: Record<string, { to: string; label: string; variant: "primary" | "accent" | "ghost" | "danger" }[]> = {
  PENDING: [
    { to: "CONFIRMED", label: "Confirmar sin hora", variant: "ghost" },
    { to: "REJECTED", label: "Rechazar", variant: "danger" },
  ],
  CONFIRMED: [
    { to: "READY", label: "Marcar listo", variant: "accent" },
    { to: "CANCELLED", label: "Cancelar", variant: "ghost" },
  ],
  READY: [
    { to: "COMPLETED", label: "Entregado", variant: "primary" },
    { to: "CANCELLED", label: "Cancelar", variant: "ghost" },
  ],
};

export default function PedidosPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch("/api/v1/orders")
      .then((r) => r.json())
      .then((j) => { if (j.ok) setOrders(j.data.orders); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  async function changeStatus(id: string, status: string, etaMinutes?: number) {
    setBusy(id + status);
    try {
      const res = await apiFetch(`/api/v1/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, etaMinutes }),
      });
      const json = await res.json();
      if (json.ok) load();
      else alert(json.error ?? "No se pudo actualizar");
    } finally {
      setBusy(null);
    }
  }

  const filtered = orders.filter((o) => !filter || o.status === filter);
  const pending = orders.filter((o) => o.status === "PENDING").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pedidos"
        subtitle="Pedidos de clientes para recoger en tu puesto (marketplace)"
        action={pending > 0 ? <Badge tone="yellow">{pending} nuevo{pending === 1 ? "" : "s"}</Badge> : undefined}
      />

      <div className="flex gap-2 overflow-x-auto">
        {["", "PENDING", "CONFIRMED", "READY", "COMPLETED", "CANCELLED"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-base font-semibold whitespace-nowrap ${filter === f ? "bg-[#B75D29] text-white" : "bg-white border border-[#E4D8C3]"}`}
          >
            {f === "" ? "Todos" : STATUS_META[f]?.label ?? f}
          </button>
        ))}
      </div>

      {loading ? <Spinner /> : filtered.length === 0 ? (
        <CanelitoTip title="Sin pedidos por ahora" sticker={filter === "READY" ? "pedidos-listos" : "descansando"} motion={filter === "READY" ? "float" : "nap"}>Cuando un cliente te aparte algo desde Puestito, te aviso aquí para que lo prepares y le digas que ya está listo.</CanelitoTip>
      ) : (
        <Card className="divide-y divide-[#EFE3C9]">
          {filtered.map((o) => (
            <div key={o.id}>
              <button className="w-full flex items-center justify-between px-4 py-3 text-left" onClick={() => setOpen(open === o.id ? null : o.id)}>
                <div>
                  <p className="font-semibold text-base">{o.number} <span className="text-[#3D392F] font-normal">· P{o.stall.number}</span></p>
                  <p className="text-base text-[#3D392F]">
                    {new Date(o.createdAt).toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}
                    {o.customerName ? ` · ${o.customerName}` : ""}
                  </p>
                </div>
                <div className="text-right flex items-center gap-2">
                  <p className="font-bold">{fmtMXN(o.total)}</p>
                  <Badge tone={STATUS_META[o.status]?.tone ?? "neutral"}>{STATUS_META[o.status]?.label ?? o.status}</Badge>
                </div>
              </button>
              {open === o.id && (
                <div className="px-4 pb-4">
                  <ul className="text-base space-y-1 mb-2">
                    {o.items.map((i) => (
                      <li key={i.id} className="flex justify-between text-stone-600">
                        <span>{Number(i.quantity)} × {i.name}</span><span>{fmtMXN(i.total)}</span>
                      </li>
                    ))}
                  </ul>
                  {(o.customerPhone || o.notes) && (
                    <p className="text-base text-[#3D392F] mb-2">
                      {o.customerPhone && <>Tel: {o.customerPhone} </>}
                      {o.notes && <>· Nota: {o.notes}</>}
                    </p>
                  )}
                  {o.status === "PENDING" && (
                    <div className="mb-3">
                      <p className="mb-2 text-base font-bold text-[#302D24]">Confirmar: ¿en cuánto lo tienes listo?</p>
                      <div className="grid grid-cols-3 gap-2">
                        {[10, 20, 30].map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={busy === o.id + "CONFIRMED"}
                            onClick={() => changeStatus(o.id, "CONFIRMED", m)}
                            className="puestito-focus min-h-14 rounded-2xl bg-[#302D24] text-lg font-bold text-white disabled:opacity-50"
                          >
                            {m} min
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {o.readyBy && o.status === "CONFIRMED" && (
                    <p className="mb-2 text-base font-semibold text-[#302D24]">
                      El cliente lo espera cerca de las {new Date(o.readyBy).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}
                    </p>
                  )}
                  {(NEXT_ACTION[o.status] ?? []).length > 0 && (
                    <div className="flex gap-2 flex-wrap">
                      {NEXT_ACTION[o.status].map((a) => (
                        <Btn
                          key={a.to}
                          variant={a.variant}
                          className="text-base"
                          disabled={busy === o.id + a.to}
                          onClick={() => changeStatus(o.id, a.to)}
                        >
                          {busy === o.id + a.to ? "…" : a.label}
                        </Btn>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
