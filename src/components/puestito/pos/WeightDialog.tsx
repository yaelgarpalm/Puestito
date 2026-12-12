"use client";

import { useEffect, useRef, useState } from "react";
import { Scale, X } from "lucide-react";
import { Btn, fmtMXN } from "@/components/puestito/ui";
import { formatQty, lineTotal, qtyForAmount, roundQty, unitShort, weightPresets } from "@/lib/units";

export interface WeighedProduct {
  name: string;
  price: number;
  unit: string;
}

/**
 * Captura de peso al cobrar: el vendedor escribe el peso de la báscula
 * (o usa un atajo como ½ kg) o el monto que pide el cliente ("dame $30")
 * y se calcula la cantidad.
 */
export default function WeightDialog({
  product,
  initialQty,
  onConfirm,
  onRemove,
  onClose,
}: {
  product: WeighedProduct;
  initialQty?: number;
  onConfirm: (qty: number) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"weight" | "amount">("weight");
  const [weight, setWeight] = useState(initialQty ? String(initialQty) : "");
  const [amount, setAmount] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const short = unitShort(product.unit);

  useEffect(() => {
    inputRef.current?.focus();
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const parsed = (v: string) => {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const qty =
    mode === "weight"
      ? roundQty(parsed(weight))
      : qtyForAmount(parsed(amount), product.price);
  const total = lineTotal(product.price, qty);
  const valid = qty > 0 && qty <= 9999;

  function confirm() {
    if (valid) onConfirm(qty);
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Peso de ${product.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#F3E9D7] text-[#B75D29]">
            <Scale size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-[#302D24]">{product.name}</p>
            <p className="text-base text-[#3D392F]">
              {fmtMXN(product.price)} por {short}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-8 w-8 place-items-center rounded-full text-[#3D392F] hover:bg-stone-100"
          >
            <X size={18} />
          </button>
        </div>

        <div role="tablist" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-[#F7F0E4] p-1 text-base font-semibold">
          {([
            ["weight", "Por peso"],
            ["amount", "Por monto"],
          ] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-lg py-2 transition ${mode === m ? "bg-white text-[#302D24] shadow-sm" : "text-[#3D392F]"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          {mode === "weight" ? (
            <>
              <label className="relative block">
                <span className="sr-only">Peso en {short}</span>
                <input
                  ref={inputRef}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.000"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value.replace(/[^\d.,]/g, ""))}
                  className="w-full rounded-2xl border border-[#E4D8C3] bg-[#F7F0E4] py-4 pl-4 pr-14 text-right text-3xl font-bold tabular-nums text-[#302D24] focus:border-[#B75D29] focus:outline-none focus:ring-2 focus:ring-[#B75D29]/20"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-lg font-semibold text-[#3D392F]">
                  {short}
                </span>
              </label>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {weightPresets(product.unit).map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setWeight(String(p.value))}
                    className="rounded-xl border border-[#E4D8C3] py-2 text-base font-semibold text-[#302D24] transition hover:border-[#B75D29] active:scale-95"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <label className="relative block">
              <span className="sr-only">Monto en pesos</span>
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-[#3D392F]">$</span>
              <input
                ref={inputRef}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
                className="w-full rounded-2xl border border-[#E4D8C3] bg-[#F7F0E4] py-4 pl-10 pr-4 text-right text-3xl font-bold tabular-nums text-[#302D24] focus:border-[#B75D29] focus:outline-none focus:ring-2 focus:ring-[#B75D29]/20"
              />
            </label>
          )}

          <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#302D24] px-4 py-3 text-white">
            <span className="text-base text-white/90">
              {valid ? formatQty(qty, product.unit, { grams: true }) : `0 ${short}`}
            </span>
            <span className="text-xl font-bold tabular-nums">{fmtMXN(total)}</span>
          </div>

          <div className="mt-4 flex gap-2">
            {onRemove && (
              <Btn type="button" variant="ghost" className="flex-1" onClick={onRemove}>
                Quitar
              </Btn>
            )}
            <Btn type="submit" className="flex-1" disabled={!valid}>
              {initialQty ? "Actualizar" : "Agregar"}
            </Btn>
          </div>
        </form>
      </div>
    </div>
  );
}
