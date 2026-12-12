"use client";

import { useEffect, useMemo, useState } from "react";
import { inAppDirectionsHref } from "@/lib/directions";
import { MapContainer, Marker, Popup, TileLayer, ZoomControl, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { StallsMapProps } from "./StallsMap";
import MapTypeToggle, { type MapView } from "./MapTypeToggle";

export interface StallMapItem {
  id: string;
  number: string;
  name: string;
  category?: string | null;
  zone?: string | null;
  promotion?: string | null;
  status?: string;
  lat: number | null;
  lng: number | null;
  ratingAvg?: number | null;
  reviewCount?: number;
  productCount?: number;
  stallHref: string;
}

// Pin verde de puesto: círculo con número.
function stallIcon(item: StallMapItem) {
  const hasPromo = !!item.promotion;
  const bg = item.status && item.status !== "ACTIVE" ? "#9CA3AF" : hasPromo ? "#B45309" : "#B75D29";
  return L.divIcon({
    className: "puestito-stall-pin",
    html: `<div style="
      min-width:30px;height:30px;padding:0 7px;border-radius:15px;
      background:${bg};border:2px solid #fff;
      box-shadow:0 3px 10px rgba(23,60,45,.35);
      display:flex;align-items:center;justify-content:center;
      color:#fff;font:700 12px/1 Inter,sans-serif;
    ">${item.number}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

// Pin del mercado: cuadrado redondeado verde profundo.
const marketIcon = L.divIcon({
  className: "puestito-market-pin",
  html: `<div style="
    width:38px;height:38px;border-radius:12px;
    background:#302D24;border:3px solid #fff;
    box-shadow:0 4px 14px rgba(16,92,59,.4);
    display:flex;align-items:center;justify-content:center;
    color:#D99D48;font:800 16px/1 Inter,sans-serif;
  ">P</div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 19],
  popupAnchor: [0, -20],
});

function FitBounds({
  points,
}: {
  points: [number, number][];
}) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 18);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 19 });
    }
  }, [points.length]);
  return null;
}

export default function StallsMapInner({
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
        (s): s is StallMapItem & { lat: number; lng: number } =>
          s.lat != null && s.lng != null && Number.isFinite(s.lat) && Number.isFinite(s.lng),
      ),
    [stalls],
  );

  const points = useMemo<[number, number][]>(() => {
    const pts: [number, number][] = located.map((s) => [s.lat, s.lng]);
    if (marketLat != null && marketLng != null) pts.push([marketLat, marketLng]);
    return pts;
  }, [located, marketLat, marketLng]);

  const fallbackCenter = useMemo<[number, number]>(() => {
    if (points.length > 0) return points[0];
    return [19.4326, -99.1332]; // CDMX centro como fallback visual
  }, [points]);

  return (
    <div className="relative h-full w-full">
    <MapTypeToggle value={view} onChange={setView} />
    <MapContainer
      center={fallbackCenter}
      zoom={17}
      scrollWheelZoom zoomControl={false}
      className="h-full w-full"
    >
        <ZoomControl position="bottomright" />
      {view === "satellite" ? (
        <>
          <TileLayer
            key="sat"
            attribution="Imágenes &copy; Esri, Maxar, Earthstar Geographics"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
          <TileLayer
            key="sat-labels"
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
        </>
      ) : (
      <TileLayer
        key="map"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url={`https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png${
          process.env.NEXT_PUBLIC_CARTO_API_KEY
            ? `?key=${process.env.NEXT_PUBLIC_CARTO_API_KEY}`
            : ""
        }`}
      />
      )}
      <FitBounds points={points} />

      {marketLat != null && marketLng != null && (
        <Marker position={[marketLat, marketLng]} icon={marketIcon}>
          <Popup>
            <div className="min-w-[170px]">
              <p className="font-bold text-[#302D24] text-sm leading-tight">{marketName}</p>
              {marketAddress && <p className="text-xs text-stone-500 mt-1">{marketAddress}</p>}
            </div>
          </Popup>
        </Marker>
      )}

      {located.map((s) => (
        <Marker key={s.id} position={[s.lat, s.lng]} icon={stallIcon(s)}>
          <Popup>
            <div className="min-w-[200px]">
              <p className="font-bold text-[#302D24] text-sm leading-tight">
                Puesto {s.number} — {s.name}
              </p>
              <p className="text-xs text-stone-500 mt-0.5">
                {s.category ?? "Varios"}
                {s.zone ? ` · ${s.zone}` : ""}
                {s.productCount != null ? ` · ${s.productCount} producto${s.productCount === 1 ? "" : "s"}` : ""}
              </p>
              {s.ratingAvg != null && (
                <p className="text-xs mt-1">
                  <span className="text-[#D99D48]">★</span>{" "}
                  <span className="font-semibold text-[#302D24]">{s.ratingAvg.toFixed(1)}</span>
                  <span className="text-stone-400"> ({s.reviewCount})</span>
                </p>
              )}
              {s.promotion && (
                <p className="mt-1.5 rounded-lg bg-[#D99D48]/20 px-2 py-1 text-[11px] font-semibold text-[#8a5a00]">
                  {s.promotion}
                </p>
              )}
              <div className="mt-2 flex flex-col gap-1 text-xs font-semibold">
                <a href={s.stallHref} className="text-[#B75D29] hover:underline">
                  Ver puesto y catálogo →
                </a>
                <a
                  href={inAppDirectionsHref({ lat: s.lat, lng: s.lng, name: `Puesto ${s.number} — ${s.name}` })}
                  className="text-stone-500 hover:underline"
                >
                  Cómo llegar →
                </a>
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
    </div>
  );
}
