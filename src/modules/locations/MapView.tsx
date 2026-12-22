// Leaflet map over OpenStreetMap tiles. Load lazily: Leaflet is large.
import { Box } from "@mantine/core";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

export type MapPoint = { id: number; name: string; latitude: number; longitude: number };

// Div icons: theme colours, and no marker image files to serve.
const pin = L.divIcon({
  className: "",
  html: '<div style="width:18px;height:18px;border-radius:50%;background:var(--mantine-primary-color-filled);border:3px solid var(--mantine-color-body);box-shadow:var(--mantine-shadow-sm)"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

export default function MapView({
  points,
  onOpen,
  onPick,
  label,
  height = 360,
}: {
  points: MapPoint[];
  onOpen?: (id: number) => void;
  /** Makes the map a coordinate picker: click or tap to choose. */
  onPick?: (latitude: number, longitude: number) => void;
  label: string;
  height?: number;
}) {
  const { t } = useTranslation("locations");
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  // Latest callbacks, so the map is created only once.
  const handlers = useRef({ onOpen, onPick });
  handlers.current = { onOpen, onPick };
  const zoomIn = t("map.zoomIn");
  const zoomOut = t("map.zoomOut");

  useEffect(() => {
    const m = L.map(node.current!, { zoomControl: false }).setView([45, -75], 3);
    L.control.zoom({ zoomInTitle: zoomIn, zoomOutTitle: zoomOut }).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      // OpenStreetMap refuses tile requests that arrive without a referrer.
      referrerPolicy: "strict-origin-when-cross-origin",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.on("click", (e) => handlers.current.onPick?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.wrap().lng.toFixed(6))));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, [zoomIn, zoomOut]);

  const key = points.map((p) => `${p.id}:${p.latitude},${p.longitude}:${p.name}`).join("|");
  useEffect(() => {
    const m = map.current!;
    layer.current!.clearLayers();
    for (const p of points) {
      const marker = L.marker([p.latitude, p.longitude], { icon: pin, title: p.name, alt: p.name }).addTo(layer.current!);
      // Leaflet fires "click" on a focused marker when Enter is pressed.
      marker.on("click", () => handlers.current.onOpen?.(p.id));
    }
    if (points.length === 0) return;
    const bounds = L.latLngBounds(points.map((p) => [p.latitude, p.longitude]));
    // A picker keeps its zoom while the pin moves.
    if (handlers.current.onPick && m.getZoom() > 3) m.panTo(bounds.getCenter());
    else m.fitBounds(bounds, { maxZoom: 15, padding: [24, 24] });
    // `key` stands for `points`.
  }, [key, zoomIn, zoomOut]);

  return (
    <Box
      ref={node}
      role="region"
      aria-label={label}
      h={height}
      style={{ borderRadius: "var(--mantine-radius-md)", zIndex: 0, isolation: "isolate" }}
    />
  );
}
