"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useCallback, useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { fmtMXN } from "@/lib/format";
import { Badge } from "@/components/puestito/ui";

type Profile = { id: string; email: string; name: string; phone: string | null };
type Address = {
  id: string;
  label: string | null;
  recipientName: string;
  phone: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string | null;
  postalCode: string | null;
  isDefault: boolean;
};
type Order = {
  id: string;
  number: string;
  status: string;
  paymentMethod: string | null;
  paymentStatus: string;
  total: number;
  createdAt: string;
  stall: { number: string; name: string } | null;
  itemCount: number;
};

const ORDER_STATUS: Record<string, { label: string; tone: "neutral" | "green" | "yellow" | "red" | "blue" }> = {
  PENDING: { label: "Pendiente", tone: "yellow" },
  CONFIRMED: { label: "Confirmado", tone: "blue" },
  READY: { label: "Listo", tone: "green" },
  COMPLETED: { label: "Completado", tone: "green" },
  CANCELLED: { label: "Cancelado", tone: "red" },
  REJECTED: { label: "Rechazado", tone: "red" },
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1/store${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    credentials: "include",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new Error(json?.error ?? `Error ${res.status}`);
  return json.data as T;
}

export default function AccountClient() {
  const [tab, setTab] = useState<"profile" | "orders" | "addresses">("profile");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [p, o, a] = await Promise.all([
        api<{ profile: Profile }>("/customer/profile"),
        api<{ orders: Order[] }>("/orders"),
        api<{ addresses: Address[] }>("/customer/addresses"),
      ]);
      setProfile(p.profile);
      setName(p.profile.name);
      setPhone(p.profile.phone ?? "");
      setOrders(o.orders);
      setAddresses(a.addresses);
    } catch {
      // silencioso; la página de cuenta requiere sesión
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Carga inicial al montar: load() actualiza el estado cuando responde la API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const { profile: p } = await api<{ profile: Profile }>("/customer/profile", {
        method: "PATCH",
        body: JSON.stringify({ name, phone: phone || null }),
      });
      setProfile(p);
      setMsg("Perfil actualizado");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error");
    }
  }

  if (loading) return <div className="max-w-3xl mx-auto px-4 py-16 text-center text-[#A79B85]">Cargando…</div>;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <CanelitoSticker name="cuenta-perfil" size={72} motion="none" />
          <div>
            <h1 className="text-2xl font-bold text-[#302D24]">Mi cuenta</h1>
            <p className="text-sm text-[#6E675A]">{profile?.email}</p>
          </div>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/" })}
          className="text-sm text-[#6E675A] hover:text-[#96281B]"
        >
          Cerrar sesión
        </button>
      </div>

      <div className="flex gap-2 mb-6 border-b border-[#E4D8C3]">
        {(
          [
            ["profile", "Perfil"],
            ["orders", `Pedidos (${orders.length})`],
            ["addresses", `Direcciones (${addresses.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              tab === key ? "border-[#9A4A20] text-[#9A4A20]" : "border-transparent text-[#6E675A] hover:text-[#3E3A30]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "profile" && (
        <form onSubmit={saveProfile} className="bg-white rounded-2xl border border-[#E4D8C3] p-6 space-y-4 max-w-md">
          <div>
            <label className="block text-xs font-medium text-[#6E675A] mb-1">Nombre</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6E675A] mb-1">Teléfono</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-xl border border-[#D8CBB2] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6E675A] mb-1">Correo</label>
            <input value={profile?.email ?? ""} disabled className="w-full rounded-xl border border-[#E4D8C3] bg-[#F7F0E4] px-3 py-2 text-sm text-[#6E675A]" />
          </div>
          {msg && <p className="text-sm text-[#9A4A20]">{msg}</p>}
          <button className="rounded-xl bg-[#9A4A20] text-white px-5 py-2.5 text-sm font-semibold hover:bg-[#7A3A18]">
            Guardar
          </button>
        </form>
      )}

      {tab === "orders" && (
        <div className="space-y-3">
          {orders.length === 0 && (
            <div className="flex items-center gap-3">
              <CanelitoSticker name="mis-pedidos" size={88} motion="float" />
              <p className="text-base text-[#3D392F]">Aún no tienes pedidos. <Link href="/productos" className="font-semibold text-[#9A4A20]">Explorar catálogo</Link></p>
            </div>
          )}
          {orders.map((o) => {
            const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: "neutral" as const };
            return (
              <div key={o.id} className="bg-white rounded-2xl border border-[#E4D8C3] p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-[#302D24]">{o.number}</p>
                  <p className="text-xs text-[#6E675A]">
                    {new Date(o.createdAt).toLocaleDateString("es-MX")} · {o.itemCount} producto(s)
                    {o.stall ? ` · Puesto ${o.stall.number}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <p className="font-bold text-[#302D24] mt-1">{fmtMXN(o.total)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === "addresses" && (
        <div className="space-y-3">
          {addresses.length === 0 && <p className="text-[#6E675A] text-sm">No tienes direcciones guardadas.</p>}
          {addresses.map((a) => (
            <div key={a.id} className="bg-white rounded-2xl border border-[#E4D8C3] p-4">
              <div className="flex items-center gap-2">
                <p className="font-semibold text-[#302D24]">{a.label ?? a.recipientName}</p>
                {a.isDefault && <Badge tone="green">Predeterminada</Badge>}
              </div>
              <p className="text-sm text-[#5C564A] mt-1">
                {a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}
                {a.state ? `, ${a.state}` : ""} {a.postalCode ?? ""}
              </p>
              {a.phone && <p className="text-xs text-[#A79B85] mt-1">{a.phone}</p>}
            </div>
          ))}
          <p className="text-xs text-[#A79B85]">
            Las direcciones se administran desde la app o el checkout.
          </p>
        </div>
      )}
    </div>
  );
}
