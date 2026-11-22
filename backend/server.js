'use strict';

/**
 * BilimAI backend — zero-dependency Node HTTP server.
 *
 * Бұл сервер тек хостингте істейді (Render / Railway / Fly.io / Docker):
 *
 *  1. `frontend/` бумасын өзі береді — бөлек static хостинг керек емес;
 *  2. әр бетті күзетеді: сессия cookie-сі жоқ сұраныс /login.html-ге барады
 *     (активтер мен кіру/тіркелу беттері ашық);
 *  3. `./routes/api.js` ішіндегі /api/* маршруттарын орындайды;
 *  4. деректі PostgreSQL-де (Neon) сақтайды — сервердің дискісіне емес.
 *
 * Іске қосу: платформа `npm start` шақырады, PORT/DATABASE_URL ортадан келеді.
 */

require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });

const http = require('http');
const fs = require('fs');
const path = require('path');

const store = require('./lib/store');
const { SESSION_COOKIE, getSession, parseCookies } = require('./lib/auth');
const { handleApi } = require('./routes/api');
const { handleAiRoutes } = require('./routes/ai');

const rawPort = Number(process.env.PORT);
const PORT = Number.isInteger(rawPort) && rawPort > 0 && rawPort < 65536 ? rawPort : 8080;

/**
 * Контейнер сыртынан қосылу үшін әр интерфейске тыңдау міндетті.
 * Егер тек 127.0.0.1-ге тыңдасақ, процесс «іске қосылды» дейді, бірақ
 * платформаның проксиі «connection refused» алады — деплойдың ең жиі ақауы.
 * Сондықтан әдепкі мән әрқашан 0.0.0.0.
 */
const HOST = process.env.HOST || '0.0.0.0';
const FRONTEND_DIR = path.resolve(__dirname, '..', 'frontend');

/** Платформа өзі сұрайтын домен (журналдарда көрсету үшін). */
const PUBLIC_URL = String(
  process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || process.env.APP_URL || ''
).replace(/\/+$/, '');

/** Сессиясыз ашылатын беттер. */
const PAGE_FILES = new Map([
  ['/about', 'about.html'], ['/achievements', 'achievements.html'], ['/activities', 'activities.html'], ['/career', 'career.html'], ['/dashboard', 'dashboard.html'], ['/index', 'index.html'],
  ['/game-history', 'game-history.html'], ['/login', 'login.html'], ['/notes', 'notes.html'], ['/profile', 'profile.html'], ['/plan', 'plan.html'],
  ['/progress', 'progress.html'], ['/quiz', 'quiz.html'], ['/register', 'register.html'],
  ['/tutor', 'tutor.html'], ['/explain', 'explain.html']
]);

// UUID pattern for /quiz/<uuid> routes
const UUID_REGEX = /^\/quiz\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const PUBLIC_PAGES = new Set(['/login', '/register', '/index', '/activities', '/', '/login.html', '/register.html', '/index.html']);

/** Кірген қолданушыны кіру бетінен қайда жібереміз. */
const HOME_PAGE = '/dashboard';
const LANDING_PAGE = '/index';
const LOGIN_PAGE = '/login';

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
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function isPublicAsset(pathname) {
  return (
    pathname.startsWith('/css/') ||
    pathname.startsWith('/js/') ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/images/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.svg' ||
    pathname === '/robots.txt' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/sw.js' ||
    pathname === '/.well-known/security.txt' ||
    pathname === '/.well-known/assetlinks.json'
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
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // "%100" немесе жалғыз "%" — шешілмейтін жол файл емес, және оны
    // path.resolve-ке беруге болмайды (ол 500 қайтарар еді).
    return null;
  }
  if (decoded.includes('\0')) return null;
  const target = path.resolve(FRONTEND_DIR, '.' + decoded);
  // сұраныс frontend бумасынан шықпауы керек
  if (!target.startsWith(FRONTEND_DIR + path.sep) && target !== FRONTEND_DIR) return null;
  return target;
}

function wantsHtml(req) {
  const accept = String(req.headers.accept || '');
  return accept.includes('text/html') || accept === '';
}

function parseRequestUrl(req) {
  const raw = req.url || '/';
  // Query-ді қолмен бөлеміз: `new URL("//x")` бастапқы қос қиғашты протокол
  // деп түсініп, exception лақтырады, сол себепті оны мүлдем қолданбаймыз.
  const queryIndex = raw.indexOf('?');
  const pathPart = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const searchPart = queryIndex === -1 ? '' : raw.slice(queryIndex);
  let pathname = pathPart || '/';
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    /* жарамсыз %-кодтау — шикі жолды қалдырамыз */
  }
  // қайталанған қиғаштарды біріктіреміз: "//index.html" → "/index.html"
  pathname = pathname.replace(/\/{2,}/g, '/');
  return { pathname, search: searchPart };
}

async function requestHandler(req, res) {
  const { pathname, search } = parseRequestUrl(req);
  const query = new URLSearchParams(search);

  /* --------------------------------------------------- method guard */
  // Бұл сервер тек GET/HEAD (беттер, активтер, health) және төмендегі API
  // әдістеріне жауап береді. CONNECT/TRACE-ті проксилер мен сканерлер жібереді:
  // оларға статус жолымен жауап беру сокетті тәртіпті ұстайды, әйтпесе клиент
  // платформаның таймаутына дейін ілініп қалады.
  if (req.method === 'CONNECT' || req.method === 'TRACE') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD, POST, PATCH, DELETE' });
    res.end('405 — әдіс қолдамайды');
    return;
  }

  /* --------------------------------------------------------- health */
  // Платформалар (Render, Railway, Fly, Docker, балансерлер) осы жолдарды
  // тексереді және redirect-ті «өлі» деп санайды. Сондықтан олар сессиясыз,
  // барлық күзеттен бұрын 200 қайтаруы керек. Дерекқор да тексеріледі:
  // дерекқор жоқ сервер — шын мәнінде жұмыс істемейтін сервер.
  if (pathname === '/health' || pathname === '/healthz' || pathname === '/api/health') {
    const dbOk = await store.ping();
    const body = JSON.stringify({
      ok: dbOk,
      status: dbOk ? 'up' : 'degraded',
      database: dbOk ? 'connected' : 'unreachable',
      uptime: Math.round(process.uptime()),
      version: 2
    });
    res.writeHead(dbOk ? 200 : 503, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  // Cookie пайдаланатын өзгерту сұраныстарында бөтен сайттан жіберілген
  // Origin мен Fetch Metadata-ны қабылдамау — SameSite cookie-ге қосымша CSRF тосқауылы.
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(req.method || '').toUpperCase())) {
    const origin = String(req.headers.origin || '').trim();
    const site = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
    let originHost = '';
    try { originHost = origin ? new URL(origin).host.toLowerCase() : ''; } catch { originHost = 'invalid'; }
    const requestHost = String(req.headers.host || '').toLowerCase();
    if ((origin && originHost !== requestHost) || site === 'cross-site') {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: 'Қауіпсіздік тексеруі өтпеді. Бетті жаңартып қайталап көр.' }));
      return;
    }
  }

  /* ------------------------------------------------------------ API */
  if (pathname.startsWith('/api/ai/')) {
    try {
      await handleAiRoutes(req, res, { pathname, searchParams: query });
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      if (!res.headersSent) {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message || 'Сервер қатесі' }));
      } else {
        try {
          res.write(`data: ${JSON.stringify({ type: 'error', error: err.message || 'Сервер қатесі' })}\n\n`);
          res.write('data: [DONE]\n\n');
          res.end();
        } catch {
          /* ағын үзілген */
        }
      }
      if (status >= 500) console.error('[api:ai]', err);
    }
    return;
  }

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

  const normalizedPath = pathname === '/' ? LANDING_PAGE : pathname;

  // Handle /quiz/<uuid> routes - serve quiz.html for any UUID path
  const uuidMatch = UUID_REGEX.exec(pathname);
  const isQuizUuidRoute = Boolean(uuidMatch);
  let pagePath;
  if (isQuizUuidRoute) {
    pagePath = 'quiz.html';
  } else {
    pagePath = PAGE_FILES.has(normalizedPath)
      ? PAGE_FILES.get(normalizedPath)
      : PAGE_FILES.get(normalizedPath.replace(/\.html$/, '')) || normalizedPath.slice(1);
  }

  if (!isLoggedIn) {
    // сессиясыз: лендинг, кіру, тіркелу ашық; қалғаны — кіру экранына
    if (PUBLIC_PAGES.has(normalizedPath)) {
      sendFile(res, path.join(FRONTEND_DIR, pagePath));
      return;
    }
    redirect(res, LOGIN_PAGE);
    return;
  }

  // кірген қолданушыны кіру/тіркелу экрандарынан ұстап қаламыз;
  // лендингке де рұқсат бар — қалауы бойынша қарап шыға алады
  if (normalizedPath !== LANDING_PAGE && normalizedPath !== '/activities' && PUBLIC_PAGES.has(normalizedPath)) {
    redirect(res, HOME_PAGE);
    return;
  }

  /* ------------------------------------------------------- pages */
  const target = resolveStatic('/' + pagePath);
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

async function start() {
  // Дерекқорға қосылу — тыңдауды бастамас бұрын. Егер бұл сәтсіз болса,
  // процесс анық хабарламамен тоқтайды (init ішінде process.exit).
  await store.init();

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

  // Node оларды жеке оқиға ретінде береді, requestHandler-ге келмейді.
  // Тыңдаушысыз қосылым үнсіз үзіледі, оны платформаның тексеруі мен браузер
  // «connection reset / сайт қолжетімсіз» деп көрсетеді.
  server.on('connect', (req, socket) => {
    socket.end('HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });
  server.on('upgrade', (req, socket) => {
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });
  server.on('clientError', (err, socket) => {
    if (!socket.writable || err.code === 'ECONNRESET') {
      socket.destroy();
      return;
    }
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, resolve);
  });

  const base = PUBLIC_URL || `http://${HOST}:${PORT}`;
  console.log('');
  console.log('  BilimAI backend іске қосылды');
  console.log(`  Тыңдау:   ${HOST}:${PORT}`);
  console.log(`  Сайт:     ${base}/`);
  console.log(`  Лендинг:  ${base}/ (қоғамдық)`);
  console.log(`  Кіру:     ${base}/login.html`);
  console.log(`  Health:   ${base}/health`);
  console.log(`  Дерекқор: PostgreSQL (app_state)`);

  // AI баптаулары тек орта айнымалылардан келеді — журналда тек күйін көрсетеміз.
  const aiConfigured = Boolean(
    String(process.env.AI_BASE_URL || '').trim() &&
      String(process.env.AI_MODEL || '').trim() &&
      String(process.env.AI_API_KEY || '').trim()
  );
  if (aiConfigured) {
    console.log(`  AI:       ${String(process.env.AI_MODEL || '').trim()} (env арқылы бапталған)`);
  } else {
    console.log(`  AI:       БАПТАЛМАҒАН — AI_BASE_URL, AI_MODEL, AI_API_KEY керек (HOSTING.md, 5a)`);
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n  ${PORT} порты бос емес.\n`);
      process.exit(1);
    }
    if (err.code === 'EACCES') {
      console.error(`\n  ${PORT} портына рұқсат жоқ.\n`);
      process.exit(1);
    }
    throw err;
  });

  // Платформа контейнерді SIGTERM-мен тоқтатады: аяқталмаған жазуларды
  // дерекқорға жеткізіп, портты босатамыз — әйтпесе соңғы өзгеріс жоғалады.
  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`\n  ${signal} — сервер жабылып жатыр…`);
    server.close(async () => {
      try {
        await store.close();
      } catch (err) {
        console.error('[server] жабыларда дерекқор жазуын аяқтау мүмкін болмады:', err.message);
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[server] іске қосу сәтсіз:', err);
    process.exit(1);
  });
}

module.exports = { start, requestHandler };
