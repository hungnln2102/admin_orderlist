import { useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  type GeoJSONSource,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Compass, Globe, Minus, Plus, RotateCcw } from "lucide-react";

const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

const OSM_RASTER_FALLBACK: StyleSpecification = {
  version: 8,
  sources: {
    "osm-raster": {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap contributors",
    },
  },
  layers: [
    { id: "osm-bg", type: "background", paint: { "background-color": "#e2e8f0" } },
    {
      id: "osm-tiles",
      type: "raster",
      source: "osm-raster",
    },
  ],
};

const SOURCE_ID = "traffic-points";
const HEATMAP_LAYER_ID = "traffic-heatmap";
const HALO_LAYER_ID = "traffic-halo";
const BUBBLE_LAYER_ID = "traffic-bubbles";
const GA4_PIN_LAYER_ID = "traffic-ga4-pins";

const IP_PIN_LAYER_ID = "traffic-ip-pins";
const CONNECTOR_ID = "traffic-ip-connectors";
const INTERACTIVE_LAYERS = [GA4_PIN_LAYER_ID, BUBBLE_LAYER_ID, IP_PIN_LAYER_ID];

function addLollipopPinImage(
  map: MapLibreMap,
  name: string,
  headTopColor: string,
  headBottomColor: string,
  stemColor: string
) {
  if (map.hasImage(name)) return;
  const canvas = document.createElement("canvas");
  canvas.width = 56;
  canvas.height = 92;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  ctx.scale(2, 2);

  const cx = 14;
  const baseY = 44;
  const headY = 12;
  const headR = 9;

  // Đế neo mảnh tại đúng tọa độ
  ctx.beginPath();
  ctx.ellipse(cx, baseY, 4.2, 1.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
  ctx.fill();

  // Viền tối thân cột để nổi rõ trên nền bản đồ sáng
  ctx.beginPath();
  ctx.moveTo(cx, baseY);
  ctx.lineTo(cx, headY + headR - 1);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  ctx.stroke();

  // Lõi màu thân cột
  ctx.beginPath();
  ctx.moveTo(cx, baseY - 0.5);
  ctx.lineTo(cx, headY + headR - 1);
  ctx.strokeStyle = stemColor;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.stroke();

  // Đầu cột ghim kèm bóng nhẹ
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.35)";
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1.5;

  const grad = ctx.createLinearGradient(cx - headR, headY - headR, cx + headR, headY + headR);
  grad.addColorStop(0, headTopColor);
  grad.addColorStop(1, headBottomColor);

  ctx.beginPath();
  ctx.arc(cx, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Viền ngoài đầu ghim
  ctx.beginPath();
  ctx.arc(cx, headY, headR, 0, Math.PI * 2);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Viền sáng bên trong + tâm trắng
  ctx.beginPath();
  ctx.arc(cx, headY, headR - 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, headY, 3, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  map.addImage(name, ctx.getImageData(0, 0, 56, 92), { pixelRatio: 2 });
}

function addPinImage(map: MapLibreMap, name: string, color: string) {
  if (map.hasImage(name)) return;
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 60;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  ctx.scale(2, 2);
  ctx.beginPath();
  ctx.moveTo(12, 29);
  ctx.bezierCurveTo(10, 25, 2, 17, 2, 11);
  ctx.arc(12, 11, 10, Math.PI, Math.PI * 2);
  ctx.bezierCurveTo(22, 17, 14, 25, 12, 29);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(12, 11, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  map.addImage(name, ctx.getImageData(0, 0, 48, 60), { pixelRatio: 2 });
}

const numberFmt = new Intl.NumberFormat("vi-VN");
const percentFmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

export interface MapMarkerFeature {
  id: string;
  lng: number;
  lat: number;
  label: string;
  country: string;
  countryCode: string;
  value: number;
  secondaryValue?: number;
  share?: number;
  ip?: string;
  precision: "city" | "country" | "ip";
  lastSeen?: string;
}

export interface MapFocusTarget {
  lng: number;
  lat: number;
  zoom: number;
  nonce: number;
}

export interface TrafficMapCanvasProps {
  features: MapMarkerFeature[];
  mode: "ga4" | "ip";
  showHeatmap: boolean;
  selectedId: string | null;
  selectedCountryCode: string | null;
  focusTarget: MapFocusTarget | null;
  onSelectFeature: (feature: MapMarkerFeature) => void;
  onResetView: () => void;
}

function hasWebGLSupport(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function buildGeoJson(
  features: MapMarkerFeature[],
  selectedId: string | null,
  selectedCountryCode: string | null
) {
  const maxVal = features.reduce((max, feature) => Math.max(max, feature.value), 1);
  const groups = new Map<string, string[]>();
  for (const feature of features) {
    if (feature.precision !== "ip") continue;
    const key = `${feature.lng},${feature.lat}`;
    const ids = groups.get(key);
    if (ids) ids.push(feature.id);
    else groups.set(key, [feature.id]);
  }
  // Keep coincident pins individually clickable while retaining their true GeoJSON coordinates.
  const offsets = new Map<string, number[]>();
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    ids.sort();
    const columns = Math.ceil(Math.sqrt(ids.length));
    const rows = Math.ceil(ids.length / columns);
    ids.forEach((id, index) => {
      const row = Math.floor(index / columns);
      const rowSize = Math.min(columns, ids.length - row * columns);
      offsets.set(id, [(index % columns - (rowSize - 1) / 2) * 26, (row - (rows - 1) / 2) * 32]);
    });
  }
  return {
    type: "FeatureCollection" as const,
    features: features.map((f) => {
      const weight = Math.max(0.18, Math.sqrt(f.value / maxVal));
      const isSelected =
        (selectedId !== null && f.id === selectedId) ||
        (f.precision !== "ip" && selectedId === null && selectedCountryCode !== null && f.countryCode === selectedCountryCode);
      return {
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [f.lng, f.lat],
        },
        properties: {
          id: f.id,
          label: f.label,
          country: f.country,
          countryCode: f.countryCode,
          value: f.value,
          secondaryValue: f.secondaryValue ?? 0,
          share: f.share ?? -1,
          precision: f.precision,
          weight,
          selected: isSelected ? 1 : 0,
          offset: offsets.get(f.id) ?? [0, 0],
          hasPin: f.precision === "ip" || f.id === selectedId,
        },
      };
    }),
  };
}

function buildConnectors(map: MapLibreMap, data: ReturnType<typeof buildGeoJson>) {
  const features = data.features.flatMap(({ geometry, properties }) => {
    const [dx, dy] = properties.offset;
    if (!dx && !dy) return [];
    const [lng, lat] = geometry.coordinates;
    const anchor = map.project([lng, lat]);
    const tip = map.unproject([anchor.x + dx, anchor.y + dy]);
    return [{
      type: "Feature" as const,
      geometry: { type: "LineString" as const, coordinates: [[lng, lat], tip.toArray()] },
      properties: { selected: properties.selected },
    }];
  });
  return { type: "FeatureCollection" as const, features };
}

export function TrafficMapCanvas({
  features,
  mode,
  showHeatmap,
  selectedId,
  selectedCountryCode,
  focusTarget,
  onSelectFeature,
  onResetView,
}: TrafficMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const featuresByIdRef = useRef<Map<string, MapMarkerFeature>>(new Map());
  const onSelectRef = useRef(onSelectFeature);
  const showHeatmapRef = useRef(showHeatmap);
  const usedFallbackRef = useRef(false);
  const autoFittedRef = useRef(false);

  const [zoom, setZoom] = useState(4.6);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [hoveredFeature, setHoveredFeature] = useState<MapMarkerFeature | null>(null);

  onSelectRef.current = onSelectFeature;
  showHeatmapRef.current = showHeatmap;

  const geoJson = useMemo(
    () => buildGeoJson(features, selectedId, selectedCountryCode),
    [features, selectedId, selectedCountryCode]
  );
  const geoJsonRef = useRef(geoJson);
  geoJsonRef.current = geoJson;

  useEffect(() => {
    featuresByIdRef.current = new Map(features.map((item) => [item.id, item]));
  }, [features]);

  const selectedFeature = selectedId ? features.find((item) => item.id === selectedId) : undefined;
  const activeFeature = hoveredFeature ?? selectedFeature;

  useEffect(() => {
    if (!containerRef.current) return;
    if (!hasWebGLSupport()) {
      setMapError("Trình duyệt hiện tại không bật WebGL nên chưa thể hiển thị bản đồ tương tác.");
      return;
    }

    let disposed = false;
    usedFallbackRef.current = false;
    autoFittedRef.current = false;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: OPENFREEMAP_STYLE,
      center: [106.5, 16.0],
      zoom: 4.6,
      minZoom: 1.2,
      maxZoom: 13,
      attributionControl: false,
      renderWorldCopies: false,
    });
    mapRef.current = map;

    map.addControl(new AttributionControl({ compact: true }), "bottom-right");

    const mountTrafficLayers = () => {
      if (disposed) return;

      if (!map.getSource(SOURCE_ID)) {
        map.addSource(SOURCE_ID, {
          type: "geojson",
          data: geoJsonRef.current,
        });
      }

      if (!map.getLayer(HEATMAP_LAYER_ID)) {
        map.addLayer({
          id: HEATMAP_LAYER_ID,
          type: "heatmap",
          source: SOURCE_ID,
          layout: {
            visibility: showHeatmapRef.current ? "visible" : "none",
          },
          paint: {
            "heatmap-weight": ["interpolate", ["linear"], ["get", "weight"], 0, 0.25, 1, 1],
            "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 1, 0.85, 6, 1.5, 10, 2.0],
            "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 1, 24, 5, 38, 10, 56],
            "heatmap-opacity": 0.78,
            "heatmap-color": [
              "interpolate",
              ["linear"],
              ["heatmap-density"],
              0, "rgba(14, 165, 233, 0)",
              0.2, "rgba(2, 132, 199, 0.42)",
              0.45, "rgba(56, 189, 248, 0.68)",
              0.72, "rgba(52, 211, 153, 0.84)",
              1, "rgba(251, 191, 36, 0.95)",
            ],
          },
        });
      }

      if (!map.getLayer(HALO_LAYER_ID)) {
        map.addLayer({
          id: HALO_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          filter: ["!=", ["get", "precision"], "ip"],
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              1, 5,
              6, 8,
              10, 11,
            ],
            "circle-color": [
              "case",
              ["==", ["get", "selected"], 1],
              "#34d399",
              "#38bdf8",
            ],
            "circle-opacity": [
              "case",
              ["==", ["get", "selected"], 1],
              0.36,
              0.2,
            ],
            "circle-blur": 0.65,
          },
        });
      }

      if (!map.getLayer(BUBBLE_LAYER_ID)) {
        map.addLayer({
          id: BUBBLE_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          filter: ["!=", ["get", "precision"], "ip"],
          paint: {
            "circle-radius": ["case", ["==", ["get", "selected"], 1], 4, 3],
            "circle-color": [
              "case",
              ["==", ["get", "selected"], 1],
              "#34d399",
              "#38bdf8",
            ],
            "circle-opacity": 0.95,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": "#0f172a",
          },
        });
      }

      addLollipopPinImage(map, "traffic-ga4-pin-normal", "#38bdf8", "#0284c7", "#7dd3fc");
      addLollipopPinImage(map, "traffic-ga4-pin-active", "#6ee7b7", "#059669", "#34d399");
      if (!map.getLayer(GA4_PIN_LAYER_ID)) {
        map.addLayer({
          id: GA4_PIN_LAYER_ID,
          type: "symbol",
          source: SOURCE_ID,
          filter: ["!=", ["get", "precision"], "ip"],
          layout: {
            "icon-image": ["case", ["==", ["get", "selected"], 1], "traffic-ga4-pin-active", "traffic-ga4-pin-normal"],
            "icon-anchor": "bottom",
            "icon-size": [
              "case",
              ["==", ["get", "selected"], 1],
              1.18,
              ["interpolate", ["linear"], ["get", "weight"], 0.18, 0.72, 0.6, 0.95, 1, 1.18],
            ],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-rotation-alignment": "viewport",
            "icon-pitch-alignment": "viewport",
            "symbol-sort-key": ["+", ["*", ["get", "selected"], 10], ["get", "weight"]],
            "symbol-z-order": "source",
          },
        });
      }

      if (!map.getSource(CONNECTOR_ID)) {
        map.addSource(CONNECTOR_ID, { type: "geojson", data: buildConnectors(map, geoJsonRef.current) });
        map.addLayer({
          id: CONNECTOR_ID,
          source: CONNECTOR_ID,
          type: "line",
          paint: {
            "line-color": ["case", ["==", ["get", "selected"], 1], "#34d399", "#0891b2"],
            "line-width": ["case", ["==", ["get", "selected"], 1], 2, 1],
            "line-opacity": 0.65,
          },
        });
      }
      addPinImage(map, "traffic-ip-normal", "#22d3ee");
      addPinImage(map, "traffic-ip-active", "#34d399");
      if (!map.getLayer(IP_PIN_LAYER_ID)) {
        map.addLayer({
          id: IP_PIN_LAYER_ID,
          type: "symbol",
          source: SOURCE_ID,
          filter: ["==", ["get", "precision"], "ip"],
          layout: {
            "icon-image": ["case", ["==", ["get", "selected"], 1], "traffic-ip-active", "traffic-ip-normal"],
            "icon-anchor": "bottom",
            "icon-offset": ["get", "offset"],
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
            "icon-rotation-alignment": "viewport",
            "icon-pitch-alignment": "viewport",
            "symbol-sort-key": ["get", "selected"],
            "symbol-z-order": "source",
          },
        });
      }

      setMapReady(true);
      setMapError(null);
    };

    map.on("style.load", mountTrafficLayers);

    const updateConnectors = () => {
      const source = map.getSource<GeoJSONSource>(CONNECTOR_ID);
      if (source) source.setData(buildConnectors(map, geoJsonRef.current));
    };
    map.on("moveend", updateConnectors);
    map.on("zoom", updateConnectors);
    map.on("rotate", updateConnectors);
    map.on("pitch", updateConnectors);

    map.on("zoom", () => {
      if (!disposed) setZoom(map.getZoom());
    });

    map.on("mouseenter", INTERACTIVE_LAYERS, (event: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = "pointer";
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") {
        setHoveredFeature(featuresByIdRef.current.get(id) ?? null);
      }
    });

    map.on("mousemove", INTERACTIVE_LAYERS, (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") {
        setHoveredFeature(featuresByIdRef.current.get(id) ?? null);
      }
    });

    map.on("mouseleave", INTERACTIVE_LAYERS, () => {
      map.getCanvas().style.cursor = "";
      setHoveredFeature(null);
    });

    map.on("click", INTERACTIVE_LAYERS, (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") {
        const matched = featuresByIdRef.current.get(id);
        if (matched) onSelectRef.current(matched);
      }
    });

    map.on("error", (event) => {
      if (disposed || usedFallbackRef.current) return;
      const resourceUrl = (event.error as Error & { url?: string }).url;
      if (!map.isStyleLoaded() || resourceUrl?.startsWith("https://tiles.openfreemap.org/")) {
        usedFallbackRef.current = true;
        setMapReady(false);
        map.setStyle(OSM_RASTER_FALLBACK, { diff: false });
      }
    });

    return () => {
      disposed = true;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Cập nhật dữ liệu GeoJSON khi đổi kỳ, đổi chế độ hoặc chọn điểm
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
    if (source) {
      source.setData(geoJson);
    }
    map.getSource<GeoJSONSource>(CONNECTOR_ID)?.setData(buildConnectors(map, geoJson));

    // Tự căn khung nhìn ban đầu vào điểm lưu lượng lớn nhất khi dữ liệu tải lần đầu
    if (!autoFittedRef.current && features.length > 0) {
      autoFittedRef.current = true;
      const top = features[0];
      map.jumpTo({
        center: [top.lng, top.lat],
        zoom: top.countryCode === "VN" ? 4.9 : 3.2,
      });
      setZoom(map.getZoom());
    }
  }, [geoJson, mapReady, features]);

  // Bật/tắt lớp Heatmap tức thì
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer(HEATMAP_LAYER_ID)) return;
    map.setLayoutProperty(HEATMAP_LAYER_ID, "visibility", showHeatmap ? "visible" : "none");
  }, [showHeatmap, mapReady]);

  // FlyTo mượt khi người dùng bấm chọn quốc gia/thành phố/cụm IP
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusTarget) return;
    map.flyTo({
      center: [focusTarget.lng, focusTarget.lat],
      zoom: focusTarget.zoom,
      duration: 850,
      essential: true,
    });
  }, [focusTarget, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || mode !== "ga4" || !selectedFeature) return;

    const label = document.createElement("span");
    label.className =
      "pointer-events-none whitespace-nowrap rounded-full border border-emerald-400/70 bg-slate-950/95 px-2.5 py-1 text-xs font-semibold text-white shadow-lg backdrop-blur-md";
    label.textContent = selectedFeature.label;

    const marker = new Marker({ element: label, anchor: "bottom", offset: [0, -56] })
      .setLngLat([selectedFeature.lng, selectedFeature.lat])
      .addTo(map);

    return () => {
      marker.remove();
    };
  }, [mapReady, mode, selectedFeature]);

  const handleZoomStep = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: Math.max(1.2, Math.min(13, map.getZoom() + delta)), duration: 280 });
  };

  const handleWorldView = () => {
    const map = mapRef.current;
    if (!map) return;
    onResetView();
    map.flyTo({ center: [20, 18], zoom: 1.5, duration: 800, essential: true });
  };

  const handleFocusTop = () => {
    const map = mapRef.current;
    if (!map) return;
    onResetView();
    const top = features[0];
    map.flyTo({
      center: top ? [top.lng, top.lat] : [106.5, 16.0],
      zoom: top?.countryCode === "VN" ? 4.9 : 3.2,
      duration: 750,
      essential: true,
    });
  };

  if (mapError) {
    return (
      <div className="sub-block-3d flex h-[380px] sm:h-[430px] items-center justify-center rounded-xl p-6 text-center text-sm text-slate-400">
        {mapError}
      </div>
    );
  }

  return (
    <div className="relative h-[380px] sm:h-[430px] w-full overflow-hidden rounded-xl border border-sky-400/20 bg-[#070b14] shadow-inner">
      <div ref={containerRef} className="h-full w-full" aria-label="Bản đồ tương tác phân bổ truy cập" />

      {/* Cụm điều khiển góc trên bên phải */}
      <div
        role="group"
        aria-label="Điều khiển góc nhìn bản đồ"
        className="pointer-events-auto absolute right-3 top-3 z-10 flex items-center gap-1 rounded-xl border border-sky-400/25 bg-[#0A101E]/90 p-1 shadow-xl backdrop-blur-md"
      >
        <button
          type="button"
          aria-label="Thu nhỏ"
          onClick={() => handleZoomStep(-1)}
          className="cursor-pointer rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800/90 hover:text-white"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <output
          aria-live="polite"
          className="min-w-[3.2rem] text-center font-mono text-xs font-semibold tabular-nums text-sky-300"
        >
          {zoom.toFixed(1)}×
        </output>
        <button
          type="button"
          aria-label="Phóng to"
          onClick={() => handleZoomStep(1)}
          className="cursor-pointer rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800/90 hover:text-white"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-slate-800" />
        <button
          type="button"
          title="Quay về vùng trọng tâm"
          aria-label="Quay về vùng trọng tâm"
          onClick={handleFocusTop}
          className="cursor-pointer rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800/90 hover:text-sky-300"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          title="Xem toàn cầu"
          aria-label="Xem toàn cầu"
          onClick={handleWorldView}
          className="cursor-pointer rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-slate-800/90 hover:text-sky-300"
        >
          <Globe className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Thẻ thông tin cho điểm đang hover hoặc đang chọn */}
      {activeFeature && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[260px] rounded-xl border border-sky-400/30 bg-[#0A101E]/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
            <p className="truncate font-semibold text-white">{activeFeature.label}</p>
          </div>
          {activeFeature.country && activeFeature.country !== activeFeature.label && (
            <p className="mt-0.5 text-[11px] text-slate-400">{activeFeature.country}</p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
            <span className="font-semibold text-sky-300">
              {numberFmt.format(activeFeature.value)} {mode === "ga4" ? "phiên" : "lượt"}
            </span>
            {activeFeature.secondaryValue !== undefined && activeFeature.secondaryValue > 0 && (
              <span className="text-slate-300">
                {numberFmt.format(activeFeature.secondaryValue)} {mode === "ga4" ? "khách" : "IP"}
              </span>
            )}
            {activeFeature.share !== undefined && activeFeature.share >= 0 && (
              <span className="text-emerald-300">{percentFmt.format(activeFeature.share)}%</span>
            )}
          </div>
          {activeFeature.precision === "country" && (
            <p className="mt-1 text-[10px] text-slate-500">Định vị theo tâm quốc gia</p>
          )}
        </div>
      )}

      {/* Chú giải mật độ (Legend) góc dưới trái */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-sky-400/20 bg-[#0A101E]/90 px-2.5 py-1.5 text-[11px] text-slate-300 backdrop-blur-md">
        <Compass className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
        <span className="text-slate-400">Mật độ</span>
        <span className="h-2 w-16 rounded-full bg-gradient-to-r from-sky-700 via-sky-400 via-60% to-amber-400" />
        <span className="font-mono text-[10px] tabular-nums text-slate-400">
          {numberFmt.format(features.length)} điểm
        </span>
      </div>
    </div>
  );
}
