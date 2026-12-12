import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail } from "@/lib/api";
import { getPrincipalFromRequest } from "@/lib/api";
import { guestTokenFrom } from "@/lib/store/shared";

export const dynamic = "force-dynamic";

async function findOwnOrder(req: NextRequest, id: string) {
  const principal = await getPrincipalFromRequest(req);
  const guestToken = guestTokenFrom(req);
  if (!principal && !guestToken) return { error: fail("No autenticado", 401) } as const;

  const order = await prisma.marketplaceOrder.findUnique({
    where: { id },
    include: {
      items: true,
      stall: { select: { id: true, number: true, name: true, market: { select: { id: true, name: true } } } },
      market: { select: { id: true, name: true } },
    },
  });
  if (!order) return { error: fail("Pedido no encontrado", 404) } as const;

  // Dueño por cuenta o por el token de invitado con el que se hizo (p. ej. pidió sin cuenta y luego inició sesión).
  const owns =
    (!!principal && order.customerUserId === principal.userId) ||
    (!!guestToken && !!order.guestToken && order.guestToken === guestToken);
  if (!owns) return { error: fail("Pedido no encontrado", 404) } as const;

  return { order } as const;
}

function serialize(o: NonNullable<Awaited<ReturnType<typeof findOwnOrder>>["order"]>) {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    paymentRef: o.paymentStatus === "PENDING" ? o.paymentRef : null,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    deliveryAddress: o.deliveryAddress,
    notes: o.notes,
    couponCode: o.couponCode,
    subtotal: Number(o.subtotal),
    discount: Number(o.discount),
    total: Number(o.total),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    readyBy: o.readyBy,
    readyAt: o.readyAt,
    stall: o.stall,
    market: o.market,
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      name: i.name,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      total: Number(i.total),
      notes: i.notes,
    })),
  };
}

/** GET /api/v1/store/orders/[id] — detalle del pedido del comprador. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await findOwnOrder(req, id);
  if ("error" in found) return found.error;
  return ok({ order: serialize(found.order) });
}
