"use client";

import { useEffect, useMemo, useState } from "react";
import { Circle, MapContainer, Marker, TileLayer, ZoomControl, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import MapTypeToggle, { type MapView } from "@/components/puestito/marketplace/MapTypeToggle";

export type LatLng = { lat: number; lng: number };
export type Neighbor = { id: string; number: string; name: string; lat: number; lng: number };

export interface StallLocationMapProps {
  stallNumber: string;
  market: LatLng | null;
  marketName: string;
  neighbors: Neighbor[];
  value: LatLng | null;
  onChange: (p: LatLng) => void;
  maxDistance: number;
  /** Si cambia, el mapa se centra en `value` (por ejemplo, tras usar el GPS). */
  recenterKey: number;
}

const marketIcon = L.divIcon({
  className: "",
  html: `<div style="width:34px;height:34px;border-radius:11px;background:#302D24;border:3px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#D99D48;font:800 15px/1 Inter,sans-serif">P</div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

function neighborIcon(n: string) {
  return L.divIcon({
    className: "",
    html: `<div style="min-width:24px;height:24px;padding:0 6px;border-radius:12px;background:#fff;border:2px solid #302D24;color:#302D24;display:flex;align-items:center;justify-content:center;font:700 11px/1 Inter,sans-serif;opacity:.9">${n}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

// Pin propio: gota terracota con el número, la punta marca el lugar exacto.
function ownIcon(n: string) {
  return L.divIcon({
    className: "",
    html: `<div class="pin-propio" style="position:relative;width:44px;height:54px">
      <div style="position:absolute;left:0;top:0;width:44px;height:44px;border-radius:22px 22px 22px 4px;transform:rotate(-45deg);background:#B75D29;border:3px solid #fff;box-shadow:0 8px 18px rgba(0,0,0,.35)"></div>
      <div style="position:absolute;left:0;top:0;width:44px;height:44px;display:flex;align-items:center;justify-content:center;color:#fff;font:800 15px/1 Inter,sans-serif">${n}</div>
    </div>`,
    iconSize: [44, 54],
    iconAnchor: [22, 52],
  });
}

function TapToPlace({ onChange }: { onChange: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function Recenter({ value, recenterKey }: { value: LatLng | null; recenterKey: number }) {
  const map = useMap();
  useEffect(() => {
    if (recenterKey > 0 && value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 19));
    // Solo cuando se pide recentrar, no en cada arrastre.
  }, [recenterKey]);
  return null;
}

export default function StallLocationMapInner({
  stallNumber,
  market,
  marketName,
  neighbors,
  value,
  onChange,
  maxDistance,
  recenterKey,
}: StallLocationMapProps) {
  const [view, setView] = useState<MapView>("satellite");
  const center = useMemo<[number, number]>(() => {
    const c = value ?? market;
    return c ? [c.lat, c.lng] : [19.4326, -99.1332];
  }, []); // solo el centro inicial
  const icon = useMemo(() => ownIcon(stallNumber), [stallNumber]);

  return (
    <div className="relative h-full w-full">
      <MapTypeToggle value={view} onChange={setView} />
      <MapContainer center={center} zoom={value ? 19 : 18} maxZoom={20} scrollWheelZoom zoomControl={false} className="h-full w-full">
        <ZoomControl position="bottomright" />
        {view === "satellite" ? (
          <>
            <TileLayer
              key="sat"
              attribution="Imágenes &copy; Esri, Maxar, Earthstar Geographics"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxNativeZoom={19}
              maxZoom={20}
            />
            <TileLayer
              key="sat-labels"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
              maxNativeZoom={19}
              maxZoom={20}
            />
          </>
        ) : (
          <TileLayer
            key="map"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            maxNativeZoom={19}
            maxZoom={20}
          />
        )}

        <TapToPlace onChange={onChange} />
        <Recenter value={value} recenterKey={recenterKey} />

        {market && (
          <>
            <Circle
              center={[market.lat, market.lng]}
              radius={maxDistance}
              pathOptions={{ color: "#D99D48", weight: 2, dashArray: "6 6", fillOpacity: 0.04 }}
              interactive={false}
            />
            <Marker position={[market.lat, market.lng]} icon={marketIcon} interactive={false}>
              <Tooltip direction="top" offset={[0, -18]}>{marketName}</Tooltip>
            </Marker>
          </>
        )}

        {neighbors.map((n) => (
          <Marker key={n.id} position={[n.lat, n.lng]} icon={neighborIcon(n.number)}>
            <Tooltip direction="top" offset={[0, -12]}>
              Puesto {n.number} · {n.name}
            </Tooltip>
          </Marker>
        ))}

        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={icon}
            draggable
            zIndexOffset={1000}
            eventHandlers={{
              dragend: (e) => {
                const p = (e.target as L.Marker).getLatLng();
                onChange({ lat: p.lat, lng: p.lng });
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  );
}
