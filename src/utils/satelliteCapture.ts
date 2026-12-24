import {LatLng, SolarProject} from '../types/solar';
import {
  computeInsetPolygon,
  getPanelCornersLatLng,
  getPolygonEdgeLabels,
} from './solarGeo';

export type MapBasemapMode = 'satellite' | 'hybrid' | 'street';

export interface MapCaptureOptions {
  center?: LatLng;
  zoom?: number;
  basemap?: MapBasemapMode;
}

export interface SatelliteCaptureResult {
  ok: boolean;
  partial: boolean;
  dataUrl: string | null;
  attribution: string;
  basemap: MapBasemapMode;
  zoomUsed: number;
  loadedTiles: number;
  totalTiles: number;
  warning?: string;
}

const TILE_SIZE = 256;
const MAX_NATIVE_ZOOM = 19;

/** Web Mercator projection: lat/lng -> global pixel coordinates at given zoom. */
function latLngToWorldPx(pt: LatLng, zoom: number): {x: number; y: number} {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const sinLat = Math.sin((Math.max(-85.0511, Math.min(85.0511, pt.lat)) * Math.PI) / 180);
  const x = ((pt.lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return {x, y};
}

function getTileUrl(basemap: MapBasemapMode, z: number, x: number, y: number): string {
  if (basemap === 'street') {
    return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

function getHybridLabelUrl(z: number, x: number, y: number): string {
  return `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/${z}/${y}/${x}`;
}

function getAttribution(basemap: MapBasemapMode): string {
  if (basemap === 'street') return '© OpenStreetMap contributors';
  return 'Imagery © Esri, Maxar, Earthstar Geographics';
}

function loadCorsImage(url: string, timeoutMs: number = 9000): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        img.src = '';
        reject(new Error('Tile load timeout'));
      }
    }, timeoutMs);
    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        reject(new Error('Tile load failed'));
      }
    };
    img.src = url;
  });
}

/** Pick optimal zoom level fitting all project roofs & panels inside width x height canvas. */
function computeBestFitZoom(
  points: LatLng[],
  canvasW: number,
  canvasH: number,
  preferredZoom?: number
): number {
  if (points.length === 0) {
    return Math.min(MAX_NATIVE_ZOOM, Math.max(15, Math.round(preferredZoom ?? 18)));
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const targetW = canvasW * 0.72;
  const targetH = canvasH * 0.72;

  for (let z = MAX_NATIVE_ZOOM; z >= 13; z--) {
    const nw = latLngToWorldPx({lat: maxLat, lng: minLng}, z);
    const se = latLngToWorldPx({lat: minLat, lng: maxLng}, z);
    const spanX = Math.abs(se.x - nw.x);
    const spanY = Math.abs(se.y - nw.y);
    if (spanX <= targetW && spanY <= targetH) {
      // If user explicitly zoomed further out to show surrounding context, respect slightly lower zoom (up to 2 levels)
      if (typeof preferredZoom === 'number' && preferredZoom < z && preferredZoom >= z - 2) {
        return Math.max(13, Math.round(preferredZoom));
      }
      return z;
    }
  }
  return 16;
}

/**
 * Capture an authentic CORS-safe aerial satellite map image with the project's
 * roof boundaries, setbacks, keepout zones, solar panel arrays, north arrow,
 * metric scale bar, and required map attribution overlaid accurately.
 */
export async function captureSatelliteRoofImage(
  project: SolarProject,
  options?: MapCaptureOptions
): Promise<SatelliteCaptureResult> {
  const width = 1200;
  const height = 660;
  const basemap: MapBasemapMode = options?.basemap ?? 'satellite';
  const attribution = getAttribution(basemap);

  // Collect all roof & panel coordinates to auto-frame the building cleanly
  const allPoints: LatLng[] = [];
  for (const r of project.roofs) {
    if (!r.visible) continue;
    for (const p of r.points) allPoints.push(p);
  }
  for (const pn of project.panels) {
    const corners = getPanelCornersLatLng(pn, project.center);
    for (const c of corners) allPoints.push(c);
  }

  const zoomUsed = computeBestFitZoom(allPoints, width, height, options?.zoom);

  // Center on roof bounding box (or live map center if no geometry exists)
  let centerPt: LatLng = options?.center ?? project.center;
  if (allPoints.length > 0) {
    const minLat = Math.min(...allPoints.map((p) => p.lat));
    const maxLat = Math.max(...allPoints.map((p) => p.lat));
    const minLng = Math.min(...allPoints.map((p) => p.lng));
    const maxLng = Math.max(...allPoints.map((p) => p.lng));
    centerPt = {lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2};
  }

  const centerWorld = latLngToWorldPx(centerPt, zoomUsed);
  const topLeftWorldX = centerWorld.x - width / 2;
  const topLeftWorldY = centerWorld.y - height / 2;

  const maxTileIdx = Math.pow(2, zoomUsed) - 1;
  const minTx = Math.max(0, Math.floor(topLeftWorldX / TILE_SIZE));
  const maxTx = Math.min(maxTileIdx, Math.floor((topLeftWorldX + width) / TILE_SIZE));
  const minTy = Math.max(0, Math.floor(topLeftWorldY / TILE_SIZE));
  const maxTy = Math.min(maxTileIdx, Math.floor((topLeftWorldY + height) / TILE_SIZE));

  const tileCoords: {tx: number; ty: number}[] = [];
  for (let tx = minTx; tx <= maxTx; tx++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      tileCoords.push({tx, ty});
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      ok: false,
      partial: false,
      dataUrl: null,
      attribution,
      basemap,
      zoomUsed,
      loadedTiles: 0,
      totalTiles: tileCoords.length,
      warning: 'Could not initialize canvas for satellite capture.',
    };
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  // Fetch base imagery tiles concurrently with CORS
  const tileResults = await Promise.allSettled(
    tileCoords.map(async ({tx, ty}) => {
      const img = await loadCorsImage(getTileUrl(basemap, zoomUsed, tx, ty));
      return {tx, ty, img};
    })
  );

  let loadedTiles = 0;
  for (const res of tileResults) {
    if (res.status === 'fulfilled') {
      const {tx, ty, img} = res.value;
      const dx = Math.round(tx * TILE_SIZE - topLeftWorldX);
      const dy = Math.round(ty * TILE_SIZE - topLeftWorldY);
      ctx.drawImage(img, dx, dy, TILE_SIZE, TILE_SIZE);
      loadedTiles++;
    }
  }

  if (loadedTiles === 0) {
    return {
      ok: false,
      partial: false,
      dataUrl: null,
      attribution,
      basemap,
      zoomUsed,
      loadedTiles: 0,
      totalTiles: tileCoords.length,
      warning:
        'Satellite map tiles could not be loaded (offline, blocked network, or CORS restriction). The PDF includes a clear notice and the full Technical Roof Layout schematic instead.',
    };
  }

  // Optional hybrid labels/boundaries overlay
  if (basemap === 'hybrid') {
    const labelResults = await Promise.allSettled(
      tileCoords.map(async ({tx, ty}) => {
        const img = await loadCorsImage(getHybridLabelUrl(zoomUsed, tx, ty), 5000);
        return {tx, ty, img};
      })
    );
    ctx.save();
    ctx.globalAlpha = 0.88;
    for (const res of labelResults) {
      if (res.status === 'fulfilled') {
        const {tx, ty, img} = res.value;
        ctx.drawImage(
          img,
          Math.round(tx * TILE_SIZE - topLeftWorldX),
          Math.round(ty * TILE_SIZE - topLeftWorldY),
          TILE_SIZE,
          TILE_SIZE
        );
      }
    }
    ctx.restore();
  }

  // Helper: lat/lng -> canvas px
  const toPx = (pt: LatLng) => {
    const w = latLngToWorldPx(pt, zoomUsed);
    return {x: w.x - topLeftWorldX, y: w.y - topLeftWorldY};
  };

  // Subtle dark vignette for crisp vector legibility over bright roofs
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  // Draw roof boundaries + dashed setbacks
  for (const r of project.roofs) {
    if (!r.visible || r.points.length < 3) continue;
    ctx.beginPath();
    r.points.forEach((p, idx) => {
      const cp = toPx(p);
      if (idx === 0) ctx.moveTo(cp.x, cp.y);
      else ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    if (r.rules.setbackM > 0) {
      const inset = computeInsetPolygon(r.points, r.rules.setbackM, project.center);
      if (inset.length >= 3) {
        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        inset.forEach((p, idx) => {
          const cp = toPx(p);
          if (idx === 0) ctx.moveTo(cp.x, cp.y);
          else ctx.lineTo(cp.x, cp.y);
        });
        ctx.closePath();
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Draw keepout zones
  for (const k of project.keepouts) {
    if (k.points.length < 3) continue;
    ctx.beginPath();
    k.points.forEach((p, idx) => {
      const cp = toPx(p);
      if (idx === 0) ctx.moveTo(cp.x, cp.y);
      else ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(249, 115, 22, 0.52)';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // Draw solar panels
  const grpColorMap = new Map(project.panelGroups.map((g) => [g.id, g.color]));
  for (const pn of project.panels) {
    const corners = getPanelCornersLatLng(pn, project.center);
    ctx.beginPath();
    corners.forEach((c, idx) => {
      const cp = toPx(c);
      if (idx === 0) ctx.moveTo(cp.x, cp.y);
      else ctx.lineTo(cp.x, cp.y);
    });
    ctx.closePath();
    ctx.fillStyle = grpColorMap.get(pn.groupId) ?? '#1d4ed8';
    ctx.globalAlpha = 0.88;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  // Roof edge length labels on top
  ctx.font = '600 12px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const r of project.roofs) {
    if (!r.visible || r.points.length < 3) continue;
    const edges = getPolygonEdgeLabels(r.points, project.center);
    for (const edge of edges) {
      if (edge.lengthM < 3) continue;
      const cp = toPx(edge.midpoint);
      const text = `${edge.lengthM.toFixed(1)} m`;
      const tw = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.fillRect(cp.x - tw / 2, cp.y - 9, tw, 18);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cp.x - tw / 2, cp.y - 9, tw, 18);
      ctx.fillStyle = '#fef3c7';
      ctx.fillText(text, cp.x, cp.y);
    }
  }

  // Keepout labels
  ctx.font = '600 11px sans-serif';
  for (const k of project.keepouts) {
    if (k.points.length < 3) continue;
    const avgLat = k.points.reduce((s, p) => s + p.lat, 0) / k.points.length;
    const avgLng = k.points.reduce((s, p) => s + p.lng, 0) / k.points.length;
    const cp = toPx({lat: avgLat, lng: avgLng});
    const tw = ctx.measureText(k.name).width + 10;
    ctx.fillStyle = 'rgba(194, 65, 12, 0.92)';
    ctx.fillRect(cp.x - tw / 2, cp.y - 8.5, tw, 17);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(k.name, cp.x, cp.y);
  }

  // North Arrow (top-right)
  const nx = width - 48;
  const ny = 48;
  ctx.beginPath();
  ctx.arc(nx, ny, 24, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(nx, ny - 15);
  ctx.lineTo(nx + 6, ny + 6);
  ctx.lineTo(nx, ny + 1);
  ctx.lineTo(nx - 6, ny + 6);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', nx, ny + 17);

  // Metric Scale Bar (bottom-left)
  const metersPerPx =
    (156543.03392 * Math.cos((centerPt.lat * Math.PI) / 180)) / Math.pow(2, zoomUsed);
  const niceSteps = [2, 5, 10, 20, 25, 50, 100, 200];
  const barMeters =
    niceSteps.find((m) => m / metersPerPx >= 75 && m / metersPerPx <= 190) ?? 20;
  const barPx = barMeters / metersPerPx;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(16, height - 48, Math.max(100, barPx + 24), 32);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(28, height - 26);
  ctx.lineTo(28 + barPx, height - 26);
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${barMeters} m`, 28, height - 37);

  // Attribution Pill (bottom-right, mandatory for Esri/OSM)
  const attrText = `${attribution}  ·  Zoom ${zoomUsed}  ·  ${project.center.lat.toFixed(5)}°, ${project.center.lng.toFixed(5)}°`;
  ctx.font = '500 11px sans-serif';
  const attrW = ctx.measureText(attrText).width + 18;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(width - attrW - 12, height - 32, attrW, 20);
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(attrText, width - 21, height - 22);

  // Export JPEG data URL (catches any unexpected CORS taint cleanly)
  try {
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const partial = loadedTiles < tileCoords.length;
    const warning = partial
      ? `Partial satellite capture (${loadedTiles} of ${tileCoords.length} tiles loaded). Technical CAD layout is included in full.`
      : undefined;
    return {
      ok: true,
      partial,
      dataUrl,
      attribution,
      basemap,
      zoomUsed,
      loadedTiles,
      totalTiles: tileCoords.length,
      warning,
    };
  } catch {
    return {
      ok: false,
      partial: false,
      dataUrl: null,
      attribution,
      basemap,
      zoomUsed,
      loadedTiles,
      totalTiles: tileCoords.length,
      warning:
        'Browser security policy prevented exporting cross-origin satellite tiles to the PDF. The Technical Roof Layout schematic is included in full.',
    };
  }
}
