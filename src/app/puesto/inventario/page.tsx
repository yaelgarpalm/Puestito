"use client";

import { CanelitoToast } from "@/components/puestito/canelito-sticker";
import { CanelitoTip } from "@/components/puestito/canelito-tip";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, PageHeader, Btn, Spinner, inputCls, fmtMXN } from "@/components/puestito/ui";
import { apiFetch } from "@/lib/fetch";

interface InvItem {
  id: string; quantity: string;
  product: { id: string; name: string; unit: string; price: string; stockMin: string | null; status: string };
}

export default function InventarioPage() {
  const [stallId, setStallId] = useState("");
  const [stalls, setStalls] = useState<{ id: string; number: string }[]>([]);
  const [items, setItems] = useState<InvItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [move, setMove] = useState({ type: "ENTRY", quantity: "", reason: "" });
  const [saved, setSaved] = useState(false);

  async function load(sid?: string) {
    setLoading(true);
    const res = await apiFetch(`/api/v1/inventory${sid ? `?stallId=${sid}` : ""}`);
    const j = await res.json();
    if (j.ok) setItems(j.data.items);
    setLoading(false);
  }

  useEffect(() => {
    apiFetch("/api/v1/dashboard").then((r) => r.json()).then((j) => {
      if (j.ok) {
        setStalls(j.data.stalls);
        if (j.data.stalls.length === 1) { setStallId(j.data.stalls[0].id); load(j.data.stalls[0].id); }
        else load();
      }
    });
  }, []);

  async function submitMove(productId: string) {
    const res = await apiFetch("/api/v1/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, type: move.type, quantity: Number(move.quantity), reason: move.reason || undefined }),
    });
    const j = await res.json();
    if (j.ok) {
      setMoveFor(null);
      setMove({ type: "ENTRY", quantity: "", reason: "" });
      load(stallId || undefined);
      setSaved(true);
      setTimeout(() => setSaved(false), 2600);
    }
    else alert(j.error ?? "Error");
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Inventario" subtitle="Existencias y movimientos de tu puesto" />
      <CanelitoToast show={saved} sticker="inventario-actualizado" text="Inventario actualizado" />

      {stalls.length > 1 && (
        <select className={inputCls} value={stallId} onChange={(e) => { setStallId(e.target.value); load(e.target.value); }}>
          <option value="">Todos mis puestos</option>
          {stalls.map((s) => <option key={s.id} value={s.id}>Puesto {s.number}</option>)}
        </select>
      )}

      {loading ? <Spinner /> : items.length === 0 ? (
        <CanelitoTip title="Todavía no llevas inventario" sticker="revisando" action={<Link href="/puesto/productos" className="puestito-focus inline-flex min-h-12 items-center rounded-2xl bg-[#302D24] px-4 text-base font-bold text-white">Ir a productos</Link>}>Si le pones existencias a tus productos, aquí te aviso cuando se te estén acabando.</CanelitoTip>
      ) : (
        <Card className="divide-y divide-[#EFE3C9]">
          {items.map((i) => {
            const low = i.product.stockMin != null && Number(i.quantity) <= Number(i.product.stockMin);
            return (
              <div key={i.id} className="px-4 py-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-base">{i.product.name}</p>
                    <p className="text-base text-[#3D392F]">{fmtMXN(i.product.price)} · mín: {i.product.stockMin ?? "—"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`font-bold ${low ? "text-red-600" : ""}`}>{Number(i.quantity).toFixed(2)} {i.product.unit.toLowerCase()}</span>
                    {low && <span className="text-base bg-red-100 text-red-700 rounded-full px-2 py-0.5">Bajo</span>}
                    <Btn variant="ghost" className="!px-3 !py-1.5 text-base" onClick={() => setMoveFor(moveFor === i.id ? null : i.id)}>Mov.</Btn>
                  </div>
                </div>
                {moveFor === i.id && (
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 bg-stone-50 rounded-xl p-3">
                    <select className={inputCls} value={move.type} onChange={(e) => setMove({ ...move, type: e.target.value })}>
                      <option value="ENTRY">Entrada</option>
                      <option value="EXIT">Salida</option>
                      <option value="ADJUSTMENT">Ajuste</option>
                      <option value="MERMA">Merma</option>
                    </select>
                    <input className={inputCls} type="number" min="0" step="0.001" placeholder="Cantidad" value={move.quantity} onChange={(e) => setMove({ ...move, quantity: e.target.value })} />
                    <input className={`${inputCls} col-span-2 sm:col-span-1`} placeholder="Motivo" value={move.reason} onChange={(e) => setMove({ ...move, reason: e.target.value })} />
                    <Btn className="col-span-2 sm:col-span-1" onClick={() => submitMove(i.product.id)}>Aplicar</Btn>
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
