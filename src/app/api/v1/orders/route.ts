import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody, requirePermissionFromRequest } from "@/lib/api";
import { requireSameOrigin } from "@/lib/security";
import { checkLoginAttempts, recordFailedAttempt } from "@/lib/rate-limit";

const createSchema = z.object({
  stallId: z.string().min(1),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive().max(999),
        notes: z.string().trim().max(200).optional(),
      }),
    )
    .min(1)
    .max(50),
});

/** POST /api/v1/orders — pedido de recolección (público, sin pago en línea). */
export async function POST(req: Request) {
  // Público: solo desde Puestito y con tope por IP para que nadie llene de pedidos falsos a un puesto.
  const originError = requireSameOrigin(req);
  if (originError) return originError;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  if (!checkLoginAttempts(`order:${ip}`).allowed) return fail("Demasiados pedidos seguidos. Intenta en unos minutos.", 429);
  recordFailedAttempt(`order:${ip}`);

  const { data, error } = await parseBody(req, createSchema);
  if (error) return error;

  const stall = await prisma.stall.findUnique({
    where: { id: data.stallId },
    include: { market: { select: { id: true, status: true } } },
  });
  if (!stall || stall.status !== "ACTIVE" || stall.market.status !== "ACTIVE") {
    return fail("Este puesto no está recibiendo pedidos", 404);
  }

  const productIds = [...new Set(data.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, stallId: stall.id, status: "ACTIVE" },
    include: { inventory: true },
  });
  if (products.length !== productIds.length) {
    return fail("Uno o más productos ya no están disponibles", 422);
  }

  const byId = new Map(products.map((p) => [p.id, p]));
  const items = [];
  let subtotal = new Prisma.Decimal(0);

  for (const item of data.items) {
    const product = byId.get(item.productId)!;
    const qty = new Prisma.Decimal(item.quantity).toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);

    if (product.trackStock && product.inventory) {
      const available = product.inventory.quantity.minus(product.inventory.reserved);
      if (available.lessThan(qty)) {
        return fail(`Stock insuficiente de "${product.name}"`, 422);
      }
    }

    // Si hay precio de promoción vigente, es el que se cobra en el puesto.
    const unitPrice =
      product.promoPrice != null && product.promoPrice.lessThan(product.price)
        ? product.promoPrice
        : product.price;
    // Por peso: importe redondeado a centavos (0.750 kg × $37.33 = $28.00).
    const total = unitPrice.times(qty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    subtotal = subtotal.plus(total);
    items.push({
      productId: product.id,
      name: product.name,
      quantity: qty,
      unitPrice,
      total,
      notes: item.notes ?? null,
    });
  }

  const count = await prisma.marketplaceOrder.count({ where: { stallId: stall.id } });
  const number = `P-${String(count + 1).padStart(6, "0")}`;

  const order = await prisma.marketplaceOrder.create({
    data: {
      number,
      marketId: stall.marketId,
      stallId: stall.id,
      customerName: data.customerName || null,
      customerPhone: data.customerPhone || null,
      notes: data.notes || null,
      subtotal,
      total: subtotal,
      items: { create: items },
    },
    include: { items: true, stall: { select: { number: true, name: true } } },
  });

  // Notificar al comerciante del puesto si existe.
  const merchant = await prisma.merchant.findUnique({
    where: { stallId: stall.id },
    include: { user: { select: { id: true } } },
  });
  if (merchant) {
    await prisma.notification
      .create({
        data: {
          userId: merchant.user.id,
          stallId: stall.id,
          marketId: stall.marketId,
          type: "order.created",
          title: `Nuevo pedido ${order.number}`,
          body: `${order.items.length} producto(s) · $${Number(order.total).toFixed(2)} para recoger en puesto ${stall.number}.`,
          data: { orderId: order.id, number: order.number },
        },
      })
      .catch(() => {});
  }

  return ok(order, { status: 201 });
}

/** GET /api/v1/orders — pedidos visibles para el principal autenticado. */
export async function GET(req: Request) {
  const auth = await requirePermissionFromRequest(req, "order:read");
  if ("response" in auth) return auth.response;
  const { principal } = auth;

  const { searchParams } = new URL(req.url);
  const stallId = searchParams.get("stallId");
  const marketId = searchParams.get("marketId");
  const status = searchParams.get("status");

  const isAdmin = principal.roles.some((r) =>
    ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "MARKET_ADMIN", "MARKET_SUPERVISOR", "ANALYST"].includes(r),
  );

  const where: Prisma.MarketplaceOrderWhereInput = {};
  if (stallId) {
    if (!isAdmin && !principal.stallIds.includes(stallId)) return fail("Sin acceso a este puesto", 403);
    where.stallId = stallId;
  } else if (!isAdmin) {
    where.stallId = { in: principal.stallIds };
  }
  if (marketId) {
    if (!isAdmin && !principal.marketIds.includes(marketId)) return fail("Sin acceso a este mercado", 403);
    where.marketId = marketId;
  }
  if (status) where.status = status as never;

  const orders = await prisma.marketplaceOrder.findMany({
    where,
    include: {
      items: true,
      stall: { select: { id: true, number: true, name: true } },
      market: { select: { id: true, name: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 100,
  });

  return ok({ orders });
}
