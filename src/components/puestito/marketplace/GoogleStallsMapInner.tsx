"use client";

import { useEffect, useMemo, useState } from "react";
import { APIProvider, InfoWindow, Map, Marker, useMap } from "@vis.gl/react-google-maps";
import type { StallMapItem } from "./StallsMapInner";
import type { StallsMapProps } from "./StallsMap";
import MapTypeToggle, { type MapView } from "./MapTypeToggle";
import { inAppDirectionsHref } from "@/lib/directions";

type LocatedStall = StallMapItem & { lat: number; lng: number };
type MapPoint = { lat: number; lng: number };
type Selection = { kind: "market" } | { kind: "stall"; stall: LocatedStall };

function FitBounds({ points }: { points: MapPoint[] }) {
  const map = useMap();

  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.setCenter(points[0]);
      map.setZoom(18);
      return;
    }

    const bounds = points.reduce(
      (current, point) => ({
        north: Math.max(current.north, point.lat),
        south: Math.min(current.south, point.lat),
        east: Math.max(current.east, point.lng),
        west: Math.min(current.west, point.lng),
      }),
      { north: -90, south: 90, east: -180, west: 180 },
    );
    map.fitBounds(bounds, 36);
  }, [map, points]);

  return null;
}

export default function GoogleStallsMapInner({
  marketName,
  marketAddress,
  marketLat,
  marketLng,
  stalls,
  initialView = "map",
}: StallsMapProps) {
  const [view, setView] = useState<MapView>(initialView);
  const located = useMemo(
    () =>
      stalls.filter(
        (stall): stall is LocatedStall =>
          stall.lat != null &&
          stall.lng != null &&
          Number.isFinite(stall.lat) &&
          Number.isFinite(stall.lng),
      ),
    [stalls],
  );
  const points = useMemo<MapPoint[]>(() => {
    const result = located.map(({ lat, lng }) => ({ lat, lng }));
    if (marketLat != null && marketLng != null) {
      result.push({ lat: marketLat, lng: marketLng });
    }
    return result;
  }, [located, marketLat, marketLng]);
  const center = points[0] ?? { lat: 19.4326, lng: -99.1332 };
  const [selected, setSelected] = useState<Selection | null>(null);

  return (
    <div className="relative h-full w-full">
    <MapTypeToggle value={view} onChange={setView} />
    <APIProvider apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""}>
      <Map
        className="h-full w-full"
        defaultCenter={center}
        defaultZoom={17}
        mapTypeId={view === "satellite" ? "hybrid" : "roadmap"}
        gestureHandling="greedy"
        mapTypeControl={false}
        streetViewControl={false}
      >
        <FitBounds points={points} />

        {marketLat != null && marketLng != null && (
          <Marker
            position={{ lat: marketLat, lng: marketLng }}
            title={marketName}
            label="P"
            onClick={() => setSelected({ kind: "market" })}
          />
        )}

        {located.map((stall) => (
          <Marker
            key={stall.id}
            position={{ lat: stall.lat, lng: stall.lng }}
            title={`Puesto ${stall.number} — ${stall.name}`}
            label={stall.number}
            onClick={() => setSelected({ kind: "stall", stall })}
          />
        ))}

        {selected?.kind === "market" && marketLat != null && marketLng != null && (
          <InfoWindow
            position={{ lat: marketLat, lng: marketLng }}
            onCloseClick={() => setSelected(null)}
          >
            <div className="min-w-[170px]">
              <p className="font-bold text-[#17221C] text-sm leading-tight">{marketName}</p>
              {marketAddress && <p className="text-xs text-stone-500 mt-1">{marketAddress}</p>}
            </div>
          </InfoWindow>
        )}

        {selected?.kind === "stall" && (
          <InfoWindow
            position={{ lat: selected.stall.lat, lng: selected.stall.lng }}
            onCloseClick={() => setSelected(null)}
          >
            <div className="min-w-[200px]">
              <p className="font-bold text-[#17221C] text-sm leading-tight">
                Puesto {selected.stall.number} — {selected.stall.name}
              </p>
              <p className="text-xs text-stone-500 mt-0.5">
                {selected.stall.category ?? "Varios"}
                {selected.stall.zone ? ` · ${selected.stall.zone}` : ""}
                {selected.stall.productCount != null
                  ? ` · ${selected.stall.productCount} producto${selected.stall.productCount === 1 ? "" : "s"}`
                  : ""}
              </p>
              {selected.stall.ratingAvg != null && (
                <p className="text-xs mt-1">
                  <span className="text-[#F2B544]">★</span>{" "}
                  <span className="font-semibold text-[#17221C]">
                    {selected.stall.ratingAvg.toFixed(1)}
                  </span>
                  <span className="text-stone-400"> ({selected.stall.reviewCount})</span>
                </p>
              )}
              {selected.stall.promotion && (
                <p className="mt-1.5 rounded-lg bg-[#F2B544]/20 px-2 py-1 text-[11px] font-semibold text-[#8a5a00]">
                  {selected.stall.promotion}
                </p>
              )}
              <div className="mt-2 flex flex-col gap-1 text-xs font-semibold">
                <a href={selected.stall.stallHref} className="text-[#168653] hover:underline">
                  Ver puesto y catálogo →
                </a>
                <a
                  href={inAppDirectionsHref({
                    lat: selected.stall.lat,
                    lng: selected.stall.lng,
                    name: `Puesto ${selected.stall.number} — ${selected.stall.name}`,
                  })}
                  className="text-stone-500 hover:underline"
                >
                  Cómo llegar →
                </a>
              </div>
            </div>
          </InfoWindow>
        )}
      </Map>
    </APIProvider>
    </div>
  );
}
