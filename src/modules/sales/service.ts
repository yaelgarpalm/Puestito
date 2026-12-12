import { prisma } from "@/lib/prisma";
import { Prisma, SaleStatus, PaymentStatus } from "@prisma/client";
import { beginIdempotent, completeIdempotent } from "@/lib/idempotency";

export interface SaleItemInput {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  notes?: string;
}

export interface CreateSaleInput {
  stallId: string;
  merchantId?: string;
  items: SaleItemInput[];
  discountTotal?: number;
  notes?: string;
  customerId?: string;
  paymentMethod: "CASH" | "CODI" | "MIXED" | "CARD";
  cashAmount?: number;
  codiAmount?: number;
  isDemo?: boolean;
  idempotencyKey?: string;
  /** Hora real de la venta cuando se registró sin conexión (se valida: máx. 7 días atrás). */
  occurredAt?: Date;
  /** Total que vio el vendedor en su dispositivo; solo para avisar si el precio cambió. */
  clientTotal?: number;
}

export interface CreateSaleResult {
  saleId: string;
  number: string;
  status: string;
  total: string;
  /** true si el total calculado en servidor no coincide con el que vio el vendedor. */
  priceChanged?: boolean;
  /** true si esta llamada fue un reintento de una venta ya registrada. */
  replayed?: boolean;
}

const MAX_OFFLINE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function resultFromSale(sale: { id: string; number: string; status: string; total: Prisma.Decimal }): CreateSaleResult {
  return { saleId: sale.id, number: sale.number, status: sale.status, total: sale.total.toString(), replayed: true };
}

function isUniqueViolation(e: unknown, field: string): boolean {
  if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== "P2002") return false;
  const target = (e.meta as { target?: unknown } | undefined)?.target;
  return Array.isArray(target) ? target.includes(field) : String(target ?? "").includes(field);
}

/**
 * Crea una venta POS. Reglas:
 * - Efectivo: la venta queda PAID de inmediato y se registra movimiento de caja.
 * - CoDi/tarjeta: la venta queda PENDING_PAYMENT hasta confirmación del proveedor.
 * - Nunca se marca PAID por generar el QR.
 */
export async function createSale(input: CreateSaleInput, actorId?: string): Promise<CreateSaleResult> {
  // La clave del cliente se acota al puesto: una clave de otro puesto nunca devuelve una venta ajena.
  const idemKey = input.idempotencyKey
    ? `sale:${input.stallId}:${input.idempotencyKey}`
    : `sale:${input.stallId}:${Date.now()}:${Math.random().toString(36).slice(2)}`;

  // Reintento de una venta que ya existe (incluye el caso en que se cayó la red justo después de guardarla).
  const existing = await prisma.sale.findUnique({ where: { idempotencyKey: idemKey } });
  if (existing) return resultFromSale(existing);

  const { duplicate, response } = await beginIdempotent(idemKey, "sale.create");
  if (duplicate) return { ...(response as CreateSaleResult), replayed: true };

  let occurredAt: Date | undefined;
  if (input.occurredAt) {
    const t = input.occurredAt.getTime();
    const now = Date.now();
    if (Number.isNaN(t) || t > now + 5 * 60_000 || now - t > MAX_OFFLINE_AGE_MS) {
      throw new Error("La hora de la venta sin conexión no es válida");
    }
    occurredAt = input.occurredAt;
  }

  if (!input.items.length) throw new Error("La venta no tiene productos");

  const stall = await prisma.stall.findUniqueOrThrow({
    where: { id: input.stallId },
  });

  if (input.customerId) {
    const customer = await prisma.customer.findUnique({ where: { id: input.customerId } });
    if (!customer || customer.stallId !== stall.id) {
      throw new Error("Cliente no válido para este puesto");
    }
  }

  // Snapshot de precios desde catálogo cuando hay productId
  const productIds = input.items.map((i) => i.productId).filter(Boolean) as string[];
  const products = productIds.length
    ? await prisma.product.findMany({
        where: { id: { in: productIds }, stallId: stall.id, status: "ACTIVE" },
      })
    : [];
  const priceMap = new Map(products.map((p) => [p.id, p]));

  const items = input.items.map((item) => {
    const catalog = item.productId ? priceMap.get(item.productId) : undefined;
    // Precio efectivo: promoPrice cuando es menor (misma regla que pedidos).
    const catalogPrice = catalog
      ? catalog.promoPrice != null && catalog.promoPrice.lessThan(catalog.price)
        ? catalog.promoPrice
        : catalog.price
      : null;
    // Dinero siempre en Decimal: el precio de catálogo manda; el monto libre viene como texto exacto.
    const unitPrice = catalogPrice ?? new Prisma.Decimal(String(item.unitPrice));
    // Venta por peso: cantidad a 3 decimales e importe redondeado a centavos.
    const qty = new Prisma.Decimal(item.quantity).toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
    if (qty.lessThanOrEqualTo(0)) throw new Error("Cantidad inválida");
    const discount = new Prisma.Decimal(item.discount ?? 0);
    const total = qty
      .times(unitPrice)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .minus(discount);
    if (total.lessThan(0)) throw new Error("Descuento mayor al importe del producto");
    return {
      productId: item.productId ?? null,
      name: catalog?.name ?? item.name,
      quantity: qty,
      unitPrice,
      discount,
      total,
      notes: item.notes,
    };
  });

  const subtotal = items.reduce(
    (acc, i) => acc.plus(i.total),
    new Prisma.Decimal(0),
  );
  const discountTotal = new Prisma.Decimal(input.discountTotal ?? 0);
  const total = subtotal.minus(discountTotal);
  if (total.lessThan(0)) throw new Error("Descuento total mayor al subtotal");
  if (input.paymentMethod === "CARD" && total.lessThanOrEqualTo(0)) {
    throw new Error("El total debe ser mayor a cero para cobrar con tarjeta");
  }
  if (input.paymentMethod === "CARD" && input.isDemo) {
    throw new Error("Los pagos con tarjeta no se pueden registrar como demo");
  }

  const saleStatus =
    input.paymentMethod === "CASH"
      ? SaleStatus.PAID
      : input.paymentMethod === "MIXED" && new Prisma.Decimal(String(input.cashAmount ?? 0)).greaterThanOrEqualTo(total)
        ? SaleStatus.PAID
        : SaleStatus.PENDING_PAYMENT;

  const createInTx = (attempt: number) => prisma.$transaction(async (tx) => {
    const count = await tx.sale.count({ where: { stallId: stall.id } });
    const number = `V-${String(count + 1 + attempt).padStart(6, "0")}`;

    const created = await tx.sale.create({
      data: {
        marketId: stall.marketId,
        stallId: stall.id,
        merchantId: input.merchantId ?? null,
        customerId: input.customerId ?? null,
        number,
        status: saleStatus,
        subtotal,
        discountTotal,
        total,
        notes: input.notes,
        isDemo: input.isDemo ?? false,
        idempotencyKey: idemKey,
        ...(occurredAt ? { createdAt: occurredAt } : {}),
        items: { create: items },
      },
      include: { items: true },
    });

    // Pagos
    if (input.paymentMethod === "CASH") {
      await tx.payment.create({
        data: {
          saleId: created.id,
          stallId: stall.id,
          method: "CASH",
          provider: "MANUAL",
          status: PaymentStatus.CONFIRMED,
          amount: total,
          paidAt: new Date(),
          isDemo: input.isDemo ?? false,
        },
      });
    } else if (input.paymentMethod === "CODI") {
      await tx.payment.create({
        data: {
          saleId: created.id,
          stallId: stall.id,
          method: "CODI",
          provider: "PEY",
          status: PaymentStatus.PENDING,
          amount: total,
          isDemo: input.isDemo ?? false,
        },
      });
    } else if (input.paymentMethod === "CARD") {
      await tx.payment.create({
        data: {
          saleId: created.id,
          stallId: stall.id,
          method: "CARD",
          provider: "STRIPE",
          status: PaymentStatus.PENDING,
          amount: total,
          isDemo: input.isDemo ?? false,
        },
      });
    } else {
      // MIXED: efectivo + CoDi
      const cash = new Prisma.Decimal(input.cashAmount ?? 0);
      const codi = total.minus(cash);
      if (cash.greaterThan(0)) {
        await tx.payment.create({
          data: {
            saleId: created.id,
            stallId: stall.id,
            method: "CASH",
            provider: "MANUAL",
            status: PaymentStatus.CONFIRMED,
            amount: cash,
            paidAt: new Date(),
            isDemo: input.isDemo ?? false,
          },
        });
      }
      if (codi.greaterThan(0)) {
        await tx.payment.create({
          data: {
            saleId: created.id,
            stallId: stall.id,
            method: "CODI",
            provider: "PEY",
            status: PaymentStatus.PENDING,
            amount: codi,
            isDemo: input.isDemo ?? false,
          },
        });
      }
    }

    // Movimiento de caja si hay componente en efectivo y sesión abierta
    const cashPart =
      input.paymentMethod === "CASH"
        ? total
        : input.paymentMethod === "MIXED"
          ? new Prisma.Decimal(input.cashAmount ?? 0)
          : new Prisma.Decimal(0);
    if (cashPart.greaterThan(0)) {
      const session = await tx.cashSession.findFirst({
        where: { stallId: stall.id, status: "OPEN" },
        orderBy: { openedAt: "desc" },
      });
      if (session) {
        await tx.cashMovement.create({
          data: {
            cashSessionId: session.id,
            saleId: created.id,
            type: "SALE",
            amount: cashPart,
            method: "CASH",
            description: `Venta ${created.number} (efectivo)`,
            createdById: actorId,
          },
        });
      }
    }

    // Descuento de inventario solo cuando la venta queda liquidada en efectivo.
    // Para CoDi se descuenta al confirmar el pago (evita vender sin cobrar).
    if (saleStatus === SaleStatus.PAID) {
      await deductStock(tx, created.id);
    }

    return created;
  });

  let sale: Awaited<ReturnType<typeof createInTx>> | undefined;
  for (let attempt = 0; attempt < 3 && !sale; attempt++) {
    try {
      sale = await createInTx(attempt);
    } catch (e) {
      // Doble envío simultáneo: la otra petición ya guardó la venta con esta clave.
      if (isUniqueViolation(e, "idempotencyKey")) {
        const winner = await prisma.sale.findUnique({ where: { idempotencyKey: idemKey } });
        if (winner) return resultFromSale(winner);
      }
      // Dos ventas del mismo puesto al mismo tiempo tomaron el mismo folio: se reintenta con el siguiente.
      if (isUniqueViolation(e, "number") && attempt < 2) continue;
      throw e;
    }
  }
  if (!sale) throw new Error("No se pudo registrar la venta");

  const priceChanged =
    input.clientTotal != null && !new Prisma.Decimal(String(input.clientTotal)).equals(sale.total);
  const result: CreateSaleResult = {
    saleId: sale.id,
    number: sale.number,
    status: sale.status,
    total: sale.total.toString(),
    ...(priceChanged ? { priceChanged: true } : {}),
  };
  await completeIdempotent(idemKey, result);
  return result;
}

export async function deductStock(
  tx: Prisma.TransactionClient,
  saleId: string,
) {
  const items = await tx.saleItem.findMany({ where: { saleId } });
  for (const item of items) {
    if (!item.productId) continue;
    const inventory = await tx.inventory.findUnique({
      where: { productId: item.productId },
    });
    if (!inventory) continue;
    await tx.inventory.update({
      where: { id: inventory.id },
      data: { quantity: { decrement: item.quantity } },
    });
    await tx.inventoryMovement.create({
      data: {
        inventoryId: inventory.id,
        type: "SALE",
        quantity: item.quantity.neg(),
        reason: `Venta ${saleId}`,
        saleId,
      },
    });
  }
}
