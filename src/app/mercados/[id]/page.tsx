import Link from "next/link";
import { inAppDirectionsHref } from "@/lib/directions";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { MapPin, Store, ArrowRight, ShieldCheck, Megaphone, Navigation, Search, Map as MapIcon, Star, ChevronRight } from "lucide-react";
import { fmtMXN } from "@/lib/format";
import StallsMap from "@/components/puestito/marketplace/StallsMap";
import { toStallMapItems } from "@/lib/storefront/stall-map";

export const dynamic = "force-dynamic";

const DAY_NAMES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DAY_FULL = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];


/** Día y minuto actuales en la Ciudad de México (el servidor puede estar en UTC). */
function mxNow(): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day: day < 0 ? new Date().getDay() : day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** ¿Abierto ahora? null si el mercado no publica horario. */
function openStatus(hours: unknown): { open: boolean; label: string } | null {
  if (!hours || typeof hours !== "object") return null;
  const { day, minutes } = mxNow();
  const entry = (hours as Record<string, { open?: string; close?: string }>)[DAY_NAMES[day]];
  if (!entry?.open || !entry?.close) return { open: false, label: "Hoy no abre" };
  const o = toMinutes(entry.open);
  const c = toMinutes(entry.close);
  if (o == null || c == null) return null;
  if (minutes >= o && minutes < c) return { open: true, label: `Abierto · cierra ${entry.close}` };
  if (minutes < o) return { open: false, label: `Cerrado · abre ${entry.open}` };
  return { open: false, label: "Cerrado por hoy" };
}

function hoursToday(hours: unknown): string | null {
  if (!hours || typeof hours !== "object") return null;
  const day = DAY_NAMES[mxNow().day];
  const entry = (hours as Record<string, { open?: string; close?: string }>)[day];
  return entry?.open && entry?.close ? `${entry.open} – ${entry.close}` : null;
}

function hoursWeek(hours: unknown): { day: string; range: string }[] {
  if (!hours || typeof hours !== "object") return [];
  const h = hours as Record<string, { open?: string; close?: string }>;
  return DAY_NAMES.map((d, i) => ({
    day: DAY_FULL[i],
    range: h[d]?.open && h[d]?.close ? `${h[d].open} – ${h[d].close}` : "Cerrado",
  }));
}

/** Coordenadas del mercado: las guardadas o geocodificadas con Nominatim (OSM). */
async function resolveCoords(market: {
  latitude: unknown; longitude: unknown; address: string | null; name: string;
}): Promise<{ lat: number; lng: number } | null> {
  const lat = Number(market.latitude);
  const lng = Number(market.longitude);
  if (market.latitude != null && market.longitude != null && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    return { lat, lng };
  }
  const q = market.address ?? market.name;
  if (!q) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": "Puestito/1.0 (https://puestito-psi.vercel.app)" }, next: { revalidate: 86400 } },
    );
    const json = (await res.json()) as { lat: string; lon: string }[];
    if (json[0]) return { lat: Number(json[0].lat), lng: Number(json[0].lon) };
  } catch { /* sin geocodificación disponible */ }
  return null;
}

export default async function MercadoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const market = await prisma.market.findUnique({
    where: { id },
    include: {
      organization: { select: { name: true } },
      locations: true,
      categories: { orderBy: { name: "asc" } },
      announcements: { orderBy: { createdAt: "desc" }, take: 5 },
      stalls: {
        where: { status: "ACTIVE" },
        orderBy: { number: "asc" },
        include: {
          merchant: { include: { user: { select: { name: true } } } },
          category: { select: { name: true } },
          location: { select: { name: true, latitude: true, longitude: true } },
          products: {
            where: { status: "ACTIVE" },
            take: 3,
            orderBy: { createdAt: "desc" },
          },
          _count: { select: { products: { where: { status: "ACTIVE" } } } },
        },
      },
    },
  });
  if (!market || market.status !== "ACTIVE") notFound();

  // Calificaciones promedio por puesto
  const ratingAgg = await prisma.stallReview.groupBy({
    by: ["stallId"],
    where: { stall: { marketId: id } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const ratingMap = new Map(ratingAgg.map((r) => [r.stallId, r]));
  const ratingOf = (stallId: string) => {
    const r = ratingMap.get(stallId);
    return {
      avg: r?._avg.rating != null ? Math.round(r._avg.rating * 10) / 10 : null,
      count: r?._count._all ?? 0,
    };
  };

  const today = hoursToday(market.hours);
  const status = openStatus(market.hours);
  const todayIdx = mxNow().day;
  const week = hoursWeek(market.hours);
  const coords = await resolveCoords(market);
  const directionsUrl = coords
    ? inAppDirectionsHref({ lat: coords.lat, lng: coords.lng, name: market.name })
    : market.address
      ? inAppDirectionsHref({ address: market.address, name: market.name })
      : null;

  // Calificación general del mercado (promedio ponderado de sus puestos)
  let ratingSum = 0;
  let ratingCount = 0;
  for (const s of market.stalls) {
    const r = ratingMap.get(s.id);
    if (r && r._avg.rating != null) {
      ratingSum += r._avg.rating * r._count._all;
      ratingCount += r._count._all;
    }
  }
  const marketRating = ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null;

  // Pines de cada puesto en su lugar dentro del mercado
  const stallPins = toStallMapItems(market.id, market.stalls, ratingOf);
  const locatedCount = stallPins.filter((s) => s.lat != null && s.lng != null).length;
  const showMap = !!coords || locatedCount > 0;

  // Puestos agrupados por pasillo / sección para la lista junto al mapa
  const zones = new Map<string, typeof stallPins>();
  for (const pin of stallPins) {
    const key = pin.zone ?? "Otros puestos";
    zones.set(key, [...(zones.get(key) ?? []), pin]);
  }
  const SIGN_COLORS = ["#B75D29", "#302D24", "#8A6410", "#96A24C", "#9A4A20"];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 pt-5">
      <nav aria-label="Ruta" className="mb-4 flex items-center gap-1.5 text-xs text-[#6E675A]">
        <Link href="/mercados" className="hover:text-[#B75D29]">Mercados</Link>
        <ChevronRight size={12} aria-hidden />
        <span className="truncate font-medium text-[#302D24]">{market.name}</span>
      </nav>

      {/* Cabecera: el frente del mercado */}
      <header className="entra relative overflow-hidden rounded-[28px] bg-[#302D24] text-[#F7F0E4] shadow-[0_30px_60px_-40px_rgb(48_45_36/0.8)]">
        <div aria-hidden>
          <div className="toldo h-5 sm:h-7" />
          <div className="toldo-orilla" />
        </div>
        <div className="grid items-end gap-6 px-6 pb-7 pt-4 sm:px-9 sm:pb-9 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="text-sm text-[#F7F0E4]/60">{market.organization.name}</p>
            <h1 className="font-display mt-1 text-balance text-[clamp(2.2rem,5.2vw,3.9rem)] font-extrabold leading-[0.95] tracking-[-0.035em]">
              {market.name}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px] text-[#F7F0E4]/80">
              {status && (
                <span className="inline-flex items-center gap-2 font-semibold text-[#F7F0E4]">
                  <span
                    aria-hidden
                    className={`h-2.5 w-2.5 rounded-full ${status.open ? "pulso bg-[#4CAF7A]" : "bg-[#F7F0E4]/35"}`}
                  />
                  {status.label}
                </span>
              )}
              {marketRating != null && (
                <span className="inline-flex items-center gap-1.5">
                  <Star size={15} className="fill-[#D99D48] text-[#D99D48]" aria-hidden />
                  <span className="font-semibold text-[#F7F0E4] tabular-nums">{marketRating}</span>
                  <span className="text-[#F7F0E4]/55 tabular-nums">({ratingCount})</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={15} className="text-[#D99D48]" aria-hidden /> {market.address ?? "Dirección por confirmar"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Store size={15} className="text-[#D99D48]" aria-hidden /> {market.stalls.length}{" "}
                {market.stalls.length === 1 ? "puesto" : "puestos"}
              </span>
            </div>
            {market.description && (
              <p className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-[#F7F0E4]/70">{market.description}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href={`/mercados/buscar?market=${market.id}`}
              className="inline-flex items-center gap-2 rounded-full bg-[#B75D29] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#C96B34] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B75D29]/40"
            >
              <Search size={16} aria-hidden /> Buscar productos
            </Link>
            {directionsUrl && (
              <a
                href={directionsUrl}
                className="inline-flex items-center gap-2 rounded-full border-2 border-[#F7F0E4]/30 px-5 py-3 text-sm font-bold transition hover:border-[#F7F0E4] hover:bg-[#F7F0E4] hover:text-[#302D24]"
              >
                <Navigation size={16} aria-hidden /> Cómo llegar
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Dónde está cada puesto: mapa + lista por pasillo */}
      {(showMap || stallPins.length > 0) && (
        <section
          aria-labelledby="ubicaciones"
          className={`mt-6 grid gap-5 ${showMap ? "lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]" : ""}`}
        >
          {showMap && (
            <div
              className="entra relative h-[340px] overflow-hidden rounded-[28px] border border-[#E4D8C3] bg-[#F3E9D7] shadow-sm sm:h-[460px]"
              style={{ ["--d" as string]: "0.12s" }}
            >
              <StallsMap
                marketName={market.name}
                marketAddress={market.address}
                marketLat={coords?.lat ?? null}
                marketLng={coords?.lng ?? null}
                stalls={stallPins}
                initialView="satellite"
              />
              <p className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-full border border-[#E4D8C3] bg-white/95 px-3.5 py-1.5 text-[11px] font-semibold text-[#302D24] shadow-md">
                <MapPin size={11} className="-mt-0.5 mr-1 inline text-[#B75D29]" aria-hidden />
                {locatedCount > 0
                  ? `${locatedCount} ${locatedCount === 1 ? "puesto" : "puestos"} en el mapa · toca un número`
                  : market.name}
              </p>
            </div>
          )}

          <aside
            className="entra flex flex-col rounded-[28px] border border-[#E4D8C3] bg-white p-5 sm:p-6"
            style={{ ["--d" as string]: "0.2s" }}
          >
            <h2 id="ubicaciones" className="font-display text-2xl font-extrabold tracking-[-0.03em] text-[#302D24]">
              Dónde está cada puesto
            </h2>
            <div className="mt-4 flex-1 space-y-5 overflow-y-auto lg:max-h-[340px] lg:pr-1">
              {[...zones.entries()].map(([zone, pins]) => (
                <div key={zone}>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#6E675A]">{zone}</h3>
                  <ul className="mt-2 space-y-1">
                    {pins.map((pin) => (
                      <li key={pin.id}>
                        <Link
                          href={pin.stallHref}
                          className="group flex items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-[#F7F0E4]"
                        >
                          <span className="grid h-8 min-w-8 place-items-center rounded-full bg-[#B75D29] px-2 text-xs font-bold text-white shadow-sm transition group-hover:scale-110">
                            {pin.number}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-[#302D24] group-hover:text-[#B75D29]">
                            {pin.name}
                          </span>
                          {pin.lat == null && (
                            <span className="text-[11px] text-[#6E675A]">sin ubicación</span>
                          )}
                          <ArrowRight size={15} className="text-[#6E675A] transition group-hover:translate-x-0.5 group-hover:text-[#B75D29]" aria-hidden />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <Link
              href={`/mercados/${market.id}/mapa`}
              className="mt-4 inline-flex items-center gap-1.5 self-start text-sm font-bold text-[#B75D29] underline-offset-4 hover:underline"
            >
              <MapIcon size={15} aria-hidden /> Mapa y croquis completo
            </Link>
          </aside>
        </section>
      )}

      {/* Avisos del mercado */}
      {market.announcements.length > 0 && (
        <section aria-label="Avisos del mercado" className="mt-6 space-y-2">
          {market.announcements.map((a) => (
            <div key={a.id} className="revela flex items-start gap-3 rounded-2xl bg-[#FDF3DC] px-4 py-3.5">
              <Megaphone size={18} className="mt-0.5 shrink-0 text-[#8A6410]" aria-hidden />
              <div>
                <p className="text-sm font-bold text-[#302D24]">{a.title}</p>
                <p className="text-sm text-[#5C5547]">{a.body}</p>
                <p className="mt-1 text-[11px] text-[#6E675A]">
                  {new Date(a.createdAt).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" })}
                </p>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Horario de la semana */}
      {week.length > 0 && (
        <section aria-labelledby="horario" className="revela mt-10">
          <h2 id="horario" className="font-display text-2xl font-extrabold tracking-[-0.03em] text-[#302D24]">
            Horario {today ? <span className="text-[#6E675A]">· hoy {today}</span> : null}
          </h2>
          <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {week.map((d, i) => {
              const isToday = i === todayIdx;
              return (
                <li
                  key={d.day}
                  aria-current={isToday ? "date" : undefined}
                  className={`rounded-2xl px-3.5 py-3 ${
                    isToday ? "bg-[#B75D29] text-white shadow-[0_12px_24px_-14px_rgb(183_93_41/0.9)]" : "bg-white text-[#302D24]"
                  }`}
                >
                  <p className="text-sm font-bold">{d.day}</p>
                  <p className={`text-[13px] tabular-nums ${isToday ? "text-white/85" : "text-[#6E675A]"}`}>{d.range}</p>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Puestos */}
      <section aria-labelledby="puestos" className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="puestos" className="font-display text-[clamp(1.75rem,3.4vw,2.5rem)] font-extrabold leading-none tracking-[-0.035em] text-[#302D24]">
            Puestos <span className="text-[#6E675A]">({market.stalls.length})</span>
          </h2>
          {market.categories.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {market.categories.map((c) => (
                <li key={c.id} className="rounded-full border border-[#302D24]/12 bg-white px-3 py-1 text-xs font-medium text-[#5C5547]">
                  {c.name}
                </li>
              ))}
            </ul>
          )}
        </div>

        {market.stalls.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-[#E4D8C3] bg-white p-12 text-center text-[#6E675A]">
            Este mercado aún no tiene puestos publicados.
          </div>
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {market.stalls.map((s, idx) => {
              const r = ratingOf(s.id);
              const color = s.promotion ? "#D99D48" : SIGN_COLORS[idx % SIGN_COLORS.length];
              return (
                <Link
                  key={s.id}
                  href={`/mercados/${market.id}/puestos/${s.id}`}
                  className="revela group flex flex-col overflow-hidden rounded-3xl border border-[#E4D8C3] bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[#B75D29]/30 hover:shadow-[0_24px_40px_-24px_rgb(48_45_36/0.55)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B75D29]/30"
                >
                  <div className="toldito" style={{ ["--toldo" as string]: color }} aria-hidden />
                  <div className="relative flex items-end gap-3 bg-[#FBF6EC] px-5 pb-4 pt-7">
                    <span className="font-display text-5xl font-extrabold leading-none tracking-[-0.04em] text-[#302D24] tabular-nums">
                      {s.number}
                    </span>
                    <span className="mb-1 min-w-0">
                      <span className="block truncate text-[11px] font-bold uppercase tracking-wide text-[#6E675A]">
                        {s.category?.name ?? "Varios"}
                        {s.zone ? ` · ${s.zone}` : ""}
                      </span>
                    </span>
                    {s.promotion && (
                      <span className="absolute right-4 top-4 max-w-[55%] truncate rounded-full bg-[#D99D48] px-2.5 py-1 text-[11px] font-bold text-[#302D24]">
                        {s.promotion}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5 pt-4">
                    <p className="truncate text-lg font-bold text-[#302D24] transition group-hover:text-[#B75D29]">{s.name}</p>
                    <p className="truncate text-xs text-[#6E675A]">
                      {s.merchant?.user?.name ?? "Comerciante"}
                      {r.avg != null && (
                        <span className="ml-2 inline-flex items-center gap-0.5 align-middle">
                          <Star size={11} className="fill-[#D99D48] text-[#D99D48]" aria-hidden />
                          <span className="font-semibold text-[#302D24] tabular-nums">{r.avg}</span>
                          <span className="tabular-nums">({r.count})</span>
                        </span>
                      )}
                    </p>
                    {s.products.length > 0 ? (
                      <ul className="mt-3 space-y-1.5 border-t border-dashed border-[#302D24]/12 pt-3">
                        {s.products.map((p) => {
                          const promo = p.promoPrice != null && Number(p.promoPrice) < Number(p.price);
                          return (
                            <li key={p.id} className="flex justify-between gap-2 text-[13px] text-[#5C5547]">
                              <span className="truncate">{p.name}</span>
                              <span className="shrink-0 font-semibold tabular-nums">
                                {promo ? (
                                  <>
                                    <span className="mr-1 text-[#6E675A] line-through">{fmtMXN(Number(p.price))}</span>
                                    <span className="text-[#B75D29]">{fmtMXN(Number(p.promoPrice))}</span>
                                  </>
                                ) : (
                                  fmtMXN(Number(p.price))
                                )}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-3 text-[13px] text-[#6E675A]">Catálogo en preparación</p>
                    )}
                    <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                      <span className="text-xs text-[#6E675A] tabular-nums">
                        {s._count.products} producto{s._count.products === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-sm font-bold text-[#B75D29]">
                        Ver puesto
                        <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" aria-hidden />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <p className="mt-12 flex items-center gap-2 text-xs text-[#6E675A]">
        <ShieldCheck size={14} className="text-[#B75D29]" aria-hidden />
        Los pedidos se recogen directamente en el puesto. El pago se realiza en el mercado (efectivo o CoDi);
        Puestito nunca retiene tu dinero.
      </p>
    </div>
  );
}
