"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Clock, MapPin } from "lucide-react";
import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { getGuestToken } from "@/lib/storefront/cart-client";

interface TrackedOrder {
  id: string;
  number: string;
  status: "PENDING" | "CONFIRMED" | "READY" | "COMPLETED" | "CANCELLED" | "REJECTED";
  total: number;
  readyBy: string | null;
  readyAt: string | null;
  stall: { id: string; number: string; name: string; market: { id: string; name: string } };
  items: { id: string; name: string; quantity: number }[];
}

const STEPS: { key: TrackedOrder["status"]; label: string }[] = [
  { key: "PENDING", label: "Enviado al puesto" },
  { key: "CONFIRMED", label: "Lo están preparando" },
  { key: "READY", label: "Listo para recoger" },
];

const fmt = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const hour = (d: string) => new Date(d).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

/** Seguimiento de un pedido para recoger. Funciona sin cuenta con el token de invitado del navegador. */
export default function PedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState("");
  const lastStatus = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch(`/api/v1/store/orders/${id}`, { headers: { "x-guest-token": getGuestToken() }, credentials: "include", cache: "no-store" });
        const j = (await res.json()) as { ok: boolean; data?: { order: TrackedOrder }; error?: string };
        if (!alive) return;
        if (!j.ok || !j.data) return setError(res.status === 404 || res.status === 401 ? "No encontramos este pedido en este teléfono." : (j.error ?? "No se pudo cargar"));
        const o = j.data.order;
        // Aviso cuando pasa a "listo": vibración (si el usuario no pidió menos movimiento) y título de la pestaña.
        if (lastStatus.current && lastStatus.current !== "READY" && o.status === "READY") {
          if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.([200, 100, 200]);
          document.title = "¡Tu pedido está listo!";
        }
        lastStatus.current = o.status;
        setOrder(o);
        setError("");
      } catch {
        if (alive) setError("Sin señal. Seguimos intentando…");
      }
    }
    void load();
    const t = setInterval(() => void load(), 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id]);

  if (!order) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-lg text-[#3D392F]" role="status">{error || "Buscando tu pedido…"}</p>
        {error && (
          <Link href="/account/orders" className="mt-4 inline-block text-base font-bold text-[#8A4219] underline">
            Ver mis pedidos
          </Link>
        )}
      </div>
    );
  }

  const stopped = order.status === "CANCELLED" || order.status === "REJECTED";
  const ready = order.status === "READY";
  const done = order.status === "COMPLETED";
  const current = STEPS.findIndex((s) => s.key === order.status);

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 py-8">
      <div aria-live="polite">
        {ready ? (
          <div className="flex flex-col items-center gap-2 rounded-3xl bg-[#1E7A4C] p-6 text-center text-white">
            <span className="grid h-36 w-36 place-items-center rounded-full bg-[#F7F0E4]"><CanelitoSticker name="celebracion" size={120} motion="pop" /></span>
            <p className="text-3xl font-extrabold">¡Tu pedido está listo!</p>
            <p className="text-lg">Pasa por él al puesto {order.stall.number}</p>
          </div>
        ) : done ? (
          <div className="flex flex-col items-center gap-2 rounded-3xl bg-[#302D24] p-6 text-center text-white">
            <span className="grid h-36 w-36 place-items-center rounded-full bg-[#F7F0E4]"><CanelitoSticker name="hasta-pronto" size={120} motion="pop" /></span>
            <p className="text-2xl font-extrabold">Pedido entregado. ¡Gracias!</p>
          </div>
        ) : stopped ? (
          <div className="flex flex-col items-center gap-2 rounded-3xl bg-[#FBEAEA] p-6 text-center text-[#7A1F1F]">
            <CanelitoSticker name="error" size={112} motion="wiggle" />
            <p className="text-2xl font-extrabold">{order.status === "REJECTED" ? "El puesto no pudo tomar tu pedido" : "Pedido cancelado"}</p>
          </div>
        ) : (
          <div className="rounded-3xl bg-[#F3E9D7] p-6 text-center">
            <CanelitoSticker key={order.status} name={order.status === "CONFIRMED" ? "pedido-aceptado" : "espera"} size={112} motion="float" className="mx-auto" />
            <p className="text-lg font-semibold text-[#3D392F]">Pedido {order.number}</p>
            {order.readyBy ? (
              <p className="mt-1 flex items-center justify-center gap-2 text-3xl font-extrabold text-[#302D24]">
                <Clock size={28} aria-hidden /> Listo cerca de las {hour(order.readyBy)}
              </p>
            ) : (
              <p className="mt-1 text-2xl font-extrabold text-[#302D24]">Esperando que el puesto lo confirme</p>
            )}
            <p className="mt-2 text-base text-[#3D392F]">Esta página se actualiza sola. Te avisamos aquí cuando esté listo.</p>
          </div>
        )}
      </div>

      {!stopped && (
        <ol className="space-y-2" aria-label="Avance del pedido">
          {STEPS.map((s, i) => {
            const reached = done || i <= current;
            return (
              <li key={s.key} className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 text-lg font-bold ${reached ? "border-[#1E7A4C] bg-white text-[#14532D]" : "border-[#E4D3B3] text-[#3D392F]"}`}>
                <span aria-hidden className={`grid h-8 w-8 place-items-center rounded-full ${reached ? "bg-[#1E7A4C] text-white" : "bg-[#F3E9D7]"}`}>{reached ? "✓" : i + 1}</span>
                {s.label}
                <span className="sr-only">{reached ? "(hecho)" : "(pendiente)"}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="rounded-2xl border-2 border-[#E4D3B3] bg-white p-4">
        <p className="flex items-center gap-2 text-lg font-bold text-[#302D24]">
          <MapPin size={22} aria-hidden /> {order.stall.name} · Puesto {order.stall.number}
        </p>
        <p className="text-base text-[#3D392F]">{order.stall.market.name}</p>
        <ul className="mt-3 space-y-1 text-base">
          {order.items.map((i) => (
            <li key={i.id}>
              {i.quantity} × {i.name}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-lg font-extrabold">Total {fmt(order.total)}</p>
        <Link href={`/mercados/${order.stall.market.id}/puestos/${order.stall.id}`} className="mt-3 flex min-h-12 items-center justify-center rounded-xl border-2 border-[#302D24] text-base font-bold">
          Cómo llegar al puesto
        </Link>
      </div>
    </div>
  );
}
