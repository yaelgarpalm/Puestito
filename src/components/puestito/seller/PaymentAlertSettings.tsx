"use client";

import { useEffect, useState } from "react";
import { BellRing, BellOff } from "lucide-react";
import { Card, Btn } from "@/components/puestito/ui";
import {
  DEFAULT_PAYMENT_ALERT,
  getPaymentAlertPrefs,
  notifyPaymentConfirmed,
  setPaymentAlertPrefs,
  type PaymentAlertPrefs,
} from "@/lib/payment-alert";

const OPTIONS: { key: Exclude<keyof PaymentAlertPrefs, "muted">; label: string }[] = [
  { key: "sound", label: "Sonido de éxito" },
  { key: "vibrate", label: "Vibración" },
  { key: "voice", label: "Canelito dice el monto" },
  { key: "animation", label: "Animación en pantalla completa" },
];

/** Ajustes del aviso de pago confirmado (por dispositivo). */
export default function PaymentAlertSettings() {
  const [prefs, setPrefs] = useState<PaymentAlertPrefs>(DEFAULT_PAYMENT_ALERT);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratación desde localStorage
    setPrefs(getPaymentAlertPrefs());
  }, []);

  function update(next: PaymentAlertPrefs) {
    setPrefs(next);
    setPaymentAlertPrefs(next);
  }

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold flex items-center gap-2">
            {prefs.muted ? <BellOff size={18} className="text-[#3D392F]" /> : <BellRing size={18} className="text-[#B75D29]" />}
            Aviso de pago recibido
          </h2>
          <p className="mt-1 text-base text-[#3D392F]">Cómo te avisa este teléfono cuando se confirma un pago.</p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={prefs.muted}
        aria-label="Silenciar notificaciones de pago"
        onClick={() => update({ ...prefs, muted: !prefs.muted })}
        className={`puestito-touch flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-base font-semibold transition ${
          prefs.muted ? "border-[#302D24] bg-[#302D24] text-white" : "border-[#E4D8C3] bg-white text-[#302D24] hover:border-[#B75D29]/50"
        }`}
      >
        <span className="flex items-center gap-2">
          <BellOff size={16} aria-hidden /> Silenciar notificaciones
        </span>
        <span className="text-base font-bold">{prefs.muted ? "Silenciado" : "Con sonido"}</span>
      </button>

      <fieldset className="space-y-2">
        <legend className="sr-only">Partes del aviso</legend>
        {OPTIONS.map(({ key, label }) => (
          <label key={key} className={`flex items-center justify-between text-base ${prefs.muted && key !== "animation" ? "opacity-50" : ""}`}>
            <span>{label}</span>
            <input
              type="checkbox"
              checked={prefs[key]}
              onChange={(e) => update({ ...prefs, [key]: e.target.checked })}
              className="h-5 w-5 accent-[#B75D29]"
              disabled={prefs.muted && key !== "animation"}
              aria-label={label}
            />
          </label>
        ))}
      </fieldset>
      {prefs.muted && (
        <p className="text-base text-[#3D392F]">
          Silenciado: sin sonido, voz ni vibración. {prefs.animation ? "La animación sí se muestra." : ""}
        </p>
      )}

      <Btn variant="ghost" onClick={() => notifyPaymentConfirmed({ amount: 85, saleNumber: "PRUEBA" })}>
        Probar aviso
      </Btn>
    </Card>
  );
}
