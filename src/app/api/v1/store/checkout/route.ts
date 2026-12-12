import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, sanitizeObject, sanitizeString } from "@/lib/api";
import {
  getOrCreateCart,
  buyerPrincipal,
  guestTokenFrom,
} from "@/lib/store/shared";
import { computeCheckout } from "@/lib/store/checkout";
import { beginIdempotent, completeIdempotent } from "@/lib/idempotency";
import { createStallQr } from "@/modules/payments/pey/qr";
import { randomBytes } from "crypto";

export const dynamic = "force-dynamic";

const addressSchema = z.object({
  label: z.string().max(40).optional(),
  recipientName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(20).optional(),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(10).optional(),
  country: z.string().trim().max(4).default("MX"),
});

const checkoutSchema = z.object({
  paymentMethod: z.enum(["PAY_AT_STALL", "CODI"]),
  addressId: z.string().optional(),
  deliveryAddress: addressSchema.optional(),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z.string().trim().max(20).optional(),
  customerEmail: z.string().trim().email().max(160).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
});

/** POST /api/v1/store/checkout — convierte el carrito en pedidos (uno por puesto). */
export async function POST(req: NextRequest) {
  const principal = await buyerPrincipal(req);
  const guestToken = guestTokenFrom(req);
  if (!principal && !guestToken) {
    return fail("Se requiere sesión o x-guest-token", 401);
  }

  const { data, error } = await parseBody(req, checkoutSchema);
  if (error) return error;

  // Idempotencia: el cliente puede enviar una clave; si no, generamos una por request.
  const idemKey = data.idempotencyKey
    ? `store.checkout:${data.idempotencyKey}`
    : `store.checkout:auto:${randomBytes(12).toString("hex")}`;
  const idem = await beginIdempotent(idemKey, "store.checkout");
  if (idem.duplicate) {
    return ok(idem.response, { status: 200 });
  }

  const ctx = await getOrCreateCart(req);
  if (!ctx) return fail("No se pudo resolver el carrito", 401);

  const computed = await computeCheckout(ctx.cart.id);
  if (!computed.ok) {
    // No marcar la clave como DONE: un reintento con la misma key debe poder recomputar.
    return fail(computed.error, computed.status);
  }
  const { computation } = computed;

  // Dirección: snapshot de StoreAddress (solo usuarios) o dirección inline.
  let deliveryAddress: Prisma.InputJsonValue | undefined;
  if (data.addressId) {
    if (!principal) return fail("addressId requiere sesión", 422);
    const addr = await prisma.storeAddress.findFirst({
      where: { id: data.addressId, userId: principal.userId },
    });
    if (!addr) return fail("Dirección no encontrada", 404);
    deliveryAddress = sanitizeObject({
      id: addr.id,
      label: addr.label,
      recipientName: addr.recipientName,
      phone: addr.phone,
      line1: addr.line1,
      line2: addr.line2,
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      country: addr.country,
    }) as Prisma.InputJsonValue;
  } else if (data.deliveryAddress) {
    deliveryAddress = sanitizeObject(data.deliveryAddress) as Prisma.InputJsonValue;
  }

  const customerName = data.customerName ?? principal?.name ?? null;
  const customerEmail = data.customerEmail ?? principal?.email ?? null;

  // Crear pedidos en una sola transacción: folios, items, carrito limpio.
  const created = await prisma.$transaction(async (tx) => {
    const orders: Prisma.MarketplaceOrderGetPayload<{ include: { items: true } }>[] = [];
    for (const g of computation.groups) {
      const count = await tx.marketplaceOrder.count({ where: { stallId: g.stallId } });
      const number = `P-${String(count + 1).padStart(6, "0")}`;

      const order = await tx.marketplaceOrder.create({
        data: {
          number,
          marketId: g.marketId,
          stallId: g.stallId,
          status: "PENDING",
          customerName: customerName ? sanitizeString(customerName) : null,
          customerPhone: data.customerPhone ?? null,
          customerEmail,
          customerUserId: principal?.userId ?? null,
          guestToken: principal ? null : guestToken,
          deliveryAddress,
          paymentMethod: data.paymentMethod,
          paymentStatus: data.paymentMethod === "CODI" ? "PENDING" : "UNPAID",
          couponCode: g.discount.greaterThan(0) ? computation.couponCode : null,
          discount: g.discount,
          notes: data.notes ? sanitizeString(data.notes) : null,
          subtotal: g.subtotal,
          total: g.total,
          items: {
            create: g.items.map((i) => ({
              productId: i.productId,
              name: sanitizeString(i.name),
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              total: i.total,
            })),
          },
        },
        include: { items: true },
      });
      orders.push(order);
    }

    // Incrementar uso del cupón una sola vez por checkout.
    if (computation.couponCode) {
      await tx.coupon.updateMany({
        where: { code: computation.couponCode },
        data: { usedCount: { increment: 1 } },
      });
    }

    // Vaciar el carrito (mantener el registro por si el usuario vuelve).
    await tx.storeCartItem.deleteMany({ where: { cartId: ctx.cart.id } });
    if (ctx.cart.couponCode) {
      await tx.storeCart.update({
        where: { id: ctx.cart.id },
        data: { couponCode: null },
      });
    }

    return orders;
  });

  // Pagos CoDi: un QR dinámico por pedido (montos ya calculados en servidor).
  const payments: Record<string, unknown>[] = [];
  if (data.paymentMethod === "CODI") {
    for (const order of created) {
      try {
        const qr = await createStallQr({
          stallId: order.stallId,
          marketplaceOrderId: order.id,
          amount: Number(order.total),
          concept: `PEDIDO ${order.number}`.slice(0, 40),
          numRef: String(Math.floor(Math.random() * 9_000_000) + 1_000_000).slice(0, 7),
          expiration: 900,
          generatedById: principal?.userId,
        });
        await prisma.marketplaceOrder.update({
          where: { id: order.id },
          data: { paymentRef: qr.id },
        });
        payments.push({
          orderId: order.id,
          orderNumber: order.number,
          qr: {
            id: qr.id,
            qrString: qr.qrString,
            codiQrId: qr.codiQrId,
            amount: Number(qr.amount ?? order.total),
            concept: qr.concept,
            expiresIn: qr.expiration,
          },
        });
      } catch {
        // Si PEY falla, el pedido queda PENDING/UNPAID-ish; el cliente puede
        // reintentar el pago desde el detalle del pedido.
        await prisma.marketplaceOrder.update({
          where: { id: order.id },
          data: { paymentStatus: "UNPAID" },
        });
        payments.push({ orderId: order.id, orderNumber: order.number, qr: null });
      }
    }
  }

  // Notificar a cada puesto.
  for (const order of created) {
    const merchant = await prisma.merchant.findUnique({
      where: { stallId: order.stallId },
      include: { user: { select: { id: true } } },
    });
    if (merchant) {
      await prisma.notification
        .create({
          data: {
            userId: merchant.user.id,
            stallId: order.stallId,
            marketId: order.marketId,
            type: "order.created",
            title: `Nuevo pedido ${order.number}`,
            body: `${order.items.length} producto(s) · $${Number(order.total).toFixed(2)} · pago ${order.paymentMethod === "CODI" ? "CoDi" : "en puesto"}.`,
            data: { orderId: order.id, number: order.number },
          },
        })
        .catch(() => {});
    }
  }

  const response = {
    orders: created.map((o) => ({
      id: o.id,
      number: o.number,
      stallId: o.stallId,
      marketId: o.marketId,
      status: o.status,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      subtotal: Number(o.subtotal),
      discount: Number(o.discount),
      total: Number(o.total),
      items: o.items.map((i) => ({
        id: i.id,
        name: i.name,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        total: Number(i.total),
      })),
      createdAt: o.createdAt,
    })),
    payments,
  };

  await completeIdempotent(idemKey, response);
  return ok(response, { status: 201 });
}
