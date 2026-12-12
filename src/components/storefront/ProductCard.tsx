import { ProductPhoto } from "@/components/puestito/product-photo";
import Link from "next/link";
import { fmtMXN } from "@/lib/format";
import type { StorefrontProduct } from "@/lib/storefront/serialize";
import { Star } from "lucide-react";

export default function ProductCard({ product }: { product: StorefrontProduct }) {
  const onPromo = product.promoPrice != null;
  return (
    <Link
      href={`/producto/${product.id}`}
      className="group flex flex-col bg-white rounded-2xl border border-[#E4D8C3] overflow-hidden hover:shadow-md transition-shadow"
    >
      <div className="relative aspect-square bg-[#F7F0E4] flex items-center justify-center overflow-hidden">
        <ProductPhoto
          src={product.imageUrl}
          name={product.name}
          className="transition-transform duration-300 group-hover:scale-105 motion-reduce:group-hover:scale-100"
          textClassName="text-4xl"
        />
        {onPromo && (
          <span className="absolute top-2 left-2 bg-[#C0392B] text-white text-xs font-bold px-2 py-0.5 rounded-full">
            OFERTA
          </span>
        )}
        {!product.inStock && (
          <span className="absolute top-2 right-2 bg-[#3E3A30]/80 text-white text-xs px-2 py-0.5 rounded-full">
            Agotado
          </span>
        )}
      </div>
      <div className="p-3 flex flex-col gap-1 flex-1">
        <p className="text-sm font-medium text-[#302D24] line-clamp-2 min-h-[2.5rem]">
          {product.name}
        </p>
        {product.stall && (
          <p className="text-xs text-[#6E675A] truncate">
            Puesto {product.stall.number} · {product.stall.name}
          </p>
        )}
        {product.ratingAvg != null && (
          <p className="flex items-center gap-1 text-xs text-[#6E675A]">
            <Star size={12} className="fill-yellow-400 text-yellow-400" />
            {product.ratingAvg.toFixed(1)} ({product.reviewCount})
          </p>
        )}
        <div className="mt-auto pt-2 flex items-baseline gap-2">
          <span className="text-base font-bold text-[#302D24]">{fmtMXN(product.unitPrice)}</span>
          {onPromo && (
            <span className="text-xs text-[#A79B85] line-through">{fmtMXN(product.price)}</span>
          )}
          <span className="text-xs text-[#A79B85]">/ {product.unit.toLowerCase()}</span>
        </div>
      </div>
    </Link>
  );
}
