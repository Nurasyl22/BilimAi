'use strict';

/**
 * All /api routes in one router.
 *
 *  POST   /api/auth/register    create account + session
 *  POST   /api/auth/login       create session
 *  POST   /api/auth/logout      destroy session
 *  GET    /api/auth/session     who am I? (used by the auth guard)
 *  GET    /api/profile          profile + progress
 *  PATCH  /api/profile          update profile fields
 *  POST   /api/profile/password change password
 *  GET    /api/progress         quiz history + stats
 *  POST   /api/progress         save a quiz result
 *  DELETE /api/progress         clear quiz history
 */

const crypto = require('crypto');
const { loadDb, saveDb } = require('../lib/store');
const {
  SESSION_COOKIE,
  REMEMBER_TTL_MS,
  SESSION_TTL_MS,
  hashPassword,
  verifyPassword,
  createSession,
  getSession,
  destroySession,
  parseCookies,
  serializeCookie
} = require('../lib/auth');
const {
  sendJson,
  sendError,
  readBody,
  normalizeEmail,
  validateRegistration,
  baseProgress,
  publicUser
} = require('../lib/utils');

const AVATAR_COLORS = ['blue', 'violet', 'green', 'orange'];
const NOT_SIGNED_IN = 'Алдымен аккаунтыңа кір.';
const DAILY_QUIZ_LIMIT = 5;

function tashkentDateKey(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(value);
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${date.year}-${date.month}-${date.day}`;
}

function getDailyQuizCount(progress, day = tashkentDateKey()) {
  return (Array.isArray(progress.quizzes) ? progress.quizzes : []).filter((quiz) => {
    const date = new Date(quiz.date);
    return Number.isFinite(date.getTime()) && tashkentDateKey(date) === day;
  }).length;
}

async function getProgress(db, userId) {
  if (!db.progress[userId]) {
    db.progress[userId] = baseProgress();
    await saveDb();
  }
  return db.progress[userId];
}

/**
 * True when the request reached us through HTTPS — either directly (TLS socket)
 * or via a hosting reverse proxy that sets X-Forwarded-Proto.
 *
 * COOKIE_SECURE=true кезінде әрқашан қосылады: прокси тақырыбын жоғалтып
 * қалса да, сессия cookie-сі ашық арнамен кетпейді (қауіпсіз жағы — осы).
 */
function isSecureRequest(req) {
  if (String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true') return true;
  if (req.socket && req.socket.encrypted) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  // Render әрқашан HTTPS домен береді; публик мекенжай болса — HTTPS деп есептейміз.
  return Boolean(process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL);
}

function sessionCookie(token, ttl, req) {
  return serializeCookie(SESSION_COOKIE, token, {
    maxAge: ttl,
    expires: Date.now() + ttl,
    // Behind HTTPS the session cookie must never travel in clear text;
    // on plain HTTP (local dev) adding Secure would make it undeliverable.
    secure: isSecureRequest(req)
  });
}

function clearCookie(req) {
  return serializeCookie(SESSION_COOKIE, '', { maxAge: 0, expires: 0, secure: isSecureRequest(req) });
}

function currentToken(req) {
  return parseCookies(req.headers.cookie || '')[SESSION_COOKIE] || '';
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || 'GET';
  const db = loadDb();

  if (pathname === '/api/activities' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, 'Тапсырма жасау үшін BilimAI аккаунтыңа кір. Орындаушыларға тіркелудің қажеті жоқ.');
    const body = await readBody(req);
    const title = String(body.title || '').trim().slice(0, 100);
    const type = body.type === 'match' ? 'match' : body.type === 'cards' ? 'cards' : body.type === 'quiz' ? 'quiz' : '';
    if (title.length < 3) return sendError(res, 400, 'Тапсырма атауы кемінде 3 таңба болсын.');
    if (!type || !Array.isArray(body.items)) return sendError(res, 400, 'Тапсырма түрі немесе мазмұны жарамсыз.');
    if (Object.values(db.activities || {}).filter((activity) => activity.creatorId === found.user.id).length >= 5) return sendError(res, 429, 'Бір қолданушы ең көбі 5 тапсырма жасай алады. Алдымен бар тапсырмаларыңның бірін өшір.');
    const limit = type === 'cards' ? 40 : 25;
    if (body.items.length < 1 || body.items.length > limit) return sendError(res, 400, `Тапсырмада 1–${limit} элемент болуы керек.`);
    const items = [];
    for (const raw of body.items) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return sendError(res, 400, 'Тапсырма элементінің пішімі қате.');
      const prompt = String((type === 'cards' ? raw.front : type === 'match' ? raw.left : raw.question) || '').trim().slice(0, 500);
      const answer = String((type === 'cards' ? raw.back : '') || '').trim().slice(0, 800);
      if (!prompt) return sendError(res, 400, 'Бос сұрақ немесе карточка бар.');
      if (type === 'cards') {
        if (!answer) return sendError(res, 400, 'Әр карточкаға жауап жаз.');
        items.push({ front: prompt, back: answer });
      } else if (type === 'match') {
        const left = String(raw.left || '').trim().slice(0, 300);
        const right = String(raw.right || '').trim().slice(0, 300);
        if (!left || !right) return sendError(res, 400, 'Әр жұптың екі жағын да толтыр.');
        items.push({ left, right });
      } else {
        const options = Array.isArray(raw.options) ? raw.options.map((option) => String(option).trim().slice(0, 300)).slice(0, 5) : [];
        const correct = Number(raw.correct);
        if (options.length < 2 || options.some((option) => !option) || !Number.isInteger(correct) || correct < 0 || correct >= options.length) return sendError(res, 400, 'Әр тест сұрағына кемінде 2 нұсқа және дұрыс жауап таңда.');
        items.push({ question: prompt, options, correct });
      }
    }
    if (type === 'match' && new Set(items.map((item) => item.right.normalize('NFKC').trim().toLocaleLowerCase('kk'))).size !== items.length) {
      return sendError(res, 400, 'Сәйкестендіру жауаптары бір-бірінен бөлек болсын.');
    }
    if (!db.activities) db.activities = {};
    let id;
    do { id = crypto.randomBytes(9).toString('base64url'); } while (db.activities[id]);
    db.activities[id] = { id, creatorId: found.user.id, title, type, items, createdAt: new Date().toISOString(), submissions: [] };
    await saveDb();
    return sendJson(res, 201, { ok: true, id, url: `/activities?id=${encodeURIComponent(id)}` });
  }

  if (pathname === '/api/activities/mine' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const activities = Object.values(db.activities || {})
      .filter((activity) => activity.creatorId === found.user.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((activity) => {
        const results = Array.isArray(activity.submissions) ? activity.submissions : [];
        const average = results.length ? Math.round(results.reduce((sum, result) => sum + (Number(result.percent) || 0), 0) / results.length) : 0;
        return { id: activity.id, title: activity.title, type: activity.type, itemsCount: activity.items.length, createdAt: activity.createdAt, completions: results.length, average };
      });
    return sendJson(res, 200, { ok: true, activities });
  }

  const activityMatch = pathname.match(/^\/api\/activities\/([A-Za-z0-9_-]{12})$/);
  const activityResultsMatch = pathname.match(/^\/api\/activities\/([A-Za-z0-9_-]{12})\/results$/);
  const activityResultMatch = pathname.match(/^\/api\/activities\/([A-Za-z0-9_-]{12})\/results\/([0-9a-f-]{36})$/i);
  if (activityResultMatch && (method === 'PATCH' || method === 'DELETE')) {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const activity = db.activities && db.activities[activityResultMatch[1]];
    if (!activity) return sendError(res, 404, 'Бұл тапсырма табылмады.');
    if (activity.creatorId !== found.user.id) return sendError(res, 403, 'Орындаушы нәтижесін тек автор өзгерте алады.');
    const submissions = Array.isArray(activity.submissions) ? activity.submissions : [];
    const index = submissions.findIndex((result) => result.id === activityResultMatch[2]);
    if (index < 0) return sendError(res, 404, 'Орындаушы нәтижесі табылмады.');
    if (method === 'DELETE') {
      const nameKey = (value) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('kk');
      activity.attemptedDevices = [...new Set([...(activity.attemptedDevices || []), ...submissions.map((result) => result.deviceHash).filter(Boolean)])];
      activity.attemptedNames = [...new Set([...(activity.attemptedNames || []), ...submissions.map((result) => nameKey(result.name))])];
      submissions.splice(index, 1);
      await saveDb();
      return sendJson(res, 200, { ok: true });
    }
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 32);
    if (!name) return sendError(res, 400, 'Аты бос болмауы керек.');
    const nameKey = (value) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('kk');
    const oldNameKey = nameKey(submissions[index].name);
    const attemptedNames = Array.isArray(activity.attemptedNames) ? activity.attemptedNames : submissions.map((result) => nameKey(result.name));
    if (nameKey(name) !== oldNameKey && attemptedNames.includes(nameKey(name))) return sendError(res, 409, 'Бұл атты тапсырмада бұрын қолданған.');
    activity.attemptedNames = [...new Set([...attemptedNames, nameKey(name)])];
    submissions[index].name = name;
    await saveDb();
    return sendJson(res, 200, { ok: true, result: { ...submissions[index], deviceHash: undefined } });
  }

  if (activityResultsMatch && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const activity = db.activities && db.activities[activityResultsMatch[1]];
    if (!activity) return sendError(res, 404, 'Бұл тапсырма табылмады.');
    if (activity.creatorId !== found.user.id) return sendError(res, 403, 'Бұл тапсырманың нәтижесін тек автор көре алады.');
    let addedIds = false;
    for (const result of activity.submissions || []) {
      if (!result.id) { result.id = crypto.randomUUID(); addedIds = true; }
    }
    if (addedIds) await saveDb();
    return sendJson(res, 200, { ok: true, results: (activity.submissions || []).slice(-100).reverse().map(({ deviceHash, ...result }) => result) });
  }

  if (activityMatch && method === 'DELETE') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const activity = db.activities && db.activities[activityMatch[1]];
    if (!activity) return sendError(res, 404, 'Бұл тапсырма табылмады.');
    if (activity.creatorId !== found.user.id) return sendError(res, 403, 'Тапсырманы тек автор өшіре алады.');
    delete db.activities[activityMatch[1]];
    await saveDb();
    return sendJson(res, 200, { ok: true });
  }

  if (activityMatch && method === 'GET') {
    const activity = db.activities && db.activities[activityMatch[1]];
    if (!activity) return sendError(res, 404, 'Бұл тапсырма табылмады немесе сілтеме қате.');
    const submissions = Array.isArray(activity.submissions) ? activity.submissions : [];
    const scores = submissions.map((result) => Number(result.percent)).filter(Number.isFinite);
    const items = activity.type === 'quiz'
      ? activity.items.map(({ question, options }) => ({ question, options }))
      : activity.type === 'match'
        ? activity.items.map(({ left }) => ({ left }))
        : activity.items.map(({ front, back }) => ({ front, back }));
    const matchOptions = activity.type === 'match'
      ? activity.items.map(({ right }) => right).sort(() => Math.random() - 0.5)
      : undefined;
    return sendJson(res, 200, {
      ok: true,
      activity: { id: activity.id, title: activity.title, type: activity.type, items, ...(matchOptions ? { matchOptions } : {}), createdAt: activity.createdAt },
      stats: { completions: submissions.length, average: scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : 0 }
    });
  }

  if (activityMatch && method === 'POST') {
    const activity = db.activities && db.activities[activityMatch[1]];
    if (!activity) return sendError(res, 404, 'Бұл тапсырма табылмады немесе сілтеме қате.');
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 32);
    if (!name) return sendError(res, 400, 'Нәтижені жіберу үшін атыңды жаз.');
    const deviceId = String(body.deviceId || '');
    if (!/^[0-9a-f-]{36}$/i.test(deviceId)) return sendError(res, 400, 'Құрылғы сәйкестендіргіші жарамсыз. Бетті жаңартып көр.');
    const nameKey = (value) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('kk');
    const deviceHash = crypto.createHash('sha256').update(deviceId).digest('hex');
    const todayParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).reduce((parts, part) => ({ ...parts, [part.type]: part.value }), {});
    const today = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
    if (!db.activityDailyAttempts || db.activityDailyAttempts.date !== today) db.activityDailyAttempts = { date: today, devices: {}, names: {} };
    const dailyAttempts = db.activityDailyAttempts;
    const dailyLimit = 5;
    if ((Number(dailyAttempts.devices[deviceHash]) || 0) >= dailyLimit) return sendError(res, 429, `Бір құрылғыдан күніне ең көбі ${dailyLimit} ортақ тапсырма орындауға болады. Ертең қайталап көр.`);
    if ((Number(dailyAttempts.names[nameKey(name)]) || 0) >= dailyLimit) return sendError(res, 429, `Бір атпен күніне ең көбі ${dailyLimit} ортақ тапсырма орындауға болады. Ертең қайталап көр.`);
    const existing = Array.isArray(activity.submissions) ? activity.submissions : [];
    const attemptedDevices = Array.isArray(activity.attemptedDevices) ? activity.attemptedDevices : existing.map((result) => result.deviceHash).filter(Boolean);
    const attemptedNames = Array.isArray(activity.attemptedNames) ? activity.attemptedNames : existing.map((result) => nameKey(result.name));
    if (attemptedDevices.includes(deviceHash)) return sendError(res, 409, 'Бұл құрылғыдан тапсырма бір рет орындалған.');
    if (attemptedNames.includes(nameKey(name))) return sendError(res, 409, 'Бұл атпен тапсырма бір рет орындалған.');
    if (!Array.isArray(body.answers) || body.answers.length !== activity.items.length) return sendError(res, 400, 'Барлық тапсырманы аяқта.');
    let correct = 0;
    if (activity.type === 'quiz') {
      for (let index = 0; index < activity.items.length; index += 1) {
        const answer = Number(body.answers[index]);
        if (!Number.isInteger(answer) || answer < 0 || answer >= activity.items[index].options.length) return sendError(res, 400, 'Әр сұраққа бір жауап таңда.');
        if (answer === activity.items[index].correct) correct += 1;
      }
    } else if (activity.type === 'match') {
      const answers = body.answers.map((answer) => String(answer || '').trim());
      const expected = activity.items.map((item) => item.right);
      if (answers.some((answer) => !expected.includes(answer))) return sendError(res, 400, 'Әр сұраққа бір сәйкестік таңда.');
      if (new Set(answers).size !== answers.length) return sendError(res, 400, 'Әр жұпқа бөлек жауап таңда.');
      correct = answers.filter((answer, index) => answer === expected[index]).length;
    } else {
      correct = body.answers.filter((answer) => answer === true).length;
    }
    if (!db.activities[activity.id].submissions) db.activities[activity.id].submissions = [];
    const submissions = db.activities[activity.id].submissions;
    if (submissions.length >= 1000) return sendError(res, 429, 'Бұл тапсырманың жауап саны шегіне жетті.');
    const percent = Math.round((correct / activity.items.length) * 100);
    dailyAttempts.devices[deviceHash] = (Number(dailyAttempts.devices[deviceHash]) || 0) + 1;
    dailyAttempts.names[nameKey(name)] = (Number(dailyAttempts.names[nameKey(name)]) || 0) + 1;
    activity.attemptedDevices = [...attemptedDevices, deviceHash];
    activity.attemptedNames = [...attemptedNames, nameKey(name)];
    submissions.push({ id: crypto.randomUUID(), name, percent, correct, total: activity.items.length, deviceHash, createdAt: new Date().toISOString() });
    await saveDb();
    return sendJson(res, 201, { ok: true, result: { name, percent, correct, total: activity.items.length } });
  }

  /* ------------------------------------------------ auth: register */
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readBody(req);
    const { errors, name, email, password } = validateRegistration(body);
    if (errors.length) return sendError(res, 400, errors[0], { errors });

    if (db.users.some((u) => u.email === email)) {
      return sendError(res, 409, 'Бұл email тіркелген. Кіру бетінен кіріп көр.');
    }

    const user = {
      id: crypto.randomUUID(),
      name,
      email,
      passwordHash: hashPassword(password),
      grade: String(body.grade || '').trim().slice(0, 40),
      bio: '',
      language: ['kk', 'ru', 'en'].includes(body.language) ? body.language : 'kk',
      avatarColor: AVATAR_COLORS[db.users.length % AVATAR_COLORS.length],
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString()
    };

    db.users.push(user);
    db.progress[user.id] = baseProgress();
    await saveDb();

    const { token, ttl } = await createSession(user.id, true);
    res.setHeader('Set-Cookie', sessionCookie(token, ttl, req));
    return sendJson(res, 201, { ok: true, user: publicUser(user), progress: db.progress[user.id] });
  }

  /* --------------------------------------------------- auth: login */
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readBody(req);
    const login = normalizeEmail(body.email);
    const password = String(body.password || '');
    const remember = Boolean(body.remember);

    if (!login || !password) return sendError(res, 400, 'Email мен құпиясөзді толтыр.');

    const user = db.users.find((u) => u.email === login || u.name.toLowerCase() === login);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return sendError(res, 401, 'Email немесе құпиясөз қате.');
    }

    user.lastLoginAt = new Date().toISOString();
    if (!db.progress[user.id]) db.progress[user.id] = baseProgress();
    await saveDb();

    const { token, ttl } = await createSession(user.id, remember);
    res.setHeader('Set-Cookie', sessionCookie(token, ttl, req));
    return sendJson(res, 200, { ok: true, user: publicUser(user), progress: db.progress[user.id] });
  }

  /* -------------------------------------------------- auth: logout */
  if (pathname === '/api/auth/logout' && method === 'POST') {
    await destroySession(currentToken(req));
    res.setHeader('Set-Cookie', clearCookie(req));
    return sendJson(res, 200, { ok: true });
  }

  /* ------------------------------------------------- auth: session */
  if (pathname === '/api/auth/session' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendJson(res, 200, { ok: true, authenticated: false, user: null, progress: null });
    const progress = await getProgress(loadDb(), found.user.id);
    return sendJson(res, 200, {
      ok: true,
      authenticated: true,
      user: publicUser(found.user),
      progress
    });
  }

  /* ------------------------------------------------------- profile */
  if (pathname === '/api/profile' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const progress = await getProgress(loadDb(), found.user.id);
    return sendJson(res, 200, { ok: true, user: publicUser(found.user), progress });
  }

  if (pathname === '/api/profile' && (method === 'PATCH' || method === 'PUT')) {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);

    const errors = [];
    const name = body.name !== undefined ? String(body.name).trim() : found.user.name;
    if (name.length < 2) errors.push('Аты кемінде 2 таңба болуы керек.');
    if (name.length > 60) errors.push('Аты тым ұзын (ең көбі 60 таңба).');

    const grade = body.grade !== undefined ? String(body.grade).trim() : String(found.user.grade || '');
    if (body.grade !== undefined && !/^(5|6|7|8|9|10|11)$/.test(grade)) errors.push('5–11 сынып арасынан бір сынып таңда.');
    const bio = body.bio !== undefined ? String(body.bio).trim().slice(0, 300) : found.user.bio;
    const language = ['kk', 'ru', 'en'].includes(body.language) ? body.language : found.user.language;
    let avatarColor = found.user.avatarColor || 'blue';
    if (body.avatarColor && AVATAR_COLORS.includes(body.avatarColor)) avatarColor = body.avatarColor;

    if (errors.length) return sendError(res, 400, errors[0], { errors });

    Object.assign(found.user, { name, grade, bio, language, avatarColor });
    found.user.updatedAt = new Date().toISOString();
    await saveDb();

    return sendJson(res, 200, { ok: true, user: publicUser(found.user) });
  }

  if (pathname === '/api/plan' && (method === 'GET' || method === 'PUT')) {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const date = String(url.searchParams.get('date') || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      return sendError(res, 400, 'Күн пішімі жарамсыз.');
    }
    const db = loadDb();
    if (!db.plans) db.plans = {};
    const userPlans = db.plans[found.user.id] || (db.plans[found.user.id] = {});
    if (method === 'GET') return sendJson(res, 200, { ok: true, tasks: userPlans[date] || [] });

    const body = await readBody(req);
    if (!Array.isArray(body.tasks) || body.tasks.length > 40) return sendError(res, 400, 'Жоспарда 40-тан көп тапсырма болмауы керек.');
    const tasks = [];
    for (const raw of body.tasks) {
      if (!raw || typeof raw !== 'object') continue;
      const title = String(raw.title || '').trim().slice(0, 120);
      if (!title) continue;
      const minutes = Number(raw.minutes);
      const priority = ['low', 'normal', 'high'].includes(raw.priority) ? raw.priority : 'normal';
      tasks.push({
        id: String(raw.id || crypto.randomUUID()).slice(0, 80),
        title,
        subject: String(raw.subject || 'general').slice(0, 24),
        minutes: Number.isInteger(minutes) ? Math.min(240, Math.max(5, minutes)) : 25,
        priority,
        done: raw.done === true
      });
    }
    userPlans[date] = tasks;
    await saveDb();
    return sendJson(res, 200, { ok: true, tasks });
  }

  /* -------------------------------------------- profile: password */
  if (pathname === '/api/profile/password' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const current = String(body.currentPassword || '');
    const next = String(body.newPassword || '');

    if (!verifyPassword(current, found.user.passwordHash)) {
      return sendError(res, 400, 'Ағымдағы құпиясөз қате.');
    }
    if (next.length < 6) return sendError(res, 400, 'Жаңа құпиясөз кемінде 6 таңба болуы керек.');
    if (next.length > 128) return sendError(res, 400, 'Жаңа құпиясөз тым ұзын.');

    found.user.passwordHash = hashPassword(next);
    found.user.updatedAt = new Date().toISOString();
    await saveDb();
    return sendJson(res, 200, { ok: true });
  }

  /* ---------------------------------------------------- progress */
  /* ---------------------------------------------- AI chat history */
  if (pathname === '/api/chats' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const chats = loadDb().chats[found.user.id] || [];
    return sendJson(res, 200, { ok: true, chats: chats.map(({ id, title, updatedAt }) => ({ id, title, updatedAt })) });
  }

  if (pathname === '/api/chats' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const chat = { id: crypto.randomUUID(), title: String(body.title || 'Жаңа чат').trim().slice(0, 80) || 'Жаңа чат', messages: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const chats = loadDb().chats;
    chats[found.user.id] = [chat, ...(chats[found.user.id] || [])].slice(0, 50);
    await saveDb();
    return sendJson(res, 201, { ok: true, chat });
  }

  const chatRoute = pathname.match(/^\/api\/chats\/([0-9a-f-]{36})$/i);
  if (chatRoute && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const chat = (loadDb().chats[found.user.id] || []).find((item) => item.id === chatRoute[1]);
    if (!chat) return sendError(res, 404, 'Чат табылмады.');
    return sendJson(res, 200, { ok: true, chat });
  }

  if (chatRoute && method === 'PUT') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const chats = loadDb().chats[found.user.id] || [];
    const chat = chats.find((item) => item.id === chatRoute[1]);
    if (!chat) return sendError(res, 404, 'Чат табылмады.');
    chat.messages = (Array.isArray(body.messages) ? body.messages : []).filter((m) => ['user', 'assistant'].includes(m.role) && String(m.content || '').trim()).slice(-50).map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
    if (chat.messages.length && chat.title === 'Жаңа чат') chat.title = chat.messages[0].content.slice(0, 60);
    chat.updatedAt = new Date().toISOString();
    await saveDb();
    return sendJson(res, 200, { ok: true, chat });
  }

  if (chatRoute && method === 'DELETE') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const chats = loadDb().chats[found.user.id] || [];
    const remaining = chats.filter((item) => item.id !== chatRoute[1]);
    if (remaining.length === chats.length) return sendError(res, 404, 'Чат табылмады.');
    loadDb().chats[found.user.id] = remaining;
    await saveDb();
    return sendJson(res, 200, { ok: true });
  }

  /* ---------------------------------------------------- progress */
  if (pathname === '/api/progress' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    return sendJson(res, 200, { ok: true, progress: await getProgress(loadDb(), found.user.id) });
  }

  if (pathname === '/api/progress/daily-limit' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const progress = await getProgress(loadDb(), found.user.id);
    const completedToday = getDailyQuizCount(progress);
    return sendJson(res, 200, {
      limit: DAILY_QUIZ_LIMIT,
      completedToday,
      remaining: Math.max(0, DAILY_QUIZ_LIMIT - completedToday)
    });
  }

  if (pathname === '/api/goals' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const dailyMinutes = Math.min(180, Math.max(10, Number(body.dailyMinutes) || 20));
    const weeklyTests = Math.min(14, Math.max(1, Number(body.weeklyTests) || 3));
    const progress = await getProgress(loadDb(), found.user.id);
    progress.goals = { dailyMinutes, weeklyTests };
    progress.lastUpdatedAt = new Date().toISOString();
    await saveDb();
    return sendJson(res, 200, { ok: true, progress });
  }

  if (pathname === '/api/progress' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);

    const score = Number(body.score);
    const total = Number(body.total);
    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0 || score < 0 || score > total) {
      return sendError(res, 400, 'Тест нәтижесі дұрыс емес.');
    }
    const hasMeta = body.grade !== undefined || body.subject !== undefined || body.topic !== undefined;
    const grade = Number(body.grade);
    const subject = String(body.subject || '').trim().slice(0, 80);
    const topic = String(body.topic || '').trim().slice(0, 180);
    if (hasMeta && (!Number.isInteger(grade) || grade < 5 || grade > 11 || !subject || !topic)) {
      return sendError(res, 400, 'Тесттің сыныбы, пәні немесе тақырыбы көрсетілмеген.');
    }

    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    const completedBeforeSave = getDailyQuizCount(progress);
    if (completedBeforeSave >= DAILY_QUIZ_LIMIT) {
      return sendError(res, 429, `Бүгінгі ${DAILY_QUIZ_LIMIT} тест лимиті аяқталды. Ертең қайта тапсыра аласың.`);
    }
    const percent = Math.round((score / total) * 100);
    const entry = {
      id: crypto.randomUUID(),
      score,
      total,
      percent,
      grade: hasMeta ? grade : null,
      subject: subject || 'Жалпы тест',
      topic: topic || 'Тақырып көрсетілмеген',
      date: new Date().toISOString()
    };
    const suppliedAnswers = Array.isArray(body.answers) ? body.answers.slice(0, 15) : [];
    const mistakes = suppliedAnswers
      .filter((item) => item && item.correct === false && String(item.question || '').trim())
      .map((item) => ({
        id: crypto.randomUUID(),
        question: String(item.question).slice(0, 600),
        options: Array.isArray(item.options) ? item.options.map((value) => String(value).slice(0, 250)).slice(0, 4) : [],
        selected: Number(item.selected),
        correctIndex: Number(item.correctIndex),
        grade: entry.grade,
        subject: entry.subject,
        topic: entry.topic,
        date: entry.date
      }));
    progress.quizzes.unshift(entry);
    progress.quizzes = progress.quizzes.slice(0, 50);
    progress.mistakes = [...mistakes, ...(Array.isArray(progress.mistakes) ? progress.mistakes : [])].slice(0, 100);
    progress.points = progress.quizzes.reduce((sum, item) => sum + item.score * 10, 0);
    progress.lastUpdatedAt = entry.date;

    // Sync to game history so it appears on /game-history page
    if (!Array.isArray(progress.gameHistory)) progress.gameHistory = [];
    const existingGameEntry = progress.gameHistory.find((g) => g.quizId === entry.id && g.type === 'quiz');
    if (!existingGameEntry) {
      progress.gameHistory.unshift({
        id: crypto.randomUUID(),
        userId: found.user.id,
        type: 'quiz',
        title: `${entry.subject} · ${entry.topic}`,
        score: entry.score,
        total: entry.total,
        percent: entry.percent,
        result: entry.grade ? `Баға: ${entry.grade}` : '',
        quizId: entry.id,
        date: entry.date
      });
      progress.gameHistory = progress.gameHistory.slice(0, 50);
    }

    // streak: consecutive calendar days with at least one quiz
    const days = new Set(progress.quizzes.map((item) => new Date(item.date).toISOString().slice(0, 10)));
    let streak = 0;
    const cursor = new Date();
    for (;;) {
      const key = cursor.toISOString().slice(0, 10);
      if (!days.has(key)) break;
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    progress.streak = streak;

    await saveDb();
    const completedToday = getDailyQuizCount(progress);
    return sendJson(res, 201, {
      ok: true,
      progress,
      entry,
      limit: DAILY_QUIZ_LIMIT,
      completedToday,
      remaining: Math.max(0, DAILY_QUIZ_LIMIT - completedToday)
    });
  }

  if (pathname === '/api/progress' && method === 'DELETE') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    progress.quizzes = [];
    progress.points = 0;
    progress.streak = 0;
    progress.lastUpdatedAt = new Date().toISOString();
    await saveDb();
    return sendJson(res, 200, { ok: true, progress });
  }

  /* ------------------------------------------------- quiz summary by ID */
  if (/^\/api\/progress\/quiz\/[0-9a-f-]{36}$/i.test(pathname) && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const userId = found.user.id;
    const parts = pathname.match(/^\/api\/progress\/quiz\/([0-9a-f-]{36})$/i);
    const quizId = parts ? parts[1] : null;
    if (!quizId) return sendError(res, 400, 'Invalid quiz ID');

    const progress = await getProgress(loadDb(), userId);

    // Check all in-progress quizzes (array)
    const currentQuizzes = Array.isArray(progress.currentQuizzes) ? progress.currentQuizzes : [];
    let inProgress = currentQuizzes.find((q) => q.id === quizId);

    // If not in-progress, check completed quizzes
    if (!inProgress) {
      const allQuizzes = Array.isArray(progress.quizzes) ? progress.quizzes : [];
      const completed = allQuizzes.find((q) => q.id === quizId);
      if (completed) {
        return sendJson(res, 200, { ok: true, quiz: completed, isInProgress: false });
      }
      return sendError(res, 404, 'Quiz not found');
    }

    // Return in-progress quiz with full state
    const quiz = {
      id: inProgress.id,
      grade: inProgress.grade,
      subject: inProgress.subject,
      topic: inProgress.topic,
      questions: inProgress.questions,
      answers: inProgress.answers,
      score: inProgress.score,
      total: inProgress.questions?.length || 0,
      percent: inProgress.questions?.length ? Math.round((inProgress.score / inProgress.questions.length) * 100) : 0,
      date: inProgress.startedAt,
      isInProgress: true
    };
    return sendJson(res, 200, { ok: true, quiz, isInProgress: true, currentState: inProgress });
  }

  /* ------------------------------------------------ notes counter */
  if (pathname === '/api/notes/created' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    progress.notesCreated = (progress.notesCreated || 0) + 1;
    progress.lastUpdatedAt = new Date().toISOString();
    await saveDb();
    return sendJson(res, 200, { ok: true, progress });
  }

  /* ------------------------------------------------ game history */
  // GET /api/game-history — list all game history entries
  if (pathname === '/api/game-history' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);

    // Sync any completed quizzes missing from gameHistory (migration for old data)
    const quizzes = Array.isArray(progress.quizzes) ? progress.quizzes : [];
    const gameHistory = Array.isArray(progress.gameHistory) ? progress.gameHistory : [];
    const gameIds = new Set(gameHistory.map((g) => g.quizId).filter(Boolean));
    let synced = false;
    for (const q of quizzes) {
      if (q.id && !gameIds.has(q.id)) {
        gameHistory.unshift({
          id: crypto.randomUUID(),
          userId: found.user.id,
          type: 'quiz',
          title: `${q.subject || ''} · ${q.topic || ''}`,
          score: q.score || 0,
          total: q.total || 0,
          percent: q.percent || 0,
          result: q.grade ? `Баға: ${q.grade}` : '',
          quizId: q.id,
          date: q.date || new Date().toISOString()
        });
        synced = true;
      }
    }
    if (synced) {
      progress.gameHistory = gameHistory.slice(0, 50);
      progress.lastUpdatedAt = new Date().toISOString();
      await saveDb();
    }

    return sendJson(res, 200, { ok: true, history: progress.gameHistory });
  }

  // POST /api/game-history — save a new game history entry
  if (pathname === '/api/game-history' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const type = String(body.type || '').trim().slice(0, 50);
    const title = String(body.title || '').trim().slice(0, 120);
    if (!type || !title) return sendError(res, 400, 'Ойын түрі мен атауы көрсетілуі тиіс.');
    const score = Number(body.score);
    const total = Number(body.total);
    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0 || score < 0 || score > total) {
      return sendError(res, 400, 'Ұпай деректері жарамсыз.');
    }
    const percent = Math.round((score / total) * 100);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    if (!Array.isArray(progress.gameHistory)) progress.gameHistory = [];
    const entry = {
      id: crypto.randomUUID(),
      userId: found.user.id,
      type,
      title,
      score,
      total,
      percent,
      result: body.result || '',
      quizId: body.quizId || null,
      date: new Date().toISOString()
    };
    progress.gameHistory.unshift(entry);
    progress.gameHistory = progress.gameHistory.slice(0, 50);
    progress.lastUpdatedAt = entry.date;
    await saveDb();
    return sendJson(res, 201, { ok: true, history: progress.gameHistory, entry });
  }

  // GET /api/game-history/:id — get single game history entry
  const gameHistoryMatch = pathname.match(/^\/api\/game-history\/([0-9a-f-]{36})$/i);
  if (gameHistoryMatch && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    const history = Array.isArray(progress.gameHistory) ? progress.gameHistory : [];
    const entry = history.find((item) => item.id === gameHistoryMatch[1]);
    if (!entry) return sendError(res, 404, 'Ойын тарихы табылмады.');
    return sendJson(res, 200, { ok: true, entry });
  }

  /* ------------------------------------------------ career assessment */
  // GET /api/career — get saved assessment state + history
  if (pathname === '/api/career' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    const career = progress.career || { assessment: null, history: [] };
    return sendJson(res, 200, { ok: true, career });
  }

  // POST /api/career — save assessment state or completed result
  if (pathname === '/api/career' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    if (!progress.career) progress.career = { assessment: null, history: [] };

    const { action, answers, index, totals, completedAt } = body;

    if (action === 'save_state') {
      // Save in-progress assessment
      if (!Array.isArray(answers) || answers.length !== 24) return sendError(res, 400, 'Жауаптар массиві жарамсыз.');
      if (!Number.isInteger(index) || index < 0 || index >= 24) return sendError(res, 400, 'Сұрақ индексі жарамсыз.');
      progress.career.assessment = { answers, index, updatedAt: new Date().toISOString() };
      progress.lastUpdatedAt = new Date().toISOString();
      await saveDb();
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'complete') {
      // Save completed assessment result
      if (!totals || typeof totals !== 'object') return sendError(res, 400, 'Ұпайлар жарамсыз.');
      const entry = {
        id: crypto.randomUUID(),
        completedAt: completedAt || new Date().toISOString(),
        totals,
        careerNames: getRecommendedCareers(totals)
      };
      progress.career.history.unshift(entry);
      progress.career.history = progress.career.history.slice(0, 30);
      progress.career.assessment = null; // clear in-progress state
      progress.lastUpdatedAt = new Date().toISOString();
      await saveDb();
      return sendJson(res, 201, { ok: true, entry });
    }

    return sendError(res, 400, 'Белгісіз әрекет.');
  }

  /* ------------------------------------------------ quiz in-progress state */
  // GET /api/quiz/current — get all in-progress quizzes
  if (pathname === '/api/quiz/current' && method === 'GET') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);
    const currentQuizzes = Array.isArray(progress.currentQuizzes) ? progress.currentQuizzes : [];
    return sendJson(res, 200, { ok: true, currentQuizzes });
  }

  // POST /api/quiz/save-state — save/update an in-progress quiz
  if (pathname === '/api/quiz/save-state' && method === 'POST') {
    const found = getSession(currentToken(req));
    if (!found) return sendError(res, 401, NOT_SIGNED_IN);
    const body = await readBody(req);
    const db2 = loadDb();
    const progress = await getProgress(db2, found.user.id);

    const { grade, subject, topic, questions, answers, index, score, startedAt, action, quizId } = body;

    // Clear a specific quiz or all quizzes
    if (action === 'clear') {
      if (quizId) {
        // Remove specific quiz from array
        progress.currentQuizzes = (Array.isArray(progress.currentQuizzes) ? progress.currentQuizzes : [])
          .filter((q) => q.id !== quizId);
      } else {
        progress.currentQuizzes = [];
      }
      progress.lastUpdatedAt = new Date().toISOString();
      await saveDb();
      return sendJson(res, 200, { ok: true });
    }

    if (!Number.isInteger(grade) || grade < 5 || grade > 11) return sendError(res, 400, 'Сынып жарамсыз.');
    if (!subject || typeof subject !== 'string') return sendError(res, 400, 'Пән жарамсыз.');
    if (!topic || typeof topic !== 'string') return sendError(res, 400, 'Тақырып жарамсыз.');
    if (!Array.isArray(questions) || questions.length < 5) return sendError(res, 400, 'Сұрақтар жарамсыз.');
    if (!Array.isArray(answers)) return sendError(res, 400, 'Жауаптар жарамсыз.');
    // Allow index === questions.length for completed quizzes
    if (!Number.isInteger(index) || index < 0 || index > questions.length) return sendError(res, 400, 'Сұрақ индексі жарамсыз.');
    if (!Number.isInteger(score) || score < 0 || score > questions.length) return sendError(res, 400, 'Ұпай жарамсыз.');

    // Ensure currentQuizzes array exists
    if (!Array.isArray(progress.currentQuizzes)) progress.currentQuizzes = [];

    // Find existing quiz or create new one
    let quiz = progress.currentQuizzes.find((q) => q.id === quizId);
    if (!quiz) {
      quiz = {
        id: crypto.randomUUID(),
        grade,
        subject,
        topic,
        questions: [],
        answers: [],
        index: 0,
        score: 0,
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      progress.currentQuizzes.push(quiz);
    }

    // Update existing quiz with new state
    quiz.grade = grade;
    quiz.subject = subject;
    quiz.topic = topic;
    quiz.questions = questions.map((q) => ({ q: q.q, options: q.options, correct: q.correct }));
    quiz.answers = answers.map((a) => ({
      selected: a.selected,
      correct: a.correct,
      correctIndex: a.correctIndex,
      question: a.question,
      options: a.options
    }));
    quiz.index = index;
    quiz.score = score;
    if (startedAt) quiz.startedAt = startedAt;
    quiz.updatedAt = new Date().toISOString();

    // If quiz is completed (index >= questions.length), move to completed quizzes
    if (index >= questions.length) {
      const percent = Math.round((score / questions.length) * 100);
      const completedEntry = {
        id: quiz.id,
        grade: quiz.grade,
        subject: quiz.subject,
        topic: quiz.topic,
        score,
        total: questions.length,
        percent,
        date: quiz.startedAt || new Date().toISOString(),
        answers: quiz.answers || [],
        mistakes: (quiz.answers || [])
          .map((a, i) => ({ ...a, questionIndex: i }))
          .filter((a) => !a.correct)
          .slice(0, 5)
      };
      if (!Array.isArray(progress.quizzes)) progress.quizzes = [];
      progress.quizzes.unshift(completedEntry);
      progress.currentQuizzes = progress.currentQuizzes.filter((q) => q.id !== quiz.id);

      // Sync to game history so it appears on /game-history page
      if (!Array.isArray(progress.gameHistory)) progress.gameHistory = [];
      const existingGameEntry = progress.gameHistory.find((g) => g.quizId === quiz.id && g.type === 'quiz');
      if (!existingGameEntry) {
        progress.gameHistory.unshift({
          id: crypto.randomUUID(),
          userId: found.user.id,
          type: 'quiz',
          title: `${quiz.subject} · ${quiz.topic}`,
          score,
          total: questions.length,
          percent,
          result: quiz.grade ? `Баға: ${quiz.grade}` : '',
          quizId: quiz.id,
          date: quiz.startedAt || new Date().toISOString()
        });
        progress.gameHistory = progress.gameHistory.slice(0, 50);
      }
    }

    progress.lastUpdatedAt = new Date().toISOString();
    await saveDb();
    return sendJson(res, 200, { ok: true, quizId: quiz.id });
  }

  // Helper: get recommended careers from totals (copied from frontend logic)
  function getRecommendedCareers(totals) {
    const CATEGORIES = {
      hands: { name: 'Практика және техника', jobs: [
        ['Инженер', 'Құрылғыларды, ғимараттарды немесе жүйелерді жобалап, сынайды.', 'Математика · Физика · Информатика'],
        ['Бағдарламашы', 'Қосымша, сайт және цифрлық құралдарды жасап, жақсартады.', 'Математика · Информатика'],
        ['Архитектор', 'Ғимараттарды жобалап, кеңістікті әдемі әрі ыңғайлы ұйымдастырады.', 'Математика · Сурет · Физика'],
        ['Робототехника маманы', 'Роботтар мен автоматтандырылған құрылғыларды құрастырып, бағдарламалайды.', 'Физика · Информатика'],
        ['Агроном', 'Өсімдіктерді өсіру, топырақ және ауыл шаруашылығы технологияларымен айналысады.', 'Биология · Химия · География']
      ] },
      research: { name: 'Зерттеу және талдау', jobs: [
        ['Дәрігер', 'Адам денсаулығын зерттеп, аурудың алдын алу мен емдеуге көмектеседі.', 'Биология · Химия'],
        ['Деректер талдаушысы', 'Ақпарат пен сандардан заңдылық тауып, шешім қабылдауға негіз дайындайды.', 'Математика · Информатика'],
        ['Биолог', 'Тірі ағзаларды, табиғат пен экожүйелерді зерттейді.', 'Биология · Химия · География'],
        ['Зерттеуші-химик', 'Заттардың қасиетін зерттеп, жаңа материалдар жасауға қатысады.', 'Химия · Физика'],
        ['Психолог-зерттеуші', 'Адамның ойлауын, сезімін және мінез-құлқын зерттейді.', 'Биология · Қоғамтану · Тіл']
      ] },
      creative: { name: 'Шығармашылық және идея', jobs: [
        ['Графикалық дизайнер', 'Брендке, жарнамаға және цифрлық өнімдерге көрнекі дизайн жасайды.', 'Сурет · Информатика'],
        ['Интерьер дизайнері', 'Үй мен қоғамдық орындарды әдемі, қолайлы етіп жобалайды.', 'Сурет · Математика'],
        ['Журналист', 'Оқиғаларды зерттеп, маңызды ақпаратты түсінікті түрде жеткізеді.', 'Тіл · Әдебиет · Тарих'],
        ['Видео продюсер', 'Видео идеясынан бастап түсіру мен монтажға дейінгі процесті ұйымдастырады.', 'Тіл · Информатика · Өнер'],
        ['Аниматор', 'Кейіпкерлер мен оқиғаларға қозғалыс беріп, анимация жасайды.', 'Сурет · Информатика']
      ] },
      people: { name: 'Адамдарға көмектесу', jobs: [
        ['Мұғалім', 'Оқушыларға білім беріп, қабілетін дамытуға жол ашады.', 'Таңдаған пәні · Тіл'],
        ['Психолог', 'Адамдарға сезімін түсінуге, қиындықты жеңуге және өзіне сенуге көмектеседі.', 'Биология · Қоғамтану'],
        ['Физиотерапевт', 'Жаттығу арқылы адамның қозғалысын және денсаулығын қалпына келтіруге көмектеседі.', 'Биология · Дене шынықтыру'],
        ['Логопед', 'Сөйлеу мен тіл дағдыларын дамытуға көмектеседі.', 'Тіл · Биология'],
        ['Әлеуметтік қызметкер', 'Адамдар мен отбасыларға қажетті қолдау мен қызметтерді табуға көмектеседі.', 'Қоғамтану · Тіл']
      ] },
      lead: { name: 'Көшбасшылық және кәсіп', jobs: [
        ['Кәсіпкер', 'Жаңа өнім не қызмет жасап, оны дамыту үшін команда мен ресурстарды біріктіреді.', 'Математика · Экономика · Тіл'],
        ['Жоба менеджері', 'Команданың жоспарын, уақытын және нәтижесін үйлестіреді.', 'Математика · Тіл · Информатика'],
        ['Заңгер', 'Заңды зерттеп, адамдар мен ұйымдардың құқықтарын қорғауға көмектеседі.', 'Тарих · Қоғамтану · Тіл'],
        ['Маркетолог', 'Адамдарға қандай өнім қажет екенін зерттеп, оны таныстыру жолын ойлайды.', 'Математика · Тіл · Информатика'],
        ['Дипломат', 'Елдер мен ұйымдар арасында келіссөз жүргізіп, ортақ шешім табуға атсалысады.', 'Тарих · География · Тілдер']
      ] },
      order: { name: 'Жүйелілік және дәлдік', jobs: [
        ['Қаржы маманы', 'Бюджет, шығын және қаржылық жоспарларды есептеп, талдайды.', 'Математика · Экономика'],
        ['Бухгалтер', 'Төлемдер мен есептерді дәл жүргізіп, қаржылық тәртіпті бақылайды.', 'Математика · Информатика'],
        ['Логист', 'Тауар мен ресурстың қажетті жерге, уақытында жеткізілуін жоспарлайды.', 'Математика · География · Информатика'],
        ['Сапа маманы', 'Өнім мен процестің талапқа сай, қатесіз орындалуын тексереді.', 'Математика · Химия · Информатика'],
        ['Ақпарат маманы', 'Деректерді жүйелеп, адамдарға қажетті мәліметті табуға көмектеседі.', 'Тіл · Информатика · Тарих']
      ] }
    };
    return Object.entries(totals || {}).filter(([key]) => CATEGORIES[key])
      .sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 3)
      .flatMap(([key]) => CATEGORIES[key].jobs.map(([name]) => name));
  }

  return sendError(res, 404, 'API маршруты табылмады.');
}

module.exports = { handleApi, SESSION_TTL_MS, REMEMBER_TTL_MS };
