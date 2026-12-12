"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Users } from "lucide-react";
import { Card } from "@/components/puestito/ui";

/**
 * Prestar el teléfono a un ayudante: puede cobrar, pero no ve totales, no cierra la caja
 * ni cambia precios. El servidor baja los permisos de la sesión; para salir pide la contraseña del dueño.
 */
export function HelperModeCard() {
  const { update } = useSession();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function enter() {
    setBusy(true);
    const s = await update({ helper: "enter" });
    setBusy(false);
    if (s?.puestito?.helperMode) router.replace("/puesto/cobrar-rapido");
  }

  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#302D24]">
        <Users size={24} aria-hidden /> Modo ayudante
      </h2>
      <p className="text-base text-[#3D392F]">
        Para prestarle el teléfono a quien te ayuda. Podrá cobrar con CoDi y en efectivo, pero no verá cuánto llevas vendido, no podrá cerrar la caja ni cambiar precios.
        Para salir te pediremos tu contraseña.
      </p>
      {confirming ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setConfirming(false)} className="min-h-14 rounded-2xl border-2 border-[#302D24] text-lg font-bold">
            Cancelar
          </button>
          <button type="button" disabled={busy} onClick={() => void enter()} className="min-h-14 rounded-2xl bg-[#302D24] text-lg font-bold text-white disabled:opacity-50">
            {busy ? "Activando…" : "Sí, activar"}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="min-h-14 w-full rounded-2xl bg-[#302D24] text-lg font-bold text-white">
          Prestar a un ayudante
        </button>
      )}
    </Card>
  );
}
