"use client";

import { useEffect, useState } from "react";
import { Type } from "lucide-react";
import { TEXT_SIZES, TEXT_SIZE_KEY, applyTextSize, isTextSize, type TextSize } from "@/lib/text-size";

/** Selector de tamaño de letra: se guarda en este teléfono y aplica a toda la app. */
export function TextSizeSetting() {
  const [size, setSize] = useState<TextSize>("normal");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(TEXT_SIZE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leer la preferencia guardada al montar
      if (isTextSize(saved)) setSize(saved);
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  return (
    <fieldset className="space-y-3 rounded-2xl border-2 border-[#E4D3B3] bg-white p-5">
      <legend className="flex items-center gap-2 px-1 text-xl font-extrabold text-[#302D24]">
        <Type size={24} aria-hidden /> Tamaño de letra
      </legend>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tamaño de letra">
        {TEXT_SIZES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={size === s.id}
            onClick={() => {
              setSize(s.id);
              applyTextSize(s.id);
            }}
            className={`min-h-14 rounded-2xl border-2 font-bold ${s.id === "normal" ? "text-base" : s.id === "large" ? "text-lg" : "text-xl"} ${size === s.id ? "border-[#302D24] bg-[#302D24] text-white" : "border-[#302D24]/30 text-[#302D24]"}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="text-base text-[#3D392F]">Se guarda en este teléfono.</p>
    </fieldset>
  );
}
