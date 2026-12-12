import { NextRequest } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ok, fail, parseBody } from "@/lib/api";
import { getOrCreateCart, requireBuyerOrGuest, availableStock } from "@/lib/store/shared";
import { loadCart, serializeCart } from "@/lib/store/cart";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().optional().nullable(),
  quantity: z.number().positive().max(999).default(1),
});

/** POST /api/v1/store/cart/items — agrega o incrementa una partida. */
export async function POST(req: NextRequest) {
  const ctx = await getOrCreateCart(req);
  const err = requireBuyerOrGuest(ctx);
  if (err) return err;

  const { data, error } = await parseBody(req, addSchema);
  if (error) return error;

  const product = await prisma.product.findFirst({
    where: {
      id: data.productId,
      status: "ACTIVE",
      stall: { status: "ACTIVE", market: { status: "ACTIVE" } },
    },
    include: { inventory: true, variants: true },
  });
  if (!product) return fail("Producto no disponible", 404);


  if (data.variantId) {
    const variant = product.variants.find((v) => v.id === data.variantId);
    if (!variant) return fail("Variante no válida", 422);
  }

  const stock = availableStock(product);
  if (stock != null && stock.lessThan(new Prisma.Decimal(data.quantity))) {
    return fail(`Solo quedan ${Number(stock)} disponibles de "${product.name}"`, 422);
  }

  const existing = await prisma.storeCartItem.findFirst({
    where: {
      cartId: ctx!.cart.id,
      productId: data.productId,
      variantId: data.variantId ?? null,
    },
  });

  const newQty = existing
    ? new Prisma.Decimal(existing.quantity).plus(data.quantity)
    : new Prisma.Decimal(data.quantity);

  if (stock != null && stock.lessThan(newQty)) {
    return fail(`Stock insuficiente de "${product.name}"`, 422);
  }

  const item = existing
    ? await prisma.storeCartItem.update({
        where: { id: existing.id },
        data: { quantity: newQty },
      })
    : await prisma.storeCartItem.create({
        data: {
          cartId: ctx!.cart.id,
          productId: data.productId,
          variantId: data.variantId ?? null,
          quantity: data.quantity,
        },
      });

  const cart = await loadCart(ctx!.cart.id);
  return ok({ item: { id: item.id }, cart: serializeCart(cart) }, { status: 201 });
}
