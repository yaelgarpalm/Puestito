import Link from "next/link";
import { CanelitoSticker } from "@/components/puestito/canelito-sticker";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <div className="max-w-sm text-center">
        <CanelitoSticker name="buscando" size={128} motion="float" className="mx-auto" />
        <h1 className="mt-4 text-2xl font-extrabold text-[#302D24]">Esta página no existe</h1>
        <p className="mt-2 text-base leading-relaxed text-[#3D392F]">
          Canelito buscó por todos los pasillos y no la encontró. Puede que el enlace esté roto o que la página se haya movido.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Link href="/mercados" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#B75D29] px-5 text-base font-bold text-white hover:bg-[#302D24]">
            Explorar mercados
          </Link>
          <Link href="/" className="inline-flex min-h-12 items-center justify-center rounded-xl border-2 border-[#302D24]/25 bg-white px-5 text-base font-bold text-[#302D24]">
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
