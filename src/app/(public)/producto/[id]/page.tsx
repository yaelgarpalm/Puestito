import { CanelitoSticker } from "@/components/puestito/canelito-sticker";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProduct } from "@/lib/storefront/queries";
import { toStorefrontProduct } from "@/lib/storefront/serialize";
import { fmtMXN } from "@/lib/format";
import ProductCard from "@/components/storefront/ProductCard";
import { listProducts } from "@/lib/storefront/queries";
import { ArrowLeft, MapPin, Star } from "lucide-react";
import AddToCartButton from "@/components/storefront/AddToCartButton";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProduct(id);
  return { title: p ? `${p.name} — Puestito` : "Producto — Puestito" };
}

export default async function ProductoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) notFound();

  const sp = toStorefrontProduct(product);
  const related = product.categoryId
    ? await listProducts({ categoryId: product.categoryId, take: 5 })
    : { products: [] };
  const relatedProducts = related.products
    .filter((r) => r.id !== product.id)
    .slice(0, 4)
    .map(toStorefrontProduct);

  const discountPct =
    sp.promoPrice != null && sp.price > 0
      ? Math.round(((sp.price - sp.promoPrice) / sp.price) * 100)
      : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <Link href="/productos" className="inline-flex items-center gap-1 text-sm text-[#6E675A] hover:text-[#9A4A20] mb-6">
        <ArrowLeft size={16} /> Productos
      </Link>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Imagen */}
        <div className="relative aspect-square bg-[#F7F0E4] rounded-3xl overflow-hidden flex items-center justify-center">
          {sp.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sp.imageUrl} alt={sp.name} className="h-full w-full object-cover" />
          ) : (
            <span className="text-8xl text-[#E4D8C3]">🛒</span>
          )}
          {discountPct > 0 && (
            <span className="absolute top-4 left-4 bg-[#C0392B] text-white text-sm font-bold px-3 py-1 rounded-full">
              -{discountPct}%
            </span>
          )}
        </div>

        {/* Info */}
        <div className="flex flex-col">
          {sp.category && (
            <Link
              href={`/productos?categoria=${sp.category.id}`}
              className="text-sm text-[#9A4A20] hover:underline w-fit"
            >
              {sp.category.name}
            </Link>
          )}
          <h1 className="text-2xl md:text-3xl font-bold text-[#302D24] mt-1">{sp.name}</h1>

          {sp.ratingAvg != null && (
            <p className="mt-2 flex items-center gap-1.5 text-sm text-[#5C564A]">
              <Star size={16} className="fill-yellow-400 text-yellow-400" />
              <span className="font-semibold">{sp.ratingAvg.toFixed(1)}</span>
              <span className="text-[#A79B85]">({sp.reviewCount} reseñas)</span>
            </p>
          )}

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-3xl font-bold text-[#302D24]">{fmtMXN(sp.unitPrice)}</span>
            {sp.promoPrice != null && (
              <span className="text-lg text-[#A79B85] line-through">{fmtMXN(sp.price)}</span>
            )}
            <span className="text-sm text-[#A79B85]">por {sp.unit.toLowerCase()}</span>
          </div>

          {sp.stall && (
            <div className="mt-4 rounded-2xl border border-[#E4D8C3] p-4">
              <p className="text-xs uppercase tracking-wide text-[#A79B85]">Vendido por</p>
              <p className="font-semibold text-[#302D24] mt-0.5">
                Puesto {sp.stall.number} — {sp.stall.name}
              </p>
              {sp.stall.market && (
                <p className="flex items-center gap-1 text-sm text-[#6E675A] mt-1">
                  <MapPin size={14} /> {sp.stall.market.name}
                </p>
              )}
            </div>
          )}

          {sp.description && (
            <p className="mt-4 text-[#5C564A] text-sm leading-relaxed whitespace-pre-line">
              {sp.description}
            </p>
          )}

          <div className="mt-6">
            <AddToCartButton
              productId={sp.id}
              inStock={sp.inStock}
              variants={sp.variants}
            />
            {!sp.inStock && (
              <p className="mt-3 flex items-center gap-3 text-base font-semibold text-[#96281B]">
                <CanelitoSticker name="producto-agotado" size={72} motion="nap" /> Agotado por ahora. Pregunta en el puesto cuándo vuelve.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Relacionados */}
      {relatedProducts.length > 0 && (
        <section className="mt-14">
          <h2 className="text-lg font-bold text-[#302D24] mb-4">También te puede interesar</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
