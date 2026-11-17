'use strict';

/**
 * Small helpers shared by the routes: JSON transport, validation,
 * default user records.
 */

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendError(res, status, message, extra) {
  sendJson(res, status, { ok: false, error: message, ...(extra || {}) });
}

function readBody(req, limit = 1024 * 256) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

function validateRegistration({ name, email, password }) {
  const errors = [];
  const cleanName = String(name || '').trim();
  const cleanEmail = normalizeEmail(email);
  const pass = String(password || '');

  if (cleanName.length < 2) errors.push('Атыңды толық жаз (кемінде 2 таңба).');
  else if (cleanName.length > 60) errors.push('Аты тым ұзын (ең көбі 60 таңба).');

  if (!EMAIL_RE.test(cleanEmail)) errors.push('Email форматы дұрыс емес.');
  else if (cleanEmail.length > 120) errors.push('Email тым ұзын.');

  if (pass.length < 6) errors.push('Құпиясөз кемінде 6 таңбадан тұруы керек.');
  else if (pass.length > 128) errors.push('Құпиясөз тым ұзын (ең көбі 128 таңба).');

  return { errors, name: cleanName, email: cleanEmail, password: pass };
}

function baseProgress() {
  return {
    points: 0,
    quizzes: [],
    streak: 0,
    notesCreated: 0,
    minutesLearned: 0,
    subjects: {},
    lastUpdatedAt: new Date().toISOString()
  };
}

function publicUser(user) {
  if (!user) return null;
  const initials = String(user.name || 'О')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    grade: user.grade || '',
    school: user.school || '',
    city: user.city || '',
    bio: user.bio || '',
    language: user.language || 'kk',
    avatarColor: user.avatarColor || 'blue',
    initials: initials || 'О',
    createdAt: user.createdAt,
    role: user.role || 'student'
  };
}

module.exports = {
  sendJson,
  sendError,
  readBody,
  normalizeEmail,
  validateRegistration,
  baseProgress,
  publicUser
};
