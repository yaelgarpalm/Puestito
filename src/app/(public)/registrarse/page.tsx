"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        setError(json?.error ?? "No se pudo crear la cuenta");
        return;
      }
      const login = await signIn("puestito", {
        email: form.email,
        password: form.password,
        redirect: false,
      });
      if (login?.error) {
        router.push("/ingresar");
        return;
      }
      router.push("/cuenta");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  const field =
    "w-full rounded-xl border border-[#D8CBB2] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#9A4A20] focus:border-transparent";

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white rounded-3xl border border-[#E4D8C3] p-8">
        <CanelitoSticker name="iniciar-sesion" size={96} motion="pop" className="mb-2" />
        <h1 className="text-2xl font-bold text-[#302D24]">Crear cuenta</h1>
        <p className="text-sm text-[#6E675A] mt-1">Para guardar pedidos, direcciones y favoritos.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nombre completo" className={field} />
          <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Correo electrónico" className={field} />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Teléfono (opcional)" className={field} />
          <input required type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Contraseña (mín. 8 caracteres)" className={field} />
          {error && <p className="text-sm text-[#96281B]">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-[#9A4A20] text-white py-3 text-sm font-semibold hover:bg-[#7A3A18] disabled:opacity-50">
            {loading ? "Creando…" : "Crear cuenta"}
          </button>
        </form>
        <p className="mt-4 text-center text-sm text-[#6E675A]">
          ¿Ya tienes cuenta?{" "}
          <Link href="/ingresar" className="text-[#9A4A20] font-semibold hover:underline">
            Inicia sesión
          </Link>
        </p>
      </div>
    </div>
  );
}
