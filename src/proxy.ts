import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

import { staffRedirect } from './lib/staff-guard'

const SECURE_COOKIE = process.env.NODE_ENV === 'production'

/**
 * Protección de paneles por rol (la API vuelve a validar todo en servidor):
 * - /admin: solo roles de administración; el resto va a /puesto.
 * - /puesto: requiere tener un puesto (o ser superadmin); un admin va a /admin y un comprador a /mercados.
 * Rutas públicas (/mercados, /ingresar, /comprobante, /api/auth…) no pasan por aquí.
 */
async function guardStaffPages(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl
  if (!pathname.startsWith('/admin') && !pathname.startsWith('/puesto')) return null
  const secret = process.env.NEXTAUTH_SECRET
  // Sin secreto (desarrollo local) no se puede leer la sesión aquí: lo resuelven el panel y la API.
  if (!secret) return null
  let token = null
  try {
    token = await getToken({
      req: request,
      secret,
      secureCookie: SECURE_COOKIE,
      cookieName: `${SECURE_COOKIE ? '__Secure-' : ''}next-auth.session-token`,
    })
  } catch {
    return null
  }
  const to = staffRedirect(pathname, token)
  return to ? NextResponse.redirect(new URL(to, request.url)) : null
}

/**
 * Rate limiting en memoria (simple).
 * Para producción, usar Redis/Upstash con redis-rate-limit.
 */
const rateLimit = new Map<string, { count: number; resetTime: number }>()

const RATE_LIMIT_WINDOW = 60 * 1000 // 1 minuto
const RATE_LIMIT_MAX = 100 // 100 requests por minuto por IP
const SENSITIVE_RATE_LIMIT_MAX = 10 // 10 requests por minuto para endpoints sensibles

function getRateLimitKey(req: NextRequest, endpoint: string): string {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ||
             req.headers.get('x-real-ip') ||
             'unknown'
  return `${ip}:${endpoint}`
}

function checkRateLimit(key: string, max: number): boolean {
  const now = Date.now()
  const record = rateLimit.get(key)

  if (!record || now > record.resetTime) {
    rateLimit.set(key, { count: 1, resetTime: now + RATE_LIMIT_WINDOW })
    return true
  }

  if (record.count >= max) {
    return false
  }

  record.count++
  return true
}

/**
 * Endpoints sensibles que requieren rate limiting más estricto.
 */
const SENSITIVE_ENDPOINTS = [
  '/api/auth',
  '/api/v1/auth',
  '/api/v1/payments',
  '/api/v1/cash',
  '/api/v1/webhooks',
]

export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl

    const guard = await guardStaffPages(request)
    if (guard) return guard

    // Rate limiting para APIs
    if (pathname.startsWith('/api')) {
        const isSensitive = SENSITIVE_ENDPOINTS.some((ep) => pathname.startsWith(ep))
        const max = isSensitive ? SENSITIVE_RATE_LIMIT_MAX : RATE_LIMIT_MAX
        const key = getRateLimitKey(request, isSensitive ? 'sensitive' : 'general')

        if (!checkRateLimit(key, max)) {
            return NextResponse.json(
                { ok: false, error: 'Too many requests' },
                { status: 429, headers: { 'Retry-After': '60' } },
            )
        }

        // Verificar Content-Type para POST/PUT/PATCH
        if (['POST', 'PUT', 'PATCH'].includes(request.method)) {
            const contentType = request.headers.get('content-type')
            if (!contentType || !contentType.includes('application/json')) {
                return NextResponse.json(
                    { ok: false, error: 'Content-Type must be application/json' },
                    { status: 415 },
                )
            }
        }

        const response = NextResponse.next()

        // Headers de seguridad para APIs
        response.headers.set('X-Content-Type-Options', 'nosniff')
        response.headers.set('X-Frame-Options', 'DENY')
        response.headers.set('X-XSS-Protection', '1; mode=block')

        return response
    }

    return NextResponse.next()
}

export const config = {
    matcher: ['/((?!api/|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|image/|brand/|icon.png|apple-icon.png|fonts/).*)'],
}
