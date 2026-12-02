import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface TrackingMapProps {
  store: { name: string; lat: number; lng: number };
  destination: { lat: number; lng: number; isDemoFallback?: boolean };
  route: [number, number][];
  progressPct: number;
  etaMins: number;
  remainingKm: number;
  partnerName: string;
}

export function interpolateRoute(
  route: [number, number][],
  progressPct: number
): { position: [number, number]; remainingRoute: [number, number][] } {
  if (!route || route.length === 0) {
    return { position: [12.9352, 77.6245], remainingRoute: [] };
  }
  if (route.length === 1 || progressPct <= 0) {
    return { position: route[0], remainingRoute: route };
  }
  if (progressPct >= 100) {
    return { position: route[route.length - 1], remainingRoute: [route[route.length - 1]] };
  }

  const totalSegments = route.length - 1;
  const scaled = (progressPct / 100) * totalSegments;
  const idx = Math.min(totalSegments - 1, Math.floor(scaled));
  const frac = scaled - idx;

  const [lat1, lng1] = route[idx];
  const [lat2, lng2] = route[idx + 1];
  const pos: [number, number] = [lat1 + (lat2 - lat1) * frac, lng1 + (lng2 - lng1) * frac];

  return {
    position: pos,
    remainingRoute: [pos, ...route.slice(idx + 1)],
  };
}

export const TrackingMap: React.FC<TrackingMapProps> = ({
  store,
  destination,
  route,
  progressPct,
  etaMins,
  remainingKm,
  partnerName,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const scooterMarkerRef = useRef<L.Marker | null>(null);
  const remainingPolyRef = useRef<L.Polyline | null>(null);

  const [useFallbackMap, setUseFallbackMap] = useState(false);

  const { position, remainingRoute } = useMemo(
    () => interpolateRoute(route, progressPct),
    [route, progressPct]
  );

  useEffect(() => {
    if (useFallbackMap || !containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: position,
      zoom: 14,
      zoomControl: true,
    });

    let tileErrors = 0;
    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });
    tiles.on('tileerror', () => {
      tileErrors += 1;
      if (tileErrors >= 4) {
        setUseFallbackMap(true);
      }
    });
    tiles.addTo(map);

    const storeIcon = L.divIcon({
      className: 'dk-leaflet-pin',
      html: `<div style="background:#5e9400;color:#fff;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);white-space:nowrap;">Store</div>`,
      iconSize: [52, 26],
      iconAnchor: [26, 13],
    });

    const destIcon = L.divIcon({
      className: 'dk-leaflet-pin',
      html: `<div style="background:#f47b1e;color:#fff;padding:4px 8px;border-radius:999px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);white-space:nowrap;">You</div>`,
      iconSize: [42, 26],
      iconAnchor: [21, 13],
    });

    const scooterIcon = L.divIcon({
      className: 'dk-leaflet-pin',
      html: `<div style="background:#111827;color:#fff;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2.5px solid #5e9400;box-shadow:0 3px 10px rgba(0,0,0,.35);font-size:16px;" title="${partnerName} (Scooter)">🛵</div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });

    L.marker([store.lat, store.lng], { icon: storeIcon })
      .addTo(map)
      .bindPopup(`<strong>${store.name}</strong><br/>Dispatch Hub`);

    L.marker([destination.lat, destination.lng], { icon: destIcon })
      .addTo(map)
      .bindPopup('<strong>Your Delivery Location</strong>');

    if (route.length > 1) {
      L.polyline(route, {
        color: '#9ca3af',
        weight: 4,
        dashArray: '6, 8',
        opacity: 0.7,
      }).addTo(map);
    }

    const remPoly = L.polyline(remainingRoute, {
      color: '#5e9400',
      weight: 5,
      opacity: 0.95,
    }).addTo(map);

    const scooter = L.marker(position, { icon: scooterIcon, zIndexOffset: 500 })
      .addTo(map)
      .bindPopup(`<strong>${partnerName}</strong><br/>Simulated Location`);

    const bounds = L.latLngBounds([
      [store.lat, store.lng],
      [destination.lat, destination.lng],
      ...route,
    ]);
    map.fitBounds(bounds.pad(0.2));

    mapRef.current = map;
    scooterMarkerRef.current = scooter;
    remainingPolyRef.current = remPoly;

    return () => {
      map.remove();
      mapRef.current = null;
      scooterMarkerRef.current = null;
      remainingPolyRef.current = null;
    };
  }, [useFallbackMap, store.lat, store.lng, destination.lat, destination.lng]);

  useEffect(() => {
    if (useFallbackMap || !scooterMarkerRef.current || !remainingPolyRef.current) return;
    scooterMarkerRef.current.setLatLng(position);
    remainingPolyRef.current.setLatLngs(remainingRoute);
  }, [position, remainingRoute, useFallbackMap]);

  // Normalize coordinates for SVG schematic fallback
  const svgPoints = useMemo(() => {
    const all = [[store.lat, store.lng], [destination.lat, destination.lng], ...route];
    const lats = all.map((p) => p[0]);
    const lngs = all.map((p) => p[1]);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const spanLat = Math.max(0.002, maxLat - minLat);
    const spanLng = Math.max(0.002, maxLng - minLng);

    const toXY = ([lat, lng]: [number, number]) => {
      const x = 40 + ((lng - minLng) / spanLng) * 520;
      const y = 240 - ((lat - minLat) / spanLat) * 180;
      return [Number(x.toFixed(1)), Number(y.toFixed(1))] as [number, number];
    };

    return {
      storeXY: toXY([store.lat, store.lng]),
      destXY: toXY([destination.lat, destination.lng]),
      scooterXY: toXY(position),
      routePts: route.map(toXY).map((p) => p.join(',')).join(' '),
      remPts: remainingRoute.map(toXY).map((p) => p.join(',')).join(' '),
    };
  }, [store, destination, route, position, remainingRoute]);

  return (
    <div className="dk-track-map-card">
      <div className="dk-track-map-bar">
        <span className="dk-demo-pill">LIVE ORDER TRACKING</span>
        <div className="dk-track-map-stats">
          <span>{progressPct >= 100 ? 'Arrived' : `ETA: ~${etaMins} mins`}</span>
          <span>•</span>
          <span>{remainingKm.toFixed(1)} km left</span>
          <button
            type="button"
            className="dk-map-toggle-btn"
            onClick={() => setUseFallbackMap((v) => !v)}
          >
            {useFallbackMap ? 'Live Map' : 'Schematic View'}
          </button>
        </div>
      </div>

      {useFallbackMap ? (
        <div className="dk-schematic-map" role="img" aria-label="Simulated delivery route map">
          <svg viewBox="0 0 600 280" width="100%" height="100%">
            <rect width="600" height="280" fill="#f8fafc" />
            <polyline
              points={svgPoints.routePts}
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="6"
              strokeDasharray="8 8"
            />
            <polyline
              points={svgPoints.remPts}
              fill="none"
              stroke="#5e9400"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <circle cx={svgPoints.storeXY[0]} cy={svgPoints.storeXY[1]} r="11" fill="#5e9400" />
            <text x={svgPoints.storeXY[0]} y={svgPoints.storeXY[1] - 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1f2937">
              {store.name}
            </text>
            <circle cx={svgPoints.destXY[0]} cy={svgPoints.destXY[1]} r="11" fill="#f47b1e" />
            <text x={svgPoints.destXY[0]} y={svgPoints.destXY[1] + 24} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1f2937">
              Delivery Address
            </text>
            <circle cx={svgPoints.scooterXY[0]} cy={svgPoints.scooterXY[1]} r="13" fill="#111827" stroke="#5e9400" strokeWidth="3" />
            <text x={svgPoints.scooterXY[0]} y={svgPoints.scooterXY[1] + 4} textAnchor="middle" fontSize="12" fill="#fff">
              🛵
            </text>
          </svg>
        </div>
      ) : (
        <div ref={containerRef} className="dk-track-leaflet" />
      )}

      <div className="dk-map-legend">
        <span><i style={{ background: '#5e9400' }} /> Store Dispatch</span>
        <span><i style={{ background: '#111827' }} /> {partnerName} (Scooter)</span>
        <span><i style={{ background: '#f47b1e' }} /> Your Location</span>
        <span><i style={{ background: '#5e9400', height: 3, width: 16, borderRadius: 2 }} /> Remaining Route</span>
      </div>
    </div>
  );
};

