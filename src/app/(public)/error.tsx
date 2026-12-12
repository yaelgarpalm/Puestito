"use client";

import { CanelitoSticker } from "@/components/puestito/canelito-sticker";

export default function Error({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="mx-auto my-8 flex max-w-md flex-col items-center rounded-3xl border-2 border-[#E4D3B3] bg-white p-8 text-center">
      <CanelitoSticker name="error" size={120} motion="wiggle" />
      <h2 className="mt-3 text-2xl font-extrabold text-[#302D24]">Algo falló de nuestro lado</h2>
      <p className="mt-2 text-base text-[#3D392F]">Puede ser algo pasajero. Intenta de nuevo; si sigue pasando, revisa tu conexión.</p>
      <button type="button" onClick={() => reset()} className="mt-5 min-h-14 w-full rounded-2xl bg-[#B75D29] text-lg font-bold text-white hover:bg-[#302D24]">
        Intentar de nuevo
      </button>
    </div>
  );
}
