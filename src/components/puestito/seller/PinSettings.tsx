"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { KeyRound } from "lucide-react";
import { clearPin, hasPin, isValidPin, setPin } from "@/lib/pin-lock";
import { PinPad } from "@/components/puestito/pin-lock";
import { Card } from "@/components/puestito/ui";

const store = {
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => localStorage.setItem(k, v),
  removeItem: (k: string) => localStorage.removeItem(k),
};

/** Configurar el PIN de 4 dígitos de este teléfono. */
export default function PinSettings() {
  const { data: session } = useSession();
  const userId = session?.puestito?.userId ?? "";
  const [enabled, setEnabled] = useState(false);
  const [step, setStep] = useState<"idle" | "first" | "confirm">("idle");
  const [first, setFirst] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- estado guardado en este dispositivo
    if (userId) setEnabled(hasPin(store, userId));
  }, [userId]);

  async function onPin(pin: string) {
    if (step === "first") {
      if (!isValidPin(pin)) {
        setMsg("Ese PIN es muy fácil de adivinar. Elige otros 4 números.");
        return;
      }
      setFirst(pin);
      setStep("confirm");
      setMsg("Escríbelo otra vez para confirmar.");
      return;
    }
    if (pin !== first) {
      setStep("first");
      setFirst("");
      setMsg("No coinciden. Empecemos de nuevo.");
      return;
    }
    await setPin(store, userId, pin);
    setEnabled(true);
    setStep("idle");
    setMsg("Listo: al volver a la app después de 2 minutos te pediremos tu PIN.");
  }

  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold text-[#302D24]">
        <KeyRound size={22} aria-hidden /> PIN para abrir rápido
      </h2>
      <p className="text-base text-[#3D392F]">
        Con un PIN de 4 números abres Puestito en este teléfono sin escribir tu contraseña. Si lo olvidas, entras con tu correo y contraseña.
      </p>
      {step === "idle" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setStep("first");
              setMsg("Elige 4 números.");
            }}
            className="min-h-14 rounded-2xl bg-[#B75D29] px-4 text-lg font-bold text-white"
          >
            {enabled ? "Cambiar PIN" : "Poner PIN"}
          </button>
          {enabled && (
            <button
              type="button"
              onClick={() => {
                clearPin(store, userId);
                setEnabled(false);
                setMsg("Quitamos el PIN de este teléfono.");
              }}
              className="min-h-14 rounded-2xl border-2 border-[#302D24] px-4 text-lg font-bold"
            >
              Quitar PIN
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center rounded-2xl bg-[#302D24] p-5 text-white">
          <PinPad onComplete={(p) => void onPin(p)} label={step === "first" ? "Nuevo PIN" : "Confirma tu PIN"} />
          <button type="button" onClick={() => setStep("idle")} className="mt-4 min-h-12 text-lg font-semibold underline">
            Cancelar
          </button>
        </div>
      )}
      {msg && (
        <p role="status" className="text-base font-semibold text-[#3D392F]">
          {msg}
        </p>
      )}
    </Card>
  );
}
