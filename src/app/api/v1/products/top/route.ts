import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { SaleStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/products/top?stallId=&days=7&limit=5
 * Productos más vendidos del puesto (por número de ventas en que aparecen) en los últimos días.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermissionFromRequest(req, "product:read");
  if ("response" in auth) return auth.response;

  const sp = req.nextUrl.searchParams;
  const stallId = sp.get("stallId");
  if (!stallId) return fail("stallId requerido", 400);
  if (!canAccessStall(auth.principal, stallId)) return fail("Sin acceso a ese puesto", 403);
  const days = Math.min(Math.max(Number(sp.get("days")) || 7, 1), 90);
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 5, 1), 20);

  const since = new Date(Date.now() - days * 24 * 3600_000);
  const grouped = await prisma.saleItem.groupBy({
    by: ["productId"],
    where: {
      productId: { not: null },
      sale: {
        stallId,
        createdAt: { gte: since },
        status: { in: [SaleStatus.PAID, SaleStatus.PARTIALLY_REFUNDED] },
      },
    },
    _count: { _all: true },
    _sum: { total: true },
    orderBy: { _count: { productId: "desc" } },
    take: limit * 2, // margen por productos ya inactivos
  });

  const ids = grouped.map((g) => g.productId).filter((id): id is string => !!id);
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, stallId, status: "ACTIVE" },
    select: { id: true, name: true, price: true, unit: true, imageUrl: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const top = grouped
    .filter((g) => g.productId && byId.has(g.productId))
    .slice(0, limit)
    .map((g) => ({
      productId: g.productId as string,
      sales: g._count._all,
      revenue: g._sum.total?.toString() ?? "0",
    }));

  return ok({ top, days });
}
