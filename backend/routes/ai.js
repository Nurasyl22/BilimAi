'use strict';

/**
 * AI маршруттары.
 *
 *  GET   /api/ai/settings    — баптауларды оқу (кілтсіз, mask-пен)   [ADMIN_GMAIL]
 *  PATCH /api/ai/settings    — баптауларды сақтау                   [ADMIN_GMAIL]
 *  POST  /api/ai/test        — байланысты тексеру (шағын ping)      [ADMIN_GMAIL]
 *  POST  /api/ai/chat        — AI мұғалім чаты (SSE ағыны)          [кез келген кірген]
 *  POST  /api/ai/notes       — конспект JSON                        [кез келген кірген]
 *  POST  /api/ai/quiz        — тест сұрақтары JSON                  [кез келген кірген]
 *
 * Барлық жауап нақты таңдалған моделден келеді: дайын жауаптар, кілт сөз
 * сәйкестендіру, жасанды «білім базалары» — жоқ.
 */

const { loadDb, saveDb } = require('../lib/store');
const aiSettings = require('../lib/ai-settings');
const provider = require('../lib/ai-provider');
const { sendJson, sendError, readBody, isAdminEmail } = require('../lib/utils');
const { getSession, parseCookies, SESSION_COOKIE } = require('../lib/auth');

/* ------------------------------------------------------------ көмекші */

function currentUser(req) {
  return getSession(parseCookies(req.headers.cookie || '')[SESSION_COOKIE]);
}

function publicSettings() {
  return aiSettings.publicView(aiSettings.get(loadDb()));
}

function sendSseStart(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
}

function sseEvent(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function sseError(res, status, message, code) {
  // Ағын басталмаса — қарапайым JSON қате; басталса — SSE оқиғасы.
  if (res.headersSent) {
    sseEvent(res, { type: 'error', error: message, code: code || '' });
    res.write('data: [DONE]\n\n');
    res.end();
  } else {
    sendError(res, status, message);
  }
}

/** Чат жүйелік промпты: платформа контексті + әкімші промпты. */
function chatMessages(history, userPrompt, lang) {
  const settings = aiSettings.get(loadDb());
  const base = [
    settings.systemPrompt ||
      'Сен — BilimAI платформасының мұғалімісің. Оқушыға көмек бересің.',
    `Ағымдағы интерфейс тілі: ${lang}. Оқушы басқа тілде жазса, сол тілде жауап бер.`,
    'Бұл BilimAI білім беру платформасы; оқушыларға мектеп пәндері бойынша көмек бер.'
  ].filter(Boolean);

  const messages = [{ role: 'system', content: base.join(' ') }];
  for (const m of history.slice(-12)) {
    messages.push({
      role: ['assistant', 'user'].includes(String(m && m.role)) ? m.role : 'user',
      content: String((m && m.content) || '').slice(0, 4000)
    });
  }
  messages.push({ role: 'user', content: String(userPrompt || '') });
  return messages;
}

/* ------------------------------------------------------------ маршруттар */

async function handleAiRoutes(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || 'GET';

  const user = currentUser(req);
  if (!user) return sendError(res, 401, 'Алдымен аккаунтыңа кір.');

  const db = loadDb();
  const settings = aiSettings.get(db);
  const missing = provider.missingFields(settings);

  /* ----------------------------------- баптаулар (тек ADMIN_GMAIL email) */
  const isAdminRoute = pathname === '/api/ai/settings' || pathname === '/api/ai/test';
  if (isAdminRoute && !isAdminEmail(user.user.email)) {
    return sendError(res, 403, 'Бұл бөлім тек әкімші email-іне арналған.');
  }

  if (pathname === '/api/ai/settings' && method === 'GET') {
    return sendJson(res, 200, { ok: true, settings: publicSettings(), missing });
  }

  if (pathname === '/api/ai/settings' && (method === 'PATCH' || method === 'PUT')) {
    const body = await readBody(req);
    const next = await aiSettings.update(db, body || {}, user.user);
    await saveDb();

    const nextMissing = provider.missingFields(next);
    // Егер баптаулар толық болса — әкімші бірден байланысты тексере алатындай
    // ақпарат қайтарамыз (өзі ping жібермей-ақ біледі).
    return sendJson(res, 200, { ok: true, settings: aiSettings.publicView(next), missing: nextMissing });
  }

  if (pathname === '/api/ai/test' && method === 'POST') {
    if (missing.length) {
      return sendError(res, 400, `Алдымен баптауларды толтыр: ${missing.join(', ')}`);
    }
    try {
      const result = await provider.testConnection(settings);
      return sendJson(res, 200, { ok: true, ...result });
    } catch (err) {
      return sendError(res, err.status || 502, err.message || 'Байланыс сәтсіз.');
    }
  }

  /* ---------------------------------------------- чат: SSE ағыны */
  if (pathname === '/api/ai/chat' && method === 'POST') {
    if (missing.length) {
      return sendError(res, 503, 'AI әлі бапталмаған. Әкімші баптауларды толтыруы керек.', {
        code: 'AI_NOT_CONFIGURED'
      });
    }

    const body = await readBody(req);
    const prompt = String(body.prompt || '').trim().slice(0, 4000);
    if (!prompt) return sendError(res, 400, 'Сұрақ бос.');

    let history = [];
    if (Array.isArray(body.history)) {
      history = body.history.slice(-12);
    }

    const lang = ['kk', 'ru', 'en'].includes(body.lang) ? body.lang : 'kk';
    const messages = chatMessages(history, prompt, lang);

    // Қолданушы сұранысты тоқтатса — жоғары ағынды да тоқтатамыз.
    let clientGone = false;
    req.on('close', () => {
      clientGone = true;
    });

    try {
      const full = await provider.chat(settings, messages, {
        temperature: settings.temperature,
        maxTokens: settings.maxTokens,
        onDelta: (delta) => {
          if (!clientGone && !res.headersSent) sendSseStart(res);
          if (!clientGone) sseEvent(res, { type: 'delta', delta });
        }
      });

      if (clientGone) return;
      if (!res.headersSent) sendSseStart(res); // бос ағын — бірден қате жағдайы
      sseEvent(res, { type: 'done' });
      res.write('data: [DONE]\n\n');
      res.end();
      void full;
      return;
    } catch (err) {
      return sseError(res, err.status || 502, err.message || 'AI қатесі', err.code);
    }
  }

  /* ---------------------------------------------- конспект */
  if (pathname === '/api/ai/notes' && method === 'POST') {
    if (missing.length) {
      return sendError(res, 503, 'AI әлі бапталмаған. Әкімші баптауларды толтыруы керек.', {
        code: 'AI_NOT_CONFIGURED'
      });
    }

    const body = await readBody(req);
    const topic = String(body.topic || '').trim().slice(0, 200);
    if (!topic) return sendError(res, 400, 'Тақырып бос.');

    const subject = String(body.subject || 'general').slice(0, 40);
    const level = String(body.level || 'school').slice(0, 40);
    const lang = ['kk', 'ru', 'en'].includes(body.lang) ? body.lang : 'kk';

    const levelText =
      level === 'exam'
        ? 'емтиханға дайындық деңгейінде'
        : level === 'short'
          ? 'мүмкін болғанынша қысқаша'
          : 'мектеп бағдарламасы деңгейінде';

    const prompt = [
      `Тақырып: «${topic}».`,
      `Пән: ${subject}. Деңгей: ${levelText}.`,
      `Конспектіні ${lang === 'kk' ? 'қазақ' : lang === 'ru' ? 'орыс' : 'ағылшын'} тілінде жаз.`,
      '',
      'Тек келесі JSON форматын қайтар (басқа мәтінсіз):',
      '{',
      '  "terms": [{"term": "термин", "meaning": "қысқаша түсініктеме"}],  // 4-6 элемент',
      '  "summary": "2-4 сөйлемнен тұратын қысқаша мазмұн",',
      '  "memory": "бір сөйлемнен тұратын есте сақтау кеңесі"',
      '}'
    ].join('\n');

    try {
      const raw = await provider.chat(settings, chatMessages([], prompt, lang), {
        temperature: Math.min(settings.temperature, 0.4),
        maxTokens: settings.maxTokens
      });
      // Модель кейде ```json қоршауын қалдырады — тазартамыз.
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      const jsonText = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned;
      let data;
      try {
        data = JSON.parse(jsonText);
      } catch {
        const err = new Error('Модель жауабы JSON форматына сай емес. Қайталап көріңіз.');
        err.status = 502;
        err.code = 'AI_BAD_JSON';
        throw err;
      }
      const terms = Array.isArray(data.terms)
        ? data.terms
            .map((t) => [String((t && t.term) || t && t[0] || ''), String((t && t.meaning) || t && t[1] || '')])
            .filter((t) => t[0] && t[1])
            .slice(0, 8)
        : [];
      return sendJson(res, 200, {
        ok: true,
        note: {
          terms,
          summary: String(data.summary || ''),
          memory: String(data.memory || '')
        }
      });
    } catch (err) {
      return sendError(res, err.status || 502, err.message || 'AI қатесі');
    }
  }

  /* ---------------------------------------------- тест сұрақтары */
  if (pathname === '/api/ai/quiz' && method === 'POST') {
    if (missing.length) {
      return sendError(res, 503, 'AI әлі бапталмаған. Әкімші баптауларды толтыруы керек.', {
        code: 'AI_NOT_CONFIGURED'
      });
    }

    const body = await readBody(req);
    const topic = String(body.topic || '').trim().slice(0, 200) || 'жалпы білім';
    const count = Math.min(10, Math.max(3, Number(body.count) || 5));
    const lang = ['kk', 'ru', 'en'].includes(body.lang) ? body.lang : 'kk';

    const prompt = [
      `«${topic}» тақырыбы бойынша ${count} тест сұрағын құр (${lang === 'kk' ? 'қазақ' : lang === 'ru' ? 'орыс' : 'ағылшын'} тілінде).`,
      'Сұрақтар мектеп бағдарламасына сай, нақты болсын; әр сұрақта 4 жауап нұсқасы және дұрыс жауап индексі (0-3) болсын.',
      '',
      'Тек келесі JSON форматын қайтар (басқа мәтінсіз):',
      '{',
      '  "questions": [',
      '    {"q": "сұрақ мәтіні", "options": ["A", "B", "C", "D"], "correct": 0}',
      '  ]',
      '}'
    ].join('\n');

    try {
      const raw = await provider.chat(settings, chatMessages([], prompt, lang), {
        temperature: Math.min(settings.temperature, 0.5),
        maxTokens: Math.max(settings.maxTokens, 1200)
      });
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      const jsonText = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned;
      let data;
      try {
        data = JSON.parse(jsonText);
      } catch {
        const err = new Error('Модель жауабы JSON форматына сай емес. Қайталап көріңіз.');
        err.status = 502;
        err.code = 'AI_BAD_JSON';
        throw err;
      }
      const questions = (Array.isArray(data.questions) ? data.questions : [])
        .map((q) => {
          const options = Array.isArray(q && q.options) ? q.options.map((o) => String(o)).slice(0, 4) : [];
          const correct = Number(q && q.correct);
          return {
            q: String((q && q.q) || ''),
            options,
            correct: Number.isInteger(correct) && correct >= 0 && correct < options.length ? correct : 0
          };
        })
        .filter((q) => q.q && q.options.length === 4)
        .slice(0, count);
      if (!questions.length) {
        const err = new Error('Модель жарамды сұрақ қайтармады. Қайталап көріңіз.');
        err.status = 502;
        err.code = 'AI_BAD_JSON';
        throw err;
      }
      return sendJson(res, 200, { ok: true, questions });
    } catch (err) {
      return sendError(res, err.status || 502, err.message || 'AI қатесі');
    }
  }

  return sendError(res, 404, 'API маршруты табылмады.');
}

module.exports = { handleAiRoutes };
