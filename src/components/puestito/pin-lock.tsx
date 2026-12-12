"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { useCallback, useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { Delete, Lock } from "lucide-react";
import { hasPin, verifyPin, PIN_MAX_ATTEMPTS } from "@/lib/pin-lock";
import { BrandLogo } from "@/components/puestito/BrandLogo";

const store = {
  getItem: (k: string) => localStorage.getItem(k),
  setItem: (k: string, v: string) => localStorage.setItem(k, v),
  removeItem: (k: string) => localStorage.removeItem(k),
};
/** Tras este tiempo fuera de la app se pide el PIN al volver. */
const LOCK_AFTER_MS = 2 * 60_000;
const activeKey = (userId: string) => `puestito-last-active:${userId}`;

/** Teclado de 4 dígitos grande, reutilizable (desbloqueo, modo ayudante, ajustes). */
export function PinPad({ onComplete, disabled, label }: { onComplete: (pin: string) => void; disabled?: boolean; label: string }) {
  const [pin, setPin] = useState("");
  const press = (k: string) => {
    if (disabled) return;
    if (k === "del") return setPin((p) => p.slice(0, -1));
    setPin((p) => {
      const next = (p + k).slice(0, 4);
      if (next.length === 4) {
        setTimeout(() => {
          onComplete(next);
          setPin("");
        }, 120);
      }
      return next;
    });
  };
  return (
    <div className="w-full max-w-xs">
      <div className="mb-5 flex justify-center gap-4" aria-label={`${label}: ${pin.length} de 4 números`} role="status">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-5 w-5 rounded-full border-2 border-current ${i < pin.length ? "bg-current" : ""}`} aria-hidden />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3" role="group" aria-label={label}>
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
          k === "" ? (
            <span key={i} />
          ) : (
            <button
              key={k}
              type="button"
              disabled={disabled}
              onClick={() => press(k)}
              aria-label={k === "del" ? "Borrar" : k}
              className="min-h-16 rounded-2xl bg-white/10 text-3xl font-bold active:bg-white/25 disabled:opacity-40"
            >
              {k === "del" ? <Delete size={28} className="mx-auto" aria-hidden /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

/** Bloqueo con PIN del panel del vendedor. Solo actúa si el vendedor configuró un PIN. */
export default function PinLock() {
  const { data: session } = useSession();
  const userId = session?.puestito?.userId ?? "";
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(false);

  const shouldLock = useCallback(() => {
    if (!userId || !hasPin(store, userId)) return false;
    const last = Number(localStorage.getItem(activeKey(userId)) ?? 0);
    return Date.now() - last > LOCK_AFTER_MS;
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir la app se decide si pedir PIN
    if (shouldLock()) setLocked(true);
    const onVis = () => {
      if (document.visibilityState === "hidden") localStorage.setItem(activeKey(userId), String(Date.now()));
      else if (shouldLock()) setLocked(true);
    };
    const mark = () => localStorage.setItem(activeKey(userId), String(Date.now()));
    mark();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", mark);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", mark);
    };
  }, [userId, shouldLock]);

  if (!locked) return null;

  async function tryPin(pin: string) {
    setChecking(true);
    const r = await verifyPin(store, userId, pin);
    setChecking(false);
    if (r.ok) {
      localStorage.setItem(activeKey(userId), String(Date.now()));
      setMessage("");
      setLocked(false);
      return;
    }
    if (r.wiped) {
      setMessage(`Fallaste ${PIN_MAX_ATTEMPTS} veces. Por seguridad entra otra vez con tu correo y contraseña.`);
      setTimeout(() => void signOut({ callbackUrl: "/puesto/login" }), 1800);
      return;
    }
    setMessage(`PIN incorrecto. Te quedan ${r.remaining} ${r.remaining === 1 ? "intento" : "intentos"}.`);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Desbloquear Puestito" className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-6 bg-[#302D24] px-6 text-white">
      <BrandLogo className="h-10 w-auto" />
      {/* En pantallas bajas se oculta para que el teclado del PIN quepa completo. */}
      <CanelitoSticker name="hola" size={96} motion="pop" className="[@media(max-height:680px)]:hidden" />
      <p className="flex items-center gap-2 text-2xl font-bold">
        <Lock size={24} aria-hidden /> Escribe tu PIN
      </p>
      <PinPad onComplete={(p) => void tryPin(p)} disabled={checking} label="PIN de desbloqueo" />
      {message && (
        <p role="alert" className="max-w-xs text-center text-lg font-semibold text-[#FFD9A8]">
          {message}
        </p>
      )}
      <button type="button" onClick={() => void signOut({ callbackUrl: "/puesto/login" })} className="min-h-14 rounded-2xl px-5 text-lg font-semibold underline underline-offset-4">
        Olvidé mi PIN · entrar con contraseña
      </button>
    </div>
  );
}
