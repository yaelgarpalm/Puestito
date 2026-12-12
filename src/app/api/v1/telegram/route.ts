import { randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { ok, fail, requirePrincipalFromRequest } from "@/lib/api";
import { verifyCsrf } from "@/lib/security";

export const dynamic = "force-dynamic";

/** GET /api/v1/telegram — estado de vinculación del usuario actual. */
export async function GET(req: Request) {
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  if (auth.principal.helperMode) return fail("En modo ayudante no se puede cambiar esto", 403);

  const user = await prisma.user.findUnique({
    where: { id: auth.principal.userId },
    select: { telegramChatId: true, name: true },
  });
  return ok({
    linked: Boolean(user?.telegramChatId),
    botUsername: process.env.TELEGRAM_BOT_USERNAME ?? null,
    configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
  });
}

/** POST /api/v1/telegram — genera código de vinculación (10 min). */
export async function POST(req: Request) {
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  if (auth.principal.helperMode) return fail("En modo ayudante no se puede cambiar esto", 403);
  if (!process.env.TELEGRAM_BOT_TOKEN) return fail("Telegram no está configurado en el servidor", 503);

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  const code = randomBytes(4).toString("hex").toUpperCase();
  await prisma.user.update({
    where: { id: auth.principal.userId },
    data: {
      telegramLinkCode: code,
      telegramLinkExpires: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  const bot = process.env.TELEGRAM_BOT_USERNAME;
  return ok({
    code,
    deepLink: bot ? `https://t.me/${bot}?start=${code}` : null,
    expiresInMinutes: 10,
  });
}

/** DELETE /api/v1/telegram — desvincular chat. */
export async function DELETE(req: Request) {
  const auth = await requirePrincipalFromRequest(req);
  if ("response" in auth) return auth.response;
  if (auth.principal.helperMode) return fail("En modo ayudante no se puede cambiar esto", 403);

  // Verificar CSRF token
  const csrfError = verifyCsrf(req, auth.principal.userId);
  if (csrfError) return csrfError;

  await prisma.user.update({
    where: { id: auth.principal.userId },
    data: { telegramChatId: null, telegramLinkCode: null, telegramLinkExpires: null },
  });
  return ok({ unlinked: true });
}
