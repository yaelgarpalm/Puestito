"use client";

import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { useEffect, useState } from "react";
import { Card, PageHeader, Btn, Spinner, fmtMXN, inputCls, Field } from "@/components/puestito/ui";
import { apiFetch } from "@/lib/fetch";

interface Product {
  id: string; name: string; price: string; promoPrice: string | null; costPrice: string | null; sku: string | null; unit: string;
  status: string; imageUrl: string | null; isFavorite: boolean;
  inventory: { quantity: string } | null;
  stall: { number: string; name: string };
}

const EMPTY = { name: "", price: "", promoPrice: "", costPrice: "", unit: "PIECE", initialStock: "", sku: "" };

export default function ProductosPage() {
  const [stallId, setStallId] = useState("");
  const [stalls, setStalls] = useState<{ id: string; number: string; name: string }[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function load(sid: string) {
    setLoading(true);
    const res = await apiFetch(`/api/v1/products?stallId=${sid}`);
    const j = await res.json();
    if (j.ok) setProducts(j.data.products);
    setLoading(false);
  }

  useEffect(() => {
    apiFetch("/api/v1/dashboard").then((r) => r.json()).then((j) => {
      if (j.ok) {
        setStalls(j.data.stalls);
        if (j.data.stalls.length === 1) {
          setStallId(j.data.stalls[0].id);
          load(j.data.stalls[0].id);
        }
      }
    });
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError("");
    const res = await apiFetch("/api/v1/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stallId, name: form.name, price: Number(form.price),
        promoPrice: form.promoPrice ? Number(form.promoPrice) : null,
        costPrice: form.costPrice ? Number(form.costPrice) : undefined,
        unit: form.unit, sku: form.sku || undefined,
        initialStock: form.initialStock ? Number(form.initialStock) : 0,
      }),
    });
    const j = await res.json();
    setSaving(false);
    if (!j.ok) { setError(j.error ?? "Error"); return; }
    setForm(EMPTY); setShowForm(false);
    load(stallId);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Productos"
        subtitle="Catálogo de tu puesto"
        action={<Btn onClick={() => setShowForm(!showForm)}>{showForm ? "Cancelar" : "+ Agregar"}</Btn>}
      />

      {stalls.length > 1 && (
        <select className={inputCls} value={stallId} onChange={(e) => { setStallId(e.target.value); load(e.target.value); }}>
          {stalls.map((s) => <option key={s.id} value={s.id}>Puesto {s.number} — {s.name}</option>)}
        </select>
      )}

      {showForm && stallId && (
        <Card className="p-4">
          <form onSubmit={create} className="grid sm:grid-cols-2 gap-3">
            <Field label="Nombre"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
            <Field label="Precio"><input className={inputCls} type="number" step="0.01" min="0" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></Field>
            <Field label="Precio promo (opcional)"><input className={inputCls} type="number" step="0.01" min="0" value={form.promoPrice} onChange={(e) => setForm({ ...form, promoPrice: e.target.value })} placeholder="Se muestra tachado en el mercado" /></Field>
            <Field label="Costo (opcional, para margen)"><input className={inputCls} type="number" step="0.01" min="0" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} /></Field>
            <Field label="Unidad">
              <select className={inputCls} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                <option value="PIECE">Pieza</option><option value="KILOGRAM">Kilogramo</option>
                <option value="GRAM">Gramo</option><option value="LITER">Litro</option>
                <option value="PACKAGE">Paquete</option><option value="BOX">Caja</option>
                <option value="DOZEN">Docena</option>
              </select>
            </Field>
            <Field label="Stock inicial"><input className={inputCls} type="number" min="0" step="0.001" value={form.initialStock} onChange={(e) => setForm({ ...form, initialStock: e.target.value })} /></Field>
            <Field label="SKU (opcional)"><input className={inputCls} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></Field>
            {error && <p className="sm:col-span-2 text-base text-red-600">{error}</p>}
            <Btn type="submit" className="sm:col-span-2" disabled={saving}>{saving ? "Guardando…" : "Guardar producto"}</Btn>
          </form>
        </Card>
      )}

      {loading ? <Spinner /> : products.length === 0 ? (
        <CanelitoTip title="Agrega tu primer producto" sticker="ver-menu">No es obligatorio: puedes cobrar escribiendo el monto. Con productos, tus clientes te encuentran en Puestito y cobras con un toque.</CanelitoTip>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {products.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex justify-between items-start">
                <p className="font-semibold text-base">{p.name}</p>
                {p.isFavorite && <span title="Favorito">⭐</span>}
              </div>
              <p className="text-[#B75D29] font-bold mt-1">
                {p.promoPrice != null && Number(p.promoPrice) > 0 && Number(p.promoPrice) < Number(p.price) ? (
                  <>
                    <span className="text-[#3D392F] line-through font-normal text-base mr-1">{fmtMXN(p.price)}</span>
                    {fmtMXN(p.promoPrice)}
                  </>
                ) : (
                  fmtMXN(p.price)
                )}{" "}
                <span className="text-base text-[#3D392F] font-normal">/ {p.unit.toLowerCase()}</span>
              </p>
              {p.costPrice != null && Number(p.costPrice) > 0 && (
                <p className="text-base text-[#3D392F] mt-0.5">
                  Costo {fmtMXN(p.costPrice)} · margen {fmtMXN(Number(p.price) - Number(p.costPrice))}
                </p>
              )}
              <p className="text-base text-[#3D392F] mt-1">
                Stock: {p.inventory ? Number(p.inventory.quantity).toFixed(2) : "—"}
                {p.sku && ` · SKU ${p.sku}`}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
