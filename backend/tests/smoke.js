'use strict';

/**
 * Smoke-тест: сервер қабатын нақты дерекқорсыз тексеру.
 *
 * lib/store модулі инмемориялық дубльмен алмастырылады (require cache),
 * ал HTTP қабаты (server.js + routes/api.js + auth.js) нақты жұмыс істейді.
 * Тексеріледі: health, бет күзеті (redirect), register → session,
 * login → session, progress сақтау, қорғалған бет.
 *
 * Іске қосу:  node backend/tests/smoke.js
 */

const http = require('http');
const assert = require('assert');
const path = require('path');

/* ---------- store дубльі (require cache арқылы) ---------- */
const storePath = require.resolve(path.join(__dirname, '..', 'lib', 'store.js'));
let memDb = { users: [], sessions: {}, progress: {}, meta: { version: 2 } };
let dbReady = false;

require.cache[storePath] = {
  id: storePath,
  filename: storePath,
  loaded: true,
  exports: {
    init: async () => {
      dbReady = true;
      return memDb;
    },
    loadDb: () => {
      if (!dbReady) throw new Error('not initialized');
      return memDb;
    },
    saveDb: async () => true,
    flush: async () => {},
    ping: async () => true,
    status: () => ({ ready: dbReady, database: 'connected' }),
    close: async () => {},
    STATE_KEY: 'bilimai:db'
  }
};

const { start } = require(path.join(__dirname, '..', 'server.js'));

function request(port, method, reqPath, { body, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method,
        path: reqPath,
        headers: {
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
          Accept: '*/*'
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            /* html/plain */
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json, setCookie: res.headers['set-cookie'] });
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function cookieOf(res) {
  const raw = res.setCookie && res.setCookie[0];
  assert.ok(raw, 'Set-Cookie жоқ');
  return raw.split(';')[0];
}

(async () => {
  const server = await start();
  const addr = server.address();
  const base = `http://127.0.0.1:${addr.port}`;

  let passed = 0;
  const ok = (name) => {
    passed += 1;
    console.log(`  ✓ ${name}`);
  };

  /* 1. health */
  const health = await request(addr.port, 'GET', '/health');
  assert.strictEqual(health.status, 200);
  assert.strictEqual(health.json.ok, true);
  assert.strictEqual(health.json.database, 'connected');
  ok(`health 200 (${base}/health)`);

  /* 2. күзет: сессиясыз қорғалған бет → login (лендинг index.html қоғамдық) */
  const guard = await request(addr.port, 'GET', '/dashboard.html');
  assert.strictEqual(guard.status, 302);
  assert.match(guard.headers.location, /login\.html/);
  ok('күзет: сессиясыз dashboard.html → 302 login.html');

  /* 2b. лендинг сессиясыз ашық */
  const landing = await request(addr.port, 'GET', '/index.html');
  assert.strictEqual(landing.status, 200);
  ok('лендинг index.html сессиясыз 200 (қоғамдық)');

  /* 3. кіру беті ашық */
  const loginPage = await request(addr.port, 'GET', '/login.html');
  assert.strictEqual(loginPage.status, 200);
  assert.ok(loginPage.text.includes('<!DOCTYPE html>'));
  ok('login.html ашық 200');

  /* 4. актив ашық */
  const css = await request(addr.port, 'GET', '/css/style.css');
  assert.strictEqual(css.status, 200);
  ok('css/style.css ашық 200');

  /* 5. тіркелу */
  const email = `smoke+${Date.now()}@test.kz`;
  const reg = await request(addr.port, 'POST', '/api/auth/register', {
    body: { name: 'Smoke Test', email, password: 'secret123', grade: '10', language: 'kk' }
  });
  assert.strictEqual(reg.status, 201);
  assert.strictEqual(reg.json.ok, true);
  assert.strictEqual(reg.json.user.email, email);
  const authCookie = cookieOf(reg);
  ok(`register 201 (+cookie) ${email}`);

  /* 6. сессия cookie арқылы жұмыс істейді */
  const sess = await request(addr.port, 'GET', '/api/auth/session', { cookie: authCookie });
  assert.strictEqual(sess.status, 200);
  assert.strictEqual(sess.json.authenticated, true);
  assert.strictEqual(sess.json.user.email, email);
  ok('session: authenticated=true');

  /* 7. кірген қолданушы login бетінен dashboard-ке бағытталады */
  const loggedInGuard = await request(addr.port, 'GET', '/login.html', { cookie: authCookie });
  assert.strictEqual(loggedInGuard.status, 302);
  assert.match(loggedInGuard.headers.location, /dashboard\.html/);
  ok('күзет: кірген қолданушы login → 302 dashboard.html');

  /* 8. қорғалған бет cookie арқылы ашылады */
  const home = await request(addr.port, 'GET', '/dashboard.html', { cookie: authCookie });
  assert.strictEqual(home.status, 200);
  ok('dashboard.html cookie арқылы 200');

  /* 9. прогресс сақтау */
  const quiz = await request(addr.port, 'POST', '/api/progress', {
    cookie: authCookie,
    body: { score: 8, total: 10, grade: 9, subject: 'Физика', topic: 'Ньютон заңдары' }
  });
  assert.strictEqual(quiz.status, 201);
  assert.strictEqual(quiz.json.entry.grade, 9);
  assert.strictEqual(quiz.json.entry.subject, 'Физика');
  assert.strictEqual(quiz.json.entry.topic, 'Ньютон заңдары');
  assert.strictEqual(quiz.json.progress.quizzes.length, 1);
  assert.strictEqual(quiz.json.progress.points, 80);
  ok('progress POST 201 (points=80)');

  const goals = await request(addr.port, 'POST', '/api/goals', {
    cookie: authCookie,
    body: { dailyMinutes: 30, weeklyTests: 5 }
  });
  assert.strictEqual(goals.status, 200);
  assert.strictEqual(goals.json.progress.goals.dailyMinutes, 30);
  assert.strictEqual(goals.json.progress.goals.weeklyTests, 5);
  ok('оқу мақсаты сақталды (30 минут, аптасына 5 тест)');

  /* 10. қайталанған email → 409 */
  const dup = await request(addr.port, 'POST', '/api/auth/register', {
    body: { name: 'Smoke Test', email, password: 'secret123' }
  });
  assert.strictEqual(dup.status, 409);
  ok('register дубликат → 409');

  /* 11. қате пароль → 401 */
  const badLogin = await request(addr.port, 'POST', '/api/auth/login', {
    body: { email, password: 'wrong-pass' }
  });
  assert.strictEqual(badLogin.status, 401);
  ok('login қате пароль → 401');

  /* 12. дұрыс пароль → 200 */
  const goodLogin = await request(addr.port, 'POST', '/api/auth/login', {
    body: { email, password: 'secret123', remember: true }
  });
  assert.strictEqual(goodLogin.status, 200);
  assert.ok(cookieOf(goodLogin));
  ok('login дұрыс → 200');

  /* 13. profile PATCH */
  const patch = await request(addr.port, 'PATCH', '/api/profile', {
    cookie: authCookie,
    body: { name: 'Smoke Өзгерген', city: 'Астана' }
  });
  assert.strictEqual(patch.status, 200);
  assert.strictEqual(patch.json.user.name, 'Smoke Өзгерген');
  ok('profile PATCH 200');

  /* 14. logout */
  const out = await request(addr.port, 'POST', '/api/auth/logout', { cookie: authCookie });
  assert.strictEqual(out.status, 200);
  const after = await request(addr.port, 'GET', '/api/auth/session', { cookie: authCookie });
  assert.strictEqual(after.json.authenticated, false);
  ok('logout → session authenticated=false');

  /* 15. жарамсыз жол → 403/404, 500 емес */
  const traversal = await request(addr.port, 'GET', '/..%2f..%2fbackend%2fserver.js');
  assert.ok(traversal.status === 403 || traversal.status === 404 || traversal.status === 302, `traversal: ${traversal.status}`);
  ok(`path traversal қорғалған (${traversal.status})`);

  await new Promise((resolve) => server.close(resolve));
  // Тіркелген санын нақты тексереміз: тексеру үнсіз қосылып/алынып қалса,
  // «16/15 өтті» деген сияқты жаңылыстыратын есеп шықпауы үшін.
  const EXPECTED = 17;
  assert.strictEqual(passed, EXPECTED, `күтілген тексеру саны ${EXPECTED}, орындалды ${passed}`);
  console.log(`\nSMOKE OK: ${passed}/${EXPECTED} өтті`);
  process.exit(0);
})().catch((err) => {
  console.error('\nSMOKE FAIL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
