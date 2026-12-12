import type { StallMapItem } from "@/components/puestito/marketplace/StallsMapInner";

type Dec = { toString(): string } | number | null | undefined;

export interface StallForMap {
  id: string;
  number: string;
  name: string;
  zone: string | null;
  promotion: string | null;
  status: string;
  latitude: Dec;
  longitude: Dec;
  category?: { name: string } | null;
  location?: { name: string; latitude: Dec; longitude: Dec } | null;
  _count?: { products: number };
}

/** Puestos → pines del mapa (coordenadas propias o, si no tiene, las de su sección). */
export function toStallMapItems(
  marketId: string,
  stalls: StallForMap[],
  ratingOf?: (stallId: string) => { avg: number | null; count: number },
): StallMapItem[] {
  return stalls.map((s) => {
    let lat = s.latitude != null ? Number(s.latitude) : null;
    let lng = s.longitude != null ? Number(s.longitude) : null;
    if ((lat == null || lng == null) && s.location?.latitude != null && s.location?.longitude != null) {
      lat = Number(s.location.latitude);
      lng = Number(s.location.longitude);
    }
    const r = ratingOf?.(s.id);
    return {
      id: s.id,
      number: s.number,
      name: s.name,
      category: s.category?.name ?? null,
      zone: s.zone ?? s.location?.name ?? null,
      promotion: s.promotion,
      status: s.status,
      lat,
      lng,
      ratingAvg: r?.avg ?? null,
      reviewCount: r?.count ?? 0,
      productCount: s._count?.products,
      stallHref: `/mercados/${marketId}/puestos/${s.id}`,
    };
  });
}
