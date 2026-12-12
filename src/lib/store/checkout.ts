import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { itemUnitPrice } from "@/lib/store/cart";
import { findActiveCoupon, couponDiscount } from "@/lib/store/coupons";

export type CheckoutItem = {
  productId: string;
  variantId: string | null;
  name: string;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  total: Prisma.Decimal;
  stallId: string;
  marketId: string;
};

export type StallGroup = {
  stallId: string;
  marketId: string;
  stallNumber: string;
  stallName: string;
  items: CheckoutItem[];
  subtotal: Prisma.Decimal;
  discount: Prisma.Decimal;
  total: Prisma.Decimal;
};

export type CheckoutComputation = {
  groups: StallGroup[];
  subtotal: Prisma.Decimal;
  discount: Prisma.Decimal;
  total: Prisma.Decimal;
  couponCode: string | null;
  itemCount: number;
};

const CART_LOAD = {
  items: {
    include: {
      product: {
        include: {
          stall: { select: { id: true, number: true, name: true, marketId: true, status: true } },
          inventory: { select: { quantity: true, reserved: true } },
          variants: true,
        },
      },
      variant: true,
    },
  },
} as const;

/**
 * Calcula el checkout completo en servidor a partir del carrito.
 * Precios, stock y cupones SIEMPRE se recalculan aquí — nunca se confía
 * en montos enviados por el cliente.
 */
export async function computeCheckout(cartId: string): Promise<
  | { ok: true; computation: CheckoutComputation }
  | { ok: false; error: string; status: number }
> {
  const cart = await prisma.storeCart.findUnique({
    where: { id: cartId },
    include: CART_LOAD,
  });
  if (!cart || cart.items.length === 0) {
    return { ok: false, error: "El carrito está vacío", status: 422 };
  }

  // Re-validar productos activos y stock vigente.
  const checkoutItems: CheckoutItem[] = [];
  for (const item of cart.items) {
    const p = item.product;
    if (
      p.status !== "ACTIVE" ||
      p.stall.status !== "ACTIVE"
    ) {
      return { ok: false, error: `"${p.name}" ya no está disponible`, status: 422 };
    }
    if (p.trackStock && p.inventory) {
      const available = p.inventory.quantity.minus(p.inventory.reserved);
      if (available.lessThan(item.quantity)) {
        return {
          ok: false,
          error: `Stock insuficiente de "${p.name}" (quedan ${Number(available)})`,
          status: 422,
        };
      }
    }
    const unit = itemUnitPrice(item);
    checkoutItems.push({
      productId: p.id,
      variantId: item.variantId,
      name: item.variant ? `${p.name} — ${item.variant.name}` : p.name,
      quantity: item.quantity,
      unitPrice: unit,
      total: unit.times(item.quantity).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
      stallId: p.stallId,
      marketId: p.stall.marketId,
    });
  }

  // Agrupar por puesto (un MarketplaceOrder por stall).
  const byStall = new Map<string, StallGroup>();
  for (const item of checkoutItems) {
    let g = byStall.get(item.stallId);
    if (!g) {
      const stall = cart.items.find((i) => i.product.stallId === item.stallId)!.product.stall;
      g = {
        stallId: item.stallId,
        marketId: item.marketId,
        stallNumber: stall.number,
        stallName: stall.name,
        items: [],
        subtotal: new Prisma.Decimal(0),
        discount: new Prisma.Decimal(0),
        total: new Prisma.Decimal(0),
      };
      byStall.set(item.stallId, g);
    }
    g.items.push(item);
    g.subtotal = g.subtotal.plus(item.total);
  }
  const groups = [...byStall.values()];

  // Cupón: se valida contra el subtotal elegible (stall específico o todo).
  let couponCode: string | null = null;
  let discountTotal = new Prisma.Decimal(0);
  let eligibleGroups = groups;

  if (cart.couponCode) {
    const coupon = await findActiveCoupon(cart.couponCode);
    if (!coupon) {
      return { ok: false, error: "El cupón del carrito ya no es válido", status: 422 };
    }
    eligibleGroups = coupon.stallId
      ? groups.filter((g) => g.stallId === coupon.stallId)
      : groups;
    if (eligibleGroups.length === 0) {
      return { ok: false, error: "El cupón no aplica a los productos de tu carrito", status: 422 };
    }
    const eligibleSubtotal = eligibleGroups.reduce(
      (acc, g) => acc.plus(g.subtotal),
      new Prisma.Decimal(0),
    );
    discountTotal = couponDiscount(coupon, eligibleSubtotal);
    if (discountTotal.lessThanOrEqualTo(0)) {
      return { ok: false, error: "El cupón no genera descuento en esta compra", status: 422 };
    }
    couponCode = coupon.code;

    // Repartir el descuento proporcionalmente entre los grupos elegibles.
    // El residuo de redondeo va al último grupo para que la suma sea exacta.
    let allocated = new Prisma.Decimal(0);
    eligibleGroups.forEach((g, idx) => {
      const isLast = idx === eligibleGroups.length - 1;
      const share = isLast
        ? discountTotal.minus(allocated)
        : discountTotal.times(g.subtotal).dividedBy(eligibleSubtotal).toDecimalPlaces(2);
      g.discount = share;
      g.total = g.subtotal.minus(share);
      allocated = allocated.plus(share);
    });
  }

  for (const g of groups) {
    if (g.discount.isZero()) g.total = g.subtotal;
  }

  const subtotal = groups.reduce((acc, g) => acc.plus(g.subtotal), new Prisma.Decimal(0));
  const total = groups.reduce((acc, g) => acc.plus(g.total), new Prisma.Decimal(0));

  return {
    ok: true,
    computation: {
      groups,
      subtotal,
      discount: discountTotal,
      total,
      couponCode,
      itemCount: checkoutItems.reduce((n, i) => n + Number(i.quantity), 0),
    },
  };
}
