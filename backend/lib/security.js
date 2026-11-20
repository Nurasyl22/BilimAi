'use strict';

/**
 * HTTPS + browser-hardening for a platform-hosted site.
 *
 * Two jobs:
 *
 *  1. Force HTTPS. Behind a proxy (Render, Railway, Cloudflare, nginx) the app
 *     itself only ever sees plain HTTP on localhost; the browser spoke HTTPS to
 *     the proxy, which reports it in `x-forwarded-proto`. When that header says
 *     "http" we answer with a permanent redirect to the https:// URL instead of
 *     serving the page in the clear. HSTS then keeps the browser on HTTPS for
 *     a year, even if the user types `http://` or follows an old link.
 *
 *  2. Send the security headers a production site is expected to send:
 *     a strict Content-Security-Policy, no MIME sniffing, no framing, no
 *     referrer leaking, no powerful browser APIs, no cross-origin opener.
 *
 * Everything here is a pure function of the request, so it cannot break a
 * route — worst case a header is simply absent (local runs without a proxy).
 */

const HSTS_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/**
 * Content-Security-Policy.
 *
 * `script-src 'self'` is safe here: the pages carry no inline <script> and no
 * on*="" handlers, so nothing legitimate is blocked — but an injected script
 * or a `javascript:` URL cannot run.
 *
 * `style-src` has to allow 'unsafe-inline': the markup uses a handful of
 * style="" attributes and the dashboard/progress scripts set `.style.width`
 * and `.style.color` at runtime. Styles are not a code-execution sink on their
 * own, so this is the standard trade-off for a page of that shape.
 *
 * The Google Fonts entries exist because style.css @imports Inter; drop them
 * together with that @import if the fonts are ever self-hosted.
 */
function contentSecurityPolicy({ https }) {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data:",
    "font-src 'self' https://fonts.gstatic.com",
    "connect-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'"
  ];
  // Only meaningful over TLS: on http://127.0.0.1 it would rewrite every
  // relative asset URL to https://127.0.0.1 and break the local run.
  if (https) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

/** First hop of a comma separated proxy header, lower-cased. */
function firstHeaderValue(req, name) {
  if (!req || !req.headers) return '';
  const raw = req.headers[name];
  if (!raw) return '';
  return String(raw).split(',')[0].trim();
}

/** The scheme the browser actually used, as reported by the proxy. */
function forwardedProto(req) {
  return firstHeaderValue(req, 'x-forwarded-proto').toLowerCase();
}

/** The Host the browser actually asked for (a proxy may rewrite Host). */
function forwardedHost(req) {
  return firstHeaderValue(req, 'x-forwarded-host');
}

/**
 * A host we are willing to put into a Location header.
 *
 * Both `Host` and `X-Forwarded-Host` are attacker controlled on a request that
 * bypasses the proxy, and `Location` is the classic open-redirect sink: a
 * value of `evil.example` or `user@evil.example` would bounce our user off-site
 * with our 308. So the value must look like a bare host[:port] — no scheme, no
 * credentials, no path, no whitespace or control characters — and, when the
 * operator pinned APP_HOSTS, it must also be on that list.
 */
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i;

/** Hosts the operator pinned in APP_HOSTS, lower-cased; empty means "any". */
function allowedHosts() {
  const raw = process.env.APP_HOSTS || '';
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function hostWithoutPort(host) {
  return String(host || '')
    .replace(/:\d+$/, '')
    .toLowerCase();
}

function isValidHost(host) {
  const value = String(host || '');
  if (!value || value.length > 253) return false;
  if (!HOST_RE.test(value)) return false;
  const allow = allowedHosts();
  if (allow.length && !allow.includes(hostWithoutPort(value)) && !allow.includes(value.toLowerCase())) {
    return false;
  }
  return true;
}

/**
 * The host to build a Location from, or '' when nothing trustworthy exists.
 *
 * `X-Forwarded-Host` is preferred over `Host`: the proxy writes it with the
 * name the browser actually used, while `Host` behind a container usually
 * holds the internal address (`internal:10000`), which would produce a
 * redirect to an https:// URL that does not resolve.
 */
function requestHost(req) {
  const candidates = [
    forwardedHost(req),
    (req.headers && req.headers.host) || ''
  ];
  for (const candidate of candidates) {
    if (isValidHost(candidate)) return candidate;
  }
  return '';
}

/** True when the request reached us over TLS (directly or via a proxy). */
function isSecureRequest(req) {
  if (!req) return false;
  const proto = forwardedProto(req);
  if (proto) return proto === 'https';
  return Boolean(req.socket && req.socket.encrypted);
}

/** Files served from the developer's own machine — never force TLS there. */
function isLocalHost(host) {
  const name = String(host || '')
    .replace(/:\d+$/, '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
  if (!name) return true;
  return (
    name === 'localhost' ||
    name === '127.0.0.1' ||
    name === '0.0.0.0' ||
    name === '::1' ||
    name.endsWith('.localhost') ||
    name.endsWith('.local') ||
    name.endsWith('.internal')
  );
}

/**
 * Decide whether this request has to be redirected to HTTPS.
 * `pathname` is passed separately because the platform's health probe is
 * exempt: it may hit the container over plain HTTP and a 308 there would look
 * like a failing deploy.
 */
function shouldForceHttps(req, pathname) {
  if (process.env.FORCE_HTTPS === '0') return false;
  if (pathname === '/api/health') return false;
  const proto = forwardedProto(req);
  if (!proto || proto === 'https') return false;
  const host = requestHost(req);
  if (!host) return false;
  return !isLocalHost(host);
}

/**
 * Answer with 308 Permanent Redirect to the https:// equivalent.
 * Returns true when the request has been handled and the caller must stop.
 *
 * 308 keeps the method and the body, so a POST to http:// the first time is
 * replayed against https:// instead of being silently downgraded to a GET.
 */
function redirectToHttps(req, res, pathname) {
  if (!shouldForceHttps(req, pathname)) return false;
  const host = requestHost(req);
  const raw = req.url || '/';
  const suffix = raw.startsWith('/') ? raw : '/' + raw;
  const target = `https://${host}${suffix}`;
  res.writeHead(308, {
    Location: target,
    'Cache-Control': 'no-store',
    'Content-Length': 0
  });
  res.end();
  return true;
}

/** Attach every hardening header. Call once, right after the HTTPS check. */
function applySecurityHeaders(req, res) {
  const https = isSecureRequest(req);

  res.setHeader('Content-Security-Policy', contentSecurityPolicy({ https }));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

  // HSTS is only sent (and only honoured) over a real TLS connection, and must
  // never be sent from a local http:// run — a browser would then pin
  // localhost to HTTPS and the local server would stop loading.
  if (https) {
    res.setHeader('Strict-Transport-Security', `max-age=${HSTS_MAX_AGE}; includeSubDomains`);
  }
}

module.exports = {
  HSTS_MAX_AGE,
  contentSecurityPolicy,
  forwardedProto,
  forwardedHost,
  requestHost,
  isValidHost,
  isSecureRequest,
  isLocalHost,
  shouldForceHttps,
  redirectToHttps,
  applySecurityHeaders
};
