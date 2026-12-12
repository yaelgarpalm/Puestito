import { prisma } from "@/lib/prisma";
import { PaymentStatus, SaleStatus, Prisma } from "@prisma/client";
import { formatMXN } from "@/lib/money";

/**
 * Confirmación de pago — punto único y transaccional.
 * SOLO se llama tras validación criptográfica del webhook PEY (o en modo
 * DEMO explícito marcado isDemo=true). Idempotente por externalId.
 */
export async function confirmPayment(input: {
  externalId: string; // transactionId PEY — único
  amount: number;
  paidAt?: Date;
  providerRef?: string; // codiQrId / numRef
  metadata?: Record<string, unknown>;
  codiQrRecordId?: string;
}) {
  const telegramChats: string[] = [];
  const result = await prisma.$transaction(async (tx) => {
    // 1. Idempotencia por transactionId
    const existing = await tx.payment.findFirst({
      where: { provider: "PEY", externalId: input.externalId },
    });
    if (existing) {
      return { duplicate: true as const, payment: existing };
    }

    // 2. Resolver venta/pedido/puesto desde el QR o metadata
    let saleId: string | undefined;
    let stallId: string | undefined;
    let orderId: string | undefined;
    const isDemo = false;

    if (input.codiQrRecordId) {
      const qr = await tx.peyQr.findUnique({
        where: { id: input.codiQrRecordId },
      });
      if (qr) {
        stallId = qr.stallId;
        saleId = qr.saleId ?? undefined;
        orderId = qr.marketplaceOrderId ?? undefined;
      }
    }
    const meta = input.metadata as
      | { saleId?: string; stallId?: string; marketId?: string; permanent?: string }
      | undefined;
    saleId = saleId ?? meta?.saleId;
    stallId = stallId ?? meta?.stallId;

    if (!stallId) {
      throw new Error(`Pago ${input.externalId} sin stallId resoluble`);
    }

    // 3. QR permanente (monto abierto): cada pago crea su propia venta DEMO-REAL.
    //    Los QRs ligados a pedidos de tienda NO crean venta: solo marcan el pedido.
    if (!saleId && !orderId) {
      const qr = input.codiQrRecordId
        ? await tx.peyQr.findUnique({ where: { id: input.codiQrRecordId } })
        : await tx.peyQr.findFirst({
            where: { codiQrId: input.providerRef },
          });
      if (qr?.isPermanent) {
        const sale = await createSaleFromPayment(tx, {
          stallId,
          amount: input.amount,
          externalId: input.externalId,
        });
        saleId = sale.id;
      }
    }

    // 4. Crear el pago confirmado
    const payment = await tx.payment.create({
      data: {
        saleId: saleId ?? null,
        stallId,
        method: "CODI",
        provider: "PEY",
        status: PaymentStatus.CONFIRMED,
        amount: new Prisma.Decimal(input.amount),
        externalId: input.externalId,
        providerRef: input.providerRef,
        paidAt: input.paidAt ?? new Date(),
        metadata: input.metadata as Prisma.InputJsonValue,
        isDemo,
      },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId: payment.id,
        type: "webhook.payment_received",
        payload: { externalId: input.externalId, amount: input.amount },
      },
    });

    // 5. Marcar venta como PAID si existe y estaba pendiente
    if (saleId) {
      const sale = await tx.sale.findUnique({ where: { id: saleId } });
      if (sale && sale.status === SaleStatus.PENDING_PAYMENT) {
        await tx.sale.update({
          where: { id: saleId },
          data: { status: SaleStatus.PAID },
        });
        // Descontar inventario UNA sola vez (movimiento tipo SALE por saleId+productId)
        await deductStock(tx, saleId);
        await registerCashMovement(tx, sale);
      }
    }

    // 5b. Pedido de tienda pagado por CoDi: marcar PAID (una sola vez, idempotente
    //     por externalId ya garantizado arriba).
    if (orderId) {
      await tx.marketplaceOrder.updateMany({
        where: { id: orderId, paymentStatus: { in: ["PENDING", "UNPAID"] } },
        data: { paymentStatus: "PAID" },
      });
      if (input.codiQrRecordId) {
        await tx.peyQr.update({
          where: { id: input.codiQrRecordId },
          data: { status: "PAID" },
        }).catch(() => {});
      }
    }

    // 6. Notificación para voz/push del vendedor
    const stall = await tx.stall.findUnique({
      where: { id: stallId },
      include: { members: { include: { user: { select: { telegramChatId: true } } } } },
    });
    const saleNumber = saleId
      ? (await tx.sale.findUnique({ where: { id: saleId }, select: { number: true } }))?.number
      : undefined;
    for (const member of stall?.members ?? []) {
      if (member.user?.telegramChatId) telegramChats.push(member.user.telegramChatId);
      await tx.notification.create({
        data: {
          userId: member.userId,
          stallId,
          marketId: stall?.marketId,
          channel: "PUSH",
          type: "payment.received",
          title: "Pago recibido",
          body: `¡Te llegaron ${formatMXN(input.amount)}!`,
          data: { saleId, saleNumber, method: "CODI", amount: input.amount, externalId: input.externalId },
        },
      });
    }

    return { duplicate: false as const, payment };
  });

  // Aviso por Telegram (fuera de la transacción; nunca bloquea el webhook)
  if (!result.duplicate && telegramChats.length) {
    const { sendTelegramMessage } = await import("@/modules/telegram/client");
    const text = `💸 <b>Pago recibido</b>\n\n${formatMXN(input.amount)} confirmados por CoDi.\nRef: <code>${input.externalId}</code>`;
    await Promise.allSettled(telegramChats.map((c) => sendTelegramMessage(c, text)));
  }

  return result;
}

async function createSaleFromPayment(
  tx: Prisma.TransactionClient,
  input: { stallId: string; amount: number; externalId: string },
) {
  const stall = await tx.stall.findUniqueOrThrow({
    where: { id: input.stallId },
  });
  const count = await tx.sale.count({ where: { stallId: input.stallId } });
  const number = `P-${Date.now().toString(36).toUpperCase()}-${count + 1}`;
  const amount = new Prisma.Decimal(input.amount);
  return tx.sale.create({
    data: {
      marketId: stall.marketId,
      stallId: stall.id,
      number,
      status: SaleStatus.PENDING_PAYMENT,
      subtotal: amount,
      total: amount,
      notes: `Pago QR permanente · ref ${input.externalId}`,
      items: {
        create: [
          {
            name: "Venta directa QR",
            quantity: 1,
            unitPrice: amount,
            total: amount,
          },
        ],
      },
    },
    include: { items: true },
  });
}

async function deductStock(tx: Prisma.TransactionClient, saleId: string) {
  const items = await tx.saleItem.findMany({ where: { saleId } });
  for (const item of items) {
    // Evitar doble descuento: solo si no existe ya un movimiento SALE para este item
    const already = await tx.inventoryMovement.findFirst({
      where: { saleId, type: "SALE", inventory: { productId: item.productId ?? "" } },
    });
    if (already || !item.productId) continue;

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

async function registerCashMovement(
  tx: Prisma.TransactionClient,
  sale: { id: string; stallId: string; total: Prisma.Decimal },
) {
  const session = await tx.cashSession.findFirst({
    where: { stallId: sale.stallId, status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });
  if (!session) return;

  // Solo registrar la parte CoDi: el efectivo ya se capturó al crear la venta.
  const codiSum = await tx.payment.aggregate({
    where: { saleId: sale.id, method: "CODI", status: "CONFIRMED" },
    _sum: { amount: true },
  });
  const codiAmount = codiSum._sum.amount ?? new Prisma.Decimal(0);
  if (codiAmount.lessThanOrEqualTo(0)) return;

  // Evitar duplicar el movimiento si ya existe para esta venta+monto
  const existing = await tx.cashMovement.findFirst({
    where: { saleId: sale.id, type: "SALE", method: "CODI" },
  });
  if (existing) return;

  await tx.cashMovement.create({
    data: {
      cashSessionId: session.id,
      saleId: sale.id,
      type: "SALE",
      amount: codiAmount,
      method: "CODI",
      description: `Venta ${sale.id} (CoDi)`,
    },
  });
}
