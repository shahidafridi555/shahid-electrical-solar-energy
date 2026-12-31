import {LatLng} from '../types/solar';

export type LocationAccuracy =
  | 'coordinates'
  | 'exact_address'
  | 'building'
  | 'landmark'
  | 'street'
  | 'block_area'
  | 'city_region';

export type GeocodingProvider = 'coordinates' | 'map_url' | 'photon' | 'nominatim';

export interface GeocodingSuggestion {
  id: string;
  title: string;
  subtitle: string;
  displayAddress: string;
  shortLabel: string;
  lat: number;
  lng: number;
  provider: GeocodingProvider;
  accuracy: LocationAccuracy;
  accuracyLabel: string;
  recommendedZoom: number;
  isApproximate: boolean;
  approximateNote?: string;
  score: number;
  countryCode?: string;
  city?: string;
}

export interface GeocodingResponse {
  results: GeocodingSuggestion[];
  providersUsed: GeocodingProvider[];
  usedFallback: boolean;
  pakistanBiased: boolean;
  error?: string;
  notice?: string;
}

export interface SearchLocationOptions {
  mode?: 'autocomplete' | 'submit';
  biasCenter?: LatLng;
  limit?: number;
  signal?: AbortSignal;
  /** Testing/diagnostic overrides */
  disablePhoton?: boolean;
  disableNominatim?: boolean;
}

interface PakistanCityInfo {
  name: string;
  aliases: string[];
  center: LatLng;
}

const PAKISTAN_CITIES: PakistanCityInfo[] = [
  {name: 'Karachi', aliases: ['karachi', 'khi', 'clifton', 'dha karachi', 'korangi', 'landhi', 'malir', 'shahrah-e-faisal', 'sharea faisal', 'pechs', 'gulshan-e-iqbal', 'north nazimabad', 'nazimabad', 'fb area', 'federal b area', 'scheme 33', 'lyari', 'kemari', 'tariq road', 'bahria town karachi', 'site karachi'], center: {lat: 24.8607, lng: 67.0011}},
  {name: 'Lahore', aliases: ['lahore', 'lhr', 'gulberg', 'johar town', 'model town', 'dha lahore', 'sundar', 'cavalry ground', 'wapda town', 'allama iqbal town', 'raiwind', 'shahdara'], center: {lat: 31.5204, lng: 74.3587}},
  {name: 'Islamabad', aliases: ['islamabad', 'isb', 'f-6', 'f-7', 'f-8', 'f-10', 'f-11', 'g-6', 'g-7', 'g-8', 'g-9', 'g-10', 'g-11', 'e-11', 'i-8', 'i-9', 'i-10', 'blue area', 'faisal mosque'], center: {lat: 33.6844, lng: 73.0479}},
  {name: 'Rawalpindi', aliases: ['rawalpindi', 'rwp', 'pindi', 'saddar rawalpindi', 'bahria town rawalpindi', 'satellite town'], center: {lat: 33.5651, lng: 73.0169}},
  {name: 'Faisalabad', aliases: ['faisalabad', 'fsd', 'lyallpur'], center: {lat: 31.4504, lng: 73.135}},
  {name: 'Multan', aliases: ['multan', 'mul'], center: {lat: 30.1575, lng: 71.5249}},
  {name: 'Peshawar', aliases: ['peshawar', 'pew', 'hayatabad'], center: {lat: 34.0151, lng: 71.5249}},
  {name: 'Quetta', aliases: ['quetta', 'qta'], center: {lat: 30.1798, lng: 66.975}},
  {name: 'Hyderabad', aliases: ['hyderabad pakistan', 'hyd', 'latifabad', 'qasimabad'], center: {lat: 25.396, lng: 68.3578}},
  {name: 'Sialkot', aliases: ['sialkot', 'skt'], center: {lat: 32.4945, lng: 74.5229}},
  {name: 'Gujranwala', aliases: ['gujranwala', 'guj'], center: {lat: 32.1877, lng: 74.1945}},
  {name: 'Bahawalpur', aliases: ['bahawalpur'], center: {lat: 29.3956, lng: 71.6836}},
  {name: 'Sukkur', aliases: ['sukkur'], center: {lat: 27.7052, lng: 68.8574}},
  {name: 'Abbottabad', aliases: ['abbottabad'], center: {lat: 34.1688, lng: 73.2215}},
  {name: 'Mardan', aliases: ['mardan'], center: {lat: 34.1986, lng: 72.0404}},
  {name: 'Gwadar', aliases: ['gwadar'], center: {lat: 25.1264, lng: 62.3225}},
];

const PAKISTAN_KEYWORDS = [
  'pakistan',
  'sindh',
  'punjab',
  'balochistan',
  'khyber pakhtunkhwa',
  'kpk',
  'dha',
  'defence housing',
  'pechs',
  'smchs',
  'kda',
  'bahria town',
  'gulshan',
  'clifton',
  'nazimabad',
  'korangi',
  'landhi',
  'malir',
  'shahrah',
  'sharea',
  'shahra',
  'chundrigar',
  'jinnah avenue',
  'tariq road',
  'karsaz',
  'saddar',
  'gulistan-e-jauhar',
  'gulistan e jauhar',
  'johar',
  'scheme 33',
  'port qasim',
  'sundar',
  'wapda town',
  'askari',
  'cantt',
  'cantonment',
  'f.b. area',
  'fb area',
  'federal b',
  'chowrangi',
  'masjid',
];

const STOP_TOKENS = new Set([
  'the',
  'and',
  'of',
  'in',
  'at',
  'to',
  'for',
  'by',
  'on',
  'a',
  'an',
  'no',
  'num',
  'number',
  'near',
  'opp',
  'opposite',
  'behind',
  'beside',
  'next',
  'house',
  'home',
  'plot',
  'flat',
  'apt',
  'apartment',
  'shop',
  'office',
  'suite',
  'floor',
  'unit',
  'bungalow',
  'villa',
  'building',
  'bldg',
  'pakistan',
  'pk',
  'sindh',
  'punjab',
  'district',
  'division',
  'town',
]);

// Cache results for 5 minutes to reduce duplicate API calls & respect rate limits
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;
const cache = new Map<string, {ts: number; data: GeocodingResponse}>();

// Track Nominatim requests to stay politely below 1 request/second
let lastNominatimCallMs = 0;
const NOMINATIM_MIN_INTERVAL_MS = 1100;

/**
 * Parse direct latitude/longitude input pasted from Google Maps, WhatsApp, or GPS.
 * Supports: "24.8607, 67.0011", "24.8607 67.0011", "24.8607° N, 67.0011° E".
 */
export function parseDirectCoordinates(raw: string): LatLng | null {
  const cleaned = raw.trim().replace(/[()]/g, '');
  const match = cleaned.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i
  );
  if (!match) return null;

  let lat = parseFloat(match[1]);
  let lng = parseFloat(match[3]);
  if (match[2]?.toUpperCase() === 'S') lat = -Math.abs(lat);
  if (match[2]?.toUpperCase() === 'N') lat = Math.abs(lat);
  if (match[4]?.toUpperCase() === 'W') lng = -Math.abs(lng);
  if (match[4]?.toUpperCase() === 'E') lng = Math.abs(lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {lat, lng};
}

export interface MapUrlParseResult {
  isMapUrl: boolean;
  isShortUrl: boolean;
  safeOpenUrl?: string;
  coords: LatLng | null;
  isExactPin: boolean;
  label: string | null;
  queryText: string | null;
  recommendedZoom: number;
  providerName: string;
}

const SAFE_MAP_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
  'app.goo.gl',
  'google.com',
  'www.google.com',
  'maps.google.com',
  'google.com.pk',
  'www.google.com.pk',
  'openstreetmap.org',
  'www.openstreetmap.org',
  'maps.apple.com',
  'bing.com',
  'www.bing.com',
  'waze.com',
  'www.waze.com',
]);

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text.replace(/\+/g, ' ');
  }
}

function extractFirstUrlOrGeo(raw: string): string | null {
  const trimmed = raw.trim();
  const geoMatch = trimmed.match(/\bgeo:(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/i);
  if (geoMatch) return geoMatch[0];
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) return urlMatch[0];
  return null;
}

function parseCoordsPair(raw: string | null | undefined): LatLng | null {
  if (!raw) return null;
  const decoded = safeDecode(raw).trim();
  const m = decoded.match(/(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  return isValidLatLng(lat, lng) ? {lat, lng} : null;
}

function extractZoomFromGoogleUrl(rawUrl: string): number {
  const zMatch = rawUrl.match(/@-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,(\d{1,2}(?:\.\d+)?)z/i);
  if (zMatch) {
    const z = Math.round(parseFloat(zMatch[1]));
    if (Number.isFinite(z)) return Math.min(20, Math.max(15, z));
  }
  const mMatch = rawUrl.match(/@-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,(\d+(?:\.\d+)?)m/i);
  if (mMatch) {
    const meters = parseFloat(mMatch[1]);
    if (meters <= 250) return 20;
    if (meters <= 600) return 19;
    if (meters <= 1500) return 18;
    return 17;
  }
  return 19;
}

function getSafeMapOpenUrl(urlObj: URL): string | undefined {
  if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') return undefined;
  const host = urlObj.hostname.toLowerCase();
  if (SAFE_MAP_HOSTS.has(host) || host.endsWith('.google.com') || host.endsWith('.google.com.pk')) {
    return urlObj.toString();
  }
  return undefined;
}

/**
 * Parse pasted Google Maps, OpenStreetMap, Apple Maps, Bing Maps, Waze, or geo: links.
 * Prioritizes exact pin coordinates (!3d/!4d) over viewport center (@lat,lng) in Google Maps URLs.
 * Detects short share links (maps.app.goo.gl / goo.gl/maps) that browsers cannot unshorten due to CORS.
 */
export function parseMapUrl(raw: string): MapUrlParseResult | null {
  const candidate = extractFirstUrlOrGeo(raw);
  if (!candidate) return null;

  // Handle geo:lat,lng URIs (Android / WhatsApp)
  if (/^geo:/i.test(candidate)) {
    const coords = parseCoordsPair(candidate.slice(4));
    if (!coords) return null;
    return {
      isMapUrl: true,
      isShortUrl: false,
      coords,
      isExactPin: true,
      label: null,
      queryText: null,
      recommendedZoom: 19,
      providerName: 'Geo URI',
    };
  }

  let urlObj: URL;
  try {
    urlObj = new URL(candidate);
  } catch {
    return null;
  }

  // Unwrap Google consent interstitial URLs (?continue=https://www.google.com/maps/...)
  if (urlObj.hostname.toLowerCase() === 'consent.google.com') {
    const cont = urlObj.searchParams.get('continue');
    if (cont) {
      try {
        const inner = new URL(cont);
        if (getSafeMapOpenUrl(inner)) {
          urlObj = inner;
        }
      } catch {
        // Ignore invalid continue param
      }
    }
  }

  const host = urlObj.hostname.toLowerCase();
  const fullStr = urlObj.toString();
  const safeOpenUrl = getSafeMapOpenUrl(urlObj);

  const isShortHost =
    host === 'maps.app.goo.gl' ||
    host === 'app.goo.gl' ||
    (host === 'goo.gl' && urlObj.pathname.startsWith('/maps')) ||
    (host === 'g.co' && urlObj.pathname.startsWith('/maps'));

  if (isShortHost) {
    return {
      isMapUrl: true,
      isShortUrl: true,
      safeOpenUrl,
      coords: null,
      isExactPin: false,
      label: null,
      queryText: null,
      recommendedZoom: 19,
      providerName: 'Google Maps Short Link',
    };
  }

  const isGoogleMaps =
    host === 'maps.google.com' ||
    ((host.includes('google.') || host === 'www.google.com') &&
      (urlObj.pathname.includes('/maps') ||
        urlObj.searchParams.has('q') ||
        urlObj.searchParams.has('query') ||
        urlObj.searchParams.has('ll')));

  if (isGoogleMaps) {
    let label: string | null = null;
    let queryText: string | null = null;
    const decodedFullStr = safeDecode(fullStr);
    const recommendedZoom = extractZoomFromGoogleUrl(decodedFullStr);

    // Extract place name from /maps/place/<Name>/...
    const placeMatch = urlObj.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeMatch?.[1]) {
      const decodedName = safeDecode(placeMatch[1]).replace(/\s+/g, ' ').trim();
      if (decodedName && !parseDirectCoordinates(decodedName)) {
        label = decodedName;
        queryText = decodedName;
      }
    }

    // Extract search query text from /maps/search/<Query>/...
    if (!queryText) {
      const searchMatch = urlObj.pathname.match(/\/maps\/search\/([^/]+)/i);
      if (searchMatch?.[1]) {
        const decodedSearch = safeDecode(searchMatch[1]).replace(/\s+/g, ' ').trim();
        if (decodedSearch && !parseDirectCoordinates(decodedSearch)) {
          queryText = decodedSearch;
          label = decodedSearch;
        }
      }
    }

    // Priority 1: Exact pinned coordinates (!3d<lat>!4d<lng> or %213d...%214d...) — use last occurrence
    const exactMatches = [...decodedFullStr.matchAll(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/g)];
    if (exactMatches.length > 0) {
      const last = exactMatches[exactMatches.length - 1];
      const lat = parseFloat(last[1]);
      const lng = parseFloat(last[2]);
      if (isValidLatLng(lat, lng)) {
        return {
          isMapUrl: true,
          isShortUrl: false,
          safeOpenUrl,
          coords: {lat, lng},
          isExactPin: true,
          label,
          queryText: null,
          recommendedZoom,
          providerName: 'Google Maps Link',
        };
      }
    }

    // Priority 2: Coordinates in query parameters (?query=, ?q=, ?ll=, ?destination=, ?center=, ?daddr=, ?viewpoint=)
    for (const key of ['query', 'q', 'll', 'destination', 'center', 'daddr', 'saddr', 'origin', 'viewpoint']) {
      const val = urlObj.searchParams.get(key);
      if (!val) continue;
      const cleanedVal = safeDecode(val).replace(/^loc:/i, '').trim();
      const directCoords = parseDirectCoordinates(cleanedVal);
      if (directCoords) {
        return {
          isMapUrl: true,
          isShortUrl: false,
          safeOpenUrl,
          coords: directCoords,
          isExactPin: true,
          label,
          queryText: null,
          recommendedZoom,
          providerName: 'Google Maps Link',
        };
      }
      if (!queryText && cleanedVal.length >= 3) {
        queryText = cleanedVal;
        if (!label) label = queryText;
      }
    }

    // Priority 3: /maps/dir/.../lat,lng or /maps/search/lat,lng
    const pathCoordMatch = safeDecode(urlObj.pathname).match(/\/(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/);
    if (pathCoordMatch) {
      const lat = parseFloat(pathCoordMatch[1]);
      const lng = parseFloat(pathCoordMatch[2]);
      if (isValidLatLng(lat, lng)) {
        return {
          isMapUrl: true,
          isShortUrl: false,
          safeOpenUrl,
          coords: {lat, lng},
          isExactPin: true,
          label,
          queryText: null,
          recommendedZoom,
          providerName: 'Google Maps Link',
        };
      }
    }

    // Priority 4: Viewport center coordinates (@lat,lng,zoom)
    const atMatch = decodedFullStr.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
    if (atMatch) {
      const lat = parseFloat(atMatch[1]);
      const lng = parseFloat(atMatch[2]);
      if (isValidLatLng(lat, lng)) {
        return {
          isMapUrl: true,
          isShortUrl: false,
          safeOpenUrl,
          coords: {lat, lng},
          isExactPin: false,
          label,
          queryText: null,
          recommendedZoom,
          providerName: 'Google Maps Link',
        };
      }
    }

    return {
      isMapUrl: true,
      isShortUrl: false,
      safeOpenUrl,
      coords: null,
      isExactPin: false,
      label,
      queryText,
      recommendedZoom: 18,
      providerName: 'Google Maps Link',
    };
  }

  // OpenStreetMap URLs
  if (host.includes('openstreetmap.org')) {
    const mlat = urlObj.searchParams.get('mlat');
    const mlon = urlObj.searchParams.get('mlon');
    if (mlat && mlon) {
      const lat = parseFloat(mlat);
      const lng = parseFloat(mlon);
      if (isValidLatLng(lat, lng)) {
        return {
          isMapUrl: true,
          isShortUrl: false,
          safeOpenUrl,
          coords: {lat, lng},
          isExactPin: true,
          label: null,
          queryText: null,
          recommendedZoom: 19,
          providerName: 'OpenStreetMap Link',
        };
      }
    }
    const hashMatch = urlObj.hash.match(/#map=(\d{1,2})\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/);
    if (hashMatch) {
      const zoom = Math.min(20, Math.max(15, parseInt(hashMatch[1], 10) || 19));
      const lat = parseFloat(hashMatch[2]);
      const lng = parseFloat(hashMatch[3]);
      if (isValidLatLng(lat, lng)) {
        return {
          isMapUrl: true,
          isShortUrl: false,
          safeOpenUrl,
          coords: {lat, lng},
          isExactPin: false,
          label: null,
          queryText: null,
          recommendedZoom: zoom,
          providerName: 'OpenStreetMap Link',
        };
      }
    }
  }

  // Apple Maps URLs
  if (host === 'maps.apple.com') {
    const coords = parseCoordsPair(urlObj.searchParams.get('ll') ?? urlObj.searchParams.get('sll'));
    const qText = urlObj.searchParams.get('q');
    if (coords) {
      return {
        isMapUrl: true,
        isShortUrl: false,
        safeOpenUrl,
        coords,
        isExactPin: true,
        label: qText ? safeDecode(qText).trim() : null,
        queryText: null,
        recommendedZoom: 19,
        providerName: 'Apple Maps Link',
      };
    }
  }

  // Bing Maps URLs (?cp=lat~lng or ?sp=point.lat_lng_Label)
  if (host.includes('bing.com') && urlObj.pathname.includes('/maps')) {
    const sp = urlObj.searchParams.get('sp');
    if (sp) {
      const spMatch = sp.match(/point\.(-?\d{1,2}(?:\.\d+)?)_(-?\d{1,3}(?:\.\d+)?)(?:_(.*))?/i);
      if (spMatch) {
        const lat = parseFloat(spMatch[1]);
        const lng = parseFloat(spMatch[2]);
        if (isValidLatLng(lat, lng)) {
          return {
            isMapUrl: true,
            isShortUrl: false,
            safeOpenUrl,
            coords: {lat, lng},
            isExactPin: true,
            label: spMatch[3] ? safeDecode(spMatch[3]).trim() : null,
            queryText: null,
            recommendedZoom: 19,
            providerName: 'Bing Maps Link',
          };
        }
      }
    }
    const cp = urlObj.searchParams.get('cp');
    if (cp) {
      const parts = cp.split('~');
      if (parts.length === 2) {
        const lat = parseFloat(parts[0]);
        const lng = parseFloat(parts[1]);
        if (isValidLatLng(lat, lng)) {
          return {
            isMapUrl: true,
            isShortUrl: false,
            safeOpenUrl,
            coords: {lat, lng},
            isExactPin: false,
            label: null,
            queryText: null,
            recommendedZoom: 19,
            providerName: 'Bing Maps Link',
          };
        }
      }
    }
  }

  // Waze URLs (?ll=lat,lng)
  if (host.includes('waze.com')) {
    const coords = parseCoordsPair(urlObj.searchParams.get('ll'));
    if (coords) {
      return {
        isMapUrl: true,
        isShortUrl: false,
        safeOpenUrl,
        coords,
        isExactPin: true,
        label: null,
        queryText: null,
        recommendedZoom: 19,
        providerName: 'Waze Link',
      };
    }
  }

  return null;
}

/**
 * Normalize common Pakistani abbreviations and spelling variations
 * while keeping worldwide addresses unaffected.
 */
/**
 * Attempt to expand a shortened Google Maps link (e.g. maps.app.goo.gl / goo.gl/maps)
 * via the local /api/resolve-map-url endpoint. Returns { ok: false } gracefully when
 * deployed as a pure static site (e.g. GitHub Pages) with no backend server.
 */
export async function resolveShortMapUrl(
  shortUrl: string,
  parentSignal?: AbortSignal
): Promise<{
  ok: boolean;
  resolvedUrl?: string;
  coords?: LatLng;
  label?: string;
  error?: string;
}> {
  const cleanUrl = shortUrl.trim();
  const {signal, cleanup} = withTimeoutSignal(parentSignal, 10000);
  try {
    let res = await fetch('./api/resolve-map-url', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url: cleanUrl}),
      signal,
    });
    if (res.status === 404 || res.status === 405) {
      res = await fetch(
        `./api/resolve-map-url?url=${encodeURIComponent(cleanUrl)}`,
        {method: 'GET', signal}
      );
    }
    if (!res.ok) {
      let msg = '';
      try {
        const body = (await res.json()) as {error?: string};
        msg = body?.error ?? '';
      } catch {
        msg = '';
      }
      return {
        ok: false,
        error:
          msg ||
          `Auto-expand is unavailable here (HTTP ${res.status} — static host). Open the link in Google Maps, copy the full address-bar URL (with @lat,lng or !3d...!4d...), OR right-click the pin to copy coordinates and paste them above.`,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      resolvedUrl?: string;
      coords?: LatLng;
      label?: string;
      error?: string;
    };
    if (data?.ok && (data.resolvedUrl || data.coords)) {
      return {
        ok: true,
        resolvedUrl: data.resolvedUrl,
        coords: data.coords,
        label: data.label,
      };
    }
    return {
      ok: false,
      error: data?.error || 'Could not resolve this short Google Maps link.',
    };
  } catch {
    return {
      ok: false,
      error:
        'Short link auto-expansion is unavailable right now (static host or offline). Open the link in Google Maps, copy the full address-bar URL (or pin coordinates), and paste it above.',
    };
  } finally {
    cleanup();
  }
}

export function normalizePakistaniAddress(raw: string): string {
  let q = raw.trim().replace(/\s+/g, ' ');

  // Normalize punctuation variations for well-known roads/societies
  q = q
    .replace(/\bsharea\s*[- ]?\s*e?\s*[- ]?\s*faisal\b/gi, 'Shahrah-e-Faisal')
    .replace(/\bshahra\s*[- ]?\s*e?\s*[- ]?\s*faisal\b/gi, 'Shahrah-e-Faisal')
    .replace(/\bshahrah\s+faisal\b/gi, 'Shahrah-e-Faisal')
    .replace(/\bsharea\s*[- ]?\s*e?\s*[- ]?\s*quaid(?:een|in)\b/gi, 'Shahrah-e-Quaideen')
    .replace(/\bgulshan\s+e\s+iqbal\b/gi, 'Gulshan-e-Iqbal')
    .replace(/\bgulistan\s+e\s+(?:jauhar|johar)\b/gi, 'Gulistan-e-Johar')
    .replace(/\b(?:i\.?\s*i\.?)\s+chundrigar\b/gi, 'I.I. Chundrigar')
    .replace(/\b(?:m\.?\s*a\.?)\s+jinnah\b/gi, 'M.A. Jinnah')
    .replace(/\bd\.?\s*h\.?\s*a\.?\b/gi, 'DHA')
    .replace(/\bp\.?\s*e\.?\s*c\.?\s*h\.?\s*s\.?\b/gi, 'PECHS')
    .replace(/\bs\.?\s*m\.?\s*c\.?\s*h\.?\s*s\.?\b/gi, 'SMCHS')
    .replace(/\bf\.?\s*b\.?\s*area\b/gi, 'Federal B Area')
    .replace(/\bn\.?\s*nazimabad\b/gi, 'North Nazimabad')
    .replace(/\bblk\.?\s*(?=\d|[A-Za-z]\b)/gi, 'Block ')
    .replace(/\bsec\.?\s*(?=\d|[A-Za-z]\b)/gi, 'Sector ')
    .replace(/\bph\.?\s*(?=\d)/gi, 'Phase ')
    .replace(/\bst\.?\s*(?=\d)/gi, 'Street ')
    .replace(/\brd\.?\b/gi, 'Road')
    .replace(/\bave\.?\b/gi, 'Avenue')
    .replace(/\bpl\.?\b/gi, 'Plot')
    .replace(/\bkhi\b/gi, 'Karachi')
    .replace(/\blhr\b/gi, 'Lahore')
    .replace(/\bisb\b/gi, 'Islamabad')
    .replace(/\brwp\b/gi, 'Rawalpindi')
    .replace(/\bfsd\b/gi, 'Faisalabad')
    .replace(/\bmul\b/gi, 'Multan')
    .replace(/\bskt\b/gi, 'Sialkot')
    .replace(/\bguj\b/gi, 'Gujranwala');

  // Clean up accidental double spaces after expansions
  return q.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').trim();
}

/**
 * Detect whether a query targets Pakistan (and a specific Pakistani city when present).
 * Worldwide queries (e.g. Dubai, London, Riyadh, Kansas City) return isPakistan = false.
 */
export function detectPakistanContext(query: string): {
  isPakistan: boolean;
  biasCenter: LatLng | null;
  cityName: string | null;
} {
  const lower = query.toLowerCase();

  for (const city of PAKISTAN_CITIES) {
    for (const alias of city.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (re.test(lower)) {
        return {isPakistan: true, biasCenter: city.center, cityName: city.name};
      }
    }
  }

  for (const kw of PAKISTAN_KEYWORDS) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (re.test(lower)) {
      return {isPakistan: true, biasCenter: {lat: 30.3753, lng: 69.3451}, cityName: null};
    }
  }

  // Handle common Pakistani postal hints like "Karachi 75600" or "Lahore 54000"
  if (/\b(?:74|75|76|77|54|44|46)\d{3}\b/.test(lower) && /\b(block|sector|phase|town|road|street|colony|society)\b/.test(lower)) {
    return {isPakistan: true, biasCenter: {lat: 30.3753, lng: 69.3451}, cityName: null};
  }

  return {isPakistan: false, biasCenter: null, cityName: null};
}

/**
 * Generate progressive parent fallback queries for full customer addresses
 * (e.g., "House 12, Street 4, Clifton Block 5, Karachi, Pakistan" ->
 *  ["Street 4, Clifton Block 5, Karachi, Pakistan", "Clifton Block 5, Karachi, Pakistan"]).
 */
function buildProgressiveFallbacks(normalizedQuery: string): {query: string; reason: string}[] {
  const parts = normalizedQuery
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const fallbacks: {query: string; reason: string}[] = [];
  const seen = new Set<string>([normalizedQuery.toLowerCase()]);

  const pushUnique = (q: string, reason: string) => {
    const clean = q.replace(/^[\s,]+|[\s,]+$/g, '').trim();
    const key = clean.toLowerCase();
    if (clean.length >= 4 && !seen.has(key)) {
      seen.add(key);
      fallbacks.push({query: clean, reason});
    }
  };

  // Strip leading House/Plot/Flat/Shop/Office unit descriptors in-place
  const unitPrefixRe =
    /^(?:house|plot|flat|apt|apartment|shop|office|suite|floor|unit|bungalow|villa|building|h\.?|p\.?)\s*(?:no\.?|num\.?|#)?\s*[a-z0-9\-/]+\s*(?:,\s*|\s+)/i;

  if (unitPrefixRe.test(normalizedQuery)) {
    pushUnique(
      normalizedQuery.replace(unitPrefixRe, ''),
      'Exact house/plot number not found — showing street/area match'
    );
  }

  if (parts.length >= 3) {
    // Drop first part (often House/Plot/Shop number)
    const drop1 = parts.slice(1).join(', ');
    pushUnique(drop1, 'Exact house/plot number not found — showing closest street/block match');

    // Also drop street/lane if 4+ parts remain (leaving Block/Sector/Area, City, Country)
    if (parts.length >= 4 && /\b(street|st|lane|gali|road|rd|avenue|ave|floor|block)\b/i.test(parts[1])) {
      pushUnique(
        parts.slice(2).join(', '),
        'Exact street/house not found — showing block/area match'
      );
    }

    // If first two parts look like House + Street, try last 2-3 parts
    if (parts.length >= 5) {
      pushUnique(
        parts.slice(-3).join(', '),
        'Exact address not found — showing broader neighbourhood match'
      );
    }
  }

  return fallbacks.slice(0, 3);
}

function classifyAccuracy(
  osmKey: string | undefined,
  osmValue: string | undefined,
  type: string | undefined,
  hasHouseNumber: boolean
): {accuracy: LocationAccuracy; label: string; zoom: number} {
  const k = (osmKey ?? '').toLowerCase();
  const v = (osmValue ?? '').toLowerCase();
  const t = (type ?? '').toLowerCase();

  // Check explicit OSM categories FIRST because Photon sets type="house" for POIs & bus stops
  if (
    k === 'amenity' ||
    k === 'shop' ||
    k === 'office' ||
    k === 'healthcare' ||
    k === 'tourism' ||
    k === 'leisure' ||
    k === 'craft' ||
    k === 'industrial' ||
    k === 'man_made' ||
    ['hospital', 'clinic', 'school', 'university', 'college', 'mosque', 'place_of_worship', 'mall', 'supermarket', 'marketplace', 'bank', 'hotel', 'restaurant', 'pharmacy', 'factory', 'warehouse', 'works', 'shop'].includes(v)
  ) {
    return {accuracy: 'landmark', label: 'Landmark / POI', zoom: 19};
  }

  if (k === 'highway') {
    if (v === 'bus_stop') {
      return {accuracy: 'landmark', label: 'Stop / Landmark', zoom: 18};
    }
    return {accuracy: 'street', label: 'Street / Road', zoom: 17};
  }

  if (k === 'place' || k === 'landuse' || k === 'boundary') {
    if (['city', 'town', 'state', 'county', 'country', 'region'].includes(v) || ['city', 'town', 'state', 'county', 'country'].includes(t)) {
      return {accuracy: 'city_region', label: 'City / Region', zoom: 12};
    }
    return {accuracy: 'block_area', label: 'Block / Area', zoom: 16};
  }

  if (hasHouseNumber) {
    return {accuracy: 'exact_address', label: 'Exact Address', zoom: 19};
  }

  if (k === 'building' || t === 'building' || t === 'house') {
    return {accuracy: 'building', label: 'Building', zoom: 19};
  }

  if (['street', 'road', 'trunk', 'primary', 'secondary', 'tertiary', 'residential'].includes(t)) {
    return {accuracy: 'street', label: 'Street / Road', zoom: 17};
  }

  if (['neighbourhood', 'suburb', 'quarter', 'locality', 'district', 'commercial', 'industrial', 'village', 'hamlet'].includes(t)) {
    return {accuracy: 'block_area', label: 'Block / Area', zoom: 16};
  }

  if (['city', 'county', 'state', 'country'].includes(t)) {
    return {accuracy: 'city_region', label: 'City / Region', zoom: 12};
  }

  return {accuracy: 'block_area', label: 'Area Match', zoom: 16};
}

function isRealHouseNumber(raw: string | undefined): boolean {
  if (!raw) return false;
  const s = raw.trim();
  if (!s || !/\d/.test(s)) return false;
  // Ignore area labels erroneously stored in addr:housenumber in OSM Pakistan (e.g. "Phase 6", "Block 5")
  if (/^(?:phase|block|sector|zone|scheme|precinct)\s*\d+/i.test(s)) return false;
  return true;
}

const STRUCTURED_UNIT_QUERY_RE =
  /^(?:house|plot|flat|apt|apartment|shop|office|suite|floor|unit|bungalow|villa|h\.?|p\.?)\s*(?:no\.?|num\.?|#)?\s*[a-z0-9\-/]+\s*(?:,|\s)/i;

function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((tok) => tok.length > 0 && !STOP_TOKENS.has(tok) && (tok.length >= 2 || /^\d+$/.test(tok)));
}

function extractNumericPairs(text: string): string[] {
  const lower = text.toLowerCase();
  const matches = lower.match(/\b(?:block|phase|sector|street|lane|avenue|zone|scheme)\s*(\d+[a-z]?)\b/g);
  return matches ? matches.map((m) => m.replace(/\s+/g, ' ').trim()) : [];
}

function scoreCandidate(
  candidate: Omit<GeocodingSuggestion, 'score'>,
  normalizedQuery: string,
  pkContext: {isPakistan: boolean; biasCenter: LatLng | null; cityName: string | null}
): number {
  const hayTitle = candidate.title.toLowerCase();
  const hayFull = `${candidate.title} ${candidate.subtitle} ${candidate.displayAddress}`.toLowerCase();
  const qLower = normalizedQuery.toLowerCase();
  const tokens = extractTokens(normalizedQuery);
  const numericPairs = extractNumericPairs(normalizedQuery);

  let score = 0;

  // Strong reward for exact phrase or prefix match
  const firstSegment = qLower.split(',')[0].trim();
  if (firstSegment.length >= 3) {
    if (hayTitle === firstSegment) score += 60;
    else if (hayTitle.startsWith(firstSegment)) score += 45;
    else if (hayTitle.includes(firstSegment)) score += 32;
    else if (hayFull.includes(firstSegment)) score += 22;
  }

  // Token coverage across meaningful query words
  let matchedTokens = 0;
  let titleTokenHits = 0;
  for (const tok of tokens) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (re.test(hayTitle)) {
      matchedTokens++;
      titleTokenHits++;
      score += 12;
    } else if (re.test(hayFull)) {
      matchedTokens++;
      score += 8;
    } else if (tok.length >= 4 && hayFull.includes(tok)) {
      matchedTokens += 0.6;
      score += 3;
    }
  }

  if (tokens.length > 0) {
    const ratio = matchedTokens / tokens.length;
    score += ratio * 28;
    if (ratio < 0.35 && titleTokenHits === 0) {
      // Penalize random fuzzy results that share almost no key tokens
      score -= 40;
    }
  }

  // Critical reward/penalty for numbered areas (Block 5 vs Block 2, Phase 6 vs Phase 5, Sector 16)
  for (const pair of numericPairs) {
    const [kind, num] = pair.split(' ');
    const exactRe = new RegExp(`\\b${kind}\\s*[- ]?\\s*${num}\\b`, 'i');
    if (exactRe.test(hayFull)) {
      score += 26;
    } else {
      const otherNumRe = new RegExp(`\\b${kind}\\s*[- ]?\\s*\\d+[a-z]?\\b`, 'i');
      if (otherNumRe.test(hayFull)) {
        score -= 22;
      }
    }
  }

  // Country & city boosting when query implies Pakistan
  if (pkContext.isPakistan) {
    const inPk =
      candidate.countryCode?.toLowerCase() === 'pk' ||
      hayFull.includes('pakistan');
    if (inPk) score += 28;
    else score -= 45;

    if (pkContext.cityName) {
      const cityLower = pkContext.cityName.toLowerCase();
      if (hayFull.includes(cityLower)) score += 20;
    }
  }

  // Accuracy bonus only when query tokens actually match well
  if (matchedTokens > 0) {
    if (candidate.accuracy === 'exact_address') score += 14;
    else if (candidate.accuracy === 'building') score += 10;
    else if (candidate.accuracy === 'landmark') score += 9;
    else if (candidate.accuracy === 'street') score += 8;
    else if (candidate.accuracy === 'block_area') score += 7;
    else if (candidate.accuracy === 'city_region') score += 2;
  }

  // Prefer non-fallback exact matches over approximate parent fallbacks
  if (candidate.isApproximate) score -= 12;

  return score;
}

function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const x = sinDLat * sinDLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function deduplicateAndRank(candidates: GeocodingSuggestion[], limit: number): GeocodingSuggestion[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const kept: GeocodingSuggestion[] = [];

  for (const cand of sorted) {
    const isDup = kept.some(
      (k) =>
        k.title.toLowerCase() === cand.title.toLowerCase() &&
        haversineMeters({lat: k.lat, lng: k.lng}, {lat: cand.lat, lng: cand.lng}) < 60
    );
    if (isDup) continue;
    kept.push(cand);
    if (kept.length >= limit) break;
  }

  // Remove clearly irrelevant tail noise when we already have good matches
  if (kept.length > 0 && kept[0].score >= 45) {
    const minKeep = Math.max(15, kept[0].score * 0.35);
    return kept.filter((item) => item.score >= minKeep);
  }
  return kept.filter((item) => item.score >= 5);
}

function withTimeoutSignal(parentSignal: AbortSignal | undefined, timeoutMs: number): {signal: AbortSignal; cleanup: () => void} {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort();
    else parentSignal.addEventListener('abort', onParentAbort, {once: true});
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

interface PhotonFeature {
  geometry?: {coordinates?: [number, number]};
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    district?: string;
    locality?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
    countrycode?: string;
  };
}

async function queryPhoton(
  query: string,
  biasCenter: LatLng | null,
  limit: number,
  parentSignal?: AbortSignal
): Promise<Omit<GeocodingSuggestion, 'score'>[]> {
  const params = new URLSearchParams({
    q: query,
    limit: String(Math.min(10, Math.max(5, limit))),
    lang: 'en',
  });
  if (biasCenter) {
    params.set('lat', biasCenter.lat.toFixed(4));
    params.set('lon', biasCenter.lng.toFixed(4));
  }

  const {signal, cleanup} = withTimeoutSignal(parentSignal, 5500);
  try {
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {signal});
    if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
    const data = (await res.json()) as {features?: PhotonFeature[]};
    const features = Array.isArray(data.features) ? data.features : [];

    return features
      .map((f, idx): Omit<GeocodingSuggestion, 'score'> | null => {
        const coords = f.geometry?.coordinates;
        const p = f.properties;
        if (!coords || coords.length < 2 || !p) return null;
        const [lng, lat] = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const hasHouse = isRealHouseNumber(p.housenumber);
        const acc = classifyAccuracy(p.osm_key, p.osm_value, p.type, hasHouse);

        const titleParts = hasHouse && p.street
          ? [`${p.housenumber} ${p.street}`]
          : [p.name || p.street || p.locality || p.district || p.city || query];
        const title = titleParts[0];

        const subtitleItems: string[] = [];
        for (const item of [
          p.street,
          p.locality,
          p.district,
          p.city,
          p.state,
          p.postcode,
          p.country,
        ]) {
          if (item && item.toLowerCase() !== title.toLowerCase() && !subtitleItems.some((s) => s.toLowerCase() === item.toLowerCase())) {
            subtitleItems.push(item);
          }
        }
        const subtitle = subtitleItems.join(', ');
        const displayAddress = subtitle ? `${title}, ${subtitle}` : title;
        const shortLabel = [title, p.district && p.district !== title ? p.district : p.city]
          .filter(Boolean)
          .slice(0, 2)
          .join(', ');

        return {
          id: `photon-${p.osm_type ?? 'x'}-${p.osm_id ?? idx}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
          title,
          subtitle: subtitle || p.country || '',
          displayAddress,
          shortLabel: shortLabel || title,
          lat,
          lng,
          provider: 'photon',
          accuracy: acc.accuracy,
          accuracyLabel: acc.label,
          recommendedZoom: acc.zoom,
          isApproximate: false,
          countryCode: p.countrycode?.toLowerCase(),
          city: p.city,
        };
      })
      .filter((x): x is Omit<GeocodingSuggestion, 'score'> => x !== null);
  } finally {
    cleanup();
  }
}

interface NominatimItem {
  place_id?: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  category?: string;
  type?: string;
  addresstype?: string;
  address?: {
    house_number?: string;
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    quarter?: string;
    city_district?: string;
    city?: string;
    town?: string;
    county?: string;
    state?: string;
    postcode?: string;
    country?: string;
    country_code?: string;
  };
}

async function queryNominatim(
  query: string,
  pkOnly: boolean,
  limit: number,
  parentSignal?: AbortSignal
): Promise<Omit<GeocodingSuggestion, 'score'>[]> {
  // Respect Nominatim fair-use limit (~1 req/sec)
  const elapsed = Date.now() - lastNominatimCallMs;
  if (elapsed < NOMINATIM_MIN_INTERVAL_MS) {
    await new Promise((resolve) => globalThis.setTimeout(resolve, NOMINATIM_MIN_INTERVAL_MS - elapsed));
  }
  if (parentSignal?.aborted) throw new Error('Aborted');
  lastNominatimCallMs = Date.now();

  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    'accept-language': 'en',
    limit: String(Math.min(8, Math.max(4, limit))),
    q: query,
  });
  if (pkOnly) params.set('countrycodes', 'pk');

  const {signal, cleanup} = withTimeoutSignal(parentSignal, 7500);
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      signal,
      headers: {'Accept-Language': 'en'},
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const data = (await res.json()) as NominatimItem[];
    if (!Array.isArray(data)) return [];

    return data
      .map((item, idx): Omit<GeocodingSuggestion, 'score'> | null => {
        const lat = parseFloat(item.lat);
        const lng = parseFloat(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const addr = item.address ?? {};
        const hasHouse = isRealHouseNumber(addr.house_number);
        const acc = classifyAccuracy(item.category, item.type, item.addresstype, hasHouse);

        const primaryParts = item.display_name.split(',').map((s) => s.trim()).filter(Boolean);
        const title =
          (hasHouse && addr.road ? `${addr.house_number} ${addr.road}` : undefined) ||
          item.name ||
          primaryParts[0] ||
          query;

        const subtitleItems: string[] = [];
        for (const s of [
          addr.road,
          addr.neighbourhood,
          addr.suburb,
          addr.city_district,
          addr.city ?? addr.town,
          addr.state,
          addr.postcode,
          addr.country,
        ]) {
          if (s && s.toLowerCase() !== title.toLowerCase() && !subtitleItems.some((x) => x.toLowerCase() === s.toLowerCase())) {
            subtitleItems.push(s);
          }
        }
        const subtitle = subtitleItems.length > 0 ? subtitleItems.join(', ') : primaryParts.slice(1).join(', ');
        const displayAddress = subtitle ? `${title}, ${subtitle}` : item.display_name;
        const shortLabel = [title, addr.suburb ?? addr.city ?? addr.town]
          .filter(Boolean)
          .slice(0, 2)
          .join(', ');

        return {
          id: `nom-${item.place_id ?? idx}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
          title,
          subtitle,
          displayAddress,
          shortLabel: shortLabel || title,
          lat,
          lng,
          provider: 'nominatim',
          accuracy: acc.accuracy,
          accuracyLabel: acc.label,
          recommendedZoom: acc.zoom,
          isApproximate: false,
          countryCode: addr.country_code?.toLowerCase(),
          city: addr.city ?? addr.town,
        };
      })
      .filter((x): x is Omit<GeocodingSuggestion, 'score'> => x !== null);
  } finally {
    cleanup();
  }
}

/**
 * Multi-provider geocoding search with Pakistani address normalization,
 * relevance scoring, progressive full-address fallback, caching, and rate limiting.
 *
 * Primary: Photon (Komoot / OpenStreetMap) — fast, keyless, built for autocomplete.
 * Fallback: OpenStreetMap Nominatim — used on failure, empty/low-confidence hits, or explicit submit.
 */
export async function searchLocations(
  rawQuery: string,
  options?: SearchLocationOptions
): Promise<GeocodingResponse> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {results: [], providersUsed: [], usedFallback: false, pakistanBiased: false};
  }

  // 1. Direct coordinates (zero network calls, instant exact match)
  const direct = parseDirectCoordinates(trimmed);
  if (direct) {
    const label = `${direct.lat.toFixed(6)}, ${direct.lng.toFixed(6)}`;
    return {
      results: [
        {
          id: `coords-${label}`,
          title: label,
          subtitle: 'Exact geographic coordinates',
          displayAddress: label,
          shortLabel: `${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`,
          lat: direct.lat,
          lng: direct.lng,
          provider: 'coordinates',
          accuracy: 'coordinates',
          accuracyLabel: 'Exact Coordinates',
          recommendedZoom: 19,
          isApproximate: false,
          score: 200,
        },
      ],
      providersUsed: ['coordinates'],
      usedFallback: false,
      pakistanBiased: false,
    };
  }

  // 1b. Pasted Map URL (Google Maps, OpenStreetMap, Apple, Bing, Waze, geo:)
  let effectiveQuery = trimmed;
  const parsedUrl = parseMapUrl(trimmed);
  if (parsedUrl) {
    if (parsedUrl.isShortUrl) {
      return {
        results: [],
        providersUsed: ['map_url'],
        usedFallback: false,
        pakistanBiased: false,
        error:
          'Short Google Maps share link detected (maps.app.goo.gl / goo.gl). Open it in your browser, copy the full address-bar URL (with @lat,lng or !3d...!4d...), or right-click the pin to copy coordinates and paste them here.',
      };
    }
    if (parsedUrl.coords) {
      const coordText = `${parsedUrl.coords.lat.toFixed(6)}, ${parsedUrl.coords.lng.toFixed(6)}`;
      const title = parsedUrl.label || coordText;
      return {
        results: [
          {
            id: `url-${coordText}`,
            title,
            subtitle: parsedUrl.label
              ? `${parsedUrl.providerName} · ${coordText}`
              : `${parsedUrl.providerName} · Exact coordinates`,
            displayAddress: parsedUrl.label ? `${parsedUrl.label} (${coordText})` : coordText,
            shortLabel: parsedUrl.label || `${parsedUrl.coords.lat.toFixed(5)}, ${parsedUrl.coords.lng.toFixed(5)}`,
            lat: parsedUrl.coords.lat,
            lng: parsedUrl.coords.lng,
            provider: 'map_url',
            accuracy: parsedUrl.isExactPin ? 'coordinates' : 'block_area',
            accuracyLabel: parsedUrl.isExactPin ? 'Exact Map Pin' : 'Map Center',
            recommendedZoom: parsedUrl.recommendedZoom,
            isApproximate: !parsedUrl.isExactPin,
            approximateNote: parsedUrl.isExactPin
              ? undefined
              : 'Extracted from map viewport (@lat,lng) — verify the pin sits on the exact roof.',
            score: 200,
          },
        ],
        providersUsed: ['map_url'],
        usedFallback: false,
        pakistanBiased: false,
      };
    }
    if (parsedUrl.queryText) {
      effectiveQuery = parsedUrl.queryText;
    } else {
      return {
        results: [],
        providersUsed: ['map_url'],
        usedFallback: false,
        pakistanBiased: false,
        error:
          'Could not find coordinates inside this map link. Copy the full Google Maps URL containing @lat,lng or paste exact lat, lng coordinates.',
      };
    }
  }

  const mode = options?.mode ?? 'autocomplete';
  const limit = options?.limit ?? 7;
  const normalized = normalizePakistaniAddress(effectiveQuery);
  const pkContext = detectPakistanContext(normalized);
  const biasCenter = pkContext.biasCenter ?? options?.biasCenter ?? null;

  // Cache lookup
  const cacheKey = `${mode}|${normalized.toLowerCase()}|${biasCenter ? `${biasCenter.lat.toFixed(2)},${biasCenter.lng.toFixed(2)}` : 'none'}|${options?.disablePhoton ? 'noP' : ''}|${options?.disableNominatim ? 'noN' : ''}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const providersUsed: GeocodingProvider[] = [];
  let usedFallback = false;
  let photonFailed = false;
  let nominatimFailed = false;
  const scored: GeocodingSuggestion[] = [];

  const pushScored = (
    rawList: Omit<GeocodingSuggestion, 'score'>[],
    approxNote?: string
  ) => {
    for (const item of rawList) {
      const enriched: Omit<GeocodingSuggestion, 'score'> = approxNote
        ? {
            ...item,
            isApproximate: true,
            approximateNote: approxNote,
            accuracyLabel: item.accuracy === 'exact_address' ? 'Exact Address' : `Approx. ${item.accuracyLabel}`,
          }
        : item;
      const score = scoreCandidate(enriched, normalized, pkContext);
      scored.push({...enriched, score});
    }
  };

  // 2. Primary provider: Photon (fast, autocomplete-friendly, zero API key)
  if (!options?.disablePhoton) {
    try {
      const pHits = await queryPhoton(normalized, biasCenter, limit + 3, options?.signal);
      providersUsed.push('photon');
      pushScored(pHits);
    } catch {
      if (options?.signal?.aborted) {
        return {results: [], providersUsed, usedFallback: false, pakistanBiased: pkContext.isPakistan};
      }
      photonFailed = true;
    }
  } else {
    photonFailed = true;
  }

  const bestAfterPhoton = scored.reduce((m, s) => Math.max(m, s.score), -Infinity);
  const needNominatim =
    !options?.disableNominatim &&
    (photonFailed ||
      scored.length === 0 ||
      bestAfterPhoton < 42 ||
      (mode === 'submit' && scored.length < 3));

  // 3. Fallback / deep-search provider: OpenStreetMap Nominatim (throttled)
  if (needNominatim) {
    try {
      const nHits = await queryNominatim(
        normalized,
        pkContext.isPakistan,
        limit,
        options?.signal
      );
      if (!providersUsed.includes('nominatim')) providersUsed.push('nominatim');
      if (photonFailed || scored.length === 0 || bestAfterPhoton < 42) {
        usedFallback = true;
      }
      pushScored(nHits);
    } catch {
      if (options?.signal?.aborted) {
        return {results: [], providersUsed, usedFallback, pakistanBiased: pkContext.isPakistan};
      }
      nominatimFailed = true;
    }
  } else if (options?.disableNominatim) {
    nominatimFailed = true;
  }

  // 4. Progressive parent-address fallback for full customer addresses
  //    (e.g., "House 12, Street 4, Clifton Block 5, Karachi, Pakistan")
  const hasUnitQuery = STRUCTURED_UNIT_QUERY_RE.test(normalized);
  const hasExactHouseMatch = scored.some((s) => s.accuracy === 'exact_address' && !s.isApproximate);
  const bestSoFar = scored.reduce((m, s) => Math.max(m, s.score), -Infinity);
  let notice: string | undefined;

  if (bestSoFar < 40 || (hasUnitQuery && !hasExactHouseMatch)) {
    // Discard unrelated POI hits caused by generic words like "House" / "Plot"
    if (hasUnitQuery && !hasExactHouseMatch) {
      scored.length = 0;
    }
    const fallbackQueries = buildProgressiveFallbacks(normalized);
    const requiredAreas = extractNumericPairs(normalized).filter((p) =>
      /^(?:block|phase|sector)\s+\d+/i.test(p)
    );
    const matchesRequiredArea = (hay: string) =>
      requiredAreas.every((pair) => {
        const [kind, num] = pair.split(' ');
        return new RegExp(`\\b${kind}\\s*[- ]?\\s*${num}\\b`, 'i').test(hay);
      });

    for (const fb of fallbackQueries) {
      if (options?.signal?.aborted) break;
      let fbFound = false;

      if (!options?.disablePhoton && !photonFailed) {
        try {
          const pFb = await queryPhoton(fb.query, biasCenter, 6, options?.signal);
          if (pFb.length > 0) {
            const scoredFb = pFb
              .filter((item) =>
                requiredAreas.length === 0
                  ? true
                  : matchesRequiredArea(`${item.title} ${item.subtitle} ${item.displayAddress}`)
              )
              .map((item) => {
                const enriched: Omit<GeocodingSuggestion, 'score'> = {
                  ...item,
                  isApproximate: true,
                  approximateNote: fb.reason,
                  accuracyLabel: `Approx. ${item.accuracyLabel}`,
                };
                const sc = scoreCandidate(enriched, fb.query, pkContext);
                return {...enriched, score: sc};
              });
            const bestFb = scoredFb.reduce((m, s) => Math.max(m, s.score), -Infinity);
            if (bestFb >= 55) {
              scored.push(...scoredFb);
              fbFound = true;
              usedFallback = true;
              notice = fb.reason;
            }
          }
        } catch {
          if (options?.signal?.aborted) break;
        }
      }

      if (!fbFound && !options?.disableNominatim && !nominatimFailed && mode === 'submit') {
        try {
          const nFb = await queryNominatim(fb.query, pkContext.isPakistan, 6, options?.signal);
          if (!providersUsed.includes('nominatim')) providersUsed.push('nominatim');
          if (nFb.length > 0) {
            const scoredFb = nFb
              .filter((item) =>
                requiredAreas.length === 0
                  ? true
                  : matchesRequiredArea(`${item.title} ${item.subtitle} ${item.displayAddress}`)
              )
              .map((item) => {
                const enriched: Omit<GeocodingSuggestion, 'score'> = {
                  ...item,
                  isApproximate: true,
                  approximateNote: fb.reason,
                  accuracyLabel: `Approx. ${item.accuracyLabel}`,
                };
                const sc = scoreCandidate(enriched, fb.query, pkContext);
                return {...enriched, score: sc};
              });
            const bestFb = scoredFb.reduce((m, s) => Math.max(m, s.score), -Infinity);
            if (bestFb >= 55) {
              scored.push(...scoredFb);
              fbFound = true;
              usedFallback = true;
              notice = fb.reason;
            }
          }
        } catch {
          if (options?.signal?.aborted) break;
        }
      }

      if (fbFound) break;
    }
  }

  const ranked = deduplicateAndRank(scored, limit);

  if (!notice && photonFailed && ranked.length > 0 && providersUsed.includes('nominatim')) {
    notice = 'Primary search unavailable — showing OpenStreetMap Nominatim fallback results.';
  }
  if (!notice && ranked.some((r) => r.isApproximate) && ranked[0]?.isApproximate) {
    notice =
      ranked[0].approximateNote ??
      'Showing nearest parent street or block match — drag the map pin onto the exact building.';
  }

  let error: string | undefined;
  if (photonFailed && nominatimFailed && ranked.length === 0) {
    error =
      'Location search providers are currently unreachable (offline or rate-limited). You can paste exact lat, lng coordinates (e.g. 24.8607, 67.0011) or drag the map manually.';
  } else if (ranked.length === 0) {
    error =
      'No matching locations found. Try area/block + city (e.g. "Clifton Block 5, Karachi") or paste exact lat, lng coordinates.';
  }

  const response: GeocodingResponse = {
    results: ranked,
    providersUsed,
    usedFallback,
    pakistanBiased: pkContext.isPakistan,
    error,
    notice,
  };

  if (ranked.length > 0) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(cacheKey, {ts: Date.now(), data: response});
  }

  return response;
}
