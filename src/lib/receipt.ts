import { createHmac, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * Comprobante de venta: datos públicos del ticket y token para validarlo.
 * El token es un HMAC del id de la venta: sin él no se puede abrir /comprobante/[id].
 */

function secret(): string | null {
  return process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? null;
}

export function receiptToken(saleId: string): string | null {
  const s = secret();
  if (!s) return null;
  return createHmac("sha256", s).update(`receipt:${saleId}`).digest("base64url").slice(0, 22);
}

export function isValidReceiptToken(saleId: string, token: string | null | undefined): boolean {
  const expected = receiptToken(saleId);
  if (!expected || !token || token.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(token));
}

export const METHOD_LABEL: Record<string, string> = {
  CODI: "CoDi",
  CASH: "Efectivo",
  MIXED: "Mixto",
  CARD: "Tarjeta",
  OTHER: "Otro",
  DEMO: "Demostración",
};

export interface ReceiptData {
  saleId: string;
  number: string;
  status: string;
  createdAt: string;
  paidAt: string | null;
  stall: { id: string; number: string; name: string };
  market: { name: string };
  items: { name: string; quantity: number; unit: string | null; unitPrice: number; total: number }[];
  total: number;
  methods: string[];
}

/** Datos del ticket (sin datos personales del comprador ni del vendedor). */
export async function loadReceipt(saleId: string): Promise<ReceiptData | null> {
  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    select: {
      id: true,
      number: true,
      status: true,
      total: true,
      createdAt: true,
      stall: { select: { id: true, number: true, name: true, market: { select: { name: true } } } },
      items: { select: { name: true, quantity: true, unitPrice: true, total: true, product: { select: { unit: true } } } },
      payments: { where: { status: "CONFIRMED" }, select: { method: true, paidAt: true }, orderBy: { paidAt: "asc" } },
    },
  });
  if (!sale) return null;
  const paidAt = sale.payments.find((p) => p.paidAt)?.paidAt ?? null;
  return {
    saleId: sale.id,
    number: sale.number,
    status: sale.status,
    createdAt: sale.createdAt.toISOString(),
    paidAt: paidAt ? paidAt.toISOString() : null,
    stall: { id: sale.stall.id, number: sale.stall.number, name: sale.stall.name },
    market: { name: sale.stall.market.name },
    items: sale.items.map((i) => ({
      name: i.name,
      quantity: Number(i.quantity),
      unit: i.product?.unit ?? null,
      unitPrice: Number(i.unitPrice),
      total: Number(i.total),
    })),
    total: Number(sale.total),
    methods: [...new Set(sale.payments.map((p) => p.method))],
  };
}
