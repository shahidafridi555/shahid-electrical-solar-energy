import {
  KeepoutZone,
  LatLng,
  PanelLayoutRules,
  PlacedPanel,
  Point2D,
  RoofSection,
} from '../types/solar';

const EARTH_RADIUS_M = 6378137;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** Convert geographic coordinates to local tangent plane meters (x=East, y=North). */
export function latLngToLocal(pt: LatLng, origin: LatLng): Point2D {
  const latRad = origin.lat * DEG_TO_RAD;
  const x = (pt.lng - origin.lng) * DEG_TO_RAD * EARTH_RADIUS_M * Math.cos(latRad);
  const y = (pt.lat - origin.lat) * DEG_TO_RAD * EARTH_RADIUS_M;
  return {x, y};
}

/** Convert local tangent plane meters back to geographic coordinates. */
export function localToLatLng(pt: Point2D, origin: LatLng): LatLng {
  const latRad = origin.lat * DEG_TO_RAD;
  const lat = origin.lat + (pt.y / EARTH_RADIUS_M) * RAD_TO_DEG;
  const lng = origin.lng + (pt.x / (EARTH_RADIUS_M * Math.cos(latRad))) * RAD_TO_DEG;
  return {lat, lng};
}

/** Signed polygon area in m² (positive = CCW, negative = CW). */
export function signedArea(poly: Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function calculatePolygonAreaM2(points: LatLng[], origin?: LatLng): number {
  if (points.length < 3) return 0;
  const ref = origin ?? points[0];
  const local = points.map((p) => latLngToLocal(p, ref));
  return Math.abs(signedArea(local));
}

export function calculateDistanceM(a: LatLng, b: LatLng): number {
  const pa = latLngToLocal(a, a);
  const pb = latLngToLocal(b, a);
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}

export function polygonPerimeterM(points: LatLng[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    total += calculateDistanceM(points[i], points[(i + 1) % points.length]);
  }
  return total;
}

export function polygonCentroid(points: LatLng[]): LatLng {
  if (points.length === 0) return {lat: 0, lng: 0};
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng = points.reduce((s, p) => s + p.lng, 0) / points.length;
  return {lat, lng};
}

/** Point-in-polygon ray casting in 2D metric space. */
export function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Minimum distance from point P to segment AB. */
export function distancePointToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function distancePointToPolygonEdges(p: Point2D, poly: Point2D[]): number {
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const d = distancePointToSegment(p, poly[i], poly[(i + 1) % poly.length]);
    if (d < minD) minD = d;
  }
  return minD;
}

/** Check if two line segments (a-b) and (c-d) properly intersect. */
function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const cross = (p: Point2D, q: Point2D, r: Point2D) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return false;
}

/** Rotate point around origin by angleRad (CCW). */
function rotatePoint(p: Point2D, angleRad: number): Point2D {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {x: p.x * c - p.y * s, y: p.x * s + p.y * c};
}

/**
 * Compute the 4 geographic corner coordinates of a placed solar panel.
 * rotationDeg follows azimuth convention:
 * - 180° (South-facing in Northern Hemisphere): row runs East-West, panel tilts toward South.
 * - 0° (North-facing in Southern Hemisphere): row runs East-West, panel tilts toward North.
 * - 90° (East-facing): row runs North-South.
 */
export function getPanelCornersLocal(
  center: Point2D,
  widthM: number,
  heightM: number,
  rotationDeg: number
): Point2D[] {
  const hw = widthM / 2;
  const hh = heightM / 2;
  // Convert azimuth (clockwise from North, south=180 -> 0 rotation) to math CCW angle
  const angleRad = ((180 - rotationDeg) * DEG_TO_RAD);
  const localCorners: Point2D[] = [
    {x: -hw, y: -hh},
    {x: hw, y: -hh},
    {x: hw, y: hh},
    {x: -hw, y: hh},
  ];
  return localCorners.map((c) => {
    const r = rotatePoint(c, angleRad);
    return {x: center.x + r.x, y: center.y + r.y};
  });
}

export function getPanelCornersLatLng(panel: PlacedPanel, origin: LatLng): LatLng[] {
  const centerLocal = latLngToLocal(panel.center, origin);
  return getPanelCornersLocal(centerLocal, panel.widthM, panel.heightM, panel.rotationDeg).map(
    (p) => localToLatLng(p, origin)
  );
}

/** Compute effective panel footprint dimensions in meters accounting for orientation and tilt. */
export function getPanelFootprintM(
  panelWidthMm: number,
  panelHeightMm: number,
  orientation: 'landscape' | 'portrait',
  tiltDeg: number
): {widthM: number; heightM: number; rawLengthM: number; riseM: number} {
  const shortM = Math.min(panelWidthMm, panelHeightMm) / 1000;
  const longM = Math.max(panelWidthMm, panelHeightMm) / 1000;
  const cosTilt = Math.cos(Math.max(0, Math.min(60, tiltDeg)) * DEG_TO_RAD);
  const sinTilt = Math.sin(Math.max(0, Math.min(60, tiltDeg)) * DEG_TO_RAD);

  if (orientation === 'landscape') {
    return {
      widthM: longM,
      heightM: Math.max(0.3, shortM * cosTilt),
      rawLengthM: shortM,
      riseM: shortM * sinTilt,
    };
  }
  return {
    widthM: shortM,
    heightM: Math.max(0.3, longM * cosTilt),
    rawLengthM: longM,
    riseM: longM * sinTilt,
  };
}

/** Ground Coverage Ratio (GCR) and Span/Rise ratio from mechanical layout rules. */
export function calculateGcrAndSpanRise(
  panelWidthMm: number,
  panelHeightMm: number,
  rules: PanelLayoutRules
): {gcr: number; spanRise: number} {
  const fp = getPanelFootprintM(panelWidthMm, panelHeightMm, rules.orientation, rules.tiltDeg);
  const pitch = fp.heightM + rules.rowSpacingM;
  const gcr = pitch > 0 ? fp.rawLengthM / pitch : 0;
  const spanRise = fp.riseM > 0.01 ? rules.rowSpacingM / fp.riseM : 0;
  return {
    gcr: Math.min(1, Math.max(0, gcr)),
    spanRise,
  };
}

/** Strict containment test: all 4 panel corners + center + edge midpoints inside roof minus setback, outside keepouts. */
function isPanelInsideRoofValid(
  corners: Point2D[],
  center: Point2D,
  roofLocal: Point2D[],
  setbackM: number,
  keepoutsLocal: {poly: Point2D[]; setbackM: number}[]
): boolean {
  // Check center & all 4 corners strictly inside roof polygon
  if (!pointInPolygon(center, roofLocal)) return false;
  for (const c of corners) {
    if (!pointInPolygon(c, roofLocal)) return false;
    if (setbackM > 0 && distancePointToPolygonEdges(c, roofLocal) < setbackM - 0.01) return false;
  }
  // Also ensure no edge midpoint violates setback or falls outside concave roofs
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
    if (!pointInPolygon(mid, roofLocal)) return false;
    if (setbackM > 0 && distancePointToPolygonEdges(mid, roofLocal) < setbackM - 0.01) return false;
    // Check panel edges don't cross roof perimeter (concave corner protection)
    for (let j = 0; j < roofLocal.length; j++) {
      if (segmentsIntersect(a, b, roofLocal[j], roofLocal[(j + 1) % roofLocal.length])) {
        return false;
      }
    }
  }

  // Keepout collision & setback check
  for (const ko of keepoutsLocal) {
    if (ko.poly.length < 3) continue;
    if (pointInPolygon(center, ko.poly)) return false;
    for (const c of corners) {
      if (pointInPolygon(c, ko.poly)) return false;
      if (ko.setbackM > 0 && distancePointToPolygonEdges(c, ko.poly) < ko.setbackM) return false;
    }
    // Check if any keepout vertex lies inside the panel rectangle
    for (const kv of ko.poly) {
      if (pointInPolygon(kv, corners)) return false;
    }
    // Check edge intersections between panel and keepout
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      for (let j = 0; j < ko.poly.length; j++) {
        if (segmentsIntersect(a, b, ko.poly[j], ko.poly[(j + 1) % ko.poly.length])) {
          return false;
        }
      }
    }
  }

  return true;
}

/**
 * Compute an approximate inset polygon (for visual setback line display on map).
 * Uses perpendicular edge inward shift and adjacent line intersection.
 */
export function computeInsetPolygon(points: LatLng[], insetM: number, origin: LatLng): LatLng[] {
  if (points.length < 3 || insetM <= 0) return points;
  const poly = points.map((p) => latLngToLocal(p, origin));
  const area = signedArea(poly);
  const isCCW = area > 0;
  const n = poly.length;

  const offsetLines: {p: Point2D; d: Point2D}[] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    // Inward unit normal
    const nx = isCCW ? -dy / len : dy / len;
    const ny = isCCW ? dx / len : -dx / len;
    offsetLines.push({
      p: {x: a.x + nx * insetM, y: a.y + ny * insetM},
      d: {x: dx / len, y: dy / len},
    });
  }

  if (offsetLines.length < 3) return [];
  const result: Point2D[] = [];
  for (let i = 0; i < offsetLines.length; i++) {
    const l1 = offsetLines[(i - 1 + offsetLines.length) % offsetLines.length];
    const l2 = offsetLines[i];
    const denom = l1.d.x * l2.d.y - l1.d.y * l2.d.x;
    if (Math.abs(denom) < 1e-4) {
      result.push(l2.p);
      continue;
    }
    const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / denom;
    result.push({x: l1.p.x + t * l1.d.x, y: l1.p.y + t * l1.d.y});
  }

  // Reject degenerate self-inverted inset polygons
  const insetArea = signedArea(result);
  if (Math.sign(insetArea) !== Math.sign(area) || Math.abs(insetArea) < 1) {
    return [];
  }
  return result.map((p) => localToLatLng(p, origin));
}

/** Generate maximum valid solar panels inside a roof polygon respecting azimuth, tilt, spacing, setback, and keepouts. */
export function autoFillRoofPanels(
  roof: RoofSection,
  keepouts: KeepoutZone[],
  panelSpec: {id: string; widthMm: number; heightMm: number; wattageW: number},
  origin: LatLng,
  groupId: string
): PlacedPanel[] {
  if (roof.points.length < 3) return [];
  const rules = roof.rules;
  const effWidthMm = rules.customWidthMm ?? panelSpec.widthMm;
  const effHeightMm = rules.customHeightMm ?? panelSpec.heightMm;
  const effWattageW = rules.customWattageW ?? panelSpec.wattageW;

  const fp = getPanelFootprintM(effWidthMm, effHeightMm, rules.orientation, rules.tiltDeg);
  const roofLocal = roof.points.map((p) => latLngToLocal(p, origin));
  const keepoutsLocal = keepouts
    .filter((k) => k.points.length >= 3)
    .map((k) => ({
      poly: k.points.map((p) => latLngToLocal(p, origin)),
      setbackM: k.setbackM,
    }));

  // Rotate roof into panel-aligned grid frame where rows are horizontal
  const gridAngleRad = ((180 - rules.azimuthDeg) * DEG_TO_RAD);
  const invAngleRad = -gridAngleRad;
  const roofGrid = roofLocal.map((p) => rotatePoint(p, invAngleRad));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of roofGrid) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const colStep = fp.widthM + Math.max(0, rules.moduleSpacingM);
  const rowStep = fp.heightM + Math.max(0.05, rules.rowSpacingM);
  const panels: PlacedPanel[] = [];

  if (colStep <= 0.1 || rowStep <= 0.1) return [];

  // For each horizontal row inside the bounding box, test candidate column positions
  // aligned according to left / center / right rules.
  const spanX = maxX - minX;
  const maxCols = Math.ceil(spanX / colStep) + 1;
  let xStartOffset = minX + fp.widthM / 2;
  if (rules.alignment === 'center') {
    const totalGridW = maxCols * colStep - rules.moduleSpacingM;
    xStartOffset = (minX + maxX) / 2 - totalGridW / 2 + fp.widthM / 2;
  } else if (rules.alignment === 'right') {
    xStartOffset = maxX - fp.widthM / 2 - (maxCols - 1) * colStep;
  }

  let idx = 0;
  for (let y = minY + fp.heightM / 2; y <= maxY - fp.heightM / 2 + 0.01; y += rowStep) {
    for (let x = xStartOffset; x <= maxX - fp.widthM / 2 + 0.01; x += colStep) {
      if (x < minX + fp.widthM / 2 - 0.01) continue;
      const centerLocal = rotatePoint({x, y}, gridAngleRad);
      const corners = getPanelCornersLocal(centerLocal, fp.widthM, fp.heightM, rules.azimuthDeg);

      if (isPanelInsideRoofValid(corners, centerLocal, roofLocal, rules.setbackM, keepoutsLocal)) {
        idx++;
        panels.push({
          id: `${roof.id}-p-${idx}-${Date.now().toString(36).slice(-3)}`,
          roofId: roof.id,
          groupId,
          center: localToLatLng(centerLocal, origin),
          widthM: fp.widthM,
          heightM: fp.heightM,
          rotationDeg: rules.azimuthDeg,
          wattageW: effWattageW,
          panelId: panelSpec.id,
          orientation: rules.orientation,
          isManual: false,
        });
      }
    }
  }

  return panels;
}

/** Build a rectangular roof polygon with exact metric width & length centered at origin. */
export function buildRectangleRoof(
  center: LatLng,
  widthM: number,
  lengthM: number,
  azimuthDeg: number = 180
): LatLng[] {
  const hw = widthM / 2;
  const hl = lengthM / 2;
  const angleRad = ((180 - azimuthDeg) * DEG_TO_RAD);
  const localPts: Point2D[] = [
    {x: -hw, y: hl},
    {x: hw, y: hl},
    {x: hw, y: -hl},
    {x: -hw, y: -hl},
  ];
  return localPts.map((p) => localToLatLng(rotatePoint(p, angleRad), center));
}

/** Compute edge midpoint + length label info for map display. */
export function getPolygonEdgeLabels(points: LatLng[], origin: LatLng): {
  midpoint: LatLng;
  lengthM: number;
}[] {
  if (points.length < 2) return [];
  const res: {midpoint: LatLng; lengthM: number}[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const len = calculateDistanceM(a, b);
    const pa = latLngToLocal(a, origin);
    const pb = latLngToLocal(b, origin);
    const mid = localToLatLng({x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2}, origin);
    res.push({midpoint: mid, lengthM: len});
  }
  return res;
}
