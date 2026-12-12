"use client";

import dynamic from "next/dynamic";
import type { StallMapItem } from "./StallsMapInner";
import type { MapView } from "./MapTypeToggle";

const StallsMapInner = dynamic(() => import("./StallsMapInner"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#EFE3C9]" />,
});
const GoogleStallsMapInner = dynamic(() => import("./GoogleStallsMapInner"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#EDF1EE]" />,
});

export interface StallsMapProps {
  marketName: string;
  marketAddress?: string | null;
  marketLat?: number | null;
  marketLng?: number | null;
  stalls: StallMapItem[];
  className?: string;
  /** Vista inicial: mapa de calles o satélite. */
  initialView?: MapView;
}

export default function StallsMap(props: StallsMapProps) {
  if (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY) {
    return <GoogleStallsMapInner {...props} />;
  }
  return <StallsMapInner {...props} />;
}
