"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Lock } from "lucide-react";
import { Card, PageHeader } from "@/components/puestito/ui";

/** Salir del modo ayudante: el servidor revisa la contraseña del dueño antes de devolver los permisos. */
export default function SalirAyudantePage() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function exit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const s = await update({ helper: "exit", password });
    setBusy(false);
    setPassword("");
    if (s?.puestito && !s.puestito.helperMode) router.replace("/puesto");
    else setError("Contraseña incorrecta. Si te equivocas varias veces tendrás que esperar unos minutos.");
  }

  if (session && !session.puestito?.helperMode) {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <PageHeader title="Modo ayudante" />
        <p className="text-lg">Este teléfono no está en modo ayudante.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <PageHeader title="Salir del modo ayudante" />
      <Card className="p-5">
        <form onSubmit={exit} className="space-y-3">
          <label htmlFor="owner-password" className="flex items-center gap-2 text-lg font-bold text-[#302D24]">
            <Lock size={22} aria-hidden /> Contraseña del dueño del puesto
          </label>
          <input
            id="owner-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="min-h-14 w-full rounded-2xl border-2 border-[#302D24]/30 bg-white px-4 text-lg outline-none focus:border-[#B75D29]"
          />
          {error && (
            <p role="alert" className="rounded-2xl bg-[#FBEAEA] p-3 text-base font-semibold text-[#7A1F1F]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || !password} className="min-h-14 w-full rounded-2xl bg-[#B75D29] text-lg font-bold text-white disabled:opacity-50">
            {busy ? "Revisando…" : "Salir del modo ayudante"}
          </button>
          <button type="button" onClick={() => router.push("/puesto/cobrar-rapido")} className="min-h-14 w-full rounded-2xl border-2 border-[#302D24] text-lg font-bold">
            Seguir cobrando
          </button>
        </form>
      </Card>
    </div>
  );
}
