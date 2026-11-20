'use strict';

/**
 * AI маршруттары.
 *
 *  POST /api/ai/chat    — AI мұғалім чаты (SSE ағыны)
 *  POST /api/ai/notes   — конспект JSON
 *  POST /api/ai/quiz    — тест сұрақтары JSON
 *
 * AI баптаулары (Base URL, модель, кілт) тек орта айнымалылардан оқылады:
 * AI_BASE_URL, AI_MODEL, AI_API_KEY (қалауыңыз бойынша AI_SYSTEM_PROMPT,
 * AI_TEMPERATURE, AI_MAX_TOKENS). Баптауларға арналған HTTP маршруты жоқ.
 *
 * Барлық жауап нақты таңдалған моделден келеді: дайын жауаптар, кілт сөз
 * сәйкестендіру, жасанды «білім базалары» — жоқ.
 */

const aiSettings = require('../lib/ai-settings');
const provider = require('../lib/ai-provider');
const { sendJson, sendError, readBody } = require('../lib/utils');
const { getSession, parseCookies, SESSION_COOKIE } = require('../lib/auth');
const { loadDb, saveDb } = require('../lib/store');

/* ------------------------------------------------------------ көмекші */

function currentUser(req) {
  return getSession(parseCookies(req.headers.cookie || '')[SESSION_COOKIE]);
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

/** Чат жүйелік промпты: платформа контексті + env-тегі жүйелік промпт. */
function chatMessages(history, userPrompt, lang, mode) {
  const modeTexts = {
    simple: 'Өте қарапайым, қысқа сөйлемдермен түсіндір.',
    grade5: '5-сынып оқушысына түсінікті тілмен түсіндір.',
    grade9: '9-сынып бағдарламасы деңгейінде түсіндір.',
    exam: 'Емтиханға дайындық деңгейінде: анықтама, ереже және бір үлгі келтір.',
    example: 'Мысалдар арқылы кезең-кезеңімен түсіндір.'
  };
  const base = [
    aiSettings.systemPrompt(),
    `Ағымдағы интерфейс тілі: ${lang}. Оқушы басқа тілде жазса, сол тілде жауап бер.`,
    'Бұл BilimAI білім беру платформасы; оқушыларға мектеп пәндері бойынша көмек бер.'
    , modeTexts[mode]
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

  const settings = aiSettings.get();
  const missing = provider.missingFields(settings);

  /* ---------------------------------------------- чат: SSE ағыны */
  if (pathname === '/api/ai/chat' && method === 'POST') {
    if (missing.length) {
      return sendError(res, 503, 'AI әлі бапталмаған. Сервер ортасында AI_BASE_URL, AI_MODEL және AI_API_KEY болуы керек.', {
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
    const messages = chatMessages(history, prompt, lang, String(body.mode || ''));

    // Қолданушы сұранысты тоқтатса — жоғары ағынды да тоқтатамыз.
    let clientGone = false;
    res.on('close', () => {
      if (!res.writableEnded) clientGone = true;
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

      const chatId = String(body.chatId || body.chat_id || '');
      if (chatId) {
        const db = loadDb();
        const userId = user.user.id;
        if (!db.chats[userId]) db.chats[userId] = [];
        const chats = db.chats[userId];
        const chat = chats.find((item) => item.id === chatId);
        if (chat) {
          if (!chat.messages.length) chat.title = prompt.slice(0, 60);
          chat.messages.push({ role: 'user', content: prompt }, { role: 'assistant', content: full });
          chat.messages = chat.messages.slice(-50);
          chat.updatedAt = new Date().toISOString();
          await saveDb();
        }
      }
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

  /* ----------------------------------------- тест сұрағын түсіндіру */
  if (pathname === '/api/ai/explain' && method === 'POST') {
    if (missing.length) return sendError(res, 503, 'AI әлі бапталмаған.');
    const body = await readBody(req);
    const question = String(body.question || '').trim().slice(0, 1000);
    const selected = String(body.selected || '').trim().slice(0, 300);
    const correct = String(body.correct || '').trim().slice(0, 300);
    const topic = String(body.topic || '').trim().slice(0, 180);
    if (!question || !correct) return sendError(res, 400, 'Сұрақ немесе дұрыс жауап жоқ.');
    const lang = ['kk', 'ru', 'en'].includes(body.lang) ? body.lang : 'kk';
    const prompt = `Тақырып: ${topic}. Сұрақ: ${question}. Оқушының жауабы: ${selected || 'жауап берілмеді'}. Дұрыс жауап: ${correct}. Неге дұрыс жауап дұрыс екенін және оқушы қай жерде қателескенін қазақ тілінде 3-5 қысқа сөйлеммен түсіндір.`;
    try {
      const explanation = await provider.chat(settings, chatMessages([], prompt, lang, 'simple'), {
        temperature: Math.min(settings.temperature, 0.4), maxTokens: 500
      });
      return sendJson(res, 200, { ok: true, explanation: String(explanation).trim() });
    } catch (err) {
      return sendError(res, err.status || 502, err.message || 'AI қатесі');
    }
  }

  /* ---------------------------------------------- конспект */
  if (pathname === '/api/ai/notes' && method === 'POST') {
    if (missing.length) {
      return sendError(res, 503, 'AI әлі бапталмаған. Сервер ортасында AI_BASE_URL, AI_MODEL және AI_API_KEY болуы керек.', {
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
      return sendError(res, 503, 'AI әлі бапталмаған. Сервер ортасында AI_BASE_URL, AI_MODEL және AI_API_KEY болуы керек.', {
        code: 'AI_NOT_CONFIGURED'
      });
    }

    const body = await readBody(req);
    const topic = String(body.topic || '').trim().slice(0, 200) || 'жалпы білім';
    const count = Math.min(15, Math.max(3, Number(body.count) || 5));
    const subject = String(body.subject || 'жалпы пән').trim().slice(0, 60);
    const grade = Number(body.grade) === 9 ? 9 : Math.min(11, Math.max(1, Number(body.grade) || 9));
    const lang = ['kk', 'ru', 'en'].includes(body.lang) ? body.lang : 'kk';

    const prompt = [
      `Пәні: ${subject}. Сыныбы: ${grade}. Тақырыбы: «${topic}».`,
      `Осы тақырыптан дәл ${count} бірегей тест сұрағын құр (${lang === 'kk' ? 'қазақ' : lang === 'ru' ? 'орыс' : 'ағылшын'} тілінде). Артық не кем сұрақ берме.`,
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
        maxTokens: Math.max(settings.maxTokens, count === 15 ? 3000 : 1200)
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
      if (count === 15 && questions.length !== 15) {
        const err = new Error(`AI 15 сұрақтың орнына ${questions.length} сұрақ құрды. Қайталап бастаңыз.`);
        err.status = 502;
        err.code = 'AI_INCOMPLETE_QUIZ';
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
