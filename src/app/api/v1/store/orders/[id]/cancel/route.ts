import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getPrincipalFromRequest } from "@/lib/api";
import { guestTokenFrom } from "@/lib/store/shared";

export const dynamic = "force-dynamic";

/** POST /api/v1/store/orders/[id]/cancel — el comprador cancela su pedido. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const principal = await getPrincipalFromRequest(req);
  const guestToken = guestTokenFrom(req);
  if (!principal && !guestToken) return fail("No autenticado", 401);

  const order = await prisma.marketplaceOrder.findUnique({ where: { id } });
  if (!order) return fail("Pedido no encontrado", 404);

  const owns =
    (!!principal && order.customerUserId === principal.userId) ||
    (!!guestToken && !!order.guestToken && order.guestToken === guestToken);
  if (!owns) return fail("Pedido no encontrado", 404);

  // Solo se puede cancelar antes de que el puesto lo confirme.
  if (order.status !== "PENDING") {
    return fail(`No se puede cancelar un pedido en estado ${order.status}`, 422);
  }
  if (order.paymentStatus === "PAID") {
    return fail("El pedido ya está pagado; contacta al puesto para reembolso", 422);
  }

  const updated = await prisma.marketplaceOrder.update({
    where: { id },
    data: { status: "CANCELLED" },
    include: { items: true },
  });

  return ok({
    order: {
      id: updated.id,
      number: updated.number,
      status: updated.status,
      paymentStatus: updated.paymentStatus,
    },
  });
}
