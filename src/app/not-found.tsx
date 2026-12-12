import Link from "next/link";
import { ArrowLeft, Store } from "lucide-react";
import { CanelitoSticker } from "@/components/puestito/canelito-sticker";

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center bg-[#F7F0E4] px-4">
      <div className="text-center max-w-sm">
        <CanelitoSticker name="buscando" size={128} motion="float" className="mx-auto mb-3" />
        <p className="text-5xl font-extrabold tracking-tight text-[#B75D29] tnum">404</p>
        <h1 className="mt-2 text-xl font-bold text-[#302D24]">Esta página no existe</h1>
        <p className="mt-2 text-sm text-[#6E675A] leading-relaxed">
          La dirección que buscas no está en ningún puesto. Por favor verifique que este conectado a internet o puede que el enlace
          esté roto o que la página se haya movido.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
          <Link
            href="/mercados"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#B75D29] px-5 py-3 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(22,134,83,0.3)] hover:bg-[#302D24] transition-colors"
          >
            <Store size={16} /> Explorar mercados
          </Link>
          <Link
            href="/puesto"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E4D8C3] bg-white px-5 py-3 text-sm font-semibold text-[#302D24] hover:bg-[#F3E9D7] transition-colors"
          >
            <ArrowLeft size={16} /> Ir a mi puesto
          </Link>
        </div>
      </div>
    </div>
  );
}
