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
  return (
    /!3d-?\d{1,2}(?:\.\d+)?!4d-?\d{1,3}(?:\.\d+)?/.test(rawUrl) ||
    /@-?\d{1,2}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?/.test(rawUrl) ||
    /[?&](?:q|query|ll|destination|center)=-?\d{1,2}(?:\.\d+)?(?:%2C|,)-?\d{1,3}(?:\.\d+)?/i.test(rawUrl)
  );
}

async function resolveShortGoogleMapUrl(rawUrl: string): Promise<string> {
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
          'User-Agent': 'Mozilla/5.0 (compatible; ShahidSolarLinkResolver/1.0)',
          Accept: 'text/html',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    // Cancel body immediately — we only inspect the redirect Location header
    if (response.body) {
      response.body.cancel().catch(() => {});
    }

    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, current);
      } catch {
        throw new Error('Received invalid redirect target.');
      }

      if (!isAllowedGoogleMapUrl(nextUrl, false)) {
        throw new Error('Redirect target is not an allowed Google Maps domain.');
      }

      if (hasCoordinatesInUrl(nextUrl.toString())) {
        return nextUrl.toString();
      }
      current = nextUrl;
      continue;
    }

    return current.toString();
  }

  return current.toString();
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
      const resolvedUrl = await resolveShortGoogleMapUrl(trimmed);
      res.json({ok: true, resolvedUrl});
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
