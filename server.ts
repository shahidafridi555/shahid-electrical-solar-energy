import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_URL_LENGTH = 2048;
const MAX_REDIRECT_HOPS = 5;
const HOP_TIMEOUT_MS = 5000;

const INITIAL_SHORT_HOSTS = new Set(['maps.app.goo.gl', 'app.goo.gl', 'goo.gl', 'g.co']);

const ALLOWED_REDIRECT_HOSTS = new Set([
  'maps.app.goo.gl',
  'app.goo.gl',
  'goo.gl',
  'g.co',
  'maps.google.com',
  'google.com',
  'www.google.com',
  'google.com.pk',
  'www.google.com.pk',
]);

function isIpOrLocalhost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.local')) return true;
  // IPv4 literal
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return true;
  // IPv6 literal
  if (h.includes(':')) return true;
  return false;
}

function isAllowedGoogleMapUrl(urlObj: URL, initialOnly: boolean): boolean {
  if (urlObj.protocol !== 'https:' && urlObj.protocol !== 'http:') return false;
  if (urlObj.username || urlObj.password) return false;

  const host = urlObj.hostname.toLowerCase();
  if (isIpOrLocalhost(host)) return false;

  if (initialOnly) {
    if (!INITIAL_SHORT_HOSTS.has(host)) return false;
    if ((host === 'goo.gl' || host === 'g.co') && !urlObj.pathname.startsWith('/maps')) {
      return false;
    }
    return true;
  }

  if (ALLOWED_REDIRECT_HOSTS.has(host)) return true;
  if (host.endsWith('.google.com') || host.endsWith('.google.com.pk')) return true;
  return false;
}

function hasCoordinatesInUrl(rawUrl: string): boolean {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawUrl.replace(/\+/g, ' '));
    } catch {
      return rawUrl;
    }
  })();
  return (
    /!3d-?\d{1,2}(?:\.\d+)?!4d-?\d{1,3}(?:\.\d+)?/.test(decoded) ||
    /@-?\d{1,2}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?/.test(decoded) ||
    /\/maps\/search\/-?\d{1,2}(?:\.\d+)?,\s*-?\d{1,3}(?:\.\d+)?/i.test(decoded) ||
    /[?&](?:q|query|ll|destination|center|daddr|saddr|origin|viewpoint)=(?:loc:)?-?\d{1,2}(?:\.\d+)?[,\s]+-?\d{1,3}(?:\.\d+)?/i.test(decoded)
  );
}

function unwrapConsentUrl(urlObj: URL): URL {
  if (urlObj.hostname.toLowerCase() === 'consent.google.com') {
    const cont = urlObj.searchParams.get('continue');
    if (cont) {
      try {
        const inner = new URL(cont);
        if (isAllowedGoogleMapUrl(inner, false)) return inner;
      } catch {
        // Ignore malformed continue param
      }
    }
  }
  return urlObj;
}

function isValidCoordPair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)));
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let total = 0;
  let out = '';
  try {
    while (total < maxBytes) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      out += decoder.decode(value, {stream: true});
    }
    out += decoder.decode();
  } finally {
    reader.cancel().catch(() => {});
  }
  return out;
}

function extractCoordsAndUrlFromHtml(html: string): {
  redirectUrl?: string;
  coords?: {lat: number; lng: number};
  label?: string;
} {
  const result: {redirectUrl?: string; coords?: {lat: number; lng: number}; label?: string} = {};

  // 1. meta http-equiv="refresh" redirect URL
  const refreshMatch = html.match(/http-equiv=["']refresh["'][^>]*content=["'][^"']*url=([^"'>]+)/i);
  if (refreshMatch?.[1]) {
    result.redirectUrl = decodeHtmlEntities(refreshMatch[1].trim());
  }

  // 2. og:image / staticmap?center=LAT%2CLNG (exact Google Maps pin preview)
  const staticMapMatch = html.match(
    /staticmap\?[^"'>\s]*?center=(-?\d{1,2}(?:\.\d+)?)(?:%2C|,)(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (staticMapMatch) {
    const lat = parseFloat(staticMapMatch[1]);
    const lng = parseFloat(staticMapMatch[2]);
    if (isValidCoordPair(lat, lng)) {
      result.coords = {lat, lng};
    }
  }

  // 3. Fallback: embedded canonical or APP_INITIALIZATION_STATE !3d!4d coordinates
  if (!result.coords) {
    const pinMatch = html.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    if (pinMatch) {
      const lat = parseFloat(pinMatch[1]);
      const lng = parseFloat(pinMatch[2]);
      if (isValidCoordPair(lat, lng)) {
        result.coords = {lat, lng};
      }
    }
  }

  // 4. Fallback: og:url or canonical URL carrying coordinates
  if (!result.redirectUrl) {
    const canonMatch =
      html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i) ??
      html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
    if (canonMatch?.[1]) {
      const candidate = decodeHtmlEntities(canonMatch[1].trim());
      if (candidate.includes('google.') && candidate.includes('/maps')) {
        result.redirectUrl = candidate;
      }
    }
  }

  // 5. Place label from og:title / itemprop="name" (ignore generic "Google Maps")
  const titleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+itemprop=["']name["'][^>]+content=["']([^"']+)["']/i);
  if (titleMatch?.[1]) {
    const title = decodeHtmlEntities(titleMatch[1]).replace(/\s*[-–·|]\s*Google Maps\s*$/i, '').trim();
    if (title && !/^google maps$/i.test(title) && !/^-?\d/.test(title)) {
      result.label = title.split(' · ')[0].trim();
    }
  }

  return result;
}

interface ResolveResult {
  resolvedUrl: string;
  coords?: {lat: number; lng: number};
  label?: string;
}

async function resolveShortGoogleMapUrl(rawUrl: string): Promise<ResolveResult> {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > MAX_URL_LENGTH) {
    throw new Error('Invalid URL input.');
  }

  let current: URL;
  try {
    current = new URL(rawUrl.trim());
  } catch {
    throw new Error('Malformed URL.');
  }

  if (!isAllowedGoogleMapUrl(current, true)) {
    throw new Error('Only Google Maps short links (maps.app.goo.gl or goo.gl/maps) are supported.');
  }

  // Always start over HTTPS
  current.protocol = 'https:';

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HOP_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      if (response.body) response.body.cancel().catch(() => {});
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, current);
      } catch {
        throw new Error('Received invalid redirect target.');
      }

      if (!isAllowedGoogleMapUrl(nextUrl, false)) {
        throw new Error('Redirect target is not an allowed Google Maps domain.');
      }

      nextUrl = unwrapConsentUrl(nextUrl);

      if (hasCoordinatesInUrl(nextUrl.toString())) {
        return {resolvedUrl: nextUrl.toString()};
      }
      current = nextUrl;
      continue;
    }

    // No 302 redirect — inspect bounded HTML for meta refresh, staticmap center, or canonical URL
    const contentType = response.headers.get('content-type') || '';
    if (response.ok && /text\/html/i.test(contentType)) {
      const html = await readBoundedText(response, 256 * 1024);
      const extracted = extractCoordsAndUrlFromHtml(html);

      if (extracted.coords) {
        return {
          resolvedUrl:
            extracted.redirectUrl && extracted.redirectUrl.startsWith('https://')
              ? extracted.redirectUrl
              : current.toString(),
          coords: extracted.coords,
          label: extracted.label,
        };
      }

      if (extracted.redirectUrl) {
        try {
          let nextUrl = new URL(extracted.redirectUrl, current);
          if (isAllowedGoogleMapUrl(nextUrl, false)) {
            nextUrl = unwrapConsentUrl(nextUrl);
            if (hasCoordinatesInUrl(nextUrl.toString())) {
              return {resolvedUrl: nextUrl.toString(), label: extracted.label};
            }
            if (nextUrl.toString() !== current.toString()) {
              current = nextUrl;
              continue;
            }
          }
        } catch {
          // Ignore malformed meta refresh target
        }
      }
    } else if (response.body) {
      response.body.cancel().catch(() => {});
    }

    break;
  }

  const finalStr = current.toString();
  if (isAllowedGoogleMapUrl(current, true) && !hasCoordinatesInUrl(finalStr)) {
    throw new Error(
      'Google did not return coordinates for this short link. Please open it in Google Maps and paste the full address-bar URL or right-click the pin to copy lat, lng.'
    );
  }

  return {resolvedUrl: finalStr};
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '16kb'}));

  const handleResolveMapUrl = async (rawUrl: string, res: express.Response) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      res.status(400).json({ok: false, error: 'Missing map URL.'});
      return;
    }
    try {
      const result = await resolveShortGoogleMapUrl(trimmed);
      res.json({ok: true, ...result});
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to resolve short Google Maps link.';
      res.status(422).json({ok: false, error: message});
    }
  };

  app.post('/api/resolve-map-url', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    await handleResolveMapUrl(rawUrl, res);
  });

  app.get('/api/resolve-map-url', async (req, res) => {
    const rawUrl = typeof req.query?.url === 'string' ? req.query.url : '';
    await handleResolveMapUrl(rawUrl, res);
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shahid Electrical Solar Energy server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
