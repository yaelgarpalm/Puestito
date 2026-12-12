import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail, requirePermissionFromRequest, canAccessStall } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePermissionFromRequest(req, "sale:read");
  if ("response" in auth) return auth.response;
  const { id } = await params;

  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      stall: { include: { market: { select: { id: true, name: true } } } },
      merchant: { select: { id: true, name: true, email: true } },
      items: { include: { product: { select: { id: true, name: true, unit: true } } } },
      payments: { include: { events: { orderBy: { createdAt: "asc" } } } },
      refunds: true,
    },
  });
  // Solo ventas de los puestos a los que tiene acceso (evita leer ventas ajenas por id).
  if (!sale || !canAccessStall(auth.principal, sale.stallId)) return fail("Venta no encontrada", 404);
  return ok({ sale });
}
