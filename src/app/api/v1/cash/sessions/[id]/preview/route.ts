import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok, fail, requirePermissionFromRequest, canAccessStall } from "@/lib/api";
import { summarizeCashSession } from "@/modules/cash/summary";

export const dynamic = "force-dynamic";

/** GET /api/v1/cash/sessions/[id]/preview — cuánto debería haber en caja antes de hacer el corte. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionFromRequest(req, "cash:write");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const session = await prisma.cashSession.findUnique({ where: { id }, select: { stallId: true } });
  if (!session || !canAccessStall(auth.principal, session.stallId)) return fail("Caja no encontrada", 404);
  const summary = await summarizeCashSession(id);
  return summary ? ok({ summary }) : fail("Caja no encontrada", 404);
}
