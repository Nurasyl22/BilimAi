'use strict';

/**
 * API кілттерін қауіпсіз сақтау — AES-256-GCM шифрлауы.
 *
 * Кілт ешқашан ашық түрде дерекқорға жазылмайды: `encrypt()` нәтижесі
 * `v1:iv:tag:ciphertext` форматында ғана сақталады. Ашатын кілт:
 *
 *   1) AI_ENCRYPTION_KEY орта айнымалысы — 64 таңбалы hex (32 байт).
 *      Ұсынылатын жол: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 *
 *   2) Орнатылмаса — DATABASE_URL-ден scrypt арқылы туындатылады.
 *      Бұл тек ыңғайлылық үшін: контейнер қайта қосылса да сақталған
 *      кілт оқылады, бірақ арналған кілт әлдеқайда қауіпсіз (консольге
 *      ескерту шығады).
 *
 * Кілт клиентке ЕШҚАШАН қайтарылмайды — тек соңғы 4 таңбасы (hint).
 */

const crypto = require('crypto');

let cachedKey = null;
let warnedFallback = false;

function hasDedicatedKey() {
  return /^[0-9a-fA-F]{64}$/.test(String(process.env.AI_ENCRYPTION_KEY || '').trim());
}

function encryptionKey() {
  if (cachedKey) return cachedKey;

  const env = String(process.env.AI_ENCRYPTION_KEY || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(env)) {
    cachedKey = Buffer.from(env, 'hex');
    return cachedKey;
  }

  // Fallback: DATABASE_URL-ден тұрақты туындатылған кілт.
  if (!warnedFallback) {
    warnedFallback = true;
    console.warn(
      '[secure-store] AI_ENCRYPTION_KEY орнатылмаған — API кілті DATABASE_URL-ден ' +
        'туындатылған кілтпен шифрланады. Арналған 64-таңбалы hex кілт қосуды ұсынамыз.'
    );
  }
  const seed = `bilimai::${String(process.env.DATABASE_URL || '')}`;
  cachedKey = crypto.scryptSync(seed, 'bilimai-apikey-salt-v1', 32);
  return cachedKey;
}

/** Ашық мәтін → `v1:iv:tag:ciphertext` (base64 бөліктері). */
function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain ?? ''), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), enc.toString('base64')].join(':');
}

/** `v1:iv:tag:ciphertext` → ашық мәтін. Бұзылса/ештеңе болмаса — бос жол. */
function decrypt(payload) {
  try {
    const parts = String(payload || '').split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') return '';
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    if (!iv.length || !tag.length) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

/** Көрсету үшін: тек соңғы 4 таңба. */
function maskKey(key) {
  const text = String(key || '');
  if (!text) return '';
  return text.length > 4 ? `••••${text.slice(-4)}` : '••••';
}

module.exports = { encrypt, decrypt, maskKey, hasDedicatedKey };
