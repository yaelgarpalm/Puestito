import { NextRequest } from "next/server";
import { ok } from "@/lib/api";
import { getOrCreateCart, requireBuyerOrGuest } from "@/lib/store/shared";
import { loadCart, serializeCart } from "@/lib/store/cart";

export const dynamic = "force-dynamic";

/** GET /api/v1/store/cart — carrito del comprador (sesión o guestToken). */
export async function GET(req: NextRequest) {
  const ctx = await getOrCreateCart(req);
  const err = requireBuyerOrGuest(ctx);
  if (err) return err;

  const cart = await loadCart(ctx!.cart.id);
  return ok({ cart: serializeCart(cart) });
}
