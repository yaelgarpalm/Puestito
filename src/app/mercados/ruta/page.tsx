import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import DirectionsView from "@/components/puestito/marketplace/directions/DirectionsView";

export const metadata = { title: "Cómo llegar" };

export default async function RutaPage({
  searchParams,
}: {
  searchParams: Promise<{ lat?: string; lng?: string; q?: string; nombre?: string }>;
}) {
  const { lat, lng, q, nombre } = await searchParams;
  const latN = lat != null ? Number(lat) : NaN;
  const lngN = lng != null ? Number(lng) : NaN;
  const coords =
    Number.isFinite(latN) && Number.isFinite(lngN) && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180
      ? { lat: latN, lng: lngN }
      : null;
  const address = q?.slice(0, 300) || null;
  const name = nombre?.slice(0, 120) || address || "Destino";

  return (
    <div className="max-w-6xl mx-auto px-4 py-6">
      <div className="flex items-center gap-3 mb-4">
        <Link
          href="/mercados"
          className="grid h-10 w-10 place-items-center rounded-full border border-[#E4E9E6] bg-white text-[#17221C] hover:text-[#168653]"
          aria-label="Volver a mercados"
        >
          <ChevronLeft size={18} />
        </Link>
        <CanelitoSticker name="como-llegar" size={56} motion="none" className="shrink-0" />
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#17221C]">Cómo llegar</h1>
          <p className="text-sm text-[#68756D] truncate">{name}</p>
        </div>
      </div>

      {coords || address ? (
        <DirectionsView destName={name} destCoords={coords} destAddress={address} />
      ) : (
        <p className="rounded-2xl border border-[#E4E9E6] bg-white p-6 text-stone-600">
          No se indicó un destino válido.
        </p>
      )}
    </div>
  );
}
