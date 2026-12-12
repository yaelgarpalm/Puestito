import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { serializeProduct } from "@/lib/store/shared";

export const dynamic = "force-dynamic";

/** GET /api/v1/store/products/[id] — detalle de producto. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const product = await prisma.product.findFirst({
    where: {
      id,
      status: "ACTIVE",
      stall: { status: "ACTIVE", market: { status: "ACTIVE" } },
    },
    include: {
      stall: {
        select: {
          id: true,
          number: true,
          name: true,
          description: true,
          photoUrl: true,
          promotion: true,
          latitude: true,
          longitude: true,
          market: { select: { id: true, name: true, address: true } },
        },
      },
      category: { select: { id: true, name: true } },
      inventory: { select: { quantity: true, reserved: true } },
      variants: true,
      _count: { select: { reviews: true } },
    },
  });
  if (!product) return fail("Producto no encontrado", 404);

  const agg = await prisma.productReview.groupBy({
    by: ["productId"],
    where: { productId: product.id },
    _avg: { rating: true },
  });

  return ok({
    product: serializeProduct({ ...product, ratingAvg: agg[0]?._avg.rating ?? null }),
  });
}
