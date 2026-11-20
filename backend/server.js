'use strict';

/**
 * BilimAI backend — a zero-dependency Node HTTP server.
 *
 * Responsibilities
 *  1. Serves the static frontend from ../frontend
 *  2. Guards every page: if there is no valid session cookie the request is
 *     redirected to /login.html (assets and the login/register pages are public)
 *  3. Exposes the /api/* routes from ./routes/api.js
 *
 * Start with:  node server.js      (or: npm start)
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const { loadDb } = require('./lib/store');
const { SESSION_COOKIE, getSession, parseCookies } = require('./lib/auth');
const { handleApi } = require('./routes/api');
const { redirectToHttps, applySecurityHeaders } = require('./lib/security');

const PORT = Number(process.env.PORT || 4173);
// Bind to all interfaces by default so hosting platforms (Render, Railway,
// Fly.io, Docker) can reach the port from outside the container. A hard-coded
// 127.0.0.1 makes the service visible only to itself, so the platform's port
// scan never succeeds and the deploy hangs. Override with HOST=127.0.0.1 when
// you deliberately want a local-only server.
const HOST = process.env.HOST || '0.0.0.0';
const FRONTEND_DIR = path.resolve(__dirname, '..', 'frontend');

/** Pages that may be opened without a session. */
const PUBLIC_PAGES = new Set(['/login.html', '/register.html']);

/** Where a signed-in user is sent when they open a login page. */
const HOME_PAGE = '/index.html';
const LOGIN_PAGE = '/login.html';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

function isPublicAsset(pathname) {
  return (
    pathname.startsWith('/css/') ||
    pathname.startsWith('/js/') ||
    pathname.startsWith('/assets/') ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt'
  );
}

function redirect(res, location, status = 302) {
  res.writeHead(status, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function sendFile(res, filePath, extraHeaders = {}) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 — файл табылмады');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache',
      ...extraHeaders
    });
    res.end(data);
  });
}

function resolveStatic(pathname) {
  const decoded = decodeURIComponent(pathname);
  const target = path.resolve(FRONTEND_DIR, '.' + decoded);
  // keep requests inside the frontend folder
  if (!target.startsWith(FRONTEND_DIR + path.sep) && target !== FRONTEND_DIR) return null;
  return target;
}

function wantsHtml(req) {
  const accept = String(req.headers.accept || '');
  return accept.includes('text/html') || accept === '';
}

function parseRequestUrl(req) {
  const raw = req.url || '/';
  // Split off the query string manually: `new URL("//x")` treats the leading
  // slashes as a protocol-relative URL and throws, so we avoid it entirely.
  const queryIndex = raw.indexOf('?');
  const pathPart = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const searchPart = queryIndex === -1 ? '' : raw.slice(queryIndex);
  let pathname = pathPart || '/';
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    /* жарамсыз %-кодтау — шикі жолды қалдырамыз */
  }
  // collapse duplicate slashes: "//index.html" → "/index.html"
  pathname = pathname.replace(/\/{2,}/g, '/');
  return { pathname, search: searchPart };
}

async function requestHandler(req, res) {
  const { pathname, search } = parseRequestUrl(req);
  const query = new URLSearchParams(search);

  /* --------------------------------------------------- HTTPS + headers */
  // Both run before anything else: an http:// request is bounced to https://
  // (308, so the method and body survive) and every response — API, page,
  // asset, error — carries the hardening headers.
  if (redirectToHttps(req, res, pathname)) return;
  applySecurityHeaders(req, res);

  /* ------------------------------------------------------------ API */
  if (pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, { pathname, searchParams: query });
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      if (!res.headersSent) {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message || 'Сервер қатесі' }));
      } else {
        res.end();
      }
      if (status >= 500) console.error('[api]', err);
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('405 — әдіс қолдамайды');
    return;
  }

  /* --------------------------------------------------- public assets */
  if (isPublicAsset(pathname)) {
    const target = resolveStatic(pathname);
    if (!target) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('403');
      return;
    }
    sendFile(res, target);
    return;
  }

  /* ------------------------------------------------------ auth guard */
  const token = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
  const session = getSession(token);
  const isLoggedIn = Boolean(session);

  const normalizedPath = pathname === '/' ? HOME_PAGE : pathname;

  if (!isLoggedIn) {
    // any page without a session goes straight to the login screen
    if (PUBLIC_PAGES.has(normalizedPath)) {
      sendFile(res, path.join(FRONTEND_DIR, normalizedPath.slice(1)));
      return;
    }
    redirect(res, LOGIN_PAGE);
    return;
  }

  // signed in: keep them away from the auth screens
  if (PUBLIC_PAGES.has(normalizedPath)) {
    redirect(res, HOME_PAGE);
    return;
  }

  /* ------------------------------------------------------- pages */
  const target = resolveStatic(normalizedPath);
  if (!target) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403');
    return;
  }

  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      if (wantsHtml(req)) {
        redirect(res, HOME_PAGE);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404');
      }
      return;
    }
    sendFile(res, target);
  });
}

function start() {
  loadDb();
  const server = http.createServer((req, res) => {
    requestHandler(req, res).catch((err) => {
      console.error('[server]', err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('500 — сервер қатесі');
      } else {
        res.end();
      }
    });
  });

  server.listen(PORT, HOST, () => {
    // The base URL is only meaningful for a local run; on a hosting platform
    // the public URL is assigned by the platform, not by HOST.
    const local = HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
    console.log('');
    console.log('  BilimAI backend іске қосылды');
    console.log(`  Тыңдап тұр: ${HOST}:${PORT}`);
    console.log(`  Сайт:   http://${local}:${PORT}/`);
    console.log(`  Кіру:   http://${local}:${PORT}/login.html`);
    console.log(`  API:    http://${local}:${PORT}/api/auth/session`);
    console.log('');
    console.log('  Тоқтату үшін Ctrl+C бас.');
    console.log('');
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n  ${PORT} порты бос емес. Басқа порт таңда: $env:PORT=5000; node server.js\n`);
      process.exit(1);
    }
    throw err;
  });

  return server;
}

if (require.main === module) start();

module.exports = { start, requestHandler };
