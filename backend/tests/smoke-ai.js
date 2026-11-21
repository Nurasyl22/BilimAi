'use strict';

/**
 * AI маршруттарының smoke-тесті — нақты AI провайдерінің орнына жергілікті
 * OpenAI-үйлесімді mock-сервер қолданылады (SSE ағынымен).
 *
 * Баптаулар ТЕК орта айнымалылардан келеді: AI_BASE_URL, AI_MODEL, AI_API_KEY.
 *
 * Тексеріледі:
 *   • баптаулар env-ден оқылады (AI_TEMPERATURE/AI_MAX_TOKENS қоса);
 *   • бапталмаған кезде чат/notes/quiz → 503 AI_NOT_CONFIGURED;
 *   • POST /api/ai/chat — SSE ағынымен дельталар келеді;
 *   • POST /api/ai/notes және /api/ai/quiz — модельден JSON келеді;
 *   • провайдер қатесі (дұрыс емес кілт) нақты хабарламамен қайтарылады.
 *
 * Іске қосу: node backend/tests/smoke-ai.js
 */

const http = require('http');
const assert = require('assert');
const path = require('path');

/* ---------- store дублі (require cache арқылы) ---------- */
const storePath = require.resolve(path.join(__dirname, '..', 'lib', 'store.js'));
const memDb = { users: [], sessions: {}, progress: {}, chats: {}, meta: { version: 2 } };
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
    getAiUsage: async () => ({ requests: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0 }),
    reserveAiUsage: async ({ inputTokens, outputTokens, estimatedCostUsd }) => ({
      ok: true,
      usage: { requests: 1, inputTokens, outputTokens, estimatedCostUsd },
      global: { requests: 1, inputTokens, outputTokens, estimatedCostUsd }
    }),
    addAiUsage: async () => true,
    flush: async () => {},
    ping: async () => true,
    status: () => ({ ready: dbReady, database: 'connected' }),
    close: async () => {},
    STATE_KEY: 'bilimai:db'
  }
};

// Лимиттер модуль жүктелгенде оқылады — тесттің өзі оларға тірелмеуі үшін
// (бір минутта 6 сұраныс) алдын ала жоғары мән орнатамыз.
process.env.AI_MINUTE_REQUEST_LIMIT_USER = '100';
process.env.AI_MINUTE_REQUEST_LIMIT_IP = '1000';

const { start } = require(path.join(__dirname, '..', 'server.js'));

/* ---------- OpenAI-үйлесімді mock AI сервері ---------- */
function sseChunk(content, finishReason) {
  const choice = { delta: { content } };
  if (finishReason) choice.finish_reason = finishReason;
  return `data: ${JSON.stringify({ choices: [choice] })}\n\n`;
}

function startMockAi() {
  // «Қайталау» тақырыбында бірінші жауап бұзық, екіншісі дұрыс болады —
  // сервердің өз бетінше қайта сұрауын тексереміз.
  const attemptsByKey = new Map();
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
      let askedJson = false;
      try {
        const json = JSON.parse(body);
        prompt = json.messages.map((m) => m.content).join(' ');
        askedJson = Boolean(json.response_format);
      } catch {
        prompt = '';
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store'
      });

      let answer;
      let finishReason = 'stop';
      // Модель кейде ```json қоршауын, // түсініктемені және соңғы үтірді
      // қосып жібереді — тақырып «Пифагор» болса, дәл сондай жауап қайтарамыз.
      const sloppy = prompt.includes('Пифагор');
      // max_tokens шегінде кесілген жауап.
      const truncated = prompt.includes('Кесілген');
      // Бірінші әрекетте мүлдем JSON емес мәтін.
      const retry = prompt.includes('Қайталау');
      const key = retry ? 'retry' : '';
      if (retry) attemptsByKey.set(key, (attemptsByKey.get(key) || 0) + 1);

      if (retry && attemptsByKey.get(key) === 1) {
        answer = 'Кешіріңіз, мен қазір JSON құра алмаймын.';
      } else if (prompt.includes('"terms"')) {
        answer = sloppy
          ? '```json\n{\n  "terms": [\n    {"term": "Гипотенуза", "meaning": "Тік бұрышқа қарсы қабырға"},\n    {"term": "Катет", "meaning": "Тік бұрыш жасайтын қабырға"},\n  ], // 2 элемент\n  "summary": "Пифагор теоремасы тікбұрышты үшбұрышқа қатысты.",\n  "memory": "a² + b² = c²",\n}\n```'
          : JSON.stringify({
              terms: [
                { term: 'Хлорофилл', meaning: 'Жарықты ұстайтын жасыл пигмент' },
                { term: 'Глюкоза', meaning: 'Процесс нәтижесінде түзілетін қант' }
              ],
              summary: 'Фотосинтез — жарық энергиясымен қоректік зат жасау процесі.',
              memory: 'Жапырақты кішкентай ас үй деп елестет.'
            });
      } else if (prompt.includes('тест сұрағын құр') || prompt.includes('тест сұрақтарын')) {
        if (truncated) {
          // Екі сұрақ толық, үшіншісі жартылай — модель шекке жетіп үзілді.
          answer = '{"questions": ['
            + '{"q": "Кесілген бірінші сұрақ?", "options": ["A", "B", "C", "D"], "correct": 2}, '
            + '{"q": "Кесілген екінші сұрақ?", "options": ["A", "B", "C", "D"], "correct": 1}, '
            + '{"q": "Кесілген үшінші сұрақ?", "options": ["A", "B"';
          finishReason = 'length';
        } else if (sloppy) {
          answer = '```json\n{\n  "questions": [\n    {"q": "Пифагор теоремасы қандай үшбұрышқа қатысты?", "options": ["Тең қабырғалы", "Тікбұрышты", "Доғал бұрышты", "Кез келген"], "correct": 1},\n  ] // бір сұрақ\n}\n```';
        } else {
          answer = JSON.stringify({
            questions: [
              { q: 'Фотосинтез қайда жүреді?', options: ['Ядрода', 'Хлоропластта', 'Митохондрида', 'Рибосомада'], correct: 1 }
            ]
          });
        }
      } else {
        answer = 'Фотосинтез — өсімдіктердің жарық энергиясын қолданып, қоректік зат жасауы.';
      }

      // жауапты 3 дельтамен ағызамыз (SSE)
      const third = Math.ceil(answer.length / 3);
      res.write(sseChunk(answer.slice(0, third)));
      res.write(sseChunk(answer.slice(third, third * 2)));
      res.write(sseChunk(answer.slice(third * 2), finishReason));
      res.write('data: [DONE]\n\n');
      res.end();
      void askedJson;
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/* ---------- JSON парсерінің тесттері ---------- */
const { parseModelJson } = require(path.join(__dirname, '..', 'lib', 'ai-json.js'));
assert.deepStrictEqual(parseModelJson('Міне нәтиже: ```json\n{"ok": true,}\n```'), { ok: true });
assert.deepStrictEqual(parseModelJson('{\n "terms": [], // терминдер\n "summary": "жақсы",\n "memory": "есте сақта",\n}'), {
  terms: [], summary: 'жақсы', memory: 'есте сақта'
});
assert.throws(() => parseModelJson('{"broken":'), (err) => err.code === 'AI_BAD_JSON' && err.status === 502);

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
  // env-ді таза күйден бастаймыз
  delete process.env.AI_BASE_URL;
  delete process.env.AI_MODEL;
  delete process.env.AI_API_KEY;
  delete process.env.AI_TEMPERATURE;
  delete process.env.AI_MAX_TOKENS;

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
  assert.strictEqual(reg.json.isAdmin, undefined, 'session жауабында isAdmin енді болмауы керек');
  ok('оқушы тіркелді (жауапта isAdmin жоқ)');

  const newChat = await request(port, 'POST', '/api/chats', { cookie: studentCookie, body: {} });
  assert.strictEqual(newChat.status, 201);
  const otherReg = await request(port, 'POST', '/api/auth/register', {
    body: { name: 'Other Student', email: `other+${Date.now()}@test.kz`, password: 'secret123', language: 'kk' }
  });
  const privateChat = await request(port, 'GET', `/api/chats/${newChat.json.chat.id}`, { cookie: cookieOf(otherReg) });
  assert.strictEqual(privateChat.status, 404, 'өзге қолданушы чатқа кірмеуі керек');
  ok('чат дерекқор қоймасында жасалады және басқа аккаунттан қорғалған');

  /* 2. баптаулар env-де жоқ — кез келген AI шақыруы 503 */
  const notConfigured = await request(port, 'POST', '/api/ai/chat', {
    cookie: studentCookie,
    body: { prompt: 'Сәлем' }
  });
  assert.strictEqual(notConfigured.status, 503);
  assert.strictEqual(notConfigured.json.code, 'AI_NOT_CONFIGURED');
  const notesFail = await request(port, 'POST', '/api/ai/notes', {
    cookie: studentCookie,
    body: { topic: 'Фотосинтез' }
  });
  assert.strictEqual(notesFail.status, 503);
  const quizFail = await request(port, 'POST', '/api/ai/quiz', {
    cookie: studentCookie,
    body: { topic: 'Фотосинтез' }
  });
  assert.strictEqual(quizFail.status, 503);
  ok('env бос → chat/notes/quiz барлығы 503 AI_NOT_CONFIGURED');

  /* 2b. ескі баптаулар маршруты енді жоқ */
  const oldSettings = await request(port, 'GET', '/api/ai/settings', { cookie: studentCookie });
  assert.strictEqual(oldSettings.status, 404, 'GET /api/ai/settings жойылды (404)');
  const oldTest = await request(port, 'POST', '/api/ai/test', { cookie: studentCookie });
  assert.strictEqual(oldTest.status, 404, 'POST /api/ai/test жойылды (404)');
  ok('«AI баптаулары» API маршруттары жойылған (404)');

  /* 3. env арқылы баптаймыз (mock серверге) */
  process.env.AI_BASE_URL = `http://127.0.0.1:${mockPort}/v1`;
  process.env.AI_MODEL = 'mock-model-1';
  process.env.AI_API_KEY = 'test-key-9876';
  ok('env арқылы баптаулар орнатылды (код өзгеріссіз, қайта іске қосудың қажеті жоқ)');

  /* 4. чат — SSE ағынымен */
  const persistedChat = await request(port, 'POST', '/api/chats', { cookie: studentCookie, body: {} });
  const chat = await request(port, 'POST', '/api/ai/chat', {
    cookie: studentCookie,
    body: { prompt: 'Фотосинтез дегеніміз не?', lang: 'kk', chatId: persistedChat.json.chat.id }
  });
  assert.strictEqual(chat.status, 200);
  const deltas = sseDeltas(chat.text);
  assert.ok(deltas.length >= 2, `SSE дельталар келуі керек (келді: ${deltas.length})`);
  const full = deltas.join('');
  assert.ok(full.includes('Фотосинтез'), 'жауапта модель мәтіні болуы керек');
  assert.strictEqual(memDb.chats[reg.json.user.id].find((item) => item.id === persistedChat.json.chat.id).messages.length, 2, 'сұрақ пен жауап сақталуы керек');
  ok(`чат SSE ағынымен жұмыс істейді (${deltas.length} дельта)`);

  /* 5. конспект */
  const notes = await request(port, 'POST', '/api/ai/notes', {
    cookie: studentCookie,
    body: { topic: 'Фотосинтез', subject: 'biology', level: 'school', lang: 'kk' }
  });
  assert.strictEqual(notes.status, 200);
  assert.ok(Array.isArray(notes.json.note.terms) && notes.json.note.terms.length >= 2);
  assert.ok(notes.json.note.summary.length > 5);
  ok('конспект модельден JSON түрінде келді');

  /* 6. тест сұрақтары */
  const quiz = await request(port, 'POST', '/api/ai/quiz', {
    cookie: studentCookie,
    body: { topic: 'Фотосинтез', count: 5, lang: 'kk' }
  });
  assert.strictEqual(quiz.status, 200);
  assert.strictEqual(quiz.json.questions.length, 1);
  assert.strictEqual(quiz.json.questions[0].correct, 1);
  ok('тест сұрақтары модельден келді');

  /* 7. модель «лас» JSON қайтарса да (``` қоршауы, // түсініктеме, соңғы үтір)
        маршруттар оны қабылдайды — AI_BAD_JSON болмауы керек */
  const sloppyNotes = await request(port, 'POST', '/api/ai/notes', {
    cookie: studentCookie,
    body: { topic: 'Пифагор теоремасы', subject: 'math', level: 'school', lang: 'kk' }
  });
  assert.strictEqual(sloppyNotes.status, 200, `лас JSON қабылдануы керек, алынды: ${sloppyNotes.status} ${sloppyNotes.text.slice(0, 200)}`);
  assert.strictEqual(sloppyNotes.json.note.terms.length, 2);
  assert.ok(sloppyNotes.json.note.summary.includes('Пифагор'));

  const sloppyQuiz = await request(port, 'POST', '/api/ai/quiz', {
    cookie: studentCookie,
    body: { topic: 'Пифагор теоремасы', count: 5, lang: 'kk' }
  });
  assert.strictEqual(sloppyQuiz.status, 200, `лас JSON қабылдануы керек, алынды: ${sloppyQuiz.status} ${sloppyQuiz.text.slice(0, 200)}`);
  assert.strictEqual(sloppyQuiz.json.questions.length, 1);
  assert.ok(sloppyQuiz.json.questions[0].q.includes('Пифагор'));
  ok('лас JSON (``` қоршауы, // түсініктеме, соңғы үтір) қабылданады');

  /* 7b. модель жауабы max_tokens шегінде кесілсе — толық сұрақтар сақталады */
  const cutQuiz = await request(port, 'POST', '/api/ai/quiz', {
    cookie: studentCookie,
    body: { topic: 'Кесілген жауап', count: 5, lang: 'kk' }
  });
  assert.strictEqual(cutQuiz.status, 200, `кесілген жауапта 200 күтіледі, алынды: ${cutQuiz.status} ${cutQuiz.text.slice(0, 200)}`);
  assert.ok(Array.isArray(cutQuiz.json.questions) && cutQuiz.json.questions.length >= 2,
    `кесілген жауаптан толық сұрақтар қалуы керек (қалды: ${(cutQuiz.json.questions || []).length})`);
  assert.strictEqual(cutQuiz.json.questions[0].q, 'Кесілген бірінші сұрақ?');
  assert.strictEqual(cutQuiz.json.partial, true, 'толық емес екені жауапта көрсетілуі керек');
  ok(`кесілген жауаптан ${cutQuiz.json.questions.length} толық сұрақ сақталды (AI_BAD_JSON жоқ)`);

  /* 7c. модель бірінші әрекетте JSON емес мәтін қайтарса — сервер өзі қайта сұрайды */
  const retried = await request(port, 'POST', '/api/ai/notes', {
    cookie: studentCookie,
    body: { topic: 'Қайталау керек тақырып', subject: 'biology', level: 'school', lang: 'kk' }
  });
  assert.strictEqual(retried.status, 200, `қайта сұраудан кейін 200 күтіледі, алынды: ${retried.status} ${retried.text.slice(0, 200)}`);
  assert.ok(retried.json.note.summary.length > 5, 'екінші әрекеттегі жауап қабылдануы керек');
  ok('модель бірінші рет бұзық жауап берсе, сервер қайта сұрайды');

  /* 8. AI_TEMPERATURE / AI_MAX_TOKENS env-ден оқылады */
  const { get } = require(path.join(__dirname, '..', 'lib', 'ai-settings.js'));
  process.env.AI_TEMPERATURE = '1.5';
  process.env.AI_MAX_TOKENS = '777';
  const tuned = get();
  assert.strictEqual(tuned.temperature, 1.5);
  assert.strictEqual(tuned.maxTokens, 777);
  delete process.env.AI_TEMPERATURE;
  delete process.env.AI_MAX_TOKENS;
  const defaults = get();
  assert.strictEqual(defaults.temperature, 0.6);
  assert.strictEqual(defaults.maxTokens, 1024);
  ok('AI_TEMPERATURE / AI_MAX_TOKENS env-ден оқылады (қате болса әдепкі)');

  /* 9. дұрыс емес кілт → провайдер қатесі нақты қайтарылады */
  process.env.AI_API_KEY = 'wrong-key';
  const badKey = await request(port, 'POST', '/api/ai/chat', {
    cookie: studentCookie,
    body: { prompt: 'Сәлем', lang: 'kk' }
  });
  assert.strictEqual(badKey.status, 502);
  assert.ok(badKey.json.error.includes('401'), 'провайдер қатесі көрінуі керек');
  process.env.AI_API_KEY = 'test-key-9876';
  ok('дұрыс емес кілт → нақты қате хабарламасы (дайын жауап жоқ)');

  await new Promise((resolve) => server.close(resolve));
  mockAi.close();
  delete process.env.AI_BASE_URL;
  delete process.env.AI_MODEL;
  delete process.env.AI_API_KEY;
  // Тіркелген санын нақты тексереміз — үнсіз өткізіліп кеткен тексеру
  // «9/10 өтті» деп жаңылыстырмас үшін.
  const EXPECTED = 13;
  assert.strictEqual(passed, EXPECTED, `күтілген тексеру саны ${EXPECTED}, орындалды ${passed}`);
  console.log(`\nAI SMOKE OK: ${passed}/${EXPECTED} өтті`);
  process.exit(0);
})().catch((err) => {
  console.error('\nAI SMOKE FAIL:', err.message);
  console.error(err.stack);
  process.exit(1);
});
