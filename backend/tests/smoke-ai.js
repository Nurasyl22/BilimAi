'use strict';

/**
 * AI маршруттарының smoke-тесті — нақты AI провайдерінің орнына жергілікті
 * OpenAI-үйлесімді mock-сервер қолданылады (SSE ағынымен).
 *
 * Тексеріледі:
 *   • баптаулар тек ADMIN_GMAIL email-іне ашық (басқа → 403);
 *   • API кілті дерекқорда тек шифрланған түрде сақталады;
 *   • GET/PATCH /api/ai/settings + кілт хинті;
 *   • POST /api/ai/test — mock-серверге ping;
 *   • POST /api/ai/chat — SSE ағынымен дельталар келеді;
 *   • POST /api/ai/notes және /api/ai/quiz — модельден JSON келеді.
 *
 * Іске қосу: node backend/tests/smoke-ai.js
 */

const http = require('http');
const assert = require('assert');
const path = require('path');

/* ---------- store дублі (require cache арқылы) ---------- */
const storePath = require.resolve(path.join(__dirname, '..', 'lib', 'store.js'));
const memDb = { users: [], sessions: {}, progress: {}, aiSettings: null, meta: { version: 2 } };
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

/* ---------- OpenAI-үйлесімді mock AI сервері ---------- */
function sseChunk(content) {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
}

function startMockAi() {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const auth = String(req.headers.authorization || '');
      if (auth !== 'Bearer test-key-9876') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'bad key' } }));
        return;
      }

      let prompt = '';
      try {
        const json = JSON.parse(body);
        prompt = json.messages.map((m) => m.content).join(' ');
      } catch {
        prompt = '';
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store'
      });

      let answer;
      if (prompt.includes('"terms"')) {
        answer = JSON.stringify({
          terms: [
            { term: 'Хлорофилл', meaning: 'Жарықты ұстайтын жасыл пигмент' },
            { term: 'Глюкоза', meaning: 'Процесс нәтижесінде түзілетін қант' }
          ],
          summary: 'Фотосинтез — жарық энергиясымен қоректік зат жасау процесі.',
          memory: 'Жапырақты кішкентай ас үй деп елестет.'
        });
      } else if (prompt.includes('тест сұрағын құр') || prompt.includes('тест сұрақтарын')) {
        answer = JSON.stringify({
          questions: [
            { q: 'Фотосинтез қайда жүреді?', options: ['Ядрода', 'Хлоропластта', 'Митохондрида', 'Рибосомада'], correct: 1 }
          ]
        });
      } else {
        answer = 'Фотосинтез — өсімдіктердің жарық энергиясын қолданып, қоректік зат жасауы.';
      }

      // жауапты 3 дельтамен ағызамыз (SSE)
      const third = Math.ceil(answer.length / 3);
      res.write(sseChunk(answer.slice(0, third)));
      res.write(sseChunk(answer.slice(third, third * 2)));
      res.write(sseChunk(answer.slice(third * 2)));
      res.write('data: [DONE]\n\n');
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/* ---------- HTTP көмекшілері ---------- */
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
            /* SSE/html */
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

function sseDeltas(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const json = JSON.parse(payload);
      if (json.type === 'delta') out.push(json.delta);
    } catch {
      /* бос жол */
    }
  }
  return out;
}

/* ---------- тесттер ---------- */
(async () => {
  const mockAi = await startMockAi();
  const mockPort = mockAi.address().port;

  const server = await start();
  const port = server.address().port;

  let passed = 0;
  const ok = (name) => {
    passed += 1;
    console.log(`  ✓ ${name}`);
  };

  /* 1. оқушы тіркеледі */
  const studentEmail = `ai-student+${Date.now()}@test.kz`;
  const reg = await request(port, 'POST', '/api/auth/register', {
    body: { name: 'AI Student', email: studentEmail, password: 'secret123', language: 'kk' }
  });
  assert.strictEqual(reg.status, 201);
  const studentCookie = cookieOf(reg);
  ok('оқушы тіркелді');

  /* 2. оқушыға баптаулар жабық (оқушыны тіркегенше ADMIN_GMAIL бос тұруы керек) */
  delete process.env.ADMIN_GMAIL;
  const forbidden = await request(port, 'GET', '/api/ai/settings', { cookie: studentCookie });
  assert.strictEqual(forbidden.status, 403);
  ok('баптаулар әкімші email-сіз кез келгенге → 403');

  /* 3. бапталмаған кезде чат → 503 AI_NOT_CONFIGURED */
  const notConfigured = await request(port, 'POST', '/api/ai/chat', {
    cookie: studentCookie,
    body: { prompt: 'Сәлем' }
  });
  assert.strictEqual(notConfigured.status, 503);
  assert.strictEqual(notConfigured.json.code, 'AI_NOT_CONFIGURED');
  ok('бапталмаған чат → 503 AI_NOT_CONFIGURED');

  /* 3b. сессияда isAdmin=false */
  const sessStudent = await request(port, 'GET', '/api/auth/session', { cookie: studentCookie });
  assert.strictEqual(sessStudent.json.isAdmin, false);
  ok('оқушы сессиясында isAdmin=false');

  /* 4. әкімші тіркеледі — email ADMIN_GMAIL-де тұрады (рөл ұғымы жоқ) */
  const adminEmail = `ai-admin+${Date.now()}@test.kz`;
  process.env.ADMIN_GMAIL = adminEmail;
  const regAdmin = await request(port, 'POST', '/api/auth/register', {
    body: { name: 'AI Admin', email: adminEmail, password: 'secret123', language: 'kk' }
  });
  assert.strictEqual(regAdmin.status, 201);
  const adminCookie = cookieOf(regAdmin);
  assert.strictEqual(regAdmin.json.isAdmin, true, 'register жауабында isAdmin=true болуы керек');
  ok('әкімші тіркелді (ADMIN_GMAIL арқылы, рөлсіз)');

  /* 5. әкімші баптауларды сақтайды — API кілтімен */
  const saved = await request(port, 'PATCH', '/api/ai/settings', {
    cookie: adminCookie,
    body: {
      baseUrl: `http://127.0.0.1:${mockPort}/v1`,
      model: 'mock-model-1',
      apiKey: 'test-key-9876',
      temperature: 0.5,
      maxTokens: 512
    }
  });
  assert.strictEqual(saved.status, 200);
  assert.strictEqual(saved.json.settings.model, 'mock-model-1');
  assert.strictEqual(saved.json.settings.hasApiKey, true);
  assert.strictEqual(saved.json.settings.apiKeyHint, '••••9876');
  assert.strictEqual(saved.json.missing.length, 0);
  assert.ok(!('apiKey' in saved.json.settings), 'жауапта apiKey өрісі болмауы керек');
  ok('баптаулар сақталды (кілт хинтпен, ашық кілтсіз)');

  /* 6. кілт дерекқорда тек шифрланған */
  const storedEnc = memDb.aiSettings.apiKeyEncrypted;
  assert.ok(storedEnc.startsWith('v1:'), 'кілт v1:iv:tag:... форматында');
  assert.ok(!storedEnc.includes('test-key-9876'), 'ашық кілт дерекқорда болмауы керек');
  ok('API кілті дерекқорда AES-256-GCMмен шифрланған');

  /* 7. оқушы сақталған баптауларды оқи алмайды, бірақ чат істейді */
  const chat = await request(port, 'POST', '/api/ai/chat', {
    cookie: studentCookie,
    body: { prompt: 'Фотосинтез дегеніміз не?', lang: 'kk' }
  });
  assert.strictEqual(chat.status, 200);
  const deltas = sseDeltas(chat.text);
  assert.ok(deltas.length >= 2, `SSE дельталар келуі керек (келді: ${deltas.length})`);
  const full = deltas.join('');
  assert.ok(full.includes('Фотосинтез'), 'жауапта модель мәтіні болуы керек');
  ok(`чат SSE ағынымен жұмыс істейді (${deltas.length} дельта)`);

  /* 8. байланыс тесті */
  const test = await request(port, 'POST', '/api/ai/test', { cookie: adminCookie });
  assert.strictEqual(test.status, 200);
  assert.strictEqual(test.json.ok, true);
  ok('POST /api/ai/test → 200 (mock провайдер жауап берді)');

  /* 9. конспект */
  const notes = await request(port, 'POST', '/api/ai/notes', {
    cookie: studentCookie,
    body: { topic: 'Фотосинтез', subject: 'biology', level: 'school', lang: 'kk' }
  });
  assert.strictEqual(notes.status, 200);
  assert.ok(Array.isArray(notes.json.note.terms) && notes.json.note.terms.length >= 2);
  assert.ok(notes.json.note.summary.length > 5);
  ok('конспект модельден JSON түрінде келді');

  /* 10. тест сұрақтары */
  const quiz = await request(port, 'POST', '/api/ai/quiz', {
    cookie: studentCookie,
    body: { topic: 'Фотосинтез', count: 5, lang: 'kk' }
  });
  assert.strictEqual(quiz.status, 200);
  assert.strictEqual(quiz.json.questions.length, 1);
  assert.strictEqual(quiz.json.questions[0].correct, 1);
  ok('тест сұрақтары модельден келді');

  /* 11. кілт ауыстыру: бос мән кілтті өшіреді */
  const cleared = await request(port, 'PATCH', '/api/ai/settings', {
    cookie: adminCookie,
    body: { apiKey: '' }
  });
  assert.strictEqual(cleared.status, 200);
  assert.strictEqual(cleared.json.settings.hasApiKey, false);
  const brokenChat = await request(port, 'POST', '/api/ai/chat', {
    cookie: studentCookie,
    body: { prompt: 'Сәлем' }
  });
  assert.strictEqual(brokenChat.status, 503);
  ok('кілтті өшіру → чат қайта 503');

  /* 12. дұрыс емес кілт → провайдер қатесі нақты қайтарылады */
  await request(port, 'PATCH', '/api/ai/settings', {
    cookie: adminCookie,
    body: { apiKey: 'wrong-key' }
  });
  const badKey = await request(port, 'POST', '/api/ai/test', { cookie: adminCookie });
  assert.strictEqual(badKey.status, 502);
  assert.ok(badKey.json.error.includes('401'), 'провайдер қатесі көрінуі керек');
  ok('дұрыс емес кілт → нақты қате хабарламасы (дайын жауап жоқ)');

  await new Promise((resolve) => server.close(resolve));
  mockAi.close();
  delete process.env.ADMIN_GMAIL;
  console.log(`\nAI SMOKE OK: ${passed}/13 өтті`);
  process.exit(0);
})().catch((err) => {
  console.error('\nAI SMOKE FAIL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
