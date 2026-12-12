"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { QRCode } from "react-qr-code";
import { Landmark, ShieldCheck } from "lucide-react";
import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import { CanelitoTip } from "@/components/puestito/canelito-tip";
import { notifyPaymentConfirmed } from "@/lib/payment-alert";
import { apiFetch } from "@/lib/fetch";
import { fmtMXN } from "@/components/puestito/ui";
import { track } from "@/lib/analytics";

const DEMO_AMOUNT = 50;
type Step = "intro" | "qr" | "paid" | "clabe" | "clabe-sent";
const demoDoneKey = (userId: string) => `puestito-demo-done:${userId}`;

/**
 * Primer cobro de práctica: el vendedor ve el QR, oye y siente el aviso de pago,
 * y hasta entonces le pedimos su CLABE, explicando para qué sirve.
 * La práctica no crea ninguna venta ni pago en el servidor.
 */
export default function PrimerCobroPage() {
  const { data: session } = useSession();
  const userId = session?.puestito?.userId ?? "";
  const stallId = session?.puestito?.stallId ?? "";
  const [step, setStep] = useState<Step>("intro");
  const [form, setForm] = useState({ holderName: "", clabe: "", entity: "PERSON" as "PERSON" | "BUSINESS" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function startDemo() {
    track("charge_started", { method: "CODI", source: "demo" });
    setStep("qr");
    timer.current = setTimeout(() => {
      notifyPaymentConfirmed({ amount: DEMO_AMOUNT, method: "CODI", saleNumber: "PRÁCTICA" });
      track("charge_completed", { method: "CODI", source: "demo" });
      if (userId) localStorage.setItem(demoDoneKey(userId), "1");
      setStep("paid");
    }, 4500);
  }

  async function sendClabe(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const clabe = form.clabe.replace(/\s/g, "");
    if (!/^\d{18}$/.test(clabe)) {
      setError("La CLABE tiene 18 números. Revísala en tu estado de cuenta o en la app de tu banco.");
      return;
    }
    if (!stallId) {
      setError("No encontramos tu puesto. Cierra sesión y vuelve a entrar.");
      return;
    }
    setBusy(true);
    const res = await apiFetch(`/api/v1/stalls/${stallId}/bank-account`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holderName: form.holderName.trim(), clabe, entity: form.entity }),
    }).catch(() => null);
    const json: { ok?: boolean; error?: string } | null = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!json?.ok) {
      setError(json?.error ?? "No hay señal. Puedes hacerlo después desde Ajustes.");
      return;
    }
    setStep("clabe-sent");
  }

  if (step === "qr") {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-white px-5 text-center text-black">
        <p className="rounded-full bg-[#FFF1D6] px-4 py-2 text-lg font-bold text-[#5C3B00]">PRÁCTICA · no es dinero real</p>
        <p className="font-display text-[clamp(3.5rem,17vw,6rem)] font-extrabold leading-none tabular-nums">{fmtMXN(DEMO_AMOUNT)}</p>
        <div className="w-full max-w-[min(85vw,calc(100dvh-320px))] rounded-3xl border-4 border-black bg-white p-3">
          <QRCode value="Puestito · cobro de práctica · no es un pago real" size={512} viewBox="0 0 512 512" style={{ width: "100%", height: "auto" }} aria-label="QR de práctica" />
        </div>
        <p role="status" className="flex items-center gap-2 text-xl font-semibold">
          <CanelitoSticker name="escanear-qr-codi" size={72} motion="float" /> Así se ve cuando esperas el pago… escucha el aviso
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col gap-5 bg-[#F7F0E4] px-5 py-8 text-[#302D24]">
      {step === "intro" && (
        <>
          <CanelitoTip title="¡Tu puesto ya está abierto!" sticker="todo-listo" motion="pop">
            Hagamos un cobro de práctica de {fmtMXN(DEMO_AMOUNT)} para que veas cómo te avisa Puestito cuando un cliente te paga con CoDi. No se mueve dinero.
          </CanelitoTip>
          <p className="text-lg">Sube el volumen: vas a oír un sonido y una voz con el monto.</p>
          <button type="button" onClick={startDemo} className="min-h-16 rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white">
            Hacer mi cobro de práctica
          </button>
          <Link href="/puesto" className="min-h-14 text-center text-lg font-semibold underline underline-offset-4">
            Lo hago después
          </Link>
        </>
      )}

      {step === "paid" && (
        <>
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-[#1E7A4C] p-6 text-center text-white">
            <span className="grid h-36 w-36 place-items-center rounded-full bg-[#F7F0E4]">
              <CanelitoSticker name="pago-recibido" size={120} motion="pop" />
            </span>
            <p className="text-2xl font-extrabold">¡Así se cobra!</p>
            <p className="text-lg">Cuando el pago sea real, te avisamos igual: sonido, vibración y voz, aunque no estés viendo el teléfono.</p>
          </div>
          <CanelitoTip title="Último paso para cobrar de verdad: tu CLABE" sticker="mi-cartera">
            <p>
              La CLABE son los 18 números de tu cuenta de banco. La necesitamos para que el dinero que te pagan con CoDi llegue directo a tu cuenta.
            </p>
            <p className="mt-2">Con ella solo se puede depositarte, nadie puede sacar dinero. La guardamos cifrada y solo mostramos los últimos 4 números.</p>
          </CanelitoTip>
          <button type="button" onClick={() => setStep("clabe")} className="min-h-16 rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white">
            Agregar mi CLABE
          </button>
          <Link href="/puesto" className="min-h-14 text-center text-lg font-semibold underline underline-offset-4">
            Después · mientras tanto puedo cobrar en efectivo
          </Link>
        </>
      )}

      {step === "clabe" && (
        <form onSubmit={sendClabe} className="space-y-4">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold">
            <Landmark size={26} aria-hidden /> Tu cuenta para recibir pagos
          </h1>
          <label className="block">
            <span className="text-lg font-semibold">Nombre del titular de la cuenta</span>
            <input
              required
              minLength={3}
              autoComplete="name"
              value={form.holderName}
              onChange={(e) => setForm({ ...form, holderName: e.target.value })}
              className="mt-1 min-h-16 w-full rounded-2xl border-2 border-[#302D24]/30 bg-white px-4 text-xl outline-none focus:border-[#B75D29]"
            />
          </label>
          <label className="block">
            <span className="text-lg font-semibold">CLABE (18 números)</span>
            <input
              required
              inputMode="numeric"
              autoComplete="off"
              value={form.clabe}
              onChange={(e) => setForm({ ...form, clabe: e.target.value.replace(/[^\d ]/g, "").slice(0, 22) })}
              className="mt-1 min-h-16 w-full rounded-2xl border-2 border-[#302D24]/30 bg-white px-4 text-xl tracking-widest tabular-nums outline-none focus:border-[#B75D29]"
            />
          </label>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1 text-lg font-semibold">La cuenta es de</legend>
            {(["PERSON", "BUSINESS"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={form.entity === v}
                onClick={() => setForm({ ...form, entity: v })}
                className={`min-h-14 rounded-2xl border-2 text-lg font-bold ${form.entity === v ? "border-[#302D24] bg-[#302D24] text-white" : "border-[#302D24]/30 bg-white"}`}
              >
                {v === "PERSON" ? "Una persona" : "Un negocio"}
              </button>
            ))}
          </fieldset>
          <p className="flex items-start gap-2 text-base">
            <ShieldCheck size={20} className="mt-0.5 shrink-0" aria-hidden /> PEY revisa la cuenta con el banco. Mientras tanto puedes cobrar en efectivo.
          </p>
          {error && (
            <p role="alert" className="rounded-2xl bg-[#FBEAEA] px-4 py-3 text-lg font-semibold text-[#7A1F1F]">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="min-h-16 w-full rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white disabled:opacity-60">
            {busy ? "Enviando…" : "Guardar mi CLABE"}
          </button>
        </form>
      )}

      {step === "clabe-sent" && (
        <>
          <CanelitoTip title="¡Listo! Estamos revisando tu cuenta." sticker="revisando">
            Te avisamos cuando PEY la confirme y el mercado apruebe tu puesto. Desde ese momento tus cobros CoDi llegan a tu banco.
          </CanelitoTip>
          <Link href="/puesto" className="grid min-h-16 place-items-center rounded-2xl bg-[#B75D29] text-xl font-extrabold text-white">
            Ir a mi puesto
          </Link>
        </>
      )}
    </div>
  );
}
