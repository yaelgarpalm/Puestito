"use client";

import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { useEffect, useState } from "react";
import { Card, PageHeader, Spinner, Btn, inputCls, Field } from "@/components/puestito/ui";
import { Search, UserRound, Phone } from "lucide-react";
import { apiFetch } from "@/lib/fetch";

interface Customer {
  id: string; name: string; phone: string | null; notes: string | null; createdAt: string;
  _count: { sales: number };
}
interface Stall { id: string; number: string; name: string }

export default function ClientesPage() {
  const [stalls, setStalls] = useState<Stall[]>([]);
  const [stallId, setStallId] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(sid = stallId) {
    if (!sid) return;
    const res = await apiFetch(`/api/v1/customers?stallId=${sid}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
    const j = await res.json();
    if (j.ok) setCustomers(j.data.customers);
    setLoading(false);
  }

  useEffect(() => {
    apiFetch("/api/v1/dashboard")
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) {
          setStalls(j.data.stalls);
          if (j.data.stalls.length === 1) setStallId(j.data.stalls[0].id);
          else setLoading(false);
        }
      });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch async; setState ocurre tras await
    load();
  }, [stallId, q]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const res = await apiFetch("/api/v1/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stallId, name: form.name, phone: form.phone || undefined, notes: form.notes || undefined }),
    });
    const j = await res.json();
    setBusy(false);
    if (!j.ok) { setError(j.error ?? "Error"); return; }
    setForm({ name: "", phone: "", notes: "" });
    setShowForm(false);
    load();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Clientes"
        subtitle="Clientes frecuentes de tu puesto — opcional, con su consentimiento"
        action={<Btn onClick={() => setShowForm(!showForm)}>+ Agregar cliente</Btn>}
      />

      {stalls.length > 1 && (
        <select className={inputCls} value={stallId} onChange={(e) => setStallId(e.target.value)}>
          {stalls.map((s) => <option key={s.id} value={s.id}>Puesto {s.number} — {s.name}</option>)}
        </select>
      )}

      {showForm && (
        <Card className="p-4">
          <form onSubmit={create} className="grid sm:grid-cols-3 gap-3">
            <Field label="Nombre"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
            <Field label="Teléfono / WhatsApp"><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Notas"><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            {error && <p className="sm:col-span-3 text-base text-red-600">{error}</p>}
            <div className="sm:col-span-3"><Btn type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar cliente"}</Btn></div>
          </form>
        </Card>
      )}

      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#3D392F]" />
        <input
          className={`${inputCls} pl-10`}
          placeholder="Buscar por nombre o teléfono…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {loading ? <Spinner /> : customers.length === 0 ? (
        <CanelitoTip title="Aún no guardas clientes" sticker="gracias-2">Es opcional. Si un cliente te compra seguido, guárdalo al cobrar para mandarle su ticket por WhatsApp.</CanelitoTip>
      ) : (
        <Card className="divide-y divide-[#EFE3C9]">
          {customers.map((c) => (
            <div key={c.id} className="px-4 py-3 flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[#B75D29]/10 text-[#B75D29]">
                <UserRound size={18} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-base truncate">{c.name}</p>
                <p className="text-base text-[#3D392F] flex items-center gap-1">
                  {c.phone && <><Phone size={11} /> {c.phone}</>}
                  {c.notes && <span className="truncate">· {c.notes}</span>}
                </p>
              </div>
              <span className="text-base text-[#3D392F]">{c._count.sales} compra{c._count.sales === 1 ? "" : "s"}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
